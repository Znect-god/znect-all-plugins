// Direct provider authentication is explicitly distinguished from Bridge-issued
// capabilities. A failed saved key is NEVER retried as a CircleCI credential.
import {discoverCatalog,discoveryInput,DiscoveryError} from "./project-discovery";
import {NetworkBudget,CircleCiRateLimitError} from "./network-budget";
import {CircleCiV3HttpError,isCircleCiUuid} from "./circleci-v3";
import {canonicalCircleCiProjectSlug,isCircleCiProjectSlug,parseProjectRegistry,type ProjectRegistryEntry} from "./registry";
import {redactKnownSecrets} from "./security";
export type DirectMode="web"|"mcp";
export function directCredential(supplied:string,mode:DirectMode):string|null{
 // Legacy 40-hex CircleCI PATs are unambiguous against 64/129-char Bridge keys.
 // Other provider formats require an explicit mode prefix; tokens are opaque.
 if(/^[a-f0-9]{40}$/i.test(supplied))return supplied;
 const m=/^circleci-(web|mcp):([!-~]{8,512})$/.exec(supplied);
 if(!m||m[1]!==mode||/^(?:github_pat_|gh[pousr]_|glpat-|Bearer |circleci-(?:web|mcp):)/i.test(m[2])||/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(m[2]))return null;
 return m[2];
}
export function isDirectCredential(supplied:string){return /^[a-f0-9]{40}$/i.test(supplied)||supplied.startsWith("circleci-");}
export class DirectProviderError extends Error{
 constructor(readonly code:string,readonly status:number,readonly retryAfter:number|null=null,readonly stage:"organizations"|"projects"="organizations"){super(code);}
}
function fail(error:unknown):never{
 if(error instanceof DirectProviderError)throw error;
 if(error instanceof CircleCiRateLimitError)throw new DirectProviderError("circleci_rate_limited",429,error.retryAfterSeconds);
 const status=error instanceof DiscoveryError?error.httpStatus:error instanceof CircleCiV3HttpError?error.status:null;
 const stage=error instanceof DiscoveryError?error.stage:"organizations";
 if(status===401)throw new DirectProviderError("circleci_token_invalid",401,null,stage);
 if(status===403)throw new DirectProviderError("circleci_access_denied",403,null,stage);
 if(status===429)throw new DirectProviderError("circleci_rate_limited",429,error instanceof DiscoveryError?error.retryAfterSeconds:null,stage);
 throw new DirectProviderError("circleci_catalog_unavailable",503,null,stage);
}
export async function directRegistry(token:string){
 // No credential cache, no session creation, no persistent registry. Verify
 // the token against the provider on each request. Catalog discovery is bounded.
 const budget=new NetworkBudget({requests:16,bytes:4*1024*1024,ms:35000});
 try{
  // The documented authenticated v3 organization catalog is itself an
  // authorization check. Use the same discovery path as API setup; a separate
  // legacy /api/v2/me request is unnecessary and must not block v3 access.
  // Never dispatch any read handler unless provider catalog validation succeeds.
  const scope={CIRCLECI_TOKEN:token},orgs=await discoverCatalog(token,discoveryInput({}),scope,budget);
  let complete=orgs.complete;
  const projects:ProjectRegistryEntry[]=[],seen=new Set<string>(),ids=new Set<string>();
  for(const org of [...orgs.organizations].sort((a,b)=>a.id.localeCompare(b.id))){
   const state=budget.snapshot();
   if(state.limit_reached||state.requests_used>=state.max_requests||projects.length>=100){complete=false;break;}
   let page;
   try{page=await discoverCatalog(token,discoveryInput({orgId:org.id}),scope,budget,org);}
   catch(error){if(error instanceof DiscoveryError&&error.httpStatus===403){complete=false;continue;}if(error instanceof DiscoveryError&&error.httpStatus===null&&budget.snapshot().limit_reached){complete=false;break;}throw error;}
   complete=complete&&page.complete;
   for(const row of page.projects){
    if(projects.length>=100){complete=false;break;}
    if(!isCircleCiProjectSlug(row.circleProject)||!isCircleCiUuid(row.id)){complete=false;continue;}
    const slug=canonicalCircleCiProjectSlug(row.circleProject);
    if(seen.has(slug)||ids.has(row.id)){complete=false;continue;}
    if(redactKnownSecrets(row.circleProject,scope)!==row.circleProject){complete=false;continue;}
    const repo=/^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/.exec(row.repository)?.[1];
    const name=redactKnownSecrets(row.name,scope).slice(0,160).trim()||row.id;
    const project:ProjectRegistryEntry={id:"cc-"+row.id.toLowerCase(),name,repositories:repo&&repo.length<=200&&redactKnownSecrets(repo,scope)===repo?[{fullName:repo}]:[],components:[],connections:[{id:"circleci",provider:"circleci",projectSlug:row.circleProject}]};
    const candidate=JSON.stringify({version:1,projects:[...projects,project]});
    if(new TextEncoder().encode(candidate).byteLength>65536){complete=false;break;}
    seen.add(slug);ids.add(row.id);projects.push(project);
   }
  }
  const registry=JSON.stringify({version:1,projects});parseProjectRegistry(registry);
  if(!projects.length&&!complete)throw new DirectProviderError("circleci_catalog_incomplete",503,null,"projects");
  return {registry,complete};
 }catch(error){fail(error);}
}
