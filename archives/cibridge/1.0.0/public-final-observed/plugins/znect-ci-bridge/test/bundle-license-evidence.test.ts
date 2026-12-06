import {describe,it,expect} from "vitest";
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
// @ts-expect-error engineering JS helper
import {classifyBundle,verifyNotices} from "../scripts/classify-bundle-licenses.mjs";
const rec=(path:string,files:any[]=[])=>({path,name:path.split("/").pop(),version:"1.0.0",installed_license:"MIT",files});
const first="node_modules/a",nested="node_modules/a/node_modules/b",optional="node_modules/tool";
const inventory={schema_version:1,source_package:"fixture",records:[rec(first,[{}]),rec(nested,[{}]),rec(optional)],review:[{path:optional,reason:"no_top_level_notice_file_found"},{path:nested,reason:"specific_obligation_review"},{path:"node_modules/not-installed",reason:"nonoptional_entry_absent"}]};
const meta=(inputs:Record<string,number>)=>({inputs:Object.fromEntries(Object.keys(inputs).map(k=>[k,{}])),outputs:{"dist/index.js":{imports:[{path:"node:crypto",external:true}],inputs:Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,{bytesInOutput:v}]))},"dist/index.js.map":{imports:[],inputs:{[optional+"/index.js"]:{bytesInOutput:900}}}}});
describe("bundle license evidence",()=>{
 it("classifies nested dependencies and excludes zero-byte or source-map-only entries",()=>{
  const report=classifyBundle(inventory,meta({[first+"/index.js"]:3,[nested+"/index.js"]:7,[optional+"/index.js"]:0,"src/index.ts":10}));
  expect(report.bundled_packages.map((r:any)=>[r.path,r.bytes_in_output])).toEqual([[first,3],[nested,7]]);
  expect(report.review_items.map((r:any)=>r.scope)).toEqual(["installed_no_observed_bundle_bytes","contributes_bundle_bytes","not_installed"]);
  expect(report.review_in_bundle).toBe(1);expect(report.external_imports).toEqual(["node:crypto"]);expect(report.distribution_clearance).toBe(false);
 });
 it("fails closed for unknown nested dependency and malformed contribution",()=>{
  expect(()=>classifyBundle(inventory,meta({[first+"/node_modules/unknown/file.js"]:1}))).toThrow("Unmapped");
  expect(()=>classifyBundle(inventory,meta({[first+"/index.js"]:-1}))).toThrow("Invalid contribution");
 });
 it("flags contributing packages with no notice instead of treating metadata as compliance",()=>{
  expect(classifyBundle(inventory,meta({[optional+"/index.js"]:1})).bundled_missing_notice_or_license).toEqual([optional]);
 });
 it("verifies original notice bytes and detects tampering",()=>{
  const dir=mkdtempSync(join(tmpdir(),"znect-notice-")),text="original license\n";
  try{
   const root=join(dir,"original-notices",first);mkdirSync(root,{recursive:true});writeFileSync(join(root,"LICENSE"),text);
   const inv={records:[rec(first,[{path:"LICENSE",bytes:Buffer.byteLength(text),sha256:createHash("sha256").update(text).digest("hex")}])],original_notice_files:1};
   expect(verifyNotices(dir,inv)).toBe(1);writeFileSync(join(root,"LICENSE"),"tampered license\n");expect(()=>verifyNotices(dir,inv)).toThrow("Notice integrity mismatch");
  }finally{rmSync(dir,{recursive:true,force:true});}
 });
});
