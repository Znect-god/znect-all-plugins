// ContextSeal research: exact candidate, four archived editions, common handlers only.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,mkdirSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join,dirname,relative} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require(process.argv[2]);
const roots=process.argv.slice(3);assert.equal(roots.length,4);
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const sha=s=>createHash('sha256').update(s).digest('hex');
const patch=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const pins={'src/security.ts':'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca','src/read-api.ts':'ea4cdfc5b05f186c13ca7c8223a08e9130871e65','src/oauth-resource.ts':'693be0dd4d24b7208f1f505e63fe48e397ca686c','src/github-actions-config.mjs':'bcc04491d226740723fbbf47b0bbb5da75087f02','src/network-budget.ts':'80ec52a4385315875745dbf69e2ca08a78a1d814','src/github-actions-diagnostics.ts':'6726fb55c8b9a0fa5673c10cec9408407df14130','src/providers/github-actions.mjs':'0a33de93f1d0c57866fd92b01436e794c503f52b'};
function candidate(s){
 s=patch(s,'function secretValues(env:SecretEnv):(string|undefined)[] {','function secretValues(env:SecretEnv,githubValues=githubActionsSecretValues):(string|undefined)[] {');
 s=patch(s,'...githubActionsSecretValues(env.ZNECT_GITHUB_ACTIONS_CREDENTIALS)','...githubValues(env.ZNECT_GITHUB_ACTIONS_CREDENTIALS)');
 s=patch(s,'  const secrets=secretValues(env);\n  // Replace overlapping','  return createKnownSecretRedactorForValues(secretValues(env));\n}\nfunction createKnownSecretRedactorForValues(secrets:(string|undefined)[]):(value:string)=>string {\n  // Replace overlapping');
 s=patch(s,'  const sensitive=sensitiveField;\n  function visit',`  const sensitive=sensitiveField;
  let previousRaw:string|undefined,githubReady=false,previousGithub:string[]=[];
  const githubValues=(raw:string|undefined)=>{
    if(githubReady&&raw===previousRaw)return previousGithub;
    const values=githubActionsSecretValues(raw);
    githubReady=true;
    previousRaw=raw;
    previousGithub=values;
    return values;
  };
  let previous:(string|undefined)[]|undefined,prepared:((value:string)=>string)|undefined;
  const redact=(value:string)=>{
    const current=secretValues(env,githubValues);
    if(previousGithub.length<8){previous=undefined;prepared=undefined;return createKnownSecretRedactorForValues(current)(value);}
    if(!prepared||!previous||current.length!==previous.length||current.some((s,i)=>s!==previous![i])){
      prepared=createKnownSecretRedactorForValues(current);previous=current;
    }
    return prepared(value);
  };
  function visit`);
 s=patch(s,'if(typeof node==="string")return redactKnownSecrets(node,env);','if(typeof node==="string")return redact(node);');
 s=patch(s,'const safeKey=redactKnownSecrets(key,env);','const safeKey=redact(key);');
 assert.equal(sha(s),'97e6240e4f7b418bba923bd5c50cf243e2d565675511d32fd080511af62bf4fe');return s;
}
const temp=mkdtempSync(join(tmpdir(),'contextseal-isolation-'));
const token=i=>'github_pat_'+String(i).padStart(3,'0')+'q'.repeat(30),secret=i=>'fixture_secret_'+i+'_123456789';
const raw=(n,offset=0)=>JSON.stringify({version:1,connections:Array.from({length:n},(_,i)=>({projectId:'gh-'+(i+offset),connectionId:'actions',token:token(i+offset)}))});
const configs=[undefined,'',raw(0),raw(1),raw(7),raw(8),raw(9),raw(200),raw(9,10),raw(9).replaceAll('github_pat_','\\u0067ithub_pat_'),raw(9).slice(0,-1),raw(9).replaceAll(token(1),token(0)), 'x'.repeat(65537)];
const result=(f)=>{try{return {output:f()}}catch(e){return {error:e.name,message:e.message}}};
const cases=[];
function scenario(fn,index){let turn=0;const trace=[],local=[secret(0),secret(1)];const env={get CIRCLECI_TOKEN(){trace.push('cc');return secret(turn%3)},get ZNECT_GITHUB_ACTIONS_CREDENTIALS(){trace.push('gh');return configs[(index+turn++)%configs.length]},get redactionOnlySecrets(){trace.push('extras');return local;}};
 const nested={get second(){local.reverse();local.push(secret(9));return {recursive:fn({a:secret(31),b:token(31)},{CIRCLECI_TOKEN:secret(31),ZNECT_GITHUB_ACTIONS_CREDENTIALS:raw(8,31)}),current:secret(9)};}};
 const value=Object.assign(Object.create(null),{['__proto__']:{polluted:true},a:token(index%9),b:secret(0),[secret(1)]:token(8),nested,c:[null,undefined,NaN,-0,token(0),secret(9)],password:{raw:'never-return-this'}});
 return {value:result(()=>fn(value,env)),trace};
}
const nativeFetch=globalThis.fetch;
async function edition(root,label){
 for(const [path,pin] of Object.entries(pins))assert.equal(blob(readFileSync(join(root,path),'utf8')),pin,label+':'+path);
 const dir=join(temp,label);mkdirSync(dir);
 function walk(current,dest,changed){for(const x of readdirSync(current,{withFileTypes:true})){const path=join(current,x.name);if(x.isDirectory())walk(path,dest,changed);else if(/\.(ts|mjs)$/.test(path)&&!path.endsWith('.d.ts')){const name=relative(root,path);let s=readFileSync(path,'utf8');if(changed&&name==='src/security.ts')s=candidate(s);const target=join(dest,name.replace(/\.ts$/,'.js'));mkdirSync(dirname(target),{recursive:true});if(path.endsWith('.ts'))s=ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;s=s.replace(/(from\s*["'])(\.\.?\/[^"']+)(["'])/g,(m,a,b,c)=>a+(/\.[a-z]+$/i.test(b)?b:b+'.js')+c);writeFileSync(target,s);}}}
 const modules=[];for(const [name,changed] of [['baseline',false],['candidate',true]]){const dest=join(dir,name);mkdirSync(dest);writeFileSync(join(dest,'package.json'),'{"type":"module"}');walk(join(root,'src'),dest,changed);const load=p=>import(pathToFileURL(join(dest,'src',p+'.js')).href);modules.push({security:await load('security'),api:await load('read-api'),oauth:await load('oauth-resource')});}
 const [a,b]=modules.map(x=>x.security.redactJsonData);let comparisons=0;
 function eq(make){const x=make(a),y=make(b);assert.deepEqual(y,x);comparisons++;return x;}
 for(let i=0;i<configs.length;i++){eq(f=>scenario(f,i));for(let j=0;j<20;j++)eq(f=>{const env={CIRCLECI_TOKEN:secret(j),ZNECT_GITHUB_ACTIONS_CREDENTIALS:configs[i],redactionOnlySecrets:[secret(j)+'_long',secret(j),'[REDACTED]']};const o=Object.create(null);o[secret(j)]=token(j%9);o[secret(j)+'_long']=secret(j);o['[REDACTED]']='collision';o['constructor']='safe';o['__proto__']={value:token(0)};o.list=[token(8),secret(j),{password:'opaque-value',url:'https://fixture.invalid/?sig=synthetic'}];return result(()=>f(o,env));});}
 for(const n of [7,8,9,200]){eq(f=>{const env={ZNECT_GITHUB_ACTIONS_CREDENTIALS:raw(n),redactionOnlySecrets:[secret(0)]};const o={first:token(n-1),nested:{get second(){env.ZNECT_GITHUB_ACTIONS_CREDENTIALS=raw(n,201);env.redactionOnlySecrets[0]=secret(3);return token(201)+' '+secret(3);}}};return result(()=>f(o,env));});}
 eq(f=>{let n=0;const env={get ZNECT_GITHUB_ACTIONS_CREDENTIALS(){if(++n===3)throw Error('fixture getter failure');return raw(9);}};return result(()=>f({a:token(0),b:token(1)},env));});
 eq(f=>{const o={};o.self=o;return result(()=>f(o,{ZNECT_GITHUB_ACTIONS_CREDENTIALS:raw(8)}));});
 for(let i=0;i<30;i++)eq(f=>{const first=f({a:token(i),b:secret(i)},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:raw(8,i),CIRCLECI_TOKEN:secret(i)});const second=f({a:token(i),b:secret(i)},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:raw(8,i+100),CIRCLECI_TOKEN:secret(i+100)});assert.equal(first.a,'[REDACTED]');assert.equal(first.b,'[REDACTED]');assert.equal(second.b,secret(i));return {first,second};});
 assert.equal(({}).polluted,undefined);
 const projects=Array.from({length:10},(_,i)=>({id:'gh-'+i,name:'Fixture '+i,repositories:[{fullName:'example/repo-'+i}],connections:[{id:'actions',provider:'github-actions',repository:'example/repo-'+i,repositoryId:123+i}]}));
 const env={CIRCLECI_TOKEN:secret(99),ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects}),ZNECT_GITHUB_ACTIONS_ENABLED:'true',ZNECT_GITHUB_ACTIONS_CREDENTIALS:raw(10),MCP_REQUEST_ACCESS_TOKEN:secret(98)};
 const config={allowedSubjects:new Set(['a','b','revoked']),clientSecret:secret(97),subjectGrants:new Map([['a',[{projectId:'gh-0',connectionId:'actions',provider:'github-actions',repository:'example/repo-0',repositoryId:123}]],['b',[{projectId:'gh-1',connectionId:'actions',provider:'github-actions',repository:'example/repo-1',repositoryId:124}]]])};
 async function trial(m,subject,target,mode){const scoped=subject==='full'?env:m.oauth.scopeOAuthEnvironment(config,subject,env);if(!scoped)return {denied:true,calls:[]};let bad;const calls=[];globalThis.fetch=async(input,init)=>{try{const u=new URL(String(input)),h=new Headers(init?.headers);assert.equal(init.method,'GET');calls.push(u.origin==='https://api.github.com'?u.pathname:'storage');const idx=target,repo='example/repo-'+idx,repoId=123+idx,location='https://productionresultssa1.blob.core.windows.net/log/fixture?sig=synthetic-location';if(u.origin!=='https://api.github.com'){assert.equal(u.href,location);assert.equal(h.get('authorization'),null);assert.equal(h.get('cookie'),null);assert.equal(init.credentials,'omit');return new Response('ERESOLVE\nAssertionError\n'+token(0)+'\n'+token(1)+'\n'+secret(98)+'\n',{headers:{'content-type':'text/plain'}});}assert.equal(h.get('authorization'),'Bearer '+token(idx));const p=u.pathname;const run={id:100,run_attempt:2,workflow_id:5,repository:{id:repoId,full_name:repo},status:'completed',conclusion:'failure',head_branch:'main'};const job={id:202,run_id:100,run_attempt:2,status:'completed',conclusion:'failure',name:'Build '+token(1-idx),steps:[]};if(p==='/repos/'+repo)return Response.json({id:mode==='foreign'?999:repoId,full_name:repo});if(p.endsWith('/attempts/2/jobs'))return Response.json({total_count:1,jobs:[job]});if(p.endsWith('/attempts/2'))return Response.json(run);if(p.endsWith('/jobs/202/logs'))return mode==='rate'?new Response(null,{status:429,headers:{'Retry-After':'17'}}):new Response(null,{status:302,headers:{location}});if(p.endsWith('/jobs/202'))return Response.json(job);throw Error('unexpected path '+p);}catch(e){bad=e;throw e;}};try{const url='https://internal.invalid/api/v1/github-actions/runs/gha-run:100:2/diagnostics?project_id=gh-'+target+'&connection_id=actions';const r=await m.api.handleReadOnlyRequest(new Request(url),scoped);const body=await r.text();if(bad)throw bad;for(const x of [token(0),token(1),secret(98),'synthetic-location'])assert(!body.includes(x));return {status:r.status,body,calls,retry:r.headers.get('retry-after')};}finally{globalThis.fetch=nativeFetch;}}
 const routes=[];for(const [subject,target,mode,status] of [['a',0,'ok',200],['b',1,'ok',200],['a',1,'ok',404],['b',0,'ok',404],['a',0,'rate',429],['b',1,'foreign',502],['full',0,'ok',200],['revoked',0,'ok',null],['unknown',0,'ok',null],['a',0,'ok',200]]){const x=await trial(modules[0],subject,target,mode),y=await trial(modules[1],subject,target,mode);assert.deepEqual(y,x);if(status===null)assert.equal(x.denied,true);else assert.equal(x.status,status);if(status===404||status===null)assert.equal(x.calls.length,0);if(status===429)assert.equal(x.retry,'17');routes.push({subject,target,mode,status,calls:x.calls.length,body_sha256:x.body?sha(x.body):null});}
 return {label,comparisons,route_pairs:routes,source_pins:pins};
}
try{for(let i=0;i<roots.length;i++){const label=['standard','mcp','combined','public'][i];cases.push(await edition(resolve(roots[i]),label));console.error('PASS',label,cases.at(-1).comparisons,cases.at(-1).route_pairs.length);}console.log(JSON.stringify({kind:'contextseal_exact_candidate_isolation_and_shared_handler_audit',node:process.version,typescript:ts.version,candidate_source_sha256:'97e6240e4f7b418bba923bd5c50cf243e2d565675511d32fd080511af62bf4fe',cases,limitations:'Native archived common modules; synthetic provider. OAuth subject environment projection tested, no token introspection, public session, MCP SDK, Worker runtime, real client, independent review or resource acceptance.'},null,2));}finally{globalThis.fetch=nativeFetch;rmSync(temp,{recursive:true,force:true});}
