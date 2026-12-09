// Offline, owner-only policy derivation. Never print policy or secret values.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {parseRelayPolicy,parseRelayRequest} from './configured-relay.mjs';
import {validatePolicy,archiveDigest} from '../deploy/public/original-policy-upload.mjs';
const requestId='native-owner-browser-policy-preflight-20261209-01';
const requestPath='.github/znect-cloudflare-request.json';
const repository='Znect-god/znect-build', sha='12367e251c03fedf19dfc64c7e14241cdc587425';
const need=(v,code)=>{if(!v)throw Error(code);};
const canon=v=>Array.isArray(v)?'['+v.map(canon).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v);
const digest=v=>createHash('sha256').update(canon(v)).digest('hex');
const route={id:'central-main',project_id:'znect-build',connection_id:'circleci-main',recipe_repository:repository,targets:['browser-host-probe'],branch_prefixes:[],branches:['main'],mode:'strict',recipe_bindings:[{recipe_sha:sha,source_sha:sha,target:'browser-host-probe',product:{id:'znect-build',repository,source_ref:'main'}}]};
function append(base){
 need(base?.destination?.repository===repository&&base.destination.branch==='ci-reports','destination_mismatch');
 need(base.routes.length===5&&base.routes.every(r=>!Object.hasOwn(r,'product')&&!Object.hasOwn(r,'api_bindings')&&!Object.hasOwn(r,'recipe_bindings')),'baseline_shape');
 const bridge=base.routes.filter(r=>r.id==='ci-bridge-worker');
 need(bridge.length===1&&bridge[0].project_id===route.project_id&&bridge[0].connection_id===route.connection_id&&bridge[0].recipe_repository===repository&&!Object.hasOwn(bridge[0],'destination_id'),'scope_mismatch');
 const proposed=parseRelayPolicy(canon({...base,routes:[...base.routes,route]}));
 const restored={...proposed,routes:proposed.routes.slice(0,5)};
 need(canon(restored)===canon(base),'preservation_failed');
 need(proposed.routes.length===6&&canon(proposed.routes[5])===canon(route),'route_mismatch');
 return proposed;
}
export function derive(raw){
 // The existing protected candidate had explicit products attached to its five
 // historical routes. Validate the entire reviewed candidate first, then
 // recover the exact known archive baseline by removing only those bindings.
 const base=JSON.parse(validatePolicy(raw));
 for(const r of base.routes)delete r.product;
 need(digest(base)===archiveDigest,'archive_digest_mismatch');
 return append(base);
}
function request(now){return {version:1,request_id:'fixture-browser-report-0001',route_id:'central-main',target:'browser-host-probe',recipe_sha:sha,recipe_branch:'main',source_sha:sha,product_id:'znect-build',source_repository:repository,source_ref:'main',run_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',not_before:new Date(now-1000).toISOString(),expires_at:new Date(now+1000).toISOString()};}
function validateAdmission(policy){
 const now=Date.now(), q=request(now), parse=x=>parseRelayRequest(JSON.stringify(x),policy,now);
 assert.equal(parse(q).request.recipe_sha,sha);
 for(const patch of [{recipe_sha:'a'.repeat(40)},{source_sha:'b'.repeat(40)},{recipe_branch:'other'},{target:'android-debug'},{product_id:'forge'},{source_repository:'Other/repo'},{source_ref:'dev'},{run_id:'bad'},{build_request_id:'other'},{route_id:'foreign'}])assert.throws(()=>parse({...q,...patch}));
 assert.equal(parseRelayRequest(JSON.stringify(q),policy,now+2000),null);
}
function selfTest(){
 const base={version:1,destination:{repository,branch:'ci-reports'},routes:Array.from({length:5},(_,i)=>({id:i===0?'ci-bridge-worker':'fixture-'+i,project_id:'znect-build',connection_id:'circleci-main',recipe_repository:repository,targets:['fixture'],branch_prefixes:['requests/fixture-'+i+'/']}))};
 const p=append(parseRelayPolicy(canon(base)));
 assert.equal(p.routes.length,6);assert.deepEqual(p.routes.slice(0,5),base.routes);validateAdmission(p);
 assert.throws(()=>append({...base,destination:{repository:'Other/repo',branch:'ci-reports'}}),/destination_mismatch/);
 assert.throws(()=>append({...base,routes:base.routes.slice(1)}),/baseline_shape/);
 assert.throws(()=>append({...base,routes:base.routes.map(r=>r.id==='ci-bridge-worker'?{...r,connection_id:'foreign'}:r)}),/scope_mismatch/);
 assert.throws(()=>append({...base,routes:base.routes.map(r=>({...r,branches:['main']}))}));
 assert.throws(()=>derive(JSON.stringify(base)));
 console.log('NATIVE_POLICY_PREFLIGHT_FIXTURES PASS');
}
function main(){
 if(process.argv[2]==='--self-test')return selfTest();
 need(process.argv.length===2,'arguments_denied');
 const q=JSON.parse(readFileSync(requestPath,'utf8'));
 need(q&&Object.keys(q).sort().join(',')==='operation,request_id'&&q.operation==='inspect'&&q.request_id===requestId,'request_denied');
 const git=args=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:15000}).trim();
 const head=git(['rev-parse','HEAD']),age=Date.now()/1000-Number(git(['log','-1','--format=%ct']));
 need(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY==='Znect-god/znect-all-plugins'&&process.env.GITHUB_REF==='refs/heads/ci-bridge-2.0'&&process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_RUN_ATTEMPT==='1'&&process.env.GITHUB_SHA===head&&age>=-30&&age<=3600&&git(['diff','--name-only','HEAD^','HEAD'])===requestPath,'context_denied');
 const policy=derive(process.env.ZNECT_CIBRIDGE_POLICY_CANDIDATE);
 validateAdmission(policy);
 console.log('NATIVE_POLICY_PREFLIGHT PASS baseline_routes=5 preserved_routes=5 added_exact_route=1 admission_checks=12 cloud_writes=0');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)try{main();}catch(e){console.error('NATIVE_POLICY_PREFLIGHT_FAILED '+(/^[a-z0-9_]{1,80}$/.test(e?.message??'')?e.message:'preflight_failed'));process.exitCode=1;}
