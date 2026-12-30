import test from 'node:test';
import assert from 'node:assert/strict';
import {Jellyfin} from '../src/jellyfin.js';
import {playbackError} from '../src/playback-error.js';

const server='https://music.example.net';
const deviceId='mock-device';
const token='mock-test-token';

test('Jellyfin 12 API uses the supported authorization header without legacy credentials', async()=>{
  const requests=[];
  const jf=new Jellyfin({server,deviceId,userId:'mock-user',token},async(_base,path,options)=>{
    assert.match(options.headers.Authorization,/^MediaBrowser /);
    assert.ok(options.headers.Authorization.includes(`Token="${token}"`));
    assert.equal(options.headers['X-Emby-Token'],undefined);
    requests.push({path,query:options.query});
    return {Items:[],TotalRecordCount:0};
  });
  await jf.source({sourceType:'favorites'});
  assert.equal(requests[0].path,'Items');
  assert.equal(requests[0].query.isFavorite,true);
  await jf.report('start','mock-track');
  await jf.logout();
  assert.equal(requests.length,3);
});

test('login and Quick Connect still work without a prior token',async()=>{
  const jf=new Jellyfin({server,deviceId},async(_base,_path,options)=>{
    assert.match(options.headers.Authorization,/^MediaBrowser /);
    assert.doesNotMatch(options.headers.Authorization,/\bToken=/);
    assert.equal(options.headers['X-Emby-Token'],undefined);
    return {};
  });
  await jf.login('demo','fixture-password');
  await jf.quickStart();
});

test('direct playback URL uses ApiKey instead of deprecated api_key',()=>{
  const jf=new Jellyfin({server,deviceId,token});
  const url=new URL(jf.stream('mock-track'));
  assert.equal(url.origin,server);
  assert.equal(url.pathname,'/Audio/mock-track/stream.mp3');
  assert.equal(url.searchParams.get('ApiKey'),token);
  assert.equal(url.searchParams.has('api_key'),false);
});

test('safe diagnostics distinguish API errors, timeout, and unexpected exceptions',()=>{
  assert.equal(playbackError(Error('Jellyfin HTTP 401')).code,'JELLYFIN_HTTP_401');
  assert.equal(playbackError(Error('Jellyfin HTTP 403')).code,'JELLYFIN_HTTP_403');
  assert.equal(playbackError(Error('Jellyfin timeout')).code,'JELLYFIN_TIMEOUT');
  const unsafe=playbackError(Error(`https://music.example.net?ApiKey=${token}`));
  assert.equal(unsafe.code,'UNEXPECTED_ERROR');
  assert.ok(!JSON.stringify(unsafe).includes(token));
});
