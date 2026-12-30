import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/ui.ts',import.meta.url),'utf8');
const prefs=readFileSync(new URL('../src/ui-preferences.ts',import.meta.url),'utf8');
const start=source.indexOf('      jobOutput.textContent=JSON.stringify(data,null,2);');
const end=source.indexOf('    }catch(error)',start);
const helper=source.indexOf('  function jobTextReceipt(');
const helperEnd=source.indexOf('  async function loadJob(',helper);
assert.ok(start>=0&&end>start);
const code=(helper>=0?source.slice(helper,helperEnd):'')+source.slice(start,end);
const dictionary=new Map();
for(const line of prefs.split('\n')){
 const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);
 if(m)dictionary.set(JSON.parse(m[1]),JSON.parse(m[2]));
}
// Isolated existing post-response UI projection; no request, session or real data.
function view(operation,data,language='en',artifactPage=null){
 const jobOutput={textContent:'old'},jobStatus={textContent:'old'},t=language==='ru'?x=>dictionary.get(x)??x:x=>x;
 const fn=new Function('data','operation','artifactPage','jobOutput','jobStatus','uiSet','uiFormat','artifactReadPreview',code+'\nreturn artifactReadPreview;');
 const preview=fn(data,operation,artifactPage,jobOutput,jobStatus,(node,key)=>{node.textContent=t(key);},(node,format)=>{node.textContent=format(t);},false);
 return {output:jobOutput.textContent,status:jobStatus.textContent,artifactReadPreview:preview};
}
const operations={logs:['output','Log text'],tests:['results','Test report text'],artifact:['content','Artifact text']};
const partial='Partial response — some data may be missing.';
const complete='Provider-original completeness not independently verified.';
function expected(kind,value,part=false){
 const label=(part?partial+' · ':'')+kind+': ';
 if(typeof value!=='string')return label+'No text field returned; response metadata displayed. · '+complete;
 const state=value.length?'Returned text displayed':'The returned text is empty; no conclusion about provider records.';
 return label+state+' · Displayed text (UTF-8 bytes): '+new TextEncoder().encode(value).length+' · '+complete;
}
test('existing details and artifact inventory statuses remain exactly the same',()=>{
 const data={job:{name:'fixture'}};
 assert.deepEqual(view('details',data),{output:JSON.stringify(data,null,2),status:'Job data loaded.',artifactReadPreview:false});
 assert.equal(view('artifacts',data,'en',{provider_pagination_verified:false}).status,partial);
 assert.equal(view('details',{network_budget:{limit_reached:true}}).status,partial);
});
test('actual returned diagnostic text is visible and byte count is not provider completeness',()=>{
 for(const [operation,[field,kind]] of Object.entries(operations)){
  const value='Line 1\nПривет😀',data={[field]:value,format:'fixture'};
  assert.deepEqual(view(operation,data),{output:value,status:expected(kind,value),artifactReadPreview:operation==='artifact'});
 }
});
test('empty strings distinguish returned empty text from a successful report',()=>{
 for(const [operation,[field,kind]] of Object.entries(operations)){
  const data={[field]:''};
  assert.deepEqual(view(operation,data),{output:'',status:expected(kind,''),artifactReadPreview:operation==='artifact'});
 }
});
test('absent or nonstring text keeps raw JSON fallback but explicitly says metadata only',()=>{
 for(const [operation,[field,kind]] of Object.entries(operations)){
  for(const data of [{fixture:'meta'}, {[field]:null}, {[field]:42}, {[field]:{fixture:'metadata'}}, {[field]:['not text field']}]){
   const raw=JSON.stringify(data,null,2);
   assert.deepEqual(view(operation,data),{output:raw,status:expected(kind,data[field]),artifactReadPreview:operation==='artifact'});
   assert.equal(JSON.stringify(data,null,2),raw);
  }
 }
});
test('existing partial flags preserved and composed with precise text receipt',()=>{
 for(const [operation,[field,kind]] of Object.entries(operations))
  for(const flag of [{truncated:true},{response_truncated:true},{network_budget:{upstream_rate_limited:true}},{network_budget:{limit_reached:true}}])
   for(const value of ['payload','',null]){
    const data={...flag,[field]:value};
    assert.equal(view(operation,data).status,expected(kind,value,true));
    assert.equal(view(operation,data).output,typeof value==='string'?value:JSON.stringify(data,null,2));
   }
});
test('Russian precise receipt localization',()=>{
 const e=view('tests',{results:''},'ru');
 assert.equal(e.status,'Текст отчёта тестов: Возвращён пустой текст; выводы о записях провайдера делать нельзя. · Показанный текст (байты UTF-8): 0 · Полнота исходных данных провайдера независимо не подтверждена.');
 assert.equal(view('logs',{other:'meta'},'ru').status,'Текст журнала: Текстовое поле не возвращено; показаны метаданные ответа. · Полнота исходных данных провайдера независимо не подтверждена.');
});
test('clearJob removes stale localized dynamic status in actual cleanup block',()=>{
 const a=source.indexOf('  function clearJob(){'),b=source.indexOf('  var exportPanel=',a);assert.ok(a>=0&&b>a);
 const jobStatus={textContent:'previous status',dataset:{uiText:'stale',uiFormat:'1'}},jobOutput={textContent:'old'};
 const jobPanel={hidden:false},jobStepCoverage={hidden:false,textContent:'old',dataset:{uiFormat:'1'}},jobSteps={replaceChildren(){}},jobArtifacts={replaceChildren(){}};
 const fn=new Function('document','jobStatus','jobOutput','jobPanel','jobStepCoverage','jobSteps','jobArtifacts',
 'let jobEpoch=0,jobTransfer=null,activeJob="fixture",stepChoices=[];function resetArtifactFilter(){}function resetDownloads(){}function jobControls(){}'+source.slice(a,b)+';clearJob();');
 fn({getElementById(id){assert.equal(id,'job-name');return {textContent:'',dataset:{}};}},jobStatus,jobOutput,jobPanel,jobStepCoverage,jobSteps,jobArtifacts);
 assert.equal(jobStatus.textContent,'');assert.equal(jobOutput.textContent,'');assert.equal(jobPanel.hidden,true);
 assert.equal(jobStatus.dataset.uiText,undefined);assert.equal(jobStatus.dataset.uiFormat,undefined);
});
test('180 local projection cases preserve exact raw output, operation and no mutation',()=>{
 let checked=0;
 for(const [operation,[field,kind]] of Object.entries(operations))
  for(const value of [undefined,null,0,{},[], '', 'x', 'a\nb\n','é😀🧪','\ud800','\udfff','Ж'.repeat(10000)])
   for(const flags of [{},{truncated:true},{response_truncated:true},{network_budget:{upstream_rate_limited:true}},{network_budget:{limit_reached:true}}]){
    const data={fixture:'meta',...flags};if(value!==undefined)data[field]=value;
    const raw=JSON.stringify(data,null,2),v=view(operation,data);
    assert.equal(v.status,expected(kind,value,Object.keys(flags).length>0));
    assert.equal(v.output,typeof value==='string'?value:raw);
    assert.equal(v.artifactReadPreview,operation==='artifact');assert.equal(JSON.stringify(data,null,2),raw);
    checked++;
   }
 assert.equal(checked,180);
});
