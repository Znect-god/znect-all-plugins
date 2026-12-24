import type {ConfiguredRoute,ConfiguredRequest,ConfiguredRun,ConfiguredRelayStage} from "./configured-relay.mjs";
import type {createOwnerRelayControlClient} from "./owner-relay-control-storage.mjs";
export interface OwnerRelaySelection {route_id:string;recipe_sha:string;run_id:string}
export interface OwnerRelayEnrollmentIdentity {bindings:{route_id:string;recipe_sha:string}[]}
export interface OwnerRelaySelectionContext {enrollment:OwnerRelayEnrollmentIdentity;policy:{version:1;routes:ConfiguredRoute[]}}
export interface OwnerRelayMailbox {
 githubRequestsUsed():number;
 putChallenge(input:unknown):Promise<unknown>;
 readProof(input:unknown):Promise<unknown>;
 readSelection(input:unknown):Promise<unknown>;
}
export interface OwnerEnrollmentRelayOptions {
 githubToken:string;fetchImpl?:typeof fetch;onStage?:(stage:ConfiguredRelayStage)=>void;
 validateRoute:(route:ConfiguredRoute)=>void|Promise<void>;
 readRuns:(route:ConfiguredRoute)=>Promise<unknown>;
 resolveRevision?:(run:ConfiguredRun,route:ConfiguredRoute,request:ConfiguredRequest)=>Promise<string|{revision:string;api_request_verified:true}>;
 readDiagnostic:(route:ConfiguredRoute,run:ConfiguredRun)=>Promise<unknown>;
 knownSecrets?:string[];
 readFullReport:(route:ConfiguredRoute,path:string,params:Record<string,string>)=>Promise<unknown>;
 prepareLargeReport:()=>void;providerRequests:()=>number;
 restrictProviderRequests:(max:number)=>Promise<{max_provider_requests:number}>|{max_provider_requests:number};
 readWholeLog:(route:ConfiguredRoute,job:{job_id:string;workflow_id:string},step:number,execution:number,stream:"stdout"|"stderr")=>Promise<unknown>;
}
export function runOwnerEnrollmentPass(options:{hostEnrollmentRaw:string;policyRaw:string;expectedPrevious:string|null|undefined;clock:()=>number;control:ReturnType<typeof createOwnerRelayControlClient>;mailbox:OwnerRelayMailbox;readProviderReceipt:(selection:OwnerRelaySelection,route:ConfiguredRoute)=>Promise<unknown>;relay:OwnerEnrollmentRelayOptions;deferAfterProof?:boolean}):Promise<{status:string}>;
