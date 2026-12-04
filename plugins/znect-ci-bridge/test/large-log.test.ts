import {describe,expect,it} from "vitest";
import {inspectLargeLog,parseLargeLogOptions,normalizeLargeLog,LARGE_LOG_MAX_BYTES} from "../src/large-log";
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
