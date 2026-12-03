import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,createHash,privateDecrypt,createDecipheriv,constants} from "node:crypto";
import {handoffGrant,sealPreparedRequest} from "../deploy/public/relay-sealed-handoff.mjs";
import {parseRequest} from "../deploy/public/github-control.mjs";
const hash=x=>createHash("sha256").update(x).digest("hex");
const run="11111111-1111-4111-8111-111111111111",recipe="a".repeat(40),source="b".repeat(40),start="2026-12-03T12:54:12.977Z",end="2026-12-04T12:54:12.977Z",now=Date.parse(start)+600000;
const product={id:"bridge",repository:"Example/Bridge",source_ref:"current",source_path:"plugins/bridge"};
const policyRaw=JSON.stringify({version:1,destination:{repository:"Example/Private",branch:"reports"},routes:[{id:"central-main",project_id:"build",connection_id:"circleci",recipe_repository:"Example/Build",targets:["acceptance"],branch_prefixes:[],branches:["main"],mode:"observed",recipe_bindings:[{recipe_sha:recipe,source_sha:source,target:"acceptance",product}]}]});
const request={version:1,request_id:"trial-acceptance",route_id:"central-main",target:"acceptance",recipe_sha:recipe,recipe_branch:"main",source_sha:source,product_id:product.id,source_repository:product.repository,source_ref:product.source_ref,source_path:product.source_path,run_id:run,expires_at:end,not_before:start};
const pin={requestId:request.request_id,routeId:request.route_id,requestHash:hash(JSON.stringify(request)),runHash:hash(run),notBefore:start,expires:end};
test("consumed one-shot handoff grant is retired and cannot be replayed",()=>{
 assert.throws(()=>parseRequest(handoffGrant));
 assert.throws(()=>parseRequest({...handoffGrant,public_key:"foreign"}));
 assert.throws(()=>parseRequest({...handoffGrant,request_id:"other"}));
});
test("sealed request authenticated roundtrip, recipient pin and payload identity",()=>{
 const {publicKey,privateKey}=generateKeyPairSync("rsa",{modulusLength:3072});
 const key={pem:publicKey.export({type:"spki",format:"pem"}),fingerprint:hash(publicKey.export({type:"spki",format:"der"}))},args={policyRaw,request,now,pin,key};
 const sealed=sealPreparedRequest(args),another=sealPreparedRequest(args);
 assert.notEqual(sealed.ciphertext,another.ciphertext);assert.ok(!JSON.stringify(sealed).includes(run));assert.ok(!JSON.stringify(sealed).includes(product.repository));
 const b=x=>Buffer.from(x,"base64"),secret=privateDecrypt({key:privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256"},b(sealed.wrapped_key));
 const decode=x=>{const d=createDecipheriv("aes-256-gcm",secret,b(x.nonce));d.setAAD(Buffer.from("znect-cibridge-relay-handoff-v1:"+x.request_sha256+":"+x.recipient_sha256));d.setAuthTag(b(x.tag));return Buffer.concat([d.update(b(x.ciphertext)),d.final()]).toString("utf8");};
 try{
  assert.deepEqual(JSON.parse(decode(sealed)),request);
  assert.throws(()=>decode({...sealed,tag:Buffer.alloc(16).toString("base64")}));
  assert.throws(()=>sealPreparedRequest({...args,key:{...key,fingerprint:"0".repeat(64)}}));
  assert.throws(()=>sealPreparedRequest({...args,request:{...request,credential:"not allowed"}}));
  assert.throws(()=>sealPreparedRequest({...args,now:Date.parse(end)}));
 }finally{secret.fill(0);}
});
