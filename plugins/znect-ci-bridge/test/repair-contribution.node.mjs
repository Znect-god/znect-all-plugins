import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewRepair,reviewDigest,submitRepair,validateCard,collectRepairPreview} from '../scripts/repair-contribution.mjs';
const token='z'.repeat(64), receipt='a'.repeat(64);
const fixture=()=>({enabled:true,origin:'https://intake.example.test',authorization:'owner-approved-sharing',before:{provider:'circleci',repository:'private-org/private-repo',check:'private-check',revision:'a'.repeat(40),run_id:'private-run-1',result:'failure',tests_passed:false},after:{provider:'circleci',repository:'private-org/private-repo',check:'private-check',revision:'b'.repeat(40),run_id:'private-run-2',result:'success',tests_passed:true},knowledge:{category:'dependency',signature:'gradle-resolution',tool:'gradle',version:'8.10',symptom:'Dependency resolution failed',remedy:'Align compatible toolchain versions',verification:'Same check passed after correction',limitations:'Reproduce with the declared version'}});
test('requires explicit opt-in and matched before/after evidence',()=>{
 for(const edit of [x=>x.enabled=false,x=>x.authorization='no',x=>x.after.repository='other/repo',x=>x.after.check='other',x=>x.after.revision=x.before.revision,x=>x.after.run_id=x.before.run_id,x=>x.after.tests_passed=false,x=>x.after.provider='github-actions',x=>x.before.result='success',x=>x.after.result='failure']){const x=fixture();edit(x);assert.throws(()=>previewRepair(x));}
});
test('payload omits all private run/repository data and validates strict schema',()=>{
 const p=previewRepair(fixture());assert.equal(validateCard(p.card),p.card);const wire=JSON.stringify(p);for(const t of ['private-org','private-repo','private-check','private-run','a'.repeat(40),'b'.repeat(40)])assert(!wire.includes(t));assert.equal(p.card.consent,'repair-opt-in-v1');
 for(const [k,v] of [['raw_log','a'],['symptom','token: fake'],['remedy','https://example.test/a'],['signature','../path'],['verification','a\nb'],['limitations','foo@example.test'],['version','latest'],['schema',true]])assert.throws(()=>validateCard({...p.card,[k]:v}));
});
test('rejects copied private identities and terminal whitespace',()=>{
 for(const field of ['symptom','remedy','verification','limitations']){const x=fixture();x.knowledge[field]='Review private-repo configuration';assert.throws(()=>previewRepair(x));}
 const p=previewRepair(fixture());for(const [k,v] of [['signature','gradle-resolution\n'],['version','8.10\n']])assert.throws(()=>validateCard({...p.card,[k]:v}));
});
test('review digest binds the exact card and destination; no transmission on rejection',async()=>{
 const p=previewRepair(fixture()),d=reviewDigest(p);let calls=0;const transport=async()=>{calls++;throw Error('unexpected network')};
 for(const altered of [{...p,origin:'https://elsewhere.test'},{...p,card:{...p.card,remedy:'Another remedy'}}])await assert.rejects(submitRepair(altered,d,token,transport));await assert.rejects(submitRepair(p,d,'short',transport));assert.equal(calls,0);
 for(const origin of ['http://example.test','https://user:pass@example.test','https://example.test/path','https://example.test?x=1'])assert.throws(()=>previewRepair({...fixture(),origin}));
});
test('authorized submission is POST only, scoped, bounded, and returns receipt not approval',async()=>{
 const p=previewRepair(fixture());let calls=0;
 const result=await submitRepair(p,reviewDigest(p),token,async(url,init)=>{calls++;assert.equal(url,p.origin+'/v1/repairs');assert.equal(init.method,'POST');assert.equal(init.redirect,'error');assert.equal(init.headers.authorization,'Bearer '+token);assert(!init.body.includes(token));assert.deepEqual(JSON.parse(init.body),p.card);return Response.json({status:'quarantined',receipt},{status:202})});assert.equal(calls,1);assert.deepEqual(result,{status:'quarantined',receipt});
});
test('rejects malformed, oversized, rate limited and non-quarantine responses',async()=>{
 const p=previewRepair(fixture());for(const reply of [()=>Response.json({status:'approved',receipt}),()=>Response.json({status:'quarantined',receipt,private:'a'}),()=>Response.json({status:'quarantined',receipt:'x'}),()=>Response.json({status:'quarantined',receipt},{status:429}),()=>new Response('x'.repeat(513),{headers:{'content-type':'application/json'}}),()=>new Response('null',{headers:{'content-type':'application/json'}})])await assert.rejects(submitRepair(p,reviewDigest(p),token,async()=>reply()));
});

// Authenticated Web API contract fixtures; no production requests or credentials.
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const evidenceFixture=()=>{
 const input={enabled:true,origin:'https://intake.example.test',bridge_origin:'https://bridge.example.test',authorization:'owner-approved-sharing',repository:'private-org/private-repo',scope:{provider:'circleci',project_id:'private-project',connection_id:'private-connection',before_run_id:uid(1),after_run_id:uid(2),workflow_name:'private-workflow',job_name:'private-test-job'},knowledge:{category:'test',signature:'assertion-failure',tool:'node',version:'22.16',symptom:'An assertion failed',remedy:'Correct the boundary calculation',limitations:'Applicable to the declared runtime'}};
 const budget={limit_reached:false,upstream_rate_limited:false};
 const makeRun=(n,ok)=>({project:{id:input.scope.project_id,provider:'circleci'},connection:{id:input.scope.connection_id,provider:'circleci'},run:{id:uid(n),projectId:input.scope.project_id,providerPhase:'ended',status:ok?'success':'failed',commitSha:(ok?'b':'a').repeat(40),branch:'private-branch',createdAt:'2026-12-0'+n+'T00:00:00Z'},workflows:[{workflow:{id:uid(n+10),runId:uid(n),name:input.scope.workflow_name,status:ok?'success':'failed'},jobs:[{id:uid(n+20),projectId:input.scope.project_id,runId:uid(n),workflowId:uid(n+10),name:input.scope.job_name,status:ok?'success':'failed'}],jobs_total:1,jobs_truncated:false,jobs_status:'available'}],diagnostics_summary:{workflows_total:1,workflows_inspected:1,workflows_truncated:false,jobs_truncated:false,jobs_unavailable:false,incomplete:false},network_budget:budget});
 const makeTests=(n,ok)=>({job_id:uid(n+20),project_id:input.scope.project_id,connection_id:input.scope.connection_id,read_only:true,data_trust:'untrusted_ci_output',format:'jsonl',truncated:false,results:[{name:'private-case-one',classname:'private-class',result:ok?'success':'failure'},{name:'private-case-two',classname:'private-class',result:'success'}].map(x=>JSON.stringify(x)).join('\n'),network_budget:budget});
 const rows=new Map([['/api/v1/runs/'+uid(1),makeRun(1,false)],['/api/v1/runs/'+uid(2),makeRun(2,true)],['/api/v1/jobs/'+uid(21)+'/tests',makeTests(1,false)],['/api/v1/jobs/'+uid(22)+'/tests',makeTests(2,true)]]);
 return {input,rows};
};
const webToken='web-fixture-'+ 'k'.repeat(48);
function evidenceTransport(f,mutate=(r)=>r){
 let calls=0;const fetcher=async(url,init)=>{calls++;const u=new URL(url);assert.equal(u.origin,f.input.bridge_origin);assert.equal(init.method,'GET');assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Bearer '+webToken);assert.equal(u.searchParams.get('project_id'),f.input.scope.project_id);assert.equal(u.searchParams.get('connection_id'),f.input.scope.connection_id);assert(f.rows.has(u.pathname));const r=mutate(structuredClone(f.rows.get(u.pathname)),u,calls);return r instanceof Response?r:Response.json(r)};
 return {fetcher,calls:()=>calls};
}
test('prepares an exact scoped candidate from two complete CircleCI runs and matching observed tests, without submission',async()=>{
 const f=evidenceFixture(),t=evidenceTransport(f),p=await collectRepairPreview(f.input,webToken,t.fetcher);
 assert.equal(t.calls(),8);assert.equal(p.origin,f.input.origin);assert.equal(p.card.provider,'circleci');assert.match(p.card.verification,/observed test identities/);assert.match(p.card.limitations,/independent review required/);
 const wire=JSON.stringify(p);for(const x of ['private-project','private-connection','private-branch','private-class','private-case','private-test-job','private-repo',uid(1),uid(21),webToken])assert(!wire.includes(x));
});
test('evidence collection is opt-in and fails closed before network for unsupported provider or reused origin',async()=>{
 for(const edit of [x=>x.enabled=false,x=>x.authorization='no',x=>x.scope.provider='github-actions',x=>x.origin=x.bridge_origin,x=>x.scope.after_run_id=x.scope.before_run_id,x=>x.bridge_origin='https://'+webToken.toLowerCase()+'.example.test',x=>x.knowledge.remedy=webToken]){const f=evidenceFixture();edit(f.input);const t=evidenceTransport(f);await assert.rejects(collectRepairPreview(f.input,webToken,t.fetcher));assert.equal(t.calls(),0);}
});
test('rejects mismatched run scope, revision, branch, identity, status, incomplete inventory and budget',async()=>{
 const edits=[r=>r.project.id='other',r=>r.connection.id='other',r=>r.run.commitSha='a'.repeat(40),r=>r.run.branch='other',r=>r.run.providerPhase='started',r=>r.run.status='failed',r=>r.workflows[0].jobs[0].runId=uid(1),r=>r.workflows[0].jobs[0].status='skipped',r=>r.workflows[0].jobs[0].name='other',r=>r.workflows[0].jobs_truncated=true,r=>r.diagnostics_summary.incomplete=true,r=>r.network_budget.limit_reached=true,r=>r.response_truncated=true,r=>r.workflows[0].jobs[0].id=uid(21)];
 for(const edit of edits){const f=evidenceFixture();edit(f.rows.get('/api/v1/runs/'+uid(2)));await assert.rejects(collectRepairPreview(f.input,webToken,evidenceTransport(f).fetcher));}
});
test('rejects reduced coverage, skipped tests, duplicate keys, partial reports and changed observations',async()=>{
 const edits=[r=>r.truncated=true,r=>r.data_trust='other',r=>r.results=r.results.replace('\"result\":\"success\"','\"result\":\"success\",\"execution\":null'),r=>r.format='unknown',r=>r.data_trust='unverified',r=>r.connection_id='other',r=>r.job_id=uid(21),r=>r.results=r.results.split('\n')[0],r=>r.results=r.results.replace('private-case-two','private-case-one'),r=>r.results=r.results.replace('success','skipped'),r=>r.results=r.results.replace('success','failure'),r=>r.results=r.results.replace('private-case-one','[REDACTED]'),r=>r.results=r.results.replace('"result":"success"','"result":"failure","result":"success"'),r=>r.results=r.results.replace('private-case-one','changed-test-name')];
 for(const edit of edits){const f=evidenceFixture();edit(f.rows.get('/api/v1/jobs/'+uid(22)+'/tests'));await assert.rejects(collectRepairPreview(f.input,webToken,evidenceTransport(f).fetcher));}
 for(const [at,edit] of [[5,r=>r.run.createdAt='2026-12-03T00:00:00Z'],[8,r=>r.results=r.results.replace('private-case-one','changed-test-name')]]){const f=evidenceFixture(),t=evidenceTransport(f,(r,u,n)=>{if(n===at)edit(r);return r;});await assert.rejects(collectRepairPreview(f.input,webToken,t.fetcher));}
});
test('stops on upstream throttle and oversized response; rejects copied evidence names in public prose',async()=>{
 for(const reply of [()=>Response.json({}, {status:429}),()=>new Response('x'.repeat(512*1024+1),{headers:{'content-type':'application/json'}})]){const f=evidenceFixture(),t=evidenceTransport(f,reply);await assert.rejects(collectRepairPreview(f.input,webToken,t.fetcher));assert.equal(t.calls(),1);}
 for(const name of ['private-workflow','private-branch','private-class','private-case-one','private-project']){const f=evidenceFixture();f.input.knowledge.remedy='Review '+name+' configuration';await assert.rejects(collectRepairPreview(f.input,webToken,evidenceTransport(f).fetcher));}
});
