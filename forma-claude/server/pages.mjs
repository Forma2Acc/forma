import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHARED_CSS_PATH = path.resolve(__dirname, '..', 'shared', 'design-system.css');
const DESIGN_CSS = fs.existsSync(SHARED_CSS_PATH) ? fs.readFileSync(SHARED_CSS_PATH, 'utf8') : '';

const CORE_ORIGIN = (process.env.CORE_GATEWAY_URL || 'https://forma-core-production.up.railway.app').replace(/\/+$/, '');

export const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);

export function maskKey(key) {
  const raw = String(key || '').trim();
  const parts = raw.split('.');
  if (parts.length !== 3) return raw ? `${raw.slice(0, 10)}…${raw.slice(-4)}` : '';
  return `${parts[0]}.${parts[1].slice(0, 6)}…${parts[2].slice(-6)}`;
}

export function shortDeviceId(device) {
  const s = String(device || '').trim();
  if (/^[a-f0-9]{16,}$/i.test(s)) return `FRM-${s.slice(0, 4).toUpperCase()}-${s.slice(4, 8).toUpperCase()}`;
  return s ? s.slice(0, 20) : 'Unbound';
}

function logoSvg() {
  return `<svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden="true">
  <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="4" fill="#121214" stroke="#35353B" stroke-width="1.5"/>
  <path d="M9 8h14v3.5H13v3.5h8v3.5h-8V24H9V8Z" fill="#EDEDED"/>
  <rect x="20" y="20" width="4" height="4" rx="1" fill="#E07B55"/>
</svg>`;
}

const PAGE_CSS = `${DESIGN_CSS}
.f-key-controls { display: flex; align-items: center; gap: 8px; flex: none; }
.f-key-text { flex: 1; min-width: 0; overflow-wrap: anywhere; user-select: all; }
.f-btn-sm { height: 32px; padding: 0 10px; font-size: 12px; font-family: var(--f-mono); }
.f-fallback { margin-top: 24px; padding-top: 20px; border-top: 1px solid var(--f-line); }
.f-fallback-title { margin: 0 0 4px; font-size: 14px; font-weight: 500; color: var(--f-text); }
.f-fallback-sub { margin: 0 0 12px; font-size: 13px; color: var(--f-muted); }
.f-stepper { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; margin-bottom: 20px; }
@media (max-width: 480px) { .f-stepper { grid-template-columns: 1fr; } }
.f-step-cell { padding: 10px 12px; border: 1px solid var(--f-line); border-radius: var(--f-r-sm); background: var(--f-canvas); font: 500 12px/1.3 var(--f-mono); color: var(--f-dim); }
.f-step-cell[data-state="active"] { border-color: var(--f-accent); color: var(--f-text); }
.f-step-cell[data-state="done"] { border-color: var(--f-success); color: var(--f-success); }
.f-hidden { display: none !important; }
`;

function shell({ title, eyebrow, heading, lede, body, current = 'claude', stateScript = '' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0A0A0B">
<title>${esc(title)}</title>
<style>${PAGE_CSS}</style>
</head>
<body>
<div class="f-shell">
  <header class="f-header">
    <a class="f-brand" href="/get-key">
      ${logoSvg()}
      <span><span class="f-brand-name">Forma Claude</span><span class="f-brand-sub">Key Gateway</span></span>
    </a>
    <nav class="f-nav" aria-label="Forma surfaces">
      <a href="${esc(CORE_ORIGIN)}/">Portal</a>
      <a href="${esc(CORE_ORIGIN)}/get-key"${current === 'qwen' ? ' aria-current="page"' : ''}>Qwen</a>
      <a href="${esc(CORE_ORIGIN)}/get-key/code"${current === 'code' ? ' aria-current="page"' : ''}>Code</a>
      <a href="/get-key"${current === 'claude' ? ' aria-current="page"' : ''}>Claude</a>
      <a href="/download"${current === 'download' ? ' aria-current="page"' : ''}>Download</a>
    </nav>
  </header>

  <main>
    <p class="f-eyebrow">${esc(eyebrow)}</p>
    <h1 class="f-h1">${esc(heading)}</h1>
    ${lede ? `<p class="f-lede">${esc(lede)}</p>` : ''}
    <section class="f-surface f-state-panel f-state-enter" id="key-surface" aria-live="polite">
      ${body}
    </section>
  </main>

  <footer class="f-footer">
    <span>Your key is bound to this device. It renews while you use it.</span>
    <a href="https://discord.gg/MqwFSTEdkF" rel="noreferrer">Discord</a>
  </footer>
</div>
${stateScript}
</body>
</html>`;
}

function keyDisplayBlock({ key, expiresAt, device = '', tier = 'Standard', statusTone = 'ok', statusLabel = 'Valid key', download = '/download' }) {
  const masked = maskKey(key);
  const devShort = shortDeviceId(device);
  const expMs = expiresAt ? Number(expiresAt) : 0;
  return `<div class="f-status-row">
    <span class="f-status-pill" id="status-pill" data-tone="${esc(statusTone)}"><span class="f-dot"></span><span id="status-text">${esc(statusLabel)}</span></span>
    <span class="f-countdown" id="countdown" data-exp="${esc(expMs)}">${expMs ? 'Calculating…' : '5h rolling'}</span>
  </div>
  <div class="f-label">Access key</div>
  <div class="f-key-field">
    <span class="f-key-text" id="key-text" data-masked="${esc(masked)}" data-full="${esc(key)}" data-revealed="0">${esc(masked)}</span>
    <span class="f-key-controls">
      <button type="button" class="f-btn f-btn-ghost f-btn-sm" id="reveal-btn" aria-pressed="false">Reveal</button>
    </span>
  </div>
  <div class="f-actions">
    <button type="button" class="f-btn f-btn-primary" id="copy-btn">Copy key</button>
    ${download ? `<a class="f-btn f-btn-ghost" href="${esc(download)}">Download Forma Claude</a>` : ''}
  </div>
  <div class="f-kv-grid">
    <div><div class="f-kv-label">Bound device</div><div class="f-kv-val" id="device-val">${esc(devShort)}</div></div>
    <div><div class="f-kv-label">Window</div><div class="f-kv-val">${esc(tier)} · 5h rolling</div></div>
  </div>
  <script>
  (() => {
    const keyEl = document.getElementById('key-text');
    const revBtn = document.getElementById('reveal-btn');
    const copyBtn = document.getElementById('copy-btn');
    const cdEl = document.getElementById('countdown');
    const full = keyEl ? keyEl.dataset.full || '' : '';
    const masked = keyEl ? keyEl.dataset.masked || '' : '';
    if (revBtn && keyEl) {
      revBtn.addEventListener('click', () => {
        const next = keyEl.dataset.revealed !== '1';
        keyEl.dataset.revealed = next ? '1' : '0';
        keyEl.textContent = next ? full : masked;
        revBtn.textContent = next ? 'Mask' : 'Reveal';
        revBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
      });
    }
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        copyBtn.textContent = 'Copying…';
        copyBtn.disabled = true;
        try {
          await navigator.clipboard.writeText(full);
        } catch {
          const ta = document.createElement('textarea');
          ta.value = full;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); } catch {}
          ta.remove();
        }
        copyBtn.disabled = false;
        copyBtn.textContent = 'Copied';
        setTimeout(() => { copyBtn.textContent = 'Copy key'; }, 1800);
      });
    }
    function tick() {
      if (!cdEl) return;
      const exp = Number(cdEl.dataset.exp || 0);
      if (!exp) return;
      const left = exp - Date.now();
      if (left <= 0) { cdEl.textContent = 'Expired'; return; }
      const s = Math.floor(left / 1000);
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sc = s % 60;
      cdEl.textContent = h > 0 ? h + 'h ' + String(m).padStart(2, '0') + 'm left' : m + 'm ' + String(sc).padStart(2, '0') + 's left';
    }
    tick();
    setInterval(tick, 1000);
  })();
  </script>`;
}

function stepperHtml(curStep = 1, totalSteps = 2, completedAll = false) {
  const total = Math.max(1, Math.min(3, Number(totalSteps) || 2));
  const cur = completedAll ? total : Math.max(1, Math.min(total, Number(curStep) || 1));
  const cells = Array.from({ length: total }, (_, idx) => {
    const n = idx + 1;
    const state = completedAll || n < cur ? 'done' : n === cur ? 'active' : 'pending';
    const label = state === 'done' ? `Step ${n} verified` : state === 'active' ? `Step ${n} active` : `Step ${n} pending`;
    return `<div class="f-step-cell" data-state="${state}">${label}</div>`;
  }).join('');
  return `<div class="f-stepper" role="list">${cells}</div>`;
}

export function existingPage(key, meta = {}, { download = '/download' } = {}) {
  return shell({
    title: 'Forma Claude — Active Key',
    eyebrow: 'Forma Claude · Active Session',
    heading: 'Your key is active',
    lede: 'Your key is bound to this device. It renews while you use it.',
    body: keyDisplayBlock({
      key,
      expiresAt: meta.expiresAt || 0,
      device: meta.installation || meta.device || '',
      tier: meta.tier || 'Standard',
      statusTone: 'ok',
      statusLabel: 'Active key',
      download,
    }),
  });
}

export function resultPage(key, meta = {}, { download = '/download' } = {}) {
  return shell({
    title: 'Forma Claude — Key Issued',
    eyebrow: 'Forma Claude · Checkpoint Complete',
    heading: 'Access key ready',
    lede: 'Copy this key and paste it into Forma Claude. It binds to your device on first activation.',
    body: keyDisplayBlock({
      key,
      expiresAt: meta.expiresAt || (Date.now() + 5 * 3600_000),
      device: meta.installation || meta.device || '',
      tier: meta.tier || 'Standard',
      statusTone: 'ok',
      statusLabel: 'Issued',
      download,
    }),
  });
}

export function stepPage(meta = {}, { download = '/download' } = {}) {
  const done = Math.max(1, Number(meta.completedSteps || 1));
  const total = Math.max(done + 1, Number(meta.totalSteps || 2));
  const nextStep = Math.min(total, done + 1);
  const nextUrl = meta.nextUrl || '/get-key/start';
  return shell({
    title: `Forma Claude — Checkpoint ${nextStep} of ${total}`,
    eyebrow: `Forma Claude · Checkpoint ${nextStep} of ${total}`,
    heading: `Step ${done} verified`,
    lede: `Complete checkpoint ${nextStep} of ${total} in this browser to receive your key.`,
    body: `<div class="f-status-row">
      <span class="f-status-pill" data-tone="accent"><span class="f-dot"></span><span>In progress</span></span>
      <span class="f-countdown">${done} / ${total} complete</span>
    </div>
    ${stepperHtml(nextStep, total, false)}
    <div class="f-actions">
      <a class="f-btn f-btn-primary" href="${esc(nextUrl)}">Continue to checkpoint ${nextStep}</a>
      ${download ? `<a class="f-btn f-btn-ghost" href="${esc(download)}">Download</a>` : ''}
    </div>
    <div class="f-fallback">
      <p class="f-fallback-title">Landed on a different address after the checkpoint?</p>
      <p class="f-fallback-sub">Paste the full address containing ?hash= to complete verification here.</p>
      <input class="f-input" id="landed-input" type="text" spellcheck="false" autocomplete="off" placeholder="https://…?hash=…">
      <div class="f-actions">
        <button type="button" class="f-btn" id="claim-btn">Verify address</button>
      </div>
      <div class="f-alert f-hidden" id="claim-err" data-tone="danger"></div>
    </div>
    <script>
    (() => {
      const btn = document.getElementById('claim-btn');
      const inp = document.getElementById('landed-input');
      const err = document.getElementById('claim-err');
      if (!btn || !inp) return;
      btn.addEventListener('click', () => {
        const val = inp.value.trim();
        if (!val) { err.textContent = 'Paste the landed URL first.'; err.classList.remove('f-hidden'); return; }
        location.href = '/get-key/claim?u=' + encodeURIComponent(val);
      });
    })();
    </script>`,
  });
}

export function expiredPage({ download = '/download', device = '' } = {}) {
  const startHref = device ? `/get-key/start?installation=${encodeURIComponent(device)}` : '/get-key/start';
  return shell({
    title: 'Forma Claude — Key Expired',
    eyebrow: 'Forma Claude · Expired',
    heading: 'Key expired',
    lede: 'Your 5-hour session window ended while idle. Complete the checkpoint to issue a new key.',
    body: `<div class="f-status-row">
      <span class="f-status-pill" data-tone="warn"><span class="f-dot"></span><span>Expired</span></span>
      <span class="f-countdown">0m 00s left</span>
    </div>
    <div class="f-alert" data-tone="warn">Previous key is no longer active. Your local chat archive remains on this PC.</div>
    <div class="f-actions">
      <a class="f-btn f-btn-primary" href="${esc(startHref)}">Get a new key</a>
      ${download ? `<a class="f-btn f-btn-ghost" href="${esc(download)}">Download Forma Claude</a>` : ''}
    </div>`,
  });
}

export function revokedPage({ reason = 'This key was revoked by Forma.', device = '' } = {}) {
  const startHref = device ? `/get-key/start?installation=${encodeURIComponent(device)}` : '/get-key/start';
  return shell({
    title: 'Forma Claude — Key Revoked',
    eyebrow: 'Forma Claude · Revoked',
    heading: 'Key revoked',
    lede: reason,
    body: `<div class="f-status-row">
      <span class="f-status-pill" data-tone="danger"><span class="f-dot"></span><span>Revoked</span></span>
      <span class="f-countdown">Access disabled</span>
    </div>
    <div class="f-alert" data-tone="danger">${esc(reason)}</div>
    <div class="f-actions">
      <a class="f-btn f-btn-primary" href="${esc(startHref)}">Request a new key</a>
      <a class="f-btn f-btn-ghost" href="https://discord.gg/MqwFSTEdkF" rel="noreferrer">Support</a>
    </div>`,
  });
}

export function downloadPage({ assetUrl = '/download', version = 'latest', sha256 = '' } = {}) {
  return shell({
    title: 'Forma Claude — Download',
    eyebrow: 'Forma Claude · Release',
    heading: 'Download Forma Claude',
    lede: 'Signed desktop build with local chat archive and limit reset.',
    current: 'download',
    body: `<div class="f-status-row">
      <span class="f-status-pill" data-tone="ok"><span class="f-dot"></span><span>Verified build</span></span>
      <span class="f-countdown">v${esc(version)}</span>
    </div>
    <div class="f-actions">
      <a class="f-btn f-btn-primary" href="${esc(assetUrl)}">Download installer</a>
      <a class="f-btn f-btn-ghost" href="/get-key">Get a key</a>
    </div>
    <div class="f-kv-grid">
      <div><div class="f-kv-label">Platform</div><div class="f-kv-val">Windows x64</div></div>
      <div><div class="f-kv-label">SHA-256</div><div class="f-kv-val">${esc(sha256 ? sha256.slice(0, 16) + '…' : 'Verified on download')}</div></div>
    </div>`,
  });
}

export function keyPage({ checkpoint = 'linkvertise', steps = 2, cooldown = null, notice: extra = '', download = '/download' } = {}) {
  const totalSteps = checkpoint === 'direct' ? 1 : Math.max(1, Math.min(3, Number(steps) || 2));
  const alertHtml = cooldown
    ? `<div class="f-alert" data-tone="warn">Rate limited. Try again after ${esc(cooldown)}.</div>`
    : extra
      ? `<div class="f-alert" data-tone="danger">${esc(extra)}</div>`
      : '';

  const fallback =
    checkpoint === 'direct'
      ? ''
      : `<div class="f-fallback">
      <p class="f-fallback-title">Landed on a different page after a checkpoint?</p>
      <p class="f-fallback-sub">Paste the full address containing ?hash= from your browser bar to claim your key.</p>
      <input class="f-input" id="landed" type="text" spellcheck="false" autocomplete="off" placeholder="https://…?hash=…">
      <div class="f-actions">
        <button type="button" class="f-btn" id="claim">Verify address</button>
      </div>
      <div class="f-alert f-hidden" id="claim-err" data-tone="danger"></div>
    </div>`;

  const clientScript = `<script>
  (() => {
    const params = new URLSearchParams(location.search);
    const installation = (params.get('installation') || params.get('device') || '').trim();
    const go = document.getElementById('go');
    const devVal = document.getElementById('device-val');
    const surface = document.getElementById('key-surface');
    const statusPill = document.getElementById('status-pill');
    const statusText = document.getElementById('status-text');
    const countdown = document.getElementById('countdown');

    if (installation && go) {
      go.href = '/get-key/start?installation=' + encodeURIComponent(installation);
    }
    if (installation && devVal) {
      devVal.textContent = /^[a-f0-9]{16,}$/i.test(installation)
        ? 'FRM-' + installation.slice(0, 4).toUpperCase() + '-' + installation.slice(4, 8).toUpperCase()
        : installation.slice(0, 20);
    }

    const claimBtn = document.getElementById('claim');
    const landed = document.getElementById('landed');
    const claimErr = document.getElementById('claim-err');
    if (claimBtn && landed) {
      claimBtn.addEventListener('click', () => {
        const val = landed.value.trim();
        if (!val) {
          claimErr.textContent = 'Paste the landed URL containing ?hash=.';
          claimErr.classList.remove('f-hidden');
          return;
        }
        claimErr.classList.add('f-hidden');
        location.href = '/get-key/claim?u=' + encodeURIComponent(val);
      });
    }

    function fmtLeft(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return 'Expired';
      const s = Math.floor(ms / 1000);
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sc = s % 60;
      return h > 0 ? h + 'h ' + String(m).padStart(2, '0') + 'm left' : m + 'm ' + String(sc).padStart(2, '0') + 's left';
    }

    function renderValidKey(data) {
      const masked = data.maskedKey || (data.key ? data.key.slice(0, 14) + '…' + data.key.slice(-6) : '');
      const full = data.key || '';
      const dev = data.shortDevice || (devVal ? devVal.textContent : 'Bound');
      surface.innerHTML = ''
        + '<div class="f-status-row">'
        + '<span class="f-status-pill" data-tone="ok"><span class="f-dot"></span><span>Active key</span></span>'
        + '<span class="f-countdown" id="live-cd">' + fmtLeft((data.expiresAt || 0) - Date.now()) + '</span>'
        + '</div>'
        + '<div class="f-label">Access key</div>'
        + '<div class="f-key-field">'
        + '<span class="f-key-text" id="dyn-key"></span>'
        + '<span class="f-key-controls"><button type="button" class="f-btn f-btn-ghost f-btn-sm" id="dyn-rev" aria-pressed="false">Reveal</button></span>'
        + '</div>'
        + '<div class="f-actions">'
        + '<button type="button" class="f-btn f-btn-primary" id="dyn-copy">Copy key</button>'
        + '<a class="f-btn f-btn-ghost" href="/download">Download Forma Claude</a>'
        + '</div>'
        + '<div class="f-kv-grid">'
        + '<div><div class="f-kv-label">Bound device</div><div class="f-kv-val" id="dyn-dev"></div></div>'
        + '<div><div class="f-kv-label">Window</div><div class="f-kv-val">5h rolling</div></div>'
        + '</div>';
      const kEl = document.getElementById('dyn-key');
      const rBtn = document.getElementById('dyn-rev');
      const cBtn = document.getElementById('dyn-copy');
      const dEl = document.getElementById('dyn-dev');
      const cd = document.getElementById('live-cd');
      kEl.textContent = masked;
      dEl.textContent = dev;
      let revealed = false;
      rBtn.addEventListener('click', () => {
        revealed = !revealed;
        kEl.textContent = revealed ? full : masked;
        rBtn.textContent = revealed ? 'Mask' : 'Reveal';
        rBtn.setAttribute('aria-pressed', revealed ? 'true' : 'false');
      });
      cBtn.addEventListener('click', async () => {
        cBtn.textContent = 'Copying…';
        cBtn.disabled = true;
        try { await navigator.clipboard.writeText(full); } catch {}
        cBtn.disabled = false;
        cBtn.textContent = 'Copied';
        setTimeout(() => { cBtn.textContent = 'Copy key'; }, 1800);
      });
      setInterval(() => {
        if (data.expiresAt) cd.textContent = fmtLeft(data.expiresAt - Date.now());
      }, 1000);
    }

    // key-status is cookie-bound: when the forma_inst cookie cannot reach it
    // the answer carries only maskedKey, so show it without reveal or copy.
    function renderMaskedKey(data) {
      surface.innerHTML = ''
        + '<div class="f-status-row">'
        + '<span class="f-status-pill" data-tone="ok"><span class="f-dot"></span><span>Active key</span></span>'
        + '<span class="f-countdown" id="live-cd">' + (data.expiresAt ? fmtLeft(data.expiresAt - Date.now()) : '5h rolling') + '</span>'
        + '</div>'
        + '<div class="f-label">Access key</div>'
        + '<div class="f-key-field">'
        + '<span class="f-key-text" id="dyn-key"></span>'
        + '</div>'
        + '<div class="f-actions">'
        + '<a class="f-btn f-btn-ghost" href="/download">Download Forma Claude</a>'
        + '</div>'
        + '<div class="f-alert" data-tone="ok">Open the Forma Claude app to copy your full key.</div>'
        + '<div class="f-kv-grid">'
        + '<div><div class="f-kv-label">Bound device</div><div class="f-kv-val" id="dyn-dev"></div></div>'
        + '<div><div class="f-kv-label">Window</div><div class="f-kv-val">5h rolling</div></div>'
        + '</div>';
      document.getElementById('dyn-key').textContent = data.maskedKey || '';
      document.getElementById('dyn-dev').textContent = data.shortDevice || (devVal ? devVal.textContent : 'Bound');
      const cd = document.getElementById('live-cd');
      setInterval(() => {
        if (data.expiresAt) cd.textContent = fmtLeft(data.expiresAt - Date.now());
      }, 1000);
    }

    // Preview states for automated screenshot verification (?state=idle|checking|valid|expired|revoked|error|rate-limited)
    const preview = params.get('state');
    if (preview) {
      if (preview === 'valid') {
        renderValidKey({
          key: 'FORMA1.eyJ2IjoxLCJpZCI6ImRlbW8ta2V5In0.dGhpcy1pcy1hLWRlbW8tc2lnbmF0dXJlLWZvci1wcmV2aWV3',
          maskedKey: 'FORMA1.eyJ2Ij…preview',
          expiresAt: Date.now() + 4 * 3600_000 + 38 * 60_000,
          shortDevice: 'FRM-A1B2-C3D4',
        });
      } else if (preview === 'checking') {
        statusPill.dataset.tone = 'accent';
        statusText.textContent = 'Checking';
        countdown.textContent = 'Checking device…';
      } else if (preview === 'expired') {
        statusPill.dataset.tone = 'warn';
        statusText.textContent = 'Expired';
        countdown.textContent = '0m 00s left';
        const al = document.createElement('div');
        al.className = 'f-alert';
        al.dataset.tone = 'warn';
        al.textContent = 'Your previous key expired. Start the checkpoint to issue a new key.';
        surface.insertBefore(al, surface.children[1]);
      } else if (preview === 'revoked') {
        statusPill.dataset.tone = 'danger';
        statusText.textContent = 'Revoked';
        countdown.textContent = 'Disabled';
        const al = document.createElement('div');
        al.className = 'f-alert';
        al.dataset.tone = 'danger';
        al.textContent = 'This key was revoked. Request a new key below.';
        surface.insertBefore(al, surface.children[1]);
      } else if (preview === 'error' || preview === 'network-error') {
        statusPill.dataset.tone = 'danger';
        statusText.textContent = 'Network error';
        countdown.textContent = 'Offline';
        const al = document.createElement('div');
        al.className = 'f-alert';
        al.dataset.tone = 'danger';
        al.textContent = 'Could not reach the Forma key service. Check your connection and retry.';
        surface.insertBefore(al, surface.children[1]);
      } else if (preview === 'rate-limited') {
        statusPill.dataset.tone = 'warn';
        statusText.textContent = 'Rate limited';
        countdown.textContent = 'Wait 60s';
        const al = document.createElement('div');
        al.className = 'f-alert';
        al.dataset.tone = 'warn';
        al.textContent = 'Too many requests from this network. Wait 60 seconds and retry.';
        surface.insertBefore(al, surface.children[1]);
      }
      return;
    }

    // Live check for existing active key so returning users never hit a cooldown
    if (installation && typeof fetch === 'function') {
      statusText.textContent = 'Checking';
      fetch('/api/key-status?installation=' + encodeURIComponent(installation), { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data && data.ok && data.existing && data.key) {
            renderValidKey(data);
          } else if (data && data.ok && data.existing && data.maskedKey) {
            renderMaskedKey(data);
          } else {
            statusText.textContent = 'Ready';
          }
        })
        .catch(() => {
          statusText.textContent = 'Ready';
        });
    }
  })();
  </script>`;

  return shell({
    title: 'Forma Claude — Get a Key',
    eyebrow: checkpoint === 'direct' ? 'Forma Claude · Direct Access' : `Forma Claude · ${totalSteps} Checkpoints`,
    heading: 'Get a Forma Claude key',
    lede: 'Your key is bound to this device. It renews while you use it.',
    body: `<div class="f-status-row">
      <span class="f-status-pill" id="status-pill" data-tone="accent"><span class="f-dot"></span><span id="status-text">Ready</span></span>
      <span class="f-countdown" id="countdown">5h rolling window</span>
    </div>
    ${checkpoint === 'direct' ? '' : stepperHtml(1, totalSteps, false)}
    ${alertHtml}
    <ol class="f-steps">
      <li><span class="f-step-num">01</span><span>${checkpoint === 'direct' ? 'Continue directly to mint a key.' : `Complete <strong>${totalSteps} Linkvertise checkpoints</strong> in this browser.`}</span></li>
      <li><span class="f-step-num">02</span><span>Return to this page after each step.</span></li>
      <li><span class="f-step-num">03</span><span>Copy your <strong>FORMA1</strong> key into Forma Claude.</span></li>
    </ol>
    <div class="f-actions">
      <a class="f-btn f-btn-primary" id="go" href="/get-key/start">${checkpoint === 'direct' ? 'Generate key' : `Start checkpoint 1 of ${totalSteps}`}</a>
      ${download ? `<a class="f-btn f-btn-ghost" href="${esc(download)}">Download Forma Claude</a>` : ''}
    </div>
    <div class="f-kv-grid">
      <div><div class="f-kv-label">Device binding</div><div class="f-kv-val" id="device-val">Binds on activation</div></div>
      <div><div class="f-kv-label">Renewal policy</div><div class="f-kv-val">Slides +5h while open</div></div>
    </div>
    ${fallback}`,
    stateScript: clientScript,
  });
}

export function errorPage(message, hint = '') {
  return shell({
    title: 'Forma Claude — Notice',
    eyebrow: 'Forma Claude · Error',
    heading: 'Request could not be completed',
    lede: message || 'Something went wrong.',
    body: `<div class="f-status-row">
      <span class="f-status-pill" data-tone="danger"><span class="f-dot"></span><span>Error</span></span>
      <span class="f-countdown">Action required</span>
    </div>
    <div class="f-alert" data-tone="danger">${esc(message || 'Request failed.')}</div>
    ${hint ? `<p class="f-lede" style="margin-bottom:16px">${esc(hint)}</p>` : ''}
    <div class="f-actions">
      <a class="f-btn f-btn-primary" href="/get-key">Return to key page</a>
      <a class="f-btn f-btn-ghost" href="/download">Download</a>
    </div>`,
  });
}

export function notFoundPage() {
  return shell({
    title: 'Forma Claude — Not Found',
    eyebrow: 'Forma Claude · 404',
    heading: 'Page not found',
    lede: 'The requested path does not exist on this service.',
    body: `<div class="f-status-row">
      <span class="f-status-pill" data-tone="warn"><span class="f-dot"></span><span>404</span></span>
      <span class="f-countdown">Not found</span>
    </div>
    <div class="f-actions">
      <a class="f-btn f-btn-primary" href="/get-key">Open key page</a>
      <a class="f-btn f-btn-ghost" href="/download">Download</a>
    </div>`,
  });
}
