import type {ConfiguredRoute} from "./configured-relay.mjs";
import type {createOwnerRelayControlClient} from "./owner-relay-control-storage.mjs";
import type {createScopedRelayReadContext} from "../src/read-api";

export interface OwnerEnrolledArtifactSelection {route_id:string;recipe_sha:string;source_sha:string;run_id:string;project_id:string;connection_id:string;workflow_id:string;job_id:string;artifact_id:string;artifact_path:string;execution:number|null;expected_bytes:number;expected_sha256:string}
export interface OwnerEnrolledArtifactStream {artifact_id:string;artifact_path:string;execution:number|null;size:number;project_id:string;connection_id:string;run_id:string;workflow_id:string;job_id:string;body:ReadableStream<Uint8Array>}
export type OwnerArtifactGuard=()=>Promise<void>;
export function shouldRunOwnerEnrolledArtifactTick(options:{enrolledTick:boolean;enabled?:string;hostArtifactRaw?:string;now:number}):boolean;
export function openOwnerEnrolledArtifactProvider(options:{selection:OwnerEnrolledArtifactSelection;route:ConfiguredRoute;context:ReturnType<typeof createScopedRelayReadContext>;clock:()=>number;signal:AbortSignal;guard:OwnerArtifactGuard;pathAllowed:(value:string)=>boolean;readProviderReceipt:(selection:{route_id:string;recipe_sha:string;run_id:string},route:ConfiguredRoute,guard?:OwnerArtifactGuard)=>Promise<unknown>}):Promise<OwnerEnrolledArtifactStream>;
export function runOwnerEnrolledArtifactPass(options:{hostEnrollmentRaw:string;policyRaw:string;hostArtifactRaw?:string;clock:()=>number;control:ReturnType<typeof createOwnerRelayControlClient>;githubToken:string;providerRequests:()=>number;restrictProviderRequests:(max:number)=>Promise<{max_provider_requests:number}>|{max_provider_requests:number};openArtifact:(selection:OwnerEnrolledArtifactSelection,signal:AbortSignal,guard:OwnerArtifactGuard)=>Promise<OwnerEnrolledArtifactStream>;fetchImpl?:typeof fetch}):Promise<{status:string;consumed:boolean}>;
