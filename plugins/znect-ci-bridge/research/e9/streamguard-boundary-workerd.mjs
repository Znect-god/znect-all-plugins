// Isolated real SDK/OAuth/SQLite with bounded synthetic response faults.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [normal,fault,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(normal&&fault&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),original=readFileSync(join(root,'streamguard-oauth-final-workerd.mjs'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(original),'928b96d84a192f061684f38bf1a1683be1cec383');
let s=original.toString('utf8');
const pos=s.indexOf('const rows=[];');assert(pos>0&&s.split('const rows=[];').length===2);
s=s.slice(0,pos)+String.raw`
const rows=[];
const resultBase={kind:'streamguard-boundary-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHashes,rows,external_network:false,hosted_verified:false,limitations:'Actual local SDK/OAuth/SQLite; deliberate response and signal faults after actual SDK error, not real network disconnect or hosted CPU/RAM. No grant mutation or real external client proof.'};
const cases=['ordinary','exact','over','over-open','stall-empty','stall-prefix','pre-abort','during-abort','invalid-utf8','wrong-type','wrong-id','success-shape','real-success'];
async function observe(a,s,g,name,arm,kind){
 reset(a,g);
 const genuine=name==='real-success',id=name==='ordinary'||genuine?1:'boundary-'+name;
 const msg={jsonrpc:'2.0',id,method:'tools/call',params:{name:s.name,arguments:genuine?s.args:{...s.args,job_id:1},_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}}}};
 const t=performance.now(),r=await bounded(a.call('/mcp/oauth',{method:'POST',headers:{authorization:'Bearer '+g.token,'content-type':'application/json',accept:'application/json, text/event-stream','MCP-Protocol-Version':'2026-07-28','Mcp-Method':'tools/call','Mcp-Name':s.name},body:JSON.stringify(msg)}),name,8000);
 const body=await bounded(r.text(),name+' body',3000),elapsed=Math.round(performance.now()-t);
 assert.deepEqual(a.unexpected,[]);
 for(const secret of [cc,gh,s.key,g.token,'fixture-signature','fixture-private-boundary'])assert(!body.includes(secret),name+' private value');
 let envelope;try{const line=body.split(/\r?\n/).find(x=>x.startsWith('data:'));envelope=JSON.parse(line?line.slice(5).trim():body);}catch{}
 const fixed=envelope?.id===id&&envelope?.jsonrpc==='2.0'&&JSON.stringify(envelope.result)===JSON.stringify({content:[{type:'text',text:'Tool execution was rejected.'}],isError:true});
 const row={kind,arm,name,status:r.status,elapsed_ms:elapsed,bytes:Buffer.byteLength(body),provider_calls:a.calls.length,fixed_error:fixed,marker:body.includes(marker)};
 rows.push(row);
 if(genuine){
  assert.equal(row.status,arm==='normal'?200:503);
  assert.equal(row.marker,arm==='normal');assert.equal(row.provider_calls,kind.startsWith('github')?5:3);
 }else{
  const accept=['ordinary','exact'].includes(name);
  assert.equal(row.status,accept?200:503,name);assert.equal(row.fixed_error,accept,name);
  assert.equal(row.provider_calls,0,name);assert(!row.marker);
  if(accept){assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.get('x-content-type-options'),'nosniff');}
  if(name.startsWith('stall-'))assert(elapsed>=850&&elapsed<4000,name+' deadline');
  if(name==='during-abort')assert(elapsed<900,name+' injected cancel should beat deadline');
 }
}
try{
 const arms=[['normal',await launch(baseArg)],['both-omitted',await launch(candidateArg)]];
 for(const kind of ['circleci-temporary','github-saved'])for(const [arm,a] of arms){
  const s=await session(a,kind),g=await grant(a,s);
  for(const name of cases)await observe(a,s,g,name,arm,kind);
 }
 assert.equal(rows.length,52);
 const result={...resultBase,passed:true};writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}catch(error){
 const result={...resultBase,passed:false,failed_after_rows:rows.length,error_class:error?.name==='AssertionError'?'assertion':'execution'};writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));throw error;
}finally{for(const a of active)a.gate.resolve();await Promise.allSettled(active.map(a=>a.mf.dispose()));}
`;
const generated=join(root,'streamguard-boundary-generated.mjs');
try{writeFileSync(generated,s,{flag:'wx'});const out=execFileSync(process.execPath,[generated,normal,fault,receipt],{encoding:'utf8',timeout:180000,maxBuffer:2*1024*1024});process.stdout.write(out);}
finally{rmSync(generated,{force:true});}
