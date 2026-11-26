import type { PilotRequest } from "./private-pilot-scheduler.mjs";
export function relayPrivateReport(options:{enabled:boolean;request:PilotRequest;webToken:string;githubToken:string;fetchImpl?:typeof fetch}):Promise<{published:boolean;reason?:string;path?:string;branch?:string;commit_sha?:string}>;

export function publishRelayStatus(options:{enabled:boolean;config?:string;now:number;status:string;runId?:string;githubToken?:string;fetchImpl?:typeof fetch}):Promise<{published:boolean;reason?:string;path?:string}>;

export function readRelayRequest(options:{enabled:boolean;githubToken?:string;fallback?:string;fetchImpl?:typeof fetch}):Promise<string|undefined>;
