import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DESIGN_SYSTEM_CSS = fs.readFileSync(path.join(__dirname, 'design-system.css'), 'utf8');

export const FORMA_TOKENS = Object.freeze({
  canvas: '#0A0A0B',
  surface: '#121214',
  surface2: '#18181B',
  line: '#242428',
  lineStrong: '#35353B',
  text: '#EDEDED',
  muted: '#A1A1AA',
  dim: '#71717A',
  accent: '#E07B55',
  success: '#34D399',
  warn: '#F59E0B',
  danger: '#EF4444',
});

export function maskLicenseKey(key) {
  const raw = String(key || '').trim();
  const parts = raw.split('.');
  if (parts.length !== 3) return raw ? `${raw.slice(0, 10)}…${raw.slice(-4)}` : '';
  const [prefix, payload, sig] = parts;
  const head = payload.slice(0, 6);
  const tail = sig.slice(-6);
  return `${prefix}.${head}…${tail}`;
}

export function formatShortDevice(deviceId) {
  const clean = String(deviceId || '').trim();
  if (/^[a-f0-9]{16,}$/i.test(clean)) {
    return `FRM-${clean.slice(0, 4).toUpperCase()}-${clean.slice(4, 8).toUpperCase()}`;
  }
  return clean ? clean.slice(0, 16) : 'Unbound';
}

export function formaMarkSvg(size = 24) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
  <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="4" fill="#121214" stroke="#35353B" stroke-width="1.5"/>
  <path d="M9 8h14v3.5H13v3.5h8v3.5h-8V24H9V8Z" fill="#EDEDED"/>
  <rect x="20" y="20" width="4" height="4" rx="1" fill="#E07B55"/>
</svg>`;
}
