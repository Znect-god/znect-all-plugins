export const DIAGNOSTIC_PROTOCOL: "execution-shape-v7";
export interface PilotRequest {
  request_id:string;project_id:"znect-forge"|"znect-clockwork"|"znect-pro";build_target:"android-debug"|"worker-dry-run"|"source-readonly";recipe_branch?:string;recipe_sha:string;source_sha:string;run_id:string;workflow_id?:string;diagnostic_attempt?:number;required_diagnostic_protocol?:string;single_execution_job_id?:string;
}
export function relayRoute(request:unknown):"forge"|"clockwork"|"pro"|null;
export function parsePilot(raw:unknown,now:number):unknown;
export function pollPilot(options:{enabled:boolean;config?:string;now:number;readRuns:()=>Promise<unknown>;publish:(request:PilotRequest)=>Promise<{published:boolean;reason?:string}>;readPreflightDiagnostic?:(run:unknown)=>Promise<string>}):Promise<{status:string;run_id?:string;diagnostic_status?:string}>;

export function verifyLegacyRunRevision(run:unknown,pipeline:unknown,values?:unknown):string;
export function enrichPilotRuns(options:{config?:string;now:number;data:unknown;readLegacy:(id:string)=>Promise<unknown>;readValues?:(id:string)=>Promise<unknown>;verified:Map<string,{revision:string;branch:string}>}):Promise<unknown>;
export function bindDiagnosticRevision(data:unknown,runId:string,verified:Map<string,{revision:string;branch:string}>):unknown;

export function observePreflightNotRun(options:{run:unknown;readPipeline:(id:string)=>Promise<unknown>;readValues:(id:string)=>Promise<unknown>;readWorkflows:(id:string)=>Promise<unknown>}):Promise<string>;

export function isPreflightDiagnosticStatus(value:unknown):boolean;
