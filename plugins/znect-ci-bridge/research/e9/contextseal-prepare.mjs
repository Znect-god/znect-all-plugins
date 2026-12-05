// Research-only preparation for transport tests. Never writes to canonical source.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,cpSync,existsSync,lstatSync,realpathSync} from 'node:fs';
import {resolve,join,relative,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const sha=s=>createHash('sha256').update(s).digest('hex');
const patch=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
function candidate(s){
 s=patch(s,'function secretValues(env:SecretEnv):(string|undefined)[] {','function secretValues(env:SecretEnv,githubValues=githubActionsSecretValues):(string|undefined)[] {');
 s=patch(s,'...githubActionsSecretValues(env.ZNECT_GITHUB_ACTIONS_CREDENTIALS)','...githubValues(env.ZNECT_GITHUB_ACTIONS_CREDENTIALS)');
 s=patch(s,'  const secrets=secretValues(env);\n  // Replace overlapping','  return createKnownSecretRedactorForValues(secretValues(env));\n}\nfunction createKnownSecretRedactorForValues(secrets:(string|undefined)[]):(value:string)=>string {\n  // Replace overlapping');
 s=patch(s,'  const sensitive=sensitiveField;\n  function visit',`  const sensitive=sensitiveField;
  let previousRaw:string|undefined,githubReady=false,previousGithub:string[]=[];
  const githubValues=(raw:string|undefined)=>{
    if(githubReady&&raw===previousRaw)return previousGithub;
    const values=githubActionsSecretValues(raw);
    githubReady=true;
    previousRaw=raw;
    previousGithub=values;
    return values;
  };
  let previous:(string|undefined)[]|undefined,prepared:((value:string)=>string)|undefined;
  const redact=(value:string)=>{
    const current=secretValues(env,githubValues);
    if(previousGithub.length<8){previous=undefined;prepared=undefined;return createKnownSecretRedactorForValues(current)(value);}
    if(!prepared||!previous||current.length!==previous.length||current.some((s,i)=>s!==previous![i])){
      prepared=createKnownSecretRedactorForValues(current);previous=current;
    }
    return prepared(value);
  };
  function visit`);
 s=patch(s,'if(typeof node==="string")return redactKnownSecrets(node,env);','if(typeof node==="string")return redact(node);');
 s=patch(s,'const safeKey=redactKnownSecrets(key,env);','const safeKey=redact(key);');
 assert.equal(sha(s),'97e6240e4f7b418bba923bd5c50cf243e2d565675511d32fd080511af62bf4fe');return s;
}
const [mode,source,target]=process.argv.slice(2);
assert(['mcp','worker'].includes(mode)&&source&&target,'usage: contextseal-prepare.mjs mcp|worker SOURCE EMPTY_NEW_TARGET');
const root=realpathSync(source),dest=resolve(target),rel=relative(root,dest);
assert(rel&&(rel==='..'||rel.startsWith('../')||isAbsolute(rel)),'target must be outside source');
assert(!existsSync(dest),'target already exists');
const names=['src','package.json','package-lock.json','tsconfig.json',...(mode==='mcp'?['editions','test']:['wrangler.toml','wrangler.public.toml'])];
for(const name of names){const info=lstatSync(join(root,name));assert(!info.isSymbolicLink(),'source path is symlink');}
const sourceText=readFileSync(join(root,'src/security.ts'),'utf8');
assert.equal(blob(sourceText),'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca');
const changed=candidate(sourceText);
// The only modification to product code is the exact experimental security.ts.
mkdirSync(dest);
for(const name of names)cpSync(join(root,name),join(dest,name),{recursive:true,errorOnExist:true,force:false});
writeFileSync(join(dest,'src/security.ts'),changed);
if(mode==='worker')for(const name of ['wrangler.toml','wrangler.public.toml']){
 const path=join(dest,name),original=readFileSync(path,'utf8');
 // Typechecking runs separately; skip the redundant build hook in temporary configs only.
 const anchor='[build]\ncommand = "npm run check"\n';
 writeFileSync(path,patch(original,anchor,''));
}
assert.equal(readFileSync(join(root,'src/security.ts'),'utf8'),sourceText);
console.log(JSON.stringify({mode,candidate_source_sha256:sha(changed),baseline_source_blob:blob(sourceText),temporary_copy:true,product_source_unchanged:true,deploy:false}));
