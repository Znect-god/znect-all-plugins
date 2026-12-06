// Real Node CLI sockets/TLS and exact staged package, against isolated actual Public Worker.
// No external network, provider credential, deployment or new product route.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,rmSync,mkdtempSync} from "node:fs";
import {join,dirname,resolve} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
const [bundleArg,receiptArg]=process.argv.slice(2);assert(bundleArg&&receiptArg);
const bundle=resolve(bundleArg),receipt=resolve(receiptArg),root=dirname(fileURLToPath(import.meta.url)),product=resolve(root,"../..");
const fixture=readFileSync(join(root,"streamguard-final-auth-workerd.mjs"));
assert.equal(createHash("sha1").update("blob "+fixture.length+"\0").update(fixture).digest("hex"),"3fa9aab984190e848efa7eab55ca1b4835bb8318");
const scratch=mkdtempSync(join(tmpdir(),"cibridge-cli-https-")),packageRoot=join(scratch,"product"),generated=join(root,"direct-clients-https-generated-"+process.pid+".mjs");
try{
 execFileSync(process.execPath,[join(product,"scripts/stage-product.mjs"),packageRoot],{stdio:"pipe"});
 execFileSync(process.execPath,[join(product,"scripts/verify-product.mjs"),packageRoot,process.env.GITHUB_SHA].filter(Boolean),{stdio:"pipe"});
 let s=fixture.toString("utf8");const replace=(a,b)=>{assert.equal(s.split(a).length,2,"pinned fixture transformation");s=s.replace(a,b);};
 replace("import miniflare from 'miniflare';","import miniflare from 'miniflare';\nimport {createServer} from 'node:https';\nimport {spawn,execFileSync} from 'node:child_process';\nimport {once} from 'node:events';\nimport {pipeline} from 'node:stream/promises';\nimport {Readable} from 'node:stream';\nimport {existsSync,readdirSync,statSync} from 'node:fs';");
 replace("const [baselineArg,candidateArg,receipt]=process.argv.slice(2);\nassert(baselineArg&&candidateArg&&receipt);","const [baselineArg,receipt,packageRoot]=process.argv.slice(2);\nassert(baselineArg&&receipt&&packageRoot);");
 replace("const bundles=[resolve(baselineArg),resolve(candidateArg)],bundleHashes=bundles.map(p=>sha(readFileSync(p)));\nassert.notEqual(...bundleHashes);","const bundles=[resolve(baselineArg)],bundleHashes=bundles.map(p=>sha(readFileSync(p)));");
 replace("const log=marker+'\\nprogress '+cc+'\\nwarning: '+gh+'\\nlast\\n';","const log=marker+'\\nprogress token='+cc+'\\nwarning: token='+gh+'\\nlast\\n';const artifactBytes=Buffer.from(Array.from({length:64},(_,i)=>(i*31)%256)),artifactDigest=sha(artifactBytes),artifactPath='reports/build.bin';");
 replace("const logResponse=async()=>{","const logResponse=async known=>{");
 replace("return new FixtureResponse(log,{headers:{'content-type':'text/plain'}});","return new FixtureResponse(log+'configured fixture value '+known+'\\n'+('fixture ordinary output 🌍\\n').repeat(20),{headers:{'content-type':'text/plain'}});");
 replace("if(p==='/api/v3/jobs/'+jobId+'/stdout')return await logResponse();",
 "if(p==='/api/v3/jobs/'+jobId+'/stdout')return await logResponse(cc);\n"+
 "     if(p==='/api/v3/jobs/'+jobId+'/artifacts')return json({data:[{id:uuid(4),attributes:{path:artifactPath,execution:0,size:artifactBytes.length,url:'https://fixture-artifacts.s3.amazonaws.com/build.bin?X-Amz-Signature=fixture-signature'}}],page:{next:null}});");
 replace("if(suffix==='/actions/jobs/200')return json(job);",
 "if(suffix==='/actions/jobs/200')return json(job);\n"+
 "     if(suffix==='/actions/runs/100')return json(run);\n"+
 "     if(suffix==='/actions/artifacts/456')return json({id:456,workflow_run:{id:100,repository_id:123},expired:false,size_in_bytes:artifactBytes.length,digest:'sha256:'+artifactDigest});\n"+
 "     if(suffix==='/actions/artifacts/456/zip')return new FixtureResponse(null,{status:302,headers:{location:'https://productionresultssa1.blob.core.windows.net/artifacts/build.zip?sig=fixture-signature'}});");
 replace("assert.equal(request.headers.get('cookie'),null);return await logResponse();","assert.equal(request.headers.get('cookie'),null);return await logResponse(gh);");
 replace("if(u.origin==='https://productionresultssa1.blob.core.windows.net'){",
 "if(u.origin==='https://fixture-artifacts.s3.amazonaws.com'||(u.origin==='https://productionresultssa1.blob.core.windows.net'&&p==='/artifacts/build.zip')){\n"+
 "     assert.equal(request.headers.get('authorization'),null);assert.equal(request.headers.get('cookie'),null);assert.equal(request.headers.get('circle-token'),null);\n"+
 "     assert.equal(p,u.origin==='https://fixture-artifacts.s3.amazonaws.com'?'/build.bin':'/artifacts/build.zip');\n"+
 "     return new FixtureResponse(artifactBytes,{headers:{'content-type':'application/octet-stream','content-length':String(artifactBytes.length)}});\n"+
 "   }\n   if(u.origin==='https://productionresultssa1.blob.core.windows.net'){");
 replace("PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED:'true'","PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED:'true',PUBLIC_ARTIFACT_DOWNLOADS:'true',PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS:'true'");
 const pos=s.indexOf("const rows=[];");assert(pos>0&&s.split("const rows=[];").length===2);
 s=s.slice(0,pos)+[
 "const rows=[],state={session:null,calls:0,mode:'normal',trigger:2,errors:[],atRevoke:null};",
 "const key=join(dir,'tls.key'),cert=join(dir,'tls.crt');",
 "let server,loopback;",
 "const result={kind:'direct-clients-https-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHashes,rows,external_network:false,hosted_verified:false,transport:'real Node HTTPS loopback to isolated Worker via fixed-origin fixture adapter',limitations:'Generated fixture CA and synthetic provider; no actual external AI/host/provider, cloud billing, or upstream cancellation proof.'};",
 "function scopeFor(s,binary){const q=new URL(s.logPath,origin).searchParams;return {provider:s.github?'github-actions':'circleci',projectId:q.get('project_id'),connectionId:q.get('connection_id'),...(binary?(s.github?{runId:100,artifactId:456}:{jobId,artifactPath,execution:0}):(s.github?{jobId:'gha-job:100:2:200',repositoryId:123}:{jobId,step:1,execution:0,stream:'stdout'}))};}",
 "function paths(s){return [new URL(s.logPath,origin).pathname,...(s.github?['/api/v1/github-actions/artifacts/gha-artifact:100:456/descriptor','/api/v1/github-actions/artifacts/gha-artifact:100:456/download']:['/api/v1/bridge','/api/v1/jobs/'+jobId+'/artifacts','/api/v1/jobs/'+jobId+'/artifact-download'])];}",
 "function resetSocket(a,s,mode='normal',trigger=2){reset(a);Object.assign(state,{session:s,calls:0,mode,trigger,errors:[],atRevoke:null});}",
 "async function cli(s,binary,name,{trusted=true}={}){",
 " const runDir=join(dir,name);mkdirSync(runDir);const config=join(runDir,'config.json'),out=join(runDir,'result.bin');",
 " const options={origin:loopback,scope:scopeFor(s,binary),...(binary?{maxBytes:1024,...(!s.github?{expectedSha256:artifactDigest}:{})}:{maxChars:256,maxPages:16}),deadlineMs:15000};",
 " writeFileSync(config,JSON.stringify(options),{flag:'wx',mode:0o600});",
 " const script=join(packageRoot,s.github?'standard':'', 'scripts',binary?'artifact-client.mjs':'observed-log-client.mjs');",
 " const env={PATH:process.env.PATH??'',HOME:dir,ZNECT_WEB_TOKEN:s.token,...(trusted?{NODE_EXTRA_CA_CERTS:cert}:{})};",
 " const child=spawn(process.execPath,[script,config,out],{cwd:runDir,env,stdio:['ignore','pipe','pipe']});",
 " const buffers=[[],[]],sizes=[0,0];let overflow=false;for(const [i,stream] of [child.stdout,child.stderr].entries())stream.on('data',x=>{sizes[i]+=x.length;if(sizes[i]>8192){overflow=true;child.kill('SIGKILL');}else buffers[i].push(x);});",
 " const timer=setTimeout(()=>child.kill('SIGKILL'),25000);let status,signal;try{[status,signal]=await once(child,'close');}finally{clearTimeout(timer);}",
 " assert(!overflow&&!signal&&(status===0||status===1));",
 " const stdout=Buffer.concat(buffers[0]).toString(),stderr=Buffer.concat(buffers[1]).toString();for(const secret of [s.token,cc,gh,'fixture-signature'])assert(!stdout.includes(secret)&&!stderr.includes(secret));",
 " assert.equal(status===0?stderr:stdout,'');const meta=JSON.parse(status===0?stdout:stderr);",
 " assert.deepEqual(readdirSync(runDir).sort(),status===0?['config.json','result.bin']:['config.json']);",
 " if(status===0)assert.equal(statSync(out).mode&0o777,0o600);else assert(!existsSync(out));",
 " return {status,meta,output:status===0?readFileSync(out):null};",
 "}",
 "try{const a=await launch(0);",
 " execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-sha256','-nodes','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'pipe'});",
 " server=createServer({key:readFileSync(key),cert:readFileSync(cert)},async(req,res)=>{try{",
 "  const s=state.session,u=new URL(req.url,origin);assert(s&&req.method==='GET'&&u.origin===origin&&paths(s).includes(u.pathname));assert.equal(req.headers.authorization,'Bearer '+s.token);assert(!req.url.includes(s.token));assert.equal(req.headers.cookie,undefined);",
 "  const n=++state.calls;if(state.mode==='revoke'&&n===state.trigger){state.atRevoke=a.calls.length;await revoke(a,s);}if(state.mode==='cut'&&n>=state.trigger){req.socket.destroy();return;}",
 "  const r=await a.mf.dispatchFetch(origin+u.pathname+u.search,{method:'GET',headers:{authorization:req.headers.authorization,accept:req.headers.accept??'*/*','cf-connecting-ip':'192.0.2.91'}});",
 "  const headers={connection:'close'};for(const k of ['content-type','content-length','content-range','content-encoding','retry-after','x-znect-artifact-size','etag','accept-ranges']){const v=r.headers.get(k);if(v!==null)headers[k]=v;}",
 "  res.writeHead(r.status,headers);if(!r.body){res.end();return;}await pipeline(Readable.fromWeb(r.body),res);",
 " }catch(e){state.errors.push(e?.name??'Error');res.destroy();}});",
 " server.listen(0,'127.0.0.1');await once(server,'listening');loopback='https://127.0.0.1:'+server.address().port;",
 " for(const kind of ['circleci-saved','github-temporary']){",
 "  const s=await session(a,kind);resetSocket(a,s);const ref=await a.call(s.logPath,{token:s.token});assert.equal(ref.status,200);const envelope=await ref.json(),expected=s.github?envelope.result:envelope;assert(expected.observed_end_reached&&expected.output.includes(marker));",
 "  for(const secret of [s.token,cc,gh])assert(!expected.output.includes(secret));",
 "  resetSocket(a,s);const log=await cli(s,false,kind+'-log');assert.equal(log.status,0);assert.equal(log.output.toString(),expected.output);assert.equal(log.meta.snapshot,expected.snapshot);assert.equal(log.meta.provider_full_log_verified,false);assert.equal(state.calls,3);assert.equal(a.calls.length,s.github?15:9);assert.deepEqual(state.errors,[]);assert.deepEqual(a.rejections,[]);rows.push({kind,scenario:'trusted_https_log',requests:state.calls,sha256:sha(log.output),pages:log.meta.pages});",
 "  resetSocket(a,s);const bin=await cli(s,true,kind+'-binary');assert.equal(bin.status,0);assert.deepEqual(bin.output,artifactBytes);assert.equal(bin.meta.sha256,artifactDigest);assert.equal(bin.meta.digest_verified,true);assert.equal(state.calls,s.github?2:3);assert.deepEqual(state.errors,[]);assert.deepEqual(a.rejections,[]);rows.push({kind,scenario:'trusted_https_binary',requests:state.calls,sha256:bin.meta.sha256,bytes:bin.meta.bytes});",
 "  resetSocket(a,s);const tls=await cli(s,false,kind+'-untrusted',{trusted:false});assert.equal(tls.status,1);assert.equal(tls.meta.error,'network_or_tls_failure');assert.equal(state.calls,0);assert.equal(a.calls.length,0);assert.deepEqual(state.errors,[]);rows.push({kind,scenario:'untrusted_ca',requests:0,published:false,error_code:tls.meta.error});",
 "  resetSocket(a,s,'cut');const cut=await cli(s,false,kind+'-cut');assert.equal(cut.status,1);assert.equal(cut.meta.error,'network_or_tls_failure');assert(state.calls>=2&&state.calls<=3);assert.equal(a.calls.length,s.github?5:3);assert.deepEqual(state.errors,[]);rows.push({kind,scenario:'socket_cut_after_page',requests:state.calls,published:false,error_code:cut.meta.error});",
 "  resetSocket(a,s,'revoke');const revoked=await cli(s,false,kind+'-revoke');assert.equal(revoked.status,1);assert.equal(revoked.meta.error,'access_denied');assert.equal(state.calls,2);assert.equal(a.calls.length,state.atRevoke);assert.deepEqual(state.errors,[]);assert.deepEqual(a.rejections,[]);rows.push({kind,scenario:'revoked_between_pages',requests:2,published:false,provider_calls_after_revocation:0});",
 " }",
 " for(const kind of ['circleci-saved','github-temporary']){",
 "  const s=await session(a,kind),trigger=s.github?2:3;",
 "  resetSocket(a,s,'cut',trigger);const cut=await cli(s,true,kind+'-binary-cut');assert.equal(cut.status,1);assert.equal(cut.meta.error,'network_or_tls_failure');assert(state.calls>=trigger&&state.calls<=trigger+1);assert(!a.calls.some(x=>x.startsWith('https://fixture-artifacts.s3.amazonaws.com')||x.startsWith('https://productionresultssa1.blob.core.windows.net')));assert.deepEqual(state.errors,[]);assert.deepEqual(a.rejections,[]);rows.push({kind,scenario:'socket_cut_before_binary',requests:state.calls,published:false,error_code:cut.meta.error});",
 "  resetSocket(a,s,'revoke',trigger);const denied=await cli(s,true,kind+'-binary-revoke');assert.equal(denied.status,1);assert.equal(denied.meta.error,'access_denied');assert.equal(state.calls,trigger);assert.equal(a.calls.length,state.atRevoke);assert.deepEqual(state.errors,[]);assert.deepEqual(a.rejections,[]);rows.push({kind,scenario:'revoked_before_binary',requests:state.calls,published:false,provider_calls_after_revocation:0});",
 " }",
 " assert.equal(rows.length,14);result.passed=true;writeFileSync(receipt,JSON.stringify(result,null,2)+'\\n',{flag:'wx'});console.log(JSON.stringify(result));",
 "}catch(e){result.passed=false;result.failed_after_rows=rows.length;result.error_class=e?.name==='AssertionError'?'assertion':'execution';writeFileSync(receipt,JSON.stringify(result,null,2)+'\\n',{flag:'wx'});console.log(JSON.stringify(result));throw Error('direct CLI HTTPS fixture failed after '+rows.length+' rows');}",
 "finally{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}for(const a of active){a.providerGate.resolve();a.verifyGate.resolve();a.abortGate.resolve();}await Promise.allSettled(active.map(a=>a.mf.dispose()));rmSync(dir,{recursive:true,force:true});}",
 ""
 ].join("\n");
 writeFileSync(generated,s,{flag:"wx"});execFileSync(process.execPath,["--check",generated],{stdio:"pipe"});
 process.stdout.write(execFileSync(process.execPath,[generated,bundle,receipt,packageRoot],{encoding:"utf8",timeout:180000,maxBuffer:2*1024*1024}));
}finally{rmSync(generated,{force:true});rmSync(scratch,{recursive:true,force:true});}
