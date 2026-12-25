import {describe,it,expect} from "vitest";
import {combinedWrangler,stripLegacyEventDefaults,stripOwnerRelayControl} from "../scripts/stage-combined-template.mjs";
import {readFileSync} from "node:fs";
describe("interactive Combined installer",()=>{
 it("binds both isolated SQLite stores and omits cron and production Worker identifiers",()=>{
  const text=combinedWrangler("my-bridge-pilot","9876543210","9876543211");
  expect(text).toContain('main = "src/index.ts"');expect(text).toContain('name = "SETUP_STORE"');expect(text).toContain('name = "EVENT_STORE"');
  expect(text).toContain('new_sqlite_classes = ["BuildEventStore", "SetupConfigurationStore"]');expect(text).toContain('namespace_id = "9876543211"');
  expect(text).not.toContain("[triggers]");expect(text).not.toContain("znect699");expect(text).toContain("enabled = false");
 });
 it("refuses shared production names and invalid or reused namespaces",()=>{
  for(const [name,r,p] of [["znect-ci-bridge","1","2"],["znect-ci-bridge-standard","1","2"],["my-bridge","1","1"],["my-bridge","0","2"],["bad\\nname","1","2"]])expect(()=>combinedWrangler(name,r,p)).toThrow();
 });
});

describe("template event defaults",()=>{
 const source=readFileSync(new URL("../src/events.ts",import.meta.url),"utf8");
 it("strips both legacy defaults while retaining the source handlers",()=>{
  const output=stripLegacyEventDefaults(source);
  expect(output).toContain("const DEFAULT_WEBHOOK_PROJECT_SLUGS = new Set<string>();");
  expect(output).toContain("const DEFAULT_PROJECT_SLUGS = new Set<string>();");
  expect(output).not.toContain("Znect-god/znect-forge");
  expect(output).toContain("registeredCircleCiSlug(project.slug, acceptedProjectSlugs)");
 });
 it("rejects missing, duplicate or residual default identities",()=>{
  for(const invalid of [source.replace("const DEFAULT_WEBHOOK_PROJECT_SLUGS","const OTHER_DEFAULT"),source.replace("const DEFAULT_PROJECT_SLUGS","const OTHER_STORAGE"),source+"\n"+source,source+"\n// Znect-god/znect-forge"])expect(()=>stripLegacyEventDefaults(invalid)).toThrow(/Cannot remove legacy default project safely/);
 });
});

describe("template owner relay isolation",()=>{
 const source=readFileSync(new URL("../src/events.ts",import.meta.url),"utf8");
 it("removes the private enrollment actor from interactive and public event-store packages",()=>{
  const output=stripOwnerRelayControl(source);
  expect(output).not.toContain("OWNER_RELAY_CONTROL_ORIGIN");
  expect(output).not.toContain("ownerRelayControlName");
  expect(output).not.toContain("dispatchOwnerRelayControl");
  for(const name of ["ZNECT_RELAY_ENROLLMENT","ZNECT_RELAY_POLICY","ZNECT_PRIVATE_RELAY_ENABLED","ZNECT_PRIVATE_RELAY_GITHUB_TOKEN","ZNECT_RELAY_ENROLLED_ARTIFACT","DurableObjectNamespace"])expect(output).not.toContain(name);
  expect(output).toContain("ZNECT_PROJECT_REGISTRY");
  expect(output).not.toContain("owner-relay-control-storage.mjs");
  expect(output).toContain('if(url.origin==="https://owner-relay-control")return new Response("Not found",{status:404});');
  expect(output).toContain('if (request.method === "POST" && url.pathname === "/append")');
  expect(output).toContain("normalizeCircleCiWebhook");
 });
 it("fails closed if the owner-only import or exact route block drifts",()=>{
  for(const invalid of [source.replace("ownerRelayControlName", "renamedOwnerRelayControlName"),source.replace("dispatchOwnerRelayControl(request", "otherDispatch(request"),source.replace("ZNECT_RELAY_ENROLLMENT_ENABLED","RENAMED_ENROLLMENT_FLAG"),source+"\n"+source])
   expect(()=>stripOwnerRelayControl(invalid)).toThrow(/Cannot remove owner relay control safely/);
 });
});
