import { createHash, createHmac, randomBytes, timingSafeEqual, createCipheriv, createDecipheriv } from 'node:crypto';
export const random = (bytes=32) => randomBytes(bytes).toString('base64url');
export const hash = s => createHash('sha256').update(s).digest('hex');
export const challenge = s => createHash('sha256').update(s).digest('base64url');
export function equal(a,b) { const x=Buffer.from(String(a)), y=Buffer.from(String(b)); return x.length===y.length && timingSafeEqual(x,y); }
export function seal(value,key) { const iv=randomBytes(12), c=createCipheriv('aes-256-gcm',key,iv); const body=Buffer.concat([c.update(value,'utf8'),c.final()]); return Buffer.concat([iv,c.getAuthTag(),body]).toString('base64url'); }
export function unseal(value,key) { const data=Buffer.from(value,'base64url'), d=createDecipheriv('aes-256-gcm',key,data.subarray(0,12)); d.setAuthTag(data.subarray(12,28)); return Buffer.concat([d.update(data.subarray(28)),d.final()]).toString('utf8'); }
export function makeCodec(key) {
 const sign = value => createHmac('sha256',key).update(value).digest('base64url');
 return { encode(ctx,owner,device) { const body=Buffer.from(JSON.stringify({...ctx,v:1})).toString('base64url'); const token=`${body}.${sign(`${owner}:${device}:${body}`)}`; if(token.length>1024) throw Error('Playback context too large'); return token; }, decode(token,owner,device) { try { if(typeof token!=='string'||token.length>1024) return null; const [body,sig,extra]=token.split('.'); if(extra||!body||!sig||!equal(sig,sign(`${owner}:${device}:${body}`))) return null; const value=JSON.parse(Buffer.from(body,'base64url')); return value.v===1?value:null; } catch {return null;} } };
}
