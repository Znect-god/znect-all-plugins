import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// JS staging script intentionally dependency-free.
// @ts-expect-error No declaration for engineering-only JS script.
import { configureTemplate } from "../scripts/stage-cloudflare-template.mjs";
const pkg=JSON.parse(readFileSync(new URL("../editions/standard/package.json",import.meta.url),"utf8"));
const config=readFileSync(new URL("../wrangler.standard.toml",import.meta.url),"utf8");
describe("Cloudflare Standard template",()=>{
  it("uses isolated names and preserves runtime bindings",()=>{
    const result=configureTemplate(pkg,config,"my-private-bridge","9876543210","9876543211");
    expect(result.wrangler).toContain('name = "my-private-bridge"');
    expect(result.wrangler).toContain('main = "src/standard.ts"');
    expect(result.wrangler).toContain('name = "API_RATE_LIMITER"');
    expect(result.wrangler).toContain('new_sqlite_classes = ["BuildEventStore"]');
    expect(result.wrangler).toContain('namespace_id = "9876543210"');
    expect(result.wrangler).toContain('namespace_id = "9876543211"');
    expect(result.wrangler).toContain("keep_vars = true");
    expect(result.wrangler).not.toContain("[triggers]");
    expect(result.packageJson.scripts.build).toBe("npm run check");
    expect(result.packageJson.scripts.deploy).toBe("wrangler deploy");
    expect(Object.keys(result.packageJson.cloudflare.bindings)).toEqual(["CIRCLECI_TOKEN","WEB_ACCESS_TOKEN"]);
  });
  it("fails closed on reused product names, invalid names and namespace IDs",()=>{
    for(const [name,a,b] of [["znect-ci-bridge","1","2"],["znect-ci-bridge-standard","1","2"],["-bad","1","2"],["good-name","1","1"],["good-name","0","2"],["good-name","9007199254740992","2"]])expect(()=>configureTemplate(pkg,config,name,a,b)).toThrow();
  });
  it("rejects unexpected runtime or scheduled production configuration",()=>{
    expect(()=>configureTemplate(pkg,config+'\n[triggers]\ncrons = ["* * * * *"]\n',"my-bridge","1","2")).toThrow();
    expect(()=>configureTemplate(pkg,config.replace("src/standard.ts","src/index.ts"),"my-bridge","1","2")).toThrow();
  });
});
