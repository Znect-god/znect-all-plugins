// E8 isolated correction of inconsistent CircleCI slug identity.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,cpSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const [root,target]=process.argv.slice(2).map(p=>resolve(p));assert(root&&target&&!existsSync(target)&&!target.startsWith(root+'/')&&root!==target);
const pins={'src/events.ts':'a1f263d68b67c2a05815e8f16ab5a473f75ff0ce','src/registry.ts':'29fdc36d38678fccea78340dbbe25d882d16c5d1','src/read-api.ts':'ea4cdfc5b05f186c13ca7c8223a08e9130871e65','src/standard.ts':'c3a7f9a90cd7a964f7752204a7ee3e147f586080'};
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'),sha=s=>createHash('sha256').update(s).digest('hex');
for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(root,p))),h,p);
mkdirSync(target,{recursive:true});
for(const d of ['src','scripts','test'])if(existsSync(join(root,d)))cpSync(join(root,d),join(target,d),{recursive:true});
for(const f of ['package.json','package-lock.json','tsconfig.json','wrangler.toml','wrangler.standard.toml','vitest.config.ts'])if(existsSync(join(root,f)))cpSync(join(root,f),join(target,f));
const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const changed={},patch=(p,fn)=>{const f=join(target,p),s=fn(readFileSync(f,'utf8'));writeFileSync(f,s);changed[p]=sha(s);};
patch('src/registry.ts',s=>replace(s,'function isRecord(value: unknown): value is Record<string, unknown> {',[
'// Resolve only an unambiguous registered identity, preserving configured spelling.',
'export function registeredCircleCiSlug(value:unknown,allowed:ReadonlySet<string>):string|undefined {',
'  if(typeof value!=="string"||!isCircleCiProjectSlug(value))return undefined;',
'  let match:string|undefined;',
'  for(const slug of allowed)if(sameCircleCiProjectSlug(slug,value)){',
'    if(match!==undefined)return undefined;',
'    match=slug;',
'  }',
'  return match;',
'}',
'',
'function isRecord(value: unknown): value is Record<string, unknown> {'
].join('\n')));
patch('src/events.ts',s=>{
 s=replace(s,'import { isCircleCiProjectSlug, loadProjectRegistry } from "./registry";','import { isCircleCiProjectSlug, loadProjectRegistry, registeredCircleCiSlug } from "./registry";');
 return replace(s,'  const projectSlug = safeString(project.slug, 256);\n  if (!projectSlug || !isCircleCiProjectSlug(projectSlug) || !acceptedProjectSlugs.has(projectSlug)) return null;','  const projectSlug = registeredCircleCiSlug(project.slug, acceptedProjectSlugs);\n  if (!projectSlug) return null;');
});
patch('src/read-api.ts',s=>{
 s=replace(s,'readConfigText, selectProjectConnection } from "./registry";','readConfigText, selectProjectConnection, registeredCircleCiSlug } from "./registry";');
 s=replace(s,'    const event = item as Record<string, unknown>;\n    if (Object.keys(event)','    const event = item as Record<string, unknown>;\n    const registeredSlug=registeredCircleCiSlug(event.project_slug,acceptedProjectSlugs);\n    if (Object.keys(event)');
 s=replace(s,'        !acceptedProjectSlugs.has(event.project_slug) ||','        registeredSlug===undefined ||');
 return replace(s,'    parsedCursors.push(cursor);','    parsedCursors.push(cursor);\n    // Read projection only: retain SQLite row, event ID and cursor unchanged.\n    event.project_slug=registeredSlug;');
});
for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(root,p))),h,p);
console.log(JSON.stringify({kind:'e8-event-slug-prepare',pins,changed,temporary_copy:true,product_unchanged:true,deploy:false}));
