import {createHash} from "node:crypto";
import {createStreamingLineRedactor,redactKnownSecrets,type SecretEnv} from "./security";
import {STREAM_LOG_MAX_BYTES} from "./network-budget";
// Opt-in bounded inspection of authorized provider output. No storage or raw export.
export const LARGE_LOG_MAX_BYTES=7*1024*1024;
const MAX_VIEW_UNITS=8*1024*1024;
export type LargeLogOptions={version?:2;view:"scan"|"tail"|"range";maxChars:number;offset?:number;startLine?:number;snapshot?:string;search?:string};
export class LargeLogError extends Error {
  constructor(message:string,readonly status:400|409|413|416){super(message);}
}
export function parseLargeLogOptions(params:URLSearchParams,maxChars:number):LargeLogOptions|null{
  const keys=["view","offset","start_line","snapshot","search","log_version"];
  if(keys.some(k=>params.getAll(k).length>1))throw new LargeLogError("Duplicate log view parameter.",400);
  const view=params.get("view");
  if(view===null){
    if(keys.slice(1).some(k=>params.has(k)))throw new LargeLogError("Explicit log view required.",400);
    return null;
  }
  if(view!=="scan"&&view!=="tail"&&view!=="range")throw new LargeLogError("Invalid log view.",400);
  const version=params.get("log_version");
  if(version!==null&&version!=="2")throw new LargeLogError("Unsupported log view version.",400);
  const coordinateLimit=version==="2"?STREAM_LOG_MAX_UNITS:MAX_VIEW_UNITS;
  const integer=(key:string,min:number)=>{
    const raw=params.get(key);if(raw===null)return undefined;
    if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<min||Number(raw)>coordinateLimit)
      throw new LargeLogError("Invalid log coordinate.",400);
    return Number(raw);
  };
  const offset=integer("offset",0),startLine=integer("start_line",1);
  const snapshot=params.get("snapshot")??undefined,search=params.get("search")??undefined;
  if((offset!==undefined||startLine!==undefined)&&view!=="range"||
    (offset!==undefined&&startLine!==undefined)||(offset!==undefined&&offset>0&&!snapshot)||
    (snapshot!==undefined&&!/^[a-f0-9]{64}$/.test(snapshot))||
    (search!==undefined&&(view!=="scan"||search.length<1||search.length>128||/[\x00-\x1f\x7f]/.test(search))))
    throw new LargeLogError("Invalid log view options; continuation requires snapshot.",400);
  if(!Number.isSafeInteger(maxChars)||maxChars<256)throw new LargeLogError("Advanced log views require max_chars >= 256.",400);
  return {view,maxChars:Math.min(maxChars,30000),offset,startLine,snapshot,search,...(version==="2"?{version:2 as const}:{})};
}
// Coordinates belong to normalized, redacted data, never the original bytes.
export function normalizeLargeLog(raw:string,upstreamTruncated:boolean,redact:(text:string)=>string):string {
  let text=raw.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\|$)/g,"")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,"")
    .replace(/\r\n?/g,"\n").replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g,"");
  if(upstreamTruncated)text=text.slice(0,text.lastIndexOf("\n")+1);
  text=redact(text);
  if(text.length>MAX_VIEW_UNITS)throw new LargeLogError("Normalized log exceeds the safe inspection limit.",413);
  return text;
}
function lineAt(text:string,offset:number):number{
  let line=1,pos=-1;
  while((pos=text.indexOf("\n",pos+1))>=0&&pos<offset)line++;
  return line;
}
function safeEnd(text:string,end:number):number{
  if(end>0&&end<text.length&&text.charCodeAt(end)>=0xdc00&&text.charCodeAt(end)<=0xdfff&&
    text.charCodeAt(end-1)>=0xd800&&text.charCodeAt(end-1)<=0xdbff)return end-1;
  return end;
}
function tailStart(text:string,max:number):number{
  const start=Math.max(0,text.length-max);
  return safeEnd(text,start)===start?start:start+1;
}
function excerpt(line:string,index:number,max:number):string {
  const start=safeEnd(line,Math.max(0,index-Math.floor(max/3)));
  const end=safeEnd(line,Math.min(line.length,start+max));
  return line.slice(start,end);
}
export async function inspectLargeLog(raw:string,upstreamTruncated:boolean,options:LargeLogOptions,scopeKey:string,redact:(text:string)=>string){
  const text=normalizeLargeLog(raw,upstreamTruncated,redact);
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([scopeKey,upstreamTruncated,text])));
  const snapshot=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
  if(options.snapshot&&options.snapshot!==snapshot)throw new LargeLogError("Log snapshot changed; restart inspection.",409);
  const lines=text.length?lineAt(text,text.length)-(text.endsWith("\n")?1:0):0;
  const meta={log_view_version:1,view:options.view,snapshot,coordinate_space:"normalized_redacted_utf16",
    coverage:upstreamTruncated?"bounded_provider_prefix":"provider_response_eof",
    provider_full_log_verified:false,source_truncated:upstreamTruncated,source_byte_cap:LARGE_LOG_MAX_BYTES,
    observed_utf16_units:text.length,observed_lines:lines,effective_max_chars:options.maxChars,
    normalization:"terminal_controls_removed_crlf_to_lf_credentials_redacted_partial_final_line_omitted",
    stateless_refetch:true};
  if(options.view==="range"||options.view==="tail"){
    let start=options.view==="tail"?tailStart(text,options.maxChars):options.offset??0;
    if(options.startLine!==undefined){
      if(options.startLine>Math.max(1,lines))throw new LargeLogError("Requested line outside observed log.",416);
      for(let n=1;n<options.startLine;n++)start=text.indexOf("\n",start)+1;
    }
    if(start>text.length||safeEnd(text,start)!==start)throw new LargeLogError("Offset outside observed log or splits a Unicode character.",416);
    const end=options.view==="tail"?text.length:safeEnd(text,Math.min(text.length,start+options.maxChars));
    const output=text.slice(start,end);
    return {...meta,output,offset:start,end_offset:end,start_line:text.length?lineAt(text,start):null,
      end_line:output.length?lineAt(text,end-1):null,next_offset:options.view==="range"&&end<text.length?end:null,
      observed_end_reached:end===text.length,truncated:upstreamTruncated||start>0||end<text.length};
  }
  type Match={count:number;first_line:number;last_line:number;last_excerpt:string;last_offset:number};
  const findings:Record<string,Match>={};
  const patterns:[string,RegExp][]=[
    ["timeout",/\b(?:context deadline exceeded|deadline exceeded|timed out|timeout|time limit exceeded)\b/i],
    ["error",/\berror\s*:|\b(?:fatal error|cmake error|undefined reference|segmentation fault|build stopped|out of memory|no space left on device)\b/i],
    ["warning",/\bwarning\s*:/i]
  ];
  const groupLimit=Math.min(24,Math.floor(options.maxChars/256)),groupCapacity=512,groups=new Map<string,Match>();
  let warningUngrouped=0,from=0,lineNo=0;
  const needle=options.search;
  const cap=Math.max(16,Math.min(320,Math.floor(options.maxChars/64)));
  const add=(prev:Match|undefined,line:string,at:number):Match=>({
    count:(prev?.count??0)+1,first_line:prev?.first_line??lineNo,last_line:lineNo,
    last_excerpt:excerpt(line,at,cap),last_offset:from+at});
  while(from<text.length){
    const lf=text.indexOf("\n",from),end=lf<0?text.length:lf;
    const line=text.slice(from,end);lineNo++;
    for(const [kind,re] of patterns){
      const at=line.search(re);if(at<0)continue;
      findings[kind]=add(findings[kind],line,at);
      if(kind==="warning"){
        const message=line.slice(at).trim();
        if(message.length>2048||(!groups.has(message)&&groups.size>=groupCapacity)){warningUngrouped++;continue;}
        groups.set(message,add(groups.get(message),line,at));
      }
    }
    if(needle!==undefined){const at=line.indexOf(needle);if(at>=0)findings.literal_search=add(findings.literal_search,line,at);}
    from=lf<0?text.length:lf+1;
  }
  const ranked=[...groups.entries()].sort((a,b)=>b[1].count-a[1].count||a[1].first_line-b[1].first_line);
  const selected=ranked.slice(0,groupLimit);
  const start=tailStart(text,Math.min(6000,Math.floor(options.maxChars/4)));
  return {...meta,truncated:upstreamTruncated||start>0,observed_end_reached:true,
    counts_are_matching_lines_not_confirmed_failures:true,diagnostic_matches:findings,
    warning_groups:selected.map(([message,match])=>({message:message.slice(0,safeEnd(message,180)),message_excerpt:message.length>180,...match})),
    warning_groups_observed:groups.size,warning_group_capacity:groupCapacity,
    omitted_warning_groups:ranked.length-selected.length,omitted_group_warning_lines:ranked.slice(groupLimit).reduce((sum,[,m])=>sum+m.count,0),
    ungrouped_warning_lines:warningUngrouped,warning_group_limit:groupLimit,
    output:text.slice(start),tail_offset:start,tail_start_line:text.length?lineAt(text,start):null};
}


// Internal v2 projection. Public v1 remains unchanged until transport and
// schema acceptance. Memory is independent of total log size except for bounded
// warning-group inventory, line buffer, tail/range output and hash window.
export const STREAM_LOG_MAX_LINE_UNITS=65536;
const STREAM_LOG_MAX_UNITS=32*1024*1024;
type StreamMatch={count:number;first_line:number;last_line:number;last_excerpt:string;last_offset:number};
type TailPart={text:string;line:number};
export function createStreamLogProjection(options:LargeLogOptions,scopeKey:string,env:SecretEnv,onNormalizedLine?:(line:string)=>void) {
  if(!Number.isSafeInteger(options.maxChars)||options.maxChars<256||options.maxChars>30000||
    !["scan","tail","range"].includes(options.view))throw new LargeLogError("Invalid streaming view.",400);
  const coordinate=(n:number|undefined,min:number)=>n===undefined||Number.isSafeInteger(n)&&n>=min&&n<=STREAM_LOG_MAX_UNITS;
  if(!coordinate(options.offset,0)||!coordinate(options.startLine,1)||
    (options.offset!==undefined||options.startLine!==undefined)&&options.view!=="range"||
    options.offset!==undefined&&options.startLine!==undefined||
    (options.offset??0)>0&&!options.snapshot||
    options.snapshot!==undefined&&!/^[a-f0-9]{64}$/.test(options.snapshot)||
    options.search!==undefined&&(options.view!=="scan"||options.search.length<1||options.search.length>128||/[\x00-\x1f\x7f]/.test(options.search)))throw new LargeLogError("Invalid streaming view options.",400);
  const redact=createStreamingLineRedactor(env);
  const decoder=new TextDecoder("utf-8",{fatal:true});
  const digest=createHash("sha256").update("cibridge-log-v2\0"+JSON.stringify(scopeKey)+"\0");
  let hashWindow="",lineBuffer="",terminal:"plain"|"escape"|"csi"|"osc"|"osc_escape"="plain";
  let afterCR=false,failed=false,finished=false,total=0,lines=0,lastNewline=false,inputBytes=0;
  let rangeStart:number|null=null,rangeLine:number|null=null,rangeEndLine:number|null=null,range="";
  const findings:Record<string,StreamMatch>={},groups=new Map<string,StreamMatch>();
  const patterns:[string,RegExp][]=[
    ["timeout",/\b(?:context deadline exceeded|deadline exceeded|timed out|timeout|time limit exceeded)\b/i],
    ["error",/\berror\s*:|\b(?:fatal error|cmake error|undefined reference|segmentation fault|build stopped|out of memory|no space left on device)\b/i],
    ["warning",/\bwarning\s*:/i]
  ];
  const groupLimit=Math.min(24,Math.floor(options.maxChars/256)),groupCapacity=512;
  const excerptCap=Math.max(16,Math.min(320,Math.floor(options.maxChars/64)));
  const tailCap=options.view==="tail"?options.maxChars:options.view==="scan"?Math.min(6000,Math.floor(options.maxChars/4)):0;
  let warningUngrouped=0,tailUnits=0,tailHead=0;
  let tail:TailPart[]=[];
  const fail=(message:string,status:413|416=413):never=>{failed=true;throw new LargeLogError(message,status);};
  function keepTail(text:string,line:number) {
    if(!tailCap||!text)return;
    const start=tailStart(text,tailCap);
    const part=text.slice(start);
    if(start>0){tail=[];tailHead=0;tailUnits=0;}
    tail.push({text:part,line});tailUnits+=part.length;
    while(tailUnits>tailCap){
      const first=tail[tailHead],excess=tailUnits-tailCap;
      if(first.text.length<=excess){tailUnits-=first.text.length;first.text="";tailHead++;}
      else{
        const cut=tailStart(first.text,first.text.length-excess);
        first.text=first.text.slice(cut);tailUnits-=cut;
      }
    }
    if(tailHead>512&&tailHead*2>=tail.length){tail=tail.slice(tailHead);tailHead=0;}
  }
  function emitLine(raw:string,newline:boolean){
    let clean:string;
    try{clean=redact(raw);}catch{fail("Log cannot be safely redacted in streaming mode.");}
    const part=clean!+(newline?"\n":"");
    if(part.length>STREAM_LOG_MAX_UNITS-total)fail("Normalized streaming log exceeds the safe inspection limit.");
    const start=total,line=++lines;total+=part.length;lastNewline=newline;
    hashWindow+=part;if(hashWindow.length>=65536){digest.update(hashWindow);hashWindow="";}
    // Internal trusted relay only; never raw provider bytes or an unfinished line.
    onNormalizedLine?.(part);
    keepTail(part,line);
    if(options.view==="range"){
      if(rangeStart===null){
        if(options.startLine!==undefined?line===options.startLine:(options.offset??0)<total){
          const local=options.startLine!==undefined?0:(options.offset??0)-start;
          if(local<0||safeEnd(part,local)!==local)fail("Offset splits a Unicode character.",416);
          rangeStart=start+local;rangeLine=line;
        }
      }
      if(rangeStart!==null&&!rangeClosed&&range.length<options.maxChars){
        const local=Math.max(0,rangeStart-start);
        const available=options.maxChars-range.length;
        const end=safeEnd(part,Math.min(part.length,local+available));
        if(end>local){range+=part.slice(local,end);rangeEndLine=line;}
        // Do not skip a split surrogate pair to fill the remaining slot
        // from the following line.
        if(end<part.length){rangeClosed=true;}
      }
    }
    if(options.view==="scan"){
      const add=(prev:StreamMatch|undefined,at:number):StreamMatch=>({
        count:(prev?.count??0)+1,first_line:prev?.first_line??line,last_line:line,
        last_excerpt:excerpt(clean!,at,excerptCap),last_offset:start+at});
      for(const [kind,re] of patterns){
        const at=clean!.search(re);if(at<0)continue;
        findings[kind]=add(findings[kind],at);
        if(kind==="warning"){
          const message=clean!.slice(at).trim();
          if(message.length>2048||(!groups.has(message)&&groups.size>=groupCapacity)){warningUngrouped++;continue;}
          groups.set(message,add(groups.get(message),at));
        }
      }
      if(options.search!==undefined){
        const at=clean!.indexOf(options.search);if(at>=0)findings.literal_search=add(findings.literal_search,at);
      }
    }
  }
  let rangeClosed=false;
  function append(text:string){
    if(!text)return;
    afterCR=false;
    if(text.length>STREAM_LOG_MAX_LINE_UNITS-lineBuffer.length)fail("Streaming log contains an overlong line; no partial line is exposed.");
    lineBuffer+=text;
  }
  // Normalize complete terminal sequences before line-based redaction, across
  // arbitrary byte chunks. No raw control sequence or partial credential is
  // emitted. Unknown/malformed sequences fail closed rather than guessing.
  function process(text:string) {
    const special=/[\x00-\x08\x0a-\x1f\x7f-\x9f]/g;
    let i=0;
    while(i<text.length){
      if(terminal==="plain"){
        special.lastIndex=i;
        const m=special.exec(text);
        if(!m){append(text.slice(i));break;}
        append(text.slice(i,m.index));i=m.index+1;
        const ch=m[0];
        if(ch==="\x1b"){terminal="escape";continue;}
        // UTF-8 logs can contain the single-codepoint C1 equivalents of
        // ESC [ (CSI) and ESC ] (OSC). Removing just their introducer would
        // turn command payload such as a window title into visible evidence.
        if(ch==="\x9b"){terminal="csi";continue;}
        if(ch==="\x9d"){terminal="osc";continue;}
        // Other C1 command strings are unsupported, just like their ESC
        // forms. Do not retain their payload as ordinary log lines.
        if(["\x90","\x98","\x9e","\x9f"].includes(ch))fail("Unsupported terminal sequence in streaming log.");
        if(ch==="\r"||ch==="\n"){
          if(ch==="\n"&&afterCR){afterCR=false;continue;}
          emitLine(lineBuffer,true);lineBuffer="";afterCR=ch==="\r";continue;
        }
        // Other C0/C1 controls are discarded, except tab which is ordinary.
      }else if(terminal==="escape"){
        const ch=text[i++];if(ch==="[")terminal="csi";else if(ch==="]")terminal="osc";
        else fail("Unsupported terminal sequence in streaming log.");
      }else if(terminal==="csi"){
        const code=text.charCodeAt(i++);
        if(code>=0x40&&code<=0x7e)terminal="plain";
        else if(code<0x20||code>0x3f)fail("Malformed terminal sequence in streaming log.");
      }else if(terminal==="osc"){
        const ch=text[i++];if(ch==="\x07"||ch==="\x9c")terminal="plain";else if(ch==="\x1b")terminal="osc_escape";
      }else{
        if(text[i++]!=="\\")fail("Malformed terminal sequence in streaming log.");
        terminal="plain";
      }
    }
  }
  function accept(bytes:Uint8Array){
    if(failed||finished)throw Error("Streaming projection is not active.");
    if(bytes.byteLength>65536||bytes.byteLength>STREAM_LOG_MAX_BYTES-inputBytes)fail("Streaming byte limit exceeded.");
    inputBytes+=bytes.byteLength;
    try{process(decoder.decode(bytes,{stream:true}));}
    catch(e){failed=true;if(e instanceof LargeLogError)throw e;throw new LargeLogError("Invalid UTF-8 streaming log.",413);}
  }
  function finish(truncated:boolean){
    if(failed||finished)throw Error("Streaming projection is not active.");
    try{
      if(!truncated){
        process(decoder.decode());
        if(terminal!=="plain")fail("Incomplete terminal sequence in streaming log.");
        if(lineBuffer.length)emitLine(lineBuffer,false);
      }
      // A capped prefix drops the incomplete final line and incomplete codepoint.
      lineBuffer="";finished=true;
      digest.update(hashWindow).update("\0"+(truncated?"1":"0"));hashWindow="";
      const snapshot=digest.digest("hex");
      if(options.snapshot&&options.snapshot!==snapshot)throw new LargeLogError("Log snapshot changed; restart inspection.",409);
      const meta={log_view_version:2,view:options.view,snapshot,coordinate_space:"normalized_redacted_utf16",
        coverage:truncated?"bounded_provider_prefix":"provider_response_eof",provider_full_log_verified:false,
        source_truncated:truncated,source_byte_cap:STREAM_LOG_MAX_BYTES,observed_utf16_units:total,observed_lines:lines,
        effective_max_chars:options.maxChars,normalization:"streamed_terminal_controls_removed_crlf_to_lf_credentials_redacted_partial_final_line_omitted",
        stateless_refetch:true,max_line_units:STREAM_LOG_MAX_LINE_UNITS};
      if(options.view==="range"){
        if(rangeStart===null){
          if(options.startLine!==undefined&&(options.startLine!==1||total!==0)||options.startLine===undefined&&(options.offset??0)!==total)throw new LargeLogError("Requested coordinate outside observed log.",416);
          rangeStart=total;rangeLine=total?lines+(lastNewline?1:0):null;
        }
        const end=rangeStart+range.length;
        return {...meta,output:range,offset:rangeStart,end_offset:end,start_line:rangeLine,end_line:rangeEndLine,
          next_offset:end<total?end:null,observed_end_reached:end===total,truncated:truncated||rangeStart>0||end<total};
      }
      const output=tail.slice(tailHead).map(p=>p.text).join(""),offset=total-output.length,firstLine=output.length?tail[tailHead].line:null;
      if(options.view==="tail")return {...meta,output,offset,end_offset:total,start_line:firstLine,end_line:output.length?lines:null,
        next_offset:null,observed_end_reached:true,truncated:truncated||offset>0};
      const ranked=[...groups.entries()].sort((a,b)=>b[1].count-a[1].count||a[1].first_line-b[1].first_line);
      const selected=ranked.slice(0,groupLimit);
      return {...meta,truncated:truncated||offset>0,observed_end_reached:true,counts_are_matching_lines_not_confirmed_failures:true,
        diagnostic_matches:findings,warning_groups:selected.map(([message,match])=>({message:message.slice(0,safeEnd(message,180)),message_excerpt:message.length>180,...match})),
        warning_groups_observed:groups.size,warning_group_capacity:groupCapacity,omitted_warning_groups:ranked.length-selected.length,
        omitted_group_warning_lines:ranked.slice(groupLimit).reduce((sum,[,m])=>sum+m.count,0),ungrouped_warning_lines:warningUngrouped,
        warning_group_limit:groupLimit,output,tail_offset:offset,tail_start_line:firstLine};
    }catch(e){failed=true;if(e instanceof LargeLogError)throw e;throw new LargeLogError("Streaming projection could not be completed safely.",413);}
  }
  return {accept,finish};
}


// Private owner export only. Whole normalized text is bounded; upstream bytes
// are consumed once through the same normalization and secret-redaction code.
export function createRelayWholeLogProjection(scopeKey:string,env:SecretEnv){
  let bytes=0,pending="";const blocks:string[]=[],encoder=new TextEncoder();
  const projection=createStreamLogProjection({version:2,view:"range",maxChars:256,offset:0},scopeKey,env,part=>{
    if(redactKnownSecrets(part,env)!==part)throw Error("sealed_content_rejected");
    bytes+=encoder.encode(part).length;
    if(bytes>STREAM_LOG_MAX_BYTES)throw Error("sealed_report_size_limit");
    pending+=part;if(pending.length>=65536){blocks.push(pending);pending="";}
  });
  return {accept:projection.accept,finish(truncated:boolean){
    const meta=projection.finish(truncated);
    if(truncated||meta.source_truncated)throw Error("sealed_log_incomplete");
    blocks.push(pending);const text=blocks.join("");blocks.length=0;pending="";
    return {...meta,observed_end_reached:true,normalized_utf8_bytes:bytes,text};
  }};
}
