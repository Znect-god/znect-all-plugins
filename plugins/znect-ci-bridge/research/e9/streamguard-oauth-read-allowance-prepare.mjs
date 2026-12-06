// Isolated final-read allowance, not a calendar-day or platform budget.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [source,dest]=process.argv.slice(2,4).map(p=>resolve(p)),mode=process.argv[4]??'normal';
assert(source&&dest&&['normal','fault','fault-mutations'].includes(mode));
const root=dirname(fileURLToPath(import.meta.url)),prior=join(root,'streamguard-oauth-manual-prepare.mjs');
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(blob(readFileSync(prior)),'2f1cac6ba6a2a0b12f4075957f1e371b5de56f00');
const first=JSON.parse(execFileSync(process.execPath,[prior,source,dest],{encoding:'utf8'}));
const expected={'src/public-sessions.ts':'81d8bc73914cb9d720264a5dcff50e0b6e5a0894d47d22a25b3d4cd7fb82b5e0','src/public-oauth.ts':'e8da209d79e1fcc6fbe9eb939e913adb5728dd8b7e4a59e0652f7a1dd1e8f06c'};
for(const [p,h] of Object.entries(expected))assert.equal(sha(readFileSync(join(dest,p))),h);
copyFileSync(join(root,'streamguard-oauth-read-allowance.ts'),join(dest,'src/streamguard-oauth-read-allowance.ts'));
const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const changed={},patch=(p,fn)=>{const f=join(dest,p),s=fn(readFileSync(f,'utf8'));writeFileSync(f,s);changed[p]=sha(s);};
patch('src/public-sessions.ts',s=>{
 s='import {createFinalReadAllowance} from "./streamguard-oauth-read-allowance";\n'+s;
 s=replace(s,'async function existingManual(env:PublicSessionEnv,alias:string,stop?:AbortSignal){','type FinalRead=(object:ReturnType<typeof stub>,path:string)=>Promise<Response>;\nasync function existingManual(env:PublicSessionEnv,alias:string,stop?:AbortSignal,finalRead?:FinalRead){');
 s=replace(s,'const r=await object.fetch(path);if(stop?.aborted)','const r=await (finalRead?finalRead(object,path):object.fetch(path));if(stop?.aborted)');
 s=replace(s,'selected:string,stop:AbortSignal,pointer?:','selected:string,stop:AbortSignal,read:FinalRead,pointer?:');
 s=replace(s,'existingManual(env,shared,stop)','existingManual(env,shared,stop,read)');
 s=replace(s,'existingManual(env,selected,stop)','existingManual(env,selected,stop,read)');
 s=replace(s,'return stub(env,pointer.id).fetch("https://public-session/session");','return read(stub(env,pointer.id),"https://public-session/session");');
 s=replace(s,'lookup:(stop:AbortSignal)=>Promise<Response>,original:','lookup:(stop:AbortSignal,read:FinalRead)=>Promise<Response>,maxReads:number,original:');
 s=replace(s,'   if(!valid())return 401;\n   try{\n    const response=await lookup(stop);','   if(!valid())return 401;\n   const allowance=createFinalReadAllowance(maxReads,stop);\n   const read:FinalRead=async(object,path)=>{allowance.take();const result=await object.fetch(path);if(stop.aborted){try{void result.body?.cancel().catch(()=>{});}catch{}throw Error("final_parent_stopped");}return result;};\n   try{\n    const response=await lookup(stop,read);');
 s=replace(s,'    return valid()&&current.envelope.iv===original.envelope.iv','    if(!allowance.finish())return 503;\n    return valid()&&current.envelope.iv===original.envelope.iv');
 s=replace(s,'   }catch{return 503;}\n  });','   }catch{return 503;}finally{allowance.close();}\n  });');
 s=replace(s,'()=>object.fetch(storagePath),stored,persistent','(_stop,read)=>read(object,storagePath),1,stored,persistent');
 s=replace(s,'stop=>alias===sharedAlias?permanent.fetch("https://public-session/connection"):finalManualRecord(env,sharedAlias!,alias!,stop),saved,true','(stop,read)=>alias===sharedAlias?read(permanent,"https://public-session/connection"):finalManualRecord(env,sharedAlias!,alias!,stop,read),alias===sharedAlias?1:3,saved,true');
 s=replace(s,'stop=>alias?finalManualRecord(env,sharedAlias!,alias,stop,{id,expires:manualPointerExpiry!}):object.fetch("https://public-session/session"),stored,false','(stop,read)=>alias?finalManualRecord(env,sharedAlias!,alias,stop,read,{id,expires:manualPointerExpiry!}):read(object,"https://public-session/session"),alias?(alias===sharedAlias?3:5):1,stored,false');
 if(mode==='fault'){
  s=replace(s,'(_stop,read)=>read(object,storagePath),1,stored,persistent','async(_stop,read)=>{const result=await read(object,storagePath);try{const extra=await read(object,storagePath);await extra.body?.cancel();}catch{}return result;},1,stored,persistent');
 }
 return s;
});
patch('src/public-oauth.ts',s=>{
 s='import {createFinalReadAllowance} from "./streamguard-oauth-read-allowance";\n'+s;
 s=replace(s,'      const verifier=new OAuthResourceServer<PublicOAuthEnv,Grant>({','      const grantAllowance=createFinalReadAllowance(1,stop),storage=env.OAUTH_KV;\n      if(!storage)return unavailable();\n      const finalStorage={get:async(...args:unknown[])=>{grantAllowance.take();const value=await Reflect.apply(storage.get,storage,args);if(stop.aborted)throw Error("final_grant_stopped");return value;},put:()=>grantAllowance.forbid(),delete:()=>grantAllowance.forbid(),list:()=>grantAllowance.forbid()} as unknown as KVNamespace;\n      const finalEnv={...env,OAUTH_KV:finalStorage};\n      const verifier=new OAuthResourceServer<PublicOAuthEnv,Grant>({');
 const a=s.indexOf('      const verifier=new OAuthResourceServer'),b=s.indexOf('      if(inactive()){discard(fresh)',a);assert(a>=0&&b>a);
 let body=s.slice(a,b);
 body=replace(body,'server.validateToken<Grant>(audience,token,env)','server.validateToken<Grant>(audience,token,finalEnv)');
 body=replace(body,'const fresh=await wait(verifier.fetch','let fresh:Response;try{fresh=await wait(verifier.fetch');
 body=replace(body,'signal:stop}),env,ctx),discard);','signal:stop}),finalEnv,ctx),discard);}catch(e){grantAllowance.close();throw e;}');
 if(mode==='fault')body+= '      if(c.props.provider==="circleci"){try{await finalStorage.get("fixture-extra-read");}catch{}}\n';
 if(mode==='fault-mutations')body+= '      try{if(c.props.provider==="github-actions")await finalStorage.list();else if(c.props.expiresAt===null)await finalStorage.put("fixture-forbidden","not-written");else await finalStorage.delete("fixture-forbidden");}catch{}\n';
 body+='      if(fresh.status===204&&!grantAllowance.finish()){discard(fresh);return unavailable();}\n      grantAllowance.close();\n';
 return s.slice(0,a)+body+s.slice(b);
});
for(const [p,h] of Object.entries(first.pins))assert.equal(blob(readFileSync(join(source,p))),h);
console.log(JSON.stringify({kind:'streamguard-oauth-read-allowance-prepare',mode,prior_candidate_sha256:first.candidate_sha256,candidate_sha256:changed,allowance_blob:blob(readFileSync(join(root,'streamguard-oauth-read-allowance.ts'))),temporary_copy:true,product_unchanged:true,deploy:false}));
