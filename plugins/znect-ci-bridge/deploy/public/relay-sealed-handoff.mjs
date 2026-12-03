// One-shot confidential handoff of the exact previously verified relay request.
// This is NOT a credential export, private policy export, build, deployment or
// inbox write. Only a pinned, independently verified non-secret request may be sealed.
// Consumed on 2026-12-03. No live caller remains. Retain only for reproducible
// cryptographic tests and historical source audit; the grant is denied by parseRequest.
import {createPublicKey,createHash,randomBytes,createCipheriv,publicEncrypt,constants} from "node:crypto";
import {verifyTrialInbox,trialPin} from "./relay-trial-evidence.mjs";
const hash=x=>createHash("sha256").update(x).digest("hex");
const need=(v,code)=>{if(!v)throw Error(code);};
export const handoffGrant=Object.freeze({operation:"relay_sealed_handoff",request_id:"cibridge-relay-sealed-handoff-20261203"});
const recipient=Object.freeze({pem:"-----BEGIN PUBLIC KEY-----\nMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEA4NNMrWvbRAvMHroWHYIX\nSYQiX0Ma3WAI/VFi0C6kbBRYG0nMDWXPs+3LgxxUs+K/IxQdy4fSvPjGOcCDS6Vr\nQCR3RiByedv0KN0Lgt1OiP8uyvrtIYDphvfXGx8YSq8LYsCJaoqH704Bz8SUIDXn\nxe8Dk1xKGsFm3E3EbyeVC+qWxqsVdZDvlcwemrpgldNVEDDJZpHp0ZCR8ouTwZX2\nmoPf5KIV45Oak2/N027wrzmSTBz4a3jsJAqR8cTZA4tkaYHFFzpQBNGTqcgpHu17\ngeev4AsImap7zP5SUL3Wl4Z4CtfbudhKdHZgOg3JNPjyzirerlxexiBCdWEG2wZ3\n2BZHY17IkgT8Wuv6LE9nV4JcIZ8wshCRQvnqgEA+uzcAsZIm69Mxka0dbbTgyU4f\nOKbjx9ESevLyLcSfeJhb5/zD2yyXwW/jTqh5wsFuA8A4h3hp3lxGJGJf3wnfjMdt\n34J3ennQFEGMOWPUWqk09LKmpGK6Lykj6doozuLoDMDlAgMBAAE=\n-----END PUBLIC KEY-----",fingerprint:"96dcb7c13f505fa8b9e52ae2db2ff8a76d38af36d5f90a139a796830e1a6f975"});
export function sealPreparedRequest({policyRaw,request,now,pin=trialPin,key=recipient}){
 const raw=JSON.stringify(request);
 const proof=verifyTrialInbox(policyRaw,raw,now,pin);
 need(hash(raw)===proof.request_hash,"handoff_request_digest_mismatch");
 const pub=createPublicKey(key.pem);
 need(pub.asymmetricKeyType==="rsa"&&pub.asymmetricKeyDetails?.modulusLength===3072&&hash(pub.export({type:"spki",format:"der"}))===key.fingerprint,"handoff_recipient_mismatch");
 const aad=Buffer.from("znect-cibridge-relay-handoff-v1:"+pin.requestHash+":"+key.fingerprint,"utf8");
 const secret=randomBytes(32),nonce=randomBytes(12);
 try{
  const c=createCipheriv("aes-256-gcm",secret,nonce);c.setAAD(aad);
  const encrypted=Buffer.concat([c.update(raw,"utf8"),c.final()]);
  const wrapped=publicEncrypt({key:pub,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256"},secret);
  return {schema_version:1,recipient_sha256:key.fingerprint,request_sha256:pin.requestHash,wrapped_key:wrapped.toString("base64"),nonce:nonce.toString("base64"),tag:c.getAuthTag().toString("base64"),ciphertext:encrypted.toString("base64")};
 }finally{secret.fill(0);}
}
