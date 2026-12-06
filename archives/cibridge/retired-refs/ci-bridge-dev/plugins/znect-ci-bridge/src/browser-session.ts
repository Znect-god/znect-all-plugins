// Separate browser-only, revocable cookie sessions. Existing REST/MCP bearer routes are unchanged.
import {safeEqual} from "./security";
import type {SetupEnv} from "./managed-setup";
type Mode="web"|"mcp";
const ttl=7*24*60*60,hex=/^[a-f0-9]{64}$/;
const enc=new TextEncoder();
const digest=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(value)))).map(x=>x.toString(16).padStart(2,"0")).join("");
const cookieName=(mode:Mode)=>"__Host-znect-"+mode+"-session";
const cookie=(mode:Mode,id:string,age:number)=>cookieName(mode)+"="+id+"; Path=/; Max-Age="+age+"; Secure; HttpOnly; SameSite=Strict";
const response=(status:number,value?:unknown,setCookie?:string)=>new Response(value===undefined?null:JSON.stringify(value),{status,headers:{"cache-control":"no-store","content-type":"application/json","x-content-type-options":"nosniff","referrer-policy":"no-referrer",...(setCookie?{"set-cookie":setCookie}:{})}});
function suppliedCookie(request:Request,mode:Mode){
 const name=cookieName(mode)+"=",values=(request.headers.get("cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(name)).map(x=>x.slice(name.length));
 return values.length===1&&hex.test(values[0])?values[0]:null;
}
function isMode(v:unknown):v is Mode{return v==="web"||v==="mcp";}
function safeBrowser(request:Request,url:URL){
 const origin=request.headers.get("origin"),site=request.headers.get("sec-fetch-site");
 return url.protocol==="https:"&&request.headers.get("x-znect-browser")==="1"&&
  (!site||site==="same-origin")&&(request.method==="GET"?(!origin||origin===url.origin):origin===url.origin);
}
function getToken(env:SetupEnv,mode:Mode){return mode==="web"?env.WEB_ACCESS_TOKEN:env.MCP_ACCESS_TOKEN;}
function store(env:SetupEnv){const n=env.SETUP_STORE;if(!n)throw Error("browser session store unavailable");return n.get(n.idFromName("browser-sessions-v1"));}
async function storeCall(env:SetupEnv,action:string,value:Record<string,unknown>){
 return store(env).fetch("https://setup-store/browser-session/"+action,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(value)});
}
export function initBrowserSessionStorage(sql:SqlStorage){
 sql.exec("CREATE TABLE IF NOT EXISTS browser_sessions (id TEXT PRIMARY KEY, mode TEXT NOT NULL, generation TEXT NOT NULL, expires INTEGER NOT NULL)");
 sql.exec("CREATE INDEX IF NOT EXISTS browser_sessions_expiry ON browser_sessions(expires)");
}
export async function browserSessionStorage(request:Request,sql:SqlStorage):Promise<Response>{
 const action=new URL(request.url).pathname.split("/").pop();
 if(request.method!=="POST"||!["create","lookup","revoke"].includes(action||""))return response(405);
 // This endpoint is reachable only through the private Durable Object binding.
 let data:any;try{const raw=await request.text();if(raw.length>1024)return response(400);data=JSON.parse(raw);}catch{return response(400);}
 if(!data||typeof data!=="object"||!hex.test(data.id||"")||!isMode(data.mode)||!hex.test(data.generation||""))return response(400);
 const now=Math.floor(Date.now()/1000);
 sql.exec("DELETE FROM browser_sessions WHERE expires<=?",now);
 if(action==="lookup"){
  const row=sql.exec("SELECT id FROM browser_sessions WHERE id=? AND mode=? AND generation=? AND expires>?",data.id,data.mode,data.generation,now).toArray();
  return response(row.length===1?204:401);
 }
 if(action==="revoke"){
  sql.exec("DELETE FROM browser_sessions WHERE id=? AND mode=? AND generation=?",data.id,data.mode,data.generation);
  return response(204);
 }
 if(!Number.isSafeInteger(data.expires)||data.expires<=now||data.expires>now+ttl||!(data.previous===null||typeof data.previous==="string"&&hex.test(data.previous)))return response(400);
 if(data.previous)sql.exec("DELETE FROM browser_sessions WHERE id=? AND mode=? AND generation=?",data.previous,data.mode,data.generation);
 const count=sql.exec("SELECT COUNT(*) AS n FROM browser_sessions WHERE mode=? AND generation=?",data.mode,data.generation).toArray()[0];
 if(Number(count?.n)>=32)return response(429);
 const all=sql.exec("SELECT COUNT(*) AS n FROM browser_sessions").toArray()[0];
 if(Number(all?.n)>=128)return response(429);
 const created=sql.exec("INSERT OR IGNORE INTO browser_sessions(id,mode,generation,expires) VALUES (?,?,?,?) RETURNING id",data.id,data.mode,data.generation,data.expires).toArray();
 return response(created.length===1?201:409);
}
export async function resolveBrowserSession(request:Request,env:SetupEnv,combined:boolean):Promise<{request:Request;response?:Response}>{
 const url=new URL(request.url),path=url.pathname;
 const result=(r:Response)=>({request,response:r});
 if(!path.startsWith("/browser/"))return {request};
 const session=path==="/browser/session";
 const mode=session?url.searchParams.get("mode"):path.startsWith("/browser/api/v1/")?"web":path==="/browser/mcp"?"mcp":null;
 if(!isMode(mode)||mode==="mcp"&&!combined)return result(response(404));
 if(session&&([...url.searchParams.keys()].length!==1||url.searchParams.getAll("mode").length!==1))return result(response(400));
 if(!safeBrowser(request,url))return result(response(403));
 if(session?!["GET","POST","DELETE"].includes(request.method):mode==="web"?request.method!=="GET":request.method!=="POST")return result(response(405));
 const token=getToken(env,mode);
 // The browser may connect with a direct bearer before choosing to remember it.
 // Exact same-origin and method were checked above. Existing MCP authentication and rate limits still apply.
 if(!session&&mode==="mcp"&&request.headers.has("authorization")){
  if(request.headers.has("cookie"))return result(response(400));
  const target=new URL(request.url);target.pathname="/mcp";
  const headers=new Headers(request.headers);headers.delete("origin");headers.delete("x-znect-browser");
  return {request:new Request(new Request(target,request),{headers})};
 }
 if(!env.SETUP_STORE||typeof token!=="string"||token.length<32||token.length>512||!/^[!-~]+$/.test(token))return result(response(503));
 try{
  const limiter=env.API_RATE_LIMITER??env.MCP_RATE_LIMITER;
  if(!limiter)return result(response(503));
  const rate=await limiter.limit({key:await digest("browser-session:"+String(request.headers.get("cf-connecting-ip")||"unknown"))});
  if(!rate.success)return result(response(429));
  const generation=await digest("znect-browser-session-v1\0"+url.origin+"\0"+mode+"\0"+token);
  const old=suppliedCookie(request,mode),oldHash=old?await digest(old):null;
  if(session&&request.method==="POST"){
   const supplied=/^Bearer (.+)$/.exec(request.headers.get("authorization")||"")?.[1]||"";
   if(supplied.length>512||!await safeEqual(supplied,token))return result(response(401));
   const id=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,"0")).join("");
   const r=await storeCall(env,"create",{id:await digest(id),mode,generation,expires:Math.floor(Date.now()/1000)+ttl,previous:oldHash});
   return result(r.status===201?response(201,{remembered:true,expires_in:ttl},cookie(mode,id,ttl)):response(r.status===429?429:503));
  }
  if(request.headers.has("authorization"))return result(response(400));
  if(session&&request.method==="DELETE"){
   if(oldHash){const r=await storeCall(env,"revoke",{id:oldHash,mode,generation});if(r.status!==204)return result(response(503));}
   return result(response(204,undefined,cookie(mode,"",0)));
  }
  if(!oldHash)return result(response(401));
  const checked=await storeCall(env,"lookup",{id:oldHash,mode,generation});
  if(checked.status!==204)return result(response(checked.status===401?401:503));
  if(session)return result(response(200,{remembered:true}));
  // Internal translation only. No cookie authentication on external /api or /mcp routes.
  const target=new URL(request.url);target.pathname=path.slice("/browser".length);
  const headers=new Headers(request.headers);headers.delete("cookie");headers.delete("x-znect-browser");
  // The original browser Origin was already checked against the exact HTTPS URL.
  // This is an internal bearer dispatch, not an external MCP client request.
  // Do not forward browser Origin into the SDK, which revalidates it against the internal transport host.
  if(mode==="mcp")headers.delete("origin");
  headers.set("authorization","Bearer "+token);
  return {request:new Request(new Request(target,request),{headers})};
 }catch{return result(response(503));}
}
