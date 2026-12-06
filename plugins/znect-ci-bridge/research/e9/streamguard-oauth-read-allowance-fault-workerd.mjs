// Deliberate final read overrun / forbidden operations in temporary local bundles only.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,mkdirSync,copyFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [normal,fault,mutations,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(normal&&fault&&mutations&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),original=readFileSync(join(root,'streamguard-oauth-final-workerd.mjs'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(original),'928b96d84a192f061684f38bf1a1683be1cec383');
const wrapper=
"import product from './product.js';export * from './product.js';\n"+
"export default {async fetch(request,env,ctx){\n"+
" if(new URL(request.url).pathname!=='/mcp/oauth')return product.fetch(request,env,ctx);\n"+
" let parents=0,gets=0,puts=0,deletes=0,lists=0,other=0;const ns=env.PUBLIC_QUOTA_STORE,session=env.PUBLIC_SESSION_STORE;\n"+
" const quota={idFromName:n=>ns.idFromName(n),get:id=>({fetch:async(url,init)=>{const path=new URL(typeof url==='string'?url:url.url).pathname;if(path==='/oauth-storage-v1'){const q=JSON.parse(String(init?.body));if(q.op==='get')gets++;else if(q.op==='put')puts++;else if(q.op==='delete')deletes++;else if(q.op==='list')lists++;else other++;}return ns.get(id).fetch(url,init);}})};\n"+
" const parent={idFromName:n=>session.idFromName(n),get:id=>({fetch:async(url,init)=>{parents++;return session.get(id).fetch(url,init);}})};\n"+
" const response=await product.fetch(request,{...env,PUBLIC_QUOTA_STORE:quota,PUBLIC_SESSION_STORE:parent},ctx);\n"+
" const output=new Response(response.body,response);for(const [k,v] of Object.entries({parents,gets,puts,deletes,lists,other}))output.headers.set('x-fixture-'+k,String(v));return output;\n"+
"}};\n";
let s=original.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace("import {resolve,dirname} from 'node:path';","import {resolve,dirname,join} from 'node:path';");
replace("const [baseArg,candidateArg,receipt]=process.argv.slice(2);","const [baseArg,candidateArg,mutationArg,receipt]=process.argv.slice(2);");
replace("const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));assert.notEqual(...bundleHashes);","const bundleHashes=[baseArg,candidateArg,mutationArg].map(p=>createHash('sha256').update(readFileSync(join(dirname(resolve(p)),'product.js'))).digest('hex'));assert.equal(new Set(bundleHashes).size,3);");
replace("const options={modules:[{type:'ESModule',path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),","const options={modules:[{type:'ESModule',path:resolve(bundle)},{type:'ESModule',path:join(dirname(resolve(bundle)),'product.js')}],modulesRoot:dirname(resolve(bundle)),");
replace(" if(r.status===200){const rpc=", " result.storage=Object.fromEntries(['parents','gets','puts','deletes','lists','other'].map(k=>[k,Number(r.headers.get('x-fixture-'+k))]));\n if(r.status===200){const rpc=");
const pos=s.indexOf('const rows=[];');assert(pos>0);
s=s.slice(0,pos)+[
"const rows=[],controls=[];",
"try{",
" const normal=await launch(baseArg),fault=await launch(candidateArg),mutations=await launch(mutationArg);",
" for(const kind of ['circleci-temporary','circleci-saved','github-temporary','github-saved']){",
"  const initialParents=1;",
"  for(const [a,arm] of [[normal,'normal'],[fault,'overrun'],[mutations,'mutation']]){",
"   const s=await session(a,kind),g=await grant(a,s);reset(a,g);",
"   const result=await read(a,rpc(a,s,g),s,g),github=kind.startsWith('github');",
"   const scenario=arm==='normal'?'ordinary':arm==='overrun'?(github?'parent_extra_read':'grant_extra_read'):(github?'grant_list':kind.endsWith('saved')?'grant_put':'grant_delete');",
"   assert.equal(result.status,arm==='normal'?200:503);assert.equal(result.marker,arm==='normal');",
"   assert.equal(result.provider_calls,github?5:3);assert.equal(result.storage.gets,2);",
"   assert.equal(result.storage.parents,initialParents+(arm==='normal'||arm==='overrun'&&github?1:0));",
"   for(const k of ['puts','deletes','lists','other'])assert.equal(result.storage[k],0);",
"   rows.push({kind,arm,scenario,result});",
"   reset(a,g);const catalog=await rpc(a,s,g,'list_projects',{}),body=await catalog.text();",
"   assert.equal(catalog.status,200);assert(!body.includes(marker));assert(!body.includes(g.token));assert(!body.includes(s.key));assert(!body.includes(cc));assert(!body.includes(gh));",
"   assert.equal(a.calls.length,0);assert.equal(Number(catalog.headers.get('x-fixture-parents')),1);assert.equal(Number(catalog.headers.get('x-fixture-gets')),1);",
"   for(const k of ['puts','deletes','lists','other'])assert.equal(Number(catalog.headers.get('x-fixture-'+k)),0);",
"   controls.push({kind,arm,scenario:'catalog',status:200,provider_calls:0,parents:1,gets:1});",
"  }",
" }",
" assert.equal(rows.length,12);assert.equal(controls.length,12);assert.equal(rows.filter(x=>x.arm!=='normal'&&x.result.status===503&&!x.result.marker).length,8);",
" const result={kind:'streamguard-oauth-read-allowance-fault-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHashes,rows,controls,hosted_verified:false,external_network:false,limitations:'Temporary source injection attempts extra final get/parent fetch or forbidden put/delete/list; catches rejection deliberately. Actual adapter/DO fetch counts, not billed SQL rows or account budgets. No real production defects or client/hosted proof asserted.'};",
" writeFileSync(receipt,JSON.stringify(result,null,2)+'\\n',{flag:'wx'});console.log(JSON.stringify(result));",
"}finally{for(const a of active)a.gate.resolve();await Promise.allSettled(active.map(a=>a.mf.dispose()));}"
].join('\n')+'\n';
const tmp=mkdtempSync(join(tmpdir(),'streamguard-oauth-read-fault-'));
const generated=join(root,'streamguard-oauth-read-allowance-fault-generated.mjs');
try{
 const wrappers=[normal,fault,mutations].map((p,i)=>{const dir=join(tmp,String(i));mkdirSync(dir);copyFileSync(p,join(dir,'product.js'));const w=join(dir,'wrapper.mjs');writeFileSync(w,wrapper);return w;});
 writeFileSync(generated,s,{flag:'wx'});
 const out=execFileSync(process.execPath,[generated,...wrappers,receipt],{encoding:'utf8',timeout:150000,maxBuffer:2*1024*1024});process.stdout.write(out);
}finally{rmSync(generated,{force:true});rmSync(tmp,{recursive:true,force:true});}
