// Original Cibridge deterministic diagnostic rules. No network, commands, or AI provider.
// Consume only scoped, already redacted CI log excerpts. Never echo log text.
export type DiagnosticCategory = "configuration" | "dependency" | "compilation" | "test" | "network" | "resource" | "permission" | "infrastructure";
type Rule = { id: string; category: DiagnosticCategory; pattern: RegExp; confidence: "moderate" | "high"; advice: string };
const RULES: readonly Rule[] = [
  { id: "dependency-resolution", category: "dependency", pattern: /\b(?:could not resolve (?:all |the )?(?:dependencies|artifacts)|cannot find module|module not found|ERESOLVE|no matching version found)\b/i, confidence: "high", advice: "Review declared dependencies, lockfile and repository availability." },
  { id: "config-invalid", category: "configuration", pattern: /\b(?:invalid configuration|error parsing (?:config|ya?ml)|yaml syntax error|configuration file not found|config validation failed)\b/i, confidence: "high", advice: "Validate the configuration and required inputs against the selected CI schema." },
  { id: "compiler-error", category: "compilation", pattern: /\b(?:fatal error:|compilation (?:failed|error)|cannot find symbol|error TS\d{4}:|undefined reference to|unresolved reference:)/i, confidence: "moderate", advice: "Inspect the first compiler diagnostic and its referenced source location." },
  { id: "test-failure", category: "test", pattern: /\b(?:AssertionError|assertion failed|[1-9]\d* tests? failed|[1-9]\d* failed tests?)\b|\bFAILURES!!!/i, confidence: "moderate", advice: "Review the failing test and its structured report; distinguish test failure from setup failure." },
  { id: "network-failure", category: "network", pattern: /\b(?:ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|could not resolve host|connection timed out|TLS handshake failed)\b/i, confidence: "moderate", advice: "Check provider connectivity, DNS, TLS and service availability within the authorized environment." },
  { id: "resource-exhaustion", category: "resource", pattern: /\b(?:out of memory|no space left on device|ENOSPC|OOMKilled|heap limit allocation failed|memory limit exceeded)\b/i, confidence: "high", advice: "Inspect runner resource measurements, disk usage and configured memory limits." },
  { id: "access-denied", category: "permission", pattern: /\b(?:permission denied|EACCES|access denied|authentication failed|HTTP (?:401|403))\b/i, confidence: "moderate", advice: "Verify scoped access, credential validity and permissions without exposing secret values." },
  { id: "runner-failure", category: "infrastructure", pattern: /\b(?:runner lost|executor failed to start|failed to provision (?:runner|executor)|runner unavailable|agent disconnected)\b/i, confidence: "moderate", advice: "Inspect runner provisioning and CI provider status before changing project code." }
];
const MAX_SOURCES = 6;
const MAX_CHARS = 12_000;
const MAX_LINES = 2_000;
const MAX_LINE_CHARS = 2_000;
const MAX_EVIDENCE_PER_GROUP = 8;
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
export interface DiagnosticLogExcerpt {
  runId: string;
  jobId: string;
  stepNumber: number;
  execution?: number;
  stream: "stdout" | "stderr";
  text: string;
  truncated?: boolean;
}
type Evidence = { run_id: string; job_id: string; step_num: number; execution?: number; stream: "stdout" | "stderr"; line_start: number; line_end: number };
type Finding = { fingerprint: string; rule_id: string; category: DiagnosticCategory; observation: "pattern_match"; hypothesis: "possible_cause"; confidence: "moderate" | "high"; recommendation: string; occurrences: number; evidence: Evidence[]; evidence_limited: boolean };
function validSource(s: DiagnosticLogExcerpt): boolean {
  return typeof s.runId === "string" && ID.test(s.runId) && typeof s.jobId === "string" && ID.test(s.jobId) &&
    Number.isSafeInteger(s.stepNumber) && s.stepNumber >= 0 &&
    (s.execution === undefined || (Number.isSafeInteger(s.execution) && s.execution >= 0)) &&
    (s.stream === "stdout" || s.stream === "stderr") && typeof s.text === "string";
}
export function analyzeDiagnosticExcerpts(excerpts: readonly DiagnosticLogExcerpt[], inputIncomplete: boolean) {
  const groups = new Map<string, Finding>();
  const seen = new Set<string>();
  let incomplete = inputIncomplete || excerpts.length > MAX_SOURCES;
  let inspected = 0;
  let linesInspected = 0;
  let unmatchedSources = 0;
  for (const source of excerpts.slice(0, MAX_SOURCES)) {
    if (!validSource(source)) { incomplete = true; continue; }
    const identity = JSON.stringify([source.runId, source.jobId, source.stepNumber, source.execution ?? null, source.stream]);
    if (seen.has(identity)) { incomplete = true; continue; }
    seen.add(identity);
    inspected++;
    if (source.truncated || source.text.length > MAX_CHARS) incomplete = true;
    const clipped = source.text.slice(0, MAX_CHARS);
    const lines = clipped.split(/\r\n|\n|\r/);
    if (lines.length > MAX_LINES) incomplete = true;
    let matched = false;
    for (let i = 0; i < Math.min(lines.length, MAX_LINES); i++) {
      // Do not classify a line whose suffix is missing because the source was clipped.
      if ((source.truncated || source.text.length > MAX_CHARS) && i === lines.length - 1) { incomplete = true; continue; }
      if (lines[i].length > MAX_LINE_CHARS) { incomplete = true; continue; }
      const line = lines[i].replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "");
      linesInspected++;
      for (const rule of RULES) {
        if (!rule.pattern.test(line)) continue;
        matched = true;
        const fingerprint = "cibridge-rules-v1:" + rule.id;
        let finding = groups.get(fingerprint);
        if (!finding) {
          finding = { fingerprint, rule_id: rule.id, category: rule.category, observation: "pattern_match",
            hypothesis: "possible_cause", confidence: rule.confidence, recommendation: rule.advice,
            occurrences: 0, evidence: [], evidence_limited: false };
          groups.set(fingerprint, finding);
        }
        finding.occurrences++;
        if (finding.evidence.length >= MAX_EVIDENCE_PER_GROUP) {
          finding.evidence_limited = true;
          continue;
        }
        finding.evidence.push({ run_id: source.runId, job_id: source.jobId, step_num: source.stepNumber,
          ...(source.execution === undefined ? {} : { execution: source.execution }), stream: source.stream,
          line_start: i + 1, line_end: i + 1 });
      }
    }
    if (!matched) unmatchedSources++;
  }
  return { analysis_version: 1, fingerprint_scope: "rule_family", data_trust: "untrusted_ci_output",
    method: "deterministic_pattern_match", confidence_basis: "rule_match_specificity_not_causal_probability", line_reference: "redacted_excerpt_1_based", coverage: { incomplete, sources_inspected: inspected,
      lines_inspected: linesInspected, unmatched_sources: unmatchedSources },
    root_cause_status: "unconfirmed", findings: [...groups.values()].sort((a, b) => a.rule_id < b.rule_id ? -1 : a.rule_id > b.rule_id ? 1 : 0) };
}
