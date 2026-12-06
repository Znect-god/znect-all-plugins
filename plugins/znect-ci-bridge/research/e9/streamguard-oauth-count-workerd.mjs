// Real OAuth Worker call accounting via per-request wrappers, no credentials logged.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,mkdirSync,copyFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [base,candidate,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(base&&candidate&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),prior=join(root,'streamguard-oauth-final-workerd.mjs');
const bytes=readFileSync(prior);assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),'928b96d84a192f061684f38bf1a1683be1cec383');
const tmp=mkdtempSync(join(tmpdir(),'streamguard-oauth-count-'));
const wrapper=String.raw`
import product from './product.js';export * from './product.js';
export default {async fetch(request,env,ctx){
 if(new URL(request.url).pathname!=='/mcp/oauth')return product.fetch(request,env,ctx);
 const counts={session:0,oauthStorage:0,quota:0,admission:0,read:0};
 const wrap=(ns,kind)=>({idFromName:n=>ns.idFromName(n),get:id=>({fetch:async(url,init)=>{
   const p=new URL(typeof url==='string'?url:url.url).pathname;
   counts[kind==='quota'&&p==='/oauth-storage-v1'?'oauthStorage':kind]++;
   return ns.get(id).fetch(url,init);
 }})});
 const testEnv={...env,PUBLIC_SESSION_STORE:wrap(env.PUBLIC_SESSION_STORE,'session'),PUBLIC_QUOTA_STORE:wrap(env.PUBLIC_QUOTA_STORE,'quota'),
  PUBLIC_ADMISSION_LIMITER:{limit:async v=>{counts.admission++;return env.PUBLIC_ADMISSION_LIMITER.limit(v);}},
  PUBLIC_READ_LIMITER:{limit:async v=>{counts.read++;return env.PUBLIC_READ_LIMITER.limit(v);}}};
 const response=await product.fetch(request,testEnv,ctx);
 const output=new Response(response.body,response);
 for(const [k,v] of Object.entries(counts))output.headers.set('x-fixture-'+k,String(v));
 return output;
}};
`;
let s=bytes.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace("const options={modules:[{type:'ESModule',path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),","const options={modules:[{type:'ESModule',path:resolve(bundle)},{type:'ESModule',path:join(dirname(resolve(bundle)),'product.js')}],modulesRoot:dirname(resolve(bundle)),");
replace("import {resolve,dirname} from 'node:path';","import {resolve,dirname,join} from 'node:path';");
replace("const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));","const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(join(dirname(resolve(p)),'product.js'))).digest('hex'));");
replace(" const result={status:r.status,marker:body.includes(marker),provider_calls:a.calls.length,content_type:r.headers.get('content-type'),invalid_token:/invalid_token/.test(r.headers.get('www-authenticate')??'')};"," const counts=Object.fromEntries(['session','oauthStorage','quota','admission','read'].map(k=>{const h=r.headers.get('x-fixture-'+k);assert(h!==null);const v=Number(h);assert(Number.isSafeInteger(v)&&v>=0);return [k,v];}));\n const result={status:r.status,marker:body.includes(marker),provider_calls:a.calls.length,counts,observed_calls:a.calls.length+Object.values(counts).reduce((x,y)=>x+y,0),content_type:r.headers.get('content-type'),invalid_token:/invalid_token/.test(r.headers.get('www-authenticate')??'')};");
replace("kind:'streamguard-oauth-final-workerd'","kind:'streamguard-oauth-count-workerd'");
replace("limitations:'Actual bundled local Worker, real OAuth library and DO SQLite storage, fake provider/client. Four managed MCP connection types. Full response is buffered before repeat token and parent validation; no atomicity between checks or delivery. No external client/SSE streaming/expiry race/hosted resource or billed subrequest acceptance. Post-dispatch deadline and byte cap are fixture policies, not adopted. No production changes.'","limitations:'Observed per-request binding calls and synthetic provider requests. OAuth storage DO calls counted separately from quota namespace other paths. Limiter calls included as observations, not billed subrequests or SQL row usage. Concurrent revoke/setup calls excluded by per-request wrappers; client metadata service excluded by original fixture provider counter. No hosted/atomic revocation/resource claim.'");
const generated=join(root,'streamguard-oauth-count-generated.mjs');
try{
 const wrappers=[base,candidate].map((p,i)=>{const dir=join(tmp,String(i));mkdirSync(dir);copyFileSync(p,join(dir,'product.js'));const w=join(dir,'wrapper.mjs');writeFileSync(w,wrapper);return w;});
 writeFileSync(generated,s,{flag:'wx'});
 const output=execFileSync(process.execPath,[generated,...wrappers,receipt],{encoding:'utf8',timeout:120000,maxBuffer:2*1024*1024});process.stdout.write(output);
 const result=JSON.parse(readFileSync(receipt,'utf8'));assert.equal(result.rows.length,24);
 const normal=result.rows.filter(x=>x.scenario==='normal');
 for(const b of normal.filter(x=>x.arm==='baseline')){
  const c=normal.find(x=>x.kind===b.kind&&x.arm==='candidate');assert(c);assert.equal(c.result.provider_calls,b.result.provider_calls);
  assert(c.result.counts.oauthStorage>b.result.counts.oauthStorage);
  assert(c.result.counts.session>b.result.counts.session);
 }
}finally{rmSync(generated,{force:true});rmSync(tmp,{recursive:true,force:true});}
