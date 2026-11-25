// Optional operator-authorized scheduled report relay. No public write route.
import { pollPilot } from "../scripts/private-pilot-scheduler.mjs";
import { relayPrivateReport } from "../scripts/private-report-relay.mjs";
import { handleReadOnlyRequest, type ReadApiEnv } from "./read-api";

export interface PrivatePilotEnv extends ReadApiEnv {
  ZNECT_PRIVATE_RELAY_ENABLED?: string;
  ZNECT_PRIVATE_RELAY_PILOT?: string;
  ZNECT_PRIVATE_RELAY_GITHUB_TOKEN?: string;
}
const ORIGIN = "https://znect-ci-bridge.znect699.workers.dev";
const SCOPE = "project_id=znect-build&connection_id=circleci-main";
const DEST = "/repos/Znect-god/znect-build";
export async function runPrivatePilot(env: PrivatePilotEnv, now = Date.now()): Promise<{status:string}> {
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
  return pollPilot({enabled:true,config:env.ZNECT_PRIVATE_RELAY_PILOT,now,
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
