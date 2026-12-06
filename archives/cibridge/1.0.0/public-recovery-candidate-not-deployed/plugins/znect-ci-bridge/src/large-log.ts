// Opt-in bounded inspection of authorized provider output. No storage or raw export.
export const LARGE_LOG_MAX_BYTES=7*1024*1024;
const MAX_VIEW_UNITS=8*1024*1024;
export type LargeLogOptions={view:"scan"|"tail"|"range";maxChars:number;offset?:number;startLine?:number;snapshot?:string;search?:string};
export class LargeLogError extends Error {
  constructor(message:string,readonly status:400|409|413|416){super(message);}
}
export function parseLargeLogOptions(params:URLSearchParams,maxChars:number):LargeLogOptions|null{
  const keys=["view","offset","start_line","snapshot","search"];
  if(keys.some(k=>params.getAll(k).length>1))throw new LargeLogError("Duplicate log view parameter.",400);
  const view=params.get("view");
  if(view===null){
    if(keys.slice(1).some(k=>params.has(k)))throw new LargeLogError("Explicit log view required.",400);
    return null;
  }
  if(view!=="scan"&&view!=="tail"&&view!=="range")throw new LargeLogError("Invalid log view.",400);
  const integer=(key:string,min:number)=>{
    const raw=params.get(key);if(raw===null)return undefined;
    if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<min||Number(raw)>MAX_VIEW_UNITS)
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
  return {view,maxChars:Math.min(maxChars,30000),offset,startLine,snapshot,search};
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
