import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPlayer} from '../src/player.js';

const {languageModel} = JSON.parse(
  readFileSync(new URL('../models/pt-BR.json', import.meta.url), 'utf8')
).interactionModel;
const samples = name => languageModel.intents.find(i => i.name === name).samples;
const context = {System: {device: {deviceId: 'test-echo'}}};
const player = createPlayer({codec: {decode: () => null, encode: () => 'test-token'}});
const play = (request, jf = {}) => player({request, context}, jf, 'test-user');

test('pt-BR: generic requests have explicit shuffle samples, not just the title wildcard', () => {
  for (const phrase of ['tocar aleatório', 'tocar uma música', 'tocar qualquer música',
    'tocar músicas aleatórias', 'embaralhar a biblioteca']) {
    assert.deepEqual(languageModel.intents.filter(i => i.samples?.includes(phrase)).map(i => i.name),
      ['PlayRandomIntent'], phrase);
  }
});

test('pt-BR: the title slot starts after the complete carrier phrase', () => {
  for (const phrase of ['tocar a música {query}', 'reproduzir a música {query}', 'tocar {query}']) {
    assert.ok(samples('PlaySongIntent').includes(phrase), phrase);
  }
});

test('launch, help and fallback teach phrases from the pt-BR model', async () => {
  for (const request of [{type: 'LaunchRequest'},
    {type: 'IntentRequest', intent: {name: 'AMAZON.HelpIntent'}},
    {type: 'IntentRequest', intent: {name: 'AMAZON.FallbackIntent'}}]) {
    const response = await play(request);
    for (const {text} of [response.outputSpeech, response.reprompt.outputSpeech]) {
      assert.ok(samples('PlayRandomIntent').some(phrase => text.includes(phrase)), text);
      assert.ok(text.includes('tocar meus favoritos'), text);
    }
    assert.equal(response.shouldEndSession, false);
    assert.equal(response.directives, undefined);
  }
});

test('the profiled intent chooses the right source without searching for a fake title', async () => {
  for (const [name, query, sourceType, mode] of [
    ['PlayRandomIntent', undefined, 'library', 'shuffle'],
    ['PlayFavoritesIntent', undefined, 'favorites', 'ordered'],
    ['ShuffleFavoritesIntent', undefined, 'favorites', 'shuffle'],
    ['PlaySongIntent', 'matilda', 'song', 'ordered'],
    ['PlayPlaylistIntent', 'clássicos', 'playlist', 'ordered'],
  ]) {
    const searches = [];
    const jf = {
      async search(kind, title) { searches.push([kind, title]); return {Id: 'match'}; },
      async source(ctx) {
        assert.equal(ctx.sourceType, sourceType);
        assert.equal(ctx.mode, mode);
        assert.equal(ctx.sourceId, query ? 'match' : undefined);
        return [{Id: 'track'}];
      },
      stream: id => 'https://example.test/audio/' + id
    };
    const intent = query ? {name, slots: {query: {value: query}}} : {name};
    const response = await play({type: 'IntentRequest', intent}, jf);
    assert.deepEqual(searches, query ? [[sourceType === 'song' ? 'Audio' : 'Playlist', query]] : []);
    assert.equal(response.directives[0].type, 'AudioPlayer.Play');
  }
});

test('empty favorites offer an explicit next step without starting playback', async () => {
  for (const name of ['PlayFavoritesIntent', 'ShuffleFavoritesIntent']) {
    const calls = [];
    const response = await play({type: 'IntentRequest', intent: {name}}, {
      async source({sourceType}) { calls.push(sourceType); return []; }
    });
    assert.deepEqual(calls, ['favorites']);
    assert.match(response.outputSpeech.text, /músicas favoritas nesta conta/);
    assert.match(response.outputSpeech.text, /coração no Jellyfin/);
    assert.match(response.outputSpeech.text, /tocar aleatório/);
    assert.match(response.reprompt.outputSpeech.text, /tocar aleatório/);
    assert.equal(response.shouldEndSession, false);
    assert.equal(response.directives, undefined);
  }
});

test('an empty library is not an empty favorites list', async () => {
  const response = await play({type: 'IntentRequest', intent: {name: 'PlayRandomIntent'}}, {
    source: async () => []
  });
  assert.equal(response.outputSpeech.text, 'Não encontrei músicas.');
  assert.equal(response.shouldEndSession, true);
});

test('favorites request failures propagate to the existing error handler', async () => {
  for (const message of ['Jellyfin timeout', 'Jellyfin HTTP 503']) {
    const error = new Error(message);
    await assert.rejects(play({type: 'IntentRequest', intent: {name: 'PlayFavoritesIntent'}}, {
      async source() { throw error; }
    }), err => err === error);
  }
});
