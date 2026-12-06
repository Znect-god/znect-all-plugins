// Real, unscaled 3000-admission UTC-day boundary, local only, no external traffic.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,copyFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [candidate,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(candidate&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),original=readFileSync(join(root,'streamguard-oauth-final-workerd.mjs')),counter=readFileSync(join(root,'streamguard-oauth-count-workerd.mjs'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(original),'928b96d84a192f061684f38bf1a1683be1cec383');
assert.equal(blob(counter),'8f6ccd090de52660792137db0140c3f19c89957b');
const hash=createHash('sha256').update(readFileSync(candidate)).digest('hex');
assert.equal(hash,'529fc33344b207fef8fde6f6a240d34a54b3317a227586401881fe17a8335584');
const code=counter.toString('utf8'),start=code.indexOf('const wrapper=String.raw'+String.fromCharCode(96)),end=code.indexOf(String.fromCharCode(96)+';',start+24);
assert(start>=0&&end>start);
const wrapper=code.slice(start+'const wrapper=String.raw'.length+1,end);
let s=original.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace("import {resolve,dirname} from 'node:path';","import {resolve,dirname,join} from 'node:path';");
replace("const [baseArg,candidateArg,receipt]=process.argv.slice(2);","const [candidateArg,receipt]=process.argv.slice(2);");
replace("assert(baseArg&&candidateArg&&receipt);","assert(candidateArg&&receipt);");
replace("const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));assert.notEqual(...bundleHashes);","const bundleHash=createHash('sha256').update(readFileSync(join(dirname(resolve(candidateArg)),'product.js'))).digest('hex');");
replace("const options={modules:[{type:'ESModule',path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),","const options={modules:[{type:'ESModule',path:resolve(bundle)},{type:'ESModule',path:join(dirname(resolve(bundle)),'product.js')}],modulesRoot:dirname(resolve(bundle)),");
replace("const persistent=kind.endsWith('saved'),github=kind.startsWith('github');","const persistent=kind.endsWith('saved'),github=kind.startsWith('github'),manualTemp=kind==='circleci-manual-temporary';");
replace("...(persistent?{retain:true,accessToken:manual}:{})};","...(persistent?{retain:true,accessToken:manual}:manualTemp?{manualMcpToken:manual}:{})};");
replace("key=!github&&persistent?manual:data.mcpToken;","key=!github&&(persistent||manualTemp)?manual:data.mcpToken;");
const pos=s.indexOf('const rows=[];');assert(pos>0);
s=s.slice(0,pos)+[
"const kinds=['circleci-temporary','circleci-saved','github-temporary','github-saved','circleci-manual-temporary'];",
"const keys=['session','oauthStorage','quota','admission','read'];",
"const expected=[[2,2,2,2,1],[2,2,3,2,1],[2,2,2,2,1],[2,2,2,2,1],[6,2,3,2,1]];",
"const rows=[],controls=[];let prefilled=0;",
"function count(r){return Object.fromEntries(keys.map(k=>{const h=r.headers.get('x-fixture-'+k);assert(h!==null);const v=Number(h);assert(Number.isSafeInteger(v)&&v>=0);return [k,v];}));}",
"function same(c,a){assert.deepEqual(Object.values(c),a);}",
"async function inspect(a,r,s,g,i){const body=await r.text(),counts=count(r);for(const secret of [cc,gh,s.key,g.token,'fixture-signature'])assert(!body.includes(secret));",
" if(r.status===200){assert(body.includes(marker));const rpc=JSON.parse(body.split(/\\r?\\n/).find(x=>x.startsWith('data:'))?.slice(5).trim()??body);assert(!rpc.error&&!rpc.result.isError);same(counts,expected[i]);}",
" else{assert.equal(r.status,429);assert(!body.includes(marker));assert(/^[1-9]\\d*$/.test(r.headers.get('retry-after')??''));same(counts,[0,0,1,1,0]);}",
" return {kind:s.kind,status:r.status,counts,marker:body.includes(marker),retry_after:r.status===429?Number(r.headers.get('retry-after')):null};}",
"try{",
" const a=await launch(candidateArg),day=Math.floor(Date.now()/86400000),sessions=[];",
" for(const kind of kinds){const s=await session(a,kind),g=await grant(a,s);sessions.push({s,g});}",
" reset(a,sessions[0].g);a.currentSecret='fixture-only';",
" for(let i=0;i<kinds.length;i++){const {s,g}=sessions[i];const before=a.calls.length;const row=await inspect(a,await rpc(a,s,g),s,g,i);assert.equal(row.status,200);assert.equal(a.calls.length-before,s.kind.startsWith('github')?5:3);controls.push({scenario:'normal',...row});}",
" const {s,g}=sessions[0];",
" let before=a.calls.length;let r=await rpc(a,s,g,'list_projects',{});const cat=count(r),catalog=await r.text();assert.equal(r.status,200);assert(!catalog.includes(marker)&&!catalog.includes(g.token)&&!catalog.includes(s.key));same(cat,[1,1,2,2,1]);assert.equal(a.calls.length,before);controls.push({scenario:'catalog',status:200,counts:cat});",
" r=await rpc(a,s,{token:'invalid-fixture-token'});const invalid=count(r),invalidBody=await r.text();assert.equal(r.status,401);assert(!invalidBody.includes(marker));assert.equal(invalid.quota,1);assert.equal(invalid.session,0);assert.equal(invalid.admission,1);assert.equal(invalid.read,0);assert.equal(a.calls.length,before);controls.push({scenario:'invalid_grant_consumes_admission',status:401,counts:invalid});",
" // Seven actual outer OAuth admissions above. Fill remaining slots using",
" // only the existing private DO route, not a modified quota constant.",
" const ns=await a.mf.getDurableObjectNamespace('PUBLIC_QUOTA_STORE'),stub=ns.get(ns.idFromName('public-oauth-v1'));",
" async function admit(){const r=await stub.fetch('https://public-quota/oauth-read',{method:'POST'});const status=r.status;await r.body?.cancel();assert.equal(status,204);}",
" const slots=8,fill=3000-controls.length-slots;assert.equal(fill,2985);",
" for(let n=0;n<fill;n+=16){const batch=Math.min(16,fill-n);await Promise.all(Array.from({length:batch},admit));prefilled+=batch;}",
" assert.equal(prefilled,fill);assert.equal(Math.floor(Date.now()/86400000),day,'UTC boundary makes trial inconclusive');",
" before=a.calls.length;",
" const batch=await Promise.all(Array.from({length:16},async(_,n)=>{const i=n%kinds.length,{s,g}=sessions[i];return inspect(a,await rpc(a,s,g),s,g,i);}));",
" rows.push(...batch);const ok=rows.filter(x=>x.status===200),denied=rows.filter(x=>x.status===429);assert.equal(ok.length,slots);assert.equal(denied.length,8);",
" const expectedProvider=ok.reduce((n,x)=>n+(x.kind.startsWith('github')?5:3),0);assert.equal(a.calls.length-before,expectedProvider);",
" before=a.calls.length;for(let i=0;i<kinds.length;i++){const {s,g}=sessions[i];const row=await inspect(a,await rpc(a,s,g),s,g,i);assert.equal(row.status,429);controls.push({scenario:'after_saturation',...row});}assert.equal(a.calls.length,before);",
" assert.equal(Math.floor(Date.now()/86400000),day,'UTC boundary makes trial inconclusive');assert.deepEqual(a.unexpected,[]);",
" const sum=arr=>Object.fromEntries(keys.map(k=>[k,arr.reduce((n,x)=>n+x.counts[k],0)]));",
" const result={kind:'streamguard-oauth-cohort-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHash,utc_day:day,prefilled_private_admissions:prefilled,initial_public_admissions:7,concurrent_admitted:ok.length,concurrent_denied:denied.length,post_saturation_denied:5,rows,controls,accepted_observations:sum(ok),denied_observations:sum(denied),concurrent_provider_calls:expectedProvider,hosted_verified:false,external_network:false,limitations:'Unmodified quota3000 in local real DO; private fill is not public traffic. Single UTC day, one local instance, synthetic providers. Not a hosted scale or cost benchmark, SQL row count, cross-day or global traffic limit. Denial traffic still reaches quota object.'};",
" writeFileSync(receipt,JSON.stringify(result,null,2)+'\\n',{flag:'wx'});console.log(JSON.stringify(result));",
"}finally{for(const a of active)a.gate.resolve();await Promise.allSettled(active.map(a=>a.mf.dispose()));}"
].join('\n')+'\n';
const tmp=mkdtempSync(join(tmpdir(),'streamguard-oauth-cohort-')),generated=join(root,'streamguard-oauth-cohort-generated.mjs');
try{copyFileSync(candidate,join(tmp,'product.js'));const w=join(tmp,'wrapper.mjs');writeFileSync(w,wrapper);writeFileSync(generated,s,{flag:'wx'});const out=execFileSync(process.execPath,[generated,w,receipt],{encoding:'utf8',timeout:240000,maxBuffer:2*1024*1024});process.stdout.write(out);}
finally{rmSync(generated,{force:true});rmSync(tmp,{recursive:true,force:true});}
