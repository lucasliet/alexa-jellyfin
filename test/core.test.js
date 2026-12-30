import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';import {adjacent,ordered} from '../src/sequence.js';import {makeCodec,seal,unseal,challenge} from '../src/crypto.js';import {createPlayer} from '../src/player.js';
const tracks=Array.from({length:100},(_,i)=>({Id:String(i),Name:`Track ${i}`,Type:'Audio'}));
test('shuffle visits each ID exactly once, regardless of input order',()=>{let ctx={mode:'shuffle',seed:'fixed'};const seen=[];for(let i=0;i<100;i++){const next=adjacent(i%2?[...tracks].reverse():tracks,ctx);assert.ok(next);seen.push(next.Id);ctx={...ctx,trackId:next.Id};}assert.equal(new Set(seen).size,100);assert.equal(adjacent(tracks,ctx),null);assert.deepEqual(seen,ordered(tracks,ctx).map(t=>t.Id));});
test('shuffle monotonic when catalog changes',()=>{let ctx={mode:'shuffle',seed:'fixed'};const seen=new Set();for(let i=0;i<110;i++){const next=adjacent([...tracks.filter((_,j)=>j%2===i%2),...tracks.slice(50)],ctx);if(!next)break;assert.ok(!seen.has(next.Id));seen.add(next.Id);ctx={...ctx,trackId:next.Id};}});
test('previous is inverse of next in stable shuffle',()=>{const ctx={mode:'shuffle',seed:'fixed'};const a=adjacent(tracks,ctx),b=adjacent(tracks,{...ctx,trackId:a.Id});assert.equal(adjacent(tracks,{...ctx,trackId:b.Id},-1).Id,a.Id);});
test('signed token is bound to user and device and rejects tampering',()=>{const c=makeCodec(randomBytes(32));const token=c.encode({trackId:'abc',seed:'x'},'a','b');assert.equal(c.decode(token,'a','b').trackId,'abc');assert.equal(c.decode(token,'c','b'),null);assert.equal(c.decode(token,'a','c'),null);assert.equal(c.decode(token+'a','a','b'),null);});
test('credential encryption authenticates ciphertext',()=>{const key=randomBytes(32),s=seal('secret',key);assert.equal(unseal(s,key),'secret');assert.throws(()=>unseal(s,randomBytes(32)));});
test('PKCE RFC example',()=>assert.equal(challenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'));
const codec=makeCodec(randomBytes(32)),player=createPlayer({codec,streamUrl:(_owner,id)=>`https://bridge.example.com/audio/${id}`});const ctx={System:{device:{deviceId:'echo'}}};const mock={source:async()=>tracks.slice(0,3),findSession:async()=>null,search:async()=>tracks[0]};
test('player returns scoped bridge URL and advances with expected token, no database',async()=>{const r=await player({context:ctx,request:{type:'IntentRequest',intent:{name:'PlayRandomIntent'}}},mock,'owner');const stream=r.directives[0].audioItem.stream;assert.match(stream.url,/^https:\/\/bridge.example.com\/audio\//);const n=await player({context:ctx,request:{type:'AudioPlayer.PlaybackNearlyFinished',token:stream.token}},mock,'owner');assert.equal(n.directives[0].playBehavior,'ENQUEUE');assert.equal(n.directives[0].audioItem.stream.expectedPreviousToken,stream.token);assert.notEqual(n.directives[0].audioItem.stream.url,stream.url);});
test('mix persists only in Jellyfin',async()=>{let stored;const jf={...mock,mix:async()=>tracks.slice(0,2),createSession:async(_,items)=>{stored=items;return 'playlist';},source:async c=>{assert.equal(c.sourceId,'playlist');return stored;}};const r=await player({context:ctx,request:{type:'IntentRequest',intent:{name:'InstantMixIntent',slots:{query:{value:'Track'}}}}},jf,'owner');assert.equal(codec.decode(r.directives[0].audioItem.stream.token,'owner','echo').sourceType,'session');assert.equal(stored.length,2);});
test('add materializes session and preserves current playback',async()=>{let stored;const initial={sourceType:'library',mode:'ordered',sessionId:'sid',trackId:'0'};const token=codec.encode(initial,'owner','echo');const jf={...mock,search:async()=>tracks[3],source:async c=>c.sourceType==='session'?stored:tracks.slice(0,3),createSession:async(_,items)=>{stored=items;return 'session';}};const r=await player({context:{...ctx,AudioPlayer:{token}},request:{type:'IntentRequest',intent:{name:'AddNextIntent',slots:{query:{value:'Track 3'}}}}},jf,'owner');assert.deepEqual(stored.map(t=>t.Id),['0','3','1','2']);assert.equal(r.directives[0].playBehavior,'REPLACE_ENQUEUED');assert.match(r.directives[0].audioItem.stream.url,/\/audio\/3$/);});

test('launch, help and fallback keep the voice session open and reprompt without playing audio', async()=>{
  for(const request of [{type:'LaunchRequest'},{type:'IntentRequest',intent:{name:'AMAZON.HelpIntent'}},{type:'IntentRequest',intent:{name:'AMAZON.FallbackIntent'}}]){
    const response=await player({context:ctx,request},mock,'owner');
    assert.equal(response.shouldEndSession,false);
    assert.match(response.outputSpeech.text,/O que você quer ouvir/);
    assert.ok(response.reprompt.outputSpeech.text);
    assert.equal(response.directives,undefined);
  }
});
test('a follow-up play request starts audio and ends the dialog',async()=>{
  const launch=await player({context:ctx,request:{type:'LaunchRequest'}},mock,'owner');
  assert.equal(launch.shouldEndSession,false);
  const result=await player({context:ctx,request:{type:'IntentRequest',intent:{name:'PlayRandomIntent'}}},mock,'owner');
  assert.equal(result.shouldEndSession,true);
  assert.equal(result.directives[0].type,'AudioPlayer.Play');
  assert.equal(result.directives[0].playBehavior,'REPLACE_ALL');
  const stop=await player({context:ctx,request:{type:'IntentRequest',intent:{name:'AMAZON.StopIntent'}}},mock,'owner');
  assert.equal(stop.shouldEndSession,true);
  assert.equal(stop.directives[0].type,'AudioPlayer.Stop');
});
