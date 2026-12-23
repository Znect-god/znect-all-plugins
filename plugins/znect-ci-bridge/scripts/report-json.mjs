// Shared bounded JSON fragment encoder. No credentials, storage or network.
const need=(v,code="sealed_multipart_rejected")=>{if(!v)throw Error(code);};
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
export function* jsonFragments(v,depth=0){
 need(depth<=64,"sealed_multipart_depth");
 if(typeof v==="string"){
  need(v.isWellFormed(),"sealed_multipart_utf8");yield '"';
  for(let i=0;i<v.length;){let end=Math.min(i+32768,v.length);if(end<v.length&&v.charCodeAt(end)>=0xdc00&&v.charCodeAt(end)<=0xdfff)end--;yield JSON.stringify(v.slice(i,end)).slice(1,-1);i=end;}
  yield '"';return;
 }
 if(v===null||typeof v==="boolean"||typeof v==="number"){need(typeof v!=="number"||Number.isFinite(v));yield JSON.stringify(v);return;}
 if(Array.isArray(v)){yield "[";for(let i=0;i<v.length;i++){if(i)yield ",";yield* jsonFragments(v[i]===undefined?null:v[i],depth+1);}yield "]";return;}
 need(object(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v)));yield "{";
 let first=true;for(const k of Object.keys(v)){if(v[k]===undefined)continue;need(!["__proto__","constructor","prototype"].includes(k));if(!first)yield ",";first=false;yield JSON.stringify(k);yield ":";yield* jsonFragments(v[k],depth+1);}yield "}";
}

// JSON.parse accepts repeated object members using last-value-wins. Structured
// CI evidence must instead preserve an unambiguous meaning. Native parsing
// validates grammar first; the nonrecursive scanner visits complete strings
// and object boundaries exactly once, including escaped member spellings.
export function parseUniqueJson(raw,reviver){
 const value=JSON.parse(raw,reviver),members=[];
 for(let i=0;i<raw.length;i++){
  const char=raw[i];
  if(char==="{")members.push(new Set());
  else if(char==="}")members.pop();
  else if(char==='"'){
   const start=i++;
   while(raw[i]!=='"'){if(raw[i]==="\\")i++;i++;}
   let end=i+1;
   while(/[ \t\r\n]/.test(raw[end]??""))end++;
   if(raw[end]===":"){
    const keys=members[members.length-1],key=JSON.parse(raw.slice(start,i+1));
    if(keys.has(key))throw Error("duplicate_json_member");
    keys.add(key);
   }
  }
 }
 return value;
}

// JSON grammar whitespace is ASCII space, tab, CR and LF. A JSONL line
// already excludes its LF delimiter; do not strip NBSP or an interior BOM
// and silently turn an invalid provider record into a valid observation.
export const blankJsonlLine=raw=>/^[ \t\r]*$/.test(raw);
export function parseStructuredJsonlRecord(raw){
 return parseUniqueJson(raw,(key,value)=>{
  // Valid UTF-8 transport bytes can still encode a lone UTF-16 surrogate
  // through a JSON escape. Never manufacture an ill-formed decoded identity.
  if(!key.isWellFormed()||(typeof value==="string"&&!value.isWellFormed()))
   throw Error("invalid_json_unicode");
  return value;
 });
}
