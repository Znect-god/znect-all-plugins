// Prepare an isolated package outside the source checkout. No install, network or deploy here.
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {stageTechnologyDocs} from "./stage-technology-docs.mjs";
const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const [edition, output] = process.argv.slice(2);
if (!["standard", "mcp"].includes(edition) || !output || !isAbsolute(output)) {
  throw new Error("Usage: node scripts/stage-edition.mjs standard|mcp /absolute/new-directory");
}
const supplied = resolve(output);
const dest = join(realpathSync(dirname(supplied)), basename(supplied));
if (existsSync(dest)) throw new Error("Destination must not exist.");
const relativeToSource = relative(root,dest);
if (isAbsolute(relativeToSource) || (relativeToSource!==".." && !relativeToSource.startsWith(".."+sep))) throw new Error("Destination must be outside the source package.");
const lock = "editions/"+edition+"/package-lock.json";
if (!existsSync(join(root,lock))) throw new Error("Missing required edition package lock.");
const common = ["artifact-catalog.ts","large-log.ts","native-digest.d.ts","bridge-info.ts","oauth-resource.ts","connection-panel.ts","ui-preferences.ts","network-budget.ts","circleci-v3.ts","correlation.ts","diagnostic-artifacts.ts","diagnostic-completeness.ts","intelligent-diagnostics.ts","diagnostic-comparison.ts","normalize-test-results.ts","provenance.ts","read-api.ts","registry.ts","security.ts","providers/contract.ts","providers/circleci.ts","providers/github-actions.mjs","providers/github-actions.d.mts","github-actions-config.mjs","github-actions-config.d.mts","github-actions-zip.mjs","github-actions-zip.d.mts","github-actions-diagnostics.ts"];
const commonTests = ["artifact-catalog.test.ts","large-log.test.ts","bridge-info.test.ts","network-budget.test.ts","circleci-v3.test.ts","correlation.test.ts","diagnostic-artifacts.test.ts","diagnostic-completeness.test.ts","intelligent-diagnostics.test.ts","diagnostic-comparison.test.ts","normalize-test-results.test.ts","provenance.test.ts","providers-circleci.test.ts","providers-github-actions.test.ts","github-actions-config.test.ts","github-actions-zip.test.ts","github-actions-zip-fixture.ts","github-actions-diagnostics.test.ts","registry.test.ts","security.test.ts"];
function copy(source, target=source) {
  const file = join(dest,target);
  mkdirSync(dirname(file),{recursive:true});
  cpSync(join(root,source),file);
}
mkdirSync(dest);
try {
for (const file of common) copy("src/"+file);
// The bounded provider and structured test decoders are shared source
// dependencies, not a Standard-only direct client.
for(const name of ["report-json.mjs","report-json.d.mts"])copy("scripts/"+name);
copy("editions/"+edition+"/package.json","package.json");
copy("LICENSE.md");
stageTechnologyDocs(root,dest);
copy("THIRD_PARTY_NOTICES.md");
copy("AUTHORS.md");
copy("SUPPORT.md");
copy("documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md");
copy("README_FOR_AI.md");
copy("scripts/repair-contribution.mjs");
copy("test/repair-contribution.node.mjs");
copy("documentation/SHARED_REPAIR_CONTRIBUTION.md");
for(const doc of ["DUAL_EDITION_SETUP.md","PROJECT_REGISTRY.md","RECOVERY_AND_ROLLBACK.md","ARTIFACT_CATALOG_V2.md"])copy("documentation/"+doc);
for(const doc of edition==="mcp"?["MCP_REMOTE_ACCEPTANCE.md"]:["SETUP_WIZARD.md","SAVED_CONNECTIONS.md","STANDARD_RUNTIME_ACCEPTANCE.md","CONFIGURED_RELAY.md"])copy("documentation/"+doc);
writeFileSync(join(dest,"README.md"),"# Cibridge "+edition+" — independent package\n\nRead README_FOR_AI.md for the complete universal AI instructions, then documentation/DUAL_EDITION_SETUP.md and documentation/PROJECT_REGISTRY.md. Use only your own authorized CircleCI projects. This package is an engineering candidate, not an installed or released service. Review LICENSE.md and THIRD_PARTY_NOTICES.md.\n");
copy(lock,"package-lock.json");
if (edition === "standard") {
  for(const name of ["observed-log-client.mjs","artifact-client.mjs","observed-run-report.mjs","run-report-client.mjs","observed-run-report.d.mts"])copy("scripts/"+name);
  for(const name of ["E9_5_OBSERVED_LOG_CLIENT.md","E9_5_ARTIFACT_CLIENT.md","FULL_RUN_REPORT.md"])copy("documentation/"+name);
  for (const file of ["standard.ts","full-run-export.ts","artifact-admission.ts","oauth-do-storage.ts","native-artifact.ts","events.ts","ui.ts","github-actions-ui.ts","report-export.ts","repair-review-ui.ts","job-diagnostics-ui.ts","managed-setup.ts","setup-ui.ts","connection-files.ts","browser-session.ts","browser-session-ui.ts","project-discovery.ts"]) copy("src/"+file);
  copy("wrangler.standard.toml","wrangler.toml");
  copy("tsconfig.json");
  copy("scripts/standard-runtime-probe.mjs");
  copy("scripts/two-project-live-probe.mjs");
  copy("test/two-project-live-probe.test.ts");
  copy("scripts/workerd-relay-smoke.mjs");
  copy("scripts/browser-acceptance.mjs");
  copy("documentation/SETUP_WIZARD.html");
  copy("test/setup-wizard.test.ts");
  copy("test/managed-setup.test.ts");
  copy("test/connection-files.test.ts");
  copy("src/private-pilot.ts");
  copy("src/configured-relay.ts");
  for(const file of ["private-report-relay.mjs","private-report-relay.d.mts","private-pilot-scheduler.mjs","private-pilot-scheduler.d.mts","configured-relay.mjs","configured-relay.d.mts","relay-product-identity.mjs","prepare-relay-request.mjs","sealed-relay.mjs","sealed-relay-v2.mjs","sealed-report-evidence.mjs","owner-relay-control-storage.mjs","owner-relay-control-storage.d.mts","owner-relay-enrollment-scheduler.mjs","owner-relay-enrollment-scheduler.d.mts","owner-relay-mailbox.mjs","owner-relay-mailbox.d.mts","owner-relay-terminal-selection.mjs","owner-relay-terminal-selection.d.mts","owner-enrolled-artifact.mjs","owner-enrolled-artifact-scheduler.mjs","owner-enrolled-artifact-scheduler.d.mts","test-owner-enrolled-artifact.mjs"])copy("scripts/"+file);
  for(const file of ["private-report-relay.node.mjs","private-pilot-scheduler.node.mjs","configured-relay.node.mjs","relay-product-identity.node.mjs","configured-relay-product.node.mjs","sealed-relay.node.mjs","sealed-relay-v2.node.mjs","observed-log-client.node.mjs","artifact-client.node.mjs","run-report-client.node.mjs","owner-relay-control-storage.node.mjs","owner-relay-mailbox.node.mjs","owner-relay-network-budget.node.mjs","owner-enrolled-artifact.node.mjs"])copy("test/"+file);
  copy("test/standard-runtime-probe.test.ts");
  copy("test/private-daily-transfer-policy.test.ts");
  copy("test/configured-relay-runtime.test.ts");
  for (const file of [...commonTests,"events.test.ts","ui.test.ts","standard-edition.test.ts","report-export.test.ts","repair-review-ui.test.ts","job-diagnostics-ui.test.ts","ui-preferences.test.ts","dashboard-interaction.test.ts"]) copy("test/"+file);
  // Re-use the existing browser and webhook suites against the independent entrypoint.
  for (const file of ["worker-api-details.test.ts","event-correlations-api.test.ts","webhook-ingress.test.ts","large-log-transport.test.ts"]) {
    const content=readFileSync(join(root,"test",file),"utf8").replaceAll('"../src/index"','"../src/standard"').replaceAll("MCP_RATE_LIMITER","API_RATE_LIMITER");
    writeFileSync(join(dest,"test",file),content);
  }
} else {
  copy("editions/mcp/tsconfig.json","tsconfig.json");
  copy("src/github-actions-mcp.ts");
  for(const file of ["server.ts","http.ts","stdio.ts","oauth.ts","remote.ts","issuer-preflight.ts"]) copy("editions/mcp/src/"+file);
  copy("test/mcp-standalone.node.ts");
  copy("test/mcp-oauth.node.ts");
}
console.log("Staged "+edition+" in "+dest);
} catch(error) {
  // Only this invocation's new canonical output directory was created above.
  // Never leave an incomplete standalone package advertised at that path.
  rmSync(dest,{recursive:true,force:true});
  throw error;
}
