import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as api from "../deploy/public/prepare-preview.mjs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const base = read("deploy/public/wrangler.toml");
const manifest = JSON.parse(read("package.json"));
const lock = JSON.parse(read("package-lock.json"));
const known = ["wrangler.toml", "wrangler.standard.toml", "wrangler.public.toml"]
  .flatMap((path) => api.namespaceIds(read(path)));
const sha = "0123456789abcdef0123456789abcdef01234567";
// TEST FIXTURE ONLY. These numeric strings are not account allocations.
const valid = {
  ci: "1", branch: "ci-bridge-2.0", sourceSha: sha, checkoutSha: sha,
  idsConfirmed: "1", admissionId: "700000001", readId: "700000002",
  knownNamespaceIds: known,
};

test("appends only an isolated preview block to exact existing canonical production config", () => {
  const output = api.buildPreviewConfig(base, valid);
  assert.equal(output.slice(0, base.length), base);
  const preview = output.slice(base.length);
  assert.match(preview, /\[previews\.vars\]/);
  assert.match(preview, /ZNECT_PUBLIC_SOURCE_SHA = "0123456789abcdef0123456789abcdef01234567"/);
  assert.match(preview, /\[\[previews\.durable_objects\.bindings\]\]\nname = "PUBLIC_SESSION_STORE"\nclass_name = "PublicSessionStore"/);
  assert.match(preview, /\[\[previews\.durable_objects\.bindings\]\]\nname = "PUBLIC_QUOTA_STORE"\nclass_name = "PublicQuotaStore"/);
  assert.equal((preview.match(/\[\[previews\.durable_objects\.bindings\]\]/g) || []).length, 2);
  assert.doesNotMatch(preview, /script_name|environment\s*=|namespace_id\s*=\s*"202611270[12]"|LEGACY_BRIDGE|\[previews\.services\]|preview_urls\s*=\s*true|workers_dev\s*=\s*true|PUBLIC_SESSION_KEY\s*=/);
  assert.match(base, /workers_dev = false/);
  assert.match(base, /preview_urls = false/);
});

test("uses distinct fixture-only limiter namespaces without changing production rate policy", () => {
  const preview = api.buildPreviewConfig(base, valid).slice(base.length);
  assert.match(preview, /\[\[previews\.ratelimits\]\]\nname = "PUBLIC_ADMISSION_LIMITER"\nnamespace_id = "700000001"\n\s*\[previews\.ratelimits\.simple\]\n\s*limit = 60\n\s*period = 60/);
  assert.match(preview, /\[\[previews\.ratelimits\]\]\nname = "PUBLIC_READ_LIMITER"\nnamespace_id = "700000002"\n\s*\[previews\.ratelimits\.simple\]\n\s*limit = 60\n\s*period = 60/);
  assert.equal((preview.match(/\[\[previews\.ratelimits\]\]/g) || []).length, 2);
});

test("rejects absent, unconfirmed, malformed, injected, duplicated and already used IDs", () => {
  for (const bad of [
    {idsConfirmed: undefined}, {idsConfirmed: "0"}, {admissionId: undefined},
    {readId: undefined}, {admissionId: "0"}, {admissionId: "001"},
    {readId: "-42"}, {readId: "1.5"}, {admissionId: "700000001\n"}, {readId:"700000002\r"}, {admissionId: "1\n[[services]]"},
    {admissionId: "1\""}, {admissionId: "9999999999999999999"},
    {admissionId: valid.readId}, {readId: "2026112701"},
    {admissionId: "2026112702"}, {readId: "2026111101"},
    {readId: "26111212026001"}, {admissionId: "2026112502"},
    {knownNamespaceIds: ["700000001"]},
  ]) assert.throws(() => api.buildPreviewConfig(base, {...valid, ...bad}));
});

test("rejects all unapproved branches, missing CI identity, invalid or mismatched checkout source", () => {
  for (const bad of [
    {ci: undefined}, {ci: "0"}, {branch: undefined}, {branch: "main"},
    {branch: "ci-bridge-dev"}, {branch:"ci-bridge-2-0"},
    {branch:"refs/heads/ci-bridge-2.0"}, {branch:"ci-bridge-2.0\n"},
    {sourceSha: undefined}, {sourceSha: "0123"}, {sourceSha: sha.toUpperCase()},
    {checkoutSha: "a".repeat(40)}, {checkoutSha: undefined},
  ]) assert.throws(() => api.buildPreviewConfig(base, {...valid, ...bad}));
});

test("refuses configuration drift, production service/route/trigger, missing expected limiter or enabled public routes", () => {
  for (const unsafe of [
    base.replace('workers_dev = false', 'workers_dev = true'),
    base.replace('preview_urls = false', 'preview_urls = true'),
    base.replace('znect-ci-bridge-public-candidate', 'znect-ci-bridge'),
    base.replace('main = "../../src/public-worker.ts"', 'main = "../../src/index.ts"'),
    base + '\n[previews]\n',
    base + '\n[[services]]\nbinding = "LEGACY_BRIDGE"\nservice = "znect-ci-bridge"\n',
    base + '\n[triggers]\ncrons = ["* * * * *"]\n',
    base + '\n[[routes]]\npattern = "example.invalid/*"\n',
    base.replace('namespace_id = "2026112701"', 'namespace_id = "2026112702"'),
    base.replace('class_name = "PublicQuotaStore"', 'class_name = "WrongClass"'),
    base.replace('limit = 60', 'limit = 1'),
  ]) assert.throws(() => api.buildPreviewConfig(unsafe, valid));
});

test("requires exact declared, locked and installed Wrangler pin and native toolchain", () => {
  const expectedInstalled = {name: "wrangler", version: "4.160.0"};
  assert.equal(api.verifyPinnedToolchain(manifest, lock, expectedInstalled), "4.160.0");
  assert.throws(() => api.verifyPinnedToolchain(manifest, lock, {...expectedInstalled, version:"4.177.0"}));
  assert.throws(() => api.verifyPinnedToolchain(manifest, lock, {}));
  assert.throws(() => api.verifyPinnedToolchain({...manifest, devDependencies:{...manifest.devDependencies,wrangler:"^4.160.0"}}, lock, expectedInstalled));
  const bad = structuredClone(lock);
  bad.packages["node_modules/workerd"].version = "1.20261201.1";
  assert.throws(() => api.verifyPinnedToolchain(manifest, bad, expectedInstalled));
});

test("collects only active numeric namespace declarations; comments and nonnumeric data do not reserve IDs", () => {
  assert.deepEqual(api.namespaceIds('# namespace_id = "123"\nnamespace_id = "456"\nname = "789"\nnamespace_id = "no"\n'), ["456"]);
  assert.ok(known.includes("2026111101"));
  assert.ok(known.includes("26111212026001"));
  assert.ok(known.includes("2026112502"));
  assert.ok(known.includes("2026112702"));
});
