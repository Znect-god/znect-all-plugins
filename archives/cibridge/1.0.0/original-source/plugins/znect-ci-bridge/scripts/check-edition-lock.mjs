import { readFileSync } from "node:fs";
const [edition, filename] = process.argv.slice(2);
if (!["standard","mcp"].includes(edition) || !filename) throw new Error("Usage: check-edition-lock.mjs standard|mcp path/to/package-lock.json");
const lock=JSON.parse(readFileSync(filename,"utf8"));
if(lock.lockfileVersion!==3 || !lock.packages?.[""]) throw new Error("Expected npm v3 lock");
const forbidden=edition==="standard"?/(?:^|\/)node_modules\/(?:@modelcontextprotocol\/[^/]+|agents)(?:\/|$)/:/(?:^|\/)node_modules\/(?:@cloudflare\/[^/]+|wrangler|workerd|miniflare|agents)(?:\/|$)/;
for(const path of Object.keys(lock.packages)) if(forbidden.test(path)) throw new Error("Forbidden dependency in "+edition+": "+path);
console.log(edition+" dependency isolation verified ("+(Object.keys(lock.packages).length-1)+" locked packages)");
