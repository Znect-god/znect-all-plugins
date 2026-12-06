// Research-only: an explicit opt-in representation, without widening v2 limits.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,cpSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const [source,dest]=process.argv.slice(2).map(p=>resolve(p));
assert(source&&dest&&!existsSync(dest)&&source!==dest&&!dest.startsWith(source+'/'));
const pins={'editions/mcp/src/server.ts':'dd44fcfd3a10082b68cb97b08a01377435518d3d','src/github-actions-mcp.ts':'2963d7797aff0536f83d2ebebfd19bce992c4b04'};
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const sha=s=>createHash('sha256').update(s).digest('hex');
const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const changed={};
for(const [p,h] of Object.entries(pins)){
 const bytes=readFileSync(join(source,p));assert.equal(blob(bytes),h);let s=bytes.toString('utf8');
 if(p.startsWith('editions/')){
   s=replace(s,'params: Record<string, string | number | undefined> = {}) {','params: Record<string, string | number | undefined> = {}, textOnly=false) {');
   s=replace(s,'    return { content: [{ type: "text" as const, text }], ...(structuredContent ? { structuredContent } : {}), ...(response.ok ? {} : { isError: true }) };','    if(textOnly&&response.ok&&structuredContent)return {content:[{type:"text" as const,text:JSON.stringify(structuredContent)}]};\n    return { content: [{ type: "text" as const, text }], ...(structuredContent ? { structuredContent } : {}), ...(response.ok ? {} : { isError: true }) };');
   const start=s.indexOf('  server.registerTool("get_job_logs"'),end=s.indexOf('\n',start);assert(start>=0&&end>start);
   const line=s.slice(start,end);
   const patched=replace(replace(line,'max_chars,view:','max_chars,response_profile:z.literal("text-v1").optional(),view:'),'async({job_id,...args})=>read("/api/v1/jobs/"+encodeURIComponent(job_id)+"/logs",args));','async({job_id,response_profile,...args})=>{\n    if(response_profile&&args.log_version!==2){const error={error:"response_profile_requires_v2"};return {content:[{type:"text" as const,text:JSON.stringify(error)}],structuredContent:error,isError:true};}\n    return read("/api/v1/jobs/"+encodeURIComponent(job_id)+"/logs",args,response_profile==="text-v1");});');
   s=s.slice(0,start)+patched+s.slice(end);
 }else{
   s=replace(s,'params:Record<string,string|number|undefined>)=>{','params:Record<string,string|number|undefined>,textOnly=false)=>{');
   s=replace(s,'   return {content:[{type:"text" as const,text:JSON.stringify(data)}],structuredContent:data,...(response.ok?{}:{isError:true})};','   if(textOnly&&response.ok)return {content:[{type:"text" as const,text:JSON.stringify(data)}]};\n   return {content:[{type:"text" as const,text:JSON.stringify(data)}],structuredContent:data,...(response.ok?{}:{isError:true})};');
   const start=s.indexOf(' server.registerTool("github_actions_get_job_logs"'),end=s.indexOf('\n',start);assert(start>=0&&end>start);
   const line=s.slice(start,end),patched=replace(replace(line,'job_id:job,view:','job_id:job,response_profile:z.literal("text-v1").optional(),view:'),'({job_id,...args})=>read("jobs/"+job_id+"/logs",{...args,log_version:2}));','({job_id,response_profile,...args})=>read("jobs/"+job_id+"/logs",{...args,log_version:2},response_profile==="text-v1"));');
   s=s.slice(0,start)+patched+s.slice(end);
 }
 changed[p]=s;
}
mkdirSync(dest,{recursive:true});
for(const p of ['src','editions','test','package.json','package-lock.json','tsconfig.json'])if(existsSync(join(source,p)))cpSync(join(source,p),join(dest,p),{recursive:true});
for(const [p,s] of Object.entries(changed)){writeFileSync(join(dest,p),s);assert.equal(blob(readFileSync(join(source,p))),pins[p]);}
console.log(JSON.stringify({kind:'streamguard-mcp-profile-prepare',pins,candidate_sha256:Object.fromEntries(Object.entries(changed).map(([p,s])=>[p,sha(s)])),product_source_unchanged:true,temporary_copy:true,deploy:false}));
