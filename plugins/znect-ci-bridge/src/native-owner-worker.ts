// Explicit owner Combined entry for the existing original Worker. No new
// public endpoint, Worker, secret or namespace. Standalone Combined continues
// to use index.ts and does not need the optional internal service.
import {WorkerEntrypoint} from "cloudflare:workers";
import combined from "./index";
import {nativeOwnerRead} from "./native-service";
import {ownerArtifactEnvironment,ownerLogExportEnvironment} from "./owner-artifact-admission";
export * from "./index";
export default {...combined,async fetch(request:Request,env:Env,ctx:ExecutionContext):Promise<Response>{
 const binary=await ownerArtifactEnvironment(request,env,ctx);
 return combined.fetch(request,await ownerLogExportEnvironment(request,binary,ctx),ctx);
}};
type Env=Parameters<typeof combined.fetch>[1];
export class ZnectNativeReadV2 extends WorkerEntrypoint<Env>{
 async readNativeV2(request:Request):Promise<Response>{
  return nativeOwnerRead(request,verified=>combined.fetch(verified,this.env,this.ctx));
 }
 async fetch(_request:Request):Promise<Response>{
  return new Response(null,{status:404,headers:{"cache-control":"no-store"}});
 }
}
