#!/usr/bin/env node
'use strict';
/**
 * Qwen ASAR Integrity Fuse Verifier & Re-Sealer Build Guard (D14, §9.4).
 *
 * Usage:
 *   node qwen-fuse-guard.cjs --check  "<qwen dir>"
 *   node qwen-fuse-guard.cjs --reseal "<qwen dir>"
 *
 * Exits 0 only when Qwen.exe's active embedded ASAR integrity SHA-256 matches
 * resources/app.asar's exact Electron header hash. Refuses to pass a mismatched build.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const FUSE_SENTINEL = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX', 'latin1');

function computeElectronAsarHeaderHash(asarPath) {
  const fd = fs.openSync(asarPath, 'r');
  try {
    const pre = Buffer.alloc(16);
    fs.readSync(fd, pre, 0, 16, 0);
    const headerStrLen = pre.readUInt32LE(12);
    if (headerStrLen <= 0 || headerStrLen > 128 * 1024 * 1024) {
      throw new Error(`invalid ASAR header string length: ${headerStrLen}`);
    }
    const hdrBuf = Buffer.alloc(headerStrLen);
    fs.readSync(fd, hdrBuf, 0, headerStrLen, 16);
    return crypto.createHash('sha256').update(hdrBuf).digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}

function inspectQwen(qwenDir) {
  const exePath = path.join(qwenDir, 'Qwen.exe');
  const asarPath = path.join(qwenDir, 'resources', 'app.asar');
  if (!fs.existsSync(exePath)) throw new Error(`Qwen.exe not found at ${exePath}`);
  if (!fs.existsSync(asarPath)) throw new Error(`app.asar not found at ${asarPath}`);

  const actualHash = computeElectronAsarHeaderHash(asarPath);
  const buf = fs.readFileSync(exePath);

  const fuseAt = buf.indexOf(FUSE_SENTINEL);
  let fuse4 = null;
  let fuse5 = null;
  if (fuseAt >= 0) {
    const base = fuseAt + FUSE_SENTINEL.length + 2;
    fuse4 = buf[base + 4] === 0x31 ? 1 : buf[base + 4] === 0x30 ? 0 : buf[base + 4];
    fuse5 = buf[base + 5] === 0x31 ? 1 : buf[base + 5] === 0x30 ? 0 : buf[base + 5];
  }

  // Locate ALL embedded Electron ASAR integrity JSON records in PE resources
  const needle = Buffer.from('"alg":"SHA256","value":"', 'ascii');
  const entries = [];
  let pos = 0;
  while ((pos = buf.indexOf(needle, pos)) !== -1) {
    const hashStart = pos + needle.length;
    const candidate = buf.slice(hashStart, hashStart + 64).toString('ascii');
    const context = buf.slice(Math.max(0, pos - 64), pos + needle.length + 72).toString('ascii');
    if (/^[a-f0-9]{64}$/i.test(candidate) && /app\.asar/i.test(context)) {
      entries.push({ offset: hashStart, hash: candidate.toLowerCase(), matchesActual: candidate.toLowerCase() === actualHash });
    }
    pos = hashStart + 64;
  }

  // Active Windows PE resource entry is the last record (or any matching record when multiple exist)
  const activeEntry = entries.length ? entries[entries.length - 1] : null;
  const ok = fuse4 === 0 ? true : Boolean(activeEntry && activeEntry.matchesActual);

  return {
    qwenDir,
    exePath,
    asarPath,
    fuse4_asarIntegrity: fuse4,
    fuse5_onlyAsar: fuse5,
    actualHeaderHash: actualHash,
    entries,
    activeHash: activeEntry ? activeEntry.hash : null,
    ok,
  };
}

function resealQwen(qwenDir) {
  const info = inspectQwen(qwenDir);
  if (!info.entries.length) {
    throw new Error('No embedded ASAR integrity record found inside Qwen.exe');
  }
  const backup = `${info.exePath}.fuse-backup`;
  if (!fs.existsSync(backup)) {
    fs.copyFileSync(info.exePath, backup);
  }
  const buf = fs.readFileSync(info.exePath);
  const replacement = Buffer.from(info.actualHeaderHash, 'ascii');
  for (const e of info.entries) {
    replacement.copy(buf, e.offset);
  }
  const tmp = `${info.exePath}.tmp`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, info.exePath);
  return inspectQwen(qwenDir);
}

if (require.main === module) {
  const mode = process.argv.includes('--reseal') ? 'reseal' : 'check';
  const idx = process.argv.indexOf(`--${mode}`);
  const dir = process.argv[idx + 1] || path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Qwen');
  try {
    const result = mode === 'reseal' ? resealQwen(dir) : inspectQwen(dir);
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) {
      console.error('QWEN FUSE GUARD FAILED: Qwen.exe embedded ASAR integrity hash does not match resources/app.asar');
      process.exit(1);
    }
  } catch (err) {
    console.error('QWEN FUSE GUARD ERROR:', err.message);
    process.exit(1);
  }
}

module.exports = { computeElectronAsarHeaderHash, inspectQwen, resealQwen };
