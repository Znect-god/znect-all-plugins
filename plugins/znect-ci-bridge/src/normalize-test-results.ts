import { blankJsonlLine, parseStructuredJsonlRecord } from "../scripts/report-json.mjs";

export type NormalizedTestStatus = "passed" | "failed" | "skipped" | "unknown";

export interface NormalizedTestCase {
  name: string;
  classname: string;
  file: string;
  status: NormalizedTestStatus;
  execution?: number;
  source: "circleci_jsonl" | "junit_xml";
}

export interface NormalizedTestSummary {
  status: "available" | "partial" | "unavailable" | "empty";
  sources: "jsonl_and_junit" | "jsonl_only" | "junit_only" | "none";
  count_scope: "observed_records";
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  unknown: number;
  jsonl_records: number;
  junit_records: number;
  duplicate_reports_removed: number;
  duplicate_identities_retained: number;
  ambiguous_duplicate_groups: number;
  conflicting_statuses: number;
  malformed_jsonl_records: number;
  malformed_junit_reports: number;
  incomplete: boolean;
}

export interface JunitReportInput {
  content?: string;
  execution?: number;
  error?: string;
}

export interface NormalizeJobTestResultsInput {
  jsonl?: string;
  jsonlTruncated?: boolean;
  jsonlUnavailable?: boolean;
  junitIncomplete?: boolean;
  junitArtifacts?: JunitReportInput[];
}

const MAX_JSONL_CHARS = 200_000;
const MAX_JUNIT_CHARS = 500_000;
const MAX_TEST_CASES = 10_000;
const MAX_XML_TOKENS = 50_000;
const MAX_XML_DEPTH = 64;

interface ParsedTests {
  tests: NormalizedTestCase[];
  malformed: number;
  truncated: boolean;
  declaredCountsIncomplete?: boolean;
  conflictingOutcomeAliases?: number;
}

function normalizeStatus(value: unknown): NormalizedTestStatus {
  if (typeof value !== "string") return "unknown";
  switch (value.trim().toLowerCase()) {
    case "success":
    case "passed":
    case "pass":
      return "passed";
    case "failure":
    case "failed":
    case "error":
      return "failed";
    case "skipped":
    case "skip":
    case "pending":
      return "skipped";
    default:
      return "unknown";
  }
}

function readExecution(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
}

function testIdentity(test: NormalizedTestCase): string {
  // CircleCI JSONL may omit file while JUnit includes it; classname + name is
  // the common identity, with file used as a conflict guard when both exist.
  return JSON.stringify([test.classname, test.name]);
}

function parseJsonl(content: string | undefined, alreadyTruncated: boolean): ParsedTests {
  if (!content) return { tests: [], malformed: 0, truncated: alreadyTruncated };
  const clipped = content.length > MAX_JSONL_CHARS;
  const bounded = clipped ? content.slice(0, MAX_JSONL_CHARS) : content;
  const lines = bounded.split(/\r?\n/);
  const tests: NormalizedTestCase[] = [];
  let malformed = 0;
  let conflictingOutcomeAliases = 0;
  let truncated = alreadyTruncated || clipped;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (blankJsonlLine(line)) continue;
    if (tests.length >= MAX_TEST_CASES) {
      truncated = true;
      break;
    }
    let value: unknown;
    try {
      value = parseStructuredJsonlRecord(line);
    } catch {
      // A clipped final fragment is not evidence that the upstream JSONL
      // record was malformed. Keep the known truncation flag and count only
      // malformed complete lines, while preserving valid parsed EOF records.
      if (!(truncated && index === lines.length - 1)) malformed++;
      continue;
    }
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      malformed++;
      continue;
    }
    const record = value as Record<string, unknown>;
    // Whitespace within a decoded identity is data, including its edges.
    // Validate the actual name length and retain its exact value so JUnit
    // reconciliation cannot collapse distinct tests or split identical ones.
    const name = typeof record.name === "string" ? record.name : "";
    if (!name.trim() || name.length > 1024) {
      malformed++;
      continue;
    }
    const classnameValue = record.classname ?? record.className;
    const classAliases=[record.classname,record.className].filter(v=>v!==undefined&&v!==null);
    const fileValue = record.file;
    // Aliases describe the same identity. Do not select one contradictory
    // spelling and later merge a different JUnit record under that identity.
    if (classAliases.some(v=>typeof v!=="string"||v.length>1024) ||
        (typeof record.classname==="string"&&typeof record.className==="string"&&record.classname!==record.className) ||
        (classnameValue !== undefined && typeof classnameValue !== "string") ||
        (fileValue !== undefined && typeof fileValue !== "string") ||
        (typeof fileValue === "string" && fileValue.length > 2048)) {
      malformed++;
      continue;
    }
    const classname = typeof classnameValue === "string" ? classnameValue : "";
    const file = typeof fileValue === "string" ? fileValue : "";
    const execution = readExecution(record.execution);
    if (record.execution !== undefined && execution === undefined) {
      malformed++;
      continue;
    }
    // Keep CircleCI's canonical result, but differing known result/status
    // aliases are contradictory evidence (like a conflicting JUnit status).
    const resultStatus=normalizeStatus(record.result),statusAlias=normalizeStatus(record.status);
    if(resultStatus!=="unknown"&&statusAlias!=="unknown"&&resultStatus!==statusAlias)conflictingOutcomeAliases++;
    tests.push({
      name,
      classname,
      file,
      status: normalizeStatus(record.result ?? record.status),
      ...(execution !== undefined ? { execution } : {}),
      source: "circleci_jsonl"
    });
  }
  return { tests, malformed, truncated, conflictingOutcomeAliases };
}

// JUnit XML uses the XML 1.0 character set. In Unicode mode the surrogate
// range catches only isolated UTF-16 halves, not valid supplementary pairs.
const INVALID_XML_CHAR = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/u;

function decodeXmlEntities(value: string): string {
  // Tokenize source references in one pass. XML entity names and the numeric
  // hexadecimal prefix are case-sensitive; the hex digits themselves are not.
  // A decoded ampersand remains literal text, never a second entity.
  return value.replace(/&(?:(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);)?/g, (_entity, token: string | undefined) => {
    if (token === undefined) throw new Error("Unsupported or incomplete XML entity reference.");
    const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
    if (token[0] !== "#") return named[token];
    const codePoint = token[1] === "x"
      ? Number.parseInt(token.slice(2), 16)
      : Number.parseInt(token.slice(1), 10);
    if (!Number.isInteger(codePoint) || codePoint < 1 || codePoint > 0x10ffff) {
      throw new Error("Invalid XML character reference.");
    }
    const decoded = String.fromCodePoint(codePoint);
    if (INVALID_XML_CHAR.test(decoded)) throw new Error("Invalid XML character reference.");
    return decoded;
  });
}

function findXmlTagEnd(source: string, start: number): number {
  let quote: string | null = null;
  for (let index = start; index < source.length; index++) {
    const char = source[index];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ">") {
      return index;
    }
  }
  return -1;
}

// XML S is only space, tab, carriage return and line feed. JavaScript
// whitespace also accepts NBSP and other characters that are not markup separators.
const XML_SPACE = /[ \t\r\n]/;
const NON_XML_SPACE = /[^ \t\r\n]/;

// Processing instructions and the declaration may be ignored as JUnit
// records, but malformed lexical markup invalidates the XML document.
// XML 1.0 NameStartChar / NameChar are independent of JS identifier rules.
const XML_PI_TARGET = /^[:A-Z_a-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u02ff\u0370-\u037d\u037f-\u1fff\u200c-\u200d\u2070-\u218f\u2c00-\u2fef\u3001-\ud7ff\uf900-\ufdcf\ufdf0-\ufffd\u{10000}-\u{effff}][:\-\.0-9A-Z_a-z\u00b7\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u02ff\u0300-\u036f\u0370-\u037d\u037f-\u1fff\u200c-\u200d\u203f-\u2040\u2070-\u218f\u2c00-\u2fef\u3001-\ud7ff\uf900-\ufdcf\ufdf0-\ufffd\u{10000}-\u{effff}]*$/u;
const XML_DECLARATION = /^xml[ \t\r\n]+version[ \t\r\n]*=[ \t\r\n]*(?:"1\.0"|'1\.0')(?:[ \t\r\n]+encoding[ \t\r\n]*=[ \t\r\n]*(?:"[A-Za-z][A-Za-z0-9._-]*"|'[A-Za-z][A-Za-z0-9._-]*'))?(?:[ \t\r\n]+standalone[ \t\r\n]*=[ \t\r\n]*(?:"(?:yes|no)"|'(?:yes|no)'))?[ \t\r\n]*$/;


function parseXmlAttributes(source: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  let index = 0;
  while (index < source.length) {
    const beforeSpace = index;
    while (XML_SPACE.test(source[index] ?? "")) index++;
    if (index >= source.length) break;
    if (index === beforeSpace) throw new Error("Missing XML attribute separator.");
    const nameMatch = /^[A-Za-z_][A-Za-z0-9_.:-]*/.exec(source.slice(index));
    if (!nameMatch) throw new Error("Invalid XML attribute name.");
    const name = nameMatch[0];
    index += name.length;
    while (XML_SPACE.test(source[index] ?? "")) index++;
    if (source[index] !== "=") throw new Error("Invalid XML attribute assignment.");
    index++;
    while (XML_SPACE.test(source[index] ?? "")) index++;
    const quote = source[index];
    if (quote !== '"' && quote !== "'") throw new Error("Unquoted XML attribute.");
    index++;
    const end = source.indexOf(quote, index);
    if (end < 0) throw new Error("Unterminated XML attribute.");
    if (Object.prototype.hasOwnProperty.call(attributes, name)) throw new Error("Duplicate XML attribute.");
    const rawValue = source.slice(index, end);
    if (rawValue.includes("<")) throw new Error("Unescaped less-than sign in XML attribute.");
    // XML 1.0 CDATA attributes normalize source CRLF/CR/LF/TAB to spaces,
    // before resolving references. Referenced whitespace remains literal.
    attributes[name] = decodeXmlEntities(rawValue.replace(/\r\n|[\r\n\t]/g, " "));
    index = end + 1;
  }
  return attributes;
}

/** Strict, bounded JUnit subset parser: no DTDs, external entities or network resolution. */
function parseJunitXml(content: string, execution?: number): ParsedTests {
  const tests: NormalizedTestCase[] = [];
  const stack: string[] = [];
  let malformed = 0;
  let tokens = 0;
  // A single leading Unicode BOM may precede the document, never other
  // non-XML-space separators between or after markup.
  const documentStart = content.startsWith("\uFEFF") ? 1 : 0;
  let index = documentStart;
  let rootSeen = false;
  let rootClosed = false;
  type ObservedCase = { name: string; classname: string; file: string; status: NormalizedTestStatus; failureObserved: boolean; errorObserved: boolean };
  let current: ObservedCase | null = null;
  const countKeys = ["tests", "failures", "errors", "skipped"] as const;
  type CountKey = typeof countKeys[number];
  type Counts = Record<CountKey, number>;
  type DeclaredCounts = Record<CountKey, number | null | undefined>;
  const emptyCounts = (): Counts => ({ tests: 0, failures: 0, errors: 0, skipped: 0 });
  const observed = emptyCounts();
  type SuiteObservation = { name: string; start: Counts; direct: Counts; declared: DeclaredCounts };
  const suiteObservations: SuiteObservation[] = [];
  let declaredCountsIncomplete = false;
  const readDeclared = (raw: string | undefined): number | null | undefined => {
    if (raw === undefined) return undefined;
    const trimmed = raw.trim();
    const value = Number(trimmed);
    return /^\d+$/.test(trimmed) && Number.isSafeInteger(value) ? value : null;
  };
  const observeSuiteEnd = (suite: SuiteObservation) => {
    const matches = (count: (key: CountKey) => number) => countKeys.every(key =>
      suite.declared[key] === undefined || suite.declared[key] === count(key));
    // Accept one coherent projection: direct cases OR all descendants.
    // A testsuites envelope is an aggregate. Declarations never manufacture
    // records or override an observed outcome.
    if (!matches(key => observed[key] - suite.start[key]) &&
        (suite.name === "testsuites" || !matches(key => suite.direct[key]))) {
      declaredCountsIncomplete = true;
    }
  };
  const finishTestCase = (value: ObservedCase) => {
    const { failureObserved, errorObserved, ...test } = value;
    tests.push({ ...test, ...(execution !== undefined ? { execution } : {}), source: "junit_xml" });
    // Count each marker type at most once per observed testcase; retain the
    // existing final status (failure/error wins over skipped) in the result.
    for (const counts of [observed, suiteObservations[suiteObservations.length - 1].direct]) {
      counts.tests++;
      if (failureObserved) counts.failures++;
      if (errorObserved) counts.errors++;
      if (test.status === "skipped") counts.skipped++;
    }
    if (tests.length > MAX_TEST_CASES) throw new Error("JUnit testcase limit exceeded.");
  };

  try {
    if (INVALID_XML_CHAR.test(content)) throw new Error("Invalid XML character.");
    while (index < content.length) {
      const open = content.indexOf("<", index);
      if (open < 0) {
        if (stack.length === 0 && NON_XML_SPACE.test(content.slice(index))) {
          throw new Error("Non-whitespace content outside the XML root element.");
        }
        break;
      }
      const characterData = content.slice(index, open);
      if (stack.length === 0 && NON_XML_SPACE.test(characterData)) {
        throw new Error("Non-whitespace content outside the XML root element.");
      }
      if (stack.length > 0) {
        // Character data, unlike comments or CDATA, may not contain malformed
        // entity references or an unescaped CDATA closing delimiter.
        if (characterData.includes("]]>")) throw new Error("Invalid XML character data.");
        if (characterData.includes("&")) decodeXmlEntities(characterData);
      }
      index = open;
      if (content.startsWith("<!--", index)) {
        const end = content.indexOf("-->", index + 4);
        if (end < 0) throw new Error("Unterminated XML comment.");
        const comment = content.slice(index + 4, end);
        if (comment.includes("--") || comment.endsWith("-")) throw new Error("Malformed XML comment.");
        index = end + 3;
        continue;
      }
      if (content.startsWith("<![CDATA[", index)) {
        if (stack.length === 0) throw new Error("CDATA is not allowed outside the XML root element.");
        const end = content.indexOf("]]>", index + 9);
        if (end < 0) throw new Error("Unterminated XML CDATA.");
        index = end + 3;
        continue;
      }
      if (content.startsWith("<?", index)) {
        const end = content.indexOf("?>", index + 2);
        if (end < 0) throw new Error("Unterminated XML processing instruction.");
        const instruction = content.slice(index + 2, end);
        const target = instruction.split(XML_SPACE, 1)[0];
        if (!XML_PI_TARGET.test(target)) throw new Error("Invalid XML processing instruction target.");
        if (target.toLowerCase() === "xml" &&
            (index !== documentStart || !XML_DECLARATION.test(instruction))) {
          throw new Error("Malformed or misplaced XML declaration.");
        }
        index = end + 2;
        continue;
      }
      if (/^<!DOCTYPE|^<!ENTITY/i.test(content.slice(index))) {
        throw new Error("DTD and entity declarations are not supported.");
      }
      if (content.startsWith("<!", index)) throw new Error("Unsupported XML declaration.");

      const close = findXmlTagEnd(content, index + 1);
      if (close < 0) throw new Error("Unterminated XML tag.");
      const raw = content.slice(index + 1, close);
      index = close + 1;
      tokens++;
      if (tokens > MAX_XML_TOKENS) throw new Error("XML token limit exceeded.");

      if (raw.startsWith("/")) {
        const closingName = /^\/([A-Za-z_][A-Za-z0-9_.:-]*)[ \t\r\n]*$/.exec(raw);
        if (!closingName || stack.pop() !== closingName[1]) {
          throw new Error("Mismatched XML closing tag.");
        }
        const name = closingName[1];
        if (name === "testcase" && current) {
          finishTestCase(current);
          current = null;
        }
        if (name === "testsuite" || name === "testsuites") {
          const suite = suiteObservations.pop();
          if (!suite || suite.name !== name) throw new Error("Mismatched JUnit suite inventory.");
          observeSuiteEnd(suite);
        }
        if (stack.length === 0) rootClosed = true;
        continue;
      }

      const selfClosing = raw.endsWith("/");
      const body = selfClosing ? raw.slice(0, -1) : raw;
      const nameMatch = /^([A-Za-z_][A-Za-z0-9_.:-]*)([\s\S]*)$/.exec(body);
      if (!nameMatch) throw new Error("Invalid XML opening tag.");
      const name = nameMatch[1];
      const attrs = parseXmlAttributes(nameMatch[2]);
      if (!rootSeen) {
        if (name !== "testsuite" && name !== "testsuites") {
          throw new Error("JUnit XML root must be testsuite or testsuites.");
        }
        rootSeen = true;
      } else if (rootClosed || stack.length === 0) {
        throw new Error("Multiple XML root elements.");
      }

      const parent = stack[stack.length - 1];
      // Only suite inventory participates in test counts. XML-shaped output
      // or extension metadata cannot introduce additional tests or outcomes.
      if ((name === "testsuite" || name === "testsuites") && parent !== undefined &&
          parent !== "testsuite" && parent !== "testsuites") {
        throw new Error("JUnit suite is outside the suite inventory.");
      }
      if (name === "testsuite" || name === "testsuites") {
        const declared = {
          tests: readDeclared(attrs.tests), failures: readDeclared(attrs.failures),
          errors: readDeclared(attrs.errors), skipped: readDeclared(attrs.skipped)
        };
        const suite = { name, start: { ...observed }, direct: emptyCounts(), declared };
        if (selfClosing) observeSuiteEnd(suite);
        else suiteObservations.push(suite);
      }
      if (name === "testcase") {
        if (current || parent !== "testsuite") throw new Error("JUnit testcase is outside a testsuite.");
        const testName = attrs.name;
        if (!testName || testName.length > 1024) throw new Error("JUnit testcase has no valid name.");
        if ((attrs.classname?.length ?? 0) > 1024 || (attrs.file?.length ?? 0) > 2048) {
          throw new Error("JUnit testcase identity exceeds the configured limit.");
        }
        current = {
          name: testName,
          classname: attrs.classname ?? "",
          file: attrs.file ?? "",
          status: "passed",
          failureObserved: false,
          errorObserved: false
        };
      } else if (current && parent === "testcase" && (name === "failure" || name === "error")) {
        current.status = "failed";
        if (name === "failure") current.failureObserved = true;
        if (name === "error") current.errorObserved = true;
      } else if (current && parent === "testcase" && name === "skipped" && current.status !== "failed") {
        current.status = "skipped";
      }

      if (!selfClosing) {
        stack.push(name);
        if (stack.length > MAX_XML_DEPTH) throw new Error("XML nesting limit exceeded.");
      } else if (name === "testcase" && current) {
        finishTestCase(current);
        current = null;
      }
      if (selfClosing && stack.length === 0) rootClosed = true;
    }
    if (!rootSeen || !rootClosed || stack.length !== 0 || suiteObservations.length !== 0 || current) {
      throw new Error("Incomplete JUnit XML document.");
    }
    if (tests.length > MAX_TEST_CASES) throw new Error("JUnit testcase limit exceeded.");
    return { tests, malformed, truncated: false, declaredCountsIncomplete };
  } catch {
    malformed = 1;
    return { tests: [], malformed, truncated: false };
  }
}

function reconcileTests(jsonl: NormalizedTestCase[], junit: NormalizedTestCase[]) {
  const jsonByIdentity = new Map<string, NormalizedTestCase[]>();
  const junitByIdentity = new Map<string, NormalizedTestCase[]>();
  for (const test of jsonl) {
    const key = testIdentity(test);
    const group = jsonByIdentity.get(key);
    if (group) group.push(test);
    else jsonByIdentity.set(key, [test]);
  }
  for (const test of junit) {
    const key = testIdentity(test);
    const group = junitByIdentity.get(key);
    if (group) group.push(test);
    else junitByIdentity.set(key, [test]);
  }

  const removed = new Set<NormalizedTestCase>();
  let duplicateReportsRemoved = 0;
  let conflictingStatuses = 0;
  let ambiguousDuplicateGroups = 0;
  for (const [key, jsonTests] of jsonByIdentity) {
    const junitTests = junitByIdentity.get(key) ?? [];
    // Only reconcile a one-to-one identity. Repeated names can be real retries
    // or executions on separate shards, so ambiguous groups are never collapsed.
    if (junitTests.length === 0) continue;
    if (jsonTests.length !== 1 || junitTests.length !== 1) {
      ambiguousDuplicateGroups++;
      continue;
    }
    const jsonTest = jsonTests[0];
    const junitTest = junitTests[0];
    if (jsonTest.execution !== undefined && junitTest.execution !== undefined &&
        jsonTest.execution !== junitTest.execution) continue;
    if (jsonTest.file && junitTest.file && jsonTest.file !== junitTest.file) continue;
    removed.add(junitTest);
    duplicateReportsRemoved++;
    if (jsonTest.status === "unknown" && junitTest.status !== "unknown") {
      jsonTest.status = junitTest.status;
    } else if (jsonTest.status !== "unknown" && junitTest.status !== "unknown" &&
        jsonTest.status !== junitTest.status) {
      conflictingStatuses++;
    }
  }
  return {
    tests: [...jsonl, ...junit.filter((test) => !removed.has(test))],
    duplicateReportsRemoved,
    ambiguousDuplicateGroups,
    conflictingStatuses
  };
}

/** Combine CircleCI JSONL and per-execution JUnit reports without collapsing ambiguous retries/shards. */
export function normalizeJobTestResults(input: NormalizeJobTestResultsInput): NormalizedTestSummary {
  const json = parseJsonl(input.jsonl, input.jsonlTruncated === true);
  const junitReports = input.junitArtifacts ?? [];
  const junitTests: NormalizedTestCase[] = [];
  let malformedJunitReports = 0;
  let junitAvailable = false;
  let junitChars = 0;
  let incomplete = json.truncated || json.malformed > 0 || input.jsonlUnavailable === true || input.junitIncomplete === true;

  for (const report of junitReports) {
    if (report.error || typeof report.content !== "string") {
      malformedJunitReports++;
      incomplete = true;
      continue;
    }
    const remaining = MAX_JUNIT_CHARS - junitChars;
    if (remaining <= 0 || report.content.length > remaining) {
      malformedJunitReports++;
      incomplete = true;
      continue;
    }
    const execution = readExecution(report.execution);
    if (report.execution !== undefined && execution === undefined) {
      malformedJunitReports++;
      incomplete = true;
      continue;
    }
    junitChars += report.content.length;
    const parsed = parseJunitXml(report.content, execution);
    malformedJunitReports += parsed.malformed;
    if (parsed.malformed || parsed.truncated) incomplete = true;
    else junitAvailable = true;
    if (parsed.declaredCountsIncomplete) incomplete = true;
    junitTests.push(...parsed.tests);
    if (junitTests.length > MAX_TEST_CASES) {
      junitTests.length = MAX_TEST_CASES;
      incomplete = true;
      break;
    }
  }

  const reconciled = reconcileTests(json.tests, junitTests);
  const counts = { passed: 0, failed: 0, skipped: 0, unknown: 0 };
  const identityCounts = new Map<string, number>();
  for (const test of reconciled.tests) {
    counts[test.status]++;
    const key = testIdentity(test);
    identityCounts.set(key, (identityCounts.get(key) ?? 0) + 1);
  }
  const duplicateIdentitiesRetained = [...identityCounts.values()].filter((count) => count > 1).length;
  const conflictingStatuses=reconciled.conflictingStatuses+(json.conflictingOutcomeAliases??0);
  if (conflictingStatuses > 0 || reconciled.ambiguousDuplicateGroups > 0) incomplete = true;

  const total = reconciled.tests.length;
  const hasJsonl = input.jsonl !== undefined && input.jsonlUnavailable !== true;
  const hasJunit = junitAvailable;
  const hasSource = json.tests.length > 0 || junitTests.length > 0;
  const status = !hasSource
    ? (incomplete ? "unavailable" : "empty")
    : (incomplete ? "partial" : "available");
  const sources = hasJsonl && hasJunit ? "jsonl_and_junit" : hasJsonl ? "jsonl_only" : hasJunit ? "junit_only" : "none";

  return {
    status,
    sources,
    count_scope: "observed_records",
    total,
    ...counts,
    jsonl_records: json.tests.length,
    junit_records: junitTests.length,
    duplicate_reports_removed: reconciled.duplicateReportsRemoved,
    duplicate_identities_retained: duplicateIdentitiesRetained,
    ambiguous_duplicate_groups: reconciled.ambiguousDuplicateGroups,
    conflicting_statuses: conflictingStatuses,
    malformed_jsonl_records: json.malformed,
    malformed_junit_reports: malformedJunitReports,
    incomplete
  };
}
