// Optional explicit product binding. A provider project/recipe repository is not a product.
const own=(o,k)=>Object.hasOwn(o,k);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const match=(v,re)=>typeof v==='string'&&re.test(v);
const id=/^[a-z0-9][a-z0-9-]{1,63}$(?![\s\S])/;
const repository=/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$(?![\s\S])/;
const ref=/^[A-Za-z0-9][A-Za-z0-9._/-]{0,254}$(?![\s\S])/;
const path=/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$(?![\s\S])/;
const sha=/^[a-f0-9]{40}$(?![\s\S])/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$(?![\s\S])/i;
const keys=['product_id','source_repository','source_ref','source_path','build_request_id'];
const receiptKeys=['requested_product_id','requested_source_repository','requested_source_ref','requested_source_path','product_binding_kind','requested_build_request_id'];
const validRepo=v=>match(v,repository)&&v.length<=200&&v.split('/').every(s=>s!=='.'&&s!=='..');
const validRef=v=>match(v,ref)&&!v.includes('..')&&!v.endsWith('.')&&v.split('/').every(s=>s&&!s.startsWith('.')&&!s.startsWith('-')&&!s.endsWith('.lock'));
const validProduct=p=>record(p)&&['id','repository','source_ref'].every(k=>own(p,k))&&Object.keys(p).every(k=>['id','repository','source_ref','source_path'].includes(k))&&match(p.id,id)&&validRepo(p.repository)&&validRef(p.source_ref)&&(!own(p,'source_path')||match(p.source_path,path));
const recipeBound=route=>own(route,'recipe_bindings');
const apiBound=route=>own(route,'api_bindings');
const sharedBound=route=>recipeBound(route)||apiBound(route);
export function validProductBinding(route){
 if(!record(route))return false;
 if(sharedBound(route)){
  // Exactly one shared route. Immutable one-shot and reviewed API recipes
  // cannot overlap by revision, even if they target the same report sink.
  if(own(route,'product')||!Array.isArray(route.branches)||route.branches.length!==1||
     !Array.isArray(route.branch_prefixes)||route.branch_prefixes.length!==0||
     !Array.isArray(route.targets))return false;
  for(const key of ['recipe_bindings','api_bindings'])if(own(route,key)&&(!Array.isArray(route[key])||route[key].length<1||route[key].length>200))return false;
  const seen=new Set();
  for(const entry of route.recipe_bindings??[]){
   if(!record(entry)||Object.keys(entry).length!==4||!['recipe_sha','source_sha','target','product'].every(k=>own(entry,k))||
      !match(entry.recipe_sha,sha)||!match(entry.source_sha,sha)||!match(entry.target,id)||!route.targets.includes(entry.target)||
      !validProduct(entry.product)||seen.has(entry.recipe_sha))return false;
   seen.add(entry.recipe_sha);
  }
  for(const entry of route.api_bindings??[]){
   if(!record(entry)||Object.keys(entry).length!==4||!['recipe_sha','target','build_profile','products'].every(k=>own(entry,k))||!match(entry.recipe_sha,sha)||seen.has(entry.recipe_sha)||!route.targets.includes(entry.target)||!match(entry.target,id)||!match(entry.build_profile,id)||!Array.isArray(entry.products)||entry.products.length<1||entry.products.length>200)return false;
   const ids=new Set();
   for(const p of entry.products){
    // Current generic API contract has no reviewed subtree-execution recipe.
    if(!validProduct(p)||own(p,'source_path')||ids.has(p.id))return false;
    ids.add(p.id);
   }
   seen.add(entry.recipe_sha);
  }
  return true;
 }
 return !own(route,'product')||validProduct(route.product);
}
const matchesIdentity=(p,q)=>q.product_id===p.id&&q.source_repository===p.repository&&q.source_ref===p.source_ref&&own(q,'source_path')===own(p,'source_path')&&q.source_path===p.source_path&&match(q.source_sha,sha)&&match(q.run_id,uuid);
export function validProductRequest(route,q){
 if(!validProductBinding(route)||!record(q))return false;
 if(sharedBound(route)){
  if(q.recipe_branch!==route.branches[0])return false;
  const pin=route.recipe_bindings?.find(p=>p.recipe_sha===q.recipe_sha);
  if(pin)return !own(q,'build_request_id')&&q.target===pin.target&&q.source_sha===pin.source_sha&&matchesIdentity(pin.product,q);
  const api=route.api_bindings?.find(p=>p.recipe_sha===q.recipe_sha);
  return !!api&&q.target===api.target&&typeof q.build_request_id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$(?![\s\S])/.test(q.build_request_id)&&api.products.some(p=>matchesIdentity(p,q));
 }
 if(!own(route,'product'))return keys.every(k=>!own(q,k));
 return !own(q,'build_request_id')&&matchesIdentity(route.product,q);
}
// Even the same destination cannot make an overlapping branch identify two products.
export function conflictingProductBindings(a,b){
 // A recipe-bound branch must have one authoritative route, never a fallback.
 if(sharedBound(a)||sharedBound(b))return true;
 if(!own(a,'product')&&!own(b,'product'))return false;
 if(!own(a,'product')||!own(b,'product'))return true;
 const x=a.product,y=b.product;
 return x.id!==y.id||x.repository!==y.repository||x.source_ref!==y.source_ref||x.source_path!==y.source_path;
}
export function productReceipt(route,q){
 if(!validProductRequest(route,q))throw Error('Product identity mismatch.');
 if(!own(route,'product')&&!sharedBound(route))return {};
 const api=apiBindingFor(route,q);
 return {requested_product_id:q.product_id,requested_source_repository:q.source_repository,requested_source_ref:q.source_ref,...(own(q,'source_path')?{requested_source_path:q.source_path}:{}),...(api?{product_binding_kind:'provider_api_parameters',requested_build_request_id:q.build_request_id}:sharedBound(route)?{product_binding_kind:'operator_recipe_pin'}:{})};
}
export function matchesProductReceipt(report,route,q){
 if(!record(report)||!validProductRequest(route,q))return false;
 const expected=productReceipt(route,q);
 return receiptKeys.every(k=>own(expected,k)===own(report,k)&&expected[k]===report[k]);
}

export function apiBindingFor(route,q){return route.api_bindings?.find(p=>p.recipe_sha===q.recipe_sha);}
// Only the independently fetched pipeline's exact explicit parameters can corroborate an API request.
// This does not prove execution, source bytes, artifacts or success.
export function verifyApiRequestParameters(route,q,pipeline){
 const api=apiBindingFor(route,q);
 if(!api||!validProductRequest(route,q)||pipeline?.id!==q.run_id||pipeline.trigger?.type!=='api')return false;
 const p=pipeline.trigger_parameters;
 if(!record(p))return false;
 const expected={request_id:q.build_request_id,project_id:q.product_id,source_repository:q.source_repository,source_ref:q.source_ref,source_sha:q.source_sha,build_target:q.target,build_profile:api.build_profile};
 return Object.entries(expected).every(([k,v])=>own(p,k)&&p[k]===v)&&own(p,'run_central_build')&&(p.run_central_build===true||p.run_central_build==='true')&&!own(p,'source_path');
}
