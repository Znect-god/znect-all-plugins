// Isolated OAuth final verification experiment. No production change.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,cpSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const [source,dest]=process.argv.slice(2).map(p=>resolve(p));
assert(source&&dest&&!existsSync(dest)&&source!==dest&&!dest.startsWith(source+'/'));
const path='src/public-oauth.ts',pin='b6706c4694bf1a6a155a68ffa9cf9ec44ff4ca87';
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const original=readFileSync(join(source,path));assert.equal(blob(original),pin);
let s=original.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace('import {allowedOAuthClient} from "./oauth-client-policy";','import {allowedOAuthClient} from "./oauth-client-policy";\nimport {NetworkBudget} from "./network-budget";\nimport {consumeBoundedBytes} from "./security";');
const code=String.raw`
    // Isolated experiment: only completed POST response bodies. No provisional
    // SDK bytes, no changes to authorization or token exchange. This tests the
    // second OAuth library validation AND the original managed record revision.
    // The local post-dispatch deadline/cap are not approved production limits.
    if(r.method==="POST"&&response.status===200){
     const cap=1024*1024,deadline=Date.now()+5000,timeout=AbortSignal.timeout(5000),stop=AbortSignal.any([r.signal,timeout]);
     const inactive=()=>stop.aborted||Date.now()>=deadline;
     const invalid=()=>fail(401,"invalid_token",{"www-authenticate":'Bearer error="invalid_token", resource_metadata="'+cfg.origin+RS_META+'"'});
     const unavailable=()=>fail(503,"oauth_final_verification_unavailable");
     const discard=(x:Response)=>{try{void x.body?.cancel().catch(()=>{});}catch{}};
     async function wait<T>(operation:Promise<T>,dispose?:(x:T)=>void):Promise<T>{
      let abort:()=>void=()=>{};
      const guarded=new Promise<T>((resolve,reject)=>{
       let done=false;abort=()=>{if(done)return;done=true;reject(Error("final_verification_stopped"));};
       stop.addEventListener("abort",abort,{once:true});if(stop.aborted)abort();
       operation.then(x=>{if(done){dispose?.(x);return;}done=true;resolve(x);},e=>{if(done)return;done=true;reject(e);});
      });
      try{return await guarded;}finally{stop.removeEventListener("abort",abort);}
     }
     if(inactive()){discard(response);return unavailable();}
     const type=response.headers.get("content-type")||"";
     if(!response.body||!/^(?:application\/json|text\/event-stream)(?:;|$)/i.test(type)){discard(response);return unavailable();}
     try{
      const parts:Uint8Array[]=[];let size=0;
      const read=await consumeBoundedBytes(response,cap,new NetworkBudget({requests:1,bytes:cap,ms:5000}),x=>{parts.push(x.slice());size+=x.byteLength;},stop);
      if(read.truncated||inactive())return unavailable();
      const bytes=new Uint8Array(size);let offset=0;for(const x of parts){bytes.set(x,offset);offset+=x.byteLength;}
      // Use the same pinned library, not a local token parser or cache.
      const verifier=new OAuthResourceServer<PublicOAuthEnv,Grant>({
       resourceMetadata:{resource:cfg.resource,authorization_servers:[cfg.origin],resource_name:"Cibridge 2.0 MCP"},
       requiredScopes:[READ],
       validateToken:()=>async(audience,token)=>server.validateToken<Grant>(audience,token,env),
       handler:{fetch:async(_r,_e,fresh)=>{
        if(!validGrant(fresh.props)||!fresh.auth.scope.includes(READ)||fresh.auth.clientId!==c.auth.clientId||
           fresh.auth.userId!==c.auth.userId||fresh.props.key!==c.props.key||fresh.props.revision!==c.props.revision||
           fresh.props.provider!==c.props.provider||fresh.props.expiresAt!==c.props.expiresAt||
           await subject(fresh.props,env)!==fresh.auth.userId)return invalid();
        return new Response(null,{status:204});
       }}
      });
      const fresh=await wait(verifier.fetch(new Request(cfg.resource,{headers:{authorization:"Bearer "+c.auth.token},signal:stop}),env,ctx),discard);
      if(inactive()){discard(fresh);return unavailable();}
      if(fresh.status!==204){discard(fresh);return fresh.status===401||fresh.status===403?invalid():unavailable();}
      // Fresh parent check (after library verification); scope and revision are
      // still checked by the existing isolated session router. Not atomic with
      // the grant check or delivery. No claim of instantaneous revocation.
      const parent=await wait(proof(dispatch,cfg.origin,c.props.key,c.props.revision));
      if(inactive())return unavailable();
      if(!parent.grant)return [401,403,404].includes(parent.status)?invalid():unavailable();
      if(parent.grant.provider!==c.props.provider||parent.grant.expiresAt!==c.props.expiresAt)return invalid();
      if(inactive())return unavailable();
      return new Response(bytes,{status:response.status,headers:response.headers});
     }catch{return unavailable();}
    }
`;
replace('    return response;\n   }}',''+code+'    return response;\n   }}');
mkdirSync(dest,{recursive:true});
for(const p of ['src','scripts','test','package.json','package-lock.json','tsconfig.json','wrangler.toml','wrangler.public.toml','vitest.config.ts'])if(existsSync(join(source,p)))cpSync(join(source,p),join(dest,p),{recursive:true});
writeFileSync(join(dest,path),s);assert.equal(blob(readFileSync(join(source,path))),pin);
console.log(JSON.stringify({kind:'streamguard-oauth-final-prepare',original_blob:pin,candidate_sha256:createHash('sha256').update(s).digest('hex'),temporary_copy:true,product_unchanged:true,post_dispatch_fixture_deadline_ms:5000,fixture_response_cap:1048576,deploy:false}));
