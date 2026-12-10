// Offline request producer; no credentials, network, publishing, or build dispatch.
import {openSync, fstatSync, readSync, closeSync} from "node:fs";
import {prepareRelayRequest,prepareSessionRelayRequest} from "./configured-relay.mjs";
function boundedFile(path,max){
 const fd=openSync(path,"r");
 try{
  const st=fstatSync(fd);
  if(!st.isFile()||st.size>max)throw Error("file_limit");
  const buf=Buffer.alloc(max+1);let n=0;
  while(n<buf.length){const count=readSync(fd,buf,n,buf.length-n,null);if(!count)break;n+=count;}
  if(n>max)throw Error("file_limit");
  return new TextDecoder("utf-8",{fatal:true}).decode(buf.subarray(0,n));
 }finally{closeSync(fd);}
}
try{
 const args=process.argv.slice(2),now=Date.now();
 let request;
 if(args.length===5&&args[0]==="--session"){
  const [,policy,session,selection,receipt]=args;
  request=await prepareSessionRelayRequest(boundedFile(policy,65536),boundedFile(session,8192),boundedFile(selection,4096),boundedFile(receipt,65536),now);
 }else if(args.length===3){
  const [policy,intent,receipt]=args;
  request=await prepareRelayRequest(boundedFile(policy,65536),boundedFile(intent,4096),boundedFile(receipt,65536),now);
 }else throw Error("usage");
 process.stdout.write(JSON.stringify(request,null,2)+"\n");
}catch{
 process.stderr.write("Relay request not prepared. Check explicit identity, policy, terminal receipt and expiry.\n");
 process.exitCode=1;
}
