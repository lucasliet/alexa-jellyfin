// Server-rendered pages for Alexa's account-linking browser.
// No external assets, scripts, tracking or new network requests.
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

const style = `
  :root {
    color-scheme: dark;
    --surface: #202020;
    --background: #101010;
    --line: #414141;
    --text: #f5f5f5;
    --muted: #c3c3c3;
    --cyan: #00a4dc;
    --purple: #aa5cc3;
    --error: #ffd0d5;
  }
  *, *::before, *::after { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; padding: clamp(20px, 5vw, 64px) 16px;
    font: 16px/1.55 system-ui, -apple-system, sans-serif; color: var(--text);
    background: var(--background);
    display: grid; grid-template-columns: minmax(0, 1fr); place-items: center;
  }
  main { width: min(100%, 478px); min-width: 0; }
  .brand { display: flex; align-items: center; gap: 12px; margin: 0 0 20px; }
  .brand-icon {
    width: 42px; height: 42px; display: grid; place-items: center;
    flex: none;
  }
  .brand-icon svg { width: 42px; height: 42px; }
  .brand-name { font-size: 19px; font-weight: 750; letter-spacing: -.02em; }
  .brand-caption { font-size: 12px; font-weight: 500; color: var(--muted); }
  .card {
    padding: clamp(20px, 5vw, 32px); border: 1px solid var(--line);
    border-radius: 24px; background: var(--surface); box-shadow: 0 20px 65px #0005;
  }
  .eyebrow { color: var(--cyan); font-size: 12px; font-weight: 750; letter-spacing: .1em; text-transform: uppercase; margin: 0 0 8px; }
  h1 { font-size: clamp(25px, 7vw, 31px); line-height: 1.17; letter-spacing: -.035em; margin: 0 0 10px; }
  .intro, .hint, .privacy-note { color: var(--muted); }
  .intro { margin: 0 0 22px; font-size: 15px; }
  .field { display: flex; flex-direction: column; gap: 7px; margin: 0 0 18px; }
  label { color: var(--text); font-size: 14px; font-weight: 650; }
  input:not([type=hidden]) {
    width: 100%; background: #161616; border: 1px solid var(--line); color: var(--text);
    padding: 13px 14px; border-radius: 12px; font: inherit; min-height: 50px;
    transition: border-color .2s ease, box-shadow .2s ease;
  }
  input::placeholder { color: #a9a9a9; }
  input:focus { border-color: var(--cyan); outline: none; box-shadow: 0 0 0 3px #00a4dc33; }
  .hint { font-size: 12px; margin: 0; }
  .button {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    width: 100%; min-height: 50px; padding: 12px 16px; border: 1px solid var(--line);
    color: var(--text); border-radius: 12px; font: inherit; font-weight: 700; cursor: pointer;
    background: #303030; text-align: left; transition: transform .16s ease, filter .16s ease, box-shadow .16s ease;
  }
  .button.primary { background: #00a4dc; border-color: #00a4dc; color: #101010; box-shadow: 0 5px 18px #00a4dc24; }
  .button:hover { filter: brightness(1.12); }
  .button:active { transform: scale(.985); }
  .button:focus-visible, a:focus-visible { outline: 3px solid var(--cyan); outline-offset: 3px; }
  .button span:last-child { font-size: 19px; line-height: 1; }
  .quick-caption { margin: 8px 0 0; color: var(--muted); font-size: 13px; }
  .divider { display: flex; align-items: center; gap: 12px; margin: 24px 0 18px; color: var(--muted); font-size: 12px; font-weight: 650; }
  .divider::before, .divider::after { content: ''; height: 1px; background: var(--line); flex: 1; }
  .notice { color: var(--error); border: 1px solid #a85050; background: #392222; border-radius: 12px; padding: 12px 14px; margin: 0 0 20px; font-size: 14px; }
  .notice strong { display: block; margin-bottom: 4px; color: #fff0f2; }
  .waiting { color: #d7edff; border: 1px solid #397686; background: #17343e; border-radius: 12px; padding: 12px 14px; margin: 0 0 20px; font-size: 14px; }
  .code-panel { display: grid; place-items: center; margin: 22px 0; padding: 22px 16px; border: 1px solid #414141; border-radius: 16px; background: #161616; }
  .code-label { color: var(--muted); font-size: 12px; font-weight: 650; letter-spacing: .08em; text-transform: uppercase; }
  .code { display: block; font: 750 clamp(28px, 8vw, 40px)/1.3 ui-monospace, monospace; letter-spacing: .09em; color: #f5f5f5; margin-top: 6px; white-space: nowrap; user-select: all; }
  ol { padding-left: 23px; margin: 0 0 20px; color: var(--muted); font-size: 14px; }
  li + li { margin-top: 6px; }
  li strong { color: var(--text); }
  .privacy-note { font-size: 12px; margin: 17px 0 0; }
  .privacy-note strong { color: var(--text); }
  footer { text-align: center; margin: 18px 0 0; font-size: 12px; color: var(--muted); }
  a { color: #a9d8ff; text-underline-offset: 3px; }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; } }
`;

const brand = `<div class="brand"><span class="brand-icon" aria-hidden="true">
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">

  <defs>
    <linearGradient id="brand" gradientUnits="userSpaceOnUse" x1="100" y1="165" x2="424" y2="380">
      <stop stop-color="#AA5CC3"/><stop offset="1" stop-color="#00A4DC"/>
    </linearGradient>
  </defs>
  <path d="M256 90
    C280 90 309 135 342 191
    C380 255 419 328 430 375
    C441 423 396 435 256 435
    C116 435 71 423 82 375
    C93 328 132 255 170 191
    C203 135 232 90 256 90Z
    M256 159
    C240 159 209 205 183 251
    C154 302 134 346 132 374
    C130 391 159 397 256 397
    C353 397 382 391 380 374
    C378 346 358 302 329 251
    C303 205 272 159 256 159Z"
    fill="url(#brand)" fill-rule="evenodd"/>
  <path d="M256 248a54 54 0 1 0 54 54
    c0-30-24-54-54-54Z M285 348l-29 21v-13"
    fill="none" stroke="url(#brand)" stroke-width="19"
    stroke-linecap="round" stroke-linejoin="round"/>
</svg></span><div><div class="brand-name">Jellyfin</div><div class="brand-caption">Integração com Alexa</div></div></div>`;

function page(title, content) {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · Jellyfin</title><style>${style}</style></head>
<body><main>${brand}<section class="card">${content}</section>
<footer><a href="/privacy">Privacidade</a> &nbsp;·&nbsp; <a href="/terms">Termos</a><br>Integração independente, não oficial.</footer></main></body></html>`;
}

const fields = (flow) => `<input type="hidden" name="flow" value="${escape(flow.id)}"><input type="hidden" name="csrf" value="${escape(flow.csrf)}">`;
const alert = (notice) => notice ? `<div class="notice" role="alert"><strong>Não foi possível conectar</strong>${escape(notice)}</div>` : '';

export function form(flow, notice = '', server = '') {
  return page('Conecte seu Jellyfin', `
    <p class="eyebrow">Vinculação de conta</p>
    <h1>Conecte seu Jellyfin</h1>
    <p class="intro">Use sua biblioteca musical na Alexa. Conecte o servidor e escolha como entrar.</p>
    ${alert(notice)}
    <form method="post" action="/oauth/connect">
      ${fields(flow)}
      <div class="field">
        <label for="server">Endereço do servidor</label>
        <input id="server" name="server" type="url" inputmode="url" autocomplete="url" required placeholder="https://jellyfin.example.com" value="${escape(server)}" aria-describedby="server-hint">
        <p class="hint" id="server-hint">Use o endereço público HTTPS do seu Jellyfin.</p>
      </div>
      <button class="button primary" name="method" value="quick"><span>Conectar com Quick Connect</span><span aria-hidden="true">→</span></button>
      <p class="quick-caption">Recomendado. Autorize no Jellyfin sem informar sua senha aqui.</p>
      <div class="divider">ou entre com senha</div>
      <div class="field"><label for="username">Usuário</label><input id="username" name="username" autocomplete="username"></div>
      <div class="field"><label for="password">Senha</label><input id="password" name="password" type="password" autocomplete="current-password"></div>
      <button class="button" name="method" value="password"><span>Entrar</span><span aria-hidden="true">→</span></button>
    </form>
    <p class="privacy-note"><strong>Use uma conta sem privilégios administrativos.</strong> Ao conectar, você permite consultar sua biblioteca, criar playlists de sessão e transmitir áudio à Alexa por links temporários, sem compartilhar o token da sua conta Jellyfin.</p>
  `);
}

export function quickPage(flow, code, notice = '') {
  return page('Quick Connect', `
    <p class="eyebrow">Vinculação de conta</p>
    <h1>Autorize a conexão</h1>
    <p class="intro">Confirme o código abaixo no seu Jellyfin para continuar.</p>
    ${notice ? `<div class="waiting" role="status">${escape(notice)}</div>` : ''}
    <div class="code-panel"><span class="code-label">Código Quick Connect</span><output class="code" aria-label="Código Quick Connect">${escape(code)}</output></div>
    <ol><li>Abra o Jellyfin com uma <strong>conta comum</strong>.</li><li>Selecione <strong>Conexão rápida</strong> no menu do usuário e informe o código.</li><li>Volte aqui e continue após autorizar.</li></ol>
    <form method="post" action="/oauth/quick">${fields(flow)}<button class="button primary"><span>Já autorizei, continuar</span><span aria-hidden="true">→</span></button></form>
  `);
}
