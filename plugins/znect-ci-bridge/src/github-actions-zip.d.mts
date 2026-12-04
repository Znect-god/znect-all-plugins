export const MAX_GITHUB_REPORT_ARCHIVE_BYTES:number;
export function diagnosticZipCrc32(bytes:Uint8Array):number;
export function allowedGithubDiagnosticTextPath(path:unknown):boolean;
export function readDiagnosticZip(bytes:Uint8Array,textPath?:string):{reports:{content:string}[];entriesObserved:number;reportCandidates:number;reportsInspected:number;omittedReports:number;reportBytes:number;archiveInventoryComplete:true;reportSelectionComplete:boolean};
