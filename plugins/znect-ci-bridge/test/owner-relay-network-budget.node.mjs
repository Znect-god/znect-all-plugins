import {test} from "node:test";
import assert from "node:assert/strict";
import {NetworkBudget} from "../src/network-budget.ts";
// Actual native TypeScript execution (Node with --experimental-transform-types).
test("owner budget hard monotonic cap reduces actual pre-dispatch request allowance",()=>{
 const b=new NetworkBudget({requests:6,bytes:100,ms:60000});
 b.begin();assert.deepEqual(b.restrictRequests(3),{max_provider_requests:3});assert.equal(b.snapshot().max_requests,3);
 assert.throws(()=>b.restrictRequests(4),/Invalid internal network request restriction/);b.begin();b.begin();
 assert.equal(b.snapshot().requests_used,3);assert.throws(()=>b.begin(),/requests/);assert.equal(b.snapshot().requests_used,3);
 assert.throws(()=>b.restrictRequests(6),/Invalid internal network request restriction/);
});
test("cap below consumed count closes, zero budget denies, shared parent cannot be widened",()=>{
 const b=new NetworkBudget({requests:5,bytes:100,ms:60000});b.begin();b.begin();
 assert.throws(()=>b.restrictRequests(1),/requests/);assert.equal(b.snapshot().max_requests,1);assert.throws(()=>b.begin(),/requests/);
 const z=new NetworkBudget({requests:5,bytes:100,ms:60000});assert.deepEqual(z.restrictRequests(0),{max_provider_requests:0});assert.throws(()=>z.begin(),/requests/);
 const p=new NetworkBudget({requests:6,bytes:100,ms:60000}),child=p.forkHalf();child.begin();child.begin();p.restrictRequests(2);assert.throws(()=>child.begin(),/requests/);assert.equal(p.snapshot().requests_used,2);
});
test("monotonic cap preserves bytes and deadline and rejects malformed restriction",()=>{
 let now=100;const b=new NetworkBudget({requests:10,bytes:5,ms:10},()=>now);b.begin();b.consumeBytes(2);b.restrictRequests(7);
 for(const x of [-1,NaN,Infinity,6.5,8])assert.throws(()=>b.restrictRequests(x),/Invalid internal network request restriction/);
 assert.equal(b.bytesRemaining(),3);assert.equal(b.snapshot().requests_used,1);now=110;assert.throws(()=>b.begin(),/deadline/);
});
