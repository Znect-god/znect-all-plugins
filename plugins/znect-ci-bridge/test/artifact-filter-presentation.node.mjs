import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const ui=readFileSync(new URL('../src/ui.ts',import.meta.url),'utf8');
const prefs=readFileSync(new URL('../src/ui-preferences.ts',import.meta.url),'utf8');
const a=ui.indexOf('  function refreshArtifactFilter(){'),b=ui.indexOf('  function resetDownloads(){',a);
const c=ui.indexOf('  function jobControls(busy){'),d=ui.indexOf('  function clearJob(){',c);
assert.ok(a>=0&&b>a&&c>=0&&d>c);
const dictionaries=new Map();
for(const line of prefs.split('\n')){
 const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);
 if(m)dictionaries.set(JSON.parse(m[1]),JSON.parse(m[2]));
}
const artifactChoices=[{path:'reports/a.txt',execution:0},{path:'build/b.zip',execution:1},{path:'build/c.apk',execution:2},{path:'logs/d.log',execution:3}];
const downloadChoices=[{path:'reports/a.txt',execution:0,size:1},{path:'build/b.zip',execution:1,size:1024},{path:'build/c.apk',execution:2,size:null}];
function node(value=''){return {value,disabled:false,textContent:'',hidden:false,events:{},visible:[],addEventListener(name,f){this.events[name]=f;},fire(name){this.events[name]?.();}};}
function fixture({q='',format='all',busy=false,transfer=false,pending=false,hidden=false,language='en'}={}){
 const artifactSearch=node(q),artifactFormatSelect=node(format),artifactClear=node(),artifactCount=node(),jobArtifacts=node('2'),downloadSelect=node('2');
 const extra=new Map(),calls=[],t=language==='ru'?x=>dictionaries.get(x)??x:x=>x;
 const document={createElement:()=>node(),getElementById:id=>{if(!extra.has(id))extra.set(id,node());return extra.get(id);}};
 const predicate=(item,query,kind)=>{
   const ext=item.path.split('.').at(-1),type=['txt','log'].includes(ext)?'text':ext==='zip'?'archive':ext==='apk'?'android':'other';
   return item.path.toLowerCase().includes(query.slice(0,160).trim().toLowerCase())&&(kind==='all'||kind===type);
 };
 // Inert downstream existing-function fixtures. The actual UI filter/reset/status
 // block is executed; no provider, report contents, browser or transfer is loaded.
 const artifactFilter=node();artifactFilter.hidden=hidden;
 const fx={artifactFilter,artifactSearch,artifactFormatSelect,artifactClear,artifactCount,jobArtifacts,downloadSelect,
   artifactChoices:structuredClone(artifactChoices),downloadChoices:structuredClone(downloadChoices),jobBusy:busy,jobTransfer:transfer?{}:null,nativePending:pending?{}:null,
   nativeConfirm:node(),stepChoices:[{}],document,uiT:t,uiFormat:(n,f)=>{n.textContent=f(t);},clearArtifactPreview:()=>calls.push({kind:'clear-preview'}),
   renderFilteredArtifacts:(select,choices,query,kind,label,create)=>{
      const matches=choices.map((x,index)=>({x,index})).filter(row=>predicate(row.x,query,kind));
      const original=select.value;select.visible=matches.map(row=>({id:String(row.index),label:label(row.x)}));
      select.value=matches.some(row=>String(row.index)===original)?original:matches.length?String(matches[0].index):'';
      calls.push({kind:'render',query,format:kind,indices:matches.map(row=>row.index),select:select===jobArtifacts?'catalog':'descriptor'});return matches.length;
   },
   syncArtifactDownload:()=>calls.push({kind:'sync'}),updateArtifactMeta:()=>calls.push({kind:'metadata'}),
   selectedArtifact:()=>fx.artifactChoices[Number(jobArtifacts.value)],diagnosticArtifactPath:()=>false,
   selectedDownload:()=>undefined,updateArtifactPager:blocked=>calls.push({kind:'pager',blocked}),
   artifactSelection:()=>undefined,sameArtifact:()=>false};
 const vars=Object.keys(fx).join(',');
 const fn=new Function('fx','let {'+vars+'}=fx;'+ui.slice(a,b)+ui.slice(c,d)+';return {refreshArtifactFilter,jobControls};');
 const methods=fn(fx);
 return {...fx,...methods,calls,extra};
}
test('existing ordinary filter refresh sends exact query/type to both local selectors',()=>{
 const v=fixture({q:'build',format:'android'});v.refreshArtifactFilter();
 assert.deepEqual(v.calls.filter(x=>x.kind==='render'),[
  {kind:'render',query:'build',format:'android',indices:[2],select:'catalog'},
  {kind:'render',query:'build',format:'android',indices:[2],select:'descriptor'}]);
 assert.equal(v.jobArtifacts.value,'2');assert.equal(v.downloadSelect.value,'2');
 assert.equal(v.calls.filter(x=>x.kind==='sync').length,1);assert.equal(v.calls.filter(x=>x.kind==='metadata').length,1);
});
test('page-local empty and positive results include observed descriptor metadata, not available downloads',()=>{
 const v=fixture({q:'build',format:'android'});v.refreshArtifactFilter();
 assert.equal(v.artifactCount.textContent,'Matching artifacts on this page: 1/4 · Download descriptors on this page (access not checked): 1/3');
 const w=fixture({q:'missing',format:'all'});w.refreshArtifactFilter();
 assert.equal(w.artifactCount.textContent,'No matching artifacts on this page: 0/4 · Download descriptors on this page (access not checked): 0/3');
 assert.ok(!v.artifactCount.textContent.includes('Available downloads'));
});
test('page navigation gives explicit loaded-page scope and clear button is local type=button',()=>{
 assert.match(ui,/<button id="job-artifact-clear" type="button" disabled>Clear filters<\/button>/);
 const pager=ui.slice(ui.indexOf('<div id="job-artifact-pagination"'),ui.indexOf('<p class="small">Only validated paths',ui.indexOf('<div id="job-artifact-pagination"')));
 assert.ok(pager.includes('Search applies to the loaded page only. Use Next or Previous to view other pages.'));
});
test('one clear action resets both fields and reuses existing single local refresh; default clear is inert',()=>{
 const v=fixture({q:'build',format:'android'});v.refreshArtifactFilter();v.calls.length=0;
 assert.equal(v.artifactClear.disabled,false);assert.ok(v.artifactClear.events.click,'clear event is missing');
 v.artifactClear.fire('click');
 assert.equal(v.artifactSearch.value,'');assert.equal(v.artifactFormatSelect.value,'all');assert.equal(v.artifactClear.disabled,true);
 assert.equal(v.calls.filter(x=>x.kind==='clear-preview').length,1);
 assert.deepEqual(v.calls.filter(x=>x.kind==='render').map(x=>[x.query,x.format,x.indices]),[['','all',[0,1,2,3]],['','all',[0,1,2]]]);
 assert.equal(v.jobArtifacts.value,'2');assert.equal(v.downloadSelect.value,'2');
 v.calls.length=0;v.artifactClear.fire('click');assert.deepEqual(v.calls,[]);
});
test('clear is disabled during existing busy/transfer/pending/hidden conditions and stale clicks do nothing',()=>{
 for(const state of [{busy:true},{transfer:true},{pending:true},{hidden:true}]){
  const v=fixture({q:'build',format:'android',...state});
  v.jobControls(!!state.busy);v.calls.length=0;
  assert.equal(v.artifactClear.disabled,true);
  assert.ok(v.artifactClear.events.click);v.artifactClear.fire('click');
  assert.deepEqual([v.artifactSearch.value,v.artifactFormatSelect.value],['build','android']);
  assert.deepEqual(v.calls,[]);
 }
});
test('Russian page scope, descriptor labels and button use localization dictionary',()=>{
 const v=fixture({q:'missing',format:'all',language:'ru'});v.refreshArtifactFilter();
 assert.equal(v.artifactCount.textContent,'На этой странице нет подходящих артефактов: 0/4 · Описания загрузок на странице (доступ не проверен): 0/3');
 assert.equal(dictionaries.get('Clear filters'),'Очистить фильтры');
});
test('local filter matrix 35 query/type combinations keeps exact source indices and single clear refresh',()=>{
 let checked=0;
 for(const q of ['','build','a','LOGS','missing',' .zip ','   '])
  for(const format of ['all','text','archive','android','other']){
   const v=fixture({q,format});const before=JSON.stringify([v.artifactChoices,v.downloadChoices]);v.refreshArtifactFilter();
   const previous=v.calls.filter(x=>x.kind==='render');assert.equal(previous.length,2);
   assert.deepEqual(previous.map(x=>[x.query,x.format]),[[q,format],[q,format]]);
   const catalog=previous[0].indices.length,descriptors=previous[1].indices.length;
   assert.equal(v.artifactCount.textContent,(catalog?'Matching artifacts on this page':'No matching artifacts on this page')+': '+catalog+'/4 · Download descriptors on this page (access not checked): '+descriptors+'/3');
   assert.equal(v.artifactClear.disabled,q===''&&format==='all');
   v.calls.length=0;v.artifactClear.fire('click');
   if(q===''&&format==='all')assert.equal(v.calls.length,0);
   else{
    assert.equal(v.calls.filter(x=>x.kind==='clear-preview').length,1);
    assert.equal(v.calls.filter(x=>x.kind==='render').length,2);
    assert.deepEqual(v.calls.filter(x=>x.kind==='render').map(x=>x.indices),[[0,1,2,3],[0,1,2]]);
   }
   assert.equal(JSON.stringify([v.artifactChoices,v.downloadChoices]),before);checked++;
  }
 assert.equal(checked,35);
});
