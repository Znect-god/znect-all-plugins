// Run with Node 22.16.0: node --experimental-transform-types research/e9/technology-guide-examples.mjs
// This exact-snapshot smoke check executes five guide examples without network or credentials.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=new URL('../../',import.meta.url);
const blobs={
 'src/registry.ts':'29fdc36d38678fccea78340dbbe25d882d16c5d1',
 'src/network-budget.ts':'80ec52a4385315875745dbf69e2ca08a78a1d814',
 'src/intelligent-diagnostics.ts':'67fd2d895ecff17ed81c220ee1918f5789c65ce5',
 'src/diagnostic-comparison.ts':'5533f47424dc45f8a776518568ac6927379d10cf',
 'src/large-log.ts':'3e977dfaef2cd3ab1a0a2f8e16674820557af5dc',
 'src/security.ts':'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca',
 'src/providers/github-actions.mjs':'0a33de93f1d0c57866fd92b01436e794c503f52b',
 'src/github-actions-config.mjs':'bcc04491d226740723fbbf47b0bbb5da75087f02',
 'src/github-actions-zip.mjs':'4eb6c463b2da67a8a4ee0168d5e4a4eab01bc514'
};
for(const [path,expected] of Object.entries(blobs)){
 const bytes=readFileSync(new URL(path,root));
 assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),expected,path);
}
// Resolve the existing extensionless TypeScript imports without modifying source bytes.
const hooks=registerHooks({resolve(specifier,context,next){try{return next(specifier,context)}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&context.parentURL){const url=new URL(specifier+'.ts',context.parentURL);if(existsSync(fileURLToPath(url)))return next(url.href,context);}throw e;}}});
try{
 const {NetworkBudget}=await import(new URL('src/network-budget.ts',root));
 const budget=new NetworkBudget();const signal=budget.begin();assert.equal(signal.aborted,false);assert.equal(budget.snapshot().requests_used,1);budget.consumeBytes(128);assert.equal(budget.snapshot().buffered_bytes,128);
 const {analyzeDiagnosticExcerpts,compactCheckpointScope,compactDiagnosticDelivery}=await import(new URL('src/intelligent-diagnostics.ts',root));
 const result=analyzeDiagnosticExcerpts([{runId:'run-1',jobId:'job-1',stepNumber:0,stream:'stderr',text:'AssertionError: fixture'}],true);assert.ok(result.findings.length);assert.equal(result.coverage.incomplete,true);
 const {compareDiagnosticSnapshots}=await import(new URL('src/diagnostic-comparison.ts',root));
 const common={projectId:'app-one',connectionId:'ci-one',provider:'circleci',analysis:result};const delta=compareDiagnosticSnapshots({...common,runId:'run-1'},{...common,runId:'run-2'});assert.equal(delta.findings[0].status,'repeated');
 const scope=compactCheckpointScope('app-one','ci-one','circleci','gh/example/app','run-2',true);const compact=compactDiagnosticDelivery(scope,{status:'failed'},result);assert.ok(compact);
 const {createStreamLogProjection}=await import(new URL('src/large-log.ts',root));
 const p=createStreamLogProjection({view:'scan',maxChars:2048},'fixture-project/run/job/stdout',{});p.accept(new TextEncoder().encode('warning: fixture\n'));const report=p.finish(false);assert.equal(report.coverage,'provider_response_eof');assert.ok(report.output.includes('warning: fixture'));
 const {githubActionsRunId,parseGithubActionsRunId}=await import(new URL('src/providers/github-actions.mjs',root));const id=githubActionsRunId(12345,1);assert.ok(parseGithubActionsRunId(id));
 console.log(JSON.stringify({source_snapshot:'c83bd9c4937bfa68ecfc02f0bcd4308cb269628a',node:process.version,exact_source_blobs:Object.keys(blobs).length,examples:['ZNECT-CIB-TECH-001','ZNECT-CIB-TECH-004','ZNECT-CIB-TECH-005','ZNECT-CIB-TECH-006','ZNECT-CIB-TECH-010'],all_passed:true,external_network:false,standalone_sdk_verified:false},null,2));
}finally{hooks.deregister();}
