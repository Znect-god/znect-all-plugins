// E9.5 research only: bounded canonical JSONL transport and scoped source guard.
// No route, token storage, external fetch or auth grant. The caller must enforce
// trusted authentication, source ownership, revocation and deadline.
const FRAME=16384,MAX_LINE=100000,MAX_CHUNK=65536,MAX_UNITS=32*1024*1024;
const MAX_PARTS=4098,MAX_WIRE=201326592+MAX_PARTS*128;
const encoder=new TextEncoder();
const fail=()=>{throw Error('Invalid or incomplete delivery.');};
const need=x=>{if(!x)fail();};
const integer=n=>Number.isSafeInteger(n)&&n>=0;
function canonical(f){
  need(f&&typeof f==='object'&&!Array.isArray(f)&&f.v===1);
  let c;
  if(f.type==='begin'){
    need(f.coordinate_space==='normalized_redacted_utf16'&&f.provisional===true);
    c={v:1,type:'begin',coordinate_space:f.coordinate_space,provisional:true};
  }else if(f.type==='part'){
    need(integer(f.seq)&&integer(f.offset)&&typeof f.text==='string'&&f.text.isWellFormed()&&f.text.length>0&&f.text.length<=FRAME);
    c={v:1,type:'part',seq:f.seq,offset:f.offset,text:f.text};
  }else{
    need(f.type==='end'&&integer(f.parts)&&integer(f.units)&&integer(f.source_bytes)&&f.source_bytes<=25*1024*1024&&typeof f.snapshot==='string'&&/^[a-f0-9]{64}$/.test(f.snapshot)&&typeof f.source_truncated==='boolean'&&f.coverage===(f.source_truncated?'bounded_provider_prefix':'provider_response_eof')&&f.provider_full_log_verified===false);
    c={v:1,type:'end',parts:f.parts,units:f.units,source_bytes:f.source_bytes,snapshot:f.snapshot,source_truncated:f.source_truncated,coverage:f.coverage,provider_full_log_verified:false};
  }
  need(Object.keys(f).length===Object.keys(c).length&&Object.keys(c).every(k=>Object.hasOwn(f,k)));
  return c;
}
// Coalesce small provisional frames, preserve first useful part immediately.
// Preserve normalized text and snapshot; sequence numbers are wire-local.
export async function* pack(source){
  let phase=0,sourceSeq=0,sourceOffset=0,seq=0,offset=0,pending='';
  function part(text){const f={v:1,type:'part',seq:seq++,offset,text};offset+=text.length;return f;}
  for await(const input of source){
    const f=canonical(input);
    if(phase===0){need(f.type==='begin');phase=1;yield f;continue;}
    need(phase===1);
    if(f.type==='part'){
      need(f.seq===sourceSeq++&&f.offset===sourceOffset&&f.text.length<=MAX_UNITS-sourceOffset);sourceOffset+=f.text.length;
      if(seq===0){yield part(f.text);continue;}
      pending+=f.text;
      while(pending.length>=FRAME){let n=FRAME;if(/[\uD800-\uDBFF]/.test(pending[n-1]))n--;const text=pending.slice(0,n);pending=pending.slice(n);yield part(text);}
      continue;
    }
    need(f.type==='end'&&f.parts===sourceSeq&&f.units===sourceOffset);
    if(pending){yield part(pending);pending='';}
    need(offset===sourceOffset&&seq<=MAX_PARTS);yield {...f,parts:seq};phase=2;
  }
  need(phase===2);
}
export async function* encode(source){
  let total=0;
  for await(const f of pack(source)){
    const b=encoder.encode(JSON.stringify(canonical(f))+'\n');need(b.length<=MAX_LINE&&b.length<=MAX_WIRE-total);total+=b.length;
    for(let i=0;i<b.length;i+=MAX_CHUNK)yield b.subarray(i,i+MAX_CHUNK);
  }
}
// Byte-oriented bounded parser: no unbounded concatenation, fatal UTF-8,
// exact canonical serialization rejects duplicate/unknown fields and ambiguity.
export async function* decode(source){
  const line=new Uint8Array(MAX_LINE);let used=0,total=0,parts=0;
  for await(const chunk of source){
    need(chunk instanceof Uint8Array&&chunk.byteLength<=MAX_CHUNK&&chunk.byteLength<=MAX_WIRE-total);total+=chunk.byteLength;
    let at=0;
    while(at<chunk.length){
      const nl=chunk.indexOf(10,at),end=nl<0?chunk.length:nl;
      need(end-at<=MAX_LINE-1-used);line.set(chunk.subarray(at,end),used);used+=end-at;
      if(nl<0)break;
      let raw,f;try{raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(line.subarray(0,used));f=canonical(JSON.parse(raw));}catch{fail();}
      need(JSON.stringify(f)===raw);used=0;at=nl+1;
      if(f.type==='part')need(++parts<=MAX_PARTS);
      yield f;
    }
  }
  need(used===0);
}
// Each call of the authorized source guard has one in-flight next() and a
// single composed signal. Noncooperative next/return cannot hold caller open.
// Authorization is checked before each pull AND each yield, including EOF.
// Already emitted data cannot be revoked retroactively; caller must protect it.
function wait(action,signal){
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(Error('Delivery stopped.'));return;}
    let settled=false;const finish=(f,v)=>{if(settled)return;settled=true;signal.removeEventListener('abort',abort);f(v);};
    const abort=()=>finish(reject,Error('Delivery stopped.'));
    signal.addEventListener('abort',abort,{once:true});
    try{Promise.resolve(action()).then(v=>finish(resolve,v),()=>finish(reject,Error('Delivery stopped.')));}catch{finish(reject,Error('Delivery stopped.'));}
  });
}
export async function* guard(source,{signal,deadline,authorized}){
  need(signal instanceof AbortSignal&&Number.isFinite(deadline)&&typeof authorized==='function');
  const left=deadline-Date.now();if(left<=0||left>60000||signal.aborted)throw Error('Delivery stopped.');
  const control=AbortSignal.any([signal,AbortSignal.timeout(Math.ceil(left))]);
  const iterator=source[Symbol.asyncIterator]();let done=false;
  async function check(){if(control.aborted||Date.now()>=deadline)throw Error('Delivery stopped.');if(await wait(()=>authorized(control),control)!==true||control.aborted||Date.now()>=deadline)throw Error('Delivery stopped.');}
  try{
    while(true){
      await check();const next=await wait(()=>iterator.next(),control);await check();
      if(next.done){done=true;return;}yield next.value;
    }
  }finally{
    if(!done){try{void Promise.resolve(iterator.return?.()).catch(()=>{});}catch{/* best effort */}}
  }
}
