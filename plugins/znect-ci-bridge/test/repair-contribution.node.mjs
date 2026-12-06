import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewRepair,reviewDigest,submitRepair,validateCard} from '../scripts/repair-contribution.mjs';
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
