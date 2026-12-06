// Znect StreamGuard / Sentinel research, 2026-12-06. No new license grant.
// Baseline: 75ee7cf3a567b044c2073e13b0651fc2ffaa77d2.
// This is a deterministic contract model, not an actual Worker/session-store test.
// One reserved verification call is a hypothesis; actual platform subrequests,
// cancellation, timeout enforcement, OAuth consent and races after verification
// must be tested separately. The payload is synthetic; no production imports.
// Run: node research/e9/streamguard-final-authorization-model.mjs

function gateModel(s) {
  // Synthetic deterministic events only. Time is virtual; no live I/O.
  const r={status:0,body:null,verificationCalls:0,providerCalls:0};
  const allowed=["circleci-saved","circleci-temporary","github-saved","github-temporary"];
  const stop=(status)=>({...r,status});
  const validTime=(t)=>Number.isSafeInteger(t)&&t>=0;
  if(!allowed.includes(s.mode)||s.delegated||!s.scopeMatches||!s.initialAuthorized)return stop(403);
  if(![s.start,s.deadline,s.afterProvider,s.afterVerify].every(validTime)||s.deadline<=s.start||s.afterProvider<s.start||s.afterVerify<s.afterProvider)return stop(503);
  const temporary=s.mode.endsWith("temporary");
  const expired=t=>temporary&&(!validTime(s.expected.expires)||s.expected.expires<=t);
  if(s.abortedAtStart||expired(s.start))return stop(401);
  if(!Number.isSafeInteger(s.totalCap)||!Number.isSafeInteger(s.outerCalls)||!Number.isSafeInteger(s.providerLimit)||s.outerCalls<0||s.providerLimit<0||s.totalCap<1||s.outerCalls+s.providerLimit+1>s.totalCap)return stop(503);
  if(!Number.isSafeInteger(s.providerCalls)||s.providerCalls<0||s.providerCalls>s.providerLimit)return stop(503);
  r.providerCalls=s.providerCalls;
  if(s.providerStatus!==200)return stop(s.providerStatus);
  if(!s.privacyPassed||!s.bodyBounded)return stop(413);
  if(s.abortedAfterProvider||expired(s.afterProvider))return stop(401);
  if(s.afterProvider>=s.deadline)return stop(503);
  r.verificationCalls=1;
  if(s.abortedAfterVerify||expired(s.afterVerify))return stop(401);
  if(s.afterVerify>=s.deadline||s.verifyError||s.currentStatus>=500)return stop(503);
  if(s.currentStatus===401||s.currentStatus===404)return stop(401);
  if(s.currentStatus!==200||!s.current||typeof s.current.iv!=="string"||typeof s.current.data!=="string")return stop(503);
  if(s.current.iv!==s.expected.iv||s.current.data!==s.expected.data||temporary&&s.current.expires!==s.expected.expires||!s.featureStillEnabled)return stop(401);
  return {...r,status:200,body:"synthetic bounded and redacted payload"};
}

function tests() {
  const cases=[];
  const base={mode:"circleci-temporary",delegated:false,scopeMatches:true,initialAuthorized:true,start:0,deadline:100,afterProvider:10,afterVerify:20,expected:{iv:"synthetic-a",data:"synthetic-ciphertext",expires:80},current:{iv:"synthetic-a",data:"synthetic-ciphertext",expires:80},totalCap:50,outerCalls:9,providerLimit:40,providerCalls:3,providerStatus:200,privacyPassed:true,bodyBounded:true,currentStatus:200,featureStillEnabled:true};
  const add=(name,patch,status,verificationCalls,providerCalls)=>cases.push({name,patch,status,verificationCalls,providerCalls});
  for(const mode of ["circleci-saved","circleci-temporary","github-saved","github-temporary"])add("authorized "+mode,{mode},200,1,3);
  add("direct PAT unsupported",{mode:"direct"},403,0,0);
  add("legacy unsupported",{mode:"legacy"},403,0,0);
  add("delegated consent not modeled",{delegated:true},403,0,0);
  add("wrong scope",{scopeMatches:false},403,0,0);
  add("initial denied",{initialAuthorized:false},403,0,0);
  add("expired at admission",{expected:{...base.expected,expires:0}},401,0,0);
  add("abort at admission",{abortedAtStart:true},401,0,0);
  add("reserve one slot insufficient",{outerCalls:10},503,0,0);
  add("negative counter",{outerCalls:-1},503,0,0);
  add("provider over budget",{providerCalls:41},503,0,0);
  add("provider throttled",{providerStatus:429},429,0,3);
  add("provider error",{providerStatus:503},503,0,3);
  add("privacy gate failed",{privacyPassed:false},413,0,3);
  add("output too large",{bodyBounded:false},413,0,3);
  add("abort after provider",{abortedAfterProvider:true},401,0,3);
  add("expiry after provider",{afterProvider:80,afterVerify:81},401,0,3);
  add("deadline after provider",{mode:"circleci-saved",afterProvider:100,afterVerify:101},503,0,3);
  add("revoked",{currentStatus:404},401,1,3);
  add("authorization denied",{currentStatus:401},401,1,3);
  add("session changed iv",{current:{...base.current,iv:"synthetic-b"}},401,1,3);
  add("session changed ciphertext",{current:{...base.current,data:"synthetic-other"}},401,1,3);
  add("temporary expiry changed",{current:{...base.current,expires:90}},401,1,3);
  add("feature disabled",{featureStillEnabled:false},401,1,3);
  add("store failure",{currentStatus:503},503,1,3);
  add("malformed record",{current:{}},503,1,3);
  add("verification exception",{verifyError:true},503,1,3);
  add("abort during verification",{abortedAfterVerify:true},401,1,3);
  add("expiry during verification",{afterVerify:80},401,1,3);
  add("deadline during verification",{mode:"github-saved",afterVerify:100},503,1,3);
  add("invalid virtual clock",{afterVerify:9},503,0,0);
  const results=cases.map(c=>{const actual=gateModel({...base,...c.patch});const pass=actual.status===c.status&&actual.verificationCalls===c.verificationCalls&&actual.providerCalls===c.providerCalls&&(actual.status===200?actual.body!==null:actual.body===null);return {name:c.name,expected:{status:c.status,verificationCalls:c.verificationCalls,providerCalls:c.providerCalls},actual,pass};});
  if(results.some(r=>!r.pass))throw Error(JSON.stringify(results.filter(r=>!r.pass)));
  return {kind:"synthetic-atomic-final-authorization-model",cases:results.length,passed:results.length,results};
}

console.log(JSON.stringify(tests(),null,2));
