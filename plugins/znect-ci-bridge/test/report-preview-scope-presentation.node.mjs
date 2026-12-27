import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const ui=readFileSync(new URL('../src/ui.ts',import.meta.url),'utf8');
const prefs=readFileSync(new URL('../src/ui-preferences.ts',import.meta.url),'utf8');
const a=ui.indexOf('  function discardExport(){'),b=ui.indexOf('  var tokenInput=',a);assert.ok(a>=0&&b>a);
const source=ui.slice(a,b);
const dictionary=new Map();
for(const line of prefs.split('\n')){
 const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);
 if(m)dictionary.set(JSON.parse(m[1]),JSON.parse(m[2]));
}
function node(){return {textContent:'',hidden:false,disabled:false,dataset:{},scrolls:[],scrollIntoView(options){this.scrolls.push(options);}};}
function view(language='en'){
 const exportPanel=node(),exportPreview=node(),exportScope=node(),exportMeta=node(),exportCheckpoint=node(),profile=node(),formats=new WeakMap();
 let lang=language,aborts=0;
 const t=key=>lang==='ru'?dictionary.get(key)??key:key;
 const uiFormat=(n,f)=>{n.dataset.uiFormat='1';delete n.dataset.uiText;formats.set(n,f);n.textContent=f(t);return n;};
 const document={getElementById:id=>{assert.equal(id,'export-profile');return profile;}};
 // Run only the actual local preview/discard block, not export preparation, requests,
 // clipboard, download, provider, authorization, or application runtime.
 const create=new Function('exportPanel','exportPreview','exportScope','exportMeta','exportCheckpoint','uiFormat','document','abort',
 'let exportRequestId=0,exportController={abort},pendingExport=null;'+source+'\nreturn {showReportPreview,discardExport,pending:()=>pendingExport,requestId:()=>exportRequestId};');
 const methods=create(exportPanel,exportPreview,exportScope,exportMeta,exportCheckpoint,uiFormat,document,()=>aborts++);
 function switchLanguage(next){lang=next;for(const n of [exportScope,exportMeta,exportCheckpoint])if(n.dataset.uiFormat){const f=formats.get(n);if(f)n.textContent=f(t);}}
 return {exportPanel,exportPreview,exportScope,exportMeta,exportCheckpoint,profile,methods,switchLanguage,aborts:()=>aborts};
}
function result(profile,extra={}){
 return {profile,serialized:'{"fixture":"raw unchanged"}',bytes:123,complete:true,...extra};
}
function oldPending(r,p,c,run){return {serialized:r.serialized,project:p,connection:c,run:run||null,complete:r.complete,comparisonBaseline:r.comparisonBaseline||null};}
const base='Report scope · Project: fixture-project · CI connection: fixture-connection';
test('existing preview bytes, pending identity, profile and checkpoint unchanged',()=>{
 const v=view(),r=result('delta',{checkpoint:'c1',baseline:'c0',unchanged:1});
 v.methods.showReportPreview(r,'fixture-project','fixture-connection','fixture-run');
 assert.equal(v.exportPreview.textContent,r.serialized);
 assert.deepEqual(v.methods.pending(),oldPending(r,'fixture-project','fixture-connection','fixture-run'));
 assert.equal(v.exportMeta.textContent,'Report changes · Report size: 123 B · Complete for the observed report scope.');
 assert.equal(v.exportCheckpoint.textContent,'Checkpoint: c1 · Previous checkpoint: c0 · Unchanged sections: 1/2 · Changes require the previous compact report. Checkpoints compare observed sections, not immutable logs.');
 assert.equal(v.exportPanel.hidden,false);
 assert.deepEqual(v.exportPanel.scrolls,[{block:'start'}]);
});
test('visible scope line exists separately with exact project/connection/single run',()=>{
 assert.match(ui,/<p id="export-scope" class="small" style="overflow-wrap:anywhere"><\/p>/);
 const v=view(),r=result('compact');
 v.methods.showReportPreview(r,'fixture-project','fixture-connection','fixture-run');
 assert.equal(v.exportScope.textContent,base+' · Run: fixture-run');
 assert.equal(v.exportPreview.textContent,r.serialized);
});
test('aggregate report sample and comparison baseline/current have distinct exact scope',()=>{
 const v=view(),sample=result('summary',{runs:3,diagnostics:0,failed:2});
 v.methods.showReportPreview(sample,'fixture-project','fixture-connection',null);
 assert.equal(v.exportScope.textContent,base+' · Observed run sample (no single run)');
 const c=result('comparison',{comparisonBaseline:'baseline-0'});
 v.methods.showReportPreview(c,'fixture-project','fixture-connection','current-1');
 assert.equal(v.exportScope.textContent,base+' · Baseline run: baseline-0 · Current run: current-1');
 assert.deepEqual(v.methods.pending(),oldPending(c,'fixture-project','fixture-connection','current-1'));
});
test('missing scope values never turn into guessed identifiers or an assumed sample',()=>{
 const v=view();
 for(const r of [result('compact'),result('diagnostic',{runs:null}),result('summary',{runs:-1}),result('summary',{runs:'3'})]){
  v.methods.showReportPreview(r,'',undefined,undefined);
  assert.equal(v.exportScope.textContent,'Report scope · Project: Not available · CI connection: Not available · Run scope not specified.');
 }
 for(const malformed of [1,{},[]]){
  v.methods.showReportPreview(result('summary',{runs:3,diagnostics:0,failed:0}),'fixture-project','fixture-connection',malformed);
  assert.equal(v.exportScope.textContent,base+' · Run scope not specified.');
 }
 v.methods.showReportPreview(result('comparison'),'fixture-project','fixture-connection',null);
 assert.equal(v.exportScope.textContent,base+' · Baseline run: Not available · Current run: Not available');
});
test('Russian labels and exact identifiers remain separate from raw JSON',()=>{
 const v=view('ru'),r=result('comparison',{comparisonBaseline:'abc-1'});
 v.methods.showReportPreview(r,'проект','связь','run-2');
 assert.equal(v.exportScope.textContent,'Область отчёта · Проект: проект · Подключение CI: связь · Базовый запуск: abc-1 · Текущий запуск: run-2');
 assert.equal(v.exportPreview.textContent,r.serialized);
 v.switchLanguage('en');
 assert.equal(v.exportScope.textContent,'Report scope · Project: проект · CI connection: связь · Baseline run: abc-1 · Current run: run-2');
});
test('discard removes scope text and localization marker, then replacement shows only its new identity',()=>{
 const v=view(),r=result('comparison',{comparisonBaseline:'baseline-old'});
 v.methods.showReportPreview(r,'old-project','old-conn','run-old');assert.ok(v.exportScope.textContent.includes('run-old'));
 v.methods.discardExport();
 assert.equal(v.exportScope.textContent,'');assert.equal(v.exportScope.dataset.uiFormat,undefined);
 v.switchLanguage('ru');assert.equal(v.exportScope.textContent,'');
 assert.deepEqual(v.methods.pending(),null);assert.equal(v.exportPreview.textContent,'');assert.equal(v.exportPanel.hidden,true);assert.equal(v.aborts(),1);assert.equal(v.methods.requestId(),1);
 v.methods.showReportPreview(result('summary',{runs:1,diagnostics:0,failed:0}),'new-project','new-conn',null);
 assert.equal(v.exportScope.textContent,'Область отчёта · Проект: new-project · Подключение CI: new-conn · Наблюдаемая выборка сборок (не одна сборка)');
 assert.ok(!v.exportScope.textContent.includes('old'));
});
test('96 synthetic profile/scope combinations preserve exact pending state and raw/profile metadata',()=>{
 let checks=0;
 for(const name of ['summary','diagnostic','intelligent','compact','delta','comparison'])
 for(const p of ['', 'fixture-project'])
 for(const c of ['', 'fixture-connection'])
 for(const run of [null,'fixture-run'])
 for(const sample of [undefined,4]){
  const r=result(name,name==='comparison'?{comparisonBaseline:'fixture-baseline'}:sample===undefined?{}:{runs:sample,diagnostics:1,failed:2});
  const raw=JSON.stringify(r),v=view();v.methods.showReportPreview(r,p,c,run);
  const expected='Report scope · Project: '+(p||'Not available')+' · CI connection: '+(c||'Not available')+
    (name==='comparison'?' · Baseline run: fixture-baseline · Current run: '+(run||'Not available'):run?' · Run: '+run:sample===4?' · Observed run sample (no single run)':' · Run scope not specified.');
  assert.equal(v.exportScope.textContent,expected);
  assert.deepEqual(v.methods.pending(),oldPending(r,p,c,run));assert.equal(v.exportPreview.textContent,r.serialized);assert.equal(JSON.stringify(r),raw);
  assert.ok(v.exportMeta.textContent.includes('Report size: 123 B'));checks++;
 }
 assert.equal(checks,96);
});
