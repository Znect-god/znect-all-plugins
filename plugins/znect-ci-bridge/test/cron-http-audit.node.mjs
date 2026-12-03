import test from "node:test";
import assert from "node:assert/strict";
import {auditGrant,parseHttpAudit,summarizeHttpEvidence,auditHttp,restoredLease,window} from "../deploy/public/cron-http-audit.mjs";
import {parseRequest} from "../deploy/public/github-control.mjs";
import {refreshPreview} from "../deploy/public/original-policy-upload.mjs";
const row=(version,path,status,extra={})=>({timestamp:window.from+1000,"$workers":{scriptName:"znect-ci-bridge",eventType:"fetch",scriptVersion:{id:version},event:{request:{path,headers:{authorization:"never-print-this"}},response:{status}},...extra},source:"private payload"});
const wrap=events=>({events:{events}});
test("historical diagnostic grant is exact and read-only",()=>{assert.equal(parseRequest(auditGrant),auditGrant);assert.equal(parseHttpAudit(auditGrant),auditGrant);assert.throws(()=>parseRequest({...auditGrant,activate:true}));});
test("aggregate only fixed routes, versions and HTTP statuses",()=>{
 const a=row(restoredLease.version,"/internal/relay-policy-status",404),b=row(refreshPreview.uploaded_version,"/internal/relay-policy-status",401);
 const x=summarizeHttpEvidence(wrap([a,a,b,row(restoredLease.version,"/private-secret",200),row(restoredLease.version,"/mcp",200,{preview:{id:"secret"}}),row(restoredLease.version,"/health",null)]));
 assert.deepEqual(x.route_counts,[{version:"candidate",route:"/internal/relay-policy-status",status:401,count:1},{version:"old",route:"/internal/relay-policy-status",status:404,count:2}]);assert.equal(x.incomplete,1);assert.equal(x.ignored,2);assert.ok(!JSON.stringify(x).includes("secret"));assert.ok(!JSON.stringify(x).includes("private payload"));
});
test("query only exact historic window and original worker",async()=>{
 const x=await auditHttp({account:"a".repeat(32),token:"fixture"},async(url,o)=>{assert.ok(url.endsWith("/workers/observability/telemetry/query"));assert.equal(o.method,"POST");const q=JSON.parse(o.body);assert.deepEqual(q.timeframe,window);assert.equal(q.dry,true);assert.equal(q.limit,50);return Response.json({success:true,result:wrap([])});});assert.deepEqual(x.route_counts,[]);
});
