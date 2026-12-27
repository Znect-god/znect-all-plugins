import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const ui=read("ui.ts"), prefs=read("ui-preferences.ts");
const start=ui.indexOf("      eventsBox.replaceChildren();",ui.indexOf("  function loadEventCorrelations(){"));
const end=ui.indexOf("    }).catch(function(error){",start);
assert.ok(start>=0&&end>start,"existing exact rendering block");
const block=ui.slice(start,end);
const dictSource=prefs.split("export const UI_TRANSLATIONS:Readonly<Record<string,string>>=")[1].split("\n};")[0]+"\n}";
const dict=new Function("return ("+dictSource+")")();
class Node {
 constructor(tag="",cls="",text=""){this.tag=tag;this.className=cls;this.textContent=text;this.children=[];}
 appendChild(n){this.children.push(n);return n;}
 replaceChildren(...items){this.children=items;}
}
const flatten=n=>[n,...n.children.flatMap(flatten)];
function render(data,locale="en"){
 const box=new Node("div"),tr=k=>locale==="ru"?(dict[k]??k):k;
 const element=(tag,cls,txt="")=>new Node(tag,cls,txt);
 const uiElement=(tag,cls,key)=>element(tag,cls,tr(key));
 const formatted=(tag,cls,f)=>element(tag,cls,f(tr));
 new Function("data","eventsBox","element","uiElement","formatted",block)(data,box,element,uiElement,formatted);
 const nodes=flatten(box);
 return {nodes,text:nodes.map(n=>n.textContent).filter(Boolean),rows:box.children.filter(n=>n.className==="run"),pills:nodes.filter(n=>n.className==="pill").map(n=>n.textContent)};
}
const heuristics="Correlations are observed candidates only; event/run identity is not confirmed.";
const basis={
 "commit+branch+time":"Commit, branch and observed execution timestamp(s)",
 "commit+time":"Commit and observed execution timestamp(s); branch not confirmed",
 "commit+branch+created-at":"Commit, branch and run creation time (not execution)",
 "commit+created-at":"Commit and run creation time (not execution); branch not confirmed"
};
const count="Displayed candidates from inspected sample";
const unknown="Candidate total or coverage unknown.";
const truncated="Candidate list is truncated.";
const basisUnknown="Correlation basis unknown.";
const timeLabel="Observed time distance (ms)";
const timeUnknown="Observed time distance unknown.";
const sampleEmpty="No webhook correlations were returned in the inspected sample.";
const sampleUnknown="Correlation sample unavailable; absence cannot be established.";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const event={type:"fixture_event",branch:"example",revision:"abcdef1234567890",happened_at:"2026-01-01T00:00:00Z"};
function candidate(n,match_basis,ms,status="success"){return {run:{id:id(n),status},match_basis,time_delta_ms:ms};}
function entry(candidates, total=candidates.length,cut=false,status=total===0?"unmatched":total===1?"candidate":"ambiguous"){
 return {event,status,candidate_count:total,candidates_truncated:cut,candidates,...(total===0?{reason:"no_matching_run"}:{})};
}
const output=e=>render({correlations:[e]});
function candidateLine(r,n){return r.text.find(x=>x.startsWith("Run "+id(n)+" · "));}
test("valid event identity, event metadata, candidate statuses and unmatched reasons remain visible",()=>{
 const result=render({correlations:[entry([candidate(1,"commit+branch+time",0,"failed")]),{...entry([]),reason:"missing_revision"}]});
 assert.equal(result.rows.length,2);assert.deepEqual(result.pills,["Candidate","Unmatched"]);
 assert.ok(result.text.includes(event.type));assert.ok(result.text.some(x=>x.includes("example · abcdef123456 · "+event.happened_at)));
 assert.ok(result.text.includes("Webhook event has no commit revision."));
 assert.ok(result.text.some(x=>x.includes("Run "+id(1)+" · failed")));
});
test("all actual match bases are distinguished; creation time never presented as execution",()=>{
 for(const [match, expected] of Object.entries(basis)){
  const r=output(entry([candidate(1,match,499)]));
  assert.ok(r.text.includes(heuristics));
  const line=candidateLine(r,1);
  assert.ok(line.includes(expected),match);
  assert.ok(line.includes(timeLabel+": 499"),match);
  assert.equal(r.pills[0],"Candidate");
 }
});
test("zero, subsecond, ordinary and maximum documented distances retain exact milliseconds",()=>{
 for(const ms of [0,1,499,500,999,1000,1234,86400000]){
  const r=output(entry([candidate(1,"commit+time",ms)]));
  const line=candidateLine(r,1);assert.ok(line.includes(timeLabel+": "+ms+" · "),ms);
 }
});
test("unknown or malformed distance/basis never masquerades as zero or inferred execution",()=>{
 for(const ms of [undefined,null,-1,0.5,"0",NaN,Infinity]){
  const r=output(entry([candidate(1,"unrecognized",ms)]));
  const line=candidateLine(r,1);
  assert.ok(line.includes(timeUnknown),String(ms));
  assert.ok(!line.includes(timeLabel+": 0"),String(ms));
  assert.ok(line.includes(basisUnknown));
 }
});
test("observed candidate count and returned coverage distinguish capped ambiguous lists",()=>{
 for(const n of [0,1,2,3,4,12,20]){
  const actual=Array.from({length:Math.min(n,3)},(_,i)=>candidate(i+1,"commit+branch+created-at",i));
  const r=output(entry(actual,n,n>3));
  assert.ok(r.text.some(x=>x.includes(count+": "+actual.length+" / "+n)),n);
  assert.equal(r.text.some(x=>x.includes(truncated)),n>3,n);
  assert.equal(r.pills[0],n===0?"Unmatched":n===1?"Candidate":"Ambiguous ("+n+")",n);
  assert.equal(r.text.filter(x=>x.startsWith("Run ")).length,actual.length,n);
  for(let i=0;i<actual.length;i++)assert.ok(candidateLine(r,i+1),n);
 }
});
test("inconsistent candidate metadata shows displayed count only, never guesses total",()=>{
 const c=[candidate(1,"commit+time",0),candidate(2,"commit+time",5)];
 for(const fields of [{candidate_count:undefined},{candidate_count:-1},{candidate_count:1},{candidate_count:"2"},{candidate_count:2,candidates_truncated:true},{candidate_count:4,candidates_truncated:false},{candidate_count:5,candidates_truncated:true},{candidates_truncated:undefined}]){
  const r=output({...entry(c),...fields});
  const coverage=r.text.find(x=>x.includes(unknown));
  assert.ok(coverage?.includes(count+": 2"),JSON.stringify(fields));assert.ok(!coverage.includes(" / "),JSON.stringify(fields));
  assert.equal(r.pills[0],"Ambiguous");
 }
 const missing=output({...entry(c),candidates:undefined});
 assert.ok(missing.text.includes(unknown));assert.equal(missing.pills[0],"Ambiguous");
 assert.equal(output({...entry(c),status:"unrecognized"}).pills[0],"Unknown correlation status");
});
test("malformed candidate entries are displayed only as unknown, not proof of complete coverage",()=>{
 const r=output(entry([null,candidate(2,"commit+time",400)],2,false));
 assert.ok(r.text.some(x=>x.includes(unknown)&&x.includes(count+": 2")&&!x.includes(" / ")));
 assert.equal(r.pills[0],"Ambiguous");
 assert.ok(r.text.includes("Run unknown · unknown · "+timeUnknown+" · "+basisUnknown));
 assert.ok(candidateLine(r,2).includes(timeLabel+": 400"));
});
test("empty inspected sample is not confused with missing response data",()=>{
 const empty=render({correlations:[]}),missing=render({}),invalid=render({correlations:"unavailable"});
 assert.ok(empty.text.includes(sampleEmpty));assert.ok(!empty.text.includes(sampleUnknown));
 for(const r of [missing,invalid]){assert.ok(r.text.includes(sampleUnknown));assert.ok(!r.text.includes(sampleEmpty));}
 assert.equal(empty.rows.length,0);
});
test("new human-readable labels are translated in actual RU rendering",()=>{
 const r=render({correlations:[entry([candidate(1,"commit+created-at",25),candidate(2,"commit+branch+time",0),candidate(3,"commit+time",1)],5,true)]},"ru");
 for(const key of [heuristics,basis["commit+created-at"],basis["commit+branch+time"],count,truncated,timeLabel]){
  assert.ok(dict[key]&&dict[key]!==key,key);
  assert.ok(r.text.some(x=>x.includes(dict[key])),key);
 }
 assert.deepEqual(r.pills,[dict.Ambiguous+" (5)"]);
});
test("independent valid matrix preserves exact candidate identities, statuses, count and basis",()=>{
 let cells=0,records=0;
 for(let total=0;total<=20;total++)for(const [match,expected] of Object.entries(basis))for(const ms of [0,1,499,1000,86400000]){
  const rows=Array.from({length:Math.min(3,total)},(_,i)=>candidate(i+1,match,ms,["failed","success","queued"][i]));
  const result=output(entry(rows,total,total>3));
  assert.ok(result.text.some(x=>x.includes(count+": "+rows.length+" / "+total)));
  assert.equal(result.pills[0],total===0?"Unmatched":total===1?"Candidate":"Ambiguous ("+total+")");
  for(let i=0;i<rows.length;i++){
   assert.equal(candidateLine(result,i+1),"Run "+id(i+1)+" · "+rows[i].run.status+" · "+timeLabel+": "+ms+" · "+expected);
  }
  records+=rows.length;cells++;
 }
 assert.equal(cells,420);assert.equal(records,1140);
});

