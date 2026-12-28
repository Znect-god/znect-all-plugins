import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/ui-preferences.ts',import.meta.url),'utf8');
const a=source.indexOf(' // Local output tools only operate on the bounded, already-rendered text.'),b=source.indexOf(' applyLanguage();applyTheme();',a);
assert.ok(a>=0&&b>a);
const block=source.slice(a,b),dictionary=new Map();
for(const line of source.split('\n')){
 const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dictionary.set(JSON.parse(m[1]),JSON.parse(m[2]));
}
function fixture(text='',language='en'){
 const roots=[],formats=new WeakMap(),pagehide=[],observers=[];
 function node(tag){return {tag,id:'',className:'',type:'',value:'',textContent:'',hidden:false,disabled:false,open:false,children:[],parentElement:null,events:{},dataset:{},attributes:{},
  append(...items){for(const item of items)this.appendChild(item);},appendChild(item){item.parentElement=this;this.children.push(item);return item;},replaceChildren(...items){for(const old of this.children)old.parentElement=null;this.children=[];this.value="";for(const item of items)this.appendChild(item);},before(item){roots.push(item);item.parentElement=this.parentElement;},
  setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,f){this.events[k]=f;},fire(k){this.events[k]?.();},
  closest(q){if(q==='#job-panel')return this.parentElement?.id==='job-panel'?this.parentElement:null;if(q==='[hidden]')return this.hidden||this.parentElement?.hidden?{}:null;return null;}
 };}
 const panel=node('section');panel.id='job-panel';roots.push(panel);
 const ids=['job-output','mcp-job-output','gha-output'];
 for(const id of ids){const n=node('pre');n.id=id;n.textContent=text;if(id==='job-output')panel.appendChild(n);else{const p=node('section');roots.push(p);p.appendChild(n);}}
 const get=id=>{function find(n){if(n.id===id)return n;for(const c of n.children){const found=find(c);if(found)return found;}}for(const root of roots){const n=find(root);if(n)return n;}return null;};
 const document={getElementById:get,createElement:node};
 const tr=key=>language==='ru'?dictionary.get(key)??key:key;
 const window={bridgeSetUiText(n,k){delete n.dataset.uiFormat;n.dataset.uiText=k;formats.delete(n);n.textContent=tr(k);},
  bridgeSetUiFormat(n,f){delete n.dataset.uiText;n.dataset.uiFormat='1';formats.set(n,f);n.textContent=f(tr);},
  addEventListener(name,f){if(name==='pagehide')pagehide.push(f);}};
 class MutationObserver{constructor(callback){this.callback=callback;}observe(target,options){observers.push({target,options,callback:this.callback});}}
 // Executes only the existing local output tools block. No real DOM/network/provider;
 // the existing copy callback is never invoked.
 new Function('MutationObserver','document','window','formats',block)(MutationObserver,document,window,formats);
 const output=get('job-output'),lineInput=get('job-output-line-number'),lineShow=get('job-output-line-show');
 const status=get('job-output-line-status'),result=get('job-output-line-window'),details=get('job-output-line-navigation');
 function inspect(value){assert.ok(lineInput&&lineShow);lineInput.value=value;lineInput.fire('input');lineShow.fire('click');}
 function mutate(target){for(const o of observers)if(o.target===target)o.callback();}
 return {get,output,panel,lineInput,lineShow,status,result,details,inspect,mutate,hide:()=>pagehide.forEach(f=>f()),formats};
}
const sample=Array.from({length:30},(_,i)=>'line '+(i+1)).join('\n');
test('existing search/copy controls work unchanged for already displayed text',()=>{
 const v=fixture(sample),s=v.get('job-output-search'),copy=v.get('job-output-copy');
 assert.ok(s&&copy);assert.equal(copy.disabled,false);
 s.value='line 20';s.fire('input');
 assert.equal(v.get('job-output-search-status').textContent,'Matching lines: 1');
 assert.equal(v.get('job-output-matches').textContent,'20: line 20');
 assert.equal(v.output.textContent,sample);
 assert.ok(v.get('mcp-job-output-copy')&&v.get('gha-output-copy'));
});
test('optional native disclosure appears only for Web job-output; explicit click and local coordinates',()=>{
 const v=fixture(sample);
 assert.ok(v.details&&v.lineInput&&v.lineShow);assert.equal(v.details.tag,'details');assert.equal(v.details.open,false);
 assert.equal(v.lineShow.type,'button');assert.equal(v.lineInput.maxLength,6);
 assert.equal(v.get('mcp-job-output-line-navigation'),null);assert.equal(v.get('gha-output-line-navigation'),null);
 v.lineInput.value='10';v.lineInput.fire('input');assert.equal(v.result.hidden,true);
 v.lineShow.fire('click');
 assert.equal(v.status.textContent,'Displayed lines: 5–15 / 30 · Selected displayed line: 10');
 assert.equal(v.result.textContent.split('\n').length,11);
 assert.equal(v.result.textContent.split('\n')[5],'> 10: line 10');assert.equal(v.result.hidden,false);
 assert.equal(v.output.textContent,sample);
});
test('first/last lines, trailing empty line and invalid/out-of-range handling',()=>{
 const v=fixture('first\nsecond\n');v.inspect('1');assert.equal(v.status.textContent,'Displayed lines: 1–3 / 3 · Selected displayed line: 1');
 assert.equal(v.result.textContent,'> 1: first\n  2: second\n  3: ');
 v.inspect('3');assert.equal(v.result.textContent,'  1: first\n  2: second\n> 3: ');
 for(const invalid of ['0','-1','1e2','1.0','03','text','6000000','']){
  v.inspect(invalid);assert.equal(v.status.textContent,'Enter a positive whole displayed line number.');assert.equal(v.result.hidden,true);
 }
 v.inspect('4');assert.equal(v.status.textContent,'Displayed line number out of range. · Displayed lines: 3');assert.ok(v.result.hidden);
});
test('local line prefix cap preserves valid supplementary pair and never exposes extra context',()=>{
 const long='x'.repeat(598)+'😀'+'y'.repeat(800);
 const v=fixture('small\n'+long+'\nlast');v.inspect('2');
 const line=v.result.textContent.split('\n')[1],payload=line.slice('> 2: '.length);
 assert.ok(payload.endsWith('…'));assert.ok(payload.length<=600);assert.equal(payload,payload.toWellFormed());
 assert.ok(!payload.includes('y'));assert.equal(v.output.textContent,'small\n'+long+'\nlast');
 const huge=fixture('x'.repeat(600001));huge.inspect('1');
 assert.equal(huge.status.textContent,'Displayed output is too large for local line navigation.');assert.ok(huge.result.hidden);
});
test('refresh, user editing, hidden parent and pagehide clear local derived context; search remains separate',()=>{
 const v=fixture(sample);v.inspect('10');
 const s=v.get('job-output-search');s.value='line 20';s.fire('input');
 v.lineInput.value='11';v.lineInput.fire('input');assert.equal(v.result.textContent,'');assert.ok(v.result.hidden);
 assert.equal(v.get('job-output-matches').textContent,'20: line 20');
 v.lineShow.fire('click');assert.ok(v.result.textContent.includes('> 11: line 11'));
 v.output.textContent='replacement\nonly';v.mutate(v.output);
 assert.equal(v.lineInput.value,'');assert.equal(v.status.textContent,'');assert.equal(v.status.dataset.uiFormat,undefined);
 assert.equal(v.result.textContent,'');assert.ok(v.result.hidden);
 v.inspect('1');assert.ok(v.result.textContent.includes('replacement'));
 v.panel.hidden=true;v.mutate(v.panel);assert.equal(v.status.textContent,'');assert.equal(v.result.textContent,'');assert.ok(v.result.hidden);
 v.inspect('1');assert.equal(v.result.textContent,'');assert.ok(v.result.hidden);
 v.panel.hidden=false;v.inspect('1');assert.ok(v.result.textContent.includes('replacement'));v.hide();
 assert.equal(v.result.textContent,'');assert.equal(v.lineInput.value,'');assert.ok(v.result.hidden);
});
test('Russian labels explicitly indicate displayed, not original provider lines',()=>{
 const v=fixture(sample,'ru');assert.ok(v.details);
 assert.equal(v.get('job-output-line-summary').textContent,'Просмотр строки показанного текста');
 assert.equal(v.lineShow.textContent,'Показать контекст строки');
 v.inspect('10');assert.equal(v.status.textContent,'Показанные строки: 5–15 / 30 · Выбранная строка показанного текста: 10');
 assert.match(v.get('job-output-line-note').textContent,/исходного журнала провайдера/);
});
test('75 bounded local windows match independent line-range reference, without raw mutation',()=>{
 let checked=0;
 for(const size of [1,2,8,11,30])
 for(const ratio of [0,.1,.25,.5,.6,.75,.9,.99,1,1,0,.4,.8,.3,.2]){
  const text=Array.from({length:size},(_,i)=>i===2?'':String(i+1)+' sample').join('\n'),v=fixture(text),target=1+Math.floor((size-1)*ratio);
  v.inspect(String(target));
  const first=Math.max(1,target-5),last=Math.min(size,target+5),all=text.split('\n');
  assert.equal(v.status.textContent,'Displayed lines: '+first+'–'+last+' / '+size+' · Selected displayed line: '+target);
  assert.equal(v.result.textContent,all.slice(first-1,last).map((line,i)=>((i+first)===target?'> ':'  ')+(i+first)+': '+line).join('\n'));
  assert.equal(v.output.textContent,text);checked++;
 }
 assert.equal(checked,75);
});
test('exact 600000-unit boundary and 600001 local lines retain bounded display',()=>{
 const v=fixture('\n'.repeat(600000));v.inspect('600001');
 assert.equal(v.status.textContent,'Displayed lines: 599996–600001 / 600001 · Selected displayed line: 600001');
 assert.equal(v.result.textContent.split('\n').length,6);assert.equal(v.result.textContent.split('\n').at(-1),'> 600001: ');
 const w=fixture('x'.repeat(600000));w.inspect('1');
 assert.equal(w.status.textContent,'Displayed lines: 1–1 / 1 · Selected displayed line: 1');
 const payload=w.result.textContent.slice('> 1: '.length);assert.equal(payload.length,600);assert.ok(payload.endsWith('…'));
 const z=fixture('small\nline');z.inspect(' 2 ');assert.ok(z.result.textContent.includes('> 2: line'));
});
