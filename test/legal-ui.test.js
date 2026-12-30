import test from 'node:test';
import assert from 'node:assert/strict';
import {privacyPage,termsPage} from '../src/legal-ui.js';

test('policy pages identify the skill and include contact and navigation', () => {
  for (const page of [privacyPage,termsPage]) {
    const html = page('support@example.net');
    assert.match(html, /<html lang="pt-BR">/);
    assert.match(html, /Jellyfin para Alexa/);
    assert.match(html, /support@example.net/);
    assert.match(html, /href="\/privacy"/);
    assert.match(html, /href="\/terms"/);
    assert.doesNotMatch(html, /preliminar|<script|<iframe/i);
  }
});

test('privacy discloses scoped streaming, renewal and unlinking', () => {
  const html = privacyPage('support@example.net');
  for (const disclosure of ['permanece exclusivamente no backend', 'duas horas', '90 dias', 'não recebe a gravação', 'Revogue também', 'LGPD']) assert.ok(html.includes(disclosure));
});

test('contact is escaped, not interpolated into markup', () => {
  for (const page of [privacyPage,termsPage]) assert.doesNotMatch(page('<script>alert(1)</script>'), /<script>/);
});
