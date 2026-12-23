import type {NetworkBudget} from "../network-budget";
import type {ArtifactByteStream,ArtifactTransferLease} from "../security";
import type {CiProjectScope,CiRun,CiJob,CiObservedPage,CiScopedRunReader} from "./contract";
export interface GithubActionsConfig {repository:string;repositoryId:number;projectId:string;connectionId:string;token:string}
export interface GithubActionsNative {provider:"github-actions";repositoryId:number;runId:number;attempt:number;workflowId:number}
export type GithubActionsRun=CiRun&{native:GithubActionsNative;name?:string};
export type GithubActionsJob=CiJob&{providerPhase?:CiRun["providerPhase"];native:GithubActionsNative&{jobId:number};nativeSteps:{number:number;name:string;status:string;providerPhase?:CiRun["providerPhase"];startedAt?:string;completedAt?:string}[]};
export type GithubActionsArtifact={id:string;runId:string;name:string;size:number;expired:boolean;expiresAt?:string;attempt:null;jobId:null;archiveFormat:"zip";downloadAvailable:false};
export type GithubActionsPage<T>=CiObservedPage<T>;
export class GithubActionsReadError extends Error {readonly code:string;readonly httpStatus:number|null;readonly retryAfterSeconds:number|null;constructor(code:string,httpStatus?:number|null,retryAfterSeconds?:number|null)}
export function githubActionsRunId(run:number,attempt:number):string;
export function parseGithubActionsRunId(id:string):{runId:number;attempt:number};
export function parseGithubActionsJobId(id:string):{runId:number;attempt:number;jobId:number};
export function allowedGithubActionsLogUrl(raw:unknown):URL|null;
export class GithubActionsMetadataReader implements CiScopedRunReader{
 readonly provider:"github-actions";
 constructor(config:GithubActionsConfig,options?:{budget?:NetworkBudget;fetcher?:typeof fetch;signal?:AbortSignal});
 listRuns(scope:CiProjectScope,perPage?:number,page?:number):Promise<GithubActionsPage<GithubActionsRun>&{historyComplete:false}>;
 getRun(scope:CiProjectScope,id:string):Promise<GithubActionsRun>;
 listJobs(scope:CiProjectScope,id:string,perPage?:number,page?:number):Promise<GithubActionsPage<GithubActionsJob>&{run:GithubActionsRun;inventoryComplete:false}>;
 consumeJobLog(scope:CiProjectScope,id:string,consume:(bytes:Uint8Array)=>void,maxBytes?:number,requireFailedObservation?:boolean):Promise<{bytesRead:number;truncated:boolean;jobId:string;runId:string;scope:"job_combined_log";stepLogsVerified:false}>;
 describeArtifact(scope:CiProjectScope,runNativeId:number,artifactId:number):Promise<{artifact_id:string;format:"github-zip-sha256-v1";size:number;sha256:string;attempt:null;job_id:null;range_supported:false}>;
 openArtifactStream(scope:CiProjectScope,runNativeId:number,artifactId:number,lease:ArtifactTransferLease):Promise<ArtifactByteStream&{artifactId:string;runNativeId:string;attempt:null;jobId:null}>;
 readDiagnosticArtifact(scope:CiProjectScope,runNativeId:number,artifactId:number):Promise<{bytes:Uint8Array;artifactId:string;runNativeId:string;attempt:null;jobId:null;sha256Verified:true;size:number}>;
 listRunArtifacts(scope:CiProjectScope,id:string,perPage?:number,page?:number):Promise<GithubActionsPage<GithubActionsArtifact>&{runNativeId:string;artifactScope:"run_only_attempt_unverified";inventoryComplete:false}>;
 capabilities():{provider:"github-actions";metadata:"scoped-attempt-v1";runList:true;attemptJobs:true;runArtifactMetadata:true;jobLogs:true;stepLogs:false;testReports:false;artifactContent:false;diagnosticZipReports:true;diagnosticTextArtifacts:true;binaryDownload:false;writeOperations:false};
}
