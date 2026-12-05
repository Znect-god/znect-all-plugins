// E9.5 research only: single-pass provisional delivery, not a route or a grant.
// Input is an already authorized bounded byte iterator. Transport/auth/timeout
// enforcement belong to its caller; this prototype does not open a connection.
import {createHash} from 'node:crypto';
const CAP=25*1024*1024,UNITS=32*1024*1024,FRAME=16384,PENDING=262144;
const digest=scope=>createHash('sha256').update('cibridge-log-v2\0'+JSON.stringify(scope)+'\0');
const validScope=scope=>typeof scope==='string'&&scope.length>0&&scope.length<=4096;
const hashHex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const safeString=s=>typeof s==='string'&&s.isWellFormed();
function need(ok){if(!ok)throw Error('Invalid or incomplete delivery.');}
export async function* deliver({source,project,scope,env,truncated}){
  need(validScope(scope)&&(typeof truncated==='boolean'||typeof truncated==='function'));
  let pending='',offset=0,seq=0,bytes=0;
  const projection=project({view:'tail',maxChars:256},scope,env,part=>{
    need(safeString(part)&&part.length<=PENDING-pending.length);pending+=part;
  });
  function* drain(){
    let at=0;
    while(at<pending.length){
      let end=Math.min(pending.length,at+FRAME);
      if(end<pending.length&&/[\uD800-\uDBFF]/.test(pending[end-1]))end--;
      const text=pending.slice(at,end);need(text.length>0&&safeString(text));
      yield {v:1,type:'part',seq:seq++,offset,text};offset+=text.length;at=end;
    }
    pending='';
  }
  yield {v:1,type:'begin',coordinate_space:'normalized_redacted_utf16',provisional:true};
  for await(const chunk of source){
    need(chunk instanceof Uint8Array&&chunk.byteLength<=65536&&chunk.byteLength<=CAP-bytes);bytes+=chunk.byteLength;
    projection.accept(chunk);yield* drain();
  }
  const capped=typeof truncated==='function'?truncated():truncated;need(typeof capped==='boolean');
  const result=projection.finish(capped);yield* drain();
  need(result.observed_utf16_units===offset&&hashHex(result.snapshot));
  yield {v:1,type:'end',parts:seq,units:offset,source_bytes:bytes,snapshot:result.snapshot,
    source_truncated:capped,coverage:result.coverage,provider_full_log_verified:false};
}
// Caller supplies expected trusted scope. Consume only as provisional; commit
// the consumer's result after this verifier succeeds at actual iterator EOF.
// Digest is consistency evidence, NOT authentication or a signature.
export async function verify({source,scope,onPart=()=>{}}){
  need(validScope(scope));const hash=digest(scope);let phase=0,seq=0,units=0,footer;
  for await(const frame of source){
    need(frame&&typeof frame==='object'&&!Array.isArray(frame)&&frame.v===1);
    if(phase===0){need(frame.type==='begin'&&frame.coordinate_space==='normalized_redacted_utf16'&&frame.provisional===true);phase=1;continue;}
    need(phase===1);
    if(frame.type==='part'){
      need(frame.seq===seq&&frame.offset===units&&safeString(frame.text)&&frame.text.length>0&&frame.text.length<=FRAME&&frame.text.length<=UNITS-units);
      hash.update(frame.text);seq++;units+=frame.text.length;await onPart(frame.text);continue;
    }
    need(frame.type==='end'&&frame.parts===seq&&frame.units===units&&Number.isSafeInteger(frame.source_bytes)&&frame.source_bytes>=0&&frame.source_bytes<=CAP&&typeof frame.source_truncated==='boolean'&&frame.coverage===(frame.source_truncated?'bounded_provider_prefix':'provider_response_eof')&&frame.provider_full_log_verified===false&&hashHex(frame.snapshot));
    need(hash.update('\0'+(frame.source_truncated?'1':'0')).digest('hex')===frame.snapshot);footer=frame;phase=2;
  }
  need(phase===2);return footer;
}
