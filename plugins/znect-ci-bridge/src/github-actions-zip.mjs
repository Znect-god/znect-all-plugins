// Restricted diagnostic ZIP reader: no filesystem, arbitrary file return,
// ZIP64, encryption, or recursive archive handling. Runtime deflate only.
import {inflateRawSync} from "node:zlib";
export const MAX_GITHUB_REPORT_ARCHIVE_BYTES=2*1024*1024;
const MAX_ENTRIES=128,MAX_REPORTS=4,MAX_REPORT_BYTES=500000,MAX_TOTAL_DECLARED=16*1024*1024;
const bad=()=>new Error("Invalid or unsupported diagnostic ZIP.");
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export function diagnosticZipCrc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function pathName(bytes){
 const path=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
 if(!path||path.length>512||/[\x00-\x1f\x7f\\:%]/.test(path)||path.startsWith("/")||path!==path.normalize("NFC"))throw bad();
 const directory=path.endsWith("/"),parts=(directory?path.slice(0,-1):path).split("/");
 if(parts.some(p=>!p||p==="."||p===".."||p.trim()!==p||p.endsWith(".")))throw bad();
 return {path,directory,key:parts.join("/").toLowerCase()};
}
function reportName(path){
 return /(?:^|\/)(?:junit[^/]*|test-results[^/]*|TEST-[^/]+)\.xml$/i.test(path)&&
 !/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(path);
}
// An explicit diagnostic filename allowlist, not arbitrary archive extraction.
// No hidden files, credentials directories, configuration or source files.
export function allowedGithubDiagnosticTextPath(path){
 if(typeof path!=="string"||path.length>512||!path.split("/").every(p=>/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(p)&&!p.endsWith("."))||
 /(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?|env|config)(?:[/._-]|$)/i.test(path))return false;
 return /(?:^|\/)(?:build\.log|error\.log|diagnostics\.txt|build-report\.txt|test-summary\.txt)$/i.test(path);
}
export function readDiagnosticZip(bytes,textPath){
 if(textPath!==undefined&&!allowedGithubDiagnosticTextPath(textPath))throw bad();
 if(!(bytes instanceof Uint8Array)||bytes.length<22||bytes.length>MAX_GITHUB_REPORT_ARCHIVE_BYTES)throw bad();
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=bytes.length;
 const need=(at,len,end=n)=>{if(!Number.isSafeInteger(at)||!Number.isSafeInteger(len)||at<0||len<0||at>end||len>end-at)throw bad();};
 const u16=at=>{need(at,2);return v.getUint16(at,true);},u32=at=>{need(at,4);return v.getUint32(at,true);};
 const sig=(at,s)=>u32(at)===s;
 const equal=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
 const extras=(at,len,end)=>{need(at,len,end);const stop=at+len;while(at<stop){need(at,4,stop);const type=u16(at),size=u16(at+2);at+=4;need(at,size,stop);
  // Only ordinary timestamp/UID-GID metadata, no alternate paths or ZIP64.
  if(![0x5455,0x7875,0x000a].includes(type))throw bad();at+=size;
 }};
 let eocd=-1;
 for(let at=n-22;at>=Math.max(0,n-22-65535);at--){
  if(sig(at,0x06054b50)&&at+22+u16(at+20)===n){if(eocd!==-1)throw bad();eocd=at;}
 }
 if(eocd<0||u16(eocd+4)!==0||u16(eocd+6)!==0)throw bad();
 const count=u16(eocd+10),centralSize=u32(eocd+12),centralStart=u32(eocd+16);
 if(count!==u16(eocd+8)||count>MAX_ENTRIES||centralStart+centralSize!==eocd)throw bad();
 let at=centralStart,totalDeclared=0;const items=[],names=new Set();
 for(let i=0;i<count;i++){
  need(at,46,eocd);if(!sig(at,0x02014b50))throw bad();
  const version=u16(at+6),flags=u16(at+8),method=u16(at+10),crc=u32(at+16),compressed=u32(at+20),size=u32(at+24),nameLen=u16(at+28),extraLen=u16(at+30),commentLen=u16(at+32),disk=u16(at+34),attrs=u32(at+38),local=u32(at+42);
  if(version>20||flags&~0x080e||![0,8].includes(method)||disk!==0||nameLen<1||nameLen>2048||size>MAX_TOTAL_DECLARED||compressed>bytes.length)throw bad();
  if(method===0&&compressed!==size)throw bad();
  totalDeclared+=size;if(totalDeclared>MAX_TOTAL_DECLARED)throw bad();
  need(at+46,nameLen+extraLen+commentLen,eocd);const nameBytes=bytes.subarray(at+46,at+46+nameLen),name=pathName(nameBytes);
  if(names.has(name.key))throw bad();names.add(name.key);
  const unixType=(attrs>>>16)&0xf000;
  if(unixType!==0&&unixType!==(name.directory?0x4000:0x8000)||name.directory&&(size!==0||compressed!==0||crc!==0||method!==0))throw bad();
  extras(at+46+nameLen,extraLen,eocd);
  need(local,30,centralStart);if(!sig(local,0x04034b50)||u16(local+4)!==version||u16(local+6)!==flags||u16(local+8)!==method)throw bad();
  const localCrc=u32(local+14),localCompressed=u32(local+18),localSize=u32(local+22),localNameLen=u16(local+26),localExtraLen=u16(local+28);
  if(localNameLen!==nameLen)throw bad();
  need(local+30,localNameLen+localExtraLen,centralStart);
  if(!equal(nameBytes,bytes.subarray(local+30,local+30+localNameLen)))throw bad();
  extras(local+30+localNameLen,localExtraLen,centralStart);
  const dataStart=local+30+localNameLen+localExtraLen;need(dataStart,compressed,centralStart);let end=dataStart+compressed;
  if(flags&8){
   if(![0,crc].includes(localCrc)||![0,compressed].includes(localCompressed)||![0,size].includes(localSize))throw bad();
   need(end,12,centralStart);if(sig(end,0x08074b50)){need(end,16,centralStart);end+=4;}
   if(u32(end)!==crc||u32(end+4)!==compressed||u32(end+8)!==size)throw bad();end+=12;
  }else if(localCrc!==crc||localCompressed!==compressed||localSize!==size)throw bad();
  items.push({...name,local,end,dataStart,compressed,size,crc,method});
  at+=46+nameLen+extraLen+commentLen;
 }
 if(at!==eocd)throw bad();
 const ordered=[...items].sort((a,b)=>a.local-b.local);let end=0;
 const files=new Set(items.filter(x=>!x.directory).map(x=>x.key));
 for(const item of ordered){if(item.local!==end)throw bad();end=item.end;
  const parts=item.key.split("/");for(let i=1;i<parts.length;i++)if(files.has(parts.slice(0,i).join("/")))throw bad();
 }
 if(end!==centralStart)throw bad();
 const candidates=items.filter(x=>!x.directory&&(textPath===undefined?reportName(x.path):x.path===textPath)),reports=[];let remaining=textPath===undefined?MAX_REPORT_BYTES:65536,omitted=0;
 const maximum=textPath===undefined?MAX_REPORT_BYTES:65536;
 for(const item of candidates){
  if(reports.length>=MAX_REPORTS||item.size>remaining||item.size>maximum||item.size>Math.max(1,item.compressed)*200){omitted++;continue;}
  const compressed=bytes.subarray(item.dataStart,item.dataStart+item.compressed);
  let out;
  try{
   if(item.method===0)out=compressed;
   else {const inflated=inflateRawSync(compressed,{maxOutputLength:Math.max(1,item.size),info:true});if(inflated.engine.bytesWritten!==compressed.length)throw bad();out=inflated.buffer;}
  }catch{throw bad();}
  if(out.byteLength!==item.size||diagnosticZipCrc32(out)!==item.crc)throw bad();
  let content;try{content=new TextDecoder("utf-8",{fatal:true}).decode(out);}catch{throw bad();}
  reports.push({content});remaining-=out.byteLength;
 }
 return {reports,entriesObserved:items.length,reportCandidates:candidates.length,reportsInspected:reports.length,omittedReports:omitted,reportBytes:maximum-remaining,archiveInventoryComplete:true,reportSelectionComplete:omitted===0};
}
