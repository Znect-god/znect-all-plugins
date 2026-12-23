import { createHash } from "node:crypto";
// Original Cibridge deterministic diagnostic rules. No network, commands, or AI provider.
// Consume only scoped, already redacted CI log excerpts. Never echo log text.
export type DiagnosticCategory = "configuration" | "dependency" | "compilation" | "test" | "network" | "resource" | "permission" | "infrastructure";
type Rule = { id: string; category: DiagnosticCategory; pattern: RegExp; confidence: "moderate" | "high"; advice: string };
const RULES: readonly Rule[] = [
  { id: "dependency-resolution", category: "dependency", pattern: /\b(?:could not resolve (?:all |the )?(?:dependencies|artifacts)|cannot find module|module not found|ERESOLVE|no matching version found)\b/i, confidence: "high", advice: "Review declared dependencies, lockfile and repository availability." },
  { id: "config-invalid", category: "configuration", pattern: /\b(?:invalid configuration|error parsing (?:config|ya?ml)|yaml syntax error|configuration file not found|config validation failed)\b/i, confidence: "high", advice: "Validate the configuration and required inputs against the selected CI schema." },
  { id: "compiler-error", category: "compilation", pattern: /\b(?:fatal error:|compilation (?:failed|error)|cannot find symbol|error TS\d{4,5}:|undefined reference to|unresolved reference:)/i, confidence: "moderate", advice: "Inspect the first compiler diagnostic and its referenced source location." },
  { id: "test-failure", category: "test", pattern: /\b(?:AssertionError|assertion failed|test suite failed|[1-9]\d* tests? failed|[1-9]\d* failed tests?)\b|\bFAILURES!!!/i, confidence: "moderate", advice: "Review the failing test and its structured report; distinguish test failure from setup failure." },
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
const MAX_GROUPS = 32;
const MAX_CAUSAL_HYPOTHESES = 12;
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
export interface GithubCombinedLogExcerpt {runId:string;jobId:string;stepNumber:null;execution?:never;stream:"combined";text:string;truncated?:boolean}
type LogExcerpt=DiagnosticLogExcerpt|GithubCombinedLogExcerpt;
type Evidence = { run_id: string; job_id: string; step_num: number|null; execution?: number; stream: "stdout" | "stderr"|"combined"; line_start: number; line_end: number };
type Finding = { fingerprint: string; family_fingerprint: string; rule_id: string; signature: string; category: DiagnosticCategory; observation: "pattern_match"; hypothesis: "possible_cause"; confidence: "moderate" | "high"; recommendation: string; occurrences: number; evidence: Evidence[]; evidence_limited: boolean };
type CausalHypothesis = { candidate_fingerprint: string; potential_secondary_fingerprint: string; candidate_evidence: Evidence; secondary_evidence: Evidence; basis: "same_excerpt_order_only"; confidence: "low" };
// The matched text is constrained by the enumerated rule vocabulary. Normalize
// variable counts, retain only allowlisted TypeScript and HTTP codes.
function signatureFor(rule: Rule, match: string): string {
  const compilerCode = /^error TS(\d{4,5}):$/i.exec(match);
  if (rule.id === "compiler-error" && compilerCode) return "ts" + compilerCode[1];
  const httpStatus=/^HTTP (401|403)$/i.exec(match);
  if(rule.id==="access-denied" && httpStatus)return "http"+httpStatus[1];
  if(rule.id==="test-failure" && /^[1-9]\d* (?:tests? failed|failed tests?)$/i.test(match))return "failed_test_count";
  return match.toLowerCase().replace(/\d+/g,"n").replace(/[^a-z_]+/g,"_").replace(/^_+|_+$/g,"");
}
function validSource(s: LogExcerpt,combined:boolean): boolean {
  if(combined)return s.stream==="combined"&&s.stepNumber===null&&s.execution===undefined&&/^gha-run:[1-9][0-9]*:[1-9][0-9]*$/.test(s.runId)&&s.jobId.startsWith(s.runId.replace("gha-run:","gha-job:")+":")&&/^gha-job:[1-9][0-9]*:[1-9][0-9]*:[1-9][0-9]*$/.test(s.jobId)&&ID.test(s.runId)&&ID.test(s.jobId)&&typeof s.text==="string";
  if(s.stream==="combined")return false;
  return typeof s.runId === "string" && ID.test(s.runId) && typeof s.jobId === "string" && ID.test(s.jobId) &&
    Number.isSafeInteger(s.stepNumber) && s.stepNumber >= 0 &&
    (s.execution === undefined || (Number.isSafeInteger(s.execution) && s.execution >= 0)) &&
    (s.stream === "stdout" || s.stream === "stderr") && typeof s.text === "string";
}
// Strip terminal command payload for rule matching only. Keep the original
// physical excerpt line number as the evidence coordinate. Unlike the full
// normalized log transport, OSC can span physical lines here without merging
// their coordinates. Unknown or malformed commands make the remaining source
// uncertain rather than exposing their payload as diagnostic findings.
function visibleDiagnosticLine(raw:string,initial:"plain"|"osc"):{
  text:string;next:"plain"|"osc";
}|null {
  let state:"plain"|"escape"|"csi"|"osc"|"osc_escape"=initial;
  let visible="";
  for(let i=0;i<raw.length;i++){
    const ch=raw[i];
    if(state==="plain"){
      if(ch==="\x1b")state="escape";
      else if(ch==="\x9b")state="csi";
      else if(ch==="\x9d")state="osc";
      else if(["\x90","\x98","\x9e","\x9f"].includes(ch))return null;
      else if(ch!=="\x9c")visible+=ch;
    }else if(state==="escape"){
      if(ch==="[")state="csi";
      else if(ch==="]")state="osc";
      else return null;
    }else if(state==="csi"){
      const code=ch.charCodeAt(0);
      if(code>=0x40&&code<=0x7e)state="plain";
      else if(code<0x20||code>0x3f)return null;
    }else if(state==="osc"){
      if(ch==="\x07"||ch==="\x9c")state="plain";
      else if(ch==="\x1b")state="osc_escape";
    }else{
      if(ch!=="\\")return null;
      state="plain";
    }
  }
  return state==="plain"||state==="osc"?{text:visible,next:state}:null;
}
export function analyzeDiagnosticExcerpts(excerpts: readonly DiagnosticLogExcerpt[], inputIncomplete: boolean) {return analyzeExcerpts(excerpts,inputIncomplete,false);}
export function analyzeGithubCombinedExcerpts(excerpts:readonly GithubCombinedLogExcerpt[],inputIncomplete:boolean){return analyzeExcerpts(excerpts,inputIncomplete,true);}
function analyzeExcerpts(excerpts:readonly LogExcerpt[],inputIncomplete:boolean,combined:boolean) {
  const groups = new Map<string, Finding>();
  const seen = new Set<string>();
  const causalHypotheses: CausalHypothesis[] = [];
  let findingsLimited = false;
  let causalHypothesesLimited = false;
  let runId: string | undefined;
  let incomplete = inputIncomplete || excerpts.length > MAX_SOURCES;
  let inspected = 0;
  let linesInspected = 0;
  let unmatchedSources = 0;
  for (const source of excerpts.slice(0, MAX_SOURCES)) {
    if (!validSource(source,combined) || (runId !== undefined && source.runId !== runId)) { incomplete = true; continue; }
    runId = source.runId;
    const identity = JSON.stringify([source.runId, source.jobId, source.stepNumber, source.execution ?? null, source.stream]);
    if (seen.has(identity)) { incomplete = true; continue; }
    seen.add(identity);
    inspected++;
    if (source.truncated || source.text.length > MAX_CHARS) incomplete = true;
    const clipped = source.text.slice(0, MAX_CHARS);
    const endedLine = /[\r\n]$/.test(clipped);
    const lines = clipped ? clipped.split(/\r\n|\n|\r/) : [];
    // A terminal line separator completes the preceding physical line;
    // split() otherwise invents an extra empty line and false cap overflow.
    if (endedLine) lines.pop();
    const clippedSuffix = (source.truncated || source.text.length > MAX_CHARS) && !endedLine;
    if (lines.length > MAX_LINES) incomplete = true;
    let matched = false;
    let terminal:"plain"|"osc"="plain";
    const firstEvidence = new Map<string,{category: DiagnosticCategory;evidence: Evidence}>();
    for (let i = 0; i < Math.min(lines.length, MAX_LINES); i++) {
      // Do not classify a line whose suffix is missing because the source was clipped.
      if (clippedSuffix && i === lines.length - 1) { incomplete = true; continue; }
      // Even if an overlong line is excluded from matching, observe its
      // terminal state to avoid treating a later command continuation as text.
      const display=visibleDiagnosticLine(lines[i],terminal);
      if(!display){incomplete=true;break;}
      terminal=display.next;
      if (lines[i].length > MAX_LINE_CHARS) { incomplete = true; continue; }
      const line=display.text;
      linesInspected++;
      for (const rule of RULES) {
        const match = rule.pattern.exec(line);
        if (!match) continue;
        matched = true;
        const familyFingerprint = "cibridge-rules-v1:" + rule.id;
        const signature = signatureFor(rule,match[0]);
        const fingerprint = familyFingerprint + ":" + signature;
        let finding = groups.get(fingerprint);
        if (!finding) {
          if (groups.size >= MAX_GROUPS) { incomplete = true; findingsLimited = true; continue; }
          finding = { fingerprint, family_fingerprint: familyFingerprint, rule_id: rule.id, signature, category: rule.category, observation: "pattern_match",
            hypothesis: "possible_cause", confidence: rule.confidence, recommendation: rule.advice,
            occurrences: 0, evidence: [], evidence_limited: false };
          groups.set(fingerprint, finding);
        }
        finding.occurrences++;
        const evidence: Evidence = { run_id: source.runId, job_id: source.jobId, step_num: source.stepNumber,
          ...(source.execution === undefined ? {} : { execution: source.execution }), stream: source.stream,
          line_start: i + 1, line_end: i + 1 };
        if (!firstEvidence.has(fingerprint)) firstEvidence.set(fingerprint,{category:rule.category,evidence});
        if (finding.evidence.length >= MAX_EVIDENCE_PER_GROUP) {
          finding.evidence_limited = true;
          continue;
        }
        finding.evidence.push(evidence);
      }
    }
    if(terminal!=="plain")incomplete=true;
    if (!matched) unmatchedSources++;
    // Chronology is comparable only within one excerpt, not across stdout/stderr
    // or jobs. A preceding environment/dependency error may explain a later
    // compiler/test marker, but temporal order alone never establishes causation.
    for (const [secondaryFingerprint,secondary] of firstEvidence) {
      if (secondary.category!=="compilation" && secondary.category!=="test") continue;
      const candidate = [...firstEvidence.entries()].find(([,entry]) =>
        ["configuration","dependency","resource","permission","network","infrastructure"].includes(entry.category) &&
        entry.evidence.line_start < secondary.evidence.line_start);
      if (!candidate) continue;
      if (causalHypotheses.length>=MAX_CAUSAL_HYPOTHESES) { causalHypothesesLimited=true; incomplete=true; continue; }
      causalHypotheses.push({candidate_fingerprint:candidate[0],potential_secondary_fingerprint:secondaryFingerprint,
        candidate_evidence:candidate[1].evidence,secondary_evidence:secondary.evidence,
        basis:"same_excerpt_order_only",confidence:"low"});
    }
  }
  return { analysis_version: 1, fingerprint_scope: "normalized_rule_signature", data_trust: "untrusted_ci_output",
    method: "deterministic_pattern_match", count_scope: "first_match_per_rule_per_line", confidence_basis: "rule_match_specificity_not_causal_probability", line_reference: "redacted_excerpt_1_based", coverage: { incomplete, sources_inspected: inspected,
      lines_inspected: linesInspected, unmatched_sources: unmatchedSources, findings_limited:findingsLimited, causal_hypotheses_limited:causalHypothesesLimited },
    root_cause_status: "unconfirmed", causal_hypotheses:causalHypotheses, findings: [...groups.values()].sort((a, b) => a.fingerprint < b.fingerprint ? -1 : a.fingerprint > b.fingerprint ? 1 : 0) };
}

// Report-local coordinate references; not immutable log snapshots or cross-report cursors.
export function compactDiagnosticAnalysis(analysis: ReturnType<typeof analyzeDiagnosticExcerpts>) {
  const evidence: Evidence[] = [];
  const ids = new Map<string, number>();
  const reference = (item: Evidence): number => {
    const key = JSON.stringify([item.run_id,item.job_id,item.step_num,item.execution ?? null,item.stream,item.line_start,item.line_end]);
    const existing = ids.get(key);
    if (existing !== undefined) return existing;
    const id = evidence.length;
    evidence.push(item);
    ids.set(key,id);
    return id;
  };
  const {findings,causal_hypotheses,...metadata} = analysis;
  return {...metadata,evidence_reference_scope:"this_report_only",evidence,
    findings: findings.map(({evidence:items,...finding})=>({...finding,evidence_ids:items.map(reference)})),
    causal_hypotheses: causal_hypotheses.map(({candidate_evidence,secondary_evidence,...hypothesis})=>({
      ...hypothesis,candidate_evidence_id:reference(candidate_evidence),secondary_evidence_id:reference(secondary_evidence)
    }))};
}

// A checkpoint is a client comparison hint, never a credential, signed receipt,
// immutable provider snapshot, or permission to skip re-authentication or reads.
export const COMPACT_CHECKPOINT_PATTERN = /^v1\.[a-f0-9]{64}\.[a-f0-9]{64}\.[a-f0-9]{64}$/;
function compactHash(value:unknown):string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export function compactCheckpointScope(projectId:string,connectionId:string,provider:string,nativeProject:string,runId:string,observed:boolean):string {
  return compactHash(["cibridge-compact-checkpoint-v1",projectId,connectionId,provider,nativeProject,runId,observed?"observed":"strict"]);
}
export function compactDiagnosticDelivery<TSummary,TAnalysis>(scope:string,summary:TSummary,analysis:TAnalysis,previous?:string) {
  if(previous!==undefined&&(!COMPACT_CHECKPOINT_PATTERN.test(previous)||previous.split(".")[1]!==scope))
    throw new Error("Incompatible compact checkpoint.");
  const summaryHash=compactHash(summary),analysisHash=compactHash(analysis);
  const old=previous?.split(".");
  const unchanged:("diagnostics_summary"|"intelligent_diagnostics")[]=[];
  if(old?.[2]===summaryHash)unchanged.push("diagnostics_summary");
  if(old?.[3]===analysisHash)unchanged.push("intelligent_diagnostics");
  return {checkpoint:"v1."+scope+"."+summaryHash+"."+analysisHash,
    checkpoint_kind:"client_comparison_hint",delivery:previous===undefined?"full":"delta",
    unchanged_sections:unchanged,
    ...(unchanged.includes("diagnostics_summary")?{}:{diagnostics_summary:summary}),
    ...(unchanged.includes("intelligent_diagnostics")?{}:{intelligent_diagnostics:analysis})};
}
