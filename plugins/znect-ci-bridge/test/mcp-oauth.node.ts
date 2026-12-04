import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync,readFileSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "node:https";
import { authorize,oauthConfiguration,protectedResourceMetadata,validateIntrospection,scopeOAuthEnvironment,type OAuthConfig } from "../editions/mcp/src/oauth";
import { createRemoteServer } from "../editions/mcp/src/remote";
const config:OAuthConfig={resource:"https://bridge.example/mcp",issuer:"https://id.example",introspectionEndpoint:"https://id.example/introspect",clientId:"resource-client",clientSecret:"test-resource-secret-123",allowedSubjects:new Set(["operator"])};
const claims={active:true,iss:config.issuer,aud:[config.resource],sub:"operator",scope:"ci:read",exp:Math.floor(Date.now()/1000)+600,token_type:"Bearer"};
test("OAuth accepts only active resource-bound, unexpired authorized subjects with ci:read",()=>{
  assert.deepEqual(validateIntrospection(claims,config),{ok:true,subject:"operator"});
  for(const patch of [{active:false},{iss:"https://evil.example"},{aud:"https://other.example/mcp"},{aud:[config.resource,"https://other.example/mcp"]},{exp:1},{nbf:claims.exp},{sub:""},{token_type:"refresh_token"},{exp:undefined},{aud:undefined}]){
    assert.deepEqual(validateIntrospection({...claims,...patch},config),{ok:false,status:401,reason:"invalid_token"});
  }
  assert.deepEqual(validateIntrospection({...claims,scope:"ci:write"},config),{ok:false,status:403,reason:"insufficient_scope"});
  assert.deepEqual(validateIntrospection({...claims,sub:"foreign"},config),{ok:false,status:403,reason:"subject_denied"});
});
test("introspection uses only pinned issuer URL, bounded response and no redirects or fallback",async()=>{
  let calls=0;
  const mock:typeof fetch=async(input,init)=>{
    calls++;assert.equal(input,config.introspectionEndpoint);assert.equal(init?.method,"POST");assert.equal(init?.redirect,"manual");
    assert.match(new Headers(init?.headers).get("authorization")??"",/^Basic /);
    assert.equal(new URLSearchParams(String(init?.body)).get("token"),"access-123");
    return Response.json(claims);
  };
  assert.equal((await authorize("Bearer access-123",config,mock)).ok,true);
  assert.equal((await authorize(undefined,config,mock)).ok,false);
  assert.equal((await authorize("Bearer "+"a".repeat(9000),config,mock)).ok,false);
  assert.equal(calls,1);
  const down:typeof fetch=async()=>new Response("private error",{status:503});
  assert.deepEqual(await authorize("Bearer access-123",config,down),{ok:false,status:503,reason:"unavailable"});
  assert.equal((await authorize("Bearer access-123",config,async()=>new Response("x".repeat(17000)))).ok,false);
});
test("configuration rejects insecure, redirected-origin and missing-subject setups",()=>{
  const env={MCP_RESOURCE_URL:config.resource,MCP_OAUTH_ISSUER:config.issuer,MCP_INTROSPECTION_URL:config.introspectionEndpoint,MCP_INTROSPECTION_CLIENT_ID:config.clientId,MCP_INTROSPECTION_CLIENT_SECRET:config.clientSecret,MCP_ALLOWED_SUBJECTS:'["operator"]'};
  assert.deepEqual(protectedResourceMetadata(oauthConfiguration(env)).scopes_supported,["ci:read"]);
  for(const patch of [{MCP_RESOURCE_URL:"http://bridge.example/mcp"},{MCP_INTROSPECTION_URL:"https://evil.example/introspect"},{MCP_ALLOWED_SUBJECTS:"[]"}])assert.throws(()=>oauthConfiguration({...env,...patch}));
});
test("real TLS process: discovery, 401 challenge, scope/subject checks, authorized tools and origin guard",{timeout:20000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),"bridge-tls-test-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const key=join(dir,"key.pem"),cert=join(dir,"cert.pem");
  execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-keyout",key,"-out",cert,"-days","1","-subj","/CN=localhost","-addext","subjectAltName=DNS:localhost"],{stdio:"ignore"});
  const ca=readFileSync(cert);
  // Port fixed in metadata only after binding. Local test sends correct Host with trusted ephemeral certificate.
  const remoteEnv={CIRCLECI_TOKEN:"fake-circle-token",ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:"forge",name:"Forge",connections:[{id:"circle",provider:"circleci",projectSlug:"gh/Znect-god/znect-forge"}]},{id:"other-project",name:"Other private project",connections:[{id:"circle",provider:"circleci",projectSlug:"gh/Example/Other"}]}]})};
  const scopedConfig=oauthConfiguration({MCP_RESOURCE_URL:config.resource,MCP_OAUTH_ISSUER:config.issuer,MCP_INTROSPECTION_URL:config.introspectionEndpoint,MCP_INTROSPECTION_CLIENT_ID:config.clientId,MCP_INTROSPECTION_CLIENT_SECRET:config.clientSecret,MCP_ALLOWED_SUBJECTS:'["operator","other","revoked-grant"]',MCP_OAUTH_SUBJECT_GRANTS:JSON.stringify({version:1,grants:[{subject:"operator",connections:[{projectId:"forge",connectionId:"circle",provider:"circleci",projectSlug:"gh/Znect-god/znect-forge"}]},{subject:"other",connections:[{projectId:"other-project",connectionId:"circle",provider:"circleci",projectSlug:"gh/Example/Other"}]}]})});
  let introspections=0;
  const verifier:typeof fetch=async(_input,init)=>{
    const token=new URLSearchParams(String(init?.body)).get("token");introspections++;
    return Response.json({...claims,sub:token==="foreign"?"foreign":token==="other"?"other":token==="revoked-grant"?"revoked-grant":"operator",scope:token==="wrong-scope"?"ci:write":"ci:read",active:token!=="revoked"});
  };
  const server=createRemoteServer({cert:ca,key:readFileSync(key)},scopedConfig,remoteEnv,verifier,"https://standard.example");
  await new Promise<void>((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  t.after(()=>{server.closeAllConnections();server.close();});
  const addr=server.address();assert.ok(addr&&typeof addr!=="string");const port=addr.port;
  function call(path:string,token?:string,extra:Record<string,string>={},method="POST",tool?:string){
    const rpcMethod=tool?"tools/call":"tools/list";
    const body=JSON.stringify({jsonrpc:"2.0",id:1,method:rpcMethod,params:{...(tool?{name:tool,arguments:{}}:{}),_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});
    return new Promise<{status:number;headers:Record<string,unknown>;text:string}>((resolve,reject)=>{
      const req=request({hostname:"127.0.0.1",port,servername:"localhost",ca,path,method,headers:{Host:"bridge.example",Accept:"application/json, text/event-stream",...(method==="POST"?{"Content-Type":"application/json","Content-Length":String(Buffer.byteLength(body)),"MCP-Protocol-Version":"2026-07-28","Mcp-Method":rpcMethod,...(tool?{"Mcp-Name":tool}:{})}:{}),...(token?{Authorization:"Bearer "+token}:{}),...extra}},res=>{
        const parts:Buffer[]=[];res.on("data",chunk=>parts.push(Buffer.from(chunk)));res.on("end",()=>resolve({status:res.statusCode??0,headers:res.headers,text:Buffer.concat(parts).toString()}));
      });req.on("error",reject);req.end(method==="POST"?body:undefined);
    });
  }
  const health=await call("/health",undefined,{Origin:"https://standard.example"},"GET");assert.equal(health.status,200);assert.equal(health.headers["access-control-allow-origin"],"https://standard.example");assert.equal(JSON.parse(health.text).active_mode,"mcp");
  assert.equal((await call("/health",undefined,{Origin:"https://evil.example"},"GET")).status,403);
  assert.match((await call("/",undefined,{},"GET")).text,/Connection modes/);
  const discovery=await call("/.well-known/oauth-protected-resource/mcp",undefined,{},"GET");
  assert.equal(discovery.status,200);assert.equal(JSON.parse(discovery.text).resource,config.resource);
  const denied=await call("/mcp");assert.equal(denied.status,401);assert.match(String(denied.headers["www-authenticate"]),/oauth-protected-resource/);
  assert.equal((await call("/mcp","wrong-scope")).status,403);
  assert.equal((await call("/mcp","foreign")).status,403);
  assert.equal((await call("/mcp","revoked")).status,401);
  assert.equal((await call("/mcp","valid",{Origin:"https://evil.example"})).status,403);
  assert.equal((await call("/mcp","valid",{"Content-Type":"text/plain"})).status,415);
  assert.equal((await call("/mcp","valid",{},"PUT")).status,405);
  const accepted=await call("/mcp","valid");assert.equal(accepted.status,200);assert.match(accepted.text,/get_job_logs/);
  assert.match(accepted.text,/securitySchemes/);assert.doesNotMatch(accepted.text,/fake-circle-token|test-resource-secret/);
  const alpha=await call("/mcp","valid",{},"POST","list_projects"),beta=await call("/mcp","other",{},"POST","list_projects");
  assert.equal(alpha.status,200);assert.equal(beta.status,200);assert.match(alpha.text,/Forge/);assert.doesNotMatch(alpha.text,/Other private project/);assert.match(beta.text,/Other private project/);assert.doesNotMatch(beta.text,/Forge/);
  assert.equal((await call("/mcp","revoked-grant")).status,403);
  const before=introspections;assert.equal((await call("/mcp","fake-circle-token")).status,401);assert.equal(introspections,before);
});

test("issuer preflight verifies public discovery without any secrets and refuses incompatible metadata",async()=>{
  const {checkIssuer}=await import("../editions/mcp/src/issuer-preflight");
  const meta={issuer:config.issuer,authorization_endpoint:config.issuer+"/authorize",token_endpoint:config.issuer+"/token",
    introspection_endpoint:config.introspectionEndpoint,code_challenge_methods_supported:["S256"],response_types_supported:["code"],
    grant_types_supported:["authorization_code"],introspection_endpoint_auth_methods_supported:["client_secret_basic"],
    client_id_metadata_document_supported:true,scopes_supported:["ci:read"],token_endpoint_auth_methods_supported:["none"]};
  let calls=0;
  const fetcher:typeof fetch=async(input,init)=>{
    calls++;assert.equal(input,config.issuer+"/.well-known/oauth-authorization-server");assert.equal(init?.method,"GET");
    assert.equal(init?.redirect,"error");assert.equal(new Headers(init?.headers).has("authorization"),false);assert.equal(init?.body,undefined);
    return Response.json(meta);
  };
  const result=await checkIssuer(config.issuer,config.introspectionEndpoint,fetcher);
  assert.equal(result.metadata_verified,true);assert.deepEqual(result.chatgpt_registration_candidates,["cimd"]);assert.deepEqual(result.chatgpt_cimd_auth_methods,["none"]);assert.equal(result.callback_mode_candidate,"connection_specific");assert.equal(result.chatgpt_connection_verified,false);assert.equal(result.live_oauth_verified,false);assert.equal(result.resource_bound_token_verified,false);assert.equal(calls,1);
  for(const patch of [{issuer:"https://evil.example"},{code_challenge_methods_supported:["plain"]},{introspection_endpoint:"https://evil.example/introspect"},{response_types_supported:["token"]}]){
    await assert.rejects(checkIssuer(config.issuer,config.introspectionEndpoint,async()=>Response.json({...meta,...patch})));
  }
});
test("issuer discovery uses RFC 8414 path then OIDC fallback on 404 only",async()=>{
  const {checkIssuer}=await import("../editions/mcp/src/issuer-preflight");
  const issuer="https://id.example/tenant",endpoint="https://id.example/tenant/introspect";
  const paths:string[]=[];
  await checkIssuer(issuer,endpoint,async(input)=>{
    paths.push(String(input));
    if(paths.length===1)return new Response(null,{status:404});
    return Response.json({issuer,authorization_endpoint:issuer+"/authorize",token_endpoint:issuer+"/token",introspection_endpoint:endpoint,code_challenge_methods_supported:["S256"],response_types_supported:["code"]});
  });
  assert.deepEqual(paths,["https://id.example/.well-known/oauth-authorization-server/tenant","https://id.example/tenant/.well-known/openid-configuration"]);
});


test("private subject grants pin provider identity, strip unrelated metadata and deny stale or revoked scopes",()=>{
 const raw="{\"version\":1,\"projects\":[{\"id\":\"alpha\",\"name\":\"Alpha\",\"repositories\":[{\"fullName\":\"Example/Alpha\"},{\"fullName\":\"Example/Foreign\"}],\"components\":[{\"id\":\"foreign-component\",\"name\":\"Hidden component\",\"repository\":\"Example/Foreign\"}],\"connections\":[{\"id\":\"circle\",\"provider\":\"circleci\",\"projectSlug\":\"gh/Example/Alpha\"},{\"id\":\"github\",\"provider\":\"github-actions\",\"repository\":\"Example/Foreign\",\"repositoryId\":123}]},{\"id\":\"beta\",\"name\":\"Beta\",\"repositories\":[{\"fullName\":\"Example/Beta\"}],\"connections\":[{\"id\":\"github\",\"provider\":\"github-actions\",\"repository\":\"Example/Beta\",\"repositoryId\":456}]}]}",grants="{\"version\":1,\"grants\":[{\"subject\":\"owner\",\"connections\":[{\"projectId\":\"alpha\",\"connectionId\":\"circle\",\"provider\":\"circleci\",\"projectSlug\":\"gh/Example/Alpha\"}]},{\"subject\":\"other\",\"connections\":[{\"projectId\":\"beta\",\"connectionId\":\"github\",\"provider\":\"github-actions\",\"repository\":\"Example/Beta\",\"repositoryId\":456}]}]}",credentials="{\"version\":1,\"connections\":[{\"projectId\":\"alpha\",\"connectionId\":\"github\",\"token\":\"github_pat_fixture_foreign_123\"},{\"projectId\":\"beta\",\"connectionId\":\"github\",\"token\":\"github_pat_fixture_beta_123\"}]}";
 const settings={MCP_RESOURCE_URL:config.resource,MCP_OAUTH_ISSUER:config.issuer,MCP_INTROSPECTION_URL:config.introspectionEndpoint,MCP_INTROSPECTION_CLIENT_ID:config.clientId,MCP_INTROSPECTION_CLIENT_SECRET:config.clientSecret,MCP_ALLOWED_SUBJECTS:'["owner","other","revoked"]',MCP_OAUTH_SUBJECT_GRANTS:grants};
 const c=oauthConfiguration(settings),e={CIRCLECI_TOKEN:"fixture-circle",ZNECT_PROJECT_REGISTRY:raw,ZNECT_GITHUB_ACTIONS_ENABLED:"true",ZNECT_GITHUB_ACTIONS_CREDENTIALS:credentials};
 const a=scopeOAuthEnvironment(c,"owner",e),b=scopeOAuthEnvironment(c,"other",e);assert.ok(a&&b);
 assert.equal(a.CIRCLECI_TOKEN,e.CIRCLECI_TOKEN);assert.equal(a.ZNECT_GITHUB_ACTIONS_CREDENTIALS,undefined);
 assert.doesNotMatch(a.ZNECT_PROJECT_REGISTRY!,/Foreign|Beta|Hidden component/);
 assert.equal(b.CIRCLECI_TOKEN,"");assert.match(b.ZNECT_GITHUB_ACTIONS_CREDENTIALS!,/fixture_beta/);assert.doesNotMatch(b.ZNECT_GITHUB_ACTIONS_CREDENTIALS!,/fixture_foreign/);
 assert.doesNotMatch(b.ZNECT_PROJECT_REGISTRY!,/Alpha|Foreign/);
 assert.ok(b.redactionOnlySecrets?.includes("fixture-circle"));
 assert.equal(scopeOAuthEnvironment(c,"revoked",e),null);assert.equal(scopeOAuthEnvironment(c,"unknown",e),null);
 assert.equal(scopeOAuthEnvironment(c,"owner",{...e,ZNECT_PROJECT_REGISTRY:raw.replace("gh/Example/Alpha","gh/Example/Changed")}),null);
 assert.equal(scopeOAuthEnvironment(c,"other",{...e,ZNECT_PROJECT_REGISTRY:raw.replace('"repositoryId":456','"repositoryId":789')}),null);
 assert.equal(scopeOAuthEnvironment(oauthConfiguration({...settings,MCP_OAUTH_SUBJECT_GRANTS:'{"version":1,"grants":[]}'}),"owner",e),null);
 assert.throws(()=>oauthConfiguration({...settings,MCP_OAUTH_SUBJECT_GRANTS:"{}"}));
 const parsed=JSON.parse(grants);parsed.grants[0].connections.push(parsed.grants[0].connections[0]);assert.throws(()=>oauthConfiguration({...settings,MCP_OAUTH_SUBJECT_GRANTS:JSON.stringify(parsed)}));
 const legacy=oauthConfiguration({...settings,MCP_OAUTH_SUBJECT_GRANTS:undefined});assert.equal(scopeOAuthEnvironment(legacy,"owner",e),e);
});


test("issuer preflight distinguishes CIMD, DCR, callback and missing capability evidence without credentials",async()=>{
 const {checkIssuer}=await import("../editions/mcp/src/issuer-preflight");
 const meta={issuer:config.issuer,authorization_endpoint:config.issuer+"/authorize",token_endpoint:config.issuer+"/token",introspection_endpoint:config.introspectionEndpoint,code_challenge_methods_supported:["S256"],response_types_supported:["code"],client_id_metadata_document_supported:true};
 const check=(patch:Record<string,unknown>)=>checkIssuer(config.issuer,config.introspectionEndpoint,async(_url,init)=>{
  assert.equal(new Headers(init?.headers).has("authorization"),false);
  return Response.json({...meta,...patch});
 });
 const unsupported=await check({token_endpoint_auth_methods_supported:["client_secret_basic"]});
 assert.deepEqual(unsupported.chatgpt_registration_candidates,[]);
 assert.ok(unsupported.review_required.includes("no_advertised_chatgpt_cimd_auth_method"));
 assert.ok(unsupported.review_required.includes("compatible_registration_not_established"));
 const modern=await check({token_endpoint_auth_methods_supported:["private_key_jwt","none"],authorization_response_iss_parameter_supported:true,scopes_supported:["ci:read"]});
 assert.deepEqual(modern.chatgpt_registration_candidates,["cimd"]);
 assert.equal(modern.callback_mode_candidate,"stable_issuer_identification");
 assert.deepEqual(modern.review_required,[]);
 assert.equal(modern.chatgpt_connection_verified,false);
 const dcr=await check({registration_endpoint:config.issuer+"/register",token_endpoint_auth_methods_supported:["client_secret_basic"]});
 assert.deepEqual(dcr.chatgpt_registration_candidates,["dcr"]);
 assert.equal(dcr.manual_registration_verified,false);
 const missing=await check({});assert.deepEqual(missing.chatgpt_registration_candidates,[]);assert.ok(missing.review_required.includes("token_endpoint_auth_methods_not_advertised"));
});
