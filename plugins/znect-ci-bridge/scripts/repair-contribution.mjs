// Opt-in external repair contribution. No GitHub or CI credential in this path.
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {constants,openSync,fstatSync,readFileSync,closeSync,writeFileSync,fsyncSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const MAX=8192, HEX=/^[a-f0-9]{64}$/, SHA=/^[a-f0-9]{40}$/;
const categories=new Set(['configuration','dependency','compilation','test','network','resource','permission','infrastructure','security']);
const tools=new Set(['gradle','jdk','android-sdk','node','npm','typescript','python','rust','cmake','git','circleci','github-actions','other']);
const sensitive=/(?:https?[:/]|www\.|(?:gh[pousr]_|github_pat_|sk-|AKIA|ASIA)|(?:password|passwd|secret|token|private.key|authorization|bearer)\s*[:= ]|[A-Za-z0-9_+/-]{28,}|(?:^|\s)(?:\/|[A-Za-z]:\/)|\.git\b|\b(?:\d{1,3}\.){3}\d{1,3}\b)/i;
const text=/^[A-Za-z0-9][A-Za-z0-9 ,.;:()_+/-]{0,319}$/;
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join('|')===keys.split(' ').sort().join('|');
const need=ok=>{if(!ok)throw Error('repair_contribution_rejected')};
const match=(r,x)=>typeof x==='string'&&r.test(x);
const hash=x=>createHash('sha256').update(x).digest('hex');
const canonical=x=>JSON.stringify(Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:a>b?1:0)));
export function validateCard(c){
 need(exact(c,'schema submission_id consent provider category signature tool version symptom remedy verification limitations'));
 need(c.schema===1&&c.consent==='repair-opt-in-v1'&&match(HEX,c.submission_id));
 need(['circleci','github-actions'].includes(c.provider)&&categories.has(c.category)&&tools.has(c.tool));
 need(match(/^[a-z][a-z0-9_-]{2,63}$/,c.signature)&&c.signature===c.signature.trim()&&!sensitive.test(c.signature));
 need(match(/^(?:[0-9]{1,4}(?:\.[0-9]{1,4}){0,3}|unknown)$/,c.version)&&c.version===c.version.trim());
 for(const field of ['symptom','remedy','verification','limitations'])need(match(text,c[field])&&c[field]===c[field].trim()&&!sensitive.test(c[field]));
 return c;
}
function validateRun(r){
 need(exact(r,'provider repository check revision run_id result tests_passed'));
 need(['circleci','github-actions'].includes(r.provider)&&match(/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/,r.repository));
 need(match(/^[A-Za-z0-9_.:/ -]{1,160}$/,r.check)&&match(SHA,r.revision)&&match(/^[A-Za-z0-9_.:-]{1,160}$/,r.run_id));
 need(['failure','success'].includes(r.result)&&typeof r.tests_passed==='boolean');
}
function origin(value){
 need(typeof value==='string'&&value.length<=512);
 const u=new URL(value);need(u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash&&u.origin===value);
 return u.origin;
}
export function previewRepair(input){
 need(exact(input,'enabled origin before after authorization knowledge')&&input.enabled===true&&input.authorization==='owner-approved-sharing');
 validateRun(input.before);validateRun(input.after);
 const a=input.before,b=input.after;
 need(a.provider===b.provider&&a.repository===b.repository&&a.check===b.check&&a.revision!==b.revision&&a.run_id!==b.run_id&&a.result==='failure'&&!a.tests_passed&&b.result==='success'&&b.tests_passed);
 need(exact(input.knowledge,'category signature tool version symptom remedy verification limitations'));
 const card=validateCard({schema:1,submission_id:randomBytes(32).toString('hex'),consent:'repair-opt-in-v1',provider:a.provider,...input.knowledge});
 // A user-entered summary must not accidentally copy known private identifiers.
 const prose=[card.signature,card.symptom,card.remedy,card.verification,card.limitations].join(' ').toLowerCase();
 const privateIds=[a.repository,...a.repository.split('/'),a.check,a.revision,b.revision,a.run_id,b.run_id].map(x=>x.toLowerCase()).filter(x=>x.length>=6);
 need(privateIds.every(x=>!prose.includes(x)));
 return {origin:origin(input.origin),card};
}
export function reviewDigest(preview){
 need(exact(preview,'origin card'));return hash(origin(preview.origin)+'\n'+canonical(validateCard(preview.card)));
}
export async function submitRepair(preview,approvedDigest,token,transport=fetch){
 const d=reviewDigest(preview);need(match(HEX,approvedDigest)&&timingSafeEqual(Buffer.from(d),Buffer.from(approvedDigest)));
 need(match(/^[A-Za-z0-9_-]{43,128}$/,token));
 const body=canonical(preview.card);need(Buffer.byteLength(body)<=MAX&&!body.includes(token)&&!preview.origin.includes(token));
 const response=await transport(preview.origin+'/v1/repairs',{method:'POST',headers:{'content-type':'application/json','authorization':'Bearer '+token},body,redirect:'error',signal:AbortSignal.timeout(10000)});
 need(response.status===200||response.status===202);need(response.headers.get('content-type')?.split(';')[0]==='application/json');
 const reader=response.body?.getReader();need(reader);const chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;need(size<=512);chunks.push(Buffer.from(value));}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 const result=JSON.parse(Buffer.concat(chunks).toString('utf8'));need(exact(result,'status receipt')&&result.status==='quarantined'&&match(HEX,result.receipt));
 return result;
}
function privateJson(path){
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{const s=fstatSync(fd);need(s.isFile()&&s.uid===process.getuid()&&!(s.mode&0o077)&&s.size<=MAX);const raw=readFileSync(fd);need(raw.length<=MAX);return JSON.parse(raw.toString('utf8'));}finally{closeSync(fd);}
}
function savePrivate(path,value){const fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);try{writeFileSync(fd,JSON.stringify(value)+'\n');fsyncSync(fd);}finally{closeSync(fd);}}
async function main(){
 const [mode,input,extra]=process.argv.slice(2);need(process.argv.length===5&&input&&extra);
 if(mode==='preview'){const p=previewRepair(privateJson(input));savePrivate(extra,p);console.log(JSON.stringify({status:'review_required',digest:reviewDigest(p),output:'private_preview_file'}));}
 else if(mode==='submit'){const result=await submitRepair(privateJson(input),extra,process.env.ZNECT_REPAIR_TOKEN);console.log(JSON.stringify(result));}
 else need(false);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(()=>{console.error('repair_contribution_rejected');process.exitCode=2;});
