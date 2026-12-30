import https from 'node:https';
import { lookup } from 'node:dns/promises';
import ipaddr from 'ipaddr.js';
export function normalizeServer(value) { const u=new URL(value); if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash||u.hostname.endsWith('.')||u.hostname.startsWith('[')||/^[\d.]+$/.test(u.hostname)||u.hostname==='localhost'||!u.hostname.includes('.')) throw Error('Use HTTPS público na porta 443'); return u.href.replace(/\/+$/,''); }
export function publicIP(ip) { try { const a=ipaddr.process(ip); return a.range()==='unicast'&&(a.kind()==='ipv4'||a.match(ipaddr.parse('2000::'),3)); } catch{return false;} }
async function pinnedTarget(base,path,query) {
 const url=new URL(path,`${normalizeServer(base)}/`); if(url.origin!==new URL(base).origin)throw Error('Invalid origin');
 for(const [k,v] of Object.entries(query))if(v!==undefined&&v!==null)url.searchParams.set(k,String(v));
 const addresses=await lookup(url.hostname,{all:true,verbatim:true}); if(!addresses.length||addresses.some(a=>!publicIP(a.address)))throw Error('Servidor não público');
 const pinned=addresses.find(a=>a.family===4)??addresses[0];
 return {url,lookup:(_host,opts,cb)=>opts.all?cb(null,[pinned]):cb(null,pinned.address,pinned.family)};
}
export async function jsonRequest(base,path,{query={},method='GET',body,headers={}}={}) {
 const {url,lookup}=await pinnedTarget(base,path,query);
 const payload=body===undefined?undefined:JSON.stringify(body);
 return new Promise((resolve,reject)=>{ const req=https.request(url,{method,agent:false,lookup,headers:{Accept:'application/json',...headers,...(payload?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})}},res=>{ if(res.statusCode<200||res.statusCode>=300){res.resume();reject(Error(`Jellyfin HTTP ${res.statusCode}`));return;} let n=0;const chunks=[];res.on('data',b=>{n+=b.length;if(n>16*1024*1024)req.destroy(Error('Response too large'));else chunks.push(b);});res.on('error',reject);res.on('end',()=>{try{const s=Buffer.concat(chunks).toString();resolve(s?JSON.parse(s):null);}catch(e){reject(e);}}); }); const timeout=setTimeout(()=>req.destroy(Error('Jellyfin timeout')),4500);req.on('close',()=>clearTimeout(timeout));req.on('error',reject);req.end(payload); });
}

// Streaming uses exactly the same HTTPS, origin and DNS pinning boundary as JSON.
// Only the caller-defined fixed audio endpoint is requested; no redirects.
export async function audioRequest(base,path,{query={},method='GET',headers={},signal}={}) {
 const {url,lookup}=await pinnedTarget(base,path,query);
 signal?.throwIfAborted();
 return new Promise((resolve,reject)=>{
   const req=https.request(url,{method,agent:false,lookup,signal,headers:{Accept:'audio/mpeg','Accept-Encoding':'identity',...headers}},response=>{clearTimeout(headerTimeout);resolve(response);});
   const headerTimeout=setTimeout(()=>req.destroy(Error('Audio upstream timeout')),10000);
   req.setTimeout(30000,()=>req.destroy(Error('Audio upstream idle timeout')));
   req.on('error',error=>{clearTimeout(headerTimeout);reject(error);});
   req.end();
 });
}
