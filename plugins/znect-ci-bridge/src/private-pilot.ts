// Optional operator-authorized scheduled report relay. No public write route.
import { pollPilot } from "../scripts/private-pilot-scheduler.mjs";
import { relayPrivateReport, publishRelayStatus, readRelayRequest } from "../scripts/private-report-relay.mjs";
import { handleReadOnlyRequest, type ReadApiEnv } from "./read-api";

export interface PrivatePilotEnv extends ReadApiEnv {
  ZNECT_PRIVATE_RELAY_ENABLED?: string;
  ZNECT_PRIVATE_RELAY_PILOT?: string;
  ZNECT_PRIVATE_RELAY_GITHUB_TOKEN?: string;
}
const ORIGIN = "https://znect-ci-bridge.znect699.workers.dev";
const SCOPE = "project_id=znect-build&connection_id=circleci-main";
const DEST = "/repos/Znect-god/znect-build";
export async function runPrivatePilot(env: PrivatePilotEnv, now = Date.now(), config = env.ZNECT_PRIVATE_RELAY_PILOT): Promise<{status:string}> {
  if (env.ZNECT_PRIVATE_RELAY_ENABLED !== "true") return {status:"disabled"};
  const webToken = env.WEB_ACCESS_TOKEN, gitToken = env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN;
  if (!env.CIRCLECI_TOKEN || !webToken || !gitToken || webToken === gitToken ||
      gitToken === env.CIRCLECI_TOKEN || gitToken === env.MCP_ACCESS_TOKEN ||
      gitToken === env.CIRCLECI_WEBHOOK_SECRET) throw Error("Independent private relay credentials required.");
  // Internal reader never calls a public loopback URL. The publisher secret is
  // passed only as a redaction value, not as a CircleCI credential.
  const readEnv: ReadApiEnv = { CIRCLECI_TOKEN:env.CIRCLECI_TOKEN, WEB_ACCESS_TOKEN:webToken,
    MCP_ACCESS_TOKEN:env.MCP_ACCESS_TOKEN, CIRCLECI_WEBHOOK_SECRET:env.CIRCLECI_WEBHOOK_SECRET,
    ZNECT_PROJECT_REGISTRY:env.ZNECT_PROJECT_REGISTRY, ZNECT_BUILD_GITHUB_TOKEN:gitToken };
  const internal = (path:string) => handleReadOnlyRequest(new Request(ORIGIN + path, {method:"GET"}), readEnv);
  const scopedFetch: typeof fetch = async (input, init) => {
    if (typeof input !== "string") throw Error("Unexpected private relay destination.");
    const url = new URL(input);
    if (url.origin === ORIGIN && init?.method === "GET" &&
        /^\/api\/v1\/diagnostics\/[0-9a-f-]{36}$/i.test(url.pathname) && url.search === "?" + SCOPE) {
      return internal(url.pathname + url.search);
    }
    if (url.origin === "https://api.github.com" && !url.username && !url.password &&
        (url.pathname === DEST || url.pathname.startsWith(DEST + "/")) &&
        ["GET","PUT"].includes(init?.method ?? "")) return fetch(input, init);
    throw Error("Unexpected private relay destination.");
  };
  return pollPilot({enabled:true,config,now,
    readRuns:async () => {
      const response = await internal("/api/v1/runs?limit=30&" + SCOPE);
      if (!response.ok) throw Error("Scoped run list unavailable.");
      const text = await response.text();
      if (new TextEncoder().encode(text).length > 400000) throw Error("Scoped run list exceeds limit.");
      return JSON.parse(text);
    },
    publish:request => relayPrivateReport({enabled:true,request,webToken,githubToken:gitToken,fetchImpl:scopedFetch})
  });
}

// Log only fixed control-plane codes; never emit upstream messages, config or secrets.
export async function runPrivatePilotScheduled(env: PrivatePilotEnv): Promise<void> {
  const now=Date.now();
  let config=env.ZNECT_PRIVATE_RELAY_PILOT;
  const receipt=async (status:string) => {
    // Do not transmit any credential reused for another service.
    const token=env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN;
    if(!token||[env.WEB_ACCESS_TOKEN,env.CIRCLECI_TOKEN,env.MCP_ACCESS_TOKEN,env.CIRCLECI_WEBHOOK_SECRET].includes(token))return;
    try {await publishRelayStatus({enabled:env.ZNECT_PRIVATE_RELAY_ENABLED==="true",config,now,status,githubToken:token});}
    catch {console.error("znect-private-relay: control_receipt_unavailable");}
  };
  try {
    if(env.ZNECT_PRIVATE_RELAY_ENABLED==="true"){
      const token=env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN;
      if(!token||[env.WEB_ACCESS_TOKEN,env.CIRCLECI_TOKEN,env.MCP_ACCESS_TOKEN,env.CIRCLECI_WEBHOOK_SECRET].includes(token))throw Error("Independent private relay credentials required.");
      // Do not log a stale environment request if the inbox could not be read.
      config=undefined;
      config=await readRelayRequest({enabled:true,githubToken:token,fallback:env.ZNECT_PRIVATE_RELAY_PILOT});
    }
    const result = await runPrivatePilot(env,now,config);
    const allowed = new Set(["disabled","outside_window","awaiting_exact_run","missing_recipe_revision","recipe_revision_mismatch","ambiguous_run","awaiting_terminal","published","already_exists","not_published"]);
    const status=allowed.has(result.status) ? result.status : "unknown_status";
    console.log("znect-private-relay:",status);
    await receipt(status);
  } catch (error) {
    const codes = new Map([
      ["Independent private relay credentials required.","credentials_missing_or_conflicting"],
      ["Independent relay credentials required.","credentials_missing_or_conflicting"],
      ["Invalid pilot configuration.","invalid_pilot_config"],
      ["Invalid pilot window.","invalid_pilot_window"],
      ["Scoped run list unavailable.","run_list_unavailable"],
      ["Invalid scoped run list.","invalid_run_list"],
      ["Scoped run list exceeds limit.","run_list_too_large"],
      ["Cannot verify private GitHub destination.","github_access_failed"],
      ["Relay destination is not the expected active private repository.","github_destination_refused"],
      ["Dedicated report branch is not available.","github_branch_unavailable"],
      ["Cannot establish report path availability.","github_path_check_failed"],
      ["CircleCI diagnostics unavailable.","diagnostics_unavailable"],
      ["CI report identity, recipe SHA or completeness envelope mismatch.","diagnostics_identity_mismatch"],
      ["Report creation not confirmed; inspect existing path before retrying.","github_write_unconfirmed"],
      ["Unexpected GitHub creation response; verify path before retrying.","github_write_ambiguous"]
    ]);
    const status=error instanceof Error ? codes.get(error.message) ?? "relay_failed" : "relay_failed";
    console.error("znect-private-relay:",status);
    await receipt(status);
    // Preserve failed invocation status, without propagating untrusted details.
    throw new Error("Private scheduled relay failed.");
  }
}
