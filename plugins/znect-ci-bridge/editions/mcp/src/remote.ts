// Standalone HTTPS resource server. No Cloudflare/Standard dependency.
// Do not expose until external issuer, TLS certificate and operator acceptance are configured.
import { createServer, type ServerOptions } from "node:https";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import type { ReadApiEnv } from "../../../src/read-api";
import { buildServer, configuration } from "./server";
import { authorize, challenge, oauthConfiguration, protectedResourceMetadata, scopeOAuthEnvironment, oauthIsKnownCredential, type OAuthConfig } from "./oauth";
import { bridgeHealth, healthCors } from "../../../src/bridge-info";
import { connectionCsp, mcpLanding } from "../../../src/connection-panel";

export function createRemoteServer(tls:ServerOptions,config:OAuthConfig,env:ReadApiEnv,fetcher:typeof fetch=fetch,configuredPeer?:string){
  const resource=new URL(config.resource);
  // Bounded process-wide admission; no unbounded map keyed by user-controlled values.
  let active=0,used=0,windowStart=Date.now();
  const server=createServer({...tls,minVersion:"TLSv1.2",maxHeaderSize:16384},async(req,res)=>{
    const reject=(status:number,headers:Record<string,string>={})=>{res.writeHead(status,{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...headers});res.end();};
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","no-referrer");
    try{
      // Ignore proxy-forwarded identity and host headers. TLS terminates in this process.
      if(req.headers.host!==resource.host)return reject(403);
      if(req.method==="GET"&&req.url==="/health"){
        const cors=healthCors(req.headers.origin,configuredPeer);
        if(req.headers.origin!==undefined&&req.headers.origin!==resource.origin&&!cors["Access-Control-Allow-Origin"])return reject(403);
        res.writeHead(200,{"Content-Type":"application/json; charset=utf-8",...cors});return res.end(JSON.stringify(bridgeHealth("mcp","oauth-https")));
      }
      if(req.headers.origin!==undefined&&req.headers.origin!==resource.origin)return reject(403);
      if(req.method==="GET"&&req.url==="/"){
        res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":connectionCsp(configuredPeer)});
        return res.end(mcpLanding("oauth-https",configuredPeer));
      }
      if(req.method==="GET"&&(req.url==="/.well-known/oauth-protected-resource/mcp"||req.url==="/.well-known/oauth-protected-resource")){
        res.writeHead(200,{"Content-Type":"application/json; charset=utf-8"});return res.end(JSON.stringify(protectedResourceMetadata(config)));
      }
      if(req.url!=="/mcp")return reject(404);
      if(!["GET","POST","DELETE"].includes(req.method??""))return reject(405,{"Allow":"GET, POST, DELETE"});
      if(req.method==="POST"){
        const raw=req.headers["content-length"];
        if(typeof raw!=="string"||!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<1||Number(raw)>65536||req.headers["transfer-encoding"])return reject(413);
        if(!/^application\/json(?:;|$)/i.test(req.headers["content-type"]??""))return reject(415);
      }
      const now=Date.now();
      if(now-windowStart>=60000){windowStart=now;used=0;}
      if(active>=4||used>=60)return reject(429,{"Retry-After":"60"});
      used++;active++;
      // Hold admission until handler finishes, even on client disconnect.
      try{
        const supplied=/^Bearer (.+)$/i.exec(req.headers.authorization??"")?.[1];
        if(supplied&&supplied.length<=8192&&await oauthIsKnownCredential(supplied,env,config.clientSecret))return reject(401,{"WWW-Authenticate":challenge(config,{ok:false,status:401,reason:"invalid_token"})});
        const auth=await authorize(req.headers.authorization,config,fetcher);
        if(!auth.ok){
          if(auth.status===503)return reject(503,{"Retry-After":"5"});
          return reject(auth.status,{"WWW-Authenticate":challenge(config,auth)});
        }
        if(req.destroyed||res.destroyed)return;
        // A configured subject policy is applied before tool registration.
        // The incoming OAuth credential is redaction-only, never provider auth.
        const bearer=req.headers.authorization!.slice(7);
        const scoped=scopeOAuthEnvironment(config,auth.subject,{...env,MCP_REQUEST_ACCESS_TOKEN:bearer,MCP_INTROSPECTION_CLIENT_SECRET:config.clientSecret});
        if(!scoped)return reject(403);
        const handler=toNodeHandler(createMcpHandler(()=>buildServer(scoped,true)));
        await handler(req,res);
      }finally{active--;}
    }catch{if(!res.headersSent)reject(500);else res.destroy();}
  });
  server.requestTimeout=30000;
  server.headersTimeout=10000;
  server.keepAliveTimeout=5000;
  server.maxConnections=32;
  server.setTimeout(75000,socket=>socket.destroy());
  return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const config=oauthConfiguration(process.env);
    const env=configuration();
    const certFile=process.env.MCP_TLS_CERT_FILE,keyFile=process.env.MCP_TLS_KEY_FILE;
    if(!certFile||!keyFile)throw new Error("TLS certificate and private key files are required.");
    const port=Number(process.env.MCP_HTTPS_PORT??"8443");
    const host=process.env.MCP_BIND_HOST??"127.0.0.1";
    if(!Number.isInteger(port)||port<1||port>65535||!["127.0.0.1","0.0.0.0","::1","::"].includes(host))throw new Error("Invalid HTTPS listener configuration.");
    const server=createRemoteServer({cert:readFileSync(certFile),key:readFileSync(keyFile)},config,env,fetch,process.env.STANDARD_PEER_ORIGIN);
    server.listen(port,host,()=>console.error("Znect CI Bridge MCP HTTPS resource server started."));
    server.on("error",()=>{console.error("Unable to start HTTPS resource server.");process.exitCode=1;});
  }catch{console.error("MCP HTTPS startup failed. Check protected issuer, registry and TLS configuration.");process.exitCode=1;}
}
