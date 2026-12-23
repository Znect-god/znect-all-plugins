import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import {
  allowedArtifactUrl,
  fetchAllowedArtifact,
  fetchWithSafeErrors,
  retryAfterSeconds,
  limitText,
  stringifyBoundedJson,
  readBoundedJson,
  readBoundedText,
  discardResponseBody,
  consumeBoundedBytes,
  boundedArtifactStream,
  artifactDownloadResponse,
  redactKnownSecrets,
  createStreamingLineRedactor,
  safeEqual
} from "../src/security";

describe("fetchWithSafeErrors", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("normalizes timeout and network failures without reflecting runtime details", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(
      new DOMException("sensitive runtime detail", "TimeoutError")
    ));
    await expect(fetchWithSafeErrors("https://circleci.com/api/v3/runs", {}))
      .rejects.toThrow("CircleCI API request timed out.");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(
      new TypeError("sensitive socket and request details")
    ));
    await expect(fetchWithSafeErrors("https://circleci.com/api/v3/runs", {}))
      .rejects.toThrow("CircleCI API request failed due to a network or TLS error.");
  });
});

describe("retryAfterSeconds", () => {
  it("parses numeric and HTTP-date Retry-After values without reflecting invalid input", () => {
    const now = Date.parse("2026-11-12T12:00:00Z");
    expect(retryAfterSeconds("17", now)).toBe(17);
    expect(retryAfterSeconds("1.2", now)).toBe(2);
    expect(retryAfterSeconds("Thu, 12 Nov 2026 12:00:30 GMT", now)).toBe(30);
    expect(retryAfterSeconds("invalid\nheader", now)).toBeNull();
    expect(retryAfterSeconds(null, now)).toBeNull();
  });
});

describe("safeEqual", () => {
  it("accepts identical values and rejects different values", async () => {
    await expect(safeEqual("same-token", "same-token")).resolves.toBe(true);
    await expect(safeEqual("same-token", "other-token")).resolves.toBe(false);
    await expect(safeEqual("short", "a much longer value")).resolves.toBe(false);
  });
});

describe("redactKnownSecrets", () => {
  it("redacts escaped configured secrets in JSON without breaking syntax", () => {
    const secret='value"with\\slash';
    const raw=JSON.stringify({message:secret});
    expect(JSON.parse(redactKnownSecrets(raw,{CIRCLECI_TOKEN:secret}))).toEqual({message:"[REDACTED]"});
  });
  it("redacts signed artifact URL credential parameters in logs", () => {
    const raw="https://example.s3.amazonaws.com/report?X-Amz-Signature=secret&X-Amz-Credential=private&safe=ok";
    expect(redactKnownSecrets(raw,{})).toBe("https://example.s3.amazonaws.com/report?X-Amz-Signature=[REDACTED]&X-Amz-Credential=[REDACTED]&safe=ok");
  });
  it("redacts the configured CircleCI webhook secret", () => {
    expect(redactKnownSecrets("webhook value abc-private-signature", { CIRCLECI_WEBHOOK_SECRET: "abc-private-signature" })).toBe("webhook value [REDACTED]");
  });
  it("redacts both configured secret values", () => {
    expect(
      redactKnownSecrets("Circle abc123; MCP def456", {
        CIRCLECI_TOKEN: "abc123",
        MCP_ACCESS_TOKEN: "def456"
      })
    ).toBe("Circle [REDACTED]; MCP [REDACTED]");
  });


  it("redacts the central Znect Build GitHub token from returned output", () => {
    const buildToken = "build-secret-value";
    const output = redactKnownSecrets("central API token " + buildToken, {
      ZNECT_BUILD_GITHUB_TOKEN: buildToken
    });
    expect(output).not.toContain(buildToken);
    expect(output).toContain("[REDACTED]");
  });

  it("redacts the dedicated browser access token from returned output", () => {
    const webToken = "web-secret-value";
    const output = redactKnownSecrets("log line contains " + webToken, {
      WEB_ACCESS_TOKEN: webToken
    });
    expect(output).not.toContain(webToken);
    expect(output).toContain("[REDACTED]");
  });

  it("redacts common credential patterns in JSON, headers, and environment output", () => {
    const gitlabToken = "glpat-" + "a".repeat(32);
    const stripeKey = "sk_" + "test_" + "a".repeat(24);
    const googleKey = "AIza" + "0".repeat(35);
    const npmToken = "npm_" + "a".repeat(36);
    const output = [
      'Authorization: Bearer abc.def.ghi',
      'Authorization: Basic dXNlcjpwYXNzd29yZA==',
      'SESSION_JWT=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.signature12345',
      'GITHUB_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz123456',
      `GITLAB_TOKEN=${gitlabToken}`,
      `STRIPE_SECRET=${stripeKey}`,
      `GOOGLE_API_KEY=${googleKey}`,
      `NPM_TOKEN=${npmToken}`,
      'SLACK_TOKEN=xoxb-1234567890-abcdefghijk',
      'AWS_ACCESS_KEY_ID=AKIA1234567890ABCDEF',
      '{"client_secret":"shhh-value","password":"pass-value"}',
      '-----BEGIN PRIVATE KEY-----secret-material-----END PRIVATE KEY-----',
      '-----BEGIN ENCRYPTED PRIVATE KEY-----encrypted-material-----END ENCRYPTED PRIVATE KEY-----'
    ].join(" ");
    const redacted = redactKnownSecrets(output, {});
    expect(redacted).not.toContain("abc.def.ghi");
    expect(redacted).not.toContain("dXNlcjpwYXNzd29yZA==");
    expect(redacted).not.toContain("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.signature12345");
    expect(redacted).not.toContain("ghp_abcdefghijklmnopqrstuvwxyz123456");
    expect(redacted).not.toContain(gitlabToken);
    expect(redacted).not.toContain(stripeKey);
    expect(redacted).not.toContain(googleKey);
    expect(redacted).not.toContain(npmToken);
    expect(redacted).not.toContain("xoxb-1234567890-abcdefghijk");
    expect(redacted).not.toContain("AKIA1234567890ABCDEF");
    expect(redacted).not.toContain("shhh-value");
    expect(redacted).not.toContain("pass-value");
    expect(redacted).not.toContain("secret-material");
    expect(redacted).not.toContain("encrypted-material");
    expect(redacted).toContain("[REDACTED]");
  });

  it("redacts complete quoted values, prefixed environment credentials and truncated values", () => {
    const value = 'alpha beta "quoted" \\ tail';
    const raw = JSON.stringify({CIRCLECI_TOKEN:value, password:"first second",normal:"visible"});
    expect(JSON.parse(redactKnownSecrets(raw,{}))).toEqual({CIRCLECI_TOKEN:"[REDACTED]",password:"[REDACTED]",normal:"visible"});
    expect(redactKnownSecrets("DEPLOY_PASSWORD='two words' normal=visible",{})).toBe("DEPLOY_PASSWORD='[REDACTED]' normal=visible");
    expect(redactKnownSecrets('PASSWORD="first second',{})).toBe('PASSWORD="[REDACTED]');
    expect(redactKnownSecrets("GITHUB_TOKEN=opaque-fixture normal=visible",{})).toBe("GITHUB_TOKEN=[REDACTED] normal=visible");
    expect(redactKnownSecrets("Cookie: a=private; b=another\nnormal=visible",{})).toBe("Cookie: [REDACTED]\nnormal=visible");
    expect(redactKnownSecrets("-----BEGIN PRIVATE KEY-----\ntruncated-material",{})).toBe("[REDACTED PRIVATE KEY]");
  });
  it("does not leave a suffix when configured secrets overlap", () => {
    expect(redactKnownSecrets("output common-private-tail", {CIRCLECI_TOKEN:"common",WEB_ACCESS_TOKEN:"common-private-tail"})).toBe("output [REDACTED]");
  });
  it("keeps credential scanning bounded on long hyphenated noncredential names", () => {
    const prefix = "a-".repeat(32750);
    const ordinary = prefix + "ordinary=visible";
    const quoted = prefix + 'TOKEN="fixture value"';
    const plain = prefix + "TOKEN=fixture-value";
    const start = performance.now();
    expect(redactKnownSecrets(ordinary, {})).toBe(ordinary);
    expect(redactKnownSecrets(quoted, {})).toBe(prefix + 'TOKEN="[REDACTED]"');
    expect(redactKnownSecrets(plain, {})).toBe(prefix + "TOKEN=[REDACTED]");
    const stream = createStreamingLineRedactor({});
    expect(stream(ordinary)).toBe(ordinary);
    expect(stream(quoted)).toBe(prefix + 'TOKEN="[REDACTED]"');
    // Generous regression ceiling, not a throughput or Cloudflare CPU claim.
    expect(performance.now() - start).toBeLessThan(2000);
  }, 20000);

  it("preserves conservative text masking and multiline credential rejection", () => {
    expect(redactKnownSecrets("9bad-TOKEN=fixture-value normal=visible", {}))
      .toBe("9bad-TOKEN=[REDACTED] normal=visible");
    expect(redactKnownSecrets('BUILD__TOKEN="fixture value"', {}))
      .toBe('BUILD__TOKEN="[REDACTED]"');
    expect(redactKnownSecrets("x-ordinary=visible", {})).toBe("x-ordinary=visible");
    expect(() => createStreamingLineRedactor({})('9bad-TOKEN="unterminated fixture'))
      .toThrow("Ambiguous multiline credential.");
  });

  it("leaves unrelated text unchanged when secrets are absent", () => {
    expect(redactKnownSecrets("ordinary output", {})).toBe("ordinary output");
  });
});

describe("allowedArtifactUrl", () => {
  it("accepts HTTPS CircleCI artifact and S3 regional subdomains", () => {
    expect(allowedArtifactUrl("https://123-gh.circle-artifacts.com/0/log.txt")).not.toBeNull();
    expect(allowedArtifactUrl("https://bucket.s3.amazonaws.com/log.txt")).not.toBeNull();
    expect(allowedArtifactUrl("https://bucket.s3.us-east-1.amazonaws.com/log.txt")).not.toBeNull();
    expect(allowedArtifactUrl("https://s3.us-east-1.amazonaws.com/bucket/log.txt")).not.toBeNull();
  });

  it("rejects non-HTTPS, deceptive hosts, credentials, and non-standard ports", () => {
    expect(allowedArtifactUrl("http://123-gh.circle-artifacts.com/log.txt")).toBeNull();
    expect(allowedArtifactUrl("https://circle-artifacts.com.evil.test/log.txt")).toBeNull();
    expect(allowedArtifactUrl("https://amazonaws.com.evil.test/log.txt")).toBeNull();
    expect(allowedArtifactUrl("https://ec2.amazonaws.com/log.txt")).toBeNull();
    expect(allowedArtifactUrl("https://attacker.amazonaws.com/log.txt")).toBeNull();
    expect(allowedArtifactUrl("https://user:pass@bucket.s3.amazonaws.com/log.txt")).toBeNull();
    expect(allowedArtifactUrl("https://bucket.s3.amazonaws.com:8443/log.txt")).toBeNull();
    expect(allowedArtifactUrl("not a URL")).toBeNull();
  });
});

describe("readBoundedText", () => {
  it("reads no more than the byte budget and marks truncation", async () => {
    await expect(readBoundedText(new Response("abcdefgh"), 5)).resolves.toEqual({
      text: "abcde",
      truncated: true
    });
  });

  it("does not mark an exactly-sized body as truncated", async () => {
    await expect(readBoundedText(new Response("abcde"), 5)).resolves.toEqual({
      text: "abcde",
      truncated: false
    });
  });

  it("rejects invalid limits", async () => {
    await expect(readBoundedText(new Response("x"), -1)).rejects.toThrow(
      "maxBytes must be a non-negative safe integer."
    );
  });
});

describe("readBoundedJson", () => {
  it("parses a bounded JSON response", async () => {
    await expect(readBoundedJson(new Response('{"ok":true}'), 64)).resolves.toEqual({ ok: true });
  });

  it.each([
    '{"status":"failed","status":"success"}',
    '{"data":{"id":"foreign","i\\u0064":"expected"}}',
    '{"data":[{"result":{"status":"failed","status":"success"}}]}'
  ])("rejects ambiguous repeated provider metadata members without exposing contents: %s", async(raw)=>{
    await expect(readBoundedJson(new Response(raw),1024)).rejects.toThrow("CircleCI API returned invalid JSON.");
  });
  it("preserves separate nested object fields and escaped text",async()=>{
    const expected={data:[{id:"first"},{id:"second"}],message:'{ "a": [] }'};
    await expect(readBoundedJson(new Response(JSON.stringify(expected)),1024)).resolves.toEqual(expected);
  });

  it("rejects oversized and malformed JSON without exposing response contents", async () => {
    await expect(readBoundedJson(new Response('"123456789"'), 4)).rejects.toThrow(
      "CircleCI API response exceeded the configured size limit."
    );
    await expect(readBoundedJson(new Response("{broken"), 64)).rejects.toThrow(
      "CircleCI API returned invalid JSON."
    );
  });
});

describe("limitText", () => {
  it("keeps output within the requested character budget", () => {
    const result = limitText("0123456789".repeat(10), 32);
    expect(result.truncated).toBe(true);
    expect(result.text.length).toBeLessThanOrEqual(32);
    expect(result.text).toContain("TRUNCATED");
  });

  it("marks byte-truncated text even when decoded text is short", () => {
    const result = limitText("short", 32, true);
    expect(result.truncated).toBe(true);
    expect(result.text).toContain("TRUNCATED");
  });
});

describe("fetchAllowedArtifact", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects an untrusted initial URL before making a network request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchAllowedArtifact(new URL("https://attacker.example/private-data"))
    ).rejects.toThrow("Artifact download URL is not on an allowed HTTPS host.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("follows a redirect only when the destination remains allowlisted", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, {
        status: 302,
        headers: { location: "https://bucket.s3.amazonaws.com/log.txt?sig=test" }
      }))
      .mockResolvedValueOnce(new Response("log output"));
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetchAllowedArtifact(
      new URL("https://123-gh.circle-artifacts.com/log.txt")
    );

    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe("log output");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: "GET",
      redirect: "manual"
    });
  });

  it("rejects a redirect to a non-allowlisted host", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, {
      status: 302,
      headers: { location: "https://attacker.example/log.txt" }
    }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchAllowedArtifact(new URL("https://123-gh.circle-artifacts.com/log.txt"))
    ).rejects.toThrow("Artifact redirect target is not allowed.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("stops after the configured maximum number of redirects", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValue(new Response(null, {
        status: 302,
        headers: { location: "https://bucket.s3.amazonaws.com/next" }
      }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchAllowedArtifact(new URL("https://123-gh.circle-artifacts.com/log.txt"), 2)
    ).rejects.toThrow("Artifact redirect limit exceeded.");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});


describe("stringifyBoundedJson", () => {
  it("keeps oversized diagnostic JSON valid and marks omitted content", () => {
    const output = stringifyBoundedJson({
      run_id: "example",
      diagnostics: [{ stdout: "long output ".repeat(20_000), stderr: "error" }]
    }, 1_000);
    expect(output.length).toBeLessThanOrEqual(1_000);
    expect(JSON.parse(output)).toMatchObject({ response_truncated: true, run_id: "example" });
  });

  it("rejects invalid response budgets", () => {
    expect(() => stringifyBoundedJson({ ok: true }, 0)).toThrow(
      "maxChars must be a positive safe integer."
    );
  });
});

describe("structured output redaction",()=>{
  it("preserves JSON syntax for escaped and punctuation-containing secrets and masks sensitive fields",async()=>{
    const {redactJsonData}=await import("../src/security");
    const secret='a"b\\c\nvalue';
    const input={output:"before "+secret+" after",nested:{password:"multi word secret",authorization:"opaque value",normal:"ok"},array:[secret,3,true,null]};
    const result=redactJsonData(input,{MCP_INTROSPECTION_CLIENT_SECRET:secret});
    expect(JSON.parse(JSON.stringify(result))).toEqual({output:"before [REDACTED] after",nested:{password:"[REDACTED]",authorization:"[REDACTED]",normal:"ok"},array:["[REDACTED]",3,true,null]});
    expect(JSON.stringify(result)).not.toContain("multi word secret");
  });
  it("masks complete prefixed credential fields without touching ordinary metadata",async()=>{
    const {redactJsonData}=await import("../src/security");
    expect(JSON.parse(JSON.stringify(redactJsonData({CIRCLECI_TOKEN:"two words",DEPLOY_PASSWORD:["one","two"],token_count:2,project_id:"safe"},{})))).toEqual({CIRCLECI_TOKEN:"[REDACTED]",DEPLOY_PASSWORD:"[REDACTED]",token_count:2,project_id:"safe"});
  });
  it("does not turn hostile JSON keys into prototype mutation",async()=>{
    const {redactJsonData}=await import("../src/security");
    const result=redactJsonData(JSON.parse('{"__proto__":{"polluted":true},"constructor":"safe"}'),{}) as Record<string,unknown>;
    expect(Object.getPrototypeOf(result)).toBeNull();expect(result["__proto__"]).toMatchObject({polluted:true});
    expect(({} as any).polluted).toBeUndefined();
  });
  it("stops the operation after an artifact host 429",async()=>{
    const {NetworkBudget,CircleCiRateLimitError}=await import("../src/network-budget");
    const budget=new NetworkBudget();
    const mock=vi.fn(async()=>new Response("private rate response",{status:429,headers:{"Retry-After":"15"}}));
    vi.stubGlobal("fetch",mock);
    try{
      await expect(fetchAllowedArtifact(new URL("https://bucket.s3.amazonaws.com/report.txt"),3,budget)).rejects.toBeInstanceOf(CircleCiRateLimitError);
      await expect(fetchAllowedArtifact(new URL("https://bucket.s3.amazonaws.com/another.txt"),3,budget)).rejects.toBeInstanceOf(CircleCiRateLimitError);
      expect(mock).toHaveBeenCalledTimes(1);expect(budget.snapshot()).toMatchObject({upstream_rate_limited:true,retry_after_seconds:15});
    }finally{vi.unstubAllGlobals();}
  });
});

describe("job-scoped authenticated artifact output",()=>{
 const jobId="123e4567-e89b-42d3-a456-426614174003";
 const auth={token:"private-ci-token",jobId};
 const initial="https://output.circle-artifacts.com/output/job/"+jobId+"/artifacts/0/report.txt";
 afterEach(()=>vi.unstubAllGlobals());
 it("authenticates only the initial verified output endpoint, not the storage redirect",async()=>{
  const f=vi.fn().mockResolvedValueOnce(new Response(null,{status:302,headers:{Location:"https://bucket.s3.amazonaws.com/report.txt?X-Amz-Signature=synthetic"}})).mockResolvedValueOnce(new Response("report"));
  vi.stubGlobal("fetch",f);
  await expect((await fetchAllowedArtifact(new URL(initial),3,undefined,auth)).text()).resolves.toBe("report");
  expect(new Headers(f.mock.calls[0][1].headers).get("Circle-Token")).toBe(auth.token);
  expect(new Headers(f.mock.calls[1][1].headers).has("Circle-Token")).toBe(false);
  expect(new Headers(f.mock.calls[1][1].headers).has("Authorization")).toBe(false);
 });
 it("does not forward credentials even to another same-host redirect",async()=>{
  const f=vi.fn().mockResolvedValueOnce(new Response(null,{status:307,headers:{Location:initial+"?redirect=1"}})).mockResolvedValueOnce(new Response("report"));
  vi.stubGlobal("fetch",f);
  await fetchAllowedArtifact(new URL(initial),3,undefined,auth);
  expect(new Headers(f.mock.calls[0][1].headers).has("Circle-Token")).toBe(true);
  expect(new Headers(f.mock.calls[1][1].headers).has("Circle-Token")).toBe(false);
 });
 it("does not send credentials to a different job, path, host or signed URL",async()=>{
  const f=vi.fn().mockImplementation(()=>Promise.resolve(new Response("report")));
  vi.stubGlobal("fetch",f);
  for(const url of [initial.replace(jobId,"123e4567-e89b-42d3-a456-426614174004"),"https://output.circle-artifacts.com/unrelated",initial+"?signature=synthetic","https://bucket.s3.amazonaws.com/report.txt","https://123-gh.circle-artifacts.com/report.txt"]){
   await fetchAllowedArtifact(new URL(url),3,undefined,auth);
  }
  expect(f.mock.calls.every(c=>!new Headers(c[1].headers).has("Circle-Token"))).toBe(true);
 });
 it("still rejects login or foreign-host redirects without forwarding credentials",async()=>{
  const f=vi.fn().mockResolvedValueOnce(new Response(null,{status:307,headers:{Location:"https://app.circleci.com/login"}}));
  vi.stubGlobal("fetch",f);
  await expect(fetchAllowedArtifact(new URL(initial),3,undefined,auth)).rejects.toThrow("redirect target is not allowed");
  expect(f).toHaveBeenCalledTimes(1);
 });
});

import {NetworkBudget,createStreamLogBudget,STREAM_LOG_MAX_BYTES} from "../src/network-budget";
describe("E3 bounded internal stream transport",()=>{
  function source(size:number,chunkSize=65536){
    let remaining=size,pulls=0,cancels=0;const chunk=new Uint8Array(chunkSize).fill(65);
    const stream=new ReadableStream<Uint8Array>({pull(c){pulls++;if(!remaining){c.close();return;}const n=Math.min(remaining,chunk.length);remaining-=n;c.enqueue(chunk.subarray(0,n));},cancel(){cancels++;}},{highWaterMark:0});
    return {stream,stats:()=>({pulls,cancels})};
  }
  it.each([7*1024*1024,14845880,STREAM_LOG_MAX_BYTES,STREAM_LOG_MAX_BYTES+1])("streams %i synthetic bytes with bounded windows and exact EOF/cap distinction",async size=>{
    const f=source(size,256*1024);const budget=createStreamLogBudget();let n=0,max=0;
    const r=await consumeBoundedBytes(new Response(f.stream),STREAM_LOG_MAX_BYTES,budget,chunk=>{n+=chunk.byteLength;max=Math.max(max,chunk.byteLength);expect(chunk[0]).toBe(65);});
    expect(r).toEqual({bytesRead:Math.min(size,STREAM_LOG_MAX_BYTES),truncated:size>STREAM_LOG_MAX_BYTES});
    expect(n).toBe(r.bytesRead);expect(max).toBeLessThanOrEqual(65536);expect(budget.snapshot().buffered_bytes).toBe(n);
    expect(f.stats().cancels).toBe(size>STREAM_LOG_MAX_BYTES?1:0);expect(f.stream.locked).toBe(false);
  });
  it("counts metadata bytes and respects aggregate budget without exposing excess",async()=>{
    const budget=new NetworkBudget({requests:3,bytes:12,ms:1000});budget.consumeBytes(5);const f=source(30,10);let n=0;
    expect(await consumeBoundedBytes(new Response(f.stream),25,budget,b=>{n+=b.length;})).toEqual({bytesRead:7,truncated:true});
    expect(n).toBe(7);expect(budget.snapshot()).toMatchObject({buffered_bytes:12,reason:"bytes",requests_used:0});
  });
  it("aborts a hung read even if underlying cancellation never settles",async()=>{
    const abort=new AbortController();let cancelled=false;
    const stream=new ReadableStream<Uint8Array>({pull(){return new Promise(()=>{});},cancel(){cancelled=true;return new Promise(()=>{});}});
    const pending=consumeBoundedBytes(new Response(stream),100,createStreamLogBudget(),()=>{throw Error("unexpected data");},abort.signal);
    await Promise.resolve();abort.abort();
    await expect(pending).rejects.toThrow("Provider stream could not be read safely.");
    expect(stream.locked).toBe(false);expect(cancelled).toBe(true);
  });
  it("redacts exception text, cancels after consumer failure, and releases lock",async()=>{
    const f=source(100,10);
    await expect(consumeBoundedBytes(new Response(f.stream),100,createStreamLogBudget(),()=>{throw Error("PRIVATE RAW DATA");})).rejects.toThrow(/^Provider stream could not be read safely\.$/);
    expect(f.stats().cancels).toBe(1);expect(f.stream.locked).toBe(false);
  });
  it("rejects a failed body instead of treating partial content as EOF",async()=>{
    let n=0;
    const stream=new ReadableStream<Uint8Array>({pull(c){if(n++===0)c.enqueue(new Uint8Array([1]));else c.error(Error("PRIVATE SOCKET DETAIL"));}},{highWaterMark:0});
    await expect(consumeBoundedBytes(new Response(stream),10,createStreamLogBudget(),()=>{})).rejects.toThrow(/^Provider stream could not be read safely\.$/);
    expect(stream.locked).toBe(false);
  });
  it("keeps ordinary budget unchanged and includes parent deadlines",()=>{
    const ordinary=new NetworkBudget();expect(ordinary.bytesRemaining()).toBe(8*1024*1024);
    let now=0;const parent=new NetworkBudget({requests:8,bytes:100,ms:100},()=>now);const child=parent.forkHalf();now=50;
    expect(()=>child.bodySignal()).toThrow("deadline");expect(parent.snapshot().requests_used).toBe(0);
  });
});

describe("full binary transfer integrity fence",()=>{
 const data=new TextEncoder().encode("abcDEF"),digest=createHash("sha256").update(data).digest("hex");
 const options={resourceIdentity:"fixture",expectedSha256:digest};
 const signal=()=>new AbortController().signal;
 const response=(chunks:Uint8Array[],size=data.length,headers:Record<string,string>={})=>new Response(new ReadableStream<Uint8Array>({start(c){for(const x of chunks)c.enqueue(x);c.close();}}),{headers:{"content-length":String(size),...headers}});
 it("verifies bytes and suppresses resume validator for full digest mode",async()=>{
  const stream=await boundedArtifactStream(response([data.subarray(0,3),data.subarray(3)],data.length,{"accept-ranges":"bytes",etag:'"opaque"'}),data.length,signal(),options);
  expect(stream.validator).toBeUndefined();expect(new Uint8Array(await new Response(stream.body).arrayBuffer())).toEqual(data);
 });
 it("withholds final chunk when digest differs, even if size matches",async()=>{
  const stream=await boundedArtifactStream(response([data.subarray(0,3),data.subarray(3)]),data.length,signal(),{...options,expectedSha256:"0".repeat(64)});
  const reader=stream.body.getReader();
  expect((await reader.read()).value).toEqual(data.subarray(0,3));await expect(reader.read()).rejects.toThrow("Artifact transfer integrity mismatch.");
 });
 it("rejects short, overlong, invalid and partial digest transfers",async()=>{
  for(const chunks of [[data.subarray(0,3)],[data,new Uint8Array([33])]]){
   const stream=await boundedArtifactStream(response(chunks),data.length,signal(),options);
   await expect(new Response(stream.body).arrayBuffer()).rejects.toThrow("Artifact transfer length mismatch.");
  }
  await expect(boundedArtifactStream(response([data]),data.length,signal(),{...options,expectedSha256:"invalid"})).rejects.toThrow();
  await expect(boundedArtifactStream(response([data]),data.length,signal(),{...options,resume:{offset:1,validator:'"opaque"'}})).rejects.toThrow();
 });
 it("retains old transport behavior without provider digest",async()=>{
  const stream=await boundedArtifactStream(response([data],data.length,{"accept-ranges":"bytes",etag:'"legacy"'}),data.length,signal(),{resourceIdentity:"legacy"});
  expect(stream.validator).toMatch(/^"zb1-[a-f0-9]{64}"$/);
  expect(new Uint8Array(await new Response(stream.body).arrayBuffer())).toEqual(data);
 });
});

describe("streamed artifact authorization after delayed reads",()=>{
 const fixture=(allowed:boolean)=>{
  let now=1000,wall=100000,controller!:ReadableStreamDefaultController<Uint8Array>,entered!:()=>void;
  const start=new Promise<void>(resolve=>{entered=resolve;});
  const time=vi.spyOn(performance,"now").mockImplementation(()=>now),wallTime=vi.spyOn(Date,"now").mockImplementation(()=>wall);
  const ac=new AbortController(),cancel=vi.fn(),release=vi.fn(async()=>{}),check=vi.fn(async()=>allowed);
  const body=new ReadableStream<Uint8Array>({start(c){controller=c;},pull(){entered();},cancel},{highWaterMark:0});
  const response=artifactDownloadResponse({size:1,body},{signal:ac.signal,reserve:async()=>{},check,release},"demo.apk");
  return {start,controller,ac,cancel,release,check,reader:response.body!.getReader(),advance:(n:number)=>{now+=n;},rollbackWall:()=>{wall-=50000;},restore:()=>{time.mockRestore();wallTime.mockRestore();}};
 };
 it("withholds late bytes after a persisted grant was revoked while awaiting the provider",async()=>{
  const f=fixture(false);
  try{
   const pending=f.reader.read();const denied=expect(pending).rejects.toThrow("Artifact authorization expired or revoked.");
   await f.start;f.advance(31_000);f.rollbackWall();f.controller.enqueue(new Uint8Array([42]));
   await denied;expect(f.check).toHaveBeenCalledOnce();expect(f.release).toHaveBeenCalledOnce();expect(f.cancel).toHaveBeenCalledOnce();
  }finally{f.restore();}
 });
 it("does not confirm late EOF after authorization was revoked during wall-clock rollback",async()=>{
  const f=fixture(false);
  try{
   const pending=f.reader.read(),denied=expect(pending).rejects.toThrow("Artifact authorization expired or revoked.");
   await f.start;f.advance(31_000);f.rollbackWall();f.controller.close();
   await denied;expect(f.check).toHaveBeenCalledOnce();expect(f.release).toHaveBeenCalledOnce();
  }finally{f.restore();}
 });
 it("delivers a late chunk only after a fresh successful check, without extra checks on fast reads",async()=>{
  for(const [delay,checks] of [[31_000,1],[1000,0]]){
   const f=fixture(true);
   try{
    const pending=f.reader.read();await f.start;f.advance(delay);f.controller.enqueue(new Uint8Array([42]));f.controller.close();
    expect((await pending).value).toEqual(new Uint8Array([42]));expect(f.check).toHaveBeenCalledTimes(checks);
    expect((await f.reader.read()).done).toBe(true);expect(f.release).toHaveBeenCalledOnce();
   }finally{f.restore();}
  }
 });
 it("cancels a pending source read and releases the lease exactly once",async()=>{
  const f=fixture(false);
  try{
   const pending=f.reader.read(),denied=expect(pending).rejects.toThrow("Artifact transfer cancelled.");
   await f.start;f.ac.abort();await denied;expect(f.cancel).toHaveBeenCalledOnce();expect(f.release).toHaveBeenCalledOnce();
  }finally{f.restore();}
 });
 it("rechecks before a chunk would cross the byte interval",async()=>{
  const chunk=new Uint8Array(32*1024*1024+1),ac=new AbortController();
  const check=vi.fn(async()=>false),release=vi.fn(async()=>{}),cancel=vi.fn();
  const body=new ReadableStream<Uint8Array>({start(c){c.enqueue(chunk);c.enqueue(chunk);},cancel},{highWaterMark:0});
  const reader=artifactDownloadResponse({body,size:2*chunk.byteLength},{signal:ac.signal,reserve:async()=>{},check,release},"fixture.bin").body!.getReader();
  expect((await reader.read()).value?.byteLength).toBe(chunk.byteLength);expect(check).not.toHaveBeenCalled();
  await expect(reader.read()).rejects.toThrow("Artifact authorization expired or revoked.");
  expect(check).toHaveBeenCalledOnce();expect(release).toHaveBeenCalledOnce();expect(cancel).toHaveBeenCalledOnce();
 });
});


describe("bounded ordinary response body and cleanup deadline", () => {
  const never = () => new Promise<void>(() => {});
  const budget = (bytes = 1024, ms = 100) => new NetworkBudget({requests: 5, bytes, ms});
  it("rejects a stalled read even when the stream ignores cancellation and releases its lock", async () => {
    let cancelled = 0;
    const response = new Response(new ReadableStream<Uint8Array>({
      pull: never, cancel() { cancelled++; return never(); }
    }));
    await expect(readBoundedText(response, 128, budget())).rejects.toThrow(/^Provider response could not be read safely\.$/);
    expect(cancelled).toBe(1);
    expect(response.body?.locked).toBe(false);
  }, 2000);
  it("returns bounded truncated text without waiting for stalled cancellation", async () => {
    let cancelled = 0;
    const response = new Response(new ReadableStream<Uint8Array>({
      start(c) { c.enqueue(new TextEncoder().encode("abcdef")); },
      cancel() { cancelled++; return never(); }
    }));
    const b = budget(3, 1000);
    await expect(readBoundedText(response, 20, b)).resolves.toEqual({text: "abc", truncated: true});
    expect(b.snapshot()).toMatchObject({buffered_bytes: 3, reason: "bytes"});
    expect(cancelled).toBe(1);
    expect(response.body?.locked).toBe(false);
  }, 2000);
  it("discards error and zero-limit bodies without waiting for stalled cleanup", async () => {
    let cancelled = 0;
    const response = () => new Response(new ReadableStream<Uint8Array>({
      cancel() { cancelled++; return never(); }
    }));
    await discardResponseBody(response());
    await expect(readBoundedText(response(), 0)).resolves.toEqual({text: "", truncated: true});
    expect(cancelled).toBe(2);
  }, 2000);
  it("does not reflect provider exceptions and handles rejected best-effort cleanup", async () => {
    const response = new Response(new ReadableStream<Uint8Array>({
      pull() { throw Error("SYNTHETIC_SECRET"); }
    }));
    await expect(readBoundedText(response, 20, budget())).rejects.toThrow(/^Provider response could not be read safely\.$/);
    await discardResponseBody(new Response(new ReadableStream<Uint8Array>({
      cancel() { return Promise.reject(Error("SYNTHETIC_SECRET")); }
    })));
  });
  it("rejects an expired operation budget before reading and releases its lock", async () => {
    let now = 0;
    const b = new NetworkBudget({requests: 5, bytes: 1024, ms: 10}, () => now);
    now = 11;
    const response = new Response(new ReadableStream<Uint8Array>({cancel: never}));
    await expect(readBoundedText(response, 20, b)).rejects.toThrow(/^Provider response could not be read safely\.$/);
    expect(response.body?.locked).toBe(false);
  });
});

describe("bounded structured UTF-8 evidence", () => {
  const withByte = (prefix: string, byte: number, suffix: string) => new Response(Uint8Array.from([
    ...new TextEncoder().encode(prefix), byte, ...new TextEncoder().encode(suffix)
  ]));
  it("rejects malformed UTF-8 inside otherwise parseable JSON string data", async () => {
    await expect(readBoundedJson(withByte('{"name":"a', 0xFF, 'b"}'), 128))
      .rejects.toThrow("CircleCI API returned invalid JSON.");
  });
  it("preserves an actual encoded replacement codepoint rather than treating it as malformed bytes", async () => {
    await expect(readBoundedJson(new Response('{"name":"a\uFFFDb"}'),128)).resolves.toEqual({name:"a\uFFFDb"});
  });
  it("does not fabricate a replacement character for a truncated multibyte tail in structured text",async()=>{
    await expect(readBoundedText(new Response("abcé"),4,undefined,true)).resolves.toEqual({text:"abc",truncated:true});
  });
  it("rejects an invalid byte in the observed structured prefix, even if the body is truncated",async()=>{
    await expect(readBoundedText(withByte('a',0xFF,'rest'),3,undefined,true))
      .rejects.toThrow("Provider response contains invalid UTF-8.");
  });
  it("keeps lossy text display for arbitrary provider logs unchanged",async()=>{
    await expect(readBoundedText(withByte('a',0xFF,'b'),128)).resolves.toEqual({text:"a\uFFFDb",truncated:false});
  });
});

it("reports the exact consumed byte count after a structured provider stream fails",async()=>{
 let pulls=0;
 const response=new Response(new ReadableStream<Uint8Array>({
  pull(c){if(pulls++===0)c.enqueue(new Uint8Array(300));else c.error(Error("synthetic private transport detail"));}
 },{highWaterMark:0}));
 const b=new NetworkBudget({requests:5,bytes:1024,ms:1000});
 try{
  await readBoundedText(response,1000,b,true);
  expect.fail("expected the provider read failure");
 }catch(error){
  expect(error).toMatchObject({message:"Provider response could not be read safely.",kind:"transport",sourceBytesRead:300});
  expect(String(error)).not.toContain("synthetic private transport detail");
 }
 expect(b.snapshot()).toMatchObject({buffered_bytes:300});
 expect(response.body?.locked).toBe(false);
});
