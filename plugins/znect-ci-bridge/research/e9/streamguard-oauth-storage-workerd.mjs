// Real OAuth library + SQLite adapter: faults in the second actual get only.
// No credentials, storage keys/values, or internal fault controls in product.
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
const tmp=mkdtempSync(join(tmpdir(),'streamguard-oauth-storage-'));
const wrapper=String.raw`
import product from './product.js';export * from './product.js';
export default {async fetch(request,env,ctx){
 if(new URL(request.url).pathname!=='/mcp/oauth')return product.fetch(request,env,ctx);
 const fault=request.headers.get('x-fixture-storage-fault')||'';
 let gets=0,writes=0,injected=0,parents=0,other=0;const ns=env.PUBLIC_QUOTA_STORE,session=env.PUBLIC_SESSION_STORE;
 const wrapped={idFromName:n=>ns.idFromName(n),get:id=>({fetch:async(url,init)=>{
  const path=new URL(typeof url==='string'?url:url.url).pathname;
  if(path==='/oauth-storage-v1'){
   const q=JSON.parse(String(init?.body));
   if(q.op==='get'){
    gets++;
    if(gets===2&&fault){
     injected++;
     if(fault==='missing')return Response.json({value:null});
     if(fault==='unavailable')return new Response(null,{status:503});
     if(fault==='throw')throw Error('fixture storage fault');
     if(fault==='malformed')return Response.json({value:123});
     if(fault==='invalid-json')return new Response('{',{headers:{'content-type':'application/json'}});
     if(fault==='delay')await new Promise(r=>setTimeout(r,5400));
     else throw Error('unknown fixture fault');
    }
   }else if(q.op==='put'||q.op==='delete')writes++;
   else other++;
  }
  return ns.get(id).fetch(url,init);
 }})};
 const parent={idFromName:n=>session.idFromName(n),get:id=>({fetch:async(url,init)=>{parents++;return session.get(id).fetch(url,init);}})};
 const headers=new Headers(request.headers);headers.delete('x-fixture-storage-fault');
 const response=await product.fetch(new Request(request,{headers}),{...env,PUBLIC_QUOTA_STORE:wrapped,PUBLIC_SESSION_STORE:parent},ctx);
 const output=new Response(response.body,response);
 for(const [k,v] of Object.entries({gets,writes,injected,parents,other}))output.headers.set('x-fixture-'+k,String(v));
 return output;
}};
`;
let s=original.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace("import {resolve,dirname} from 'node:path';","import {resolve,dirname,join} from 'node:path';");
replace("const options={modules:[{type:'ESModule',path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),","const options={modules:[{type:'ESModule',path:resolve(bundle)},{type:'ESModule',path:join(dirname(resolve(bundle)),'product.js')}],modulesRoot:dirname(resolve(bundle)),");
replace("const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));","const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(join(dirname(resolve(p)),'product.js'))).digest('hex'));");
replace("function rpc(a,s,g,name=s.name,args=s.args){","function rpc(a,s,g,name=s.name,args=s.args,fault=''){");
replace("'Mcp-Name':name},body:","'Mcp-Name':name,...(fault?{'x-fixture-storage-fault':fault}:{})},body:");
replace(" if(r.status===200){const rpc=", " result.storage=Object.fromEntries(['gets','writes','injected','parents','other'].map(k=>[k,Number(r.headers.get('x-fixture-'+k))]));\n if(r.status===200){const rpc=");
const pos=s.indexOf('const rows=[];');assert(pos>0);s=s.slice(0,pos)+[
"const rows=[],controls=[];",
"try{",
" const baseline=await launch(baseArg),candidate=await launch(candidateArg);",
" for(const [a,arm] of [[baseline,'baseline'],[candidate,'candidate']]){",
"  for(const kind of ['circleci-temporary','github-saved']){",
"   const s=await session(a,kind),g=await grant(a,s);",
"   reset(a,g);const normal=await read(a,rpc(a,s,g),s,g);assert.equal(normal.status,200);assert(normal.marker);assert.equal(normal.storage.gets,arm==='baseline'?1:2);assert.equal(normal.storage.parents,arm==='baseline'?1:2);controls.push({kind,arm,scenario:'normal',result:normal});",
"   for(const fault of ['missing','unavailable','throw','malformed','invalid-json','delay']){",
"    reset(a,g);const started=Date.now(),result=await read(a,rpc(a,s,g,s.name,s.args,fault),s,g),elapsed_ms=Date.now()-started;",
"    assert.equal(result.status,arm==='baseline'?200:fault==='missing'?401:503,kind+' '+fault);assert.equal(result.marker,arm==='baseline');assert.equal(result.storage.gets,arm==='baseline'?1:2);assert.equal(result.storage.injected,arm==='baseline'?0:1);assert.equal(result.storage.parents,1);assert.equal(result.storage.writes,0);assert.equal(result.storage.other,0);assert.equal(result.provider_calls,kind.startsWith('github')?5:3);if(arm==='candidate'&&fault==='missing')assert(result.invalid_token);",
"    if(arm==='candidate'&&fault==='delay'){assert(elapsed_ms>=4500&&elapsed_ms<7500,'deadline not bounded');}",
"    rows.push({kind,arm,scenario:'final_grant_'+fault,elapsed_ms,result});",
"   }",
"   reset(a,g);const recovery=await read(a,rpc(a,s,g),s,g);assert.equal(recovery.status,200);assert(recovery.marker);assert.equal(recovery.payload_sha256,normal.payload_sha256);controls.push({kind,arm,scenario:'recovery',result:recovery});",
"  }",
" }",
" assert.equal(rows.length,24);assert.equal(controls.length,8);assert.equal(rows.filter(x=>x.arm==='candidate'&&!x.result.marker).length,12);",
" const result={kind:'streamguard-oauth-storage-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHashes,rows,controls,hosted_verified:false,external_network:false,limitations:'Actual local OAuth library and DO adapter; deliberate fault on second actual get only. Missing return is synthetic, no actual natural expiry. Delay exercises real elapsed post-dispatch deadline, not caller cancellation or physical DO abort. No cloud/client/atomicity or budget claim.'};",
" writeFileSync(receipt,JSON.stringify(result,null,2)+'\\n',{flag:'wx'});console.log(JSON.stringify(result));",
"}finally{for(const a of active)a.gate.resolve();await Promise.allSettled(active.map(a=>a.mf.dispose()));}"
].join('\n')+'\n';
const generated=join(root,'streamguard-oauth-storage-generated.mjs');
try{
 const wrappers=[base,candidate].map((p,i)=>{const dir=join(tmp,String(i));mkdirSync(dir);copyFileSync(p,join(dir,'product.js'));const w=join(dir,'wrapper.mjs');writeFileSync(w,wrapper);return w;});
 writeFileSync(generated,s,{flag:'wx'});
 const out=execFileSync(process.execPath,[generated,...wrappers,receipt],{encoding:'utf8',timeout:150000,maxBuffer:2*1024*1024});process.stdout.write(out);
}finally{rmSync(generated,{force:true});rmSync(tmp,{recursive:true,force:true});}
