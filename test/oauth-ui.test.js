import test from 'node:test';
import assert from 'node:assert/strict';
import { form, quickPage } from '../src/oauth-ui.js';

const flow = { id: 'test-flow', csrf: 'test-csrf' };

test('login renders labelled fields and both supported actions without external assets', () => {
  const html = form(flow);
  assert.match(html, /<html lang="pt-BR">/);
  assert.match(html, /name="viewport"/);
  assert.match(html, /label for="server"/);
  assert.match(html, /label for="username"/);
  assert.match(html, /label for="password"/);
  assert.match(html, /name="method" value="quick"/);
  assert.match(html, /name="method" value="password"/);
  assert.match(html, /prefers-reduced-motion/);
  assert.doesNotMatch(html, /<script|<link rel="stylesheet"|<img[^>]+src="https?:/);
});

test('Lexafin identifies the skill, not the server, throughout account linking', () => {
  for (const html of [form(flow), form(flow, 'Falha'), quickPage(flow, '123456')]) {
    assert.match(html, /<title>[^<]+ · Lexafin<\/title>/);
    assert.match(html, /class="brand-name">Lexafin<\/div>/);
    assert.match(html, /Jellyfin/);
    assert.match(html, /Integração independente/);
  }
});

test('user-controlled content is escaped; password is not restored', () => {
  const html = form({ id: 'test"><script>x</script>', csrf: 'x' }, '<script>x</script>', 'https://example.com/"');
  assert.match(html, /&lt;script&gt;x&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /role="alert"/);
  assert.match(html, /https:\/\/example.com\/&quot;/);
  assert.doesNotMatch(html, /type="password"[^>]*value=/);
});

test('quick connect keeps code accessible and has a secure POST form', () => {
  const html = quickPage(flow, '123456', 'Aguardando autorização.');
  assert.match(html, /<output class="code" aria-label="Código Quick Connect">123456<\/output>/);
  assert.match(html, /role="status"/);
  assert.match(html, /method="post" action="\/oauth\/quick"/);
  assert.match(html, /name="csrf"/);
});

test('uses Jellyfin dark palette and solid primary button; gradient is confined to icon', () => {
  const html = form(flow);
  assert.match(html, /--surface: #202020/);
  assert.match(html, /--background: #101010/);
  assert.match(html, /\.button\.primary \{ background: #00a4dc;[^}]*color: #101010/);
  assert.match(html, /stop-color="#AA5CC3"/);
  assert.match(html, /stop-color="#00A4DC"/);
  assert.doesNotMatch(html, /\.button\.primary \{[^}]*gradient\(/);
});
