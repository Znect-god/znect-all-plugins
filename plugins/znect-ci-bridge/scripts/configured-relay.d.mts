export interface ConfiguredProduct {id:string;repository:string;source_ref:string;source_path?:string}
export interface ConfiguredRecipeBinding {recipe_sha:string;source_sha:string;target:string;product:ConfiguredProduct}
export interface ConfiguredRoute {id:string;project_id:string;connection_id:string;recipe_repository:string;targets:string[];branch_prefixes:string[];branches?:string[];destination_id?:string;mode?:"strict"|"observed";product?:ConfiguredProduct;recipe_bindings?:ConfiguredRecipeBinding[]}
export function parseRelayPolicy(raw:string):{version:1;routes:ConfiguredRoute[]};
export interface ConfiguredRun {id:string;projectId:string;branch:string;commitSha?:string;createdAt:string;status:string;providerPhase?:string}
export function verifyConfiguredRevision(options:{run:ConfiguredRun;pipeline:unknown;values?:unknown;route:ConfiguredRoute;projectSlug:string}):string;
export function runConfiguredRelay(options:{enabled:boolean;policyRaw?:string;now:number;githubToken:string;fetchImpl?:typeof fetch;validateRoute:(route:ConfiguredRoute)=>void|Promise<void>;readRuns:(route:ConfiguredRoute)=>Promise<unknown>;resolveRevision?:(run:ConfiguredRun,route:ConfiguredRoute)=>Promise<string>;readDiagnostic:(route:ConfiguredRoute,run:ConfiguredRun)=>Promise<unknown>}):Promise<{status:string;path?:string;commit_sha?:string;destination_id?:string}>;

export class ConfiguredDiagnosticUnavailable extends Error {readonly code:string;constructor(code:string)}
