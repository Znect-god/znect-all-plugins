// Isolated time-scaled policy for real elapsed OAuth/parent expiry. Never deploy.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,cpSync,existsSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [source,dest]=process.argv.slice(2,4).map(p=>resolve(p)),arm=process.argv[4];assert(source&&dest&&!existsSync(dest)&&source!==dest&&!dest.startsWith(source+'/')&&['baseline','candidate'].includes(arm));
const root=dirname(fileURLToPath(import.meta.url)),prior=join(root,'streamguard-oauth-dual-prepare.mjs');
const sha=b=>createHash('sha256').update(b).digest('hex'),blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(readFileSync(prior)),'0a04352cf8f4bc451f1c28974995d5fb06401d67');
const pins={'src/public-sessions.ts':'03801a35c59bbfae0618c28eef22cf039ce4a848','src/public-oauth.ts':'b6706c4694bf1a6a155a68ffa9cf9ec44ff4ca87'};
for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(source,p))),h);
if(arm==='candidate'){
 execFileSync(process.execPath,[prior,source,dest],{encoding:'utf8'});
 assert.equal(sha(readFileSync(join(dest,'src/public-oauth.ts'))),'81ce10f012683b87a061c5103cc28d961261533273e53ea161761369a9d75350');
}else{
 mkdirSync(dest,{recursive:true});
 for(const p of ['src','scripts','test','package.json','package-lock.json','tsconfig.json','wrangler.toml','wrangler.public.toml','vitest.config.ts'])if(existsSync(join(source,p)))cpSync(join(source,p),join(dest,p),{recursive:true});
}
const changed={},replace=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const patch=(p,fn)=>{const f=join(dest,p),s=fn(readFileSync(f,'utf8'));writeFileSync(f,s);changed[p]=sha(s);};
patch('src/public-sessions.ts',s=>replace(s,'const SHORT=60*60*1000,LONG=7*24*60*60*1000;','const SHORT=10000,LONG=7*24*60*60*1000;'));
patch('src/public-oauth.ts',s=>{
 s=replace(s,'g.expiresAt-Date.now()<120000','g.expiresAt-Date.now()<2000');
 s=replace(s,'if(left<60)','if(left<1)');
 // Saved grant: 4s TTL. Temporary parent: original clamp to remaining time.
 s=replace(s,'accessTokenTTL:Math.min(900,left)','accessTokenTTL:Math.min(verified.grant.expiresAt===null?4:900,left)');
 return s;
});
for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(source,p))),h);
console.log(JSON.stringify({kind:'streamguard-oauth-expiry-prepare',arm,pins,candidate_sha256:changed,temporary_parent_ms:10000,saved_access_token_seconds:4,minimum_consent_ms:2000,minimum_exchange_seconds:1,temporary_copy:true,product_unchanged:true,deploy:false}));
