import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

// Execute only the exact pure presentation slice; never create request helpers,
// call provider/Bridge endpoints, or load the artifact/transport functions.
const source=readFileSync(new URL("../src/job-diagnostics-ui.ts",import.meta.url),"utf8");
const start="function jobLogChoiceInventory(job){";
const end="// Capability is accepted only from the authenticated bridge response.";
assert.equal(source.split(start).length,2);
assert.equal(source.split(end).length,2);
const slice=source.slice(source.indexOf(start),source.indexOf(end));
const integers=source.match(/^function jobInteger\(n,max\)\{[^\n]+\}$/m);
assert.ok(integers);
assert.doesNotMatch(slice,/\b(?:fetch|XMLHttpRequest|URLSearchParams|jobDiagnosticPath|validateJobResponse|streamArtifactToSink)\b/);
const helpers=runInNewContext(integers[0]+"\n"+slice+"\n({jobLogChoiceInventory,jobLogChoices,jobLogChoiceLabel,jobLogCoverageText})");
function one(name,stepName="Execution",stepNumber=7,execution=2,status="success") {
  const choice=helpers.jobLogChoices({steps:[{name:stepName,execution,actions:[{name,stepNumber,status}]}]})[0];
  assert.equal(choice.step,stepNumber);
  assert.equal(choice.execution,execution);
  return choice;
}
test("ordinary visible labels and exact step coordinates are preserved",()=>{
  const c=one("Компиляция");
  assert.equal(c.label,"Компиляция");
  assert.equal(helpers.jobLogChoiceLabel(c),"Компиляция · 7 / 2");
  const failed=one("Test",undefined,13,5,"failed");
  assert.equal(failed.failed,true);
  assert.equal(helpers.jobLogChoiceLabel(failed,()=> "Ошибка"),"⚠ Ошибка: Test · 13 / 5");
});
test("leading whitespace cannot hide a real observed step name",()=>{
  const c=one(" ".repeat(130)+"Compile sources  ");
  assert.equal(c.label,"Compile sources");
  assert.equal(helpers.jobLogChoiceLabel(c),"Compile sources · 7 / 2");
});
test("blank action uses the trimmed execution label or neutral fallback",()=>{
  assert.equal(one("\t \n","  Run checks  ").label,"Run checks");
  assert.equal(one("   ","\n").label,"Step");
});
test("bounded abbreviated labels remain well-formed Unicode and show truncation",()=>{
  // 119 ASCII units + a 2-unit valid surrogate pair exceeds the 120-unit display cap.
  const long="a".repeat(119)+"😀";
  const c=one(long);
  assert.equal(c.label,"a".repeat(119)+"…");
  assert.equal(c.label.length,120);
  assert.equal(c.label.isWellFormed(),true);

  // The final pair crosses the reserved 119-unit prefix. Keep neither half.
  const edge="b".repeat(118)+"😀"+"z";
  const edgeChoice=one(edge);
  assert.equal(edgeChoice.label,"b".repeat(118)+"…");
  assert.equal(edgeChoice.label.isWellFormed(),true);

  // Exactly 120 units, ending with a complete pair, is not abbreviated.
  const exact="c".repeat(118)+"😀";
  assert.equal(one(exact).label,exact);
  assert.equal(one("x".repeat(140)).label,"x".repeat(119)+"…");
});
test("display trimming and abbreviation do not alter failure priority or inventory coverage",()=>{
  const actions=Array.from({length:220},(_,stepNumber)=>({stepNumber,name:"  Step "+stepNumber+"  ",status:stepNumber===219?"failed":"success"}));
  const inventory=helpers.jobLogChoiceInventory({steps:[{execution:0,actions:[...actions,{stepNumber:0},{stepNumber:-1}]}]});
  assert.equal(inventory.observed,220);
  assert.equal(inventory.omitted,20);
  assert.equal(inventory.choices.length,200);
  assert.equal(inventory.choices[0].step,219);
  assert.equal(inventory.choices[0].execution,0);
  assert.equal(inventory.choices[0].failed,true);
  assert.equal(inventory.choices[0].label,"Step 219");
  assert.equal(helpers.jobLogCoverageText(inventory,s=>s),"Displayed log steps / observed: 200 / 220 · Other observed steps not shown: 20");
});

test("905 generated valid Unicode names match an independent bounded display reference",()=>{
  const groups=[n=>"a".repeat(n),n=>" ".repeat(n)+"Test"+" ".repeat(n%7),n=>"я".repeat(n),n=>"x".repeat(n)+"😀尾",n=>"😀".repeat(n)];
  const reference=(name,fallback)=>{
    const value=(name.trim()?name:fallback).trim();
    if(value.length<=120)return value;
    let prefix="";
    for(const character of value){
      if(prefix.length+character.length>119)break;
      prefix+=character;
    }
    return prefix+"…";
  };
  let checked=0;
  for(const group of groups)for(let n=0;n<=180;n++){
    const name=group(n),fallback="Fallback",status=n%2?"failed":"success";
    const result=one(name,fallback,n,n%7,status);
    assert.equal(result.label,reference(name,fallback));
    assert.ok(result.label.length>0&&result.label.length<=120);
    assert.equal(result.label.isWellFormed(),true);
    assert.equal(!!result.failed,status==="failed");
    checked++;
  }
  assert.equal(checked,905);
});
