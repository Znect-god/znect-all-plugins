// Licensing/provenance regression; no network, deployment or legal certification.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {verifyTechnologyRegister} from "../scripts/verify-product.mjs";
import {technologyFiles,verifyTechnologyDocs} from "../scripts/stage-technology-docs.mjs";
import {fileURLToPath} from "node:url";
const license=readFileSync(new URL("../TECHNOLOGY_LICENSE.md",import.meta.url));
const productLicense=readFileSync(new URL("../LICENSE.md",import.meta.url),"utf8");
const ip=JSON.parse(readFileSync(new URL("../IP_RECORD.json",import.meta.url),"utf8"));
const clone=()=>structuredClone(ip);
const rehash=(bytes,record)=>{record.technology_register.license_git_blob_sha1=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");return record;};
test("actual technology appendix and exact machine-readable index agree",()=>assert.equal(verifyTechnologyRegister(license,ip),ip.technology_register.entries.length));
test("missing register is rejected",()=>{const p=clone();delete p.technology_register;assert.throws(()=>verifyTechnologyRegister(license,p),/Missing or invalid technology register/);});
test("missing appendix even with recalculated digest is rejected",()=>{const b=Buffer.from(license.toString().split("# Appendix A — Znect CI Bridge technology and attribution register")[0]);assert.throws(()=>verifyTechnologyRegister(b,rehash(b,clone())),/Missing or duplicate license technology appendix/);});
test("license changes require a new matching evidence record",()=>assert.throws(()=>verifyTechnologyRegister(Buffer.concat([license,Buffer.from("\nchanged\n")]),ip),/License provenance digest mismatch/));
test("missing entry is rejected",()=>{const p=clone();p.technology_register.entries.pop();assert.throws(()=>verifyTechnologyRegister(license,p),/Technology register inventory mismatch/);});
test("false research-to-implemented index change is rejected",()=>{const p=clone();const e=p.technology_register.entries.find(x=>x.status==="RESEARCH");assert(e);e.status="IMPLEMENTED";assert.throws(()=>verifyTechnologyRegister(license,p),/Technology register inventory mismatch/);});
test("duplicate entry in both appendix and index is rejected even with recalculated digest",()=>{const m=license.toString().match(/^### (ZNECT-CIB-TECH-\d{3}) — (.+)\nStatus: (IMPLEMENTED|RESEARCH|REJECTED)\b/m);assert(m);const b=Buffer.concat([license,Buffer.from("\n"+m[0]+"\n")]);const p=clone();p.technology_register.entries.push({id:m[1],name:m[2],status:m[3]});assert.throws(()=>verifyTechnologyRegister(b,rehash(b,p)),/Technology register inventory mismatch/);});

test("malformed source blob locator is rejected even with recalculated license digest",()=>{
 const text=license.toString(),match=text.match(/src\/events\.ts \(([a-f0-9]{40})\)/);
 assert(match);const bytes=Buffer.from(text.replace(match[0],"src/events.ts ("+match[1].slice(0,39)+")"));
 assert.throws(()=>verifyTechnologyRegister(bytes,rehash(bytes,clone())),/Invalid technology source blob locator/);
});

const catalog=JSON.parse(readFileSync(new URL("../TECHNOLOGY_CATALOG.json",import.meta.url),"utf8"));
const root=fileURLToPath(new URL("../",import.meta.url));
test("actual technology grant and all individual guides verified",()=>assert.equal(verifyTechnologyDocs(root).length,ip.technology_register.entries.length+catalog.pending_research.length+3));
test("commercial permission cannot be inferred for rejected research",()=>{const c=structuredClone(catalog);c.entries.at(-1).commercial_grant=true;assert.throws(()=>technologyFiles(c,ip.technology_register.entries),/grant scope/);});
test("technology guide traversal rejected",()=>{const c=structuredClone(catalog);c.entries[0].guide="../LICENSE.md";assert.throws(()=>technologyFiles(c,ip.technology_register.entries),/entry mismatch/);});
test("invalid source path and malformed blob rejected",()=>{const c=structuredClone(catalog);c.entries[0].source_files[0].path="src/../LICENSE.md";assert.throws(()=>technologyFiles(c,ip.technology_register.entries),/source identity/);c.entries[0].source_files[0].path="src/registry.ts";c.entries[0].source_files[0].git_blob_sha1="x";assert.throws(()=>technologyFiles(c,ip.technology_register.entries),/source identity/);});
test("shared module cannot claim inconsistent blobs",()=>{const c=structuredClone(catalog),row=c.entries.find(e=>e.id==="ZNECT-CIB-TECH-006");row.source_files.find(f=>f.path==="src/network-budget.ts").git_blob_sha1="0".repeat(40);assert.throws(()=>technologyFiles(c,ip.technology_register.entries),/source identity/);});
test("mandatory original support link cannot change silently",()=>{const c=structuredClone(catalog);c.support_page="https://example.test";assert.throws(()=>technologyFiles(c,ip.technology_register.entries),/catalog header/);});

test("technology register is separate from unchanged product grant",()=>{assert(!productLicense.includes("# Appendix A — Znect CI Bridge technology and attribution register"));assert(productLicense.includes("TECHNOLOGY_LICENSE.md"));assert(license.toString().includes("LicenseRef-ZTAL-1.1"));assert(license.toString().includes("No retroactive restrictions"));});

test("public technology names are unique, aligned with the provenance record, and absent for rejected research",()=>{const c=structuredClone(catalog);const r=structuredClone(ip.technology_register.entries);assert.equal(c.entries.filter(e=>e.public_name).length,13);assert.equal(technologyFiles(c,r).length,c.entries.length+c.pending_research.length+3);c.entries[0].public_name="Znect Invalid";assert.throws(()=>technologyFiles(c,r),/public name mismatch/);c.entries[0].public_name=c.entries[1].public_name;r[0].public_name=c.entries[1].public_name;assert.throws(()=>technologyFiles(c,r),/public name mismatch/);const d=structuredClone(catalog);const q=structuredClone(ip.technology_register.entries);d.entries[13].public_name="Znect Rejected";q[13].public_name="Znect Rejected";assert.throws(()=>technologyFiles(d,q),/Rejected technology cannot/);});

test("pending research has a unique designation and cannot silently become a grant",()=>{const c=structuredClone(catalog),r=structuredClone(ip.technology_register.entries);assert.equal(c.pending_research.length,1);assert.equal(c.pending_research[0].id,"ZNECT-CIB-TECH-015");assert.equal(c.pending_research[0].commercial_grant,false);c.pending_research[0].commercial_grant=true;assert.throws(()=>technologyFiles(c,r),/Invalid pending technology record/);c.pending_research[0].commercial_grant=false;c.pending_research[0].public_name=c.entries[0].public_name;assert.throws(()=>technologyFiles(c,r),/Invalid pending technology record/);c.pending_research[0].public_name="Znect ContextSeal";c.pending_research[0].guide="../LICENSE.md";assert.throws(()=>technologyFiles(c,r),/Invalid pending technology record/);});

test("pending variants preserve unique provenance and never broaden grants",()=>{const r=ip.technology_register.entries;for(const mutate of [v=>{v[0].commercial_grant=true;},v=>{v[0].candidate_source_sha256="bad";},v=>{v[0].status="IMPLEMENTED";},v=>{v.push(structuredClone(v[0]));},v=>{v[0].harness="../LICENSE.md";},v=>{v[0].additional_harnesses=[{path:v[0].harness,git_blob:v[0].git_blob}];}]){const c=structuredClone(catalog);mutate(c.pending_research[0].variants);assert.throws(()=>technologyFiles(c,r),/Invalid pending technology variant/);}});

test("integrated extension records never expand the historical technology grant",()=>{const r=ip.technology_register.entries,c=structuredClone(catalog),e=c.entries.find(x=>x.id==="ZNECT-CIB-TECH-006"),x=e.implemented_extensions[0];assert.equal(x.id,"ZNECT-CIB-TECH-006-V3-OAUTH");assert.equal(x.source_files.length,10);assert.equal(x.commercial_grant,false);assert.equal(e.source_files.length,3);assert.deepEqual(ip.implemented_extensions[e.id],e.implemented_extensions);for(const mutate of [v=>{v.commercial_grant=true;},v=>{v.source_files[0].sha256="bad";},v=>{v.source_files.push(structuredClone(v.source_files[0]));},v=>{v.source_revision="bad";},v=>{v.verification.receipt_blob="bad";}]){const a=structuredClone(catalog);mutate(a.entries.find(x=>x.id==="ZNECT-CIB-TECH-006").implemented_extensions[0]);assert.throws(()=>technologyFiles(a,r),/Invalid implemented extension/);}});
