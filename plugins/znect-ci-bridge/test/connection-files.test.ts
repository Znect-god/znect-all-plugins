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

 describe("mode-bound configuration compatibility",()=>{
  it("uses one explicit import action for both modes",()=>{for(const mode of ["web","mcp"] as const){const html=connectionFilePanel(mode);expect(html).toContain("Export settings only (no token)");expect(html).toContain("Save encrypted connection (with key)");expect(html).toContain("Import file / restore access");expect(html).not.toContain('id="connection-file-import"');}});
  it("restores MCP format and rejects Web replay",async()=>{const c={...config,mode:"mcp"},t="circleci-mcp:"+"e".repeat(40),value=await core.seal(c,t,password,origin,"mcp");expect(JSON.stringify(value)).not.toContain(t);expect(await core.open(value,password,origin,"mcp")).toEqual({config:c,token:t});await expect(core.open(value,password,origin,"web")).rejects.toThrow();},20000);
 });

it("round-trips Necromantis settings and encrypted access while preserving older preferences",async()=>{
 for(const theme of ["auto","light","dark","angelus","daimon","necromantis"]){const c={...config,theme};expect(core.config(c,origin,mode)).toEqual(c);}
 const c={...config,theme:"necromantis"},sealed=await core.seal(c,token,password,origin,mode);
 expect(await core.open(sealed,password,origin,mode)).toEqual({config:c,token});
 expect(()=>core.config({...c,theme:"arbitrary"},origin,mode)).toThrow();
 expect(JSON.stringify(sealed)).not.toContain(token);
},20000);
