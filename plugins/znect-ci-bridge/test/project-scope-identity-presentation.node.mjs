import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const web=read("ui.ts"),mcp=read("mcp-panel.ts"),prefs=read("ui-preferences.ts");
function section(s,a,b){const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert.ok(x>=0&&y>x,a);return s.slice(x,y);}
const shared=section(prefs,"export const PROJECT_CENTER_HELPER=String.raw\x60","\x60;").split("\x60")[1];
const centerRows=new Function(shared+";return centerRows;")();
const dictionary=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dictionary.set(JSON.parse(m[1]),JSON.parse(m[2]));}
function node(tag,cls="",text=""){return {tag,tagName:tag.toUpperCase(),className:cls,textContent:String(text??""),id:"",value:"",hidden:false,disabled:false,selectedIndex:0,children:[],events:{},dataset:{},attributes:{},
 get options(){return this.children;},
 appendChild(item){this.children.push(item);item.parentNode=this;return item;},append(...items){for(const item of items)this.appendChild(item);},
 replaceChildren(...items){this.children=[];this.append(...items);},setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,f){this.events[k]=f;},fire(k){this.events[k]?.();}};}
const flat=n=>[n,...n.children.flatMap(flat)];
function optionList(mode,projects){
 const select=node("select");
 if(mode==="web"){
  const code=section(web,"      projectSelect.replaceChildren();\n      registeredProjects.forEach", "      var githubCatalog");
  new Function("projectSelect","registeredProjects","element",shared+"\n"+code)(select,projects,(tag,c,t)=>node(tag,c,t));
 }else{
  const code=section(mcp,'      projects.forEach(function(p){var option=element("option",','if(preferredScope&&projects.some');
  new Function("project","projects","element",shared+"\n"+code)(select,projects,(tag,t)=>node(tag,"",t));
 }
 return select;
}
function centerView(mode,projects,lang="en"){
 const items=centerRows(projects,true),nodes=new Map(),formats=new Map();let language=lang;
 const get=id=>{if(!nodes.has(id))nodes.set(id,node("div"));return nodes.get(id);};
 const t=k=>language==="ru"?dictionary.get(k)??k:k;
 const uiFormat=(n,f)=>{formats.set(n,f);n.textContent=f(t);return n;};
 const uiElement=(tag,c,k)=>uiFormat(node(tag,c),tr=>tr(k));
 const forbidden=()=>{throw Error("actual navigation is outside local test");};
 const v={rows:items,pages:1,count:items.length};
 if(mode==="web"){
  const code=section(web,"  function renderCenter(){","  async function checkCenter(){");
  new Function("centerView","centerNode","centerPage","centerBusy","verifiedAccess","uiFormat","uiElement","formatted","element","centerObservations","openCenterScope",code+"\nrenderCenter();")(
   ()=>v,get,0,false,true,uiFormat,uiElement,(tag,c,f)=>uiFormat(node(tag,c),f),(tag,c,t)=>node(tag,c,t),new Map(),forbidden);
 }else{
  const code=section(mcp,"  function renderCatalog(){","  function checkCatalog(){");
  const window={bridgeSetUiFormat:uiFormat,bridgeSetUiText:(n,k)=>uiFormat(n,tr=>tr(k))};
  new Function("catalogView","get","catalogControls","active","catalogPage","window","element","catalogObservations","openCatalog",code+"\nrenderCatalog();")(
   ()=>v,get,()=>{},null,0,window,(tag,t)=>node(tag,"",t),new Map(),forbidden);
 }
 const list=get(mode==="web"?"rows":"mcp-center-rows");
 return {items,cards:list.children,changeLanguage(next){language=next;for(const [x,f] of formats)x.textContent=f(t);}};
}
function scopeView(mode,select,connection="shared-conn"){
 const nodes=new Map(),pref=node("div"),panel=node("section"),conn=node("select");const roots=[pref];
 pref.after=x=>roots.push(x);panel.id=mode==="web"?"runs-panel":"mcp-runs-panel";
 select.id=mode==="web"?"project":"mcp-project";conn.id=mode==="web"?"connection":"mcp-connection";conn.value=connection;
 select.selectedIndex=0;select.value=select.options[0].value;
 for(const n of [panel,select,conn])nodes.set(n.id,n);
 const get=id=>nodes.get(id)??roots.flatMap(flat).find(n=>n.id===id)??null;
 const document={getElementById:get,querySelector:s=>s===".ui-preferences"?pref:null,createElement:t=>node(t)};
 const observers=[];class MutationObserver{constructor(fn){this.fn=fn;}observe(n){observers.push([n,this.fn]);}}
 const window={bridgeSetUiText:(n,k)=>n.textContent=k,addEventListener(){}};
 const code=section(prefs," // Reflect existing authenticated catalog selections"," // Local output tools only operate");
 new Function("document","MutationObserver","window",code)(document,MutationObserver,window);
 const scope=()=>get("workspace-scope-list").children.map(n=>n.textContent);
 return {scope,select(i){select.selectedIndex=i;select.value=select.options[i].value;select.fire("change");},panel,conn,mutate(n){for(const [x,f] of observers)if(x===n)f();}};
}
function project(id,name,connection="shared-conn",provider="circleci"){return {id,name,connections:[{id:connection,provider}]};}
const duplicates=[project("alpha-project","Same title"),project("beta-project","Same title")];
const expected=["alpha-project · Same title","beta-project · Same title"];
const modes=["web","mcp"];
test("distinct exact project IDs disambiguate valid identical display names in native selectors",()=>{
 for(const mode of modes){const select=optionList(mode,duplicates);assert.deepEqual(select.children.map(n=>n.textContent),expected);assert.deepEqual(select.children.map(n=>n.value),duplicates.map(p=>p.id));}
});
test("selector ID remains complete even with maximum long name, and no-name or same-name fallback",()=>{
 const id="a".repeat(63),projects=[project(id,"Ж".repeat(160)),project("self-name","self-name"),project("only-id","")];
 for(const mode of modes){const select=optionList(mode,projects);assert.equal(select.children[0].textContent,id+" · "+"Ж".repeat(160));
  assert.equal(select.children[1].textContent,"self-name");assert.equal(select.children[2].textContent,"only-id");assert.deepEqual(select.children.map(n=>n.value),projects.map(p=>p.id));}
});
test("project center cards retain name/provider/connection and add exact project ID, not guessed labels",()=>{
 const projects=[...duplicates,project("github-project","Same title","shared-conn","github-actions")];
 for(const mode of modes){const v=centerView(mode,projects);assert.equal(v.items.length,3);assert.equal(v.cards.length,3);
  for(let i=0;i<3;i++){const all=flat(v.cards[i]).map(n=>n.textContent);
   assert.ok(all.includes(projects[i].name));assert.ok(all.includes(projects[i].connections[0].provider+" · shared-conn"));
   assert.ok(all.includes("Project ID: "+projects[i].id));assert.ok(all.includes("Open project"));
  }
 }
});
test("switch between identical display-name/connection scopes updates actual shared strip",()=>{
 for(const mode of modes){const v=scopeView(mode,optionList(mode,duplicates));const first=v.scope();assert.equal(first.length,1);assert.ok(first[0].includes("alpha-project"));assert.ok(first[0].includes("shared-conn"));
  v.select(1);const second=v.scope();assert.ok(second[0].includes("beta-project"));assert.notDeepEqual(second,first);assert.ok(!second[0].includes("alpha-project"));
  v.select(0);assert.deepEqual(v.scope(),first);
 }
});
test("scope-strip name truncation does not truncate the exact ID; existing hide/connection update unchanged",()=>{
 const id="z".repeat(63),projects=[project(id,"Q".repeat(160)),project("other-project","Q".repeat(160))];
 for(const mode of modes){const v=scopeView(mode,optionList(mode,projects));assert.ok(v.scope()[0].includes(id+" · "+"Q".repeat(160)));assert.ok(v.scope()[0].includes("shared-conn"));
  v.conn.value="new-connection";v.conn.fire("change");assert.ok(v.scope()[0].includes("new-connection"));assert.ok(v.scope()[0].includes(id));
  v.panel.hidden=true;v.mutate(v.panel);assert.deepEqual(v.scope(),[]);
 }
});
test("RU/EN project-ID labels update without changing IDs, names, order or provider values",()=>{
 for(const mode of modes){const v=centerView(mode,duplicates);v.changeLanguage("ru");
  for(let i=0;i<2;i++){const text=flat(v.cards[i]).map(n=>n.textContent);assert.ok(text.includes("ID проекта: "+duplicates[i].id));assert.ok(text.includes("Same title"));assert.ok(text.includes("circleci · shared-conn"));}
  v.changeLanguage("en");assert.ok(flat(v.cards[0]).some(n=>n.textContent==="Project ID: alpha-project"));
 }
});
test("200 actual distinct project labels and catalog rows preserve every existing scope value and order",()=>{
 const projects=Array.from({length:200},(_,i)=>project("project-"+i,"identical name","shared"));
 for(const mode of modes){const select=optionList(mode,projects),v=centerView(mode,projects);
  assert.equal(new Set(select.children.map(n=>n.textContent)).size,200);assert.equal(v.cards.length,200);
  for(let i=0;i<projects.length;i++){
   assert.equal(select.children[i].value,projects[i].id);assert.equal(v.items[i].project,projects[i].id);assert.equal(v.items[i].connection,"shared");
   assert.ok(flat(v.cards[i]).some(n=>n.textContent==="Project ID: "+projects[i].id));
  }
 }
});
