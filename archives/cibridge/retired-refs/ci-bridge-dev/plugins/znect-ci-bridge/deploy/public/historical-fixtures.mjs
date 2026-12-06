// Read-only bounded historical candidate selection. No provider writes, no raw IDs or tokens in output.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(ok,code)=>{if(!ok)throw Error(code);};
const slugRE=/^(?:gh|github|circleci)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const validSlug=v=>typeof v==="string"&&slugRE.test(v)&&!v.split("/").some(x=>x==="."||x==="..");
const normalize=v=>v.toLowerCase().replace(/^github\//,"gh/");
export async function collectHistory(projectId,get){
 need(uuid.test(projectId||""),"history_project_invalid");
 const rows=[],ids=new Set(),cursors=new Set();let cursor=null;
 for(let page=0;page<5;page++){
  const query=new URLSearchParams({"filter[project_id]":projectId,"page[limit]":"20"});
  if(cursor!==null)query.set("page[cursor]",cursor);
  const data=await get("/api/v3/runs?"+query);
  need(Array.isArray(data?.data)&&data.data.length<=20,"history_page_invalid");
  for(const item of data.data){
   need(uuid.test(item?.id||"")&&item.references?.project?.id===projectId&&!ids.has(item.id),"history_identity_invalid");
   ids.add(item.id);const a=item.attributes;
   if(a?.phase==="ended"&&["failed","succeeded","success"].includes(a.current_outcome))rows.push({id:item.id,status:a.current_outcome==="succeeded"?"success":a.current_outcome});
  }
  if(rows.filter(r=>r.status==="failed").length>=3&&rows.filter(r=>r.status==="success").length>=3)break;
  if(!data.page||!Object.hasOwn(data.page,"next")||data.page.next===null)break;
  cursor=data.page.next;need(typeof cursor==="string"&&cursor.length>0&&cursor.length<=4096&&!cursors.has(cursor),"history_cursor_invalid");cursors.add(cursor);
 }
 need(rows.some(x=>x.status==="failed")&&rows.some(x=>x.status==="success"),"historical_run_fixture_missing");
 return rows;
}
export async function readHistoricalRuns(c,token,fetcher=fetch){
 need(typeof token==="string"&&token.length>0&&token!==c.web&&token!==c.mcp,"history_provider_key_missing");
 const scope=c.select(await c.call("/api/v1/projects",c.web));
 const correlation=await c.call("/api/v1/event-correlations?"+new URLSearchParams({...scope,event_limit:"1",run_limit:"1"}),c.web);
 const slug=correlation?.connection?.project_slug;
 need(validSlug(slug),"history_scope_unverified");
 const get=async(path,v2=false)=>{
  // Caller supplies only a fixed project lookup or scoped run query.
  need(path.startsWith("/api/v2/project/")||path.startsWith("/api/v3/runs?"),"history_path_denied");
  let response;try{response=await fetcher("https://circleci.com"+path,{method:"GET",headers:{...(v2?{"Circle-Token":token}:{Authorization:"Bearer "+token}),Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});}catch{throw Error("history_provider_unavailable");}
  if(!response.ok){await response.body?.cancel();throw Error("history_http_"+response.status);}
  const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.length;need(size<=1000000,"history_response_limit");chunks.push(chunk);}
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("history_response_invalid");}
 };
 const project=await get("/api/v2/project/"+slug.split("/").map(encodeURIComponent).join("/"),true);
 need(uuid.test(project?.id||"")&&validSlug(project.slug)&&normalize(project.slug)===normalize(slug),"history_project_mismatch");
 return collectHistory(project.id,get);
}
