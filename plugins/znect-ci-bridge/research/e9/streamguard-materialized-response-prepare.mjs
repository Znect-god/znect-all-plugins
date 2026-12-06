// Isolated research only. Reuses proven preparation without mutating product sources.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const [source,dest]=process.argv.slice(2).map(p=>resolve(p));assert(source&&dest);
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const sha=b=>createHash('sha256').update(b).digest('hex');
const prior=join(dirname(fileURLToPath(import.meta.url)),'streamguard-final-auth-prepare.mjs');
assert.equal(blob(readFileSync(prior)),'99e42d145917b65d00df906e15a8590ccb887467');
const pins={'src/public-sessions.ts':'03801a35c59bbfae0618c28eef22cf039ce4a848','src/public-worker.ts':'4da148c4cfd18304ee328abfdacb20dc44bb9916','src/index.ts':'5a13924294140f24080ac1a6cee58890d944af27','src/read-api.ts':'ea4cdfc5b05f186c13ca7c8223a08e9130871e65'};
for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(source,p))),h);
const first=JSON.parse(execFileSync(process.execPath,[prior,source,dest],{encoding:'utf8'}));
assert.equal(first.candidate_sha256,'041483bbc0273108e1f655d7cefee94d927641852c21ed03f4f745f4dc304739');
const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const patch=(p,fn)=>{const f=join(dest,p),s=fn(readFileSync(f,'utf8'));writeFileSync(f,s);return sha(s);};
const changed={};
changed['src/read-api.ts']=patch('src/read-api.ts',s=>{
 s=replace(s,'  artifactAdmission?:ArtifactTransferAdmission;','  artifactAdmission?:ArtifactTransferAdmission;\n  /** Internal request-local observation; never a client credential or header. */\n  observeMaterializedLogResponse?: (response:Response)=>void;');
 s=replace(s,'    return boundedJson(serialized,120000);','    const response=boundedJson(serialized,120000);\n    if(logRoute&&logView?.version===2&&response.status===200)env.observeMaterializedLogResponse?.(response);\n    return response;');
 s=replace(s,'        return boundedJson(serialized,85000);','        const response=boundedJson(serialized,85000);\n        if(operation==="logs"&&response.status===200)env.observeMaterializedLogResponse?.(response);\n        return response;');
 return s;
});
changed['src/index.ts']=patch('src/index.ts',s=>replace(s,'interface Env extends SetupEnv, WorkerOAuthEnv {','interface Env extends SetupEnv, WorkerOAuthEnv {\n  observeMaterializedLogResponse?: (response:Response)=>void;'));
changed['src/public-worker.ts']=patch('src/public-worker.ts',s=>{
 s=replace(s,'env,async(verified,config,artifactAdmission)=>{','env,async(verified,config,artifactAdmission,observeMaterializedLogResponse)=>{');
 return replace(s,'   MCP_RATE_LIMITER:env.PUBLIC_READ_LIMITER,artifactAdmission:','   observeMaterializedLogResponse,\n   MCP_RATE_LIMITER:env.PUBLIC_READ_LIMITER,artifactAdmission:');
});
changed['src/public-sessions.ts']=patch('src/public-sessions.ts',s=>{
 s=replace(s,'type Dispatch=(request:Request,config:Config,artifactAdmission?:ArtifactTransferAdmission)=>Promise<Response>;','type Dispatch=(request:Request,config:Config,artifactAdmission?:ArtifactTransferAdmission,observeMaterializedLogResponse?:(response:Response)=>void)=>Promise<Response>;');
 s=replace(s,'   try{\n     const response=await wait(dispatch(new Request(request,{signal}),config),discard);','   let held:Response|undefined,observed:Response|undefined,observations=0;\n   try{\n     const response=await wait(dispatch(new Request(request,{signal}),config,undefined,r=>{observations++;observed=r;}),discard);\n     held=response;');
 s=replace(s,'     if(response.status!==200)return response; // preserve provider errors and Retry-After','     if(response.status!==200){held=undefined;return response;} // preserve provider errors and Retry-After');
 const a=s.indexOf('     const reader=response.body.getReader(),parts:Uint8Array[]=[];let size=0;'),b=s.indexOf('     initial=stopped();if(initial)return failure(initial);',a);
 assert(a>=0&&b>a);
 s=s.slice(0,a)+'     // Only accept the exact successful bounded v2 JSON Response constructed\n     // by the trusted local read API. No header, client input, clone, global\n     // cache, or content-length grants provenance. Each closure is request-local.\n     if(observations!==1||observed!==response||response.bodyUsed||response.body.locked)return failure(503);\n'+s.slice(b);
 s=replace(s,'     const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}\n     initial=stopped();if(initial)return failure(initial);\n     return new Response(bytes,{status:response.status,headers:response.headers});\n   }catch{return failure(stopped()||503);}', '     initial=stopped();if(initial)return failure(initial);\n     if(response.bodyUsed||response.body?.locked)return failure(503);\n     // Research-only marker, explicitly not a product response header.\n     response.headers.set("x-fixture-materialized-reused","1");\n     held=undefined;return response;\n   }catch{return failure(stopped()||503);}\n   finally{if(held)discard(held);}');
 return s;
});
for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(source,p))),h);
console.log(JSON.stringify({kind:'streamguard-materialized-response-prepare',pins,prior_candidate_sha256:first.candidate_sha256,candidate_sha256:changed,request_local_observation:true,product_unchanged:true,temporary_copy:true,deploy:false}));
