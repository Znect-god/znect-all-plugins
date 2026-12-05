// E8: current staged Standard scheduler + real read API, synthetic external transport.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=resolve(process.argv[2]||'.');
const source=readFileSync(join(dirname(fileURLToPath(import.meta.url)),'signed-event-sqlite.mjs'),'utf8');
assert.equal(createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex'),'f5a645851b635540c0b9f49a584f72295599a4a0');
const anchor="const secret='fixture-webhook-secret-123456789'";assert.equal(source.split(anchor).length,2);
const suffix=String.raw`
const sha='a'.repeat(40),pid='123e4567-e89b-42d3-a456-426614174000',rid='123e4567-e89b-42d3-a456-426614174001';
const circle='synthetic-circle-123456789',git='synthetic-publisher-123456789',web='synthetic-web-123456789';
const route={id:'fixture-route',project_id:'fixture-project',connection_id:'fixture-ci',recipe_repository:'Example/Fixture',targets:['test'],branch_prefixes:[],branches:['main'],mode:'observed'};
const policy={version:1,destination:{repository:'Example/Reports',branch:'reports'},routes:[route]};
const env={CIRCLECI_TOKEN:circle,WEB_ACCESS_TOKEN:web,ZNECT_PRIVATE_RELAY_GITHUB_TOKEN:git,ZNECT_PRIVATE_RELAY_ENABLED:'true',ZNECT_RELAY_POLICY:JSON.stringify(policy),ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:route.project_id,name:'Fixture',repositories:[{fullName:route.recipe_repository}],components:[],connections:[{id:route.connection_id,provider:'circleci',projectSlug:'gh/'+route.recipe_repository}]}]})};
const now=Date.now(),iso=t=>new Date(t).toISOString(),request={version:1,request_id:'fixture-request-001',route_id:route.id,target:'test',recipe_sha:sha,recipe_branch:'main',not_before:iso(now-60000),expires_at:iso(now+600000),run_id:rid};
const inbox='ci-reports/relay-request-v2.json',path='ci-reports/v2/'+route.id+'/'+request.request_id+'.json';
const realFetch=globalThis.fetch,log=console.log,err=console.error;
let report=null;
async function scenario(worker,name,options={}){
 const calls=[],markers=[];let failure=null,assertion=null,writes=0,runList=0;
 const file=(path,data)=>{const s=JSON.stringify(data);return Response.json({type:'file',path,encoding:'base64',sha,size:Buffer.byteLength(s),content:Buffer.from(s).toString('base64')});};
 const resource={id:rid,references:{project:{id:pid},event:{attributes:{vcs:{branch:'main',revision:sha}}}},attributes:{phase:options.pending?'started':'ended',outcome:'success',current_outcome:'success',created_at:iso(now-30000)}};
 globalThis.fetch=async(input,init)=>{try{
  const u=new URL(String(input)),h=new Headers(init?.headers);calls.push({origin:u.origin,path:u.pathname,method:init.method});assert.equal(init.redirect,'manual');
  if(u.origin==='https://api.github.com'){
   assert.equal(h.get('authorization'),'Bearer '+git);assert.equal(h.get('circle-token'),null);assert.equal(init.credentials,'omit');
   const base='/repos/Example/Reports';assert(u.pathname===base||u.pathname.startsWith(base+'/'));
   if(u.pathname===base)return Response.json({full_name:'Example/Reports',private:!options.public,visibility:options.public?'public':'private',archived:false,default_branch:'main'});
   if(u.pathname===base+'/branches/reports')return Response.json({name:'reports'});
   if(u.pathname===base+'/contents/'+inbox){assert.equal(u.searchParams.get('ref'),'reports');return file(inbox,options.expired?{...request,not_before:iso(now-120000),expires_at:iso(now-60000)}:request);}
   assert.equal(u.pathname,base+'/contents/'+path);
   if(init.method==='GET'){assert.equal(u.searchParams.get('ref'),'reports');return options.existing?file(path,options.mismatch?{...report,connection_id:'wrong'}:report):new Response(null,{status:404});}
   assert.equal(init.method,'PUT');assert.equal(++writes,1);const body=JSON.parse(init.body);assert.equal(body.branch,'reports');assert.equal(body.sha,undefined);
   const raw=Buffer.from(body.content,'base64').toString('utf8');for(const secret of [circle,git,web,'private-upstream-detail'])assert(!raw.includes(secret));
   report=JSON.parse(raw);assert.equal(report.run_id,rid);assert.equal(report.recipe_sha,sha);assert.equal(report.raw_logs_included,false);assert.equal(report.source_sha_verified,false);assert.equal(report.provenance_verified,false);assert.equal(report.read_only_circleci,true);
   return Response.json({content:{path},commit:{sha}},{status:201});
  }
  assert.equal(u.origin,'https://circleci.com');assert.equal(init.method,'GET');
  if(u.pathname.startsWith('/api/v3/')){assert.equal(h.get('authorization'),'Bearer '+circle);assert.equal(h.get('circle-token'),null);}
  else{assert.equal(h.get('circle-token'),circle);assert.equal(h.get('authorization'),null);}
  if(u.pathname==='/api/v3/projects'){assert.equal(u.searchParams.get('filter[slug]'),'gh/'+route.recipe_repository);return Response.json({data:[{id:pid,attributes:{slug:'gh/'+route.recipe_repository}}]});}
  if(u.pathname==='/api/v3/runs'){assert.equal(u.searchParams.get('filter[project_id]'),pid);if(++runList>1&&options.rate)return new Response('private-upstream-detail',{status:429,headers:{'retry-after':'17'}});return Response.json({data:[resource],page:{next:null}});}
  if(u.pathname==='/api/v2/pipeline/'+rid)return Response.json({id:rid,project_slug:'gh/'+route.recipe_repository,vcs:{branch:'main',revision:options.wrongRevision?'b'.repeat(40):sha}});
  if(u.pathname==='/api/v3/runs/'+rid)return Response.json({data:resource});
  if(u.pathname==='/api/v3/workflows'){assert.equal(u.searchParams.get('filter[run_id]'),rid);return Response.json({data:[],page:{next:null}});}
  throw Error('Unexpected upstream '+u.pathname);
 }catch(e){assertion=e;throw e;}};
 console.log=(...args)=>markers.push(args.join(' '));console.error=(...args)=>markers.push(args.join(' '));
 try{await worker.scheduled({}, {...env,...options.env}, {});}catch(e){failure=e.message;}finally{globalThis.fetch=realFetch;console.log=log;console.error=err;}
 if(assertion)throw assertion;
 return {name,calls:calls.length,provider_reads:calls.filter(c=>c.origin==='https://circleci.com').length,writes,markers,failure};
}
try{
 writeFileSync(join(out,'package.json'),'{"type":"module"}');for(const d of ['src','scripts'])walk(join(root,d));
 const worker=(await import(pathToFileURL(join(out,'src/standard.js')).href)).default;
 async function check(name,options,expected){const result=await scenario(worker,name,options);for(const [k,v] of Object.entries(expected))assert.deepEqual(result[k],v,name+':'+k);checks.push(result);}
 await check('disabled',{env:{ZNECT_PRIVATE_RELAY_ENABLED:'false'}},{calls:0,writes:0,failure:null});
 await check('credential_conflict',{env:{ZNECT_PRIVATE_RELAY_GITHUB_TOKEN:circle}},{calls:0,writes:0,failure:'Configured private relay failed.'});
 await check('public_destination',{public:true},{calls:1,writes:0,failure:'Configured private relay failed.'});
 await check('expired_request',{expired:true},{calls:3,provider_reads:0,writes:0,markers:['configured-private-relay: outside_window'],failure:null});
 await check('pending_run',{pending:true},{provider_reads:3,writes:0,markers:['configured-private-relay: awaiting_terminal'],failure:null});
 await check('conflicting_revision',{wrongRevision:true},{provider_reads:3,writes:0,failure:'Configured private relay failed.'});
 await check('diagnostic_rate_limited',{rate:true},{provider_reads:5,writes:1,markers:['configured-private-relay: published'],failure:null});
 assert.equal(report.diagnostics_status,'unavailable');assert.equal(report.diagnostics_error,'rate_limited');assert.equal(report.diagnostics_partial,true);assert.deepEqual(report.workflows,[]);
 await check('immutable_retry',{existing:true},{calls:4,provider_reads:0,writes:0,markers:['configured-private-relay: already_exists'],failure:null});
 await check('mismatched_existing',{existing:true,mismatch:true},{calls:4,provider_reads:0,writes:0,failure:'Configured private relay failed.'});
 await check('successful_terminal_read',{}, {writes:1,markers:['configured-private-relay: published'],failure:null});
 assert.notEqual(report.diagnostics_status,'unavailable');
 log(JSON.stringify({kind:'E8_current_standard_scheduler_local',node:process.version,typescript:ts.version,source_blobs:blobs,checks,limits:'Actual staged Standard scheduled entrypoint, provider adapter, read API and publisher; synthetic fetch and in-memory GitHub receipts, not live Cron or external provider acceptance.'},null,2));
}finally{globalThis.fetch=realFetch;console.log=log;console.error=err;rmSync(out,{recursive:true,force:true});}
`;
const dir=mkdtempSync(join(tmpdir(),'e8-scheduler-wrapper-'));
try{const script=join(dir,'run.mjs');writeFileSync(script,source.split(anchor)[0]+suffix);const r=spawnSync(process.execPath,[script,root],{stdio:'inherit',env:process.env});if(r.error)throw r.error;process.exitCode=r.status??1;}finally{rmSync(dir,{recursive:true,force:true});}
