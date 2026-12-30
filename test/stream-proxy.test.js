import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {Readable} from 'node:stream';
import express from 'express';
import {streamTickets,streamConnection,streamHandler} from '../src/stream-proxy.js';
import {seal} from '../src/crypto.js';
import {createPlayer} from '../src/player.js';
import {makeCodec} from '../src/crypto.js';

const origin='https://bridge.example.net';
const key=randomBytes(32);
const account={server:'https://jellyfin.example.net',userId:'mock-user',deviceId:'mock-device',token:'fixture-secret-token'};
const fixture=Buffer.from('synthetic-stream-fixture');
const reply=(statusCode,headers,bytes=fixture)=>Object.assign(Readable.from([bytes]),{statusCode,headers});

test('tickets are opaque, scoped, authenticated, and expire without accepting other keys',()=>{
  let now=1000;
  const tickets=streamTickets(origin,key,()=>now);
  const url=new URL(tickets.url('connection-one','track-one'));
  const ticket=url.pathname.split('/').pop();
  assert.equal(url.origin,origin);
  assert.equal(url.search,'');
  assert.equal(tickets.read(ticket).owner,'connection-one');
  assert.equal(tickets.read(ticket).track,'track-one');
  assert.ok(!url.href.includes('track-one')&&!url.href.includes('connection-one'));
  assert.equal(tickets.read(ticket+'!'),null);
  assert.equal(tickets.read(ticket.slice(0,8)+(ticket[8]==='A'?'B':'A')+ticket.slice(9)),null);
  assert.equal(streamTickets(origin,randomBytes(32),()=>now).read(ticket),null);
  assert.throws(()=>tickets.url('connection-one','../socket'));
  now+=2*60*60*1000;
  assert.equal(tickets.read(ticket),null);
});

test('the Alexa directive never exposes the upstream token or server',async()=>{
  const tickets=streamTickets(origin,key);
  const player=createPlayer({codec:makeCodec(key),streamUrl:tickets.url});
  const result=await player({context:{System:{device:{deviceId:'test-echo'}}},request:{type:'IntentRequest',intent:{name:'PlayRandomIntent'}}},{...account,source:async()=>[{Id:'track-one',Name:'Test'}]},'connection-one');
  const url=new URL(result.directives[0].audioItem.stream.url);
  assert.equal(url.origin,origin);
  assert.equal(tickets.read(url.pathname.split('/').pop()).track,'track-one');
  assert.ok(!JSON.stringify(result).includes(account.token));
  assert.ok(!JSON.stringify(result).includes(account.server));
});

test('stream connection only loads linked, unexpired credentials and returns null after deletion',async()=>{
  let live=true;
  const pool={query:async(sql,params)=>{
    assert.match(sql,/c\.alexa_user IS NOT NULL/);
    assert.match(sql,/refresh_expires_at>now\(\)/);
    assert.deepEqual(params,['connection-one']);
    return {rows:live?[{server:account.server,jellyfin_user:account.userId,device_id:account.deviceId,credential:seal(account.token,key)}]:[]};
  }};
  assert.deepEqual(await streamConnection(pool,key,'connection-one'),account);
  live=false;
  assert.equal(await streamConnection(pool,key,'connection-one'),null);
});

test('HTTP audio route streams only the authorized track, supports HEAD/ranges, denies invalid and revoked requests',async()=>{
  let now=1000,live=true,calls=[],mode='ok';
  const tickets=streamTickets(origin,key,()=>now);
  const app=express();
  app.get('/audio/:ticket',streamHandler({tickets,connection:async owner=>live&&owner==='connection-one'?account:null,createJellyfin:record=>({audio:async(track,options)=>{
    calls.push({owner:record.userId,track,method:options.method,range:options.range});
    if(mode==='redirect')return reply(302,{location:'https://unrelated.example.net'});
    if(mode==='html')return reply(200,{'content-type':'text/html'});
    if(mode==='bad-range')return reply(206,{'content-type':'audio/mpeg'});
    if(options.range)return reply(206,{'content-type':'audio/mpeg','content-range':`bytes 0-3/${fixture.length}`,'content-length':'4','accept-ranges':'bytes','set-cookie':'unexpected-cookie'},fixture.subarray(0,4));
    return reply(200,{'content-type':'audio/mpeg','content-length':String(fixture.length),'accept-ranges':'bytes','set-cookie':'unexpected-cookie'});
  }})}));
  const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
  const path=new URL(tickets.url('connection-one','track-one')).pathname;
  const base=`http://127.0.0.1:${server.address().port}`;
  try{
    const first=await fetch(base+path,{headers:{Authorization:'irrelevant-client-header'}});
    assert.equal(first.status,200);
    assert.deepEqual(Buffer.from(await first.arrayBuffer()),fixture);
    assert.equal(first.headers.get('cache-control'),'private, no-store');
    assert.equal(first.headers.get('set-cookie'),null);
    assert.deepEqual(calls[0],{owner:account.userId,track:'track-one',method:'GET',range:undefined});
    const part=await fetch(base+path,{headers:{Range:'bytes=0-3'}});
    assert.equal(part.status,206);assert.equal(part.headers.get('content-range'),`bytes 0-3/${fixture.length}`);assert.deepEqual(Buffer.from(await part.arrayBuffer()),fixture.subarray(0,4));
    const head=await fetch(base+path,{method:'HEAD'});
    assert.equal(head.status,200);assert.equal(head.headers.get('content-length'),String(fixture.length));assert.equal((await head.arrayBuffer()).byteLength,0);
    const prior=calls.length;
    for(const [url,options,expected] of [[base+path+'?server=unrelated',{},404],[base+'/audio/not-a-ticket',{},404],[base+path,{headers:{Range:'bytes=0-2,4-6'}},416],[base+new URL(tickets.url('another-connection','track-one')).pathname,{},404]]){
      const r=await fetch(url,options);assert.equal(r.status,expected);await r.arrayBuffer();
    }
    assert.equal(calls.length,prior);
    for(const fault of ['redirect','html','bad-range']){
      mode=fault;const r=await fetch(base+path,{redirect:'manual'});assert.equal(r.status,502);assert.equal(r.headers.get('location'),null);await r.arrayBuffer();
    }
    mode='ok';live=false;
    const revoked=await fetch(base+path);assert.equal(revoked.status,404);await revoked.arrayBuffer();
    live=true;now+=2*60*60*1000;
    const expired=await fetch(base+path);assert.equal(expired.status,404);await expired.arrayBuffer();
  }finally{await new Promise(resolve=>server.close(resolve));}
});
