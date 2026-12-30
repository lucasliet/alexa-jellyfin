import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { installOAuth } from '../src/oauth.js';
import { seal } from '../src/crypto.js';

const key = randomBytes(32);
const server = 'https://music.example.com';
const result = admin => ({
  AccessToken: 'synthetic-access-token',
  User: { Id: 'synthetic-user', Policy: { IsAdministrator: admin } },
});

function setup({ admin = true, logoutFails = false, authenticated = true, loginFails = false, quickFails = false } = {}) {
  const routes = new Map();
  const writes = [], logouts = [];
  const flow = {
    id: 'synthetic-flow', csrf: 'synthetic-csrf',
    redirect_uri: 'https://alexa.example.com/callback',
    state: 'synthetic-state', challenge: 'synthetic-challenge',
    pending: seal(JSON.stringify({ server, deviceId: 'quick-device', secret: 'synthetic-secret', code: '123456' }), key),
  };
  const pool = {
    async query(sql) {
      assert.match(sql, /^SELECT \* FROM auth_flows/);
      return { rows: [flow] };
    },
    async connect() {
      return {
        async query(sql, args) {
          writes.push({ sql, args });
          return { rowCount: 1 };
        },
        release() {},
      };
    },
  };
  const app = {
    get(path, ...handlers) { routes.set(path, handlers.at(-1)); },
    post(path, ...handlers) { routes.set(path, handlers.at(-1)); },
  };
  installOAuth(app, {
    pool, config: { key, clientId: 'test', clientSecret: 'test', redirects: new Set() },
    limiter() {},
    createJellyfin(options) {
      return {
        ...options,
        login: async () => { if(loginFails) throw Error('synthetic private upstream error'); return result(admin); },
        quickStatus: async () => { if(quickFails) throw Error('synthetic private upstream error'); return { Authenticated: authenticated }; },
        quickFinish: async () => result(admin),
        logout: async () => {
          logouts.push(options);
          if (logoutFails) throw Error('synthetic logout error');
        },
      };
    },
  });
  async function invoke(path, extra = {}) {
    const req = {
      headers: { cookie: 'jf_flow=synthetic-flow' },
      body: { flow: flow.id, csrf: flow.csrf, ...extra },
    };
    const res = {
      status(n) { this.code = n; return this; },
      set() { return this; },
      type() { return this; },
      send(html) { this.html = html; return this; },
      clearCookie() { return this; },
      redirect(code, location) { this.code = code; this.location = location; return this; },
    };
    await routes.get(path)(req, res);
    return res;
  }
  return { invoke, writes, logouts };
}

for (const [method, path, extra] of [
  ['password', '/oauth/connect', { server, method: 'password', username: 'test', password: 'synthetic-password' }],
  ['quick connect', '/oauth/quick', {}],
]) {
  test(`rejects admin via ${method} with explanatory error, revokes new session and persists no token`, async () => {
    const { invoke, writes, logouts } = setup();
    const response = await invoke(path, extra);
    assert.equal(response.code, 200);
    assert.match(response.html, /conta Jellyfin autorizada é administradora/);
    assert.match(response.html, /role="alert"/);
    assert.match(response.html, /value="https:\/\/music.example.com"/);
    assert.doesNotMatch(response.html, /synthetic-access-token|synthetic-password|synthetic-secret/);
    assert.equal(writes.length, 0);
    assert.equal(logouts.length, 1);
    assert.equal(logouts[0].token, 'synthetic-access-token');
    assert.equal(logouts[0].server, server);
  });

  test(`non-admin via ${method} completes code grant without revoking session`, async () => {
    const { invoke, writes, logouts } = setup({ admin: false });
    const response = await invoke(path, extra);
    assert.equal(response.code, 303);
    assert.equal(new URL(response.location).searchParams.get('state'), 'synthetic-state');
    assert.ok(writes.some(w => w.sql.startsWith('INSERT INTO connections')));
    assert.ok(writes.some(w => w.sql.startsWith('INSERT INTO auth_codes')));
    assert.equal(logouts.length, 0);
    assert.doesNotMatch(response.location, /synthetic-access-token/);
  });
}

test('rejection remains fail-closed if new session cannot be revoked', async () => {
  const { invoke, writes, logouts } = setup({ logoutFails: true });
  const response = await invoke('/oauth/quick');
  assert.equal(response.code, 200);
  assert.match(response.html, /administradora/);
  assert.equal(writes.length, 0);
  assert.equal(logouts.length, 1);
});

test('password failure renders a visible retry form without exposing upstream details', async () => {
  const { invoke, writes } = setup({ loginFails: true });
  const response = await invoke('/oauth/connect', { server, method: 'password', username: 'test', password: 'synthetic-password' });
  assert.equal(response.code, 200);
  assert.match(response.html, /role="alert"/);
  assert.match(response.html, /Verifique o endereço HTTPS/);
  assert.doesNotMatch(response.html, /synthetic-password|synthetic private upstream error/);
  assert.equal(writes.length, 0);
});

test('pending Quick Connect shows retry status with no secret', async () => {
  const { invoke, writes } = setup({ authenticated: false });
  const response = await invoke('/oauth/quick');
  assert.equal(response.code, 200);
  assert.match(response.html, /role="status"/);
  assert.match(response.html, /Aguardando autorização/);
  assert.match(response.html, /123456/);
  assert.doesNotMatch(response.html, /synthetic-secret/);
  assert.equal(writes.length, 0);
});

test('expired or failed Quick Connect returns a visible retry form', async () => {
  const { invoke } = setup({ quickFails: true });
  const response = await invoke('/oauth/quick');
  assert.equal(response.code, 200);
  assert.match(response.html, /role="alert"/);
  assert.match(response.html, /Quick Connect expirou ou falhou/);
  assert.doesNotMatch(response.html, /synthetic-secret|synthetic private upstream error/);
});

test('invalid CSRF retains HTTP error and does not proceed', async () => {
  const { invoke, writes, logouts } = setup();
  const response = await invoke('/oauth/quick', { csrf: 'invalid' });
  assert.equal(response.code, 400);
  assert.equal(writes.length, 0);
  assert.equal(logouts.length, 0);
});
