// Trusted deployment configuration only. No user supplied credential lookup,
// no fallback to CircleCI, provenance, setup, Web or MCP credentials.
const ID=/^[a-z0-9][a-z0-9-]{1,62}$/;
// GitHub App installation tokens changed to ghs_APPID_JWT in 2026.
// Treat the JWT as opaque: provider verification, never local claims, grants access.
export const GITHUB_ACTIONS_TOKEN_MAX=2048;
export const GITHUB_ACTIONS_TOKEN_PATTERN=/^(?:(?:github_pat_|ghs_)[A-Za-z0-9_]{8,500}|ghs_[0-9]{1,20}_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)(?![\s\S])/;
export function isGithubActionsToken(value){
 return typeof value==="string"&&value.length<=GITHUB_ACTIONS_TOKEN_MAX&&GITHUB_ACTIONS_TOKEN_PATTERN.test(value);
}
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const keys=(v,allowed)=>Object.keys(v).every(k=>allowed.includes(k));
export function parseGithubActionsCredentials(raw){
 if(typeof raw!=="string"||raw.length>65536)throw Error("Invalid GitHub Actions credential configuration.");
 let value;try{value=JSON.parse(raw);}catch{throw Error("Invalid GitHub Actions credential configuration.");}
 if(!object(value)||!keys(value,["version","connections"])||value.version!==1||!Array.isArray(value.connections)||value.connections.length>200)
  throw Error("Invalid GitHub Actions credential configuration.");
 const entries=new Map(),tokens=new Set();
 for(const x of value.connections){
  if(!object(x)||!keys(x,["projectId","connectionId","token"])||typeof x.projectId!=="string"||!ID.test(x.projectId)||typeof x.connectionId!=="string"||!ID.test(x.connectionId)||!isGithubActionsToken(x.token))
   throw Error("Invalid GitHub Actions credential configuration.");
  const key=JSON.stringify([x.projectId,x.connectionId]);
  if(entries.has(key)||tokens.has(x.token))throw Error("Duplicate GitHub Actions credential binding.");
  entries.set(key,x.token);tokens.add(x.token);
 }
 return entries;
}
export function githubActionsSecretValues(raw){
 if(typeof raw!=="string"||raw.length>65536)return [];
 // Even invalid or duplicate configurations must not disable redaction of
 // recognizable token values. No diagnostic error reflects raw input.
 const values=[...raw.matchAll(/(?:ghs_[0-9]+_[A-Za-z0-9_.-]+|(?:github_pat_|ghs_)[A-Za-z0-9_]{8,500})/g)].map(m=>m[0]);
 // JSON may contain escaped characters. Capture decoded token strings too,
 // including valid token-shaped values in otherwise invalid rows.
 try{const parsed=JSON.parse(raw);if(Array.isArray(parsed?.connections))for(const x of parsed.connections){
  if(isGithubActionsToken(x?.token))values.push(x.token);
 }}catch{}
 return [...new Set(values)];
}
export function resolveGithubActionsConnection(registry,raw,projectId,connectionId,otherSecrets=[]){
 if(typeof projectId!=="string"||!ID.test(projectId)||typeof connectionId!=="string"||!ID.test(connectionId))throw Error("Invalid explicit GitHub Actions scope.");
 const project=registry.projects.find(p=>p.id===projectId),connection=project?.connections.find(c=>c.id===connectionId&&c.provider==="github-actions");
 if(!project||!connection)throw Error("GitHub Actions connection unavailable.");
 const bindings=parseGithubActionsCredentials(raw);
 const known=new Set(registry.projects.flatMap(p=>p.connections.filter(c=>c.provider==="github-actions").map(c=>JSON.stringify([p.id,c.id]))));
 for(const [key,token] of bindings)if(!known.has(key)||otherSecrets.some(s=>typeof s==="string"&&s===token))throw Error("Invalid GitHub Actions credential scope.");
 const token=bindings.get(JSON.stringify([projectId,connectionId]));if(!token)throw Error("GitHub Actions credential unavailable.");
 return {projectId,connectionId,repository:connection.repository,repositoryId:connection.repositoryId,token};
}

/** Explicit, single-repository, short-lived public Web authorization only. */
export function parsePublicGithubInput(value){
 if(!object(value)||Object.keys(value).length!==3||!keys(value,["repository","repositoryId","token"])||
 typeof value.repository!=="string"||value.repository.length>160||!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value.repository)||
 value.repository.split("/").some(x=>x==="."||x==="..")||typeof value.repositoryId!=="number"||
 !Number.isSafeInteger(value.repositoryId)||value.repositoryId<=0||!isGithubActionsToken(value.token)||value.repository.includes(value.token))
 throw Error("Invalid public GitHub Actions configuration.");
 return {repository:value.repository,repositoryId:value.repositoryId,token:value.token};
}
export function publicGithubReadPath(path){
 return path==="/api/v1/projects"||path==="/api/v1/bridge"||path==="/api/v1/github-actions/comparison"||
 /^\/api\/v1\/github-actions\/runs(?:\/gha-run:[1-9][0-9]*:[1-9][0-9]*(?:\/(?:jobs|artifacts|diagnostics))?)?$/.test(path)||
 /^\/api\/v1\/github-actions\/jobs\/gha-job:[1-9][0-9]*:[1-9][0-9]*:[1-9][0-9]*\/logs$/.test(path)||
 /^\/api\/v1\/github-actions\/artifacts\/gha-artifact:[1-9][0-9]*:[1-9][0-9]*\/(?:test-summary|text)$/.test(path);
}
