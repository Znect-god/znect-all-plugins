// Research only. Independent observation at the already-redacted bounded read API.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [source,dest]=process.argv.slice(2,4).map(p=>resolve(p)),mode=process.argv[4]??'normal';
assert(source&&dest&&['normal','sdk-omitted','route-omitted'].includes(mode));
const root=dirname(fileURLToPath(import.meta.url)),prior=join(root,'streamguard-oauth-gate-prepare.mjs');
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(blob(readFileSync(prior)),'f104d73f69e1b9f8b08ea0b1e9559635b8d77a2c');
const first=JSON.parse(execFileSync(process.execPath,[prior,source,dest],{encoding:'utf8'}));
const pins={'src/public-sessions.ts':'03801a35c59bbfae0618c28eef22cf039ce4a848','src/public-worker.ts':'4da148c4cfd18304ee328abfdacb20dc44bb9916','src/index.ts':'5a13924294140f24080ac1a6cee58890d944af27','src/read-api.ts':'ea4cdfc5b05f186c13ca7c8223a08e9130871e65','src/github-actions-mcp.ts':'2963d7797aff0536f83d2ebebfd19bce992c4b04','src/public-oauth.ts':'b6706c4694bf1a6a155a68ffa9cf9ec44ff4ca87'};
for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(source,p))),h);
const expected={'src/public-sessions.ts':'5aaba309795337c1ae1ebdaef407466282424acd146d5f4de9f3c6b6c0e688e7','src/read-api.ts':'90081779077beb42cca292a3f3e1e59d65ccc43bc6eacb565c14f43b9f63ec33','src/index.ts':'ae464b105af56b6feed0b80e8d641a4fdb97c4a49a82f1359d412cd18b0142cc','src/github-actions-mcp.ts':'e7effc5d76458092b3afb45e5268c7e49e147477295190c5c459d803100e9937','src/public-oauth.ts':'ec4fdd78eff577f7afbc97b8af3e6035884ef35c39f3689ff00015bd2bc2303f'};
for(const [p,h] of Object.entries(expected))assert.equal(sha(readFileSync(join(dest,p))),h);
const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const changed={};
const patch=(p,fn)=>{const f=join(dest,p),s=fn(readFileSync(f,'utf8'));writeFileSync(f,s);changed[p]=sha(s);};
const mark='onMaterializedOAuthLog?:(provider:"circleci"|"github-actions")=>void';
patch('src/public-sessions.ts',s=>replace(s,'onBoundedOAuthLog?:(provider:"circleci"|"github-actions",phase:"begin"|"success"|"error")=>void};','onBoundedOAuthLog?:(provider:"circleci"|"github-actions",phase:"begin"|"success"|"error")=>void; '+mark+'};'));
patch('src/index.ts',s=>{
 s=replace(s,'  onBoundedOAuthLog?:(provider:"circleci"|"github-actions",phase:"begin"|"success"|"error")=>void;','  onBoundedOAuthLog?:(provider:"circleci"|"github-actions",phase:"begin"|"success"|"error")=>void;\n  '+mark+';');
 if(mode==='sdk-omitted'){
  s=replace(s,'      if(bounded)env.onBoundedOAuthLog?.("circleci","begin");','      // injected missing begin');
  s=replace(s,'       if(bounded)env.onBoundedOAuthLog?.("circleci",result.isError?"error":"success");','       // injected missing completion');
  s=replace(s,'      }catch(e){if(bounded)env.onBoundedOAuthLog?.("circleci","error");throw e;}','      }catch(e){throw e;}');
 }
 return s;
});
if(mode==='sdk-omitted')patch('src/github-actions-mcp.ts',s=>{
 s=replace(s,'env.onBoundedOAuthLog?.("github-actions","begin");','');
 s=replace(s,'env.onBoundedOAuthLog?.("github-actions",result.isError?"error":"success");','');
 return replace(s,'env.onBoundedOAuthLog?.("github-actions","error");','');
});
patch('src/read-api.ts',s=>{
 s=replace(s,'  artifactAdmission?:ArtifactTransferAdmission;','  artifactAdmission?:ArtifactTransferAdmission;\n  '+mark+';');
 if(mode!=='route-omitted'){
  s=replace(s,'    return boundedJson(serialized,120000);','    const response=boundedJson(serialized,120000);\n    if(logRoute&&logView?.version===2&&response.status===200)env.onMaterializedOAuthLog?.("github-actions");\n    return response;');
  s=replace(s,'        return boundedJson(serialized,85000);','        const response=boundedJson(serialized,85000);\n        if(operation==="logs"&&response.status===200)env.onMaterializedOAuthLog?.("circleci");\n        return response;');
 }
 return s;
});
patch('src/public-worker.ts',s=>replace(s,'   onBoundedOAuthLog:delegation?.expectedRevision?delegation.onBoundedOAuthLog:undefined,','   onBoundedOAuthLog:delegation?.expectedRevision?delegation.onBoundedOAuthLog:undefined,\n   onMaterializedOAuthLog:delegation?.expectedRevision?delegation.onMaterializedOAuthLog:undefined,'));
patch('src/public-oauth.ts',s=>{
 s=replace(s,'    const gate=createOAuthLogGate(c.props.provider);','    const gate=createOAuthLogGate(c.props.provider);\n    let materialized=0,foreignMaterialized=false;\n    const consistent=(decision:"pass"|"verify"|"deny")=>!foreignMaterialized&&(decision==="verify"?materialized===1:decision==="pass"&&materialized===0);');
 s=replace(s,'onBoundedOAuthLog:gate.mark});','onBoundedOAuthLog:gate.mark,onMaterializedOAuthLog:provider=>{materialized++;if(provider!==c.props.provider)foreignMaterialized=true;}});');
 s=replace(s,'    if(decision==="deny"){','    if(!consistent(decision)){');
 return replace(s,'      if(gate.decision(response.status)!=="verify"||parentChecks!==1)return unavailable();','      if(gate.decision(response.status)!=="verify"||!consistent("verify")||parentChecks!==1)return unavailable();');
});
for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(source,p))),h);
console.log(JSON.stringify({kind:'streamguard-oauth-dual-observation-prepare',mode,pins,candidate_sha256:changed,prior_candidate_sha256:first.candidate_sha256,temporary_copy:true,product_unchanged:true,deploy:false}));
