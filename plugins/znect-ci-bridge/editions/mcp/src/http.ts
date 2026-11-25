// Local development / machine-client endpoint only. No public OAuth yet.
import { createServer } from "node:http";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { safeEqual } from "../../../src/security";
import { buildServer, configuration } from "./server";
import { bridgeHealth } from "../../../src/bridge-info";
import { mcpLanding, connectionCsp } from "../../../src/connection-panel";
const env = configuration();
const access = process.env.MCP_ACCESS_TOKEN;
if (!access || access.length < 32 || access === env.CIRCLECI_TOKEN) throw new Error("Set a separate MCP_ACCESS_TOKEN (at least 32 characters).");
const port = Number(process.env.PORT ?? "8788");
if (!Number.isInteger(port) || (port !== 0 && port < 1024) || port > 65535) throw new Error("Invalid PORT.");
const handler = toNodeHandler(createMcpHandler(() => buildServer(env,false,"loopback-http")));
let active = 0;
const server = createServer(async (req, res) => {
  const reject = (code: number) => { res.writeHead(code, { "Cache-Control": "no-store" }); res.end(); };
  try {

    const address = server.address();
    if (!address || typeof address === "string") return reject(503);
    const boundPort = address.port;
    if (req.headers.host !== `127.0.0.1:${boundPort}` && req.headers.host !== `localhost:${boundPort}`) return reject(403);
    if (req.headers.origin !== undefined) return reject(403);
    if(req.method==="GET"&&req.url==="/health"){res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify(bridgeHealth("mcp","loopback-http")));return;}
    if(req.method==="GET"&&req.url==="/"){res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Content-Security-Policy":connectionCsp()});res.end(mcpLanding("loopback-http"));return;}
    if (req.url !== "/mcp") return reject(404);
    if (!["GET","POST","DELETE"].includes(req.method ?? "")) return reject(405);
    res.setHeader("Cache-Control","no-store");
    const match = /^Bearer (.+)$/i.exec(req.headers.authorization ?? "");
    if (!(await safeEqual(match?.[1] ?? "", access))) return reject(401);
    if (active >= 4) return reject(429);
    // Require a bounded Content-Length for POST in this local candidate.
    if (req.method === "POST") {
      const n = Number(req.headers["content-length"]);
      if (!Number.isSafeInteger(n) || n < 0 || n > 65536 || req.headers["transfer-encoding"]) return reject(413);
    }
    active++;
    let released = false;
    const release = () => { if (!released) { released = true; active--; } };
    res.once("close", release);
    res.once("finish", release);
    try { await handler(req, res); } catch { release(); if (!res.headersSent) reject(500); else res.destroy(); }
  } catch { if (!res.headersSent) reject(500); else res.destroy(); }
});
server.requestTimeout = 30_000;
server.headersTimeout = 10_000;
server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Unable to determine local server port.");
  console.error("Znect CI Bridge MCP local endpoint: http://127.0.0.1:" + address.port + "/mcp");
});
