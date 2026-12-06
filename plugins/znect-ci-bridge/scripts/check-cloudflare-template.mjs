// Check the generated standalone root before installing dependencies. No network or deployment.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, lstatSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import {verifyTechnologyDocs} from "./stage-technology-docs.mjs";
const [dir,sha]=process.argv.slice(2);
if(!dir||!/^[a-f0-9]{40}$/.test(sha||""))throw Error("Usage: node check-cloudflare-template.mjs DIRECTORY SOURCE_SHA");
const root=resolve(dir),read=p=>readFileSync(join(root,p),"utf8"),json=p=>JSON.parse(read(p));
const allowed=new Set(["src","test","scripts","documentation","tsconfig.json","package.json","package-lock.json","wrangler.toml","LICENSE.md","THIRD_PARTY_NOTICES.md","COPYRIGHT.md","AUTHORS.md","PROVENANCE.md","IP_RECORD.json","SUPPORT.md","TECHNOLOGY_LICENSE.md","TECHNOLOGY_CATALOG.json",".dev.vars.example",".gitignore","TEMPLATE.json","README.md","README_FOR_AI.md"]);
assert.deepEqual(new Set(readdirSync(root)),allowed);
const files=[];
function walk(dir,rel=""){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const path=join(dir,entry.name),r=rel+entry.name;
    assert.ok(!lstatSync(path).isSymbolicLink(),"symlink");
    assert.ok(!["node_modules","dist",".git",".wrangler","logs","editions"].includes(entry.name),"unexpected path");
    assert.ok(!entry.name.startsWith(".")||(!rel&&[".dev.vars.example",".gitignore"].includes(entry.name)),"unexpected hidden file");
    if(entry.isDirectory())walk(path,r+"/");else{assert.ok(entry.isFile());files.push(r);}
  }
}
walk(root);
const technologyDocs=verifyTechnologyDocs(root);
assert.ok(!existsSync(join(root,"src/index.ts")));
assert.ok(!existsSync(join(root,"src/mcp-panel.ts")));
const manifest=json("TEMPLATE.json");
assert.deepEqual(manifest,{format_version:1,source_sha:sha,edition:"standard",status:"engineering_candidate",live_verified:false,contains_credentials:false});
const pkg=json("package.json"),lock=json("package-lock.json");
assert.equal(pkg.name,"znect-ci-bridge-standard");assert.equal(pkg.version,lock.version);
assert.equal(pkg.scripts.build,"npm run check");assert.equal(pkg.scripts.deploy,"wrangler deploy");
assert.deepEqual(Object.keys(pkg.cloudflare.bindings),["ZNECT_SETUP_ADMIN_TOKEN"]);
assert.equal(read(".dev.vars.example"),"ZNECT_SETUP_ADMIN_TOKEN=\n");
assert.match(read(".gitignore"),/\.dev\.vars\*/);
const config=read("wrangler.toml");
assert.match(config,/^main = "src\/standard\.ts"$/m);
assert.match(config,/^keep_vars = true$/m);
assert.doesNotMatch(config,/^\s*\[(?:triggers|vars)\]/m);
assert.doesNotMatch(config,/znect-ci-bridge-standard"|namespace_id = "202611250[12]"/);
assert.equal((config.match(/^namespace_id = "[0-9]+"$/gm)||[]).length,2);
assert.match(config,/new_sqlite_classes = \["BuildEventStore"\]/);
for(const p of ["documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md","documentation/SETUP_WIZARD.html","documentation/SETUP_WIZARD.md","documentation/CLOUDFLARE_TEMPLATE.md","LICENSE.md","THIRD_PARTY_NOTICES.md","SUPPORT.md","AUTHORS.md","src/standard.ts","test/setup-wizard.test.ts"])assert.ok(files.includes(p),p);
assert.equal(read("README_FOR_AI.md"),read("documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md"));
assert.ok(files.includes("documentation/DUAL_EDITION_SETUP.md"));
for(const p of ["scripts/observed-log-client.mjs","scripts/artifact-client.mjs","documentation/E9_5_OBSERVED_LOG_CLIENT.md","documentation/E9_5_ARTIFACT_CLIENT.md"])assert.ok(files.includes(p),p);
assert.ok(!files.includes("documentation/MAINTAINER_AI.md"));
console.log(JSON.stringify({template_files:files.length,technology_documents_verified:technologyDocs.length,source_sha:sha,structure:"passed",secret_placeholders_only:true,live_verified:false}));
