// Read-only compatibility audit of the two exact versions. Never emit raw metadata.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {cloud,fingerprint} from '../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs';
const request='native-diagnostics-allocation-reconcile-20261209-01',path='.github/znect-cloudflare-request.json';
const old='7f8c7c95-f26b-490a-9597-04d38b5e3806',next='ea905d2b-6bf5-4be6-a9cc-085f66432a27',active='bcd16d4b-8104-4131-9e4c-cf87effc420f';
const need=(v,c)=>{if(!v)throw Error(c);};
function summary(rt){const tag=rt?.migration_tag;return {compatibility_date_matches:/^2026-11-11(?:T00:00:00(?:\.000)?Z)?$/.test(rt?.compatibility_date||''),compatibility_flags_match:JSON.stringify(rt?.compatibility_flags)===JSON.stringify(['nodejs_compat']),migration_tag:tag==='v1'?'v1':tag==null?'absent':'other'};}
async function main(){
 const q=JSON.parse(readFileSync(path,'utf8'));need(q&&Object.keys(q).sort().join(',')==='operation,request_id'&&q.operation==='inspect'&&q.request_id===request,'request_denied');
 const git=args=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:15000}).trim();
 const head=git(['rev-parse','HEAD']),age=Date.now()/1000-Number(git(['log','-1','--format=%ct']));
 need(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY==='Znect-god/znect-all-plugins'&&process.env.GITHUB_REF==='refs/heads/ci-bridge-2.0'&&process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_RUN_ATTEMPT==='1'&&process.env.GITHUB_SHA===head&&age>=-30&&age<=3600&&git(['diff','--name-only','HEAD^','HEAD'])===path,'context_denied');
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN,get=cloud({account,token});
 const verify=async()=>{const d=(await get('/deployments?per_page=1')).deployments?.[0];need(/^[a-f0-9-]{36}$/.test(d?.id??'')&&Array.isArray(d.versions)&&d.versions.length>=1&&d.versions.length<=2&&new Set(d.versions.map(v=>v.version_id)).size===d.versions.length,'allocation_invalid');const rows=d.versions.map(v=>({version_id:[old,next].includes(v.version_id)?v.version_id:'unknown',percentage:Number.isInteger(v.percentage)?v.percentage:null}));const oldOnly=rows.length===1&&rows[0].version_id===old&&rows[0].percentage===100,zeroStage=rows.length===2&&rows.some(v=>v.version_id===old&&v.percentage===100)&&rows.some(v=>v.version_id===next&&v.percentage===0);const state=oldOnly?'old_only':zeroStage?'zero_stage':'other';return {id:d.id,state,rows,latest_matches:(await get('/versions?per_page=1')).items?.[0]?.id===next};};
 const beta=async id=>{need([old,next].includes(id),'version_denied');const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/workers/znect-ci-bridge/versions/'+id,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok){await r.body?.cancel();throw Error('beta_http_'+r.status);}const chunks=[];let n=0;for await(const x of r.body){n+=x.length;need(n<=1000000,'response_limit');chunks.push(x);}const d=JSON.parse(Buffer.concat(chunks).toString('utf8'));need(d.success===true&&d.result?.id===id,'beta_identity');return d.result;};
 const before=await verify();const [a,b,x,y]=await Promise.all([get('/versions/'+old),get('/versions/'+next),beta(old),beta(next)]);
 need(a.id===old&&b.id===next,'identity');
 const ast=summary(a.resources?.script_runtime),bst=summary(b.resources?.script_runtime),xab=summary(x),yab=summary(y);
 const proof=v=>{try{return fingerprint(v)}catch{return null;}};
 const oldFp=proof(a),nextFp=proof(b);
 const normalize=v=>{const rt=v.resources?.script_runtime;return proof({...v,resources:{...v.resources,script_runtime:{...rt,migration_tag:'v1'}}});};
 const norm=normalize(b);
 const migrationsEmpty=v=>v.migrations==null||typeof v.migrations==='object'&&Object.keys(v.migrations).length===0;
 const after=await verify();need(JSON.stringify(before)===JSON.stringify(after),'allocation_changed');console.log('NATIVE_DIAGNOSTICS_ALLOCATION '+JSON.stringify(after));console.log('NATIVE_DIAGNOSTICS_METADATA '+JSON.stringify({old_standard:ast,candidate_standard:bst,old_beta:xab,candidate_beta:yab,old_fingerprint_pass:!!oldFp,candidate_fingerprint_pass:!!nextFp,bindings_equal_when_comparing_only_missing_tag:!!oldFp&&bst.migration_tag==='absent'&&oldFp===norm,beta_no_migration_declarations:migrationsEmpty(x)&&migrationsEmpty(y),cloud_writes:0}));
}
main().catch(e=>{console.error('NATIVE_DIAGNOSTICS_METADATA_FAILED '+(/^[a-z0-9_]{1,80}$/.test(e?.message??'')?e.message:'audit_failed'));process.exitCode=1;});
