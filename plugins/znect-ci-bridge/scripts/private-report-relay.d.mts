import type { PilotRequest } from "./private-pilot-scheduler.mjs";
export function relayPrivateReport(options:{enabled:boolean;request:PilotRequest;webToken:string;githubToken:string;fetchImpl?:typeof fetch}):Promise<{published:boolean;reason?:string;path?:string;branch?:string;commit_sha?:string}>;
