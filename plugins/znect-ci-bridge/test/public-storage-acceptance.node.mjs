import test from "node:test";
import assert from "node:assert/strict";
import {createStorageAcceptance} from "../scripts/public-storage-acceptance.mjs";
const q={source_sha:"a".repeat(40),baseline_source:"b".repeat(40),uploaded_version:"123e4567-e89b-42d3-a456-426614174030"},pat="fixture-pat",tw="1".repeat(64)+"."+"2".repeat(64),tm="1".repeat(64)+"."+"3".repeat(64);
function fixture({wrongVersion=false,collision=false,loseNew=false}={}){
 let records=new Map(),session=null,calls=[],created=0;
 const send=(v,status=200)=>Response.json(v,{status}),no=(status=401)=>new Response(null,{status});
 const fetcher=async(url,opt)=>{
  const u=new URL(url),h=new Headers(opt.headers),token=h.get("authorization")?.slice(7),preview=!!h.get("Cloudflare-Workers-Version-Overrides"),b=opt.body?JSON.parse(opt.body):null,p=u.pathname,m=opt.method;
  assert.equal(u.origin,"https://znect-ci-bridge-public-candidate.znect699.workers.dev");assert.equal(opt.redirect,"error");calls.push({p,m,preview,token,hasPat:b?.circleToken===pat});
  if(p==="/health")return send({service:"znect-ci-bridge-public",status:"ok",mode:"isolated-sessions",legacy_backend:"available",configured_source_sha:preview?q.source_sha:q.baseline_source,product_version:preview&&!wrongVersion?"2.0.0":"1.0.0"});
  if(p==="/public/session"){if(m==="POST"){session={alias:b.manualWebToken,name:b.projects[0].name};return send({webToken:tw,mcpToken:tm,expiresAt:new Date(Date.now()+3600000).toISOString()},201);}if(m==="DELETE"&&token===session?.alias){session=null;return no(204);}return no();}
  const match=/^\/public\/connection\/(web|mcp)(?:\/(verify|check))?$/.exec(p);
  if(match){const [,mode,action]=match;if(m==="POST"&&!action){if(collision&&++created===1)return no(409);records.set(b.accessToken,{mode,name:b.projects[0].name,preview});return send({saved:true,mode,retention:"until_deleted"},201);}
   const rec=records.get(token);if(rec?.mode!==mode||loseNew&&rec.preview&&!preview&&m!=="DELETE"&&action!=="check")return no();
   if(m==="DELETE"){records.delete(token);return no(204);}return send({saved:true,mode,retention:"until_deleted",projects:1});
  }
  const mode=p==="/mcp"?"mcp":"web",rec=records.get(token);
  const name=rec?.mode===mode?rec.name:session&&token===(mode==="web"?tw:tm)?session.name:null;
  if(!name)return no();
  const data={projects:[{id:"project-1",name,connections:[{provider:"circleci",id:"circleci"}]}]};
  return mode==="web"?send(data):send({id:1,result:{content:[{type:"text",text:JSON.stringify(data)}]}});
 };
 return {fetcher,records,calls,session:()=>session};
}
test("old saved and temporary records survive preview and new record survives rollback; all four cleaned",async()=>{
 const f=fixture(),p=createStorageAcceptance(q,pat,f.fetcher);await p.before();const e=await p.preview();assert.equal(e.live_complete,true);await p.after();const result=await p.cleanup();
 assert.deepEqual(result,{confirmed:true,removed:4,unconfirmed:0,checks:{old_records_created:true,old_records_read_by_2_0:true,new_record_created_by_2_0:true,new_record_read_by_1_0:true,old_records_read_after_rollback:true}});assert.equal(f.records.size,0);assert.equal(f.session(),null);
 assert.ok(f.calls.filter(c=>c.m==="DELETE").every(c=>!c.preview&&c.token!==pat));assert.ok(!JSON.stringify(result).includes(pat));
});
test("wrong preview version receives no credentials; old records cleaned",async()=>{
 const f=fixture({wrongVersion:true}),p=createStorageAcceptance(q,pat,f.fetcher);await p.before();await assert.rejects(p.preview(),/runtime_identity_mismatch/);assert.ok(f.calls.filter(c=>c.preview).every(c=>!c.token&&!c.hasPat));const r=await p.cleanup();assert.equal(r.removed,3);assert.equal(r.confirmed,true);
});
test("collision does not delete another record",async()=>{
 const f=fixture({collision:true}),p=createStorageAcceptance(q,pat,f.fetcher);await assert.rejects(p.before(),/test_key_collision/);const r=await p.cleanup();assert.equal(r.removed,1);assert.equal(f.calls.filter(c=>c.m==="DELETE").length,1);
});
test("new record unreadable after rollback is a failure, even with successful cleanup",async()=>{
 const f=fixture({loseNew:true}),p=createStorageAcceptance(q,pat,f.fetcher);await p.before();await p.preview();await assert.rejects(p.after(),/http_401/);const r=await p.cleanup();assert.equal(r.confirmed,true);assert.equal(r.checks.new_record_read_by_1_0,undefined);
});
