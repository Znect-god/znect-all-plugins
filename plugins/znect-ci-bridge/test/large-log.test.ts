import {describe,expect,it} from "vitest";
import {createHash} from "node:crypto";
import {inspectLargeLog,parseLargeLogOptions,normalizeLargeLog,LARGE_LOG_MAX_BYTES,createStreamLogProjection,STREAM_LOG_MAX_LINE_UNITS,createRelayWholeLogProjection} from "../src/large-log";
const opts=(view:"scan"|"tail"|"range")=>({view,maxChars:1000} as const);
const redact=(s:string)=>s.replace(/private-fixture-key/g,"[REDACTED]");
describe("opt-in large log inspection",()=>{
  it("finds late timeout beyond 40k and groups warnings without declaring root cause",async()=>{
    const raw="\x1b[34mprogress\x1b[0m\r\n".repeat(250000)+"warning: fixture\r\nwarning: fixture\r\ncontext deadline exceeded\r\n";
    expect(new TextEncoder().encode(raw).length).toBeLessThan(LARGE_LOG_MAX_BYTES);
    const result=await inspectLargeLog(raw,false,opts("scan"),"job:1:stdout",redact);
    expect(result).toMatchObject({coverage:"provider_response_eof",provider_full_log_verified:false,observed_lines:250003,
      diagnostic_matches:{timeout:{count:1,last_line:250003},warning:{count:2}},warning_groups:[{message:"warning: fixture",count:2}]});
    expect(result.output).toContain("context deadline exceeded");
  });
  it("labels capped prefix and drops partial last line",async()=>{
    const result=await inspectLargeLog("first\r\nwarning: fixture\r\nprivate-fixture-ke",true,opts("tail"),"scope",redact);
    expect(result).toMatchObject({source_truncated:true,coverage:"bounded_provider_prefix",observed_lines:2});
    expect(result.output).not.toContain("private-fixture");
  });
  it("normalizes controls before redacting and paginating",async()=>{
    expect(normalizeLargeLog("private-\x1b[0mfixture-key\r\n",false,redact)).toBe("[REDACTED]\n");
    const raw="😀"+"x".repeat(255)+"\nlate\n";
    const a=await inspectLargeLog(raw,false,{...opts("range"),maxChars:256},"scope",redact);
    if(!("next_offset" in a)||a.next_offset===null)throw Error("missing continuation");
    const next=await inspectLargeLog(raw,false,{...opts("range"),offset:a.next_offset,snapshot:a.snapshot},"scope",redact);
    expect(a.output+next.output).toBe(raw);
    await expect(inspectLargeLog(raw+"changed",false,{...opts("range"),offset:a.next_offset,snapshot:a.snapshot},"scope",redact)).rejects.toMatchObject({status:409});
    await expect(inspectLargeLog(raw,false,{...opts("range"),snapshot:a.snapshot},"foreign",redact)).rejects.toMatchObject({status:409});
    await expect(inspectLargeLog(raw,false,{...opts("range"),offset:1},"scope",redact)).rejects.toMatchObject({status:416});
  });
  it("validates coordinates, duplicate fields and literal search",async()=>{
    for(const query of ["offset=1","view=range&offset=1","view=range&start_line=0","view=tail&search=x","view=scan&view=tail","view=range&offset=1&start_line=2"]){
      expect(()=>parseLargeLogOptions(new URLSearchParams(query),1000)).toThrow();
    }
    expect(parseLargeLogOptions(new URLSearchParams("view=scan&search=%5Ba%5D"),40000)).toMatchObject({maxChars:30000,search:"[a]"});
    const result=await inspectLargeLog("a\n[a]\nA\nerror: fixture\n",false,{...opts("scan"),search:"[a]"},"scope",redact);
    expect(result).toMatchObject({diagnostic_matches:{literal_search:{count:1,last_line:2},error:{count:1,last_line:4}}});
    const row=await inspectLargeLog("one\ntwo\nthree",false,{...opts("range"),startLine:2},"scope",redact);
    expect(row.output).toBe("two\nthree");
  });
});

it("ranks common warning groups across the bounded inventory, not just first groups",async()=>{
  const text=Array.from({length:40},(_,i)=>"warning: unique "+i+"\n").join("")+
    ("warning: common "+"x".repeat(200)+"\n").repeat(100);
  const r=await inspectLargeLog(text,false,{view:"scan",maxChars:12000},"scope",redact);
  expect(r).toMatchObject({warning_groups_observed:41,ungrouped_warning_lines:0,omitted_warning_groups:17,omitted_group_warning_lines:17});
  if(!("warning_groups" in r)||!r.warning_groups)throw Error("missing warning groups");
  expect(r.warning_groups[0]).toMatchObject({count:100,message_excerpt:true});
});


describe("E3 internal v2 streaming normalization and projection",()=>{
  const scope="job:1:stdout",enc=new TextEncoder(),env={CIRCLECI_TOKEN:"private-fixture-key"};
  function project(raw:string,view:"scan"|"tail"|"range"="scan",chunk=17,extra:Partial<Parameters<typeof createStreamLogProjection>[0]>={},truncated=false){
    const p=createStreamLogProjection({view,maxChars:1000,...extra},scope,env),bytes=enc.encode(raw);
    for(let i=0;i<bytes.length;i+=chunk)p.accept(bytes.subarray(i,i+chunk));
    return p.finish(truncated);
  }
  it("uses chunk-independent snapshots and redacts split UTF-8, ANSI and multiline credentials",()=>{
    const raw="😀 private-\x1b[31mfixture-key\x1b[0m\r\nwarning: fixture\r\n-----BEGIN PRIVATE KEY-----\nprivate-material\n-----END PRIVATE KEY-----\nBearer\nopaque-credential\nAuthorization: secret\n  folded-secret\ncontext deadline exceeded\n";
    const a=project(raw,"scan",1),b=project(raw,"scan",73);
    expect(a).toEqual(b);expect(a).toMatchObject({log_view_version:2,observed_lines:10,diagnostic_matches:{warning:{count:1,last_line:2},timeout:{count:1,last_line:10}}});
    const body=JSON.stringify(a);for(const v of ["private-fixture-key","private-material","opaque-credential","folded-secret","Authorization: secret"])expect(body).not.toContain(v);
    expect(a.output).toContain("😀 [REDACTED]");
  });
  it("removes C1 CSI/OSC commands, not just their control markers, across byte boundaries",()=>{
    const raw="\u009d2;warning: hidden title\u009c\u009b31merror: actual\u009b0m\n\u009d8;;https://fixture.invalid\x1b\\link\u009d8;;\x07\n";
    const expected="error: actual\nlink\n";
    for(const chunk of [1,2,7,65536]){
      const scanned=project(raw,"scan",chunk);
      expect(scanned).toMatchObject({output:expected,observed_lines:2,observed_utf16_units:expected.length,diagnostic_matches:{error:{count:1,last_line:1}}});
      expect(scanned.diagnostic_matches).not.toHaveProperty("warning");
      const range=project(raw,"range",chunk),whole=createRelayWholeLogProjection(scope,env);
      for(let i=0,bytes=enc.encode(raw);i<bytes.length;i+=chunk)whole.accept(bytes.subarray(i,i+chunk));
      expect(range.output).toBe(expected);expect(whole.finish(false)).toMatchObject({text:expected,snapshot:range.snapshot});
    }
  });
  it.each(["\u0090","\u0098","\u009e","\u009f"])("does not produce evidence from unsupported C1 command strings: %j",control=>{
    expect(()=>project("visible\n"+control+"warning: hidden payload\u009c\n","scan",1)).toThrow("Unsupported terminal sequence");
  });
  it("supports range continuation across surrogate boundaries and verifies snapshot/scope",()=>{
    const raw="x".repeat(255)+"😀\nsecond\nthird\n";
    const a=project(raw,"range",3,{maxChars:256});
    expect(a).toMatchObject({output:"x".repeat(255),next_offset:255,start_line:1,end_line:1});
    const b=project(raw,"range",7,{maxChars:256,offset:255,snapshot:a.snapshot});
    expect(a.output+b.output).toBe(raw);
    expect(()=>project(raw,"range",9,{offset:256,snapshot:a.snapshot})).toThrow("Unicode");
    expect(()=>project(raw+"changed","range",7,{offset:255,snapshot:a.snapshot})).toThrow("snapshot changed");
    const foreign=createStreamLogProjection({view:"range",maxChars:256,snapshot:a.snapshot},"foreign",env);foreign.accept(enc.encode(raw));
    expect(()=>foreign.finish(false)).toThrow("snapshot changed");
    expect(project(raw,"range",9,{startLine:2}).output).toBe("second\nthird\n");
  });
  it("keeps the tail contiguous when truncation crosses a Unicode pair",()=>{
    const raw="prefix\n"+"😀"+"x".repeat(255);
    const out=project(raw,"tail",5,{maxChars:256});
    expect(out).toMatchObject({output:"x".repeat(255),offset:raw.length-255,start_line:2,end_line:2});
    expect(raw.slice(raw.length-255)).toBe(out.output);
  });
  it("rejects unsafe continuation options and masks Unicode whitespace after Bearer",()=>{
    const raw="Bearer\u00a0\nopaque-secret\nnormal\n";
    expect(project(raw,"tail").output).not.toContain("opaque-secret");
    expect(()=>project(raw,"range",9,{offset:1})).toThrow("Invalid streaming view options");
    expect(()=>project(raw,"scan",9,{search:"\n"})).toThrow("Invalid streaming view options");
    const p=createStreamLogProjection({view:"tail",maxChars:256},scope,env);
    expect(()=>p.accept(new Uint8Array(65537))).toThrow("byte limit");
    expect(()=>p.finish(false)).toThrow("not active");
  });
  it("distinguishes capped prefix and drops partial UTF-8, terminal and credential fragments",()=>{
    const p=createStreamLogProjection({view:"tail",maxChars:256},scope,env);
    p.accept(enc.encode("first\nwarning: fixture\nprivate-fixture-ke"));p.accept(new Uint8Array([0xf0,0x9f]));
    const out=p.finish(true);
    expect(out).toMatchObject({coverage:"bounded_provider_prefix",observed_lines:2,source_truncated:true,provider_full_log_verified:false,output:"first\nwarning: fixture\n"});
  });
  it("fails closed for overlong, invalid UTF-8, ambiguous quoted secrets and unsupported controls",()=>{
    expect(()=>project("x".repeat(STREAM_LOG_MAX_LINE_UNITS+1),"tail")).toThrow("overlong line");
    expect(()=>project('PASSWORD="unterminated\nprivate value\n',"tail")).toThrow("safely redacted");
    expect(()=>project("abc\x1b[","tail")).toThrow("Incomplete terminal");
    expect(()=>createStreamLogProjection({view:"tail",maxChars:256},scope,{CIRCLECI_TOKEN:"multiline\nsecret"})).toThrow("control characters");
    const p=createStreamLogProjection({view:"tail",maxChars:256},scope,env);
    expect(()=>p.accept(new Uint8Array([0xff]))).toThrow("UTF-8");
    expect(()=>p.finish(false)).toThrow("not active");
  });
  it("scans a generated 25 MiB stream without constructing an entire log string",()=>{
    const p=createStreamLogProjection({view:"scan",maxChars:12000},scope,env);
    const block=enc.encode(("progress "+"x".repeat(118)+"\n").repeat(256)); // exactly 32,768 bytes
    const cap=25*1024*1024,tail=enc.encode("\ncontext deadline exceeded\n");let bytes=0;
    while(bytes+block.length+tail.length<=cap){p.accept(block);bytes+=block.length;}
    const rest=cap-bytes-tail.length;p.accept(enc.encode("x".repeat(rest)));p.accept(tail);
    const result=p.finish(false);
    expect(result).toMatchObject({observed_utf16_units:cap,source_byte_cap:cap,source_truncated:false,coverage:"provider_response_eof",diagnostic_matches:{timeout:{count:1}}});
    expect(result.output).toContain("context deadline exceeded");
    expect(JSON.stringify(result).length).toBeLessThan(16000);
  },30000);
});


describe("owner-only whole-log projection",()=>{
  it("normalizes and retains an actual 20 MiB stream in one pass, with snapshot parity",()=>{
    const size=20*1024*1024,block=new TextEncoder().encode(("progress "+"x".repeat(118)+"\n").repeat(256)),scope=JSON.stringify(["fixture-project","fixture-connection","fixture-job",0,0,"stdout"]);
    const p=createRelayWholeLogProjection(scope,{CIRCLECI_TOKEN:"fixture-credential"}),h=createHash("sha256").update("cibridge-log-v2\0"+JSON.stringify(scope)+"\0");
    let bytes=0;while(bytes<size){const b=block.subarray(0,Math.min(block.length,size-bytes));p.accept(b);h.update(b);bytes+=b.length;}
    const r=p.finish(false);expect(r.text.length).toBe(size);expect(r.observed_utf16_units).toBe(size);expect(r.snapshot).toBe(h.update("\0"+"0").digest("hex"));expect(r.coverage).toBe("provider_response_eof");
  },60000);
  it("redacts split credentials and rejects a provider prefix instead of exporting it",()=>{
    const e=new TextEncoder(),p=createRelayWholeLogProjection("scope",{CIRCLECI_TOKEN:"fixture-secret-key"});p.accept(e.encode("fixture-se"));p.accept(e.encode("cret-key\r\nlast\n"));
    expect(p.finish(false).text).toBe("[REDACTED]\nlast\n");
    const q=createRelayWholeLogProjection("scope",{CIRCLECI_TOKEN:"fixture-secret-key"});q.accept(e.encode("partial\n"));expect(()=>q.finish(true)).toThrow("sealed_log_incomplete");
  });
});
