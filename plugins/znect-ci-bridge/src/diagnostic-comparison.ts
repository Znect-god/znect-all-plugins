// Original Cibridge comparison kernel; no network or persistent storage.
import type { analyzeDiagnosticExcerpts } from "./intelligent-diagnostics";
type Analysis = ReturnType<typeof analyzeDiagnosticExcerpts>;
export interface ComparisonSnapshot {
  projectId: string;
  connectionId: string;
  provider: string;
  runId: string;
  analysis: Analysis | null;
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
    compatible, incomplete: !compatible || a?.coverage.incomplete !== false || b?.coverage.incomplete !== false,
    resolution_verified: false, findings };
}
