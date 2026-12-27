import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/mcp-panel.ts",import.meta.url),"utf8");
const web=readFileSync(new URL("../src/ui.ts",import.meta.url),"utf8");
const prefs=readFileSync(new URL("../src/ui-preferences.ts",import.meta.url),"utf8");
const dictionary=new Map();
for(const line of prefs.split("\n")){
 const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dictionary.set(JSON.parse(m[1]),JSON.parse(m[2]));
}
function section(s,a,b){const start=s.indexOf(a),end=s.indexOf(b,start+a.length);assert.ok(start>=0&&end>start,a);return s.slice(start,end);}
function oneLine(s,a){const start=s.indexOf(a),end=s.indexOf("\n",start);assert.ok(start>=0&&end>start,a);return s.slice(start,end);}
const helpers=s=>s.includes("  function mcpJobTextReceipt(")?section(s,"  function mcpJobTextReceipt(","  function loadJob("):"";
function projection(s){return section(s,'      var text=operation==="logs"?data.output:', '    },"mcp-job-status");');}
const webHelper=section(web,"  function jobTextReceipt(","  async function loadJob(");
const webReference=new Function(webHelper+"\nreturn {jobTextReceipt,jobTextReceiptLabel};")();
const operations={logs:["output","Log text"],tests:["results","Test report text"],artifact:["content","Artifact text"]};
const partial="Partial response — some data may be missing.";
const completeness="Provider-original completeness not independently verified.";
const frozen=o=>{if(o&&typeof o==="object"){Object.values(o).forEach(frozen);Object.freeze(o);}return o;};
function fixture(operation,data,language="en",artifactPage=null,s=source){
 const nodes=new Map(),formats=new WeakMap();
 function get(id){if(!nodes.has(id))nodes.set(id,{textContent:"",className:"status error",dataset:{uiText:"old"},hidden:false,replaceChildren(){}});return nodes.get(id);}
 const tr=k=>language==="ru"?dictionary.get(k)??k:k;
 const window={bridgeSetUiText(n,k){formats.delete(n);delete n.dataset.uiFormat;n.dataset.uiText=k;n.textContent=tr(k);},
  bridgeSetUiFormat(n,r){delete n.dataset.uiText;n.dataset.uiFormat="1";formats.set(n,r);n.textContent=r(tr);}};
 const support=oneLine(s,"  function status(")+oneLine(s,"  function artifactFormatText(");
 const run=new Function("data","operation","artifactPage","get","window","artifactReadPreview",support+"\n"+helpers(s)+projection(s)+"\nreturn artifactReadPreview;");
 const preview=run(data,operation,artifactPage,get,window,false);
 const jobStatus=get("mcp-job-status"),jobOutput=get("mcp-job-output");
 return {output:jobOutput.textContent,status:jobStatus.textContent,preview,statusNode:jobStatus,jobOutput,formats,get,window,
  changeLanguage(next){language=next;const f=formats.get(jobStatus);if(f)jobStatus.textContent=f(tr);else if(jobStatus.dataset.uiText!==undefined)jobStatus.textContent=tr(jobStatus.dataset.uiText);},
  clearJob(){const clear=oneLine(s,"  function clearJob(");
   new Function("get","window","jobStepCoverage",support+"\nvar selectedJob='fixture',stepChoices=[],active=false;function resetArtifactFilter(){}function controls(){}"+clear+"\nclearJob();")(get,window,get("coverage"));}};
}
function expected(kind,value,incomplete=false){
 const begin=(incomplete?partial+" · ":"")+kind+": ";
 if(typeof value!=="string")return begin+"No text field returned; response metadata displayed. · "+completeness;
 return begin+(value.length?"Returned text displayed":"The returned text is empty; no conclusion about provider records.")+
  " · Displayed text (UTF-8 bytes): "+new TextEncoder().encode(value).length+" · "+completeness;
}
test("details and artifact inventories keep original non-text status and projection",()=>{
 const data={job:{name:"fixture"}};
 const v=fixture("details",data);assert.equal(v.output,JSON.stringify(data,null,2));assert.equal(v.status,"Job data loaded.");assert.equal(v.preview,false);
 assert.equal(fixture("artifacts",data,"en",{provider_pagination_verified:false}).status,partial);
 assert.equal(fixture("details",{network_budget:{limit_reached:true}}).status,partial);
});
test("actual text logs/tests/artifact distinctly report returned UTF-8 bytes and completeness caveat",()=>{
 for(const [operation,[field,kind]] of Object.entries(operations)){
  const value="Hello\nПривет😀",data=frozen({[field]:value,other:"meta"});
  const v=fixture(operation,data);assert.equal(v.output,value);assert.equal(v.status,expected(kind,value));assert.equal(v.preview,operation==="artifact");
  assert.equal(v.statusNode.className,"status");assert.equal(v.statusNode.dataset.uiFormat,"1");
 }
});
test("an empty returned string is not actual record evidence",()=>{
 for(const [operation,[field,kind]] of Object.entries(operations)){
  const v=fixture(operation,{[field]:""});assert.equal(v.output,"");assert.equal(v.status,expected(kind,""));
  assert.ok(v.status.includes("UTF-8 bytes): 0"));
 }
});
test("missing/nonstring text is labeled metadata, not a report receipt",()=>{
 for(const [operation,[field,kind]] of Object.entries(operations))
  for(const data of [{fixture:"meta"},{[field]:null},{[field]:0},{[field]:{}},{[field]:["not a text result"]}]){
   const raw=JSON.stringify(data,null,2),v=fixture(operation,frozen(data));
   assert.equal(v.output,raw);assert.equal(v.status,expected(kind,data[field]));assert.equal(JSON.stringify(data,null,2),raw);
  }
});
test("existing exact partial flags are retained with distinction for text, empty and metadata",()=>{
 for(const [operation,[field,kind]] of Object.entries(operations))
  for(const flag of [{truncated:true},{response_truncated:true},{network_budget:{upstream_rate_limited:true}},{network_budget:{limit_reached:true}}])
   for(const value of ["fixture","",null]){
    const data={...flag,[field]:value},v=fixture(operation,frozen(data));assert.equal(v.status,expected(kind,value,true));
    assert.equal(v.output,typeof value==="string"?value:JSON.stringify(data,null,2));
   }
});
test("actual dynamic RU/EN local receipt changes labels, not raw evidence",()=>{
 const v=fixture("tests",{results:""});v.changeLanguage("ru");
 assert.equal(v.statusNode.textContent,"Текст отчёта тестов: Возвращён пустой текст; выводы о записях провайдера делать нельзя. · Показанный текст (байты UTF-8): 0 · Полнота исходных данных провайдера независимо не подтверждена.");
 v.changeLanguage("en");assert.equal(v.statusNode.textContent,expected("Test report text",""));assert.equal(v.jobOutput.textContent,"");
 assert.equal(fixture("logs",{other:"meta"},"ru").status,"Текст журнала: Текстовое поле не возвращено; показаны метаданные ответа. · Полнота исходных данных провайдера независимо не подтверждена.");
});
test("existing clearJob removes dynamic receipt on scope/job close",()=>{
 const v=fixture("logs",{output:"fixture log"});assert.ok(v.formats.get(v.statusNode),"dynamic receipt expected");
 v.clearJob();assert.equal(v.statusNode.textContent,"");assert.equal(v.jobOutput.textContent,"");assert.equal(v.formats.has(v.statusNode),false);
 assert.equal(v.statusNode.dataset.uiFormat,undefined);v.changeLanguage("ru");assert.equal(v.statusNode.textContent,"");
});
test("360 exact old Web receipt semantics for three MCP text operations across RU/EN, Unicode and partial flags",()=>{
 let checked=0;
 for(const [operation,[field,kind]] of Object.entries(operations))
  for(const value of [undefined,null,0,{},[], "", "x", "a\nb\n","é😀🧪","\ud800","\udfff","Ж".repeat(2000)])
   for(const flags of [{},{truncated:true},{response_truncated:true},{network_budget:{upstream_rate_limited:true}},{network_budget:{limit_reached:true}}])
    for(const lang of ["en","ru"]){
     const data={fixture:"meta",...flags};if(value!==undefined)data[field]=value;
     const raw=JSON.stringify(data,null,2),v=fixture(operation,frozen(data),lang),ref=webReference.jobTextReceipt(data?operation:null,data);
     const tr=k=>lang==="ru"?dictionary.get(k)??k:k;
     assert.equal(v.status,webReference.jobTextReceiptLabel(ref,tr));
     assert.equal(v.output,typeof value==="string"?value:raw);assert.equal(JSON.stringify(data,null,2),raw);
     assert.equal(v.preview,operation==="artifact");
     if(lang==="en")assert.equal(v.status,expected(kind,value,Object.keys(flags).length>0));
     checked++;
    }
 assert.equal(checked,360);
});
