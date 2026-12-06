// Read only bounded structure of the real SDK's invalid-argument replies.
// No raw error messages, provider data, unknown property names or IDs are retained.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [baseArg,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(baseArg&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),raw=readFileSync(join(root,'streamguard-oauth-final-workerd.mjs'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(raw),'928b96d84a192f061684f38bf1a1683be1cec383');
let s=raw.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace('const [baseArg,candidateArg,receipt]=process.argv.slice(2);','const [baseArg,receipt]=process.argv.slice(2);');
replace('assert(baseArg&&candidateArg&&receipt);','assert(baseArg&&receipt);');
replace("const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));assert.notEqual(...bundleHashes);","const bundleHash=createHash('sha256').update(readFileSync(baseArg)).digest('hex');");
const pos=s.indexOf('const rows=[];');assert(pos>0);
s=s.slice(0,pos)+[
"const rows=[];",
"const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);",
"const type=v=>v===null?'null':Array.isArray(v)?'array':typeof v;",
"const shape=(v,known)=>record(v)?{type:'object',known:known.filter(k=>Object.prototype.hasOwnProperty.call(v,k)).map(k=>[k,type(v[k])]),unknown_count:Object.keys(v).filter(k=>!known.includes(k)).length}:{type:type(v)};",
"const code=v=>[-32700,-32600,-32601,-32602,-32603,-32000,-32001,-32002].includes(v)?v:typeof v==='number'?'other_number':type(v);",
"async function probe(a,s,g,name,args,id){reset(a,g);const r=await bounded(rpc(a,s,g,name,args),'error shape'),body=await r.text();assert.deepEqual(a.unexpected,[]);for(const secret of [cc,gh,s.key,g.token,'fixture-signature'])assert(!body.includes(secret));",
" assert(Buffer.byteLength(body)<=65536);const m=body.includes(marker);const line=body.split(/\\r?\\n/).find(x=>x.startsWith('data:'));let x;try{x=JSON.parse(line?line.slice(5).trim():body);}catch{}",
" const result={status:r.status,marker:m,provider_calls:a.calls.length,body_bytes:Buffer.byteLength(body),envelope:shape(x,['jsonrpc','id','result','error']),matching_id:x?.id===1,version_2:x?.jsonrpc==='2.0',error:shape(x?.error,['code','message','data']),code:code(x?.error?.code),data:shape(x?.error?.data,['issues','message','code']),result:shape(x?.result,['content','isError','structuredContent','_meta']),is_error:x?.result?.isError===true,content_type:type(x?.result?.content)};",
" if(Array.isArray(x?.result?.content)){result.content_count=x.result.content.length;result.content=x.result.content.slice(0,4).map(v=>({shape:shape(v,['type','text','data','mimeType','uri','resource','annotations','_meta']),kind:['text','image','audio','resource','resource_link'].includes(v?.type)?v.type:'other'}));}",
" if(id.startsWith('invalid_')){assert.equal(r.status,200);assert.equal(a.calls.length,0);assert(!m);assert(result.matching_id);assert(x?.error||result.is_error);}return result;}",
"try{const a=await launch(baseArg);for(const kind of ['circleci-temporary','github-saved']){const s=await session(a,kind),g=await grant(a,s);",
" for(const [id,name,args] of [['invalid_job',s.name,{...s.args,job_id:1}],['invalid_missing_job',s.name,{...s.args,job_id:undefined}],['invalid_view',s.name,{...s.args,view:'fixture-invalid-view'}],['catalog','list_projects',{}],['valid_log',s.name,s.args]]){const result=await probe(a,s,g,name,args,id);if(id==='catalog'){assert.equal(result.status,200);assert.equal(result.provider_calls,0);assert(!result.marker);}if(id==='valid_log'){assert.equal(result.status,200);assert(result.marker);assert(result.provider_calls>0);}rows.push({kind,id,result});}}",
" assert.equal(rows.length,10);const result={kind:'streamguard-sdk-error-shape',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHash,rows,external_network:false,hosted_verified:false,limitations:'Baseline-only local SDK structure probe. No raw text, values of error data, unknown property names or credentials retained. Structural observation is not authorization or proof of SDK origin.'};writeFileSync(receipt,JSON.stringify(result,null,2)+'\\n',{flag:'wx'});console.log(JSON.stringify(result));",
"}finally{for(const a of active)a.gate.resolve();await Promise.allSettled(active.map(a=>a.mf.dispose()));}"
].join('\n')+'\n';
const generated=join(root,'streamguard-sdk-error-shape-generated.mjs');
try{writeFileSync(generated,s,{flag:'wx'});process.stdout.write(execFileSync(process.execPath,[generated,baseArg,receipt],{encoding:'utf8',timeout:120000,maxBuffer:1024*1024}));}finally{rmSync(generated,{force:true});}
