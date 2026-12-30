import { createHmac } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { seal,unseal } from './crypto.js';
import { Jellyfin } from './jellyfin.js';

const TTL_MS=2*60*60*1000;
const ID=/^[A-Za-z0-9_-]{1,128}$/;
const QUERY=`SELECT c.* FROM connections c WHERE c.id=$1 AND c.alexa_user IS NOT NULL
  AND EXISTS(SELECT 1 FROM oauth_tokens t WHERE t.connection_id=c.id AND t.refresh_expires_at>now())`;

export function streamTickets(publicUrl,playbackKey,now=Date.now){
  // Domain separation: playback-context signatures and audio tickets use different keys.
  const key=createHmac('sha256',playbackKey).update('alexa-jellyfin/stream-ticket/v1').digest();
  return {
    url(owner,track){
      if(typeof owner!=='string'||typeof track!=='string'||!ID.test(owner)||!ID.test(track))throw Error('Invalid audio identity');
      const ticket=seal(JSON.stringify({version:1,owner,track,expires:now()+TTL_MS}),key);
      return new URL(`/audio/${ticket}`,publicUrl).href;
    },
    read(ticket){
      if(typeof ticket!=='string'||ticket.length<40||ticket.length>1024||!ID_CHARS.test(ticket))return null;
      try{
        // Require canonical base64url encoding as well as authenticated ciphertext.
        if(Buffer.from(ticket,'base64url').toString('base64url')!==ticket)return null;
        const data=JSON.parse(unseal(ticket,key));
        if(data.version!==1||typeof data.owner!=='string'||typeof data.track!=='string'||!ID.test(data.owner)||!ID.test(data.track)||!Number.isSafeInteger(data.expires)||data.expires<=now()||data.expires>now()+TTL_MS)return null;
        return data;
      }catch{return null;}
    },
  };
}
const ID_CHARS=/^[A-Za-z0-9_-]+$/;

export async function streamConnection(pool,key,owner){
  const result=await pool.query(QUERY,[owner]);
  const c=result.rows[0];
  return c?{server:c.server,userId:c.jellyfin_user,token:unseal(c.credential,key),deviceId:c.device_id}:null;
}

// Public route accepts only a scoped encrypted capability, not arbitrary hosts,
// upstream paths, account IDs, auth headers or query parameters.
export function streamHandler({tickets,connection,createJellyfin=c=>new Jellyfin(c),maxConcurrent=64,maxPerLink=8}){
  let active=0;
  const byLink=new Map();
  return async(req,res)=>{
    res.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
    const grant=tickets.read(req.params.ticket);
    if(!grant||Object.keys(req.query).length)return res.sendStatus(404);
    const range=req.get('Range');
    if(range&&!/^bytes=(?:\d{1,16}-\d{0,16}|-\d{1,16})$/.test(range))return res.sendStatus(416);
    const count=byLink.get(grant.owner)??0;
    if(active>=maxConcurrent||count>=maxPerLink)return res.sendStatus(429);
    active++;byLink.set(grant.owner,count+1);
    const abort=new AbortController();
    const disconnect=()=>abort.abort();
    const timer=setTimeout(disconnect,4*60*60*1000);timer.unref();
    res.once('close',disconnect);
    let upstream;
    try{
      const account=await connection(grant.owner);
      if(!account)return res.sendStatus(404);
      if(abort.signal.aborted)return;
      upstream=await createJellyfin(account).audio(grant.track,{method:req.method,range,signal:abort.signal});
      if(upstream.statusCode===416){
        const contentRange=upstream.headers['content-range'];
        if(typeof contentRange==='string'&&/^bytes \*\/\d+$/.test(contentRange))res.set('Content-Range',contentRange);
        upstream.destroy();return res.sendStatus(416);
      }
      const type=upstream.headers['content-type'];
      const encoding=upstream.headers['content-encoding'];
      if(![200,206].includes(upstream.statusCode)||typeof type!=='string'||!(/^(audio\/[a-z0-9.+-]+|application\/octet-stream)(?:\s*;[^\r\n]*)?$/i.test(type))||(encoding&&encoding!=='identity')){
        upstream.destroy();return res.sendStatus(502);
      }
      const contentRange=upstream.headers['content-range'];
      if(upstream.statusCode===206&&(typeof contentRange!=='string'||!/^bytes \d+-\d+\/(?:\d+|\*)$/.test(contentRange))){upstream.destroy();return res.sendStatus(502);}
      res.status(upstream.statusCode).set('Content-Type',type);
      const length=upstream.headers['content-length'];
      if(typeof length==='string'&&/^\d+$/.test(length))res.set('Content-Length',length);
      if(upstream.statusCode===206)res.set('Content-Range',contentRange);
      if(upstream.headers['accept-ranges']==='bytes')res.set('Accept-Ranges','bytes');
      if(req.method==='HEAD'){upstream.destroy();return res.end();}
      await pipeline(upstream,res,{signal:abort.signal});
    }catch{
      if(!abort.signal.aborted){console.error('Audio proxy request failed');if(!res.headersSent)res.sendStatus(502);else res.destroy();}
    }finally{
      clearTimeout(timer);res.off('close',disconnect);upstream?.destroy();active--;
      const remaining=(byLink.get(grant.owner)??1)-1;
      if(remaining)byLink.set(grant.owner,remaining);else byLink.delete(grant.owner);
    }
  };
}
