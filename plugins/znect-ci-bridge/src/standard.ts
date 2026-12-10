import {enablePrivateSecurityStatus} from "./ui-preferences";
import {attachPrivateGithubPanel} from "./github-actions-ui";
// Standard edition: no MCP server, SDK, transport or MCP credential.
import { DASHBOARD_HTML } from "./ui";
import {resolveBrowserSession} from "./browser-session";
import { resolveSetup,setupEnabled,SetupConfigurationStore,type SetupEnv } from "./managed-setup";
export { SetupConfigurationStore };
import { bridgeHealth, bridgeInfo, healthCors, artifactDownloadInfo } from "./bridge-info";
import { connectionPanel, connectionCsp, CONNECTION_PANEL_CSS } from "./connection-panel";
import { BuildEventStore, normalizeCircleCiWebhook, verifyCircleCiSignature } from "./events";
import { findCircleCiProject, loadProjectRegistry, readConfigText } from "./registry";
import { githubActionsSecretValues,resolveGithubActionsConnection } from "./github-actions-config.mjs";
import { safeEqual, limitText, ARTIFACT_TRANSFER_MAX_BYTES,type ArtifactTransferAdmission } from "./security";
import { createArtifactAdmission,artifactTransferRoute,fullLogTransferRoute,OwnerArtifactQuotaStore } from "./artifact-admission";
import {handleNativeArtifact,isNativeArtifactRoute,nativeArtifactConfigured,nativeArtifactGate,type NativeArtifactGate} from "./native-artifact";
// Preserve the existing Durable Object binding and storage; this private deployment
// uses owner admission, never the shared public worker quota policy.
export class PublicQuotaStore extends OwnerArtifactQuotaStore {}
import { handleReadOnlyRequest } from "./read-api";
import {fullRunExport,isFullRunExport,fullRunExportInfo} from "./full-run-export";
import { runPrivatePilotScheduled } from "./private-pilot";
export { BuildEventStore };

interface Env extends SetupEnv {
  ZNECT_PRIVATE_RELAY_ENABLED?: string;
  /** Explicit opt-in for the maintainer's historical pilot only. */
  ZNECT_LEGACY_RELAY_ENABLED?: string;
  ZNECT_RELAY_POLICY?: string;
  ZNECT_PRIVATE_RELAY_PILOT?: string;
  ZNECT_PRIVATE_RELAY_GITHUB_TOKEN?: string;
  CIRCLECI_TOKEN: string;
  WEB_ACCESS_TOKEN: string;
  CIRCLECI_WEBHOOK_SECRET: string;
  ZNECT_PROJECT_REGISTRY?: string;
  BUILD_SOURCE_SHA?: string;
  STANDARD_ARTIFACT_DOWNLOADS?:string;
  STANDARD_FULL_LOG_EXPORTS?:string;
  ARTIFACT_QUOTA_STORE?:DurableObjectNamespace;
  ARTIFACT_QUOTA_KEY?:string;
  artifactAdmission?:ArtifactTransferAdmission;
  logExportAdmission?:ArtifactTransferAdmission;
  redactionOnlySecrets?:readonly string[];
  MCP_PEER_ORIGIN?: string;
  EVENT_STORE: DurableObjectNamespace;
  API_RATE_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> };
}
function getProjectRegistry(env: Env) {
  return loadProjectRegistry(readConfigText(env,"ZNECT_PROJECT_REGISTRY"));
}

const MAX_WEBHOOK_BODY_BYTES = 65_536;

/** Read an incoming request body incrementally and stop as soon as its byte budget is exceeded. */
async function readBoundedRequestBody(request: Request, maxBytes: number): Promise<ArrayBuffer | null> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new Error("maxBytes must be a non-negative safe integer.");
  }
  if (!request.body) return new ArrayBuffer(0);

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > maxBytes - total) {
        try {
          await reader.cancel();
        } catch {
          // The request is already being rejected; cancellation failure is non-fatal.
        }
        return null;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer"
    }
  });
}

async function rateLimitFailedAuthentication(request: Request, env: Env): Promise<Response | null> {
  if (!env.API_RATE_LIMITER) return json({ error: "Rate limiting is not configured." }, 503);
  // Cloudflare overwrites CF-Connecting-IP at the edge. Hash the address before
  // using it as a limiter key so the raw client address is never stored as a key.
  const clientIp = request.headers.get("cf-connecting-ip") ?? "unknown";
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("failed-auth:" + clientIp)
  );
  const key = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  try {
    const result = await env.API_RATE_LIMITER.limit({ key });
    if (!result.success) return json({ error: "Too many failed authentication attempts. Retry after the current window." }, 429);
  } catch {
    return json({ error: "Rate limiting is temporarily unavailable." }, 503);
  }
  return null;
}

async function handleReadOnlyApi(request: Request, env: Env): Promise<Response> {
  if (!env.WEB_ACCESS_TOKEN) return json({ error: "Web access secret is not configured." }, 503);
  const authorization = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!(await safeEqual(match?.[1] ?? "", env.WEB_ACCESS_TOKEN))) {
    const limited = await rateLimitFailedAuthentication(request, env);
    if (limited) return limited;
    return new Response("Unauthorized", { status: 401, headers: { "www-authenticate": 'Bearer realm="Znect CI Bridge API"', "cache-control": "no-store" } });
  }
  if (!env.API_RATE_LIMITER) return json({ error: "Rate limiting is not configured." }, 503);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.WEB_ACCESS_TOKEN));
  const key = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
  let rateLimit: { success: boolean };
  try { rateLimit = await env.API_RATE_LIMITER.limit({ key }); }
  catch { return json({ error: "Rate limiting is temporarily unavailable." }, 503); }
  if (!rateLimit.success) return json({ error: "Rate limit exceeded. Retry after the current window." }, 429);
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: { allow: "GET" } });

  if (new URL(request.url).pathname === "/api/v1/bridge") return json({...bridgeInfo("standard","worker-rest",true),...(env.artifactAdmission?{artifact_download:artifactDownloadInfo(ARTIFACT_TRANSFER_MAX_BYTES)}:{}),...(env.logExportAdmission?{full_log_export:{format:"observed-log-export-v1",provider:"circleci",max_bytes:25*1024*1024,requires_web:true},full_run_export:fullRunExportInfo()}:{})});
  if (new URL(request.url).pathname === "/api/v1/runtime") {
    let registryStatus: "configured"|"empty"|"invalid" = "invalid";
    let projectCount: number|null = null;
    try {
      projectCount = getProjectRegistry(env).projects.length;
      registryStatus = projectCount > 0 ? "configured" : "empty";
    } catch { /* never disclose malformed configuration */ }
    const configuredSha = env.BUILD_SOURCE_SHA && /^[a-f0-9]{40}$/i.test(env.BUILD_SOURCE_SHA) ? env.BUILD_SOURCE_SHA.toLowerCase() : null;
    return json({
      service:"znect-ci-bridge",edition:"standard",mode:"read-only",
      configured_source_sha:configuredSha,
      source_sha_evidence:"operator_configured_not_deployment_proof",
      registry_status:registryStatus,project_count:projectCount,
      configuration:{circleci_token_present:Boolean(env.CIRCLECI_TOKEN),web_access_token_present:Boolean(env.WEB_ACCESS_TOKEN),
        webhook_secret_present:Boolean(env.CIRCLECI_WEBHOOK_SECRET),event_store_binding_present:Boolean(env.EVENT_STORE),
        api_rate_limiter_binding_present:Boolean(env.API_RATE_LIMITER)},
      provider_connectivity:"not_checked",mcp_enabled:false
    });
  }
  if(isFullRunExport(request))return fullRunExport(request,env);
  return handleReadOnlyRequest(request, {
    ...env,
    readEvents: env.EVENT_STORE ? (projectId, after, limit) =>
      env.EVENT_STORE.get(env.EVENT_STORE.idFromName(projectId))
        .fetch(`https://event-store/events?after=${after}&limit=${limit}`) : undefined
  });
}
async function handleCircleCiWebhook(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  if (!env.CIRCLECI_WEBHOOK_SECRET || !env.EVENT_STORE) {
    return json({ error: "CircleCI webhook secret or event storage is not configured." }, 503);
  }
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "")) {
    return new Response("Unsupported media type", { status: 415, headers: { "accept": "application/json" } });
  }
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_WEBHOOK_BODY_BYTES) {
    return json({ error: "Webhook payload exceeds the 64 KiB limit." }, 413);
  }
  const body = await readBoundedRequestBody(request, MAX_WEBHOOK_BODY_BYTES);
  if (body === null) return json({ error: "Webhook payload exceeds the 64 KiB limit." }, 413);
  const signature = request.headers.get("circleci-signature");
  if (!(await verifyCircleCiSignature(body, signature, env.CIRCLECI_WEBHOOK_SECRET))) {
    const limited = await rateLimitFailedAuthentication(request, env);
    if (limited) return limited;
    return new Response("Unauthorized", { status: 401, headers: { "cache-control": "no-store" } });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return json({ error: "Invalid webhook JSON." }, 400);
  }
  let event;
  let targetProject: ReturnType<typeof findCircleCiProject> = undefined;
  try {
    const registry = getProjectRegistry(env);
    const acceptedSlugs = new Set(registry.projects.flatMap((project) =>
      project.connections.filter((connection) => connection.provider === "circleci" && connection.projectSlug)
        .map((connection) => connection.projectSlug!)
    ));
    event = normalizeCircleCiWebhook(payload, request.headers.get("circleci-event-type"), acceptedSlugs);
    if (event) targetProject = findCircleCiProject(registry, event.project_slug);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid CircleCI webhook event.";
    return json({ error: limitText(message, 300).text }, 400);
  }
  if (!event) return json({ accepted: true, ignored: true, reason: "Unsupported event type or project." }, 202);
  if (!targetProject) return json({ error: "Registered CircleCI project mapping was not found." }, 400);
  try {
    const stored = await env.EVENT_STORE.get(env.EVENT_STORE.idFromName(targetProject.project.id))
      .fetch("https://event-store/append", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(event)
      });
    if (!stored.ok) {
      return json({ error: "Unable to persist CircleCI event; CircleCI may retry delivery." }, 503);
    }
    const result: unknown = await stored.json();
    if (result === null || typeof result !== "object" || Array.isArray(result) ||
        (result as Record<string, unknown>).accepted !== true ||
        typeof (result as Record<string, unknown>).duplicate !== "boolean") {
      return json({ error: "Event storage returned an invalid acknowledgement; CircleCI may retry delivery." }, 503);
    }
    return json({ accepted: true, duplicate: (result as { duplicate: boolean }).duplicate }, 202);
  } catch {
    // Treat binding failures and malformed acknowledgements as transient so
    // CircleCI receives a retryable response instead of an unhandled Worker error.
    return json({ error: "Event storage is temporarily unavailable; CircleCI may retry delivery." }, 503);
  }
}

async function fetchStandard(request:Request,env:Env,_ctx:ExecutionContext,gate?:NativeArtifactGate):Promise<Response>{
    const originalRequest=request,originalEnv=env;
    const native=nativeArtifactConfigured(env.STANDARD_ARTIFACT_DOWNLOADS,env.ARTIFACT_QUOTA_KEY,env.ARTIFACT_QUOTA_STORE);
    if(isNativeArtifactRoute(request))return native&&!gate?handleNativeArtifact(request,{secret:env.ARTIFACT_QUOTA_KEY!,namespace:env.ARTIFACT_QUOTA_STORE!,edition:"standard",dispatch:(r,g)=>fetchStandard(r,originalEnv,_ctx,g)}):json({error:"not_found"},404);
    const setup=await resolveSetup(request,env,false);
    if(setup.response)return setup.response;
    env=setup.env;
    const browser=await resolveBrowserSession(request,env,false);
    if(browser.response)return browser.response;
    request=browser.request;
    // Do not admit a binary stream on an unconfigured deployment. Re-resolve
    // mutable managed setup and remembered browser authorization on each
    // lease check, not just the initial request. Static bearer credentials
    // remain subject to the lifetime of this deployment and transfer deadline.
    const namespace=env.ARTIFACT_QUOTA_STORE,secret=env.ARTIFACT_QUOTA_KEY;
    const githubDownload=request.method==="GET"&&/^\/api\/v1\/github-actions\/artifacts\/gha-artifact:[1-9][0-9]*:[1-9][0-9]*\/(?:download|descriptor)$/.test(new URL(request.url).pathname)&&env.ZNECT_GITHUB_ACTIONS_ENABLED==="true"&&env.ZNECT_GITHUB_ACTIONS_BINARY_DOWNLOADS==="true";
    let ownerToken=env.CIRCLECI_TOKEN;
    if(githubDownload){
      const params=new URL(request.url).searchParams;
      try{if(params.getAll("project_id").length!==1||params.getAll("connection_id").length!==1)throw Error("scope");
        ownerToken=resolveGithubActionsConnection(getProjectRegistry(env),env.ZNECT_GITHUB_ACTIONS_CREDENTIALS,params.get("project_id")!,params.get("connection_id")!,[secret,env.CIRCLECI_TOKEN,env.WEB_ACCESS_TOKEN,env.ZNECT_SETUP_ADMIN_TOKEN,env.CIRCLECI_WEBHOOK_SECRET]).token;
      }catch{ownerToken="";}
    }
    const artifactEnabled=env.STANDARD_ARTIFACT_DOWNLOADS==="true"&&(artifactTransferRoute(request)||githubDownload);
    const logEnabled=env.STANDARD_FULL_LOG_EXPORTS==="true"&&fullLogTransferRoute(request);
    if((artifactEnabled||logEnabled)&&namespace&&typeof secret==="string"&&/^[a-f0-9]{64}$/.test(secret)&&
      secret!==env.CIRCLECI_TOKEN&&secret!==env.WEB_ACCESS_TOKEN&&secret!==env.ZNECT_SETUP_ADMIN_TOKEN&&secret!==env.CIRCLECI_WEBHOOK_SECRET&&ownerToken&&env.WEB_ACCESS_TOKEN&&!githubActionsSecretValues(env.ZNECT_GITHUB_ACTIONS_CREDENTIALS).includes(secret)){
      const snapshot=env;
      const verify=async()=>{
        const fresh=await resolveSetup(originalRequest,originalEnv,false);
        if(fresh.response||fresh.env.CIRCLECI_TOKEN!==snapshot.CIRCLECI_TOKEN||fresh.env.WEB_ACCESS_TOKEN!==snapshot.WEB_ACCESS_TOKEN||
          readConfigText(fresh.env,"ZNECT_PROJECT_REGISTRY")!==readConfigText(snapshot,"ZNECT_PROJECT_REGISTRY"))return false;
        if(githubDownload&&(fresh.env.ZNECT_GITHUB_ACTIONS_ENABLED!==snapshot.ZNECT_GITHUB_ACTIONS_ENABLED||fresh.env.ZNECT_GITHUB_ACTIONS_BINARY_DOWNLOADS!==snapshot.ZNECT_GITHUB_ACTIONS_BINARY_DOWNLOADS||fresh.env.ZNECT_GITHUB_ACTIONS_CREDENTIALS!==snapshot.ZNECT_GITHUB_ACTIONS_CREDENTIALS))return false;
        const authorized=await resolveBrowserSession(originalRequest,fresh.env,false);
        if(authorized.response)return false;
        const match=/^Bearer\s+(.+)$/i.exec(authorized.request.headers.get("authorization")??"");
        return safeEqual(match?.[1]??"",snapshot.WEB_ACCESS_TOKEN);
      };
      const admit=createArtifactAdmission(namespace,secret,ownerToken,verify,undefined,typeof _ctx.waitUntil==="function"?task=>_ctx.waitUntil(task):undefined);
      const transfer:ArtifactTransferAdmission=signal=>admit(AbortSignal.any([signal,originalRequest.signal]));
      env={...env,...(artifactEnabled?{artifactAdmission:transfer}:{}),...(logEnabled?{logExportAdmission:transfer,redactionOnlySecrets:[...(env.redactionOnlySecrets??[]),secret]}:{})};
    }
    if(gate&&(!native||!await nativeArtifactGate(gate,env,secret!)))return json({error:"native_artifact_scope_changed"},403);
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      let projectCount = 0;
      try { projectCount = getProjectRegistry(env).projects.length; } catch { /* health remains non-sensitive */ }
      const response=json({...bridgeHealth("standard","worker-rest"),project_count:projectCount});
      for(const [key,value] of Object.entries(healthCors(request.headers.get("origin")??undefined,env.MCP_PEER_ORIGIN)))response.headers.set(key,value);
      return response;
    }
    if (url.pathname === "/" && request.method === "GET") {
      let html=DASHBOARD_HTML.replace("</style>",CONNECTION_PANEL_CSS+"</style>").replace("</header>","</header>"+connectionPanel("standard","worker-rest",env.MCP_PEER_ORIGIN));
      html=enablePrivateSecurityStatus(html);
      if(env.ZNECT_GITHUB_ACTIONS_ENABLED==="true")html=attachPrivateGithubPanel(html,"web",native&&env.ZNECT_GITHUB_ACTIONS_BINARY_DOWNLOADS==="true");
      if(setup.managed)html=html.replace("</header>",'</header><p><a href="/setup/manage" data-ui-text="Settings">Settings</a></p>');
      return new Response(html, {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
          "referrer-policy": native?"same-origin":"no-referrer",
          "content-security-policy": native?connectionCsp(env.MCP_PEER_ORIGIN).replace("form-action 'none'","form-action 'self'"):connectionCsp(env.MCP_PEER_ORIGIN)
        }
      });
    }
    if (url.pathname === "/webhooks/circleci") return handleCircleCiWebhook(request, env);
    if (url.pathname.startsWith("/api/")) return handleReadOnlyApi(request, env);
    return json({ error: "Not found" }, 404);
}
export default {
  async scheduled(_controller: ScheduledController, env: Env, _ctx: ExecutionContext): Promise<void> {
    if(!setupEnabled(env))await runPrivatePilotScheduled(env);
  },
  fetch:(request:Request,env:Env,ctx:ExecutionContext)=>fetchStandard(request,env,ctx)
};
