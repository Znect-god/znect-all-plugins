import {describe,it,expect} from "vitest";
import {runInNewContext} from "node:vm";
import {webcrypto} from "node:crypto";
import {CONNECTION_FILE_CORE,connectionFilePanel} from "../src/connection-files";
const core=runInNewContext(CONNECTION_FILE_CORE+"\nconnectionFileCore()",{crypto:webcrypto,TextEncoder,TextDecoder,URL,btoa,atob,Uint8Array});
const origin="https://bridge.example",mode="web",token="fixture-token-123456",password="correct long password";
const config={version:1,kind:"znect-connection",origin,mode,language:"ru",theme:"dark",project_id:"my-project",connection_id:"circleci"};
describe("portable browser connection files",()=>{
 it("validates only exact local metadata without credentials",()=>{
  expect(core.config(config,origin,mode)).toEqual(config);
  for(const x of [{...config,token},{...config,origin:"https://other.example"},{...config,mode:"mcp"},{...config,project_id:"../bad"},{...config,language:"xx"}])expect(()=>core.config(x,origin,mode)).toThrow();
  expect(connectionFilePanel("web")).toContain("connection-access-import");
 });
 it("encrypts access with unique salt/IV and rejects wrong password, mode, origin, tampering",async()=>{
  const a=await core.seal(config,token,password,origin,mode),b=await core.seal(config,token,password,origin,mode);
  expect(a.salt).not.toBe(b.salt);expect(a.iv).not.toBe(b.iv);expect(JSON.stringify(a)).not.toContain(token);
  expect(await core.open(a,password,origin,mode)).toEqual({config,token});
  await expect(core.open(a,"wrong long password",origin,mode)).rejects.toThrow();
  await expect(core.open(a,password,origin,"mcp")).rejects.toThrow();
  await expect(core.open(a,password,"https://other.example",mode)).rejects.toThrow();
  await expect(core.open({...a,data:b.data},password,origin,mode)).rejects.toThrow();
  await expect(core.seal(config,token,"short",origin,mode)).rejects.toThrow();
 },20000);
});
