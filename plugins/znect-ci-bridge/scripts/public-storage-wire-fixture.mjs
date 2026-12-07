// Test-only, independently encoded synthetic records in the deployed v1 storage
// wire format; no archived runtime, provider credential export or remote storage.
// Schema provenance: 32b18c7ac1b18e43fbdd69fde8b4be2838c90745:
// src/public-sessions.ts and src/managed-setup.ts. Only native 2.0 is executed.
import assert from "node:assert/strict";
import {createHash,createHmac,createCipheriv,randomBytes} from "node:crypto";
const mac=(secret,text)=>createHmac("sha256",secret).update(text,"utf8").digest("hex");
const locator=(secret,mode,token)=>"manual:"+mode+":"+mac(secret,"znect-public-manual-v1:"+mode+":"+token);
const cap=(secret,id,mode)=>id+"."+mac(secret,"znect-public-cap-v1:"+mode+":"+id);
function envelope(secret,id,value){
 const key=createHash("sha256").update("znect-setup-v1\0"+secret+":"+id,"utf8").digest();
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key,iv);
 cipher.setAAD(Buffer.from("znect-setup-v1","utf8"));
 const data=Buffer.concat([cipher.update(JSON.stringify(value),"utf8"),cipher.final(),cipher.getAuthTag()]);
 return {iv:iv.toString("base64"),data:data.toString("base64")};
}
export async function assertPublicStorageWireCompatibility(mf,{origin,projects,providerCalls}){
 const secret="a".repeat(64),otherSecret="0".repeat(64),ns=await mf.getDurableObjectNamespace("PUBLIC_SESSION_STORE"),owners=projects.slice(0,2);
 assert.equal(owners.length,2);
 const checks=[];let requestCount=0;
 const pass=n=>checks.push(n);
 const store=(id)=>ns.get(ns.idFromName(id));
 const access=async(id,path,method="GET",body)=>store(id).fetch("https://public-session/"+path,{method,...(body?{body:JSON.stringify(body)}:{})});
 const put=async(id,path,data)=>assert.equal((await access(id,path,"POST",data)).status,201);
 const readRecord=async(id,path)=>{const r=await access(id,path);assert.equal(r.status,200);return r.json();};
 const ownerConfig=(p,id)=>({CIRCLECI_TOKEN:p.secret,WEB_ACCESS_TOKEN:cap(secret,id,"web"),MCP_ACCESS_TOKEN:cap(secret,id,"mcp"),ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:"project-1",name:p.name,repositories:[{fullName:"Example/"+p.name}],components:[],connections:[{id:"circleci",provider:"circleci",projectSlug:p.slug}]}]})});
 const rpcBody=(name,args)=>({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});
 const request=async(mode,token,path,method="GET",payload,ip="192.0.2.111")=>{
  requestCount++;assert.ok(requestCount<=80,"fixture request budget");
  const rpc=path==="/mcp";
  const h={...(!rpc?{origin}:{}),"cf-connecting-ip":ip,accept:"application/json, text/event-stream",...(token?{authorization:"Bearer "+token}:{}),...(payload?{"content-type":"application/json"}:{}),...(rpc?{"MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":payload.params.name}:{})};
  return mf.dispatchFetch(origin+path,{method,headers:h,...(payload?{body:JSON.stringify(payload)}:{})});
 };
 async function json(r,status=200){
  assert.equal(r.status,status);
  if(status!==200){await r.body?.cancel();return null;}
  const raw=await r.text();for(const p of owners)assert.ok(!raw.includes(p.secret));
  if((r.headers.get("content-type")||"").includes("text/event-stream")){
   const rpc=raw.split(/\r?\n/).filter(l=>l.startsWith("data:")).map(l=>JSON.parse(l.slice(5))).find(x=>x.id===1);
   assert.ok(rpc&&!rpc.error&&!rpc.result?.isError);return JSON.parse(rpc.result.content[0].text);
  }
  const x=JSON.parse(raw);if(x.jsonrpc){assert.equal(x.id,1);assert.ok(!x.error&&!x.result?.isError);return JSON.parse(x.result.content[0].text);}return x;
 }
 const list=async(mode,token,status=200,ip)=>json(await (mode==="web"?request(mode,token,"/api/v1/projects","GET",undefined,ip):request(mode,token,"/mcp","POST",rpcBody("list_projects",{}),ip)),status);
 const scope=(x,p)=>{assert.equal(x.projects.length,1);assert.equal(x.projects[0].name,p.name);assert.equal(x.projects[0].connections[0].provider,"circleci");};
 const identity=async(mode,token)=>{const x=await json(await (mode==="web"?request(mode,token,"/api/v1/bridge"):request(mode,token,"/mcp","POST",rpcBody("get_bridge_info",{}))));assert.equal(x.product_version,"2.0.0");assert.equal(x.active_mode,mode==="web"?"standard":"mcp");assert.equal(x.client_authentication,"verified_for_this_request");};
 const health=await json(await request("web",null,"/health"));
 assert.equal(health.product_version,"2.0.0");assert.equal(health.legacy_backend,"not_configured");pass("native_2_0_no_legacy_binding");
 const saved=[];
 // Two actual storage locator schemes, each with a separate Web and MCP record.
 for(const [scheme,p] of [["shared",owners[0]],["mode-specific",owners[1]]]){
  for(const mode of ["web","mcp"]){
   const token=randomBytes(32).toString("hex"),id=locator(secret,scheme==="shared"?"shared":mode,token),internal=randomBytes(32).toString("hex");
   const value={...ownerConfig(p,internal),[mode==="web"?"PUBLIC_MANUAL_WEB_ALIAS":"PUBLIC_MANUAL_MCP_ALIAS"]:id};
   const record={envelope:envelope(secret,id,value)};
   await put(id,"connection",record);saved.push({scheme,p,mode,token,id,record});
  }
 }
 const tempId=randomBytes(32).toString("hex"),tempWeb=cap(secret,tempId,"web"),tempMcp=cap(secret,tempId,"mcp"),tempManual=randomBytes(32).toString("hex"),tempAlias=locator(secret,"web",tempManual),expires=Date.now()+3600000;
 const tempRecord={expires,envelope:envelope(secret,tempId,{...ownerConfig(owners[0],tempId),PUBLIC_MANUAL_WEB_ALIAS:tempAlias})};
 await put(tempAlias,"alias",{id:tempId,expires});await put(tempId,"session",tempRecord);
 pass("independently_encoded_saved_and_temporary_records");
 for(const s of saved){
  const before=providerCalls.length;
  await identity(s.mode,s.token);scope(await list(s.mode,s.token),s.p);
  assert.equal(providerCalls.length,before,"saved authentication used provider discovery");
  await list(s.mode==="web"?"mcp":"web",s.token,401);
  assert.deepEqual(await readRecord(s.id,"connection"),s.record);
 }
 pass("four_existing_saved_keys_scope_and_wrong_mode");
 scope(await list("web",tempWeb),owners[0]);scope(await list("mcp",tempMcp),owners[0]);scope(await list("web",tempManual),owners[0]);
 await list("mcp",tempManual,401);await list("web",tempMcp,401);await list("mcp",tempWeb,401);
 assert.deepEqual(await readRecord(tempId,"session"),tempRecord);pass("existing_temporary_capabilities_and_old_alias");
 for(const mode of ["web","mcp"]){
  const p=owners[0];scope(await list(mode,"circleci-"+mode+":"+p.secret,200,"192.0.2.112"),p);
  await list(mode==="web"?"mcp":"web","circleci-"+mode+":"+p.secret,401,"192.0.2.112");
 }
 pass("direct_api_coexists");
 const rejectedBefore=providerCalls.length;
 const badToken=randomBytes(32).toString("hex"),badId=locator(secret,"shared",badToken),badInternal=randomBytes(32).toString("hex");
 const badRecord={envelope:envelope(otherSecret,badId,{...ownerConfig(owners[0],badInternal),PUBLIC_MANUAL_WEB_ALIAS:badId})};
 await put(badId,"connection",badRecord);await list("web",badToken,401);assert.equal(providerCalls.length,rejectedBefore);
 assert.deepEqual(await readRecord(badId,"connection"),badRecord);
 assert.equal((await access(badId,"connection","DELETE",{expectedIv:badRecord.envelope.iv})).status,204);
 const tamperedToken=randomBytes(32).toString("hex"),tamperedId=locator(secret,"shared",tamperedToken);
 const tamperedRecord={envelope:envelope(secret,tamperedId,{...ownerConfig(owners[0],badInternal),PUBLIC_MANUAL_MCP_ALIAS:tamperedId})};
 const data=Buffer.from(tamperedRecord.envelope.data,"base64");data[data.length-1]^=1;tamperedRecord.envelope.data=data.toString("base64");
 await put(tamperedId,"connection",tamperedRecord);await list("mcp",tamperedToken,401);assert.equal(providerCalls.length,rejectedBefore);
 assert.equal((await access(tamperedId,"connection","DELETE",{expectedIv:tamperedRecord.envelope.iv})).status,204);
 pass("wrong_encryption_key_and_tamper_denied");
 assert.equal((await request("web",tempWeb,"/public/session","DELETE")).status,204);
 await list("web",tempWeb,401);await list("mcp",tempMcp,401);await list("web",tempManual,401);
 for(const s of saved){scope(await list(s.mode,s.token),s.p);assert.deepEqual(await readRecord(s.id,"connection"),s.record);}
 pass("temporary_revoke_does_not_change_saved_records");
 for(const [scheme,first] of [["shared","web"],["mode-specific","mcp"]]){
  const a=saved.find(s=>s.scheme===scheme&&s.mode===first),b=saved.find(s=>s.scheme===scheme&&s.mode!==first);
  assert.equal((await request(a.mode,a.token,"/public/connection/"+a.mode,"DELETE",undefined,"192.0.2.113")).status,204);
  await list(a.mode,a.token,401,"192.0.2.113");scope(await list(b.mode,b.token,200,"192.0.2.113"),b.p);
  assert.deepEqual(await readRecord(b.id,"connection"),b.record);
  assert.equal((await request(b.mode,b.token,"/public/connection/"+b.mode,"DELETE",undefined,"192.0.2.113")).status,204);await list(b.mode,b.token,401,"192.0.2.113");
 }
 for(const mode of ["web","mcp"])scope(await list(mode,"circleci-"+mode+":"+owners[0].secret,200,"192.0.2.112"),owners[0]);
 pass("both_saved_revocation_orders_preserve_direct_api");
 assert.equal(checks.length,8);
 return {format:"v1-wire-to-native-v2",checks,passed:checks.length,total:8,saved_records:4,temporary_records:1,old_aliases:1,sqlite:true,external_network:false,old_runtime_executed:false,actual_hosted_records_verified:false,request_count:requestCount};
}
