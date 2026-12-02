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
const keys=['product_id','source_repository','source_ref','source_path'];
const receiptKeys=['requested_product_id','requested_source_repository','requested_source_ref','requested_source_path'];
const validRepo=v=>match(v,repository)&&v.length<=200&&v.split('/').every(s=>s!=='.'&&s!=='..');
const validRef=v=>match(v,ref)&&!v.includes('..')&&!v.endsWith('.')&&v.split('/').every(s=>s&&!s.startsWith('.')&&!s.startsWith('-')&&!s.endsWith('.lock'));
export function validProductBinding(route){
 if(!record(route))return false;
 if(!own(route,'product'))return true;
 const p=route.product;
 return record(p)&&['id','repository','source_ref'].every(k=>own(p,k))&&Object.keys(p).every(k=>['id','repository','source_ref','source_path'].includes(k))&&match(p.id,id)&&validRepo(p.repository)&&validRef(p.source_ref)&&(!own(p,'source_path')||match(p.source_path,path));
}
export function validProductRequest(route,q){
 if(!validProductBinding(route)||!record(q))return false;
 if(!own(route,'product'))return keys.every(k=>!own(q,k));
 const p=route.product;
 return q.product_id===p.id&&q.source_repository===p.repository&&q.source_ref===p.source_ref&&own(q,'source_path')===own(p,'source_path')&&q.source_path===p.source_path&&match(q.source_sha,sha)&&match(q.run_id,uuid);
}
// Even the same destination cannot make an overlapping branch identify two products.
export function conflictingProductBindings(a,b){
 if(!own(a,'product')&&!own(b,'product'))return false;
 if(!own(a,'product')||!own(b,'product'))return true;
 const x=a.product,y=b.product;
 return x.id!==y.id||x.repository!==y.repository||x.source_ref!==y.source_ref||x.source_path!==y.source_path;
}
export function productReceipt(route,q){
 if(!validProductRequest(route,q))throw Error('Product identity mismatch.');
 if(!own(route,'product'))return {};
 return {requested_product_id:q.product_id,requested_source_repository:q.source_repository,requested_source_ref:q.source_ref,...(own(q,'source_path')?{requested_source_path:q.source_path}:{})};
}
export function matchesProductReceipt(report,route,q){
 if(!record(report)||!validProductRequest(route,q))return false;
 const expected=productReceipt(route,q);
 return receiptKeys.every(k=>own(expected,k)===own(report,k)&&expected[k]===report[k]);
}
