import { CircleCiRateLimitError, DEFAULT_NETWORK_LIMITS, type NetworkBudget } from "./network-budget";
import { githubActionsSecretValues } from "./github-actions-config.mjs";
import { createHash } from "node:crypto";
import { parseUniqueJson } from "../scripts/report-json.mjs";
/** Normalize network failures so runtime internals and request details never reach callers. */
export async function fetchWithSafeErrors(
  url: string,
  init: RequestInit,
  label = "CircleCI API",
  budget?: NetworkBudget
): Promise<Response> {
  const boundedInit = budget ? { ...init, signal: budget.begin(init.signal) } : init;
  try {
    return await fetch(url, boundedInit);
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      throw new Error(`${label} request timed out.`);
    }
    throw new Error(`${label} request failed due to a network or TLS error.`);
  }
}

/** Release an upstream error response without buffering or exposing its body. */
export async function discardResponseBody(response: Response): Promise<void> {
  try {
    void response.body?.cancel().catch(() => {});
  } catch {
    // The upstream request has already failed; body cancellation is best-effort.
  }
}

/** Parse Retry-After without reflecting arbitrary upstream header contents. */
export function retryAfterSeconds(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : null;
  }
  const timestamp = Date.parse(trimmed);
  return Number.isFinite(timestamp) ? Math.max(0, Math.ceil((timestamp - now) / 1000)) : null;
}

export interface SecretEnv {
  CIRCLECI_TOKEN?: string;
  ZNECT_SETUP_ADMIN_TOKEN?: string;
  MCP_ACCESS_TOKEN?: string;
  WEB_ACCESS_TOKEN?: string;
  CIRCLECI_WEBHOOK_SECRET?: string;
  ZNECT_BUILD_GITHUB_TOKEN?: string;
  ZNECT_GITHUB_ACTIONS_CREDENTIALS?: string;
  MCP_INTROSPECTION_CLIENT_SECRET?: string;
  MCP_REQUEST_ACCESS_TOKEN?: string;
  /** Internal request-local redaction only, never provider authorization. */
  redactionOnlySecrets?: readonly string[];
}

export async function safeEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b))
  ]);
  const aa = new Uint8Array(left);
  const bb = new Uint8Array(right);
  let difference = 0;
  for (let i = 0; i < aa.length; i++) difference |= aa[i] ^ bb[i];
  return difference === 0;
}

// Credential names, including prefixed environment variables such as CIRCLECI_TOKEN.
const credentialSuffix = "(?:api[_-]?key|api[_-]?token|access[_-]?token|refresh[_-]?token|auth[_-]?token|client[_-]?secret|token|password|passwd|secret|private[_-]?key|authorization|cookie|set-cookie)";
const credentialName = "(?:[A-Za-z][A-Za-z0-9]*[_-])*"+credentialSuffix;
// Scan only at the start of an ASCII name run, never at every hyphen.
// Conservative text masking also covers malformed prefixes; structured keys
// keep the exact historical credential-name grammar.
const textCredentialName = "(?<![A-Za-z0-9_-])[\"']?(?:[A-Za-z0-9_-]*[_-])?"+credentialSuffix+"\\b";
const sensitiveField = new RegExp("^"+credentialName+"$", "i");
const quotedCredential = new RegExp("("+textCredentialName+"[\"']?[ \\t]*[:=][ \\t]*)(\"(?:\\\\[^\\r\\n]|[^\"\\\\\\r\\n])*(?:\"|(?=\\r?\\n|$))|'(?:\\\\[^\\r\\n]|[^'\\\\\\r\\n])*(?:'|(?=\\r?\\n|$)))", "gi");
const unquotedCredential = new RegExp("("+textCredentialName+"[\"']?[ \\t]*[:=][ \\t]*)([^\"'\\s,;&}]+)", "gi");

function secretValues(env:SecretEnv):(string|undefined)[] {
  return [env.CIRCLECI_TOKEN, env.ZNECT_SETUP_ADMIN_TOKEN, env.MCP_ACCESS_TOKEN, env.WEB_ACCESS_TOKEN, env.CIRCLECI_WEBHOOK_SECRET, env.ZNECT_BUILD_GITHUB_TOKEN, env.MCP_INTROSPECTION_CLIENT_SECRET, env.MCP_REQUEST_ACCESS_TOKEN, ...githubActionsSecretValues(env.ZNECT_GITHUB_ACTIONS_CREDENTIALS), ...(env.redactionOnlySecrets??[])];
}

export function redactKnownSecrets(value:string,env:SecretEnv):string {
  return createKnownSecretRedactor(env)(value);
}

// Precompute secret variants once per isolated stream. The ordinary redactor
// retains its existing semantics and uses the same implementation.
function createKnownSecretRedactor(env:SecretEnv):(value:string)=>string {
  const secrets=secretValues(env);
  // Replace overlapping configured values longest first, including JSON escapes.
  const variants = new Set<string>();
  for (const secret of secrets) if (secret) {
    variants.add(secret);
    variants.add(JSON.stringify(secret).slice(1,-1));
  }
  const patterns: Array<[RegExp, string]> = [
    [/([?&](?:x-amz-signature|x-amz-credential|x-amz-security-token|x-goog-signature|x-goog-credential|sig)=)[^&#\s"\x27\\]+/gi, "$1[REDACTED]"],
    [/-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----|$)/g, "[REDACTED PRIVATE KEY]"],
    [/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi, "Bearer [REDACTED]"],
    [/\bBasic\s+[A-Za-z0-9+/=]{12,}/gi, "Basic [REDACTED]"],
    // Mask the entire stateless installation token (also a truncated prefix),
    // before generic GitHub/JWT patterns can mask only one segment.
    [/\bghs_[0-9]+_[A-Za-z0-9_.-]+/g, "[REDACTED GITHUB TOKEN]"],
    [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, "[REDACTED GITHUB TOKEN]"],
    [/\bglpat-[A-Za-z0-9_-]{20,}\b/g, "[REDACTED GITLAB TOKEN]"],
    [/\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g, "[REDACTED STRIPE KEY]"],
    [/\bAIza[0-9A-Za-z_-]{35}\b/g, "[REDACTED GOOGLE API KEY]"],
    [/\bnpm_[A-Za-z0-9]{36}\b/g, "[REDACTED NPM TOKEN]"],
    [/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, "[REDACTED SLACK TOKEN]"],
    [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, "[REDACTED AWS ACCESS KEY ID]"],
    [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[REDACTED JWT]"],
    // Authorization and cookie headers may contain opaque multi-part values.
    [/^([ \t]*(?:authorization|proxy-authorization|cookie|set-cookie)[ \t]*:[ \t]*)[^\r\n]+/gim, "$1[REDACTED]"],
    [unquotedCredential, "$1[REDACTED]"]
  ];

  const ordered=[...variants].sort((a,b)=>b.length-a.length);
  return (value:string)=>{
    let redacted=value;
    for (const secret of ordered) {
      redacted = redacted.split(secret).join("[REDACTED]");
    }
    // Structured JSON can be serialized into an otherwise plain-text log.
    // Consume the whole quoted value, including spaces, escaped quotes and
    // a final unterminated value in a byte-truncated upstream response.
    redacted = redacted.replace(quotedCredential, (_match, prefix:string, value:string) => {
      const quote = value[0];
      let trailingSlashes = 0;
      for (let i=value.length-2; i>0 && value[i]==="\\"; i--) trailingSlashes++;
      const closed = value.length > 1 && value.endsWith(quote) && trailingSlashes%2===0;
      return prefix + quote + "[REDACTED]" + (closed ? quote : "");
    });

    for (const [pattern, replacement] of patterns) {
      redacted = redacted.replace(pattern, replacement);
    }
    return redacted;
  };

}

// Streaming redaction operates on complete normalized lines, never arbitrary
// chunks. Reject configured values that could cross line/terminal boundaries.
// Multiline PEM, folded authorization headers and ambiguous quoted assignments
// need additional conservative handling before the ordinary per-line redactor.
export function createStreamingLineRedactor(env:SecretEnv):(line:string)=>string {
  if(secretValues(env).some(v=>v!==undefined&&/[\x00-\x1f\x7f-\x9f]/.test(v)))throw Error("Streaming redaction cannot safely handle configured control characters.");
  const redact=createKnownSecretRedactor(env);
  const marker=/-----((?:BEGIN)|(?:END)) ((?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY)-----/g;
  const quotes=new RegExp(quotedCredential.source,quotedCredential.flags);
  let pem:string|null=null,authNext=false,foldedHeader=false;
  return line=>{
    let privateLine=pem!==null;
    marker.lastIndex=0;
    for(const m of line.matchAll(marker)){
      privateLine=true;
      if(m[1]==="BEGIN"){
        if(pem!==null)throw Error("Ambiguous multiline private key.");
        pem=m[2];
      }else if(pem!==null){
        if(pem!==m[2])throw Error("Ambiguous multiline private key.");
        pem=null;
      }
    }
    const header=/^[ \t]*(?:authorization|proxy-authorization|cookie|set-cookie)[ \t]*:/i.test(line);
    const folded=foldedHeader&&/^[ \t]/.test(line);
    const continuation=authNext;
    authNext=(continuation&&!line.trim())||/\b(?:Bearer|Basic)\s*$/i.test(line)||/^[ \t]*(?:authorization|proxy-authorization|cookie|set-cookie)[ \t]*:\s*$/i.test(line);
    foldedHeader=header||folded;
    quotes.lastIndex=0;
    for(const m of line.matchAll(quotes)){
      const v=m[2],q=v[0];let slashes=0;
      for(let i=v.length-2;i>0&&v[i]==="\\";i--)slashes++;
      if(v.length<=1||!v.endsWith(q)||slashes%2!==0)throw Error("Ambiguous multiline credential.");
    }
    if(privateLine)return "[REDACTED PRIVATE KEY]";
    if(continuation||folded)return "[REDACTED]";
    return redact(line);
  };
}

// Redact data, not serialized JSON syntax. Preserve field structure and mask sensitive values.
export function redactJsonData(value:unknown,env:SecretEnv):unknown {
  const sensitive=sensitiveField;
  function visit(node:unknown,depth:number):unknown {
    if(depth>80)return "[REDACTED: nesting limit]";
    if(typeof node==="string")return redactKnownSecrets(node,env);
    if(Array.isArray(node))return node.map(child=>visit(child,depth+1));
    if(node!==null&&typeof node==="object"){
      const result:Record<string,unknown>=Object.create(null);
      for(const [key,child] of Object.entries(node)){
        const safeKey=redactKnownSecrets(key,env);
        if(Object.prototype.hasOwnProperty.call(result,safeKey)){result[safeKey]="[REDACTED]";continue;}
        result[safeKey]=sensitive.test(key)?"[REDACTED]":visit(child,depth+1);
      }
      return result;
    }
    return node;
  }
  return visit(value,0);
}

export function allowedArtifactUrl(value: string): URL | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  // CircleCI serves HTML artifacts from project-specific circle-artifacts.com
  // subdomains and redirects other artifacts to Amazon S3. Do not allow every
  // AWS hostname: that would unnecessarily include unrelated services.
  const trustedS3Host =
    /^(?:s3|.+\.s3)(?:[.-][a-z0-9-]+){0,2}\.amazonaws\.com$/.test(host);
  const trustedHost = host.endsWith(".circle-artifacts.com") || trustedS3Host;

  if (
    url.protocol !== "https:" ||
    !trustedHost ||
    (url.port !== "" && url.port !== "443") ||
    url.username !== "" ||
    url.password !== ""
  ) {
    return null;
  }

  return url;
}

/**
 * Internal synchronous-consumer transport. No aggregate buffer, no text decoding,
 * no persistence. Consumer must not retain chunks or expose raw provider bytes.
 * EOF of the provider response is not proof of complete original job output.
 */
export async function consumeBoundedBytes(
  response:Response,maxBytes:number,budget:NetworkBudget,consume:(bytes:Uint8Array)=>void,signal?:AbortSignal
):Promise<{bytesRead:number;truncated:boolean}> {
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1)throw Error("Invalid stream byte limit.");
  let reader:ReadableStreamDefaultReader<Uint8Array>|undefined,ended=false,total=0;
  try {
    const stop=budget.bodySignal(signal);
    if(stop.aborted)throw Error("Stream deadline reached.");
    if(!response.body){ended=true;return {bytesRead:0,truncated:false};}
    reader=response.body.getReader();
    const current=reader;
    // A provider or test transport may ignore the fetch signal. Do not let a
    // pending read or a never-settling cancel hold the public operation open.
    const read=()=>new Promise<ReadableStreamReadResult<Uint8Array>>((resolve,reject)=>{
      const abort=()=>{stop.removeEventListener("abort",abort);reject(Error("Stream deadline reached."));};
      if(stop.aborted){abort();return;}
      stop.addEventListener("abort",abort,{once:true});
      current.read().then(v=>{stop.removeEventListener("abort",abort);resolve(v);},
        ()=>{stop.removeEventListener("abort",abort);reject(Error("Provider stream read failed."));});
    });
    while(true){
      budget.assertTime();
      const {done,value}=await read();
      budget.assertTime();
      if(stop.aborted)throw Error("Stream deadline reached.");
      if(done){ended=true;return {bytesRead:total,truncated:false};}
      const local=maxBytes-total,remaining=Math.min(local,budget.bytesRemaining());
      const accepted=Math.min(value.byteLength,remaining);
      if(accepted>0){
        budget.consumeBytes(accepted);
        // Keep consumer working windows bounded even if the provider emits a
        // single large chunk; the upstream chunk itself is outside our control.
        for(let i=0;i<accepted;i+=64*1024){
          budget.assertTime();
          if(stop.aborted)throw Error("Stream deadline reached.");
          consume(value.subarray(i,Math.min(accepted,i+64*1024)));
        }
        total+=accepted;
      }
      if(value.byteLength>remaining){
        if(remaining<local)budget.markByteLimit();
        return {bytesRead:total,truncated:true};
      }
    }
  } catch {
    // Never reflect stream/consumer exception text: it may contain raw data.
    throw Error("Provider stream could not be read safely.");
  } finally {
    if(reader){
      if(!ended){try{void reader.cancel().catch(()=>{});}catch{/* best effort */}}
      reader.releaseLock();
    }else if(!ended){try{void response.body?.cancel().catch(()=>{});}catch{/* best effort */}}
  }
}

export class StructuredEvidenceReadError extends Error {
  constructor(readonly kind: "encoding" | "size" | "transport", readonly sourceBytesRead: number) {
    super(kind === "encoding" ? "Provider response contains invalid UTF-8."
      : kind === "size" ? "Structured report byte count did not match the listed artifact."
      : "Provider response could not be read safely.");
  }
}

export async function readBoundedText(
  response: Response,
  maxBytes: number,
  budget?: NetworkBudget,
  requireValidUtf8 = false
): Promise<{ text: string; truncated: boolean }> {
  const { text, truncated } = await readBoundedTextWithCount(response, maxBytes, budget, requireValidUtf8);
  return { text, truncated };
}

// The source byte count is deliberately internal evidence, separate from the
// decoded text length (which can omit a UTF-8 BOM or clipped codepoint).
export async function readBoundedTextWithCount(
  response: Response,
  maxBytes: number,
  budget?: NetworkBudget,
  requireValidUtf8 = false
): Promise<{ text: string; truncated: boolean; sourceBytesRead: number }> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new Error("maxBytes must be a non-negative safe integer.");
  }
  if (!response.body) return { text: "", truncated: false, sourceBytesRead: 0 };
  if (maxBytes === 0 || budget?.bytesRemaining() === 0) {
    if (maxBytes > 0) budget?.markByteLimit();
    await discardResponseBody(response);
    return { text: "", truncated: true, sourceBytesRead: 0 };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  let ended = false;
  try {
    // Fetch cancellation alone does not bound a pending body read or cleanup
    // when an upstream transport ignores its signal. Keep the operation local
    // deadline authoritative, as in the dedicated streaming reader.
    const stop = budget?.bodySignal() ?? AbortSignal.timeout(DEFAULT_NETWORK_LIMITS.ms);
    const read = () => new Promise<ReadableStreamReadResult<Uint8Array>>((resolve, reject) => {
      const abort = () => { stop.removeEventListener("abort", abort); reject(Error("Response deadline reached.")); };
      if (stop.aborted) { abort(); return; }
      stop.addEventListener("abort", abort, { once: true });
      reader.read().then(value => { stop.removeEventListener("abort", abort); resolve(value); },
        () => { stop.removeEventListener("abort", abort); reject(Error("Provider body read failed.")); });
    });
    while (true) {
      budget?.assertTime();
      const { done, value } = await read();
      budget?.assertTime();
      if (stop.aborted) throw Error("Response deadline reached.");
      if (done) { ended = true; break; }
      const localRemaining = maxBytes - total;
      const remaining = Math.min(localRemaining, budget?.bytesRemaining() ?? localRemaining);
      if (value.byteLength > remaining) {
        if (remaining < localRemaining) budget?.markByteLimit();
        if (remaining > 0) chunks.push(value.slice(0, remaining));
        budget?.consumeBytes(Math.max(remaining, 0));
        total += Math.max(remaining, 0);
        truncated = true;
        break;
      }
      budget?.consumeBytes(value.byteLength);
      chunks.push(value);
      total += value.byteLength;
    }
  } catch {
    // A provider exception can include raw content or credentials. The
    // consumed byte count, not the exception or partial text, is safe for the
    // structured report collector's independent aggregate budget.
    if (requireValidUtf8) throw new StructuredEvidenceReadError("transport", total);
    throw Error("Provider response could not be read safely.");
  } finally {
    if (!ended) { try { void reader.cancel().catch(() => {}); } catch { /* best effort */ } }
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  if (!requireValidUtf8) return { text: new TextDecoder().decode(bytes), truncated, sourceBytesRead: total };
  try {
    // A clipped UTF-8 sequence at the exact byte cap is an unobserved suffix,
    // not malformed upstream evidence. Invalid observed bytes must never be
    // replaced with a new character inside a structured record identity.
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: truncated }), truncated, sourceBytesRead: total };
  } catch {
    throw new StructuredEvidenceReadError("encoding", total);
  }
}

export function limitText(
  value: string,
  maxChars: number,
  forceTruncated = false
): { text: string; truncated: boolean } {
  if (!Number.isSafeInteger(maxChars) || maxChars < 0) {
    throw new Error("maxChars must be a non-negative safe integer.");
  }
  if (!forceTruncated && value.length <= maxChars) {
    return { text: value, truncated: false };
  }
  if (maxChars === 0) return { text: "", truncated: true };

  const marker = "\n[TRUNCATED: output budget reached]";
  const suffix = marker.slice(0, maxChars);
  const prefixLength = Math.max(0, maxChars - suffix.length);
  return {
    text: value.slice(0, prefixLength) + suffix,
    truncated: true
  };
}


/**
 * Serialize JSON without returning a syntactically broken document when large
 * diagnostic strings exceed the response budget. Longest string fields are
 * shortened first and the root object records that content was omitted.
 */
export function stringifyBoundedJson(value: Record<string, unknown>, maxChars: number): string {
  if (!Number.isSafeInteger(maxChars) || maxChars < 1) {
    throw new Error("maxChars must be a positive safe integer.");
  }
  const clone = JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
  let serialized = JSON.stringify(clone, null, 2);
  if (serialized.length <= maxChars) return serialized;

  clone.response_truncated = true;
  type StringSlot = { parent: Record<string, unknown> | unknown[]; key: string | number; value: string };
  const findLongest = (node: unknown, parent?: Record<string, unknown> | unknown[], key?: string | number): StringSlot | null => {
    if (typeof node === "string") {
      return parent === undefined || key === undefined ? null : { parent, key, value: node };
    }
    if (Array.isArray(node)) {
      let longest: StringSlot | null = null;
      node.forEach((child, index) => {
        const candidate = findLongest(child, node, index);
        if (candidate && (!longest || candidate.value.length > longest.value.length)) longest = candidate;
      });
      return longest;
    }
    if (node && typeof node === "object") {
      let longest: StringSlot | null = null;
      for (const [childKey, child] of Object.entries(node)) {
        const candidate = findLongest(child, node as Record<string, unknown>, childKey);
        if (candidate && (!longest || candidate.value.length > longest.value.length)) longest = candidate;
      }
      return longest;
    }
    return null;
  };

  for (let attempt = 0; serialized.length > maxChars && attempt < 10_000; attempt++) {
    const slot = findLongest(clone);
    if (!slot || slot.value.length === 0) break;
    const excess = serialized.length - maxChars;
    const nextBudget = Math.max(0, slot.value.length - excess - 64);
    const shortened = limitText(slot.value, nextBudget).text;
    if (Array.isArray(slot.parent)) slot.parent[slot.key as number] = shortened;
    else slot.parent[slot.key as string] = shortened;
    serialized = JSON.stringify(clone, null, 2);
  }

  if (serialized.length <= maxChars) return serialized;
  return JSON.stringify({ response_truncated: true, error: "Diagnostic response exceeded the JSON size limit." });
}

export async function readBoundedJson<T>(
  response: Response,
  maxBytes: number,
  budget?: NetworkBudget
): Promise<T> {
  let bounded: Awaited<ReturnType<typeof readBoundedText>>;
  try {
    bounded = await readBoundedText(response, maxBytes, budget, true);
  } catch (error) {
    if (error instanceof StructuredEvidenceReadError && error.kind === "encoding") throw new Error("CircleCI API returned invalid JSON.");
    throw error;
  }
  if (bounded.truncated) {
    throw new Error("CircleCI API response exceeded the configured size limit.");
  }
  try {
    return parseUniqueJson(bounded.text) as T;
  } catch {
    throw new Error("CircleCI API returned invalid JSON.");
  }
}

export async function fetchAllowedArtifact(
  initialUrl: URL,
  maxRedirects = 3,
  budget?: NetworkBudget,
  artifactAuth?: {token:string;jobId:string},
  streamSignal?:AbortSignal,
  streamOptions?:{offset?:number;onFinalUrl:(url:URL)=>void}
): Promise<Response> {
  // Enforce the allowlist at the network boundary as well as at the current
  // caller. This prevents a future caller from turning this helper into an
  // arbitrary HTTPS fetch primitive.
  const allowedInitialUrl = allowedArtifactUrl(initialUrl.toString());
  if (!allowedInitialUrl) {
    throw new Error("Artifact download URL is not on an allowed HTTPS host.");
  }
  let currentUrl = allowedInitialUrl;
  // Private artifact downloads require Circle-Token on the provider's initial
  // job-scoped output endpoint. Never forward a credential across redirects,
  // to storage hosts, other subdomains, or arbitrary paths on the output host.
  const initialAuth=artifactAuth&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(artifactAuth.jobId)&&
    allowedInitialUrl.hostname==="output.circle-artifacts.com"&&
    allowedInitialUrl.pathname.startsWith("/output/job/"+artifactAuth.jobId+"/artifacts/")&&
    !allowedInitialUrl.search&& !allowedInitialUrl.hash
    ?{"Circle-Token":artifactAuth.token}:undefined;
  for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount++) {
    // For opaque transfers the 15 s timeout covers headers, not the
    // whole download. A separate caller-owned hard transfer deadline applies.
    const headerDeadline=streamSignal?new AbortController():undefined;
    const timer=headerDeadline?setTimeout(()=>headerDeadline.abort(),15_000):undefined;
    let response:Response;
    try {
      response=await fetchWithSafeErrors(currentUrl.toString(),{
        method:"GET",
        ...(streamSignal?{headers:{...(redirectCount===0?initialAuth:{}),"Accept-Encoding":"identity",...(streamOptions?.offset!==undefined?{Range:"bytes="+streamOptions.offset+"-"}:{})}}:
          redirectCount===0&&initialAuth?{headers:initialAuth}:{}),
        redirect:"manual",
        signal:streamSignal&&headerDeadline?AbortSignal.any([streamSignal,headerDeadline.signal]):AbortSignal.timeout(15_000)
      },"CircleCI artifact",budget);
    }finally{if(timer!==undefined)clearTimeout(timer);}
    if(streamSignal?.aborted){void discardResponseBody(response);throw Error("Artifact transfer cancelled.");}
    if(response.status===429){
      const error=new CircleCiRateLimitError(retryAfterSeconds(response.headers.get("retry-after")));
      budget?.markRateLimit(error);if(streamSignal)void discardResponseBody(response);else await discardResponseBody(response);throw error;
    }
    if (![301, 302, 303, 307, 308].includes(response.status)) {
      streamOptions?.onFinalUrl(currentUrl);
      return response;
    }

    const location = response.headers.get("location");
    if(streamSignal)void discardResponseBody(response);
    else await discardResponseBody(response);
    if (!location) {
      throw new Error("Artifact redirect did not include a Location header.");
    }
    if (redirectCount === maxRedirects) {
      throw new Error("Artifact redirect limit exceeded.");
    }

    let nextUrl: URL;
    try {
      nextUrl = new URL(location, currentUrl);
    } catch {
      throw new Error("Artifact redirect target is invalid.");
    }
    const allowedUrl = allowedArtifactUrl(nextUrl.toString());
    if (!allowedUrl) {
      throw new Error("Artifact redirect target is not allowed.");
    }
    currentUrl = allowedUrl;
  }
  throw new Error("Artifact redirect limit exceeded.");
}


// Internal opaque binary transport. Not a publicly exposed download route.
// The cap is decimal bytes, matching the documented CircleCI 3 GB limit.
// Do not use the diagnostic NetworkBudget byte counter for streamed binaries.
export const ARTIFACT_TRANSFER_MAX_BYTES=3_000_000_000;
export const ARTIFACT_TRANSFER_MAX_MS=30*60_000;
// The client gets a scoped digest, never the upstream ETag or signed URL.
// Range is sent upstream, but If-Range is evaluated by the bridge BEFORE
// releasing any bytes. A 200 fallback must never be appended to a local file.
export type ArtifactResume={offset:number;validator:string};
export type ArtifactByteStream={body:ReadableStream<Uint8Array>;size:number;validator?:string;range?:{start:number;total:number}};
export class ArtifactResumeError extends Error{
  constructor(){super("Artifact changed or cannot be resumed; restart from byte zero.");}
}
export function parseArtifactResume(headers:Headers):ArtifactResume|undefined{
  const range=headers.get("range"),validator=headers.get("if-range");
  if(range===null&&validator===null)return undefined;
  const match=/^bytes=([1-9][0-9]{0,9})-$/.exec(range??"");
  if(!match||!validator||!/^"zb1-[a-f0-9]{64}"$/.test(validator))throw new ArtifactResumeError();
  const offset=Number(match[1]);
  if(!Number.isSafeInteger(offset)||offset>=ARTIFACT_TRANSFER_MAX_BYTES)throw new ArtifactResumeError();
  return {offset,validator};
}
async function artifactValidator(etag:string|null,resourceIdentity:string,total:number):Promise<string|undefined>{
  // RFC strong opaque tag, deliberately bounded ASCII subset. Reject weak,
  // malformed or combined headers; the value itself is not exposed.
  if(!etag||!/^"[!#-~]{1,128}"$/.test(etag)||etag.includes(","))return undefined;
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(["znect-artifact-validator-v1",resourceIdentity,total,etag])));
  return '"zb1-'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")+'"';
}
export function validBinaryArtifactPath(path:string):boolean{
  return !!path&&path.length<=512&&!path.split("/").some(part=>!part||part==="."||part==="..")&&
    !/[\\\u0000-\u001f\u007f]/.test(path)&&!/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(path);
}
export class ArtifactTransferError extends Error{
  constructor(readonly status:401|429|503,readonly retryAfterSeconds?:number){super("Artifact transfer admission denied.");}
}
export type ArtifactTransferLease={
  signal:AbortSignal;
  reserve:(size:number)=>Promise<void>;
  check:()=>Promise<boolean>;
  release:()=>Promise<void>;
};
export type ArtifactTransferAdmission=(signal:AbortSignal)=>Promise<ArtifactTransferLease>;
/** A failed quota cleanup must never hold a data stream open indefinitely.
 * The durable lease also has a strict expiry if the request disappears.
 */
export async function releaseArtifactLease(lease:ArtifactTransferLease):Promise<void>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{await Promise.race([lease.release(),new Promise<void>(resolve=>{timer=setTimeout(resolve,3000);})]);}
  catch{/* expiry remains the fail-safe */}finally{if(timer!==undefined)clearTimeout(timer);}
}
export async function boundedArtifactStream(response:Response,expectedSize:number|undefined,signal:AbortSignal,options?:{resourceIdentity:string;resume?:ArtifactResume;expectedSha256?:string}):Promise<ArtifactByteStream>{
  const invalid=(message:string):never=>{void discardResponseBody(response);throw Error(message);};
  if(signal.aborted)return invalid("Artifact transfer cancelled.");
  const resume=options?.resume,expectedSha256=options?.expectedSha256;
  if(expectedSha256!==undefined&&(!/^[a-f0-9]{64}$/.test(expectedSha256)||resume))return invalid("Artifact digest requires a full transfer.");
  const restart=():never=>{void discardResponseBody(response);throw new ArtifactResumeError();};
  if(resume&&(response.status===200||response.status===416||response.status===412))return restart();
  if(response.status!==(resume?206:200))return invalid("Artifact transfer requires the expected HTTP response.");
  const length=response.headers.get("content-length"),encoding=response.headers.get("content-encoding"),contentRange=response.headers.get("content-range");
  if(encoding&&encoding.toLowerCase()!=="identity")return resume?restart():invalid("Encoded artifact transfers are not supported.");
  if(length===null||!/^(?:0|[1-9][0-9]{0,9})$/.test(length))return resume?restart():invalid("Artifact length is not verified.");
  const size=Number(length);
  if(!Number.isSafeInteger(size)||size>ARTIFACT_TRANSFER_MAX_BYTES)return invalid("Artifact exceeds the transfer limit.");
  let totalSize=size,range:ArtifactByteStream["range"];
  if(resume){
    const match=/^bytes ([1-9][0-9]{0,9})-(0|[1-9][0-9]{0,9})\/([1-9][0-9]{0,9})$/.exec(contentRange??"");
    if(!match)return restart();
    const [start,end,total]=match.slice(1).map(Number);
    if(start!==resume.offset||total>ARTIFACT_TRANSFER_MAX_BYTES||start>=total||end!==total-1||size!==total-start)return restart();
    totalSize=total;range={start,total};
  }else if(contentRange!==null)return invalid("Partial artifact transfers are not supported.");
  if(expectedSize!==undefined&&(!Number.isSafeInteger(expectedSize)||expectedSize<0||expectedSize!==totalSize))return resume?restart():invalid("Artifact size mismatch.");
  let validator:string|undefined;
  try{
    if(expectedSha256===undefined&&options&&(resume||response.headers.get("accept-ranges")?.toLowerCase()==="bytes")&&totalSize>0)
      validator=await artifactValidator(response.headers.get("etag"),options.resourceIdentity,totalSize);
  }catch{return invalid("Artifact validator could not be verified.");}
  if(resume&&(!validator||validator!==resume.validator))return restart();
  if(signal.aborted)return invalid("Artifact transfer cancelled.");
  let integrity:ReturnType<typeof createHash>|undefined;
  try{if(expectedSha256!==undefined)integrity=createHash("sha256");}catch{return invalid("Artifact integrity is unavailable.");}
  const verified=()=>!integrity||integrity.digest("hex")===expectedSha256;
  const metadata={...(validator&&expectedSha256===undefined?{validator}:{}),...(range?{range}:{})};
  if(!response.body){
    if(size!==0)return invalid("Artifact body is missing.");
    if(!verified())return invalid("Artifact transfer integrity mismatch.");
    return {size,body:new ReadableStream<Uint8Array>({start(controller){controller.close();}})};
  }
  const reader=response.body.getReader();
  let total=0,finished=false;
  let controller:ReadableStreamDefaultController<Uint8Array>;
  const release=(cancel:boolean)=>{
    if(finished)return;finished=true;signal.removeEventListener("abort",abort);
    if(cancel){try{void reader.cancel().catch(()=>{});}catch{/* best effort */}}
    try{reader.releaseLock();}catch{/* best effort */}
  };
  const fail=(message:string)=>{if(finished)return;release(true);controller.error(Error(message));};
  const abort=()=>fail("Artifact transfer cancelled.");
  const body=new ReadableStream<Uint8Array>({
    start(c){controller=c;signal.addEventListener("abort",abort,{once:true});if(signal.aborted)abort();},
    async pull(c){
      if(finished)return;
      try{
        const {done,value}=await reader.read();
        if(finished)return;
        if(signal.aborted){abort();return;}
        if(done){
          if(total!==size){fail("Artifact transfer length mismatch.");return;}
          if(!verified()){fail("Artifact transfer integrity mismatch.");return;}
          release(false);c.close();return;
        }
        if(!(value instanceof Uint8Array)||value.byteLength>size-total){fail("Artifact transfer length mismatch.");return;}
        total+=value.byteLength;integrity?.update(value);
        if(total===size){
          // Do not hand over the final bytes before observing clean upstream EOF.
          // A fixed-length HTTP response could otherwise appear successful to a
          // client even if the source emitted unexpected trailing data.
          const tail=await reader.read();
          if(finished)return;
          if(signal.aborted){abort();return;}
          if(!tail.done){fail("Artifact transfer length mismatch.");return;}
          if(!verified()){fail("Artifact transfer integrity mismatch.");return;}
          release(false);c.enqueue(value);c.close();return;
        }
        c.enqueue(value);
      }catch{fail("Artifact stream read failed.");}
    },
    cancel(){release(true);}
  },{highWaterMark:0});
  return {body,size,...metadata};
}


/** Called only after a scoped admission reserved the exact declared bytes.
 * Recheck persisted authorization at bounded time/byte intervals; no provider
 * credential or upstream response header becomes part of the HTTP response.
 */
export function artifactDownloadResponse(transfer:ArtifactByteStream,lease:ArtifactTransferLease,filename:string):Response{
  const reader=transfer.body.getReader();
  // Reauthorization cadence is elapsed time, not wall-clock/session time.
  let finished=false,lastCheck=performance.now(),sinceCheck=0;
  let controller:ReadableStreamDefaultController<Uint8Array>;
  const cleanup=async(cancel:boolean)=>{
    if(finished)return;finished=true;lease.signal.removeEventListener("abort",abort);
    if(cancel){try{void reader.cancel().catch(()=>{});}catch{/* best effort */}}
    try{reader.releaseLock();}catch{/* best effort */}
    await releaseArtifactLease(lease);
  };
  const fail=(message:string)=>{if(finished)return;void cleanup(true);controller.error(Error(message));};
  const abort=()=>fail("Artifact transfer cancelled.");
  const wrapped=new ReadableStream<Uint8Array>({
    start(c){controller=c;lease.signal.addEventListener("abort",abort,{once:true});if(lease.signal.aborted)abort();},
    async pull(c){
      if(finished)return;
      try{
        if(performance.now()-lastCheck>=30_000||sinceCheck>=64*1024*1024){
          if(!await lease.check()){fail("Artifact authorization expired or revoked.");return;}
          lastCheck=performance.now();sinceCheck=0;
        }
        if(finished)return;
        const r=await reader.read();
        if(finished)return;
        if(lease.signal.aborted){abort();return;}
        // A source read can cross the authorization interval even when it
        // returns EOF. Recheck before releasing late bytes OR confirming a
        // complete transfer, without checking again on a fast EOF.
        if(performance.now()-lastCheck>=30_000||!r.done&&sinceCheck+r.value.byteLength>64*1024*1024){
          if(!await lease.check()){fail("Artifact authorization expired or revoked.");return;}
          lastCheck=performance.now();sinceCheck=0;
        }
        if(finished)return;
        if(lease.signal.aborted){abort();return;}
        if(r.done){await cleanup(false);c.close();return;}
        sinceCheck+=r.value.byteLength;c.enqueue(r.value);
      }catch{fail("Artifact transfer interrupted.");}
    },
    cancel(){return cleanup(true);}
  },{highWaterMark:0});
  // ASCII fallback only: do not copy provider Content-Disposition or arbitrary
  // upstream headers. Preserve safe extension; never render as active content.
  const safeName=filename.replace(/[^A-Za-z0-9._-]/g,"_").slice(-180);
  const headers={"content-type":"application/octet-stream","content-disposition":'attachment; filename="'+(safeName&&safeName!=="."&&safeName!==".."?safeName:"artifact.bin")+'"',
    "cache-control":"private, no-store, no-transform","referrer-policy":"no-referrer","x-content-type-options":"nosniff",
    "content-security-policy":"sandbox; default-src 'none'","accept-ranges":transfer.validator?"bytes":"none","x-znect-artifact-size":String(transfer.range?.total??transfer.size),
    ...(transfer.validator?{"etag":transfer.validator}:{}),...(transfer.range?{"content-range":"bytes "+transfer.range.start+"-"+(transfer.range.total-1)+"/"+transfer.range.total}:{})};
  const status=transfer.range?206:200;
  // Probe the Worker-only constructor structurally; the independent Node
  // package deliberately compiles against DOM/Node, not Cloudflare globals.
  const Fixed=(globalThis as unknown as {FixedLengthStream?:new(length:number)=>{readable:ReadableStream<Uint8Array>;writable:WritableStream<Uint8Array>}}).FixedLengthStream;
  if(typeof Fixed==="function"){
    const fixed=new Fixed(transfer.size);
    // pipeTo applies backpressure and propagates abort/cancel to the source.
    void wrapped.pipeTo(fixed.writable).catch(()=>{void cleanup(true);});
    return new Response(fixed.readable,{status,headers});
  }
  // Standard Node/fixture runtimes don't implement Workers FixedLengthStream.
  return new Response(wrapped,{status,headers:{...headers,"content-length":String(transfer.size)}});
}
