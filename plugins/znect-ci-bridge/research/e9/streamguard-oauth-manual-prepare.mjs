// Research only: exact manual locator final lookup without duplicate public admission.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [source,dest]=process.argv.slice(2).map(p=>resolve(p));assert(source&&dest);
const root=dirname(fileURLToPath(import.meta.url)),prior=join(root,'streamguard-oauth-dual-prepare.mjs');
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(blob(readFileSync(prior)),'0a04352cf8f4bc451f1c28974995d5fb06401d67');
const first=JSON.parse(execFileSync(process.execPath,[prior,source,dest],{encoding:'utf8'}));
const pins={'src/public-sessions.ts':'03801a35c59bbfae0618c28eef22cf039ce4a848','src/public-oauth.ts':'b6706c4694bf1a6a155a68ffa9cf9ec44ff4ca87'};
const expected={'src/public-sessions.ts':'c0959ceef5609dd4e0f975eefe416955ae13af4bd61ed21c52c7c72c80a7e733','src/public-oauth.ts':'81ce10f012683b87a061c5103cc28d961261533273e53ea161761369a9d75350'};
for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(source,p))),h);
for(const [p,h] of Object.entries(expected))assert.equal(sha(readFileSync(join(dest,p))),h);
const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const changed={},patch=(p,fn)=>{const f=join(dest,p),s=fn(readFileSync(f,'utf8'));writeFileSync(f,s);changed[p]=sha(s);};
patch('src/public-sessions.ts',s=>{
 s=replace(s,'registerFinalParent?:(verify:(()=>Promise<number>)|null)=>void','registerFinalParent?:(verify:(stop:AbortSignal)=>Promise<number>)=>void');
 s=replace(s,'async function existingManual(env:PublicSessionEnv,alias:string){\n const object=stub(env,alias),connection=await object.fetch("https://public-session/connection");',
 'async function existingManual(env:PublicSessionEnv,alias:string,stop?:AbortSignal){\n const object=stub(env,alias);\n const read=async(path:string)=>{if(stop?.aborted)throw Error("final_parent_stopped");const r=await object.fetch(path);if(stop?.aborted){try{void r.body?.cancel().catch(()=>{});}catch{}throw Error("final_parent_stopped");}return r;};\n const connection=await read("https://public-session/connection");');
 s=replace(s,'const found=await object.fetch("https://public-session/alias");','const found=await read("https://public-session/alias");');
 const helper=[
 ' // Resolve only the originally authorized locator. Shared record precedence',
 ' // is identical to initial authorization. No new public proof, quota,',
 ' // rate-limiter, provider request or arbitrary locator is admitted.',
 ' async function finalManualRecord(env:PublicSessionEnv,shared:string,selected:string,stop:AbortSignal,pointer?:{id:string;expires:number}):Promise<Response>{',
 '  const check=()=>{if(stop.aborted)throw Error("final_parent_stopped");};',
 '  const discard=(r:Response)=>{try{void r.body?.cancel().catch(()=>{});}catch{}};',
 '  check();let lookup=await existingManual(env,shared,stop);check();',
 '  if(selected!==shared){',
 '   if(lookup.connection.ok||lookup.pointer){discard(lookup.connection);return denied();}',
 '   discard(lookup.connection);check();lookup=await existingManual(env,selected,stop);check();',
 '  }',
 '  if(!pointer){if(lookup.connection.ok)return lookup.connection;discard(lookup.connection);return denied();}',
 '  if(lookup.connection.ok){discard(lookup.connection);return denied();}',
 '  discard(lookup.connection);',
 '  if(!lookup.pointer||lookup.pointer.id!==pointer.id||lookup.pointer.expires!==pointer.expires||lookup.pointer.expires<=Date.now())return denied();',
 '  check();return stub(env,pointer.id).fetch("https://public-session/session");',
 ' }',
 ].join('\n');
 s=replace(s,'async function registrationAlias(env:PublicSessionEnv,token:string,mode:"web"|"mcp",source?:{id:string;config:Config}){',helper+'\nasync function registrationAlias(env:PublicSessionEnv,token:string,mode:"web"|"mcp",source?:{id:string;config:Config}){');
 s=replace(s,'lookup:()=>Promise<Response>,original:{envelope:{iv:string;data:string};expires?:number},persistent:boolean,enabled:()=>boolean=()=>true,fallback=false','lookup:(stop:AbortSignal)=>Promise<Response>,original:{envelope:{iv:string;data:string};expires?:number},persistent:boolean,enabled:()=>boolean=()=>true');
 s=replace(s,'  if(fallback){d.registerFinalParent(null);return;}\n','');
 s=replace(s,' // One extra exact storage lookup reserved per initially admitted request.',' // One final parent closure per initially admitted request. Fixed paths:\n // direct/shared saved: 1 read; shared temporary or legacy saved: <=3;\n // legacy temporary: <=5. No retry or additional public admission.');
 s=replace(s,'  d.registerFinalParent(async()=>{','  d.registerFinalParent(async stop=>{');
 s=replace(s,'const valid=()=>!r.signal.aborted&&enabled()','const valid=()=>!r.signal.aborted&&!stop.aborted&&enabled()');
 s=replace(s,'const response=await lookup();','const response=await lookup(stop);\n    if(stop.aborted){try{void response.body?.cancel().catch(()=>{});}catch{}return 503;}');
 s=replace(s,'let id:string,alias:string|undefined;','let id:string,alias:string|undefined,sharedAlias:string|undefined,manualPointerExpiry:number|undefined;');
 s=replace(s,'alias=await manualAlias(env,supplied,"shared");\n   let lookup=','alias=await manualAlias(env,supplied,"shared");sharedAlias=alias;\n   let lookup=');
 s=replace(s,'    // Legacy mode-specific locators require full precedence resolution again.','    // Legacy locators require shared-first precedence resolution again.');
 s=replace(s,'installFinalParent(delegation,request,mode,()=>permanent.fetch("https://public-session/connection"),saved,true,()=>true,alias!==await manualAlias(env,supplied,"shared"));',
 'installFinalParent(delegation,request,mode,stop=>alias===sharedAlias?permanent.fetch("https://public-session/connection"):finalManualRecord(env,sharedAlias!,alias!,stop),saved,true);');
 s=replace(s,'if(!hex.test(pointer.id)||pointer.expires<=Date.now())return denied();id=pointer.id;}','if(!hex.test(pointer.id)||pointer.expires<=Date.now())return denied();id=pointer.id;manualPointerExpiry=pointer.expires;}');
 s=replace(s,'  // Temporary manual aliases can be promoted or replaced independently.\n  // Retain full proof for these and do not claim a one-read shortcut.','  // Recheck manual alias precedence and exact pointer before the stored session.');
 s=replace(s,'installFinalParent(delegation,request,mode,()=>object.fetch("https://public-session/session"),stored,false,()=>true,!!alias);',
 'installFinalParent(delegation,request,mode,stop=>alias?finalManualRecord(env,sharedAlias!,alias,stop,{id,expires:manualPointerExpiry!}):object.fetch("https://public-session/session"),stored,false);');
 return s;
});
patch('src/public-oauth.ts',s=>{
 s=replace(s,'finalParent:(()=>Promise<number>)|null=null','finalParent:((stop:AbortSignal)=>Promise<number>)|null=null');
 s=replace(s,'const verify=finalParent as (()=>Promise<number>)|null;','const verify=finalParent as ((stop:AbortSignal)=>Promise<number>)|null;');
 const a=s.indexOf('      if(verify){const status=await wait(verify());'),b=s.indexOf('\n      if(inactive())return unavailable();',a);
 assert(a>=0&&b>a);const previous=s.slice(a,b);
 assert(previous.includes('await wait(proof(dispatch,cfg.origin,c.props.key,c.props.revision))'));
 return s.slice(0,a)+'      if(!verify)return unavailable();\n      const status=await wait(verify(stop));if(inactive())return unavailable();if(status!==204)return status===401?invalid():unavailable();'+s.slice(b);
});
for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(source,p))),h);
console.log(JSON.stringify({kind:'streamguard-oauth-manual-prepare',pins,candidate_sha256:changed,prior_candidate_sha256:first.candidate_sha256,temporary_copy:true,product_unchanged:true,deploy:false}));
