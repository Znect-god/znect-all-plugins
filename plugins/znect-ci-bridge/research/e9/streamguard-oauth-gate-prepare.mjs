// Research only. Extends the exact confirmed scoped candidate in a temporary directory.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [source,dest]=process.argv.slice(2).map(p=>resolve(p));assert(source&&dest);
const root=dirname(fileURLToPath(import.meta.url)),prior=join(root,'streamguard-oauth-scoped-prepare.mjs');
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(readFileSync(prior)),'1d5491823fab424106d59621f1c7b6ae38e0f04e');
const first=JSON.parse(execFileSync(process.execPath,[prior,source,dest],{encoding:'utf8'}));
const gate=join(root,'streamguard-oauth-gate.ts');copyFileSync(gate,join(dest,'src/streamguard-oauth-gate.ts'));
const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const changed={};
const patch=(p,fn)=>{const f=join(dest,p),s=fn(readFileSync(f,'utf8'));writeFileSync(f,s);changed[p]=createHash('sha256').update(s).digest('hex');};
const old='onBoundedOAuthLog?:(provider:"circleci"|"github-actions")=>void';
const next='onBoundedOAuthLog?:(provider:"circleci"|"github-actions",phase:"begin"|"success"|"error")=>void';
patch('src/public-sessions.ts',s=>{
 s='import {matchesOAuthParent} from "./streamguard-oauth-gate";\n'+s;
 s=replace(s,old,next);
 s=replace(s,'expectedRevision?:string;observe?', 'expectedRevision?:string;expectedProvider?:"circleci"|"github-actions";expectedExpiresAt?:number|null;observe?');
 return replace(s,' d.observe?.({revision,provider,expiresAt:persistent?null:stored.expires});',' if(!matchesOAuthParent(d.expectedProvider,d.expectedExpiresAt,provider,persistent?null:stored.expires))return false;\n d.observe?.({revision,provider,expiresAt:persistent?null:stored.expires});');
});
patch('src/read-api.ts',s=>replace(s,old,next));
patch('src/index.ts',s=>{
 s=replace(s,old,next);
 return replace(s,'      const result=await read("/api/v1/jobs/"+encodeURIComponent(job_id)+"/logs",args,undefined,85000);\n      if(args.log_version===2&&!result.isError)env.onBoundedOAuthLog?.("circleci");\n      return result;',
 '      const bounded=args.log_version===2;\n      if(bounded)env.onBoundedOAuthLog?.("circleci","begin");\n      try{\n       const result=await read("/api/v1/jobs/"+encodeURIComponent(job_id)+"/logs",args,undefined,85000);\n       if(bounded)env.onBoundedOAuthLog?.("circleci",result.isError?"error":"success");\n       return result;\n      }catch(e){if(bounded)env.onBoundedOAuthLog?.("circleci","error");throw e;}');
});
patch('src/github-actions-mcp.ts',s=>replace(s,'async({job_id,...args})=>{const result=await read("jobs/"+job_id+"/logs",{...args,log_version:2});if(!result.isError)env.onBoundedOAuthLog?.("github-actions");return result;});',
 'async({job_id,...args})=>{env.onBoundedOAuthLog?.("github-actions","begin");try{const result=await read("jobs/"+job_id+"/logs",{...args,log_version:2});env.onBoundedOAuthLog?.("github-actions",result.isError?"error":"success");return result;}catch(e){env.onBoundedOAuthLog?.("github-actions","error");throw e;}});'));
patch('src/public-oauth.ts',s=>{
 s='import {createOAuthLogGate} from "./streamguard-oauth-gate";\n'+s;
 s=replace(s,'    let parentChecks=0,logChecks=0,finalParent:(()=>Promise<number>)|null=null,logProvider:"circleci"|"github-actions"|undefined;\n    const response=await dispatch(inner,{expectedRevision:c.props.revision,redactionOnlySecrets:[c.auth.token,c.props.key],registerFinalParent:verify=>{parentChecks++;finalParent=verify;},onBoundedOAuthLog:provider=>{logChecks++;logProvider=provider;}});',
 '    let parentChecks=0,finalParent:(()=>Promise<number>)|null=null;\n    const gate=createOAuthLogGate(c.props.provider);\n    const response=await dispatch(inner,{expectedRevision:c.props.revision,expectedProvider:c.props.provider,expectedExpiresAt:c.props.expiresAt,redactionOnlySecrets:[c.auth.token,c.props.key],registerFinalParent:verify=>{parentChecks++;finalParent=verify;},onBoundedOAuthLog:gate.mark});\n    const decision=gate.decision(response.status);\n    if(decision==="deny"){try{void response.body?.cancel().catch(()=>{});}catch{}return fail(503,"oauth_final_scope_unavailable");}');
 s=replace(s,'    if(r.method==="POST"&&response.status===200&&logChecks!==0){\n     if(logChecks!==1||parentChecks!==1||logProvider!==c.props.provider){','    if(decision==="verify"){\n     if(r.method!=="POST"||parentChecks!==1){');
 return replace(s,'      if(logChecks!==1||parentChecks!==1||logProvider!==c.props.provider)return unavailable();','      if(gate.decision(response.status)!=="verify"||parentChecks!==1)return unavailable();\n      if(!validGrant(c.props))return invalid();');
});
for(const [p,h] of Object.entries(first.pins))assert.equal(blob(readFileSync(join(source,p))),h);
console.log(JSON.stringify({kind:'streamguard-oauth-gate-prepare',gate_blob:blob(readFileSync(gate)),candidate_sha256:changed,prior_candidate_sha256:first.candidate_sha256,temporary_copy:true,product_unchanged:true,deploy:false}));
