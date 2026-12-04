// Pure client selection policy; not authentication.
const object=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
// Unverified JWT issuer is used ONLY to constrain metadata lookup to the
// operator allowlist. The pinned library subsequently verifies signature,
// claims, client metadata, audience and JTI. Never authorize from this hint.
export function allowedOAuthClient(values:URLSearchParams,clients:ReadonlySet<string>):string|null{
 if(["client_id","client_assertion","client_assertion_type","client_secret"].some(name=>values.getAll(name).length>1)||values.has("client_secret"))return null;
 const explicit=values.get("client_id"),assertion=values.get("client_assertion"),type=values.get("client_assertion_type");
 if(!assertion&&!type)return explicit&&clients.has(explicit)?explicit:null;
 if(!assertion||type!=="urn:ietf:params:oauth:client-assertion-type:jwt-bearer"||assertion.length>16384)return null;
 try{
  const parts=assertion.split(".");if(parts.length!==3||parts.some(part=>!part||!/^[A-Za-z0-9_-]+$/.test(part)))return null;
  const raw=Uint8Array.from(atob(parts[1].replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
  const claims:unknown=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));
  if(!object(claims)||typeof claims.iss!=="string"||claims.sub!==claims.iss||explicit!==null&&explicit!==claims.iss||!clients.has(claims.iss))return null;
  return claims.iss;
 }catch{return null;}
}
