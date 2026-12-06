import { describe, expect, it } from "vitest";
import {
  findCircleCiProject,
  registeredCircleCiSlug,
  findProject,
  parseProjectRegistry,
  loadProjectRegistry,
  readConfigText,
  selectProjectConnection,
  describeProjectStatus
} from "../src/registry";

const forge = {
  id: "znect-forge",
  name: "Znect Forge",
  repositories: [{ fullName: "Znect-god/znect-forge", componentId: "android-app" }],
  components: [{ id: "android-app", name: "Android application", repository: "Znect-god/znect-forge", pathPrefix: "app/" }],
  connections: [{ id: "circleci-main", provider: "circleci", projectSlug: "gh/Znect-god/znect-forge" }]
};

describe("project registry", () => {
  it("resolves only one valid registered event identity without rewriting opaque IDs", () => {
    const exact="gh/Example/Repo", opaque="circleci/AbC/DeF";
    const allowed=new Set([exact,opaque]);
    for(const slug of [exact,"github/example/repo","gh/EXAMPLE/REPO"]) expect(registeredCircleCiSlug(slug,allowed)).toBe(exact);
    expect(registeredCircleCiSlug(opaque,allowed)).toBe(opaque);
    for(const value of [null,{}, "circleci/abc/DeF","gh/Example/Other","gh/Example/..","gh/Example/Re\u0000po","gh/Example/Repo\n"," gh/Example/Repo"]) expect(registeredCircleCiSlug(value,allowed)).toBeUndefined();
    expect(registeredCircleCiSlug(exact,new Set([exact,"github/example/repo"]))).toBeUndefined();
  });
  it("supports opaque GitHub App slugs without changing their identity",()=>{
    const slug="circleci/34R3kN5RtfEE7v4sa4nWAU/4nYdoKGkb6RXn7JGt8SQtg";
    const entry={...forge,connections:[{id:"circleci-main",provider:"circleci",projectSlug:slug}]};
    const registry=parseProjectRegistry(JSON.stringify({version:1,projects:[entry]}));
    expect(findCircleCiProject(registry,slug)?.connection.projectSlug).toBe(slug);
    for(const invalid of ["circleci/../repo","circleci/a/b?token=x","circleci/a/b/c","gh/../repo"]){
      expect(()=>parseProjectRegistry(JSON.stringify({version:1,projects:[{...entry,connections:[{...entry.connections[0],projectSlug:invalid}]}]}))).toThrow(/valid projectSlug/);
    }
  });
  it("parses a multi-project registry and resolves projects and provider connections", () => {
    const registry = parseProjectRegistry(JSON.stringify({
      version: 1,
      projects: [
        forge,
        {
          id: "znect-ai",
          name: "Znect AI",
          repositories: [{ fullName: "Znect-god/znect-ai" }],
          components: [],
          connections: [{ id: "circleci-main", provider: "circleci", projectSlug: "gh/Znect-god/znect-ai" }]
        }
      ]
    }));

    expect(registry.projects).toHaveLength(2);
    expect(findProject(registry, "znect-forge")?.name).toBe("Znect Forge");
    expect(findCircleCiProject(registry, "gh/Znect-god/znect-forge")).toMatchObject({
      project: { id: "znect-forge" },
      connection: { id: "circleci-main", provider: "circleci" }
    });
    expect(findCircleCiProject(registry, "gh/Znect-god/unknown")).toBeUndefined();
  });

  it("accepts the explicitly supported GitHub OAuth and API v3 CircleCI slug aliases", () => {
    const aliasProject = {
      ...forge,
      id: "znect-ai",
      connections: [{ id: "circleci-api", provider: "circleci", projectSlug: "github/Znect-god/znect-ai" }]
    };
    const registry = parseProjectRegistry(JSON.stringify({ version: 1, projects: [aliasProject] }));
    expect(findCircleCiProject(registry, "github/Znect-god/znect-ai")).toMatchObject({
      project: { id: "znect-ai" },
      connection: { projectSlug: "github/Znect-god/znect-ai" }
    });
  });

  it("rejects duplicate project IDs and duplicate CircleCI project mappings", () => {
    expect(() => parseProjectRegistry(JSON.stringify({
      version: 1,
      projects: [forge, { ...forge, name: "Duplicate" }]
    }))).toThrow(/duplicate project ID/i);

    expect(() => parseProjectRegistry(JSON.stringify({
      version: 1,
      projects: [
        forge,
        { ...forge, id: "other-project", connections: [{ id: "circleci-other", provider: "circleci", projectSlug: "gh/Znect-god/znect-forge" }] }
      ]
    }))).toThrow(/may only be registered once/i);
  });

  it("deduplicates OAuth aliases while keeping distinct opaque identifiers case-sensitive",()=>{
    const entry=(id:string,slug:string)=>({...forge,id,connections:[{id:"circleci-main",provider:"circleci",projectSlug:slug}]});
    expect(()=>parseProjectRegistry(JSON.stringify({version:1,projects:[entry("first-project","gh/Example/Repo"),entry("second-project","github/example/repo")]}))).toThrow(/may only be registered once/i);
    const registry=parseProjectRegistry(JSON.stringify({version:1,projects:[entry("first-project","circleci/Org/Project"),entry("second-project","circleci/Org/project")]}));
    expect(findCircleCiProject(registry,"circleci/Org/Project")?.project.id).toBe("first-project");
    expect(findCircleCiProject(registry,"circleci/Org/project")?.project.id).toBe("second-project");
    expect(findCircleCiProject(registry,"circleci/org/project")).toBeUndefined();
    const classic=parseProjectRegistry(JSON.stringify({version:1,projects:[entry("first-project","gh/Example/Repo")]}));
    expect(findCircleCiProject(classic,"github/example/repo")?.project.id).toBe("first-project");
  });

  it("rejects unknown fields instead of silently accepting registry typos", () => {
    const cases = [
      { version: 1, projects: [], provider: "circleci" },
      { version: 1, projects: [{ ...forge, displayName: "typo" }] },
      { version: 1, projects: [{ ...forge, repositories: [{ fullName: "Znect-god/znect-forge", componetId: "android-app" }] }] },
      { version: 1, projects: [{ ...forge, connections: [{ id: "circleci-main", provider: "circleci", projectSlug: "gh/Znect-god/znect-forge", token: "not-allowed" }] }] }
    ];
    for (const value of cases) {
      expect(() => parseProjectRegistry(JSON.stringify(value))).toThrow(/unknown project registry field/i);
    }
  });

  it("rejects repositories assigned to unknown components", () => {
    expect(() => parseProjectRegistry(JSON.stringify({
      version: 1,
      projects: [{
        ...forge,
        repositories: [{ fullName: "Znect-god/znect-forge", componentId: "missing" }]
      }]
    }))).toThrow(/unknown component/i);
  });

  it("rejects unsafe component paths and unsupported providers", () => {
    expect(() => parseProjectRegistry(JSON.stringify({
      version: 1,
      projects: [{ ...forge, components: [{ id: "android-app", name: "App", pathPrefix: "../secrets" }] }]
    }))).toThrow(/relative safe path/i);

    expect(() => parseProjectRegistry(JSON.stringify({
      version: 1,
      projects: [{ ...forge, connections: [{ id: "jenkins", provider: "jenkins" }] }]
    }))).toThrow(/unsupported CI provider/i);
  });

  it("rejects dot segments, encoded traversal, backslashes and ambiguous component paths", () => {
    for (const pathPrefix of [
      "./app",
      "app/./src",
      "app/%2e%2e/secrets",
      "app\\\\..\\\\secrets",
      "app//src",
      "app?query",
      "app#fragment"
    ]) {
      expect(() => parseProjectRegistry(JSON.stringify({
        version: 1,
        projects: [{ ...forge, components: [{ id: "android-app", name: "App", pathPrefix }] }]
      }))).toThrow(/relative safe path/i);
    }
  });

  it("rejects malformed or oversized configuration", () => {
    expect(() => parseProjectRegistry("{")).toThrow(/valid JSON/i);
    expect(() => parseProjectRegistry(JSON.stringify({ version: 2, projects: [] }))).toThrow(/schema version/i);
    expect(() => parseProjectRegistry("x".repeat(65_537))).toThrow(/64 KiB/i);
  });
  it("allows projects without CI connections and does not inject a Forge-only default", () => {
    const registry = loadProjectRegistry();
    expect(registry.projects).toEqual([]);
    const parsed = parseProjectRegistry(JSON.stringify({
      version: 1,
      projects: [{
        id: "znect-familiar",
        name: "Znect Familiar",
        repositories: [{ fullName: "Znect-god/znect-familiar" }],
        components: [],
        connections: []
      }]
    }));
    expect(parsed.projects[0].connections).toEqual([]);
  });

  it("preserves multiple repositories and multiple provider connections in one project", () => {
    const parsed = parseProjectRegistry(JSON.stringify({
      version: 1,
      projects: [{
        id: "znect-ai",
        name: "Znect AI",
        repositories: [
          { fullName: "Znect-god/znect-ai" },
          { fullName: "Znect-god/znect-ai-tools" }
        ],
        components: [],
        connections: [
          { id: "circleci-main", provider: "circleci", projectSlug: "gh/Znect-god/znect-ai" },
          { id: "circleci-tools", provider: "circleci", projectSlug: "gh/Znect-god/znect-ai-tools" }
        ]
      }]
    }));
    expect(parsed.projects[0].repositories).toHaveLength(2);
    expect(parsed.projects[0].connections.map((connection) => connection.id))
      .toEqual(["circleci-main", "circleci-tools"]);
  });
  it("reports project registration, CI configuration, and provider availability independently", () => {
    const empty = parseProjectRegistry(JSON.stringify({
      version: 1,
      projects: [{
        id: "znect-familiar",
        name: "Znect Familiar",
        repositories: [],
        components: [],
        connections: []
      }]
    })).projects[0];
    expect(describeProjectStatus(empty)).toEqual({
      id: "znect-familiar",
      name: "Znect Familiar",
      status: "registered",
      ci_status: "not_configured",
      providers: [],
      connections: []
    });

    const configuredProject = parseProjectRegistry(JSON.stringify({ version: 1, projects: [forge] })).projects[0];
    const configured = describeProjectStatus(configuredProject);
    expect(configured.status).toBe("registered");
    expect(configured.ci_status).toBe("configured");
    expect(configured.connections).toEqual([{
      id: "circleci-main",
      provider: "circleci",
      status: "configured",
      provider_availability: "not_checked"
    }]);
  });

  it("requires explicit connection selection when a project has multiple CircleCI connections", () => {
    const parsed = parseProjectRegistry(JSON.stringify({
      version: 1,
      projects: [{
        id: "znect-ai",
        name: "Znect AI",
        repositories: [{ fullName: "Znect-god/znect-ai" }],
        components: [],
        connections: [
          { id: "circleci-main", provider: "circleci", projectSlug: "gh/Znect-god/znect-ai" },
          { id: "circleci-tools", provider: "circleci", projectSlug: "gh/Znect-god/znect-ai-tools" }
        ]
      }]
    }));
    const project = parsed.projects[0];
    expect(selectProjectConnection(project, "circleci", "circleci-tools").projectSlug)
      .toBe("gh/Znect-god/znect-ai-tools");
    expect(() => selectProjectConnection(project, "circleci"))
      .toThrow(/multiple circleci connections.*connection_id/i);
    expect(() => selectProjectConnection(project, "circleci", "missing"))
      .toThrow(/no circleci connection named missing/i);
  });

});

describe("large host configuration",()=>{
 const projects=Array.from({length:200},(_,i)=>({id:"demo-"+i,name:"Independent project "+i,
   repositories:[{fullName:"ExampleOrg/project-"+i}],components:[],
   connections:[{id:"circleci-main",provider:"circleci",projectSlug:"gh/ExampleOrg/project-"+i}]}));
 function parts(name:string,raw:string){
   const chunks=raw.match(/[\s\S]{1,4000}/g)!;
   return {[name]:"@parts:"+chunks.length,...Object.fromEntries(chunks.map((value,i)=>[name+"_PART_"+String(i+1).padStart(2,"0"),value]))};
 }
 it.each([100,200])("registers %i arbitrary projects in small fragments without code changes",(count)=>{
   const raw=JSON.stringify({version:1,projects:projects.slice(0,count)});
   expect(new TextEncoder().encode(raw).byteLength).toBeGreaterThan(5120);
   const env=parts("ZNECT_PROJECT_REGISTRY",raw);
   expect(Object.values(env).every(v=>new TextEncoder().encode(v).byteLength<=4096)).toBe(true);
   const registry=loadProjectRegistry(readConfigText(env,"ZNECT_PROJECT_REGISTRY"));
   expect(registry.projects).toHaveLength(count);
   expect(findCircleCiProject(registry,"gh/ExampleOrg/project-"+(count-1))?.project.id).toBe("demo-"+(count-1));
   expect(readConfigText({ZNECT_PROJECT_REGISTRY:raw},"ZNECT_PROJECT_REGISTRY")).toBe(raw);
 });
 it("refuses incomplete, oversized, orphan or mixed fragments",()=>{
   const base={ZNECT_PROJECT_REGISTRY:"@parts:2",ZNECT_PROJECT_REGISTRY_PART_01:"{}",ZNECT_PROJECT_REGISTRY_PART_02:" "};
   expect(readConfigText(base,"ZNECT_PROJECT_REGISTRY")).toBe("{} ");
   for(const env of [
     {...base,ZNECT_PROJECT_REGISTRY_PART_02:undefined},
     {...base,ZNECT_PROJECT_REGISTRY_PART_02:"é".repeat(3000)},
     {...base,ZNECT_PROJECT_REGISTRY_PART_03:"extra"},
     {...base,ZNECT_PROJECT_REGISTRY:undefined},
     {...base,ZNECT_PROJECT_REGISTRY:"{}"},
     {...base,ZNECT_PROJECT_REGISTRY:"@parts:17"}
   ])expect(()=>readConfigText(env,"ZNECT_PROJECT_REGISTRY")).toThrow(/configuration fragments/);
 });
 it("applies the same fragment mechanism to relay policy",()=>{
   const policy=JSON.stringify({version:1,destination:{repository:"ExampleOrg/Reports",branch:"reports"},
     routes:projects.map(x=>({id:x.id,project_id:x.id,connection_id:"circleci-main",recipe_repository:x.repositories[0].fullName,targets:["verify"],branches:["main"],branch_prefixes:[]}))});
   expect(readConfigText(parts("ZNECT_RELAY_POLICY",policy),"ZNECT_RELAY_POLICY")).toBe(policy);
 });
 it("retains cross-fragment duplicate and total project validation",()=>{
   for(const entries of [[...projects.slice(0,100),projects[0]],Array.from({length:201},(_,i)=>({id:"d-"+i,name:"Project "+i}))]){
     const env=parts("ZNECT_PROJECT_REGISTRY",JSON.stringify({version:1,projects:entries}));
     expect(()=>loadProjectRegistry(readConfigText(env,"ZNECT_PROJECT_REGISTRY"))).toThrow();
   }
 });
});
