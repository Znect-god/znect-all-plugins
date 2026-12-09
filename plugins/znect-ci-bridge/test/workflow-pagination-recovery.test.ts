import { afterEach, it } from "vitest";
import assert from "node:assert/strict";
import {listCircleCiWorkflows, LegacyWorkflowPaginationError} from "../src/circleci-v3";
import {NetworkBudget, CircleCiRateLimitError} from "../src/network-budget";

const project="123e4567-e89b-42d3-a456-426614174000";
const run="123e4567-e89b-42d3-a456-426614174001";
const workflow="123e4567-e89b-42d3-a456-426614174002";
const other="123e4567-e89b-42d3-a456-426614174003";
const createdAt="2026-01-01T12:00:00.000Z";
const scope={projectId:project,createdAt,providerPhase:"ended" as const};
const originalFetch=globalThis.fetch;
afterEach(()=>{globalThis.fetch=originalFetch;});
const legacy=(id=workflow)=>({id,pipeline_id:run,name:"build",status:"failed"});
const detail=(id=workflow,parent=run)=>({id,attributes:{name:"build",status:"failed"},references:{run:{id:parent}}});
const summary=(total_count=1,is_truncated=false)=>({id:run,references:{project:{id:project}},attributes:{phase:"ended",created_at:createdAt,workflows:{total_count,is_truncated}}});
function mock(responses:Response[]){
  const calls:Array<{url:string;init:RequestInit|undefined}>=[];
  globalThis.fetch=async(input,init)=>{calls.push({url:String(input),init});const next=responses.shift();assert.ok(next,"unexpected request");return next;};
  return calls;
}
const missing=(ids=[workflow],items=[legacy()])=>[Response.json({data:ids.map(id=>({id})),page:{}}),Response.json({items})];
const search=(rows=[summary()])=>Response.json({data:rows});
const collect=(budget?:NetworkBudget)=>listCircleCiWorkflows("synthetic-token",run,2,budget,scope);
const incomplete=(error:unknown)=>error instanceof LegacyWorkflowPaginationError&&error.reason==="missing_cursor";

it("recovers exact workflow inventory only with independent count and ownership",async()=>{
  const calls=mock([...missing(),search(),Response.json({data:detail()})]);
  assert.deepEqual(await collect(),[detail()]);
  assert.equal(calls.length,4);
  assert.deepEqual(calls.map(x=>x.init?.method),["GET","GET","POST","GET"]);
  assert.equal(calls[2].url,"https://circleci.com/api/v3/runs/search");
  assert.equal(calls[2].init?.redirect,"manual");
  assert.deepEqual(JSON.parse(String(calls[2].init?.body)),{scope:{project_ids:[project],from:"2026-01-01T11:59:00.000Z",to:"2026-01-01T12:01:00.000Z"},include:["workflows"],page:{limit:20}});
  assert.equal(calls[3].url,"https://circleci.com/api/v3/workflows/"+workflow);
});
it("does not use search if ordinary workflow pagination is complete",async()=>{
  const calls=mock([Response.json({data:[detail()],page:{next:null}})]);
  assert.deepEqual(await collect(),[detail()]);assert.equal(calls.length,1);
});
it("does not search when legacy pagination establishes completeness",async()=>{
  const calls=mock([Response.json({data:[detail()]}),Response.json({items:[legacy()],next_page_token:null})]);
  assert.equal((await collect()).length,1);assert.equal(calls.length,2);
});
it("does not search without independently verified scope",async()=>{
  const calls=mock(missing());await assert.rejects(listCircleCiWorkflows("token",run),incomplete);assert.equal(calls.length,2);
});
it("recovers two candidates without combining incomplete lists",async()=>{
  const calls=mock([...missing([workflow,other],[legacy()]),search([summary(2)]),Response.json({data:detail()}),Response.json({data:detail(other)})]);
  assert.equal((await collect()).length,2);assert.equal(calls.length,5);
});
it("uses independently validated zero count, not omitted cursor, for an empty inventory",async()=>{
  const calls=mock([...missing([],[]),search([summary(0)])]);assert.deepEqual(await collect(),[]);assert.equal(calls.length,3);
});
for(const [name,rows] of [["count mismatch",[summary(2)]],["truncated nested list",[summary(1,true)]],["missing target",[{...summary(),id:other}]],["duplicate target",[summary(),summary()]],["different timestamp",[{...summary(),attributes:{...summary().attributes,created_at:"2026-01-01T12:00:01.000Z"}}]],["nonterminal target",[{...summary(),attributes:{...summary().attributes,phase:"started"}}]]] as const){
  it("keeps inventory incomplete: "+name,async()=>{const calls=mock([...missing(),Response.json({data:rows})]);await assert.rejects(collect(),incomplete);assert.equal(calls.length,3);});
}
it("rejects cross-project search result before workflow detail",async()=>{
  const calls=mock([...missing(),search([{...summary(),references:{project:{id:other}}}])]);await assert.rejects(collect(),/does not belong to the selected project/);assert.equal(calls.length,3);
});
it("rejects cross-run workflow detail",async()=>{
  const calls=mock([...missing(),search(),Response.json({data:detail(workflow,other)})]);await assert.rejects(collect(),/does not belong to the selected run/);assert.equal(calls.length,4);
});
it("does not merge conflicting v3 and legacy candidates",async()=>{
  const calls=mock(missing([workflow],[legacy(other)]));await assert.rejects(collect(),incomplete);assert.equal(calls.length,2);
});
it("invalid cursor is not eligible for search recovery",async()=>{
  const calls=mock([Response.json({data:[detail()]}),Response.json({items:[legacy()],next_page_token:""})]);await assert.rejects(collect(),e=>e instanceof LegacyWorkflowPaginationError&&e.reason==="empty_cursor");assert.equal(calls.length,2);
});
it("stops on provider throttle without retry",async()=>{
  const budget=new NetworkBudget();const calls=mock([...missing(),new Response("private error",{status:429,headers:{"retry-after":"3"}})]);await assert.rejects(collect(budget),e=>e instanceof CircleCiRateLimitError&&e.retryAfterSeconds===3);assert.equal(calls.length,3);assert.equal(budget.snapshot().upstream_rate_limited,true);
});
it("does not treat rejected or redirected search as a complete inventory",async()=>{
  for(const status of [400,302,503]){const calls=mock([...missing(),new Response("private error",{status})]);await assert.rejects(collect(),incomplete);assert.equal(calls.length,3);}
});
it("preserves access denial without retry",async()=>{
  for(const status of [401,403]){const calls=mock([...missing(),new Response("private error",{status})]);await assert.rejects(collect(),/access denied/);assert.equal(calls.length,3);}
});
it("search respects original shared request budget",async()=>{
  const calls=mock(missing());const budget=new NetworkBudget({requests:2,bytes:1000000,ms:60000});await assert.rejects(collect(budget),/network budget reached/);assert.equal(calls.length,2);
});
