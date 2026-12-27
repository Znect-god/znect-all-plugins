import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../src/ui-preferences.ts',import.meta.url),'utf8');
const start=source.indexOf('   function search(){');
const stop=source.indexOf('   input.addEventListener("input",search);',start);
assert.ok(start>=0&&stop>start,'exact local-search boundaries exist');
// Evaluate strictly the isolated pure displayed-output calculation and its UI projection.
// No browser, clipboard, provider, connection, authentication or runtime code is executed.
const helperStart=source.indexOf('   function displayedOutputMatchExcerpt(');
const searchCode=(helperStart>=0?source.slice(helperStart,start):'')+source.slice(start,stop);
const run=new Function('input','output','results','status','clearStatus','window','resetSearchPaging','setSearchPaging',searchCode+'\nsearch();');
function search(input,value,hidden=false){
  const results={textContent:'old',hidden:false}, status={textContent:'old'};
  run({value:input},{textContent:value,closest:()=>hidden?{}:null},results,status,()=>{status.textContent='';},{
    bridgeSetUiText:(node,text)=>{node.textContent=text;},
    bridgeSetUiFormat:(node,format)=>{node.textContent=format(x=>x);}
  },()=>{},()=>{});
  return {text:results.textContent,hidden:results.hidden,status:status.textContent};
}
function legacySnippet(line,q){
  const at=line.toLowerCase().indexOf(q.toLowerCase());
  if(at<0)return null;
  const start=Math.max(0,at-300),end=Math.min(line.length,Math.max(at+q.length+300,start+600));
  return '1: '+(start?'…':'')+line.slice(start,end)+(end<line.length?'…':'');
}
test('case-insensitive line counts and exact ordinary short projection',()=>{
  assert.deepEqual(search('warn','Info\nWARNING\nwarning twice warning\nDone'),
    {text:'2: WARNING\n3: warning twice warning',hidden:false,status:'Matching lines: 2'});
  assert.deepEqual(search('absent','present'),{text:'',hidden:true,status:'Matching lines: 0'});
});
test('distant hit after Unicode lowercase expansion remains visible',()=>{
  const line='İ'.repeat(900)+' needle '+'.'.repeat(400);
  assert.ok(line.toLowerCase().includes('needle'));
  const actual=search('needle',line);
  assert.equal(actual.status,'Matching lines: 1');
  assert.ok(actual.text.includes('needle'),actual.text);
  assert.ok(actual.text.length<=770);
});
test('hit inside lowercase expansion retains its original glyph',()=>{
  const line='a'.repeat(400)+'İ'+'.'.repeat(1000);
  const actual=search('\u0307',line);
  assert.equal(actual.status,'Matching lines: 1');
  assert.ok(actual.text.includes('İ'),actual.text);
});
test('truncated context never emits half a valid surrogate pair',()=>{
  const line='x'.repeat(100)+'😀'+'x'.repeat(299)+'target'+'x'.repeat(300)+'😀'+'x'.repeat(500);
  const actual=search('target',line);
  assert.ok(actual.text.includes('target'));
  assert.equal(actual.text,actual.text.toWellFormed());
  // Deliberately align the right boundary inside a supplementary glyph.
  const right='x'.repeat(500)+'target'+'x'.repeat(299)+'😀'+'x'.repeat(500);
  const second=search('target',right);
  assert.ok(second.text.includes('target'));
  assert.equal(second.text,second.text.toWellFormed());
});
test('preserves literal whole-line folding, including contextual Greek lowercase',()=>{
  const contextual='İ'.repeat(900)+' ΟΣ ';
  const actual=search('ος',contextual);
  assert.equal(actual.status,'Matching lines: 1');
  assert.ok(actual.text.includes('ΟΣ'),actual.text);
  assert.equal(search('οσ',contextual).status,'Matching lines: 0');
});
test('unchanged first-match/line count, first 100 results, hidden and 600000-unit bound',()=>{
  const line='warn warn',lines=Array(130).fill(line).join('\n');
  const actual=search('WARN',lines);
  assert.equal(actual.status,'Matching lines: 130 · Showing first matches: 100');
  assert.equal(actual.text.split('\n').length,100);
  assert.equal(actual.text.split('\n').at(-1),'100: warn warn');
  assert.deepEqual(search('warn',lines,true),{text:'',hidden:true,status:''});
  assert.deepEqual(search('warn',''),{text:'',hidden:true,status:''});
  assert.deepEqual(search('','warn'),{text:'',hidden:true,status:''});
  assert.equal(search('x','x'.repeat(600001)).status,'Displayed output is too large for local search.');
  assert.equal(search('x','x'.repeat(600000)).status,'Matching lines: 1');
});
test('preserves 960 ordinary BMP outputs exactly',()=>{
  let checked=0;
  for(const lead of [0,1,299,300,301,599,600,601,1200,2000])
    for(const tail of [0,1,299,300,301,599,600,750])
      for(const query of ['Needle','Нужное','Σ','123','Aß','a.b','[x]','x+y','Ä','Я','\u00e9','\u00f1']){
        const line='~'.repeat(lead)+query+'~'.repeat(tail);
        const actual=search(query,line);
        assert.equal(actual.text,legacySnippet(line,query));
        checked++;
      }
  assert.equal(checked,960);
});
test('mixed source-coordinate matrix preserves visible exact original match and valid Unicode',()=>{
  let checked=0;
  for(const expansion of [0,10,299,300,301,500,900,2000])
    for(const supplementary of [0,1,50,300,301])
      for(const suffix of [0,1,299,300,301,1000])
        for(const query of ['needle','Нужное','ΟΣ','Z😀Z']){
          const line='İ'.repeat(expansion)+'😀'.repeat(supplementary)+'~ '+query+' ~'+'😀'.repeat(suffix);
          // Greek final sigma should be found under the exact whole-string lowercasing rule.
          const actual=search(query,line);
          assert.equal(actual.status,'Matching lines: 1');
          assert.ok(actual.text.includes(query),JSON.stringify({expansion,supplementary,suffix,query,actual}));
          assert.equal(actual.text,actual.text.toWellFormed());
          assert.ok(actual.text.length<=770);
          checked++;
        }
  assert.equal(checked,960);
});
