// Actual isolated Worker runtime exercising exact experimental gate.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,mkdirSync,copyFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import miniflare from 'miniflare';
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const [base,strict,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(base&&strict&&receipt);
const sha=s=>createHash('sha256').update(s).digest('hex');
const hashes=[base,strict].map(p=>sha(readFileSync(p)));assert.notEqual(...hashes);
const root=mkdtempSync(join(tmpdir(),'streamguard-provenance-')),active=[];
const wrapper=String.raw`
import {atomicLogRead} from './product.js';
const marker='fixture private log 9281',envelope={iv:'fixture-iv',data:'fixture-data'};
const json=()=>Response.json({output:marker});
export default {async fetch(request){
 const scenario=new URL(request.url).pathname.slice(1);
 const original={envelope,expires:Date.now()+60000};
 let observe,returned,lookups=0,heldReader;
 const dispatch=async(_r,_c,_a,fn)=>{
   observe=fn;
   returned=json();
   if(scenario==='wrong-type')returned=new Response(marker,{headers:{'content-type':'text/plain'}});
   if(scenario==='no-body')returned=new Response(null,{headers:{'content-type':'application/json'}});
   if(scenario==='rate')return new Response('fixture 429',{status:429,headers:{'retry-after':'17'}});
   if(scenario==='forged-header')returned.headers.set('x-fixture-materialized-reused','1');
   if(scenario!=='missing'&&scenario!=='forged-header'){
    observe(scenario==='foreign'?json():returned);
   }
   if(scenario==='duplicate')observe(returned);
   if(scenario==='consumed')await returned.text();
   if(scenario==='locked')heldReader=returned.body.getReader();
   return returned;
 };
 const lookup=async()=>{
  lookups++;
  if(scenario==='late-duplicate')observe(returned);
  if(scenario==='late-foreign')observe(json());
  if(scenario==='late-consumed')await returned.text();
  if(scenario==='late-locked')heldReader=returned.body.getReader();
  if(scenario==='revoked')return Response.json({error:'revoked'},{status:401});
  if(scenario==='replaced')return Response.json({envelope:{iv:'other',data:'other'},expires:original.expires});
  if(scenario==='storage-error')return Response.json({error:'unavailable'},{status:503});
  return Response.json(original);
 };
 const output=await atomicLogRead(request,dispatch,{},lookup,original,false);
 if(heldReader){try{await heldReader.cancel();}catch{}heldReader.releaseLock();}
 const body=await output.text();
 return Response.json({status:output.status,marker:body.includes(marker),reused:output.headers.get('x-fixture-materialized-reused')==='1',retry:output.headers.get('retry-after'),lookups});
}};
`;
const cases=[
 ['normal',200,200,1],['missing',503,503,0],['forged-header',503,503,0],
 ['foreign',503,503,0],['duplicate',503,503,0],['consumed',503,503,0],
 ['locked',503,503,0],['wrong-type',503,503,0],['no-body',503,503,0],
 ['late-duplicate',200,503,1],['late-foreign',200,503,1],
 ['late-consumed',503,503,1],['late-locked',503,503,1],
 ['revoked',401,401,1],['replaced',401,401,1],['storage-error',503,503,1],['rate',429,429,0]
];
const rows=[];
try{
 for(const [arm,bundle] of [['baseline',base],['strict',strict]]){
  const dir=join(root,arm);mkdirSync(dir);copyFileSync(bundle,join(dir,'product.js'));writeFileSync(join(dir,'wrapper.mjs'),wrapper);
  const mf=new Miniflare(convertV4MiniflareOptions({modules:[{type:'ESModule',path:join(dir,'wrapper.mjs')},{type:'ESModule',path:join(dir,'product.js')}],modulesRoot:dir,compatibilityDate:'2026-11-11',compatibilityFlags:['nodejs_compat','enable_request_signal','global_fetch_strictly_public'],outboundService:async()=>{throw Error('no outbound traffic');},cf:false}));active.push(mf);
  for(const [scenario,old,next,lookups] of cases){
   const r=await mf.dispatchFetch('https://fixture.example/'+scenario);assert.equal(r.status,200);
   const v=await r.json(),expected=arm==='baseline'?old:next;
   assert.equal(v.status,expected,arm+' '+scenario);assert.equal(v.marker,expected===200);assert.equal(v.reused,expected===200);assert.equal(v.lookups,lookups);
   assert.equal(v.retry,expected===429?'17':null);
   rows.push({arm,scenario,...v});
  }
 }
 const result={kind:'streamguard-provenance-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:hashes,rows,external_network:false,limitations:'Actual local workerd exported temporary gate, synthetic dispatch and storage lookup. Prior baseline is materialized-response candidate, not product. Late duplicate/foreign observation is injected internal contract violation, not demonstrated externally exploitable behavior. No hosted/atomic revocation/resource claim.'};
 writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}finally{await Promise.allSettled(active.map(mf=>mf.dispose()));rmSync(root,{recursive:true,force:true});}
