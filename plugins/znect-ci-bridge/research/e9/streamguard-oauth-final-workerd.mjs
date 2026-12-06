// Real bundled Public OAuth library, isolated SQLite session + OAuth DO.
// Only synthetic provider/client metadata. No deployment, no external traffic.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import miniflare from 'miniflare';
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const FixtureResponse=miniflare.Response??globalThis.Response;
const [baseArg,candidateArg,receipt]=process.argv.slice(2);
assert(baseArg&&candidateArg&&receipt);
const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));assert.notEqual(...bundleHashes);
const origin='https://public.example',client='https://client.example/oauth-client',redirect='https://client.example/callback',resource=origin+'/mcp/oauth';
const verifier='fixture-code-verifier-'+'v'.repeat(48),challenge=createHash('sha256').update(verifier).digest('base64url');
const cc='fixture-circle-token',gh='github_pat_fixture_read_only',marker='fixture delayed oauth log marker 3751';
const pid='123e4567-e89b-42d3-a456-426614174000',jid='123e4567-e89b-42d3-a456-426614174003',wid='123e4567-e89b-42d3-a456-426614174002',slug='gh/Example/Forge';
const run={id:100,run_attempt:2,workflow_id:5,repository:{id:123,full_name:'example/forge'},status:'completed',conclusion:'failure',head_sha:'a'.repeat(40),head_branch:'main'};
const job={id:200,run_id:100,run_attempt:2,status:'completed',conclusion:'success',steps:[{number:1,name:'Test',status:'completed',conclusion:'success'}]};
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
async function bounded(p,label,ms=12000){let t;try{return await Promise.race([p,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error(label+' timed out')),ms);})]);}finally{clearTimeout(t);}}
const active=[];
async function launch(bundle){
 const a={mode:'normal',calls:[],unexpected:[],gate:deferred(),started:deferred(),currentSecret:''};
 const json=(data,status=200,headers={})=>new FixtureResponse(JSON.stringify(data),{status,headers:{'content-type':'application/json',...headers}});
 const log=async(secret)=>{if(a.mode==='delayed'){a.started.resolve();await a.gate.promise;}return new FixtureResponse(marker+'\nfixture '+secret+'\nfixture '+a.currentSecret+'\nlast\n',{headers:{'content-type':'text/plain'}});};
 const outboundService=async request=>{try{
   const u=new URL(request.url),p=u.pathname;assert.equal(request.method,'GET');
   if(u.href===client)return json({client_id:client,client_name:'Fixture MCP',redirect_uris:[redirect],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'});
   a.calls.push(u.origin+p);
   if(u.origin==='https://circleci.com'){
     assert.equal(request.headers.get('authorization'),'Bearer '+cc);
     if(p==='/api/v3/projects')return json({data:[{id:pid,attributes:{slug,name:'Forge'}}]});
     if(p==='/api/v3/runs')return json({data:[],page:{next:null}});
     if(p==='/api/v3/jobs/'+jid)return json({data:{id:jid,references:{project:{id:pid},workflow:{id:wid}},attributes:{name:'build',outcome:'failed'}}});
     if(p==='/api/v3/jobs/'+jid+'/stdout')return await log(cc);
   }
   if(u.origin==='https://api.github.com'){
     assert.equal(request.headers.get('authorization'),'Bearer '+gh);
     const suffix=p.toLowerCase().replace('/repos/example/forge','');
     if(suffix==='')return json({id:123,full_name:'Example/Forge'});
     if(suffix==='/actions/runs')return json({total_count:1,workflow_runs:[run]});
     if(suffix==='/actions/runs/100/attempts/2')return json(run);
     if(suffix==='/actions/jobs/200')return json(job);
     if(suffix==='/actions/jobs/200/logs')return new FixtureResponse(null,{status:302,headers:{location:'https://productionresultssa1.blob.core.windows.net/logs/job.txt?sig=fixture-signature'}});
   }
   if(u.origin==='https://productionresultssa1.blob.core.windows.net'){assert.equal(p,'/logs/job.txt');assert.equal(request.headers.get('authorization'),null);assert.equal(request.headers.get('cookie'),null);return await log(gh);}
   throw Error('unexpected fixture route');
 }catch(e){a.unexpected.push(e.name);return json({error:'fixture rejected'},500);}};
 const limiter=namespace_id=>({namespace_id,simple:{limit:1000,period:60}});
 const options={modules:[{type:'ESModule',path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),compatibilityDate:'2026-11-11',compatibilityFlags:['nodejs_compat','enable_request_signal','global_fetch_strictly_public'],outboundService,cf:false,
 bindings:{PUBLIC_SESSION_KEY:'a'.repeat(64),ZNECT_PUBLIC_SOURCE_SHA:'b'.repeat(40),PUBLIC_GITHUB_ACTIONS_ENABLED:'true',PUBLIC_GITHUB_ACTIONS_MCP_ENABLED:'true',PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED:'true',PUBLIC_OAUTH_ENABLED:'true',PUBLIC_OAUTH_ORIGIN:origin,PUBLIC_OAUTH_CLIENT_IDS:JSON.stringify([client]),PUBLIC_OAUTH_STORAGE:'durable-object'},
 ratelimits:{PUBLIC_ADMISSION_LIMITER:limiter('1234567'),PUBLIC_READ_LIMITER:limiter('1234568')},
 durableObjects:{PUBLIC_SESSION_STORE:{className:'PublicSessionStore',useSQLite:true},PUBLIC_QUOTA_STORE:{className:'PublicQuotaStore',useSQLite:true}}};
 a.mf=new Miniflare(convertV4MiniflareOptions(options));active.push(a);
 a.call=(path,init={})=>a.mf.dispatchFetch(origin+path,{...init,headers:{'cf-connecting-ip':'192.0.2.90',...(init.headers||{})}});
 return a;
}
let seq=0;
async function session(a,kind){
 const persistent=kind.endsWith('saved'),github=kind.startsWith('github');
 const path=github?'/public/github-actions/mcp/'+(persistent?'connection':'session'):persistent?'/public/connection/mcp':'/public/session';
 const manual=(++seq).toString(16).padStart(64,'c');
 const payload=github?{repository:'Example/Forge',repositoryId:123,token:gh,...(persistent?{retain:true}:{})}:{circleToken:cc,projects:[{name:'Forge',repository:'https://github.com/Example/Forge',circleProject:slug}],...(persistent?{retain:true,accessToken:manual}:{})};
 const r=await a.call(path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(payload)});assert.equal(r.status,201,kind+' setup');
 const data=await r.json(),key=!github&&persistent?manual:data.mcpToken;assert(typeof key==='string');
 const name=github?'github_actions_get_job_logs':'get_job_logs',args={project_id:'project-1',connection_id:github?'github-actions':'circleci',job_id:github?'gha-job:100:2:200':jid,view:'range',max_chars:1000,...(github?{}:{step_num:1,log_version:2})};
 return {kind,path,key,revokeKey:github||persistent?key:data.webToken,name,args};
}
async function consent(a,s){
 const query=new URLSearchParams({response_type:'code',client_id:client,redirect_uri:redirect,resource,scope:'ci:read offline_access',state:'fixture-state',code_challenge:challenge,code_challenge_method:'S256'});
 const page=await a.call('/oauth/authorize?'+query);assert.equal(page.status,200);
 const html=await page.text(),handle=/name="handle" value="([^"]+)"/.exec(html)?.[1],cookie=page.headers.get('set-cookie')?.split(';')[0];assert(handle&&cookie);
 const r=await a.call('/oauth/authorize',{method:'POST',redirect:'manual',headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({handle,decision:'approve',bridge_key:s.key})});
 assert.equal(r.status,302);const code=new URL(r.headers.get('location')).searchParams.get('code');assert(code);return code;
}
const exchange=(a,code)=>a.call('/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code,client_id:client,redirect_uri:redirect,code_verifier:verifier,resource})});
async function grant(a,s){const code=await consent(a,s),response=await exchange(a,code);assert.equal(response.status,200);const data=await response.json();assert(data.access_token&&data.refresh_token);return {code,token:data.access_token};}
function rpc(a,s,g,name=s.name,args=s.args){return a.call('/mcp/oauth',{method:'POST',headers:{authorization:'Bearer '+g.token,'content-type':'application/json',accept:'application/json, text/event-stream','MCP-Protocol-Version':'2026-07-28','Mcp-Method':'tools/call','Mcp-Name':name},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args,_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}}}})});}
function reset(a,g,mode='normal'){a.mode=mode;a.calls=[];a.unexpected=[];a.gate=deferred();a.started=deferred();a.currentSecret=g.token;}
async function revoke(a,s){const r=await a.call(s.path,{method:'DELETE',headers:{origin,authorization:'Bearer '+s.revokeKey}});assert.equal(r.status,204,s.kind+' revoke');}
async function read(a,p,s,g){
 const r=await bounded(p,s.kind+' log'),body=await r.text();assert.deepEqual(a.unexpected,[]);
 for(const secret of [cc,gh,s.key,g.token,'fixture-signature'])assert(!body.includes(secret),'secret in body');
 const result={status:r.status,marker:body.includes(marker),provider_calls:a.calls.length,content_type:r.headers.get('content-type'),invalid_token:/invalid_token/.test(r.headers.get('www-authenticate')??'')};
 if(r.status===200){const rpc=JSON.parse(body.split(/\r?\n/).find(x=>x.startsWith('data:'))?.slice(5).trim()??body);assert(!rpc.error&&!rpc.result.isError);const data=JSON.parse(rpc.result.content[0].text);assert((s.kind.startsWith('github')?data.result.output:data.output).includes(marker));result.payload_sha256=createHash('sha256').update(JSON.stringify(data)).digest('hex');}
 return result;
}
const rows=[];
try{
 const baseline=await launch(baseArg),candidate=await launch(candidateArg);
 for(const kind of ['circleci-temporary','circleci-saved','github-temporary','github-saved']){
   const armRows=[];
   for(const [a,arm] of [[baseline,'baseline'],[candidate,'candidate']]){
     const s=await session(a,kind),g=await grant(a,s);
     reset(a,g);const normal=await read(a,rpc(a,s,g),s,g);assert.equal(normal.status,200);assert(normal.marker);assert.equal(normal.provider_calls,kind.startsWith('github')?5:3);armRows.push({kind,arm,scenario:'normal',result:normal});
     // Replay a consumed real authorization code while the provider response is
     // blocked. The library revokes this grant; original parent stays active.
     reset(a,g,'delayed');const delayed=rpc(a,s,g);await bounded(a.started.promise,'provider before OAuth grant revoke');
     const atGate=a.calls.length,replayed=await exchange(a,g.code);assert.equal(replayed.status,400);await replayed.body?.cancel();
     a.gate.resolve();const revoked=await read(a,delayed,s,g);assert.equal(revoked.provider_calls,atGate);assert.equal(revoked.status,arm==='baseline'?200:401);assert.equal(revoked.marker,arm==='baseline');if(arm==='candidate')assert(revoked.invalid_token);
     const denied=await rpc(a,s,g,'list_projects',{});assert.equal(denied.status,401);await denied.body?.cancel();
     armRows.push({kind,arm,scenario:'oauth_grant_revoked_during_provider',result:revoked,next_request_denied:true});
     // New consent against the still-active exact parent, then revoke parent.
     const g2=await grant(a,s);reset(a,g2,'delayed');const pending=rpc(a,s,g2);await bounded(a.started.promise,'provider before parent revoke');const before=a.calls.length;
     await revoke(a,s);a.gate.resolve();const parent=await read(a,pending,s,g2);assert.equal(parent.provider_calls,before);assert.equal(parent.status,arm==='baseline'?200:401);assert.equal(parent.marker,arm==='baseline');if(arm==='candidate')assert(parent.invalid_token);
     const later=await rpc(a,s,g2,'list_projects',{});assert.equal(later.status,401);await later.body?.cancel();
     armRows.push({kind,arm,scenario:'parent_revoked_during_provider',result:parent,next_request_denied:true});
   }
   const normal=armRows.filter(x=>x.scenario==='normal');assert.equal(normal[0].result.payload_sha256,normal[1].result.payload_sha256,kind+' normal semantic parity');
   rows.push(...armRows);
 }
 const result={kind:'streamguard-oauth-final-workerd',source:process.env.GITHUB_SHA??null,library:'@cloudflare/workers-oauth-provider@1.4.0',bundle_sha256:bundleHashes,rows,external_network:false,hosted_verified:false,limitations:'Actual bundled local Worker, real OAuth library and DO SQLite storage, fake provider/client. Four managed MCP connection types. Full response is buffered before repeat token and parent validation; no atomicity between checks or delivery. No external client/SSE streaming/expiry race/hosted resource or billed subrequest acceptance. Post-dispatch deadline and byte cap are fixture policies, not adopted. No production changes.'};
 writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}finally{for(const a of active)a.gate.resolve();await Promise.allSettled(active.map(a=>a.mf.dispose()));}
