import { describe,it,expect } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync,readFileSync,existsSync,rmSync,writeFileSync,symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join,resolve } from "node:path";
import { createHash } from "node:crypto";
describe("unified source distribution",()=>{
  it("keeps the security override exact and preserves upstream lock metadata",()=>{
    for(const dir of [".","editions/standard"]){
      const manifest=JSON.parse(readFileSync(resolve(dir,"package.json"),"utf8"));
      const lock=JSON.parse(readFileSync(resolve(dir,"package-lock.json"),"utf8"));
      expect(manifest.overrides).toEqual({"ws@8.21.0":"8.23.0"});
      expect(lock.packages["node_modules/ws"].version).toBe("8.23.0");
      expect(lock.packages["node_modules/miniflare"].dependencies.ws).toBe("8.21.0");
      expect(Object.entries(lock.packages).filter(([,v])=>!!(v as {dependencies?:Record<string,string>}).dependencies?.ws).map(([k])=>k)).toEqual(["node_modules/miniflare"]);
    }
  });
  it("stages one version with isolated optional runtimes and verifiable checksums",()=>{
    const dir=mkdtempSync(join(tmpdir(),"znect-product-")),dest=join(dir,"product");
    try{
      execFileSync(process.execPath,[resolve("scripts/stage-product.mjs"),dest],{stdio:"pipe"});
      const manifest=JSON.parse(readFileSync(join(dest,"PRODUCT.json"),"utf8"));
      expect(manifest).toMatchObject({product_id:"znect-ci-bridge",product_version:"2.0.0",release_target:"2.0.0",status:"source_candidate_not_released",simultaneous_supported:true,live_verified:false,modes:{standard:{requires_mcp:false},mcp:{requires_worker:false}}});
      for(const mode of ["standard","mcp"])expect(JSON.parse(readFileSync(join(dest,mode,"package.json"),"utf8")).version).toBe(manifest.product_version);
      expect(existsSync(join(dest,"standard","editions","mcp"))).toBe(false);
      expect(existsSync(join(dest,"mcp","wrangler.toml"))).toBe(false);
      // The shared read-only API must not depend on the private Worker relay.
      expect(existsSync(join(dest,"mcp","scripts","private-pilot-scheduler.mjs"))).toBe(false);
      expect(existsSync(join(dest,"mcp","src","private-pilot.ts"))).toBe(false);
      expect(existsSync(join(dest,"mcp","src","configured-relay.ts"))).toBe(false);
      expect(existsSync(join(dest,"mcp","scripts","configured-relay.mjs"))).toBe(false);
      expect(existsSync(join(dest,"standard","src","configured-relay.ts"))).toBe(true);
      expect(existsSync(join(dest,"standard","scripts","configured-relay.mjs"))).toBe(true);
      expect(existsSync(join(dest,"standard","test","configured-relay.node.mjs"))).toBe(true);
      // Product identity is a runtime dependency of configured relay, not an optional source extra.
      expect(existsSync(join(dest,"mcp","scripts","relay-product-identity.mjs"))).toBe(false);
      for(const path of ["scripts/relay-product-identity.mjs","test/relay-product-identity.node.mjs","test/configured-relay-product.node.mjs"]){
        expect(readFileSync(join(dest,"standard",path),"utf8")).toBe(readFileSync(resolve(path),"utf8"));
      }
      const standardManifest=JSON.parse(readFileSync(join(dest,"standard","package.json"),"utf8"));
      expect(standardManifest.scripts["test:relay"]).toContain("test/relay-product-identity.node.mjs");
      expect(standardManifest.scripts["test:relay"]).toContain("test/configured-relay-product.node.mjs");
      expect(readFileSync(join(dest,"mcp","src","read-api.ts"),"utf8")).not.toMatch(/(?:from\s*|import\s*\()\s*["\x27][^"\x27]*private-(?:pilot|report)/);
      expect(existsSync(join(dest,"standard","src","index.ts"))).toBe(false);
      expect(existsSync(join(dest,".env"))).toBe(false);
      const aiGuide="documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md";
      const guide=readFileSync(resolve(aiGuide),"utf8");
      for(const folder of [dest,join(dest,"standard"),join(dest,"mcp")])expect(readFileSync(join(folder,aiGuide),"utf8")).toBe(guide);
      for(const notice of ["LICENSE.md","THIRD_PARTY_NOTICES.md","AUTHORS.md","SUPPORT.md"]){
        const expected=readFileSync(resolve(notice),"utf8");
        for(const folder of [dest,join(dest,"standard"),join(dest,"mcp")])expect(readFileSync(join(folder,notice),"utf8")).toBe(expected);
      }
      const techCatalog=JSON.parse(readFileSync(resolve("TECHNOLOGY_CATALOG.json"),"utf8"));
      for(const folder of [dest,join(dest,"standard"),join(dest,"mcp")])for(const path of ["TECHNOLOGY_LICENSE.md","TECHNOLOGY_CATALOG.json","IP_RECORD.json","documentation/technologies/README.md",...techCatalog.entries.map((e:{guide:string})=>e.guide)])expect(readFileSync(join(folder,path),"utf8")).toBe(readFileSync(resolve(path),"utf8"));
      expect(JSON.parse(readFileSync(join(dest,"plugin.json"),"utf8")).license).toBe("LicenseRef-ZNCL-1.1");
      // All distributed copies must resolve attribution after retirement of the old working ref.
      for(const folder of [dest,join(dest,"standard"),join(dest,"mcp")])for(const name of ["LICENSE.md","AUTHORS.md","SUPPORT.md"]){
        const body=readFileSync(join(folder,name),"utf8");
        expect(body).toContain("https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-2.0/plugins/znect-ci-bridge");
        expect(body).not.toContain("https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge-dev/plugins/znect-ci-bridge");
      }
      const sums=readFileSync(join(dest,"SHA256SUMS"),"utf8").trim().split("\n");
      expect(sums.length).toBeGreaterThan(20);
      for(const line of sums){const [hash,path]=line.split("  ");expect(createHash("sha256").update(readFileSync(join(dest,path))).digest("hex")).toBe(hash);}
      const verify=()=>execFileSync(process.execPath,[resolve("scripts/verify-product.mjs"),dest],{encoding:"utf8",stdio:["ignore","pipe","pipe"]});
      expect(JSON.parse(verify())).toMatchObject({integrity:"passed",authenticity_verified:false,live_verified:false});
      const file=join(dest,"README.md"),original=readFileSync(file);
      // Version mismatch must fail even with a recomputed checksum inventory.
      const productPath=join(dest,"PRODUCT.json"),productOriginal=readFileSync(productPath),sumPath=join(dest,"SHA256SUMS"),sumOriginal=readFileSync(sumPath,"utf8");
      writeFileSync(productPath,JSON.stringify({...manifest,release_target:"1.0.0"},null,2)+"\n");
      writeFileSync(sumPath,sumOriginal.split("\n").map(line=>line.endsWith("  PRODUCT.json")?createHash("sha256").update(readFileSync(productPath)).digest("hex")+"  PRODUCT.json":line).join("\n"));
      expect(verify).toThrow();writeFileSync(productPath,productOriginal);writeFileSync(sumPath,sumOriginal);
      writeFileSync(file,"tampered");expect(verify).toThrow();writeFileSync(file,original);
      // A regenerated checksum inventory must not permit removing the license.
      const checksumPath=join(dest,"SHA256SUMS"),originalSums=readFileSync(checksumPath,"utf8");
      const licensePath=join(dest,"mcp","LICENSE.md"),originalLicense=readFileSync(licensePath);
      rmSync(licensePath);
      writeFileSync(checksumPath,originalSums.split("\n").filter(line=>!line.endsWith("  mcp/LICENSE.md")).join("\n"));
      expect(verify).toThrow();
      writeFileSync(licensePath,originalLicense);writeFileSync(checksumPath,originalSums);
      expect(JSON.parse(verify()).integrity).toBe("passed");
      // Even if an altered notice is covered by a regenerated manifest, edition copies must match.
      const noticePath=join(dest,"standard","THIRD_PARTY_NOTICES.md"),originalNotice=readFileSync(noticePath);
      writeFileSync(noticePath,"different notice");
      const replacement=createHash("sha256").update(readFileSync(noticePath)).digest("hex");
      writeFileSync(checksumPath,originalSums.split("\n").map(line=>line.endsWith("  standard/THIRD_PARTY_NOTICES.md")?replacement+"  standard/THIRD_PARTY_NOTICES.md":line).join("\n"));
      expect(verify).toThrow();
      writeFileSync(noticePath,originalNotice);writeFileSync(checksumPath,originalSums);
      expect(JSON.parse(verify()).integrity).toBe("passed");
      const added=join(dest,"extra.txt");writeFileSync(added,"unexpected");expect(verify).toThrow();rmSync(added);
      const link=join(dest,"symlink");symlinkSync(file,link);expect(verify).toThrow();rmSync(link);
      expect(()=>execFileSync(process.execPath,[resolve("scripts/verify-product.mjs"),dest,"f".repeat(40)],{stdio:"pipe"})).toThrow();
      expect(()=>execFileSync(process.execPath,[resolve("scripts/stage-product.mjs"),dest],{stdio:"pipe"})).toThrow();
    }finally{rmSync(dir,{recursive:true,force:true});}
  });
});
