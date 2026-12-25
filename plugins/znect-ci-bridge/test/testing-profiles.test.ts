import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";

const read=(path:string)=>readFileSync(new URL(path,import.meta.url),"utf8");
const combined=read("../wrangler.testing.toml");
const standard=read("../wrangler.standard.testing.toml");
const publicWorker=read("../wrangler.public.testing.toml");
const publicBuildRoot=read("../deploy/public/wrangler.testing.toml");

describe("isolated 2.0 testing Worker profiles",()=>{
  it("uses three unique test Worker names and the v2 native owner entrypoint",()=>{
    expect(combined).toContain('name = "znect-ci-bridge-v2-testing"');
    expect(combined).toContain('main = "src/native-owner-worker.ts"');
    expect(standard).toContain('name = "znect-ci-bridge-standard-v2-testing"');
    expect(publicWorker).toContain('name = "znect-ci-bridge-public-v2-testing"');
    for(const config of [combined,standard,publicWorker]){
      expect(config).toContain('workers_dev = true');
      expect(config).toContain('preview_urls = true');
      expect(config).not.toContain('name = "znect-ci-bridge"');
      expect(config).not.toContain('name = "znect-ci-bridge-public-candidate"');
    }
  });

  it("recreates v1 stateful dependencies with test-only DOs and rate-limit namespaces",()=>{
    expect(combined).toContain('name = "EVENT_STORE"');
    expect(combined).toContain('name = "SETUP_STORE"');
    expect(combined).toContain('name = "MCP_RATE_LIMITER"');
    expect(standard).toContain('name = "EVENT_STORE"');
    expect(standard).toContain('name = "SETUP_STORE"');
    expect(standard).toContain('name = "ARTIFACT_QUOTA_STORE"');
    expect(standard).toContain('name = "API_RATE_LIMITER"');
    expect(publicWorker).toContain('name = "PUBLIC_SESSION_STORE"');
    expect(publicWorker).toContain('name = "PUBLIC_QUOTA_STORE"');
    expect(publicWorker).toContain('name = "PUBLIC_ADMISSION_LIMITER"');
    expect(publicWorker).toContain('name = "PUBLIC_READ_LIMITER"');

    const productionIds=["2026111101","2026112501","2026112502","2026112701","2026112702","895431762027"];
    const all=[combined,standard,publicWorker].join("\n");
    for(const id of productionIds) expect(all).not.toContain('namespace_id = "'+id+'"');
    const ids=[...all.matchAll(/namespace_id = "([0-9]+)"/g)].map(m=>m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for(const config of [combined,standard,publicWorker]){
      expect(config).toContain("[[previews.durable_objects.bindings]]");
      expect(config).toContain("[[previews.ratelimits]]");
    }
  });

  it("routes Public only to the new test Combined Worker and keeps deploy-root config aligned",()=>{
    for(const config of [publicWorker,publicBuildRoot]){
      expect(config).toContain('binding = "LEGACY_BRIDGE"');
      expect(config).toContain('service = "znect-ci-bridge-v2-testing"');
      expect(config).toContain('entrypoint = "ZnectNativeReadV2"');
      expect(config).not.toContain('service = "znect-ci-bridge"');
    }
    const ids=(config:string)=>[...config.matchAll(/namespace_id = "([0-9]+)"/g)].map(m=>m[1]);
    expect(ids(publicWorker)).toEqual(ids(publicBuildRoot));
  });

  it("does not embed credentials or inherit private production grants",()=>{
    for(const config of [combined,standard,publicWorker,publicBuildRoot]){
      expect(config).not.toMatch(/(CIRCLECI_TOKEN|MCP_ACCESS_TOKEN|WEB_ACCESS_TOKEN|PUBLIC_SESSION_KEY)\s*=/);
      expect(config).not.toContain("ZNECT_RELAY_SEALED_GRANT");
      expect(config).not.toContain("PUBLIC_OAUTH_CLIENT_IDS");
    }
  });
});
