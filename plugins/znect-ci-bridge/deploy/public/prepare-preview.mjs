/**
 * Prepare one isolated Public CI Bridge branch Preview in Cloudflare Workers Builds.
 * This module does not contact Cloudflare, run Wrangler, allocate resources or read
 * any credentials. The account-level rate limiter IDs must be separately allocated
 * and verified unused by the authorized operator before they are supplied.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, accessSync, constants } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BRANCH = "ci-bridge-2.0";
const PIN = Object.freeze({wrangler:"4.160.0", workerd:"1.20261110.1", miniflare:"5.20261110.0-beta"});
// This preview-only adapter is scoped to the production config and lock that were
// reviewed together. Drift requires a new review, not an automatic fallback.
const EXACT = Object.freeze({
  "deploy/public/wrangler.toml": "dbf1cc3bb187fc73e9630e2eaf973a560750446f",
  "wrangler.public.toml": "82c88c6d3c230b276117ed88d1259eecf4d4de54",
  "wrangler.toml": "e684f83db97feb0dddf3a3d6b475f3d48486f89d",
  "wrangler.standard.toml": "edd5a7eff44b8f3c02b41cc6d6ad1a256b7cc72e",
  "package.json": "9eb5c578663c61a9b8f86300a3495d631503b68e",
  "package-lock.json": "46be5d17752d8de8b5ea8bd2956902a8b7f976c2",
});
const idPattern = /^[1-9][0-9]{0,17}$/;
const shaPattern = /^[a-f0-9]{40}$/;
const ensure = (ok, message) => { if (!ok) throw Error(message); };

function gitBlobSha(bytes) {
  const blob = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes, "utf8");
  return createHash("sha1").update("blob " + blob.length + "\0").update(blob).digest("hex");
}

export function namespaceIds(text) {
  return Array.from(text.matchAll(/^[\t ]*namespace_id[\t ]*=[\t ]*"([1-9][0-9]*)"[\t ]*(?:#.*)?\r?$/gm), match => match[1]);
}

export function buildPreviewConfig(base, input) {
  ensure(typeof base === "string" && gitBlobSha(base) === EXACT["deploy/public/wrangler.toml"],
    "Canonical public Wrangler configuration changed; review is required");
  ensure(input?.ci === "1" && input.branch === BRANCH,
    "Only the authorized ci-bridge-2.0 Workers Builds Preview is supported");
  ensure(typeof input.sourceSha === "string" && shaPattern.test(input.sourceSha) &&
    input.checkoutSha === input.sourceSha, "The verified checkout must match Workers Builds source");
  ensure(input.idsConfirmed === "1", "An operator must confirm separate unused Preview limiter namespace IDs");
  ensure(typeof input.admissionId === "string" && idPattern.test(input.admissionId) &&
    typeof input.readId === "string" && idPattern.test(input.readId),
    "Two distinct positive decimal Preview limiter namespace IDs are required");
  ensure(Array.isArray(input.knownNamespaceIds) && input.knownNamespaceIds.every(id =>
    typeof id === "string" && /^[1-9][0-9]*$/.test(id)), "Known namespace inventory is invalid");
  const occupied = new Set([...namespaceIds(base), ...input.knownNamespaceIds]);
  ensure(input.admissionId !== input.readId &&
    !occupied.has(input.admissionId) && !occupied.has(input.readId),
    "Preview limiter namespace IDs collide with each other or the checked namespace inventory");

  // Add only preview-specific settings. The existing top-level Worker,
  // production rate limits, migrations, route switches and build stay byte-exact.
  // The two same-Worker classes have no script_name: Cloudflare provisions
  // separate Durable Object namespaces for this Preview.
  // PUBLIC_SESSION_KEY must later be set through the protected individual Preview
  // runtime secret UI. Never insert a secret here or inherit production RPC.
  return base + `
# Isolated test Preview; no URL activation or services pointing at live workers.
[previews.vars]
ZNECT_PUBLIC_SOURCE_SHA = "${input.sourceSha}"

[[previews.durable_objects.bindings]]
name = "PUBLIC_SESSION_STORE"
class_name = "PublicSessionStore"

[[previews.durable_objects.bindings]]
name = "PUBLIC_QUOTA_STORE"
class_name = "PublicQuotaStore"

[[previews.ratelimits]]
name = "PUBLIC_ADMISSION_LIMITER"
namespace_id = "${input.admissionId}"
  [previews.ratelimits.simple]
  limit = 60
  period = 60

[[previews.ratelimits]]
name = "PUBLIC_READ_LIMITER"
namespace_id = "${input.readId}"
  [previews.ratelimits.simple]
  limit = 60
  period = 60
`;
}

function verifyLockedDependencies(manifest, lock) {
  const packages = lock?.packages;
  ensure(manifest?.devDependencies?.wrangler === PIN.wrangler &&
    packages?.[""]?.devDependencies?.wrangler === PIN.wrangler &&
    packages?.["node_modules/wrangler"]?.version === PIN.wrangler &&
    packages?.["node_modules/wrangler"]?.dependencies?.workerd === PIN.workerd &&
    packages?.["node_modules/wrangler"]?.dependencies?.miniflare === PIN.miniflare &&
    packages?.["node_modules/workerd"]?.version === PIN.workerd &&
    packages?.["node_modules/miniflare"]?.version === PIN.miniflare,
    "The reviewed Wrangler/Workerd/Miniflare lock must remain exact");
  return PIN.wrangler;
}

export function verifyPinnedToolchain(manifest, lock, installedWrangler) {
  const expected = verifyLockedDependencies(manifest, lock);
  ensure(installedWrangler?.name === "wrangler" && installedWrangler.version === expected,
    "Install the reviewed Wrangler from the root lock before preparing a Preview");
  return expected;
}

function readReviewed(root, path) {
  const bytes = readFileSync(join(root, path));
  ensure(gitBlobSha(bytes) === EXACT[path], "Reviewed source file changed: " + path);
  return bytes.toString("utf8");
}

function main(args) {
  ensure(args.length === 0 || (args.length === 1 && args[0] === "--preflight"),
    "Only an optional --preflight argument is supported");
  const [major, minor] = process.versions.node.split(".").map(Number);
  ensure(major > 22 || (major === 22 && minor >= 12), "Node 22.12 or newer is required by the lock");
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const env = process.env;
  ensure(env.WORKERS_CI === "1" && env.WORKERS_CI_BRANCH === BRANCH, "Unexpected Workers Builds branch");
  const checkoutSha = execFileSync("git", ["rev-parse","--verify","HEAD"], {
    cwd: root, encoding:"utf8", stdio:["ignore","pipe","pipe"], timeout:5000,
    env:{PATH:env.PATH || "/usr/bin:/bin", LANG:"C", GIT_CONFIG_NOSYSTEM:"1", GIT_CONFIG_GLOBAL:"/dev/null"},
  }).trim();
  const base = readReviewed(root, "deploy/public/wrangler.toml");
  const knownNamespaceIds = ["wrangler.toml","wrangler.standard.toml","wrangler.public.toml"]
    .flatMap(path => namespaceIds(readReviewed(root, path)));
  const manifest = JSON.parse(readReviewed(root, "package.json"));
  const lock = JSON.parse(readReviewed(root, "package-lock.json"));
  verifyLockedDependencies(manifest, lock);
  const config = buildPreviewConfig(base, {
    ci:env.WORKERS_CI, branch:env.WORKERS_CI_BRANCH,
    sourceSha:env.WORKERS_CI_COMMIT_SHA, checkoutSha,
    idsConfirmed:env.ZNECT_PUBLIC_PREVIEW_IDS_CONFIRMED,
    admissionId:env.ZNECT_PUBLIC_PREVIEW_ADMISSION_NAMESPACE_ID,
    readId:env.ZNECT_PUBLIC_PREVIEW_READ_NAMESPACE_ID, knownNamespaceIds,
  });
  if (args[0] === "--preflight") {
    console.log("Public Preview preflight: reviewed source and operator-confirmed test IDs accepted.");
    return;
  }
  const installed = name => JSON.parse(readFileSync(join(root,"node_modules",name,"package.json"),"utf8"));
  verifyPinnedToolchain(manifest, lock, installed("wrangler"));
  for (const name of ["workerd","miniflare"]) {
    ensure(installed(name).version === PIN[name], "Installed native toolchain differs from the reviewed lock");
  }
  accessSync(join(root,"node_modules",".bin","wrangler"), constants.X_OK);
  const out = join(root,"deploy/public/.preview.generated.toml");
  // Exclusive creation avoids replacing an existing configuration or following
  // a pre-existing generated-file symlink.
  writeFileSync(out, config, {encoding:"utf8", flag:"wx", mode:0o600});
  console.log("Prepared a preview-only config using the locally installed locked Wrangler.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (error) {
    console.error("Public Preview preparation blocked: " + (error instanceof Error ? error.message : "unknown error"));
    process.exitCode = 1;
  }
}
