import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { parseProjectRegistry, readConfigText } from "../src/registry";
const html=readFileSync(new URL("../documentation/SETUP_WIZARD.html",import.meta.url),"utf8");
const core=html.match(/<script id="setup-core">([\s\S]*?)<\/script>/)?.[1];
if(!core) throw Error("Setup core missing");
type Row={id:string;name:string;repository:string;projectSlug:string;connectionId:string};
const setup=runInNewContext(core+"\nSetup",{TextEncoder}) as {generate:(rows:Row[])=>{json:string;variables:Record<string,string>};importRegistry:(raw:string)=>ReturnType<typeof parseProjectRegistry>;isDirect:(p:ReturnType<typeof parseProjectRegistry>["projects"][number])=>boolean;editRegistry:(original:ReturnType<typeof parseProjectRegistry>,edits:Row[],additions:Row[],removals:string[])=>{json:string;variables:Record<string,string>;changes:{added:string[];edited:string[];removed:string[]}}};
const row=(i=1):Row=>({id:"project-"+i,name:"Проект "+i,repository:"example/app-"+i,projectSlug:"gh/example/app-"+i,connectionId:"circleci"});
describe("offline setup wizard",()=>{
  it("generates runtime-valid projects without credentials",()=>{
    const result=setup.generate([row(),row(2)]);
    expect(parseProjectRegistry(result.json).projects).toHaveLength(2);
    expect(readConfigText(result.variables,"ZNECT_PROJECT_REGISTRY")).toBe(result.json);
    expect(Object.keys(result.variables)).toEqual(["ZNECT_PROJECT_REGISTRY"]);
  });
  it("preserves opaque provider slugs",()=>{
    const r={...row(),projectSlug:"circleci/opaque-org/opaque-project"};
    expect(parseProjectRegistry(setup.generate([r]).json).projects[0].connections[0].projectSlug).toBe(r.projectSlug);
  });
  it("rejects duplicate IDs, duplicate slugs, invalid paths and empty input",()=>{
    for(const rows of [[],[row(),row()],[row(),{...row(2),projectSlug:row().projectSlug}],[{...row(),projectSlug:"gh/example/.."}],[{...row(),id:"x"}],[{...row(),repository:"https://github.com/x/y"}]])expect(()=>setup.generate(rows)).toThrow();
  });
  it("splits UTF-8 fragments without corrupting Unicode",()=>{
    const result=setup.generate(Array.from({length:70},(_,i)=>({...row(i),name:"Я😀".repeat(30)})));
    expect(result.variables.ZNECT_PROJECT_REGISTRY).toMatch(/^@parts:/);
    for(const [key,value] of Object.entries(result.variables))if(key.includes("_PART_"))expect(new TextEncoder().encode(value).length).toBeLessThanOrEqual(4096);
    expect(readConfigText(result.variables,"ZNECT_PROJECT_REGISTRY")).toBe(result.json);
    expect(parseProjectRegistry(result.json).projects).toHaveLength(70);
  });
  it("rejects over-limit project count and byte size",()=>{
    expect(()=>setup.generate(Array.from({length:201},(_,i)=>row(i)))).toThrow();
    expect(()=>setup.generate(Array.from({length:200},(_,i)=>({...row(i),name:"Я".repeat(160)})))).toThrow();
  });
});

describe("safe registry editing",()=>{
  const direct=()=>setup.importRegistry(setup.generate([row(1),row(2)]).json);
  it("adds and edits without removing untouched projects",()=>{
    const original=direct();
    const result=setup.editRegistry(original,[{...row(1),name:"Renamed"}],[row(3)],[]);
    const updated=parseProjectRegistry(result.json);
    expect(updated.projects.map(p=>p.id)).toEqual(["project-1","project-2","project-3"]);
    expect(updated.projects[1]).toEqual(original.projects[1]);
    expect(original.projects[0].name).toBe("Проект 1");
    expect(result.changes.edited).toEqual(["project-1"]);
    expect(result.changes.added).toEqual(["project-3"]);
  });
  it("deletes only explicit direct IDs and does not permit identity reuse",()=>{
    const original=direct();
    expect(parseProjectRegistry(setup.editRegistry(original,[],[],["project-1"]).json).projects.map(p=>p.id)).toEqual(["project-2"]);
    expect(()=>setup.editRegistry(original,[],[row(1)],["project-1"])).toThrow();
    expect(()=>setup.editRegistry(original,[{...row(1),connectionId:"new-id"}],[],[])).toThrow();
    expect(()=>setup.editRegistry(original,[],[],["unknown"])).toThrow();
  });
  it("preserves complex entries with components and multiple connections",()=>{
    const original=direct();
    const p=original.projects[0];
    p.components=[{id:"app-component",name:"App",repository:p.repositories[0].fullName,pathPrefix:"src/"}];
    p.repositories[0].componentId="app-component";
    p.connections.push({id:"second",provider:"circleci",projectSlug:"circleci/opaque-org/opaque-project"});
    const imported=setup.importRegistry(JSON.stringify(original));
    expect(setup.isDirect(imported.projects[0])).toBe(false);
    const result=setup.editRegistry(imported,[],[row(3)],[]);
    expect(parseProjectRegistry(result.json).projects[0]).toEqual(p);
    expect(()=>setup.editRegistry(imported,[],[],[p.id])).toThrow();
    expect(()=>setup.editRegistry(imported,[row(1)],[],[])).toThrow();
  });
  it("rejects malformed or secret-bearing imports and cross-project collisions",()=>{
    const original=direct();
    for(const raw of ["{}",JSON.stringify({...original,CIRCLECI_TOKEN:"not-a-real-secret"}),JSON.stringify({version:1,projects:[{...original.projects[0],token:"placeholder"}]}),JSON.stringify({version:1,projects:[{...original.projects[0],repositories:undefined}]})])expect(()=>setup.importRegistry(raw)).toThrow();
    expect(()=>setup.editRegistry(original,[],[{...row(3),projectSlug:row(2).projectSlug}],[])).toThrow();
  });
});
