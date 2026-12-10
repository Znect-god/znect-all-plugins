export interface ConfiguredProduct {id:string;repository:string;source_ref:string;source_path?:string}
export interface ConfiguredRecipeBinding {recipe_sha:string;source_sha:string;target:string;product:ConfiguredProduct}
export interface ConfiguredApiBinding {recipe_sha:string;target:string;build_profile:string;products:ConfiguredProduct[]}
export interface ConfiguredRequest {recipe_sha:string;run_id?:string;build_request_id?:string}
export interface ConfiguredRoute {id:string;project_id:string;connection_id:string;recipe_repository:string;targets:string[];branch_prefixes:string[];branches?:string[];destination_id?:string;mode?:"strict"|"observed";product?:ConfiguredProduct;recipe_bindings?:ConfiguredRecipeBinding[];api_bindings?:ConfiguredApiBinding[]}
export function parseRelayPolicy(raw:string):{version:1;routes:ConfiguredRoute[]};
export interface ConfiguredRun {id:string;projectId:string;branch:string;commitSha?:string;createdAt:string;status:string;providerPhase?:string}
export function verifyConfiguredRevision(options:{run:ConfiguredRun;pipeline:unknown;values?:unknown;route:ConfiguredRoute;projectSlug:string;request?:ConfiguredRequest}):string|{revision:string;api_request_verified:true};
export type ConfiguredRelayStage="clock"|"policy"|"credentials"|"destination_repository"|"destination_branch"|"inbox_read"|"inbox_validate"|"route_registry"|"report_read"|"report_existing_validate"|"provider_catalog"|"provider_revision"|"provider_diagnostic"|"report_validate"|"report_write"|"publication_receipt";
export function runConfiguredRelay(options:{enabled:boolean;policyRaw?:string;now:number;monotonicNow?:()=>number;onStage?:(stage:ConfiguredRelayStage)=>void;githubToken:string;fetchImpl?:typeof fetch;validateRoute:(route:ConfiguredRoute)=>void|Promise<void>;readRuns:(route:ConfiguredRoute)=>Promise<unknown>;resolveRevision?:(run:ConfiguredRun,route:ConfiguredRoute,request:ConfiguredRequest)=>Promise<string|{revision:string;api_request_verified:true}>;readDiagnostic:(route:ConfiguredRoute,run:ConfiguredRun)=>Promise<unknown>;sealedGrantRaw?:string;knownSecrets?:string[];readFullReport?:(route:ConfiguredRoute,path:string,params:Record<string,string>)=>Promise<unknown>;prepareLargeReport?:()=>void;providerRequests?:()=>number;readWholeLog?:(route:ConfiguredRoute,job:{job_id:string;workflow_id:string},step:number,execution:number,stream:"stdout"|"stderr")=>Promise<unknown>}):Promise<{status:string;path?:string;commit_sha?:string;destination_id?:string}>;

export class ConfiguredDiagnosticUnavailable extends Error {readonly code:string;constructor(code:string)}

export interface OwnerArtifactReportAuthorization {request:ConfiguredRequest & {request_id:string;run_id:string;recipe_branch:string;not_before:string;expires_at:string;sealed_session_id:string};route:ConfiguredRoute;end:number}
export function ownerArtifactSessionAvailable(policyRaw:string|undefined,grantRaw:string|undefined,origin:string,now:number):boolean;
export function readActiveOwnerArtifactReport(options:{policyRaw?:string;grantRaw?:string;origin:string;now:number;githubToken:string;signal:AbortSignal;fetchImpl?:typeof fetch}):Promise<OwnerArtifactReportAuthorization>;
