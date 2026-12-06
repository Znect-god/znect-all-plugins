// E9 isolated research: request-local SDK provenance; never derived from HTTP headers.
export type LogProvider = 'circleci' | 'github-actions';
export type LogPhase = 'begin' | 'success' | 'error';
export function createOAuthLogGate(expected: LogProvider) {
 let state: 'idle' | 'begun' | 'complete' | 'failed' | 'invalid' = 'idle';
 return {
  mark(provider: LogProvider, phase: LogPhase) {
   if (provider !== expected) { state = 'invalid'; return; }
   if (phase === 'begin' && state === 'idle') state = 'begun';
   else if (phase === 'success' && state === 'begun') state = 'complete';
   else if (phase === 'error' && state === 'begun') state = 'failed';
   else state = 'invalid';
  },
  observedFailure(){return state==="failed";},
  decision(status: number): 'pass' | 'verify' | 'deny' {
   if (state === 'idle' || state === 'failed') return 'pass';
   return state === 'complete' && status === 200 ? 'verify' : 'deny';
  },
 };
}
export function matchesOAuthParent(expectedProvider: LogProvider | undefined, expectedExpiry: number | null | undefined, provider: LogProvider, expiry: number | null): boolean {
 // Existing proof requests omit both fields; a partial binding is never valid.
 if (expectedProvider === undefined && expectedExpiry === undefined) return true;
 return expectedProvider === provider && expectedExpiry === expiry;
}
