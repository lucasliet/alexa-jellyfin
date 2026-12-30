import https from 'node:https';
import { lookup } from 'node:dns/promises';
import ipaddr from 'ipaddr.js';
export function normalizeServer(value) { const u=new URL(value); if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash||u.hostname.endsWith('.')||u.hostname.startsWith('[')||/^[\d.]+$/.test(u.hostname)||u.hostname==='localhost'||!u.hostname.includes('.')) throw Error('Use HTTPS público na porta 443'); return u.href.replace(/\/+$/,''); }
export function publicIP(ip) { try { const a=ipaddr.process(ip); return a.range()==='unicast'&&(a.kind()==='ipv4'||a.match(ipaddr.parse('2000::'),3)); } catch{return false;} }
export async function jsonRequest(base,path,{query={},method='GET',body,headers={}}={}) {
 const url=new URL(path,`${normalizeServer(base)}/`); if(url.origin!==new URL(base).origin)throw Error('Invalid origin');
 for(const [k,v] of Object.entries(query))if(v!==undefined&&v!==null)url.searchParams.set(k,String(v));
 const addresses=await lookup(url.hostname,{all:true,verbatim:true}); if(!addresses.length||addresses.some(a=>!publicIP(a.address)))throw Error('Servidor não público');
 const pinned=addresses.find(a=>a.family===4)??addresses[0]; const payload=body===undefined?undefined:JSON.stringify(body);
 return new Promise((resolve,reject)=>{ const req=https.request(url,{method,agent:false,lookup:(_host,opts,cb)=>opts.all?cb(null,[pinned]):cb(null,pinned.address,pinned.family),headers:{Accept:'application/json',...headers,...(payload?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})}},res=>{ if(res.statusCode<200||res.statusCode>=300){res.resume();reject(Error(`Jellyfin HTTP ${res.statusCode}`));return;} let n=0;const chunks=[];res.on('data',b=>{n+=b.length;if(n>16*1024*1024)req.destroy(Error('Response too large'));else chunks.push(b);});res.on('error',reject);res.on('end',()=>{try{const s=Buffer.concat(chunks).toString();resolve(s?JSON.parse(s):null);}catch(e){reject(e);}}); }); const timeout=setTimeout(()=>req.destroy(Error('Jellyfin timeout')),4500);req.on('close',()=>clearTimeout(timeout));req.on('error',reject);req.end(payload); });
}
