import test from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./output-match-context.node.mjs";

function target(v, number) {
  return v.lineWindow.textContent.split("\n").find(x=>x.startsWith("> "+number+": "));
}
function selected(v, number) {
  v.select(number);
  assert.equal(v.matchShow.disabled,false);
  v.matchShow.fire("click");
  assert.equal(v.lineWindow.hidden,false);
}
function unchangedSearch(v,before) {
  const after=v.snapshot();
  for(const key of ["out","query","results","resultsHidden","status","pager","range","prev","next","copy","copyHidden"])
    assert.equal(after[key],before[key],key);
}

test("late match itself remains visible when its context is explicitly opened, while manual line stays unchanged",()=>{
  const text="before\n"+"A".repeat(900)+"ERR_ABC"+"B".repeat(900)+"\nafter";
  const v=fixture(text).view();
  v.manual("2");
  const manual=v.lineWindow.textContent;
  assert.equal(target(v,2),"> 2: "+"A".repeat(599)+"…");
  v.query("err_abc");const before=v.snapshot();
  selected(v,2);
  assert.equal(target(v,2),"> 2: …"+"A".repeat(300)+"ERR_ABC"+"B".repeat(300)+"…");
  assert.equal(v.lineWindow.textContent.split("\n")[0],"  1: before");
  assert.equal(v.lineWindow.textContent.split("\n")[2],"  3: after");
  assert.equal(v.lineStatus.textContent,"Displayed lines: 1–3 / 3 · Selected displayed line: 2");
  unchangedSearch(v,before);
  v.manual("2");assert.equal(v.lineWindow.textContent,manual);
});

test("match crossing the legacy prefix limit is not cut off",()=>{
  const text="x".repeat(596)+"ALERT"+"y".repeat(500);
  const v=fixture(text).view();
  v.manual("1");assert.equal(target(v,1),"> 1: "+"x".repeat(596)+"ALE…");
  v.query("alert");selected(v,1);
  assert.equal(target(v,1),"> 1: …"+"x".repeat(300)+"ALERT"+"y".repeat(300)+"…");
});

test("expanded Unicode lowercase and a supplementary character still show the observed late match without splitting a pair",()=>{
  const text="first\n"+"İ".repeat(700)+"😀needle"+"x".repeat(400)+"\nlast";
  const v=fixture(text).view();
  v.query("NEEDLE");const before=v.snapshot();
  selected(v,2);
  assert.ok(target(v,2).includes("😀needle"),"selected late Unicode match omitted");
  assert.equal(target(v,2),"> "+v.results.textContent);
  assert.equal([...target(v,2)].some(c=>c.length===1&&c.charCodeAt(0)>=0xd800&&c.charCodeAt(0)<=0xdfff),false);
  unchangedSearch(v,before);
  v.manual("2");assert.equal(target(v,2),"> 2: "+"İ".repeat(599)+"…");
});

test("short rows and a match already visible in a long ordinary prefix keep the exact manual context",()=>{
  for(const line of ["ERR short", "a".repeat(100)+"ERR"+"b".repeat(800),"z".repeat(596)+"ERR"+"q".repeat(900), "😀ERR"+"z".repeat(1200)]){
    const text="head\n"+line+"\ntail",v=fixture(text).view();
    v.manual("2");const manual=v.lineWindow.textContent;
    v.query("ERR");selected(v,2);assert.equal(v.lineWindow.textContent,manual);
  }
});

test("late match on second page uses only the chosen verified row and never changes search or raw output",()=>{
  const lines=Array.from({length:104},(_,i)=>"N".repeat(870)+"late"+String(i+1).padStart(3,"0")+"X".repeat(500));
  const f=fixture(lines.join("\n")),v=f.view();
  v.query("late");v.next.fire("click");assert.deepEqual(v.options(),["","101","102","103","104"]);
  const before=v.snapshot();
  selected(v,103);
  assert.ok(target(v,103).includes("late103"));
  assert.ok(!target(v,103).includes("late102"));
  assert.equal(v.lineWindow.textContent.split("\n").find(s=>s.startsWith("  102: ")),"  102: "+"N".repeat(599)+"…");
  unchangedSearch(v,before);
  f.language("ru");assert.match(v.lineStatus.textContent,/103$/);
  f.language("en");assert.match(v.lineStatus.textContent,/Selected displayed line: 103$/);
  v.prev.fire("click");assert.equal(v.matchSelect.value,"");assert.equal(v.matchShow.disabled,true);
});

test("a stale or hidden late-match view cannot produce new context",()=>{
  const text="a".repeat(900)+"needle"+"b".repeat(400);
  const f=fixture(text),v=f.view();
  v.query("needle");v.select(1);v.out.textContent="a".repeat(900)+"changed"+"b".repeat(400);v.matchShow.fire("click");assert.equal(v.lineWindow.hidden,true);
  v.out.textContent=text;f.mutate(v.out);v.query("needle");v.select(1);f.panels["job-output"].hidden=true;
  v.matchShow.fire("click");assert.equal(v.lineWindow.hidden,true);
});
