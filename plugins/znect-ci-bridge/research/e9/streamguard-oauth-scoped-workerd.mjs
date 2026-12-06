// Real scoped OAuth local Worker, reuses pinned previous fixture and accounting wrappers.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync,mkdtempSync,copyFileSync,mkdirSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [base,candidate,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(base&&candidate&&receipt);
const root=dirname(fileURLToPath(import.meta.url));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const original=readFileSync(join(root,'streamguard-oauth-final-workerd.mjs')),counter=readFileSync(join(root,'streamguard-oauth-count-workerd.mjs'));
assert.equal(blob(original),'928b96d84a192f061684f38bf1a1683be1cec383');assert.equal(blob(counter),'8f6ccd090de52660792137db0140c3f19c89957b');
let s=original.toString('utf8'),c=counter.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
const patch=(a,b)=>{assert.equal(c.split(a).length,2,a);c=c.replace(a,b);};
// Extend actual consent/authorization fixtures, not a local token model.
replace("const persistent=kind.endsWith('saved'),github=kind.startsWith('github');","const persistent=kind.endsWith('saved'),github=kind.startsWith('github'),manualTemp=kind==='circleci-manual-temporary';");
replace("...(persistent?{retain:true,accessToken:manual}:{})};","...(persistent?{retain:true,accessToken:manual}:manualTemp?{manualMcpToken:manual}:{})};");
replace("key=!github&&persistent?manual:data.mcpToken;","key=!github&&(persistent||manualTemp)?manual:data.mcpToken;");
replace("for(const kind of ['circleci-temporary','circleci-saved','github-temporary','github-saved']){","for(const kind of ['circleci-temporary','circleci-saved','github-temporary','github-saved','circleci-manual-temporary']){");
replace("function rpc(a,s,g,name=s.name,args=s.args){","function rpc(a,s,g,name=s.name,args=s.args,headerName=name){");
replace("'Mcp-Name':name","'Mcp-Name':headerName");
replace("const rows=[];","const rows=[],controls=[];");
replace("     // Replay a consumed real authorization code while the provider response is",String.raw`
     // Actual SDK dispatch scope, rather than a header claim.
     for(const [scenario,name,args,header] of [
       ['catalog','list_projects',{},'list_projects'],
       ['wrong_header','list_projects',{},s.name],
       ['invalid_log_args',s.name,{...s.args,project_id:'foreign'},s.name]
     ]){
       reset(a,g);const res=await rpc(a,s,g,name,args,header),body=await res.text();
       assert(!body.includes(marker));for(const secret of [cc,gh,s.key,g.token,'fixture-signature'])assert(!body.includes(secret));
       const counts=Object.fromEntries(['session','oauthStorage','quota','admission','read'].map(k=>{const h=res.headers.get('x-fixture-'+k);assert(h!==null);return [k,Number(h)];}));
       assert.equal(a.calls.length,0);assert.equal(counts.oauthStorage,1,scenario+' no repeat grant check');
       controls.push({kind,arm,scenario,status:res.status,counts,provider_calls:a.calls.length});
     }
     // Replay a consumed real authorization code while the provider response is
`);
replace("source:process.env.GITHUB_SHA??null,library:","source:process.env.GITHUB_SHA??null,controls,library:");
const originalPath=join(root,'streamguard-oauth-scoped-base-generated.mjs'),counterPath=join(root,'streamguard-oauth-scoped-count-generated.mjs');
patch("'streamguard-oauth-final-workerd.mjs'","'streamguard-oauth-scoped-base-generated.mjs'");
// The generated fixture hash is calculated after all exact anchored changes.
patch("'928b96d84a192f061684f38bf1a1683be1cec383'",JSON.stringify(blob(Buffer.from(s))));
patch("kind:'streamguard-oauth-count-workerd'","kind:'streamguard-oauth-scoped-workerd'");
patch("assert.equal(result.rows.length,24);","assert.equal(result.rows.length,30);assert.equal(result.controls.length,30);");
patch("  assert(c.result.counts.session>b.result.counts.session);",String.raw`
  assert(c.result.counts.session>b.result.counts.session);
  if(b.kind==='circleci-manual-temporary'){
   assert(c.result.counts.quota>b.result.counts.quota);assert(c.result.counts.admission>b.result.counts.admission);
  }else{
   assert.equal(c.result.counts.session,b.result.counts.session+1);
   assert.equal(c.result.counts.oauthStorage,b.result.counts.oauthStorage+1);
   for(const k of ['quota','admission','read'])assert.equal(c.result.counts[k],b.result.counts[k]);
   assert.equal(c.result.observed_calls,b.result.observed_calls+2);
  }
  for(const old of result.controls.filter(x=>x.kind===b.kind&&x.arm==='baseline')){
   const next=result.controls.find(x=>x.kind===b.kind&&x.arm==='candidate'&&x.scenario===old.scenario);
   assert(next);assert.equal(next.status,old.status);assert.deepEqual(next.counts,old.counts);
  }
`);
try{
 writeFileSync(originalPath,s,{flag:'wx'});writeFileSync(counterPath,c,{flag:'wx'});
 const out=execFileSync(process.execPath,[counterPath,base,candidate,receipt],{encoding:'utf8',timeout:150000,maxBuffer:2*1024*1024});
 process.stdout.write(out);
}finally{rmSync(originalPath,{force:true});rmSync(counterPath,{force:true});}
