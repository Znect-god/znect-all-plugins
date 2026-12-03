import test from "node:test";
import assert from "node:assert/strict";
import {hostedAuthAcceptance} from "../scripts/hosted-auth-acceptance.mjs";
const sha="a".repeat(40),pat="fixture-pat",legacyWeb="7".repeat(64),legacyMcp="8".repeat(64),org="123e4567-e89b-42d3-a456-426614174030",project="123e4567-e89b-42d3-a456-426614174031";
const tempWeb="1".repeat(64)+"."+"2".repeat(64),tempMcp="1".repeat(64)+"."+"3".repeat(64);
function fixture({wrongSha=false,discoveryFailure=false,productVersion="2.0.0"}={}){
 const calls=[],keys=new Map();let temp=false,alias;
 const list=name=>({projects:[{id:"project-1",name,connections:[{id:"circleci",provider:"circleci"}]}]});
 const fetcher=async(raw,init)=>{
  const u=new URL(raw),h=new Headers(init.headers),token=h.get("authorization")?.slice(7),body=init.body?JSON.parse(init.body):null;
  assert.ok(["https://znect-ci-bridge-public-candidate.znect699.workers.dev","https://znect-ci-bridge.znect699.workers.dev"].includes(u.origin));assert.equal(init.redirect,"error");
  calls.push({origin:u.origin,path:u.pathname,method:init.method,token,override:h.get("Cloudflare-Workers-Version-Overrides")});
  const p=u.pathname,m=init.method;
  const out=(d,status=200)=>Response.json(d,{status}),no=(status=401)=>new Response(null,{status});
  if(p==="/health")return out({service:"znect-ci-bridge-public",status:"ok",configured_source_sha:wrongSha?"b".repeat(40):sha,product_version:productVersion});
  if(p==="/setup")return no(404);
  if(p==="/public/discover"){assert.equal(body.circleToken,pat);if(discoveryFailure)return out({error:"circleci_token_invalid",stage:"organizations",upstream_status:401,secret:pat},422);
   return body.orgId?out({projects:[{id:project,name:"znect-build",repository:"https://github.com/Znect-god/znect-build",circleProject:"gh/Znect-god/znect-build"}],complete:true}):out({organizations:[{id:org,name:"Znect-god",slug:"gh/Znect-god"}]});
  }
  if(p==="/public/session"){if(m==="POST"){temp=true;alias=body.manualWebToken;assert.equal(body.circleToken,pat);return out({webToken:tempWeb,mcpToken:tempMcp,expiresAt:new Date(Date.now()+3600000).toISOString()},201);}if(m==="DELETE"&&temp&&token===alias){temp=false;return no(204);}return no();}
  const match=/^\/public\/connection\/(web|mcp)(?:\/(verify|check))?$/.exec(p);
  if(match){const [,mode,action]=match;if(m==="POST"&&!action){if(token)assert.equal(token,tempWeb);else assert.equal(body.circleToken,pat);keys.set(body.accessToken,mode);return out({mode,saved:true,retention:"until_deleted"},201);}
   if(keys.get(token)!==mode)return no();
   if(m==="DELETE"){keys.delete(token);return no(204);}
   return out({mode,saved:true,retention:"until_deleted",projects:1});
  }
  const mode=p==="/mcp"||p==="/browser/mcp"?"mcp":"web";
  const authorized=keys.get(token)===mode||token===(mode==="mcp"?legacyMcp:legacyWeb)||token==="circleci-"+mode+":"+pat||temp&&token===(mode==="mcp"?tempMcp:tempWeb);
  if(!authorized)return no();
  const data=p==="/api/v1/runs"||body?.params?.name==="list_recent_runs"?{runs:[]}:list("CI Bridge acceptance");
  return mode==="mcp"?out({jsonrpc:"2.0",id:1,result:{content:[{type:"text",text:JSON.stringify(data)}]}}):out(data);
 };
 return {fetcher,calls,keys,isTemp:()=>temp};
}
test("hosted acceptance exercises all auth paths and removes only random test records",async()=>{
 const f=fixture(),r=await hostedAuthAcceptance({expectedSha:sha,pat,legacyWeb,legacyMcp},f.fetcher);
 assert.equal(r.live_complete,true,JSON.stringify(r));assert.equal(f.keys.size,0);assert.equal(f.isTemp(),false);
 assert.equal(f.calls.filter(c=>c.method==="DELETE").length,4);assert.ok(f.calls.filter(c=>c.method==="DELETE").every(c=>c.token!==legacyWeb&&c.token!==legacyMcp&&c.token!==pat));
 assert.ok(!JSON.stringify(r).includes(pat)&&!JSON.stringify(r).includes(tempWeb));
});
test("no secrets are sent to a different source revision",async()=>{
 const f=fixture({wrongSha:true}),r=await hostedAuthAcceptance({expectedSha:sha,pat,legacyWeb,legacyMcp},f.fetcher);
 assert.equal(r.live_complete,false);assert.equal(f.calls.length,1);assert.equal(f.calls[0].token,undefined);
});
test("missing credentials and provider failure are distinguished without logging raw response",async()=>{
 const a=fixture(),missing=await hostedAuthAcceptance({expectedSha:sha},a.fetcher);
 assert.equal(missing.checks.api_organizations.status,"not_run");
 assert.equal(missing.live_complete,false);
 const b=fixture({discoveryFailure:true}),r=await hostedAuthAcceptance({expectedSha:sha,pat},b.fetcher);
 assert.deepEqual(r.checks.api_organizations,{status:"failed",code:"unexpected_http",http:422,provider:{code:"circleci_token_invalid",stage:"organizations",upstream_http:401}});
 assert.ok(!JSON.stringify(r).includes(pat));assert.equal(b.keys.size,0);
});

test("preview binds exact product and override to candidate only",async()=>{
 const v="123e4567-e89b-42d3-a456-426614174030",f=fixture(),r=await hostedAuthAcceptance({expectedSha:sha,expectedVersion:"2.0.0",overrideVersion:v,pat,legacyWeb,legacyMcp},f.fetcher);
 assert.equal(r.live_complete,true);
 assert.ok(f.calls.filter(c=>c.origin.includes("public-candidate")).every(c=>c.override==='znect-ci-bridge-public-candidate="'+v+'"'));
 assert.ok(f.calls.filter(c=>!c.origin.includes("public-candidate")).every(c=>c.override===null));
 const b=fixture({productVersion:"1.0.0"}),bad=await hostedAuthAcceptance({expectedSha:sha,expectedVersion:"2.0.0",overrideVersion:v,pat},b.fetcher);
 assert.equal(bad.live_complete,false);assert.equal(b.calls.length,1);assert.equal(b.calls[0].token,undefined);
 await assert.rejects(hostedAuthAcceptance({expectedSha:sha,overrideVersion:v},f.fetcher));
});
