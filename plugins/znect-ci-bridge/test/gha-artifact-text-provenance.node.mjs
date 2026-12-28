import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const source=read("github-actions-ui.ts"),prefs=read("ui-preferences.ts");
function cut(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const lifecycle=cut(source,"function abort(){","function disconnect(){");
const messages=cut(source,"const messages=","async function bounded(");
const work=cut(source,"function work(fn){","function validKey(");
const validators=cut(source,"function resultOf(","function pageOf(");
const callback=cut(source,'get("read-text").onclick=','// UI-only projections');
const analysis=cut(source,"function analysisLine(","function currentReviewedReport(");
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const RUN="gha-run:123:1",ART="gha-artifact:123:456",OTHER="gha-artifact:123:457",SCOPE={project_id:"project-1",connection_id:"github-actions"};
const envelope=(result,scope=SCOPE)=>({provider:"github-actions",...scope,read_only:true,data_trust:"untrusted_ci_output",result});
const result=(path,output,extras={})=>({artifact_id:ART,artifact_path:path,attempt:null,job_id:null,archive_sha256_verified:true,artifact_scope:"run_only_attempt_unverified",output,...extras});
const message=(path,bytes,artifact=ART)=>"Last displayed artifact text: Artifact ID "+artifact+" · Diagnostic text path: "+path+" · "+(bytes?"Returned text displayed":"The returned text is empty.")+" · Displayed text (UTF-8 bytes): "+bytes+" · Artifact file only; original provider completeness is not verified.";
function fixture(mode="web",translation=true){
 let lang="en";const requests=[],nodes=new Map(),formats=new Map();
 function node(){return {textContent:"",value:"",hidden:true,children:[],dataset:{},append(...x){this.children.push(...x);},replaceChildren(...x){this.children=x;}};}
 function get(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);}
 const tr=k=>lang==="ru"?(dict.get(k)??k):k;
 const format=(n,f)=>{formats.set(n,f);n.dataset.uiFormat="1";n.textContent=f(tr);};
 const sayText=(n,k)=>{formats.delete(n);delete n.dataset.uiFormat;n.dataset.uiText=k;n.textContent=tr(k);};
 const say=k=>sayText(get("status"),k);
 const window=translation?{bridgeSetUiFormat:format,bridgeSetUiText:sayText}:{};
 const document={createElement:()=>node()};
 const read=(path,name,args,signal)=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});requests.push({path,name,args,signal,resolve,reject});return promise;};
 const api=new Function("get","window","document","read","say","scope","mode","RUN","ART","OTHER",`
 let run=RUN,textArtifact=ART,reviewedReport=null,controller=null,epoch=0,nativeTicket=null,artifactPage=[],itemKind="artifact",itemPage=1,itemMore=false;
 function controls(){}
 `+lifecycle+messages+work+validators+callback+analysis+`
 return {click(){return get("read-text").onclick();},abort,clearRun,clearText,
  selectOther(){clearText();textArtifact=OTHER;get("text-controls").hidden=false;get("output").textContent="";},
  showDiagnostic(){const result={fixture:"diagnostic"};const e={provider:"github-actions",...scope,read_only:true,data_trust:"untrusted_ci_output",result};showAnalysis(e,{observed:2,failed:1,inspected:1,lines:2,findings:[]},"diagnostic",run);return JSON.stringify(e,null,2);},
  selection(){return [run,textArtifact];}
 };
 `)(get,window,document,read,say,SCOPE,mode,RUN,ART,OTHER);
 get("text-controls").hidden=false;
 return {...api,get,requests,language(next){lang=next;const n=get("text-receipt");if(formats.has(n)&&n.dataset.uiFormat)n.textContent=formats.get(n)(tr);else if(n.dataset.uiText)n.textContent=tr(n.dataset.uiText);}};
}
async function show(f,path,output,extras={},scope=SCOPE){f.get("text-path").value=path;const p=f.click();f.requests.at(-1).resolve(envelope(result(path.trim(),output,extras),scope));await p;return f;}
const receipt=f=>f.get("text-receipt"),raw=f=>f.get("output").textContent;
test("existing admitted request path/body and selection stay exact in Web and human MCP view",async()=>{
 for(const mode of ["web","mcp"]){const f=fixture(mode);await show(f,"  log/one.txt  ","body");
 assert.deepEqual(f.selection(),[RUN,ART]);assert.equal(raw(f),"body");assert.equal(f.requests.length,1);assert.deepEqual(f.requests[0].args,{...SCOPE,artifact_id:ART,artifact_path:"log/one.txt"});assert.equal(f.requests[0].path,"/api/v1/github-actions/artifacts/"+ART+"/text");assert.equal(f.requests[0].name,"github_actions_read_text_artifact");assert.equal(f.get("steps").textContent,"");}
});
test("editing path during or after request never re-labels returned artifact text",async()=>{
 for(const mode of ["web","mcp"]){const f=fixture(mode);f.get("text-path").value="old/log.txt";const p=f.click();f.get("text-path").value="other/log.txt";
 f.requests[0].resolve(envelope(result("old/log.txt","old body")));await p;assert.equal(raw(f),"old body");assert.equal(receipt(f).hidden,false);assert.equal(receipt(f).textContent,message("old/log.txt",8));
 f.get("text-path").value="third/log.txt";assert.equal(receipt(f).textContent,message("old/log.txt",8));}
});
test("pending and rejected follow-up retain honest prior receipt with prior displayed body",async()=>{
 const f=await show(fixture(),"one.txt","😀");f.get("text-path").value="two.txt";const p=f.click();
 const pending=[raw(f),receipt(f).textContent,receipt(f).hidden];
 f.requests.at(-1).reject(Error("GitHub request failed."));await p;assert.deepEqual(pending,["😀",message("one.txt",4),false]);assert.equal(raw(f),"😀");assert.equal(receipt(f).textContent,message("one.txt",4));assert.equal(f.get("status").textContent,"GitHub request failed.");
 await show(f,"two.txt","new");assert.equal(raw(f),"new");assert.equal(receipt(f).textContent,message("two.txt",3));
});
test("exact UTF-8 zero, CRLF, Unicode and bounded body count, not an original completeness claim",async()=>{
 for(const output of ["","a\r\nb","😀","я\ud800x","😀".repeat(6000)]){const f=await show(fixture(),"logs/test.txt",output);
 assert.equal(raw(f),output);assert.equal(receipt(f).hidden,false);assert.equal(receipt(f).textContent,message("logs/test.txt",new TextEncoder().encode(output).length));}
});
test("mismatched returned path/artifact or project rejects without a new receipt or raw body",async()=>{
 const f=await show(fixture(),"one.txt","old");for(const [extras,scope] of [[{artifact_path:"wrong.txt"},SCOPE],[{artifact_id:OTHER},SCOPE],[{}, {...SCOPE,project_id:"other"}]]){
 await show(f,"two.txt","new",extras,scope);assert.equal(raw(f),"old");assert.equal(receipt(f).textContent,message("one.txt",3));assert.equal(f.get("status").textContent,"Invalid GitHub response.");}
});
test("late cancelled result cannot overwrite previously displayed output or its receipt",async()=>{
 const f=await show(fixture(),"one.txt","old");f.get("text-path").value="two.txt";const p=f.click();const req=f.requests.at(-1);f.abort();assert.equal(req.signal.aborted,true);
 req.resolve(envelope(result("two.txt","late")));await p;assert.equal(raw(f),"old");assert.equal(receipt(f).textContent,message("one.txt",3));
});
test("existing clear/scope switch and successful report replacement clear receipt, never clear new raw",async()=>{
 const f=await show(fixture(),"one.txt","old");f.selectOther();assert.equal(receipt(f).hidden,true);assert.equal(receipt(f).textContent,"");assert.equal(raw(f),"");f.language("ru");assert.equal(receipt(f).textContent,"");
 f.get("text-path").value="other.txt";const p=f.click();f.requests.at(-1).resolve(envelope(result("other.txt","two",{artifact_id:OTHER})));await p;assert.equal(receipt(f).hidden,false);const d=f.showDiagnostic();assert.equal(raw(f),d);assert.equal(receipt(f).hidden,true);assert.equal(receipt(f).textContent,"");assert.deepEqual(f.selection(),[RUN,OTHER]);f.clearRun();assert.equal(raw(f),"");assert.equal(receipt(f).hidden,true);
});
test("old-scope late reply after clearRun never adds obsolete receipt",async()=>{
 const f=await show(fixture(),"one.txt","old");f.get("text-path").value="two.txt";const p=f.click(),req=f.requests.at(-1);f.abort();f.clearRun();req.resolve(envelope(result("two.txt","late")));await p;assert.equal(raw(f),"");assert.equal(receipt(f).hidden,true);assert.equal(receipt(f).textContent,"");
});
test("literal multilingual path displayed as text; translation uses accepted capture and plain fallback works",async()=>{
 const path="logs/файл <tag>.txt",f=await show(fixture(),"logs/файл <tag>.txt","😀");f.get("text-path").value="new";f.language("ru");
 assert.equal(receipt(f).textContent,"Последний показанный текст артефакта: ID артефакта "+ART+" · Путь диагностического файла: "+path+" · Возвращённый текст показан · Показанный текст (байты UTF-8): 4 · Только файл артефакта; полнота оригинала провайдера не подтверждена.");
 f.language("en");assert.equal(receipt(f).textContent,message(path,4));assert.equal(raw(f),"😀");const plain=await show(fixture("mcp",false),path,"x");assert.equal(receipt(plain).textContent,message(path,1));
});
test("initial receipt is a separate hidden live text status, not an additional action",()=>{
 const tag=source.match(/<p[^>]*id="gha-text-receipt"[^>]*>/)?.[0];assert.ok(tag);assert.match(tag,/role="status"/);assert.match(tag,/aria-live="polite"/);assert.match(tag,/\bhidden\b/);assert.equal(source.split('id="gha-text-receipt"').length-1,1);
});
