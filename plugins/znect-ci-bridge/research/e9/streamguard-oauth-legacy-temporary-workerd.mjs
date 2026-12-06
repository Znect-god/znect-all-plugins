// Research only: real historical temporary locator in local Worker/SQLite.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,mkdirSync,copyFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [base,candidate,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(base&&candidate&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),original=readFileSync(join(root,'streamguard-oauth-final-workerd.mjs'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(original),'928b96d84a192f061684f38bf1a1683be1cec383');
const wrapper=`
import product from './product.js';export * from './product.js';
export default {async fetch(request,env,ctx){
 if(new URL(request.url).pathname!=='/mcp/oauth')return product.fetch(request,env,ctx);
 let parents=0;const ns=env.PUBLIC_SESSION_STORE;
 const wrapped={idFromName:n=>ns.idFromName(n),get:id=>({fetch:async(url,init)=>{parents++;return ns.get(id).fetch(url,init);}})};
 const response=await product.fetch(request,{...env,PUBLIC_SESSION_STORE:wrapped},ctx);
 const output=new Response(response.body,response);output.headers.set('x-fixture-parent-reads',String(parents));return output;
}};
`;
let s=original.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace("import {createHash} from 'node:crypto';","import {createHash,createHmac,webcrypto} from 'node:crypto';");
replace("import {resolve,dirname} from 'node:path';","import {resolve,dirname,join} from 'node:path';");
replace("const options={modules:[{type:'ESModule',path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),","const options={modules:[{type:'ESModule',path:resolve(bundle)},{type:'ESModule',path:join(dirname(resolve(bundle)),'product.js')}],modulesRoot:dirname(resolve(bundle)),");
replace("const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));","const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(join(dirname(resolve(p)),'product.js'))).digest('hex'));");
replace("const persistent=kind.endsWith('saved'),github=kind.startsWith('github');","const persistent=kind.endsWith('saved'),github=kind.startsWith('github'),manualTemp=kind==='circleci-manual-temporary';");
replace("...(persistent?{retain:true,accessToken:manual}:{})};","...(persistent?{retain:true,accessToken:manual}:manualTemp?{manualMcpToken:manual}:{})};");
replace("key=!github&&persistent?manual:data.mcpToken;","key=!github&&(persistent||manualTemp)?manual:data.mcpToken;");
replace(" if(r.status===200){const rpc=", " result.parent_reads=Number(r.headers.get('x-fixture-parent-reads'));\n if(r.status===200){const rpc=");
const pos=s.indexOf('const rows=[];');assert(pos>0);
s=s.slice(0,pos)+String.raw`
const rows=[],controls=[],secret='a'.repeat(64),enc=new TextEncoder();
const locator=(token,mode)=>'manual:'+mode+':'+createHmac('sha256',secret).update('znect-public-manual-v1:'+mode+':'+token).digest('hex');
const aes=async id=>webcrypto.subtle.importKey('raw',await webcrypto.subtle.digest('SHA-256',enc.encode('znect-setup-v1\0'+secret+':'+id)),{name:'AES-GCM'},false,['encrypt','decrypt']);
async function unpack(value,id){
 const raw=await webcrypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(value.iv,'base64'),additionalData:enc.encode('znect-setup-v1')},await aes(id),Buffer.from(value.data,'base64'));
 return JSON.parse(new TextDecoder().decode(raw));
}
async function pack(config,id){
 const iv=webcrypto.getRandomValues(new Uint8Array(12)),data=await webcrypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('znect-setup-v1')},await aes(id),enc.encode(JSON.stringify(config)));
 return {iv:Buffer.from(iv).toString('base64'),data:Buffer.from(data).toString('base64')};
}
async function lookup(a,id){const ns=await a.mf.getDurableObjectNamespace('PUBLIC_SESSION_STORE');return ns.get(ns.idFromName(id));}
async function op(object,path,method,payload,status){
 const r=await object.fetch('https://public-session/'+path,{method,body:JSON.stringify(payload)});
 assert.equal(r.status,status,path+' '+method);await r.body?.cancel();
}
async function seed(a,s){
 const shared=await lookup(a,locator(s.key,'shared')),legacy=await lookup(a,locator(s.key,'mcp'));
 const pr=await shared.fetch('https://public-session/alias');assert.equal(pr.status,200);const pointer=await pr.json();
 const object=await lookup(a,pointer.id),sr=await object.fetch('https://public-session/session');assert.equal(sr.status,200);
 const stored=await sr.json(),config=await unpack(stored.envelope,pointer.id);
 assert.equal(config.PUBLIC_MANUAL_MCP_ALIAS,locator(s.key,'shared'));
 config.PUBLIC_MANUAL_MCP_ALIAS=locator(s.key,'mcp');
 await op(shared,'alias','DELETE',{id:pointer.id},204);
 await op(object,'session','DELETE',{},204);
 await op(object,'session','POST',{expires:stored.expires,envelope:await pack(config,pointer.id)},201);
 await op(legacy,'alias','POST',pointer,201);
 return {shared,legacy,pointer};
}
async function normal(a,s,g,arm,scenario){
 reset(a,g);const result=await read(a,rpc(a,s,g),s,g);
 assert.equal(result.status,200);assert(result.marker);assert.equal(result.provider_calls,3);
 assert.equal(result.parent_reads,arm==='baseline'?5:10);
 controls.push({arm,scenario,result});return result;
}
try{
 const baseline=await launch(baseArg),candidate=await launch(candidateArg);
 for(const scenario of ['pointer_deleted','pointer_expiry_changed','shared_precedence']){
  const pair=[];
  for(const [a,arm] of [[baseline,'baseline'],[candidate,'candidate']]){
   const s=await session(a,'circleci-manual-temporary'),seeded=await seed(a,s),g=await grant(a,s);
   const initial=await normal(a,s,g,arm,scenario+'_normal');
   reset(a,g,'delayed');const pending=rpc(a,s,g);await bounded(a.started.promise,'legacy temporary provider before change');
   if(scenario==='shared_precedence')await op(seeded.shared,'alias','POST',seeded.pointer,201);
   else{
    await op(seeded.legacy,'alias','DELETE',{id:seeded.pointer.id},204);
    if(scenario==='pointer_expiry_changed')await op(seeded.legacy,'alias','POST',{...seeded.pointer,expires:seeded.pointer.expires-1000},201);
   }
   a.gate.resolve();const result=await read(a,pending,s,g);
   assert.equal(result.status,arm==='baseline'?200:401);
   assert.equal(result.marker,arm==='baseline');assert.equal(result.provider_calls,3);
   assert.equal(result.parent_reads,arm==='baseline'?5:scenario==='shared_precedence'?7:9);
   if(arm==='candidate')assert(result.invalid_token);
   rows.push({arm,scenario,result});
   if(scenario!=='pointer_expiry_changed'){
    reset(a,g);const rejected=await rpc(a,s,g,'list_projects',{});assert.equal(rejected.status,401);await rejected.body?.cancel();assert.equal(a.calls.length,0);
    controls.push({arm,scenario:scenario+'_next_denied',status:401,provider_calls:0});
   }
   // Restore the original valid historical pointer; then verify fresh consent.
   if(scenario==='shared_precedence')await op(seeded.shared,'alias','DELETE',{id:seeded.pointer.id},204);
   else{
    if(scenario==='pointer_expiry_changed')await op(seeded.legacy,'alias','DELETE',{id:seeded.pointer.id},204);
    await op(seeded.legacy,'alias','POST',seeded.pointer,201);
   }
   const fresh=await grant(a,s),recovery=await normal(a,s,fresh,arm,scenario+'_recovery');
   assert.equal(initial.payload_sha256,recovery.payload_sha256);
   pair.push(initial.payload_sha256);
  }
  assert.equal(pair[0],pair[1]);
 }
 assert.equal(rows.length,6);assert.equal(controls.length,16);
 const result={kind:'streamguard-oauth-legacy-temporary-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHashes,rows,controls,hosted_verified:false,external_network:false,limitations:'Private fixture migration and historical pointer mutation; no public mutation path asserted. Counts are request-local session binding calls, not billing. No atomic revocation, actual elapsed expiry, client or hosted acceptance.'};
 writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}finally{for(const a of active)a.gate.resolve();await Promise.allSettled(active.map(a=>a.mf.dispose()));}
`;
const tmp=mkdtempSync(join(tmpdir(),'streamguard-oauth-legacy-temporary-'));
const generated=join(root,'streamguard-oauth-legacy-temporary-generated.mjs');
try{
 const wrappers=[base,candidate].map((p,i)=>{const dir=join(tmp,String(i));mkdirSync(dir);copyFileSync(p,join(dir,'product.js'));const w=join(dir,'wrapper.mjs');writeFileSync(w,wrapper);return w;});
 writeFileSync(generated,s,{flag:'wx'});
 const out=execFileSync(process.execPath,[generated,...wrappers,receipt],{encoding:'utf8',timeout:150000,maxBuffer:2*1024*1024});process.stdout.write(out);
}finally{rmSync(generated,{force:true});rmSync(tmp,{recursive:true,force:true});}
