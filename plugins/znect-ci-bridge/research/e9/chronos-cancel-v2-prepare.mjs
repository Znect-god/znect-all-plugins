// Research only. Prepare an isolated candidate from pinned production source.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,cpSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
export const pins={'src/read-api.ts':'ea4cdfc5b05f186c13ca7c8223a08e9130871e65','src/network-budget.ts':'80ec52a4385315875745dbf69e2ca08a78a1d814','src/security.ts':'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca','src/providers/circleci.ts':'4cfeab524e8e2d8e0c8e32945d1bd32c0c2dd737','src/circleci-v3.ts':'9e739a3202013279951a65f17f8bde8846cd26f6'};
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const sha=s=>createHash('sha256').update(s).digest('hex');
function patch(s,a,b){assert.equal(s.split(a).length,2,a);return s.replace(a,b);}
export function change(path,s){if(path==='src/network-budget.ts'){
 s=patch(s,'private readonly parent?: NetworkBudget) {','private readonly parent?: NetworkBudget, private readonly operationSignal?: AbortSignal) {');
 s=patch(s,'},this.now,this);','},this.now,this,this.operationSignal);');
 s=patch(s,'  assertTime(): void { this.parent?.assertTime();','  cancellationEnabled(): boolean {return Boolean(this.operationSignal)||Boolean(this.parent?.cancellationEnabled());}\n  isCancelled(): boolean {return Boolean(this.operationSignal?.aborted)||Boolean(this.parent?.isCancelled());}\n  assertNotCancelled(): void {if(this.isCancelled())throw Error("CircleCI operation cancelled.");}\n  assertTime(): void { this.assertNotCancelled(); this.parent?.assertTime();');
 s=patch(s,'return parent?AbortSignal.any([parent,local]):local;','const signals=[local,...(parent?[parent]:[]),...(this.operationSignal?[this.operationSignal]:[])];\n    return signals.length>1?AbortSignal.any(signals):local;');
 s=patch(s,'return upstreamSignal ? AbortSignal.any([upstreamSignal, deadlineSignal]) : deadlineSignal;','const signals=[deadlineSignal,...(upstreamSignal?[upstreamSignal]:[]),...(this.operationSignal?[this.operationSignal]:[])];\n    return signals.length>1?AbortSignal.any(signals):deadlineSignal;');
 }else if(path==='src/security.ts'){
 s=patch(s,'/** Normalize network failures',`// Opt-in operation only: stop waiting even for a noncooperative fetch. A late
// response is discarded; this does not assert that a remote provider stopped.
function waitForScopedResponse(url:string,init:RequestInit,signal:AbortSignal):Promise<Response>{
  return new Promise((resolve,reject)=>{
    let finished=false;
    const abort=()=>{if(finished)return;finished=true;signal.removeEventListener("abort",abort);reject(new DOMException("Operation stopped.","AbortError"));};
    if(signal.aborted){abort();return;}
    signal.addEventListener("abort",abort,{once:true});
    const failed=(error:unknown)=>{if(finished)return;finished=true;signal.removeEventListener("abort",abort);reject(error);};
    try{fetch(url,init).then(response=>{
      if(finished){void discardResponseBody(response,undefined,true);return;}
      if(signal.aborted){abort();void discardResponseBody(response,undefined,true);return;}
      finished=true;signal.removeEventListener("abort",abort);resolve(response);
    },failed);}catch(error){failed(error);}
  });
}
/** Normalize network failures`);
 s=patch(s,'    return await fetch(url, boundedInit);','    return budget?.cancellationEnabled()&&boundedInit.signal?await waitForScopedResponse(url,boundedInit,boundedInit.signal):await fetch(url, boundedInit);');
 s=patch(s,'export async function discardResponseBody(response: Response): Promise<void> {\n  try {\n    await response.body?.cancel();','export async function discardResponseBody(response: Response,budget?:NetworkBudget,detached=false): Promise<void> {\n  try {\n    const cancelled=response.body?.cancel();\n    if(detached||budget?.cancellationEnabled()){void cancelled?.catch(()=>{});return;}\n    await cancelled;');
 s=patch(s,'  if (!response.body) return { text: "", truncated: false };','  if (!response.body) {budget?.assertNotCancelled();return { text: "", truncated: false };}');
 s=patch(s,'    await discardResponseBody(response);\n    return { text: "", truncated: true };','    await discardResponseBody(response,budget);\n    budget?.assertNotCancelled();\n    return { text: "", truncated: true };');
 s=patch(s,'  const reader = response.body.getReader();\n  const chunks: Uint8Array[] = [];',`  if(budget?.cancellationEnabled()){
    // Same UTF-8 replacement/BOM behavior as the original one-shot decoder,
    // without retaining or copying every provider byte into an aggregate buffer.
    const decoder=new TextDecoder();let text="";
    const read=await consumeBoundedBytes(response,maxBytes,budget,part=>{text+=decoder.decode(part,{stream:true});});
    text+=decoder.decode();budget.assertNotCancelled();
    return {text,truncated:read.truncated};
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];`);
 }else if(path==='src/circleci-v3.ts'){
 assert.equal(s.split('discardResponseBody(response)').length-1,13);assert.equal(s.split('discardResponseBody(r)').length-1,1);
 s=s.replaceAll('discardResponseBody(response)','discardResponseBody(response,budget)').replaceAll('discardResponseBody(r)','discardResponseBody(r,budget)');
 }else if(path==='src/read-api.ts'){
 s=patch(s,'  let jobOperation=false;','  let jobOperation=false;\n  let inventoryBudget:NetworkBudget|undefined;');
 const anchor='const { project, connection, scope, adapter, budget } = getCircleCiAdapter(env, projectId, url.searchParams.get("connection_id") ?? undefined);';
 s=patch(s,anchor,`const scopedCancellation=!internalTarget&&!sharedBudget&&!comparisonProjection?new NetworkBudget(undefined,Date.now,undefined,request.signal):undefined;
      const { project, connection, scope, adapter, budget } = getCircleCiAdapter(env, projectId, url.searchParams.get("connection_id") ?? undefined,undefined,undefined,false,scopedCancellation);
      inventoryBudget=scopedCancellation;
      inventoryBudget?.assertNotCancelled();`);
 // Both inventory return paths: upstream throttle keeps precedence, otherwise
 // no partial or misleading successful inventory after an observed cancellation.
 const i=s.indexOf('      inventoryBudget=scopedCancellation;');assert(i>0);
 const prefix=s.slice(0,i),tail=s.slice(i);
 const old='if(networkBudget.upstream_rate_limited)return rateLimitResponse(new CircleCiRateLimitError(networkBudget.retry_after_seconds));';
 assert.equal(tail.split(old).length,3);
 s=prefix+tail.replaceAll(old,old+'\n      inventoryBudget?.assertNotCancelled();').replace('\n      inventoryBudget?.assertNotCancelled();\n        return boundedJson','\n        inventoryBudget?.assertNotCancelled();\n        return boundedJson');
 s=patch(s,'    if (error instanceof CircleCiRateLimitError) return rateLimitResponse(error);\n    const message =','    if (error instanceof CircleCiRateLimitError) return rateLimitResponse(error);\n    if(inventoryBudget?.isCancelled())return json({error:"request_cancelled",incomplete:true},499);\n    const message =');
 }return s;}
export function prepare(rootArg,targetArg){
 const root=resolve(rootArg),target=resolve(targetArg);assert(!existsSync(target));assert(!target.startsWith(root+'/')&&root!==target);
 for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(root,p))),h,p);
 mkdirSync(target,{recursive:true});
 for(const d of ['src','scripts','test'])if(existsSync(join(root,d)))cpSync(join(root,d),join(target,d),{recursive:true});
 for(const f of ['package.json','package-lock.json','tsconfig.json','wrangler.toml','wrangler.standard.toml','wrangler.public.toml','vitest.config.ts'])if(existsSync(join(root,f)))cpSync(join(root,f),join(target,f));
 const candidate={};for(const p of Object.keys(pins)){const original=readFileSync(join(root,p),'utf8'),s=change(p,original);writeFileSync(join(target,p),s);candidate[p]=sha(s);assert.equal(blob(readFileSync(join(root,p))),pins[p]);}
 return {kind:'chronos-cancellation-v2-prepare',pins,candidate,product_source_unchanged:true,temporary_copy:true,deploy:false};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const [root,target]=process.argv.slice(2);assert(root&&target);console.log(JSON.stringify(prepare(root,target)));}
