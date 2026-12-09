// Read-only inspection of the current native owner Worker. No policy values,
// credential values, arbitrary Worker names, provider reads or mutations.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const REQUEST='native-owner-policy-inspect-20261209-01';
const VERSION='88390283-1302-45be-a9c6-b5cc6350f6f9';
const DEPLOYMENT='55bcef9a-33ab-4def-bb06-9381482c94f0';
const WORKER='znect-ci-bridge';
const PATH='.github/znect-cloudflare-request.json';
const need=(v,code)=>{if(!v)throw Error(code);};
function grant(q){need(q&&Object.keys(q).sort().join(',')==='operation,request_id'&&q.operation==='inspect'&&q.request_id===REQUEST,'request_denied');}
function allocation(x){const a=x?.deployments?.[0]??x?.[0];need(a?.id===DEPLOYMENT&&a.versions?.length===1&&a.versions[0].version_id===VERSION&&a.versions[0].percentage===100,'owner_allocation_changed');return a.id;}
export async function inspect(get){
 allocation(await get('/deployments?per_page=1'));
 const [v,s,h]=await Promise.all([get('/versions/'+VERSION),get('/schedules'),get('/subdomain')]);
 need(v?.id===VERSION,'version_identity');
 const raw=v.resources?.bindings,bs=Array.isArray(raw)?raw:raw?.bindings;
 need(Array.isArray(bs)&&bs.length<=200&&bs.every(b=>typeof b?.name==='string')&&new Set(bs.map(b=>b.name)).size===bs.length,'binding_metadata_invalid');
 const binding=name=>bs.find(b=>b.name===name);
 const type=name=>{const t=binding(name)?.type;return t===undefined?'absent':['plain_text','secret_text','json'].includes(t)?t:'other';};
 const cron=s?.schedules;
 need(Array.isArray(cron)&&typeof h?.enabled==='boolean'&&typeof h?.previews_enabled==='boolean','routing_metadata_invalid');
 allocation(await get('/deployments?per_page=1'));
 return {version_id:VERSION,deployment_id:DEPLOYMENT,policy_binding_type:type('ZNECT_RELAY_POLICY'),policy_fragment_count:bs.filter(b=>/^ZNECT_RELAY_POLICY_PART_[0-9]{2}$/.test(b.name)).length,relay_enabled_binding_type:type('ZNECT_PRIVATE_RELAY_ENABLED'),registry_binding_type:type('ZNECT_PROJECT_REGISTRY'),publisher_credential_binding_present:!!binding('ZNECT_PRIVATE_RELAY_GITHUB_TOKEN'),cron_count:cron.length,minute_cron_present:cron.some(x=>x?.cron==='* * * * *'),workers_dev:h.enabled,preview_urls:h.previews_enabled,policy_contents_verified:false,policy_changed:false,cloud_writes:0};
}
function fixture(){const a={deployments:[{id:DEPLOYMENT,versions:[{version_id:VERSION,percentage:100}]}]};const b={id:VERSION,resources:{bindings:[{name:'ZNECT_RELAY_POLICY',type:'secret_text',text:'PRIVATE_CANARY'},{name:'ZNECT_PRIVATE_RELAY_GITHUB_TOKEN',type:'secret_text',text:'PRIVATE_CANARY'}]}};return {a,b};}
async function selfTest(){const {a,b}=fixture();const f=async p=>p.startsWith('/deployments')?a:p.startsWith('/versions/')?b:p==='/schedules'?{schedules:[{cron:'* * * * *'}]}:{enabled:true,previews_enabled:false};grant({operation:'inspect',request_id:REQUEST});assert.throws(()=>grant({operation:'inspect',request_id:'old'}));assert.throws(()=>grant({operation:'inspect',request_id:REQUEST,extra:true}));const out=await inspect(f);assert.equal(out.policy_binding_type,'secret_text');assert.equal(out.minute_cron_present,true);assert.equal(out.publisher_credential_binding_present,true);assert.equal(out.policy_contents_verified,false);assert.equal(out.cloud_writes,0);assert.ok(!JSON.stringify(out).includes('PRIVATE_CANARY'));await assert.rejects(inspect(async p=>p.startsWith('/deployments')?{}:f(p)),/owner_allocation_changed/);await assert.rejects(inspect(async p=>p.startsWith('/versions/')?{...b,id:'wrong'}:f(p)),/version_identity/);await assert.rejects(inspect(async p=>p.startsWith('/versions/')?{...b,resources:{bindings:[...b.resources.bindings,...b.resources.bindings]}}:f(p)),/binding_metadata_invalid/);await assert.rejects(inspect(async p=>p==='/schedules'?{}:f(p)),/routing_metadata_invalid/);let n=0;await assert.rejects(inspect(async p=>p.startsWith('/deployments')&&++n===2?{}:f(p)),/owner_allocation_changed/);console.log('NATIVE_OWNER_METADATA_FIXTURES PASS (14 assertions)');}
async function main(){if(process.argv[2]==='--self-test')return selfTest();need(process.argv.length===2,'arguments_denied');const q=JSON.parse(readFileSync(PATH,'utf8'));grant(q);const git=args=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:15000}).trim();const head=git(['rev-parse','HEAD']);const age=Date.now()/1000-Number(git(['log','-1','--format=%ct']));need(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY==='Znect-god/znect-all-plugins'&&process.env.GITHUB_REF==='refs/heads/ci-bridge-2.0'&&process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_RUN_ATTEMPT==='1'&&process.env.GITHUB_SHA===head&&age>=-30&&age<=3600&&git(['diff','--name-only','HEAD^','HEAD'])===PATH,'context_denied');const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;need(/^[a-f0-9]{32}$/i.test(account??'')&&typeof token==='string'&&token.length>0,'credential_unavailable');const allowed=new Set(['/deployments?per_page=1','/versions/'+VERSION,'/schedules','/subdomain']);const get=async p=>{need(allowed.has(p),'path_denied');const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/scripts/'+WORKER+p,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)});need(r.ok,'http_'+r.status);const data=await r.json();need(data?.success===true,'api_failure');return data.result;};console.log('NATIVE_OWNER_METADATA '+JSON.stringify(await inspect(get)));}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error('NATIVE_OWNER_METADATA_FAILED '+(/^[a-z0-9_]{1,80}$/.test(e?.message??'')?e.message:'inspection_failed'));process.exitCode=1;});
