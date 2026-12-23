import type { CiArtifact, CiArtifactContent, CiProjectScope, ReadOnlyCiProviderAdapter } from "./providers/contract";
import { StructuredEvidenceReadError } from "./security";

export const MAX_REPORT_ARTIFACTS_PER_JOB = 4;
export const MAX_REPORT_BYTES_PER_JOB = 500_000;

export interface JobReportArtifact {
  path?: string;
  size?: number;
  execution?: number;
  content?: string;
  error?: string;
}

export interface JobReportArtifactCollection {
  artifacts: JobReportArtifact[];
  incomplete: boolean;
  limitReached: boolean;
}

type ReportArtifactAdapter = Pick<ReadOnlyCiProviderAdapter, "listArtifacts" | "getArtifact" | "listObservedArtifacts">;

/** Collect bounded JUnit XML reports while preserving CircleCI parallel-execution identity. */
export async function collectJobReportArtifacts(
  adapter: ReportArtifactAdapter,
  scope: CiProjectScope,
  jobId: string
): Promise<JobReportArtifactCollection> {
  const artifacts: JobReportArtifact[] = [];
  let incomplete = false;
  let limitReached = false;
  let remainingBytes = MAX_REPORT_BYTES_PER_JOB;

  // Keep the existing bounded observation/query cost. If the returned page
  // cannot prove terminal pagination, distinguish unknown report inventory
  // from an actually empty inventory; never fetch extra pages implicitly.
  const observation = adapter.listObservedArtifacts
    ? await adapter.listObservedArtifacts(scope, jobId)
    : { items: await adapter.listArtifacts(scope, jobId), paginationVerified: false };
  const listed: CiArtifact[] = observation.items;
  if (observation.paginationVerified !== true) incomplete = true;
  const observedCandidates = listed.filter((artifact) => /(?:junit|test-results).*\.xml$/i.test(artifact.path));
  const coordinate = (artifact: CiArtifact) => JSON.stringify([artifact.path, artifact.execution ?? null]);
  const coordinateCounts = new Map<string, number>();
  const pathCounts = new Map<string, number>();
  const candidates: CiArtifact[] = [];
  for (const artifact of observedCandidates) {
    const key = coordinate(artifact);
    const count = coordinateCounts.get(key) ?? 0;
    if (count === 0) candidates.push(artifact);
    coordinateCounts.set(key, count + 1);
    pathCounts.set(artifact.path, (pathCounts.get(artifact.path) ?? 0) + 1);
  }
  if (candidates.length > MAX_REPORT_ARTIFACTS_PER_JOB) {
    incomplete = true;
    limitReached = true;
  }

  for (const artifact of candidates.slice(0, MAX_REPORT_ARTIFACTS_PER_JOB)) {
    // The existing retrieval operation selects path + optional execution.
    // Ambiguous observed coordinates are not independent report evidence;
    // disclose them once without repeatedly downloading the same selection.
    if ((coordinateCounts.get(coordinate(artifact)) ?? 0) > 1 ||
        (artifact.execution === undefined && (pathCounts.get(artifact.path) ?? 0) > 1)) {
      artifacts.push({
        path: artifact.path,
        ...(typeof artifact.execution === "number" ? { execution: artifact.execution } : {}),
        error: "Report artifact coordinates are ambiguous in the observed inventory."
      });
      incomplete = true;
      continue;
    }
    if (remainingBytes <= 0 || (typeof artifact.size === "number" && artifact.size > remainingBytes)) {
      incomplete = true;
      limitReached = true;
      continue;
    }

    try {
      const report: CiArtifactContent = await adapter.getArtifact(
        scope, jobId, artifact.path, remainingBytes, artifact.execution
      );
      const decodedBytes = new TextEncoder().encode(report.content).byteLength;
      const observedBytes = report.sourceBytesRead;
      if (observedBytes !== undefined && (!Number.isSafeInteger(observedBytes) || observedBytes < decodedBytes)) {
        artifacts.push({
          path: artifact.path,
          ...(typeof artifact.size === "number" ? { size: artifact.size } : {}),
          ...(typeof artifact.execution === "number" ? { execution: artifact.execution } : {}),
          error: "Retrieved report returned an invalid source byte count."
        });
        incomplete = true;
        break;
      }
      const actualBytes = observedBytes ?? decodedBytes;
      if (actualBytes > remainingBytes) {
        // The returned body already consumed the remaining budget. Stop
        // subsequent reads if the adapter violates its per-download contract.
        artifacts.push({
          path: artifact.path,
          ...(typeof artifact.size === "number" ? { size: artifact.size } : {}),
          ...(typeof artifact.execution === "number" ? { execution: artifact.execution } : {}),
          error: "Retrieved report exceeded the remaining byte budget."
        });
        incomplete = true;
        limitReached = true;
        break;
      }
      // Measure every returned body before accepting or rejecting its identity.
      remainingBytes -= actualBytes;
      if (report.path !== artifact.path ||
          (artifact.execution !== undefined && report.execution !== artifact.execution)) {
        // Never attach content to a different artifact path or parallel execution.
        // A known execution must be echoed by the provider response.
        artifacts.push({
          path: artifact.path,
          ...(typeof artifact.size === "number" ? { size: artifact.size } : {}),
          ...(typeof artifact.execution === "number" ? { execution: artifact.execution } : {}),
          error: "Retrieved report identity did not match the listed artifact."
        });
        incomplete = true;
        continue;
      }
      // Compare the initial inventory too; the subsequent scoped artifact
      // selection may observe a changed provider listing at the same path.
      // Re-encoding decoded text cannot establish exact source byte identity.
      if (typeof artifact.size === "number" && (observedBytes === undefined ||
          (report.truncated ? actualBytes > artifact.size : actualBytes !== artifact.size))) {
        artifacts.push({
          path: artifact.path,
          size: artifact.size,
          ...(typeof artifact.execution === "number" ? { execution: artifact.execution } : {}),
          error: "Retrieved report byte count did not match the listed artifact."
        });
        incomplete = true;
        continue;
      }
      artifacts.push({
        path: artifact.path,
        ...(typeof artifact.size === "number" ? { size: artifact.size } : {}),
        ...(typeof report.execution === "number" ? { execution: report.execution } : {}),
        content: report.content
      });
      if (report.truncated) incomplete = true;
    } catch (error) {
      // Structured decoding and re-listed size failures can occur only after
      // consuming provider bytes. Debit that observed count before collecting
      // independent evidence. Never disclose upstream content or raw errors.
      const observed = error instanceof StructuredEvidenceReadError ? error.sourceBytesRead : 0;
      const invalidCount = !Number.isSafeInteger(observed) || observed < 0;
      if (!invalidCount) remainingBytes -= observed;
      artifacts.push({
        path: artifact.path,
        ...(typeof artifact.size === "number" ? { size: artifact.size } : {}),
        ...(typeof artifact.execution === "number" ? { execution: artifact.execution } : {}),
        error: error instanceof StructuredEvidenceReadError && error.kind === "size"
          ? "Retrieved report byte count did not match the listed artifact."
          : "Unable to retrieve this report artifact."
      });
      incomplete = true;
      if (invalidCount || remainingBytes < 0) {
        if (remainingBytes < 0) limitReached = true;
        break;
      }
    }
  }

  return { artifacts, incomplete, limitReached };
}
