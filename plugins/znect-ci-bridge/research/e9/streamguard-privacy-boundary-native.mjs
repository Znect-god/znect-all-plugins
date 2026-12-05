// Negative privacy-boundary research; never use this prototype as a release route.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,cpSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {deliver,verify} from './streamguard-delivery-v1.mjs';
import {encode,decode} from './streamguard-wire-v1.mjs';
const root=resolve(process.argv[2]),dir=mkdtempSync(join(tmpdir(),'streamguard-privacy-'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const pins={'large-log.ts':'3e977dfaef2cd3ab1a0a2f8e16674820557af5dc','security.ts':'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca','read-api.ts':'ea4cdfc5b05f186c13ca7c8223a08e9130871e65','network-budget.ts':'80ec52a4385315875745dbf69e2ca08a78a1d814'};
const scope='fixture:project:connection:job:step';
async function collect(source){const a=[];for await(const x of source)a.push(x);return a;}
let tests=0;
try{
 for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(root,'src',p))),h);
 for(const [p,h] of [['streamguard-delivery-v1.mjs','b995ef00253cd1241a83da528222467f5036f491'],['streamguard-wire-v1.mjs','a96f9d54db0c16caa84d0d8104eea1a7f55a8801']])assert.equal(blob(readFileSync(new URL('./'+p,import.meta.url))),h);
 const api=readFileSync(join(root,'src','read-api.ts'),'utf8');assert(api.includes('if(serialized!==JSON.stringify(responseData,null,2))return json({error:"Streaming projection cannot preserve safe coordinates."},413);'));assert(api.includes('if(serialized!==JSON.stringify(envelope))return json({error:"github_actions_privacy_validation_failed"},422);'));
 writeFileSync(join(dir,'hook.mjs'),`export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&s.startsWith('.')&&!/\\.[a-z]+$/i.test(s))return n(s+'.ts',c);throw e;}}`);
 register(pathToFileURL(join(dir,'hook.mjs')));cpSync(join(root,'src'),join(dir,'src'),{recursive:true});
 const file=join(dir,'src','large-log.ts');let patched=readFileSync(file,'utf8');for(const [a,b] of [['env:SecretEnv) {','env:SecretEnv,observe?:(part:string)=>void) {'],['    keepTail(part,line);','    observe?.(part);\n    keepTail(part,line);']]){assert.equal(patched.split(a).length,2);patched=patched.replace(a,b);}writeFileSync(file,patched);
 assert.equal(createHash('sha256').update(patched).digest('hex'),'741d4b83c8e3b583828986bd1d1d65eb493c3701e99401e33b0e4b36409dd7ce');
 const {createStreamLogProjection:project}=await import(pathToFileURL(file).href);const {redactJsonData,redactKnownSecrets}=await import(pathToFileURL(join(root,'src','security.ts')).href);
 const equal=(x,env)=>JSON.stringify(x)===JSON.stringify(redactJsonData(x,env));
 const source=(raw,env,projection=project)=>deliver({source:[Buffer.from(raw)],project:projection,scope,env,truncated:false});
 async function trial(raw,env){const frames=await collect(decode(encode(source(raw,env))));let output='';const footer=await verify({source:frames,scope,onPart:x=>{output+=x;}});return {frames,output,footer,whole:equal({output,snapshot:footer.snapshot},env),each:frames.every(x=>equal(x,env))};}
 const ordinary={CIRCLECI_TOKEN:'fixture-secret-auth-123456789'};const a=await trial('ordinary '+ordinary.CIRCLECI_TOKEN+'\n',ordinary);assert(a.whole&&a.each&&!a.output.includes(ordinary.CIRCLECI_TOKEN));tests++;
 // A configured value colliding with generated replacement text is a valid
 // counterexample to assuming that line redaction implies final privacy check.
 const collision={CIRCLECI_TOKEN:'REDACTED'};const b=await trial('ordinary REDACTED\n',collision);assert(!b.whole&&!b.each&&b.output.includes(collision.CIRCLECI_TOKEN));tests++;
 // The same collision can be split between otherwise individually safe frames.
 const c=await trial('x'.repeat(16380)+'REDACTED\n',collision);assert(!c.whole&&c.each&&c.output.includes(collision.CIRCLECI_TOKEN));tests++;
 // Fixed metadata is also part of the existing equality gate.
 const d=await trial('ordinary\n',{CIRCLECI_TOKEN:'snapshot'});assert(!d.whole&&!d.each);tests++;
 // Existing line projector refuses control-character secrets at construction.
 await assert.rejects(collect(encode(source('ordinary\n',{CIRCLECI_TOKEN:'synthetic\nsecret'}))));tests++;
 // An additional observer-side check catches this specific line collision
 // before handing off any offending text. Not a general proof of equivalence.
 const checked=(opts,scope,env,observe)=>project(opts,scope,env,text=>{if(redactKnownSecrets(text,env)!==text)throw Error('Privacy check rejected.');observe(text);});
 let parts=0;await assert.rejects(verify({source:decode(encode(source('x'.repeat(16380)+'REDACTED\n',collision,checked))),scope,onPart:()=>parts++}));assert.equal(parts,0);tests++;
 console.log(JSON.stringify({kind:'streamguard-privacy-boundary-native',node:process.version,pins,tests,ordinary_pass:true,collision:{whole_check_rejected:!b.whole,each_frame_rejected:!b.each},split_collision:{whole_check_rejected:!c.whole,all_individual_frames_passed:c.each},metadata_collision_rejected:!d.whole,observer_specific_collision_parts_emitted:parts,decision:'Do not expose candidate on either provider route. Per-frame privacy equality alone is insufficient; observer-side check catches specific counterexample, not general proof. Existing full envelope gates unchanged.',limitations:'Only fictional configured values and actual redactor/projector in native fixture. No real credentials or raw fixture text printed. No general privacy or transport acceptance.'},null,2));
}finally{rmSync(dir,{recursive:true,force:true});}
