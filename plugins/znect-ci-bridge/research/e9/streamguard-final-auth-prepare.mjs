// Research-only copy. Original product tree remains unchanged.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,cpSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const [source,destination]=process.argv.slice(2).map(p=>resolve(p));
assert(source&&destination&&!existsSync(destination)&&!destination.startsWith(source+'/')&&source!==destination);
const pin='03801a35c59bbfae0618c28eef22cf039ce4a848';
const path='src/public-sessions.ts',raw=readFileSync(join(source,path));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(raw),pin);
let s=raw.toString('utf8');
function replace(a,b){assert.equal(s.split(a).length,2,a);s=s.replace(a,b);}
const helper=String.raw`
 // E9 isolated research only. 1500 ms is a deliberately short fixture deadline,
 // not an approved product policy. Existing response privacy/size checks run first.
 const atomicLogPath=(r:Request)=>r.method==="GET"&&
   /^\/api\/v1\/(?:jobs\/[a-fA-F0-9-]+|github-actions\/jobs\/gha-job:[1-9][0-9]*:[1-9][0-9]*:[1-9][0-9]*)\/logs$/.test(new URL(r.url).pathname)&&
   new URL(r.url).searchParams.get("log_version")==="2";
 async function atomicLogRead(request:Request,dispatch:Dispatch,config:Config,lookup:()=>Promise<Response>,original:{envelope:{iv:string;data:string};expires?:number},persistent:boolean,enabled:()=>boolean=()=>true):Promise<Response>{
   const deadline=Date.now()+1500,timeout=AbortSignal.timeout(1500),signal=AbortSignal.any([request.signal,timeout]);
   const expired=()=>!persistent&&(!Number.isSafeInteger(original.expires)||original.expires!<=Date.now());
   const stopped=()=>request.signal.aborted?499:expired()?401:timeout.aborted||Date.now()>=deadline?503:!enabled()?401:0;
   const failure=(status:number)=>json({error:status===401?"session_invalid_or_expired":status===499?"request_cancelled":status===413?"atomic_response_limit":"session_unavailable"},status);
   // Stop waiting for a noncooperative promise. Late responses are discarded;
   // this does not prove that the underlying provider has stopped its operation.
   async function wait<T>(operation:Promise<T>,discard?:(value:T)=>void):Promise<T>{
     let abort:()=>void=()=>{};
     const guarded=new Promise<T>((resolve,reject)=>{
       let done=false;
       abort=()=>{if(done)return;done=true;reject(Error("atomic_stopped"));};
       signal.addEventListener("abort",abort,{once:true});
       if(signal.aborted)abort();
       operation.then(value=>{if(done){discard?.(value);return;}done=true;resolve(value);},error=>{if(done)return;done=true;reject(error);});
     });
     try{return await guarded;}finally{signal.removeEventListener("abort",abort);}
   }
   const discard=(r:Response)=>{try{void r.body?.cancel().catch(()=>{});}catch{}};
   let initial=stopped();if(initial)return failure(initial);
   try{
     const response=await wait(dispatch(new Request(request,{signal}),config),discard);
     initial=stopped();if(initial){discard(response);return failure(initial);}
     if(response.status!==200)return response; // preserve provider errors and Retry-After
     if(!response.body||!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")||"")){discard(response);return failure(503);}
     const reader=response.body.getReader(),parts:Uint8Array[]=[];let size=0;
     try{
       for(;;){
         const value=await wait(reader.read());
         if(value.done)break;
         size+=value.value.byteLength;
         if(size>600000){void reader.cancel().catch(()=>{});return failure(413);}
         parts.push(value.value);
       }
     }finally{try{reader.releaseLock();}catch{}}
     initial=stopped();if(initial)return failure(initial);
     // No provisional bytes are returned. This single extra read checks exact
     // encrypted record identity, but is NOT an atomic transaction with delivery.
     const current=await wait(lookup(),discard);
     initial=stopped();if(initial){discard(current);return failure(initial);}
     if(!current.ok){discard(current);return failure(current.status===401||current.status===404?401:503);}
     const latest=await wait(current.json<Stored>());
     initial=stopped();if(initial)return failure(initial);
     if(!latest||!latest.envelope||typeof latest.envelope.iv!=="string"||typeof latest.envelope.data!=="string")return failure(503);
     if(latest.envelope.iv!==original.envelope.iv||latest.envelope.data!==original.envelope.data||
       !persistent&&(latest.expires!==original.expires||latest.expires<=Date.now()))return failure(401);
     const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
     initial=stopped();if(initial)return failure(initial);
     return new Response(bytes,{status:response.status,headers:response.headers});
   }catch{return failure(stopped()||503);}
 }
`;
replace('type Dispatch=(request:Request,config:Config,artifactAdmission?:ArtifactTransferAdmission)=>Promise<Response>;','type Dispatch=(request:Request,config:Config,artifactAdmission?:ArtifactTransferAdmission)=>Promise<Response>;\n'+helper);
replace('  // No binary admission for MCP, legacy or other read routes.\n  return await dispatch(request,config);',
'  if(mode==="web"&&!delegation&&atomicLogPath(request))return atomicLogRead(request,dispatch,config,()=>object.fetch(storagePath),stored,persistent,()=>env.PUBLIC_GITHUB_ACTIONS_ENABLED==="true"&&(!persistent||env.PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED==="true"));\n  // No binary admission for MCP, legacy or other read routes.\n  return await dispatch(request,config);');
replace('    return await dispatch(verifiedRequest,config,artifactAdmissionFor(verifiedRequest,env,config,verify,undefined,keepCleanup));',
'    if(mode==="web"&&!delegation&&atomicLogPath(verifiedRequest))return atomicLogRead(verifiedRequest,dispatch,config,()=>permanent.fetch("https://public-session/connection"),saved,true);\n    return await dispatch(verifiedRequest,config,artifactAdmissionFor(verifiedRequest,env,config,verify,undefined,keepCleanup));');
replace('  return await dispatch(request,config,artifactAdmissionFor(request,env,config,verify,stored.expires,keepCleanup));',
'  if(mode==="web"&&!delegation&&atomicLogPath(request))return atomicLogRead(request,dispatch,config,()=>object.fetch("https://public-session/session"),stored,false);\n  return await dispatch(request,config,artifactAdmissionFor(request,env,config,verify,stored.expires,keepCleanup));');
mkdirSync(destination,{recursive:true});
for(const p of ['src','scripts','test','package.json','package-lock.json','tsconfig.json','wrangler.toml','wrangler.public.toml','vitest.config.ts'])if(existsSync(join(source,p)))cpSync(join(source,p),join(destination,p),{recursive:true});
writeFileSync(join(destination,path),s);assert.equal(blob(readFileSync(join(source,path))),pin);
console.log(JSON.stringify({kind:'streamguard-final-auth-prepare',original_blob:pin,candidate_sha256:createHash('sha256').update(s).digest('hex'),temporary_copy:true,product_unchanged:true,deadline_fixture_ms:1500,deploy:false}));
