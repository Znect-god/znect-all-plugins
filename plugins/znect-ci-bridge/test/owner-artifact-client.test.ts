// Direct client/server contract regression: real catalog projection, not a
// hand-authored snapshot. No live credentials or provider requests.
import {describe,it,expect} from "vitest";
import {createHash} from "node:crypto";
import {projectArtifactCatalog} from "../src/artifact-catalog";
import {bridgeInfo,artifactDownloadInfo} from "../src/bridge-info";
import {collectArtifact} from "../scripts/artifact-client.mjs";
const scope={projectId:"example-project",connectionId:"example-circleci"},jobId="123e4567-e89b-42d3-a456-426614174030",origin="https://owner.example.invalid",token="synthetic-artifact-client-token";
const hash=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
const binary=new Uint8Array([0,255,1,128,42,10,13,91]);
const rows=()=>Array.from({length:82},(_,i)=>({id:"art-"+i,path:"build/file-"+String(i).padStart(3,"0")+".bin",execution:0,size:binary.length}));
// The selected path is present in two parallel executions (both unambiguous).
function fixture(mode="ok"){
 const initial=rows();initial.push({...initial[81],id:"parallel-execution",execution:1});
 const inv={items:initial,paginationVerified:true};
 const report=projectArtifactCatalog(inv,scope,jobId,{offset:0,limit:40},{},false);
 const actualDescriptor=projectArtifactCatalog(inv,scope,jobId,{offset:0,limit:40},{},true);
 expect(report.artifact_catalog.snapshot).not.toBe(actualDescriptor.artifact_catalog.snapshot);
 const selected=initial[82],writes:Uint8Array[]=[],calls:string[]=[],snapshots:string[]=[];
 let commits=0,aborts=0,binaryReads=0;
 const provider=mode==="changed_rows"?{...inv,items:initial.map(a=>a.id==="art-1"?{...a,id:"other-id"}:a)}:mode==="ambiguous"?{...inv,items:[...initial,{...selected,id:"duplicate-exact-coordinate"}]}:inv;
 const fetcher=async(raw:string,o:RequestInit)=>{
  const u=new URL(raw);expect(u.origin).toBe(origin);expect(o.method).toBe("GET");expect(o.redirect).toBe("error");expect(new Headers(o.headers).get("authorization")).toBe("Bearer "+token);calls.push(u.pathname);
  if(u.pathname==="/api/v1/bridge")return Response.json({...bridgeInfo("standard","worker-rest",true),artifact_download:artifactDownloadInfo(3000000000,false)});
  expect(u.searchParams.get("project_id")).toBe(scope.projectId);expect(u.searchParams.get("connection_id")).toBe(scope.connectionId);
  if(u.pathname.endsWith("/artifacts")){
   expect(u.pathname).toBe("/api/v1/jobs/"+jobId+"/artifacts");expect(u.searchParams.get("download_info")).toBe("descriptor-v1");
   const offset=Number(u.searchParams.get("catalog_offset")),snapshot=u.searchParams.get("catalog_snapshot")??undefined;
   if(offset)expect(snapshot).toBe(snapshots[0]);
   // Use actual projection for each page, including its continuation check.
   const p=projectArtifactCatalog(provider,scope,jobId,{offset,limit:40,snapshot},{},true);
   if(mode==="report_mode")p.artifact_catalog.snapshot=report.artifact_catalog.snapshot;
   if(mode==="forged_candidate"&&offset===80)p.artifact_transfer!.candidates.pop();
   snapshots.push(p.artifact_catalog.snapshot);
   return Response.json({job_id:jobId,project_id:scope.projectId,connection_id:scope.connectionId,read_only:true,data_trust:"untrusted_ci_output",...p});
  }
  expect(u.pathname).toBe("/api/v1/jobs/"+jobId+"/artifact-download");expect(u.searchParams.get("artifact_path")).toBe(selected.path);expect(u.searchParams.get("execution")).toBe("1");binaryReads++;
  return new Response(binary,{headers:{"content-type":"application/octet-stream","content-length":String(binary.length),"x-znect-artifact-size":String(binary.length)}});
 };
 const run=()=>collectArtifact({origin,scope:{provider:"circleci",...scope,jobId,artifactPath:selected.path,execution:1},token,fetcher,expectedSha256:hash(binary),expectedCircleCiCatalog:{artifact_id:selected.id,size_bytes:binary.length,snapshot:report.artifact_catalog.snapshot},sink:{write(b:Uint8Array){writes.push(b.slice());},commit(){commits++;},abort(){aborts++;}}});
 return {run,writes,calls,snapshots,report,get commits(){return commits;},get aborts(){return aborts;},get binaryReads(){return binaryReads;}};
}
describe("independently pinned report and descriptor catalog domains",()=>{
 it("verifies actual server snapshots across three pages and returns exact binary from selected parallel execution",async()=>{
  const f=fixture(),r=await f.run();
  expect(f.snapshots).toHaveLength(3);expect(new Set(f.snapshots).size).toBe(1);
  expect(f.commits).toBe(1);expect(f.aborts).toBe(0);expect(f.binaryReads).toBe(1);
  expect(f.writes).toEqual([binary]);expect(r.sha256).toBe(hash(binary));expect(r.catalog_snapshot).toBe(f.report.artifact_catalog.snapshot);
 });
 for(const mode of ["changed_rows","report_mode","forged_candidate","ambiguous"])it("rejects "+mode+" before binary access",async()=>{
  const f=fixture(mode);await expect(f.run()).rejects.toThrow();
  expect(f.binaryReads).toBe(0);expect(f.commits).toBe(0);expect(f.aborts).toBe(1);expect(f.writes).toEqual([]);
 });
});
