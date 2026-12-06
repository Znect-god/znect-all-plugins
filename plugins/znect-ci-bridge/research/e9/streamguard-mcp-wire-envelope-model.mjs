// Synthetic serialization model, not actual MCP SDK/SSE or provider output.
// Models distinct response shapes in src/index.ts, editions/mcp/src/server.ts and src/github-actions-mcp.ts.
// All fixtures generated locally; no secrets, no network. Run: node <this-file>.
function measureMcpWire(){
 const bytes=s=>{let n=0;for(const c of s){const p=c.codePointAt(0);n+=p<=0x7f?1:p<=0x7ff?2:p<=0xffff?3:4;}return n};
 const cases=[["ascii","a"],["cjk","漢"],["emoji","😀"],["quotes_and_backslash","\"\\"],["newline","a\n"]];
 const rows=[];
 for(const n of [30000,62000,64000])for(const [profile,pattern] of cases){
  const output=pattern.repeat(Math.floor(n/pattern.length))+(n%pattern.length?"a":"");
  const envelope={project_id:"fixture",connection_id:"fixture-circleci",job_id:"123e4567-e89b-42d3-a456-426614174003",read_only:true,data_trust:"untrusted_ci_output",log_view_version:2,output,next_offset:null,snapshot:"a".repeat(64),source_truncated:false};
  const pretty=JSON.stringify(envelope,null,2),compact=JSON.stringify(envelope),rpc=result=>JSON.stringify({jsonrpc:"2.0",id:1,result});
  const combined=rpc({content:[{type:"text",text:pretty}]}),standalone=rpc({content:[{type:"text",text:pretty}],structuredContent:envelope}),github=rpc({content:[{type:"text",text:compact}],structuredContent:envelope});
  if(JSON.parse(combined).result.content[0].text!==pretty||JSON.stringify(JSON.parse(standalone).result.structuredContent)!==compact||JSON.stringify(JSON.parse(github).result.structuredContent)!==compact)throw Error("roundtrip");
  rows.push({units:n,profile,pretty_units:pretty.length,pretty_utf8:bytes(pretty),compact_utf8:bytes(compact),combined_rpc_utf8:bytes(combined),standalone_rpc_utf8:bytes(standalone),compact_duplicated_rpc_utf8:bytes(github),within_circleci_85000_char_gate:pretty.length<=85000,within_github_120000_byte_gate:bytes(compact)<=120000});
 }
 return rows;
}
const rows=measureMcpWire();
console.log(JSON.stringify({kind:"mcp-jsonrpc-envelope-size-model",status:"RESEARCH",source_review_revision:"94a65c35b72202b416747be4c4483df7f2bad906",rows,limitations:"Synthetic minimal envelope, not exact provider output, SDK/SSE bytes, client limits or timing; no wider API or grant."},null,2));
