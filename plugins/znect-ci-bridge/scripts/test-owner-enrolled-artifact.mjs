// Portable physical SQLite/crypto fixture runner. Node 22.12 and 23.0–23.3
// still require the experimental SQLite flag; newer supported runtimes do
// not. This preserves the existing Standard Node >=22.12 contract.
// https://nodejs.org/api/sqlite.html
import {spawnSync} from "node:child_process";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
export function artifactTestArgs(version,file){
 const found=/^(\d+)\.(\d+)\.\d+$/.exec(version),major=Number(found?.[1]),minor=Number(found?.[2]);
 if(!Number.isSafeInteger(major)||!Number.isSafeInteger(minor)||major<22||(major===22&&minor<12)||typeof file!=="string"||!file)throw Error("owner_artifact_test_node_unsupported");
 return [...(major===22&&minor===12||major===23&&minor<4?["--experimental-sqlite"]:[]),"--test",file];
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const args=artifactTestArgs(process.versions.node,fileURLToPath(new URL("../test/owner-enrolled-artifact.node.mjs",import.meta.url)));
  const env={};for(const k of ["PATH","Path","SystemRoot","WINDIR","TEMP","TMP","TMPDIR","HOME","USERPROFILE","LANG","LC_ALL"])if(typeof process.env[k]==="string")env[k]=process.env[k];
  const r=spawnSync(process.execPath,args,{env,stdio:"inherit",timeout:120000});
  process.exitCode=r.status===0&&!r.error&&!r.signal?0:1;
 }catch{console.error("owner_artifact_test_runner_rejected");process.exitCode=1;}
}
