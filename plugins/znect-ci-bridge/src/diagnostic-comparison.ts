// Original Cibridge comparison kernel; no network or persistent storage.
import type { analyzeDiagnosticExcerpts } from "./intelligent-diagnostics";
type Analysis = ReturnType<typeof analyzeDiagnosticExcerpts>;
export interface ComparisonSnapshot {
  projectId: string;
  connectionId: string;
  provider: string;
  runId: string;
  analysis: Analysis | null;
  runStatus?: string;
  branch?: string;
  createdAt?: string;
}
export function compareDiagnosticSnapshots(baseline: ComparisonSnapshot, current: ComparisonSnapshot) {
  if (baseline.projectId !== current.projectId || baseline.connectionId !== current.connectionId ||
      baseline.provider !== current.provider || baseline.runId === current.runId)
    throw new Error("Incompatible comparison scope or identical run.");
  const a = baseline.analysis, b = current.analysis;
  const compatible = a !== null && b !== null && a.analysis_version === b.analysis_version &&
    a.fingerprint_scope === b.fingerprint_scope;
  const old = new Map((a?.findings ?? []).map(f => [f.fingerprint, f]));
  const next = new Map((b?.findings ?? []).map(f => [f.fingerprint, f]));
  const fingerprints = [...new Set([...old.keys(), ...next.keys()])].sort();
  const findings = fingerprints.map(fingerprint => {
    const before = old.get(fingerprint), after = next.get(fingerprint);
    const status = !compatible ? "unknown" : before && after ? "repeated" :
      after ? (a.coverage.incomplete ? "baseline_unknown" : "newly_observed") :
      b.coverage.incomplete ? "current_unknown" : "not_observed";
    return { fingerprint, status, baseline_occurrences: before?.occurrences ?? null,
      current_occurrences: after?.occurrences ?? null,
      baseline_evidence: before?.evidence ?? [], current_evidence: after?.evidence ?? [] };
  });
  return { comparison_version: 1, baseline_run_id: baseline.runId, current_run_id: current.runId,
    scope: { project_id: baseline.projectId, connection_id: baseline.connectionId, provider: baseline.provider },
    baseline: { status: baseline.runStatus ?? null, created_at: baseline.createdAt ?? null },
    current: { status: current.runStatus ?? null, created_at: current.createdAt ?? null },
    branch_relation: baseline.branch && current.branch ? (baseline.branch === current.branch ? "same" : "different") : "unknown",
    attempt_identity: "not_available_in_run_model",
    comparison_basis: "observed_failed_step_rule_signatures_only",
    compatible, incomplete: !compatible || a?.coverage.incomplete !== false || b?.coverage.incomplete !== false,
    resolution_verified: false, findings };
}

// Only the authenticated internal diagnostic response may supply a snapshot.
// Identity is independently checked even when the response is partial. No raw
// log text, provider URL, commit message, or credential is retained.
export function snapshotFromDiagnostic(data: unknown, scope: Omit<ComparisonSnapshot, "analysis">): ComparisonSnapshot {
  if (!data || typeof data !== "object") throw new Error("Comparison diagnostic identity unavailable.");
  const d = data as Record<string, unknown>;
  const project = d.project as Record<string, unknown> | undefined;
  const connection = d.connection as Record<string, unknown> | undefined;
  const run = d.run as Record<string, unknown> | undefined;
  if (project?.id !== scope.projectId || project?.provider !== scope.provider ||
      connection?.id !== scope.connectionId || connection?.provider !== scope.provider ||
      run?.id !== scope.runId || run?.projectId !== scope.projectId)
    throw new Error("Comparison diagnostic identity mismatch or unavailable.");
  const raw = d.intelligent_diagnostics as (Analysis & {status?: string; scope?: string}) | undefined;
  const analysis = d.response_truncated !== true && raw?.status === "available" &&
    raw.scope === "observed_failed_step_log_excerpts_only" && raw.analysis_version === 1 &&
    raw.fingerprint_scope === "normalized_rule_signature" && typeof raw.coverage?.incomplete === "boolean" &&
    Array.isArray(raw.findings) && raw.findings.length <= 32 &&
    raw.findings.every(f => typeof f.fingerprint === "string" && f.fingerprint.startsWith("cibridge-rules-v1:") &&
      Number.isSafeInteger(f.occurrences) && f.occurrences > 0 && Array.isArray(f.evidence) &&
      f.evidence.length <= 8 && f.evidence.every(e => e.run_id === scope.runId)) ? raw : null;
  return {projectId:scope.projectId,connectionId:scope.connectionId,provider:scope.provider,runId:scope.runId,analysis,
    runStatus:typeof run.status==="string"?run.status:undefined,
    branch:typeof run.branch==="string"?run.branch:undefined,
    createdAt:typeof run.createdAt==="string"?run.createdAt:undefined};
}
