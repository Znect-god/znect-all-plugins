import {describe,it,expect} from "vitest";
import {combinedWrangler} from "../scripts/stage-combined-template.mjs";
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
