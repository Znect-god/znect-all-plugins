export interface PilotRequest {
  request_id:string;project_id:"znect-forge";build_target:"android-debug";recipe_sha:string;source_sha:string;run_id:string;
}
export function parsePilot(raw:unknown,now:number):unknown;
export function pollPilot(options:{enabled:boolean;config?:string;now:number;readRuns:()=>Promise<unknown>;publish:(request:PilotRequest)=>Promise<{published:boolean;reason?:string}>}):Promise<{status:string}>;
