import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { parseProjectRegistry, readConfigText } from "../src/registry";
const html=readFileSync(new URL("../documentation/SETUP_WIZARD.html",import.meta.url),"utf8");
const core=html.match(/<script id="setup-core">([\s\S]*?)<\/script>/)?.[1];
if(!core) throw Error("Setup core missing");
type Row={id:string;name:string;repository:string;projectSlug:string;connectionId:string};
const setup=runInNewContext(core+"\nSetup",{TextEncoder}) as {generate:(rows:Row[])=>{json:string;variables:Record<string,string>}};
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
