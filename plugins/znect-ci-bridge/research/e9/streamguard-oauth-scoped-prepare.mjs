// Research only: scoped SDK log completion + one-shot exact parent recheck.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const [source,dest]=process.argv.slice(2).map(p=>resolve(p));assert(source&&dest);
const root=dirname(fileURLToPath(import.meta.url)),prior=join(root,'streamguard-oauth-final-prepare.mjs');
const sha=s=>createHash('sha256').update(s).digest('hex'),blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(readFileSync(prior)),'5a34ca33f6364aa4f7edfbb8443a572958c7cf63');
const pins={'src/public-oauth.ts':'b6706c4694bf1a6a155a68ffa9cf9ec44ff4ca87','src/public-sessions.ts':'03801a35c59bbfae0618c28eef22cf039ce4a848','src/public-worker.ts':'4da148c4cfd18304ee328abfdacb20dc44bb9916','src/index.ts':'5a13924294140f24080ac1a6cee58890d944af27','src/read-api.ts':'ea4cdfc5b05f186c13ca7c8223a08e9130871e65','src/github-actions-mcp.ts':'2963d7797aff0536f83d2ebebfd19bce992c4b04'};
for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(source,p))),h);
const first=JSON.parse(execFileSync(process.execPath,[prior,source,dest],{encoding:'utf8'}));
assert.equal(first.candidate_sha256,'022328fbc4befbd1ef8666bcc9c313b2c4ee3ed87243e088f1b79e1691df7727');
const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const patch=(p,fn)=>{const f=join(dest,p),s=fn(readFileSync(f,'utf8'));writeFileSync(f,s);return sha(s);};
const changed={};
changed['src/public-sessions.ts']=patch('src/public-sessions.ts',s=>{
 s=replace(s,'redactionOnlySecrets?:readonly string[]};','redactionOnlySecrets?:readonly string[]; registerFinalParent?:(verify:(()=>Promise<number>)|null)=>void; onBoundedOAuthLog?:(provider:"circleci"|"github-actions")=>void};');
 const helper=String.raw`
 // One extra exact storage lookup reserved per initially admitted request.
 // It cannot fetch provider data, allocate another admission or be invoked by
 // an external client. No existing initial quota/limiter checks removed.
 function installFinalParent(d:PublicMcpDelegation|undefined,r:Request,mode:"web"|"mcp",lookup:()=>Promise<Response>,original:{envelope:{iv:string;data:string};expires?:number},persistent:boolean,enabled:()=>boolean=()=>true,fallback=false){
  if(!d?.expectedRevision||!d.registerFinalParent||mode!=="mcp"||r.method!=="POST"||new URL(r.url).pathname!=="/mcp")return;
  if(fallback){d.registerFinalParent(null);return;}
  let remaining=1;
  d.registerFinalParent(async()=>{
   if(remaining!==1)return 503;remaining=0;
   const valid=()=>!r.signal.aborted&&enabled()&&(persistent||Number.isSafeInteger(original.expires)&&original.expires!>Date.now());
   if(!valid())return 401;
   try{
    const response=await lookup();
    if(!response.ok){try{void response.body?.cancel().catch(()=>{});}catch{}return response.status===401||response.status===404?401:503;}
    const current=await response.json<Stored>();
    if(!current?.envelope||typeof current.envelope.iv!=="string"||typeof current.envelope.data!=="string")return 503;
    return valid()&&current.envelope.iv===original.envelope.iv&&current.envelope.data===original.envelope.data&&(persistent||current.expires===original.expires&&current.expires>Date.now())?204:401;
   }catch{return 503;}
  });
 }
`;
 s=replace(s,'async function quota(env:PublicSessionEnv,kind:QuotaKind):Promise<Response|null>{',helper+'\nasync function quota(env:PublicSessionEnv,kind:QuotaKind):Promise<Response|null>{');
 s=replace(s,'  if(securityRead)return publicSecurityStatus(mode,"github-actions",persistent,stored.expires);','  if(securityRead)return publicSecurityStatus(mode,"github-actions",persistent,stored.expires);\n  installFinalParent(delegation,request,mode,()=>object.fetch(storagePath),stored,persistent,()=>env.PUBLIC_GITHUB_ACTIONS_ENABLED==="true"&&env.PUBLIC_GITHUB_ACTIONS_MCP_ENABLED==="true"&&(!persistent||env.PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED==="true"));');
 s=replace(s,'    if(securityRead)return publicSecurityStatus(mode,"circleci",true);','    if(securityRead)return publicSecurityStatus(mode,"circleci",true);\n    // Legacy mode-specific locators require full precedence resolution again.\n    installFinalParent(delegation,request,mode,()=>permanent.fetch("https://public-session/connection"),saved,true,()=>true,alias!==await manualAlias(env,supplied,"shared"));');
 s=replace(s,'  if(securityRead)return publicSecurityStatus(mode,"circleci",false,stored.expires);','  if(securityRead)return publicSecurityStatus(mode,"circleci",false,stored.expires);\n  // Temporary manual aliases can be promoted or replaced independently.\n  // Retain full proof for these and do not claim a one-read shortcut.\n  installFinalParent(delegation,request,mode,()=>object.fetch("https://public-session/session"),stored,false,()=>true,!!alias);');
 return s;
});
changed['src/read-api.ts']=patch('src/read-api.ts',s=>replace(s,'  artifactAdmission?:ArtifactTransferAdmission;','  artifactAdmission?:ArtifactTransferAdmission;\n  onBoundedOAuthLog?:(provider:"circleci"|"github-actions")=>void;'));
changed['src/index.ts']=patch('src/index.ts',s=>{
 s=replace(s,'interface Env extends SetupEnv, WorkerOAuthEnv {','interface Env extends SetupEnv, WorkerOAuthEnv {\n  onBoundedOAuthLog?:(provider:"circleci"|"github-actions")=>void;');
 return replace(s,'      return read("/api/v1/jobs/"+encodeURIComponent(job_id)+"/logs",args,undefined,85000);','      const result=await read("/api/v1/jobs/"+encodeURIComponent(job_id)+"/logs",args,undefined,85000);\n      if(args.log_version===2&&!result.isError)env.onBoundedOAuthLog?.("circleci");\n      return result;');
});
changed['src/github-actions-mcp.ts']=patch('src/github-actions-mcp.ts',s=>replace(s,'({job_id,...args})=>read("jobs/"+job_id+"/logs",{...args,log_version:2}));','async({job_id,...args})=>{const result=await read("jobs/"+job_id+"/logs",{...args,log_version:2});if(!result.isError)env.onBoundedOAuthLog?.("github-actions");return result;});'));
changed['src/public-worker.ts']=patch('src/public-worker.ts',s=>replace(s,'   MCP_DELEGATED_OAUTH:delegation?.expectedRevision?true:undefined,redactionOnlySecrets:delegation?.redactionOnlySecrets,','   MCP_DELEGATED_OAUTH:delegation?.expectedRevision?true:undefined,redactionOnlySecrets:delegation?.redactionOnlySecrets,\n   onBoundedOAuthLog:delegation?.expectedRevision?delegation.onBoundedOAuthLog:undefined,'));
changed['src/public-oauth.ts']=patch('src/public-oauth.ts',s=>{
 s=replace(s,'    const response=await dispatch(inner,{expectedRevision:c.props.revision,redactionOnlySecrets:[c.auth.token,c.props.key]});','    let parentChecks=0,logChecks=0,finalParent:(()=>Promise<number>)|null=null,logProvider:"circleci"|"github-actions"|undefined;\n    const response=await dispatch(inner,{expectedRevision:c.props.revision,redactionOnlySecrets:[c.auth.token,c.props.key],registerFinalParent:verify=>{parentChecks++;finalParent=verify;},onBoundedOAuthLog:provider=>{logChecks++;logProvider=provider;}});');
 s=replace(s,'    if(r.method==="POST"&&response.status===200){','    if(r.method==="POST"&&response.status===200&&logChecks!==0){\n     if(logChecks!==1||parentChecks!==1||logProvider!==c.props.provider){try{void response.body?.cancel().catch(()=>{});}catch{}return fail(503,"oauth_final_scope_unavailable");}');
 s=replace(s,'      const parent=await wait(proof(dispatch,cfg.origin,c.props.key,c.props.revision));\n      if(inactive())return unavailable();\n      if(!parent.grant)return [401,403,404].includes(parent.status)?invalid():unavailable();\n      if(parent.grant.provider!==c.props.provider||parent.grant.expiresAt!==c.props.expiresAt)return invalid();',
 '      const verify=finalParent as (()=>Promise<number>)|null;\n      if(verify){const status=await wait(verify());if(inactive())return unavailable();if(status!==204)return status===401?invalid():unavailable();}\n      else{\n       const parent=await wait(proof(dispatch,cfg.origin,c.props.key,c.props.revision));\n       if(inactive())return unavailable();\n       if(!parent.grant)return [401,403,404].includes(parent.status)?invalid():unavailable();\n       if(parent.grant.provider!==c.props.provider||parent.grant.expiresAt!==c.props.expiresAt)return invalid();\n      }');
 s=replace(s,'      return new Response(bytes,{status:response.status,headers:response.headers});','      if(logChecks!==1||parentChecks!==1||logProvider!==c.props.provider)return unavailable();\n      return new Response(bytes,{status:response.status,headers:response.headers});');
 return s;
});
for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(source,p))),h);
console.log(JSON.stringify({kind:'streamguard-oauth-scoped-prepare',pins,candidate_sha256:changed,prior_candidate_sha256:first.candidate_sha256,internal_parent_read_reservation:1,temporary_copy:true,product_unchanged:true,deploy:false}));
