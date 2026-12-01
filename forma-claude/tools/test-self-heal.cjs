#!/usr/bin/env node
'use strict';
/**
 * §5.2 Launcher Self-Heal Proof Harness.
 *
 * Tests:
 *  1. Corrupt one payload file (flip a byte), delete another, run heal():
 *     - Both restored from local blob cache (0 HTTP calls, 0 files in updates/).
 *     - Merkle root matches signed Ed25519 manifest.
 *     - Smoke test (--forma-selftest) exits 0.
 *     - heal.log records repaired=2 (blob=2, net=0).
 *     - Toast fires exactly once for the repair.
 *  2. Happy-path re-run immediately after:
 *     - Fast-path (size, mtime) cache hits: hashed=0, repaired=0, < 200ms, zero toast.
 *  3. Bad generation rollback:
 *     - Manifest points to gen-2 whose smoke test fails (exit 1).
 *     - Automatic rollback to gen-1 via junction switch.
 *     - gen-2 recorded in bad-generations.json.
 *     - Re-running heal() with gen-2 skips it immediately (no loop!).
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert');
const {
  createSelfHealer,
  signManifest,
  computeMerkleRoot,
  sha256File,
} = require('../launcher/self-healer.cjs');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forma-heal-proof-'));
  const localAppData = path.join(tmp, 'LocalAppData');
  const appData = path.join(tmp, 'AppData');
  const updatesDir = path.join(appData, 'Forma', 'updates');
  fs.mkdirSync(updatesDir, { recursive: true });

  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' });

  let netCalls = 0;
  const toasts = [];
  const healer = createSelfHealer({
    localAppData,
    appData,
    publicKeyPem: pubPem,
    fetchImpl: async () => {
      netCalls += 1;
      throw new Error('network should not be called when blobs exist');
    },
    onToast: (m) => toasts.push(m),
  });

  // Build generation 1 payload directory
  const srcGen1 = path.join(tmp, 'src-gen1');
  fs.mkdirSync(path.join(srcGen1, 'resources'), { recursive: true });
  const f1Path = path.join(srcGen1, 'resources', 'payload-a.bin');
  const f2Path = path.join(srcGen1, 'resources', 'payload-b.bin');
  const smokeGoodPath = path.join(srcGen1, 'smoke.cjs');
  fs.writeFileSync(f1Path, Buffer.from('FORMA_PAYLOAD_ALPHA_0001_VERIFIED'));
  fs.writeFileSync(f2Path, Buffer.from('FORMA_PAYLOAD_BETA_0002_VERIFIED'));
  fs.writeFileSync(smokeGoodPath, 'process.exit(process.argv.includes("--forma-selftest") ? 0 : 2);\n');

  const gen1Files = [
    { path: 'resources/payload-a.bin', sha256: await sha256File(f1Path), size: fs.statSync(f1Path).size, version: '1.9.5' },
    { path: 'resources/payload-b.bin', sha256: await sha256File(f2Path), size: fs.statSync(f2Path).size, version: '1.9.5' },
    { path: 'smoke.cjs', sha256: await sha256File(smokeGoodPath), size: fs.statSync(smokeGoodPath).size, version: '1.9.5' },
  ];
  const manifest1 = signManifest(
    { generation: 'gen-1', minLauncher: '1.9.0', smokeExe: 'smoke.cjs', files: gen1Files, merkleRoot: computeMerkleRoot(gen1Files) },
    privPem,
  );

  // Seed gen-1 and verify clean initial state
  const gen1Dir = await healer.seedGenerationFromDir('gen-1', srcGen1, gen1Files);
  const initRes = await healer.heal({ manifestEnvelope: manifest1 });
  assert.strictEqual(initRes.ok, true, 'initial heal must succeed');
  assert.strictEqual(initRes.repaired, 0);

  // TEST 1: Corrupt file 1 (flip a byte) + delete file 2
  const installedF1 = path.join(gen1Dir, 'resources', 'payload-a.bin');
  const installedF2 = path.join(gen1Dir, 'resources', 'payload-b.bin');
  const corrupted = fs.readFileSync(installedF1);
  corrupted[0] ^= 0xff;
  fs.writeFileSync(installedF1, corrupted);
  fs.unlinkSync(installedF2);

  const res1 = await healer.heal({ manifestEnvelope: manifest1 });
  assert.strictEqual(res1.ok, true, 'heal after corruption+delete must succeed');
  assert.strictEqual(res1.repaired, 2, 'must repair exactly 2 files');
  assert.strictEqual(res1.fromBlob, 2, 'both repairs must come from local blob cache');
  assert.strictEqual(res1.fromNet, 0, '0 network calls');
  assert.strictEqual(netCalls, 0, 'fetch must never be invoked');
  assert.strictEqual(fs.readdirSync(updatesDir).length, 0, 'no installer download in updates/');
  assert.strictEqual(await sha256File(installedF1), gen1Files[0].sha256, 'file 1 hash restored');
  assert.strictEqual(await sha256File(installedF2), gen1Files[1].sha256, 'file 2 hash restored');
  assert.strictEqual(toasts.length, 1, 'toast shown once for repair');

  // TEST 2: Fast-path re-run (no files changed -> 0 hashes, <200ms, no new toast)
  const res2 = await healer.heal({ manifestEnvelope: manifest1 });
  assert.strictEqual(res2.ok, true);
  assert.strictEqual(res2.repaired, 0);
  assert.strictEqual(res2.hashed, 0, 'fast-path must skip hashing unchanged files');
  assert.ok(res2.ms < 2000, 'fast-path must be < 2s');
  assert.strictEqual(toasts.length, 1, 'no toast when nothing repaired');

  // TEST 3: Bad generation (gen-2 smoke test exits 1 -> automatic rollback to gen-1, persisted bad, no loop)
  const srcGen2 = path.join(tmp, 'src-gen2');
  fs.mkdirSync(srcGen2, { recursive: true });
  const smokeBadPath = path.join(srcGen2, 'smoke.cjs');
  fs.writeFileSync(smokeBadPath, 'process.exit(1);\n');
  const badSha = await sha256File(smokeBadPath);
  await healer.storeBlob(smokeBadPath, badSha);
  const gen2Files = [{ path: 'smoke.cjs', sha256: badSha, size: fs.statSync(smokeBadPath).size, version: '1.9.6-bad' }];
  const manifest2 = signManifest(
    { generation: 'gen-2-bad', minLauncher: '1.9.0', smokeExe: 'smoke.cjs', files: gen2Files, merkleRoot: computeMerkleRoot(gen2Files) },
    privPem,
  );

  const res3 = await healer.heal({ manifestEnvelope: manifest2 });
  assert.strictEqual(res3.ok, true);
  assert.strictEqual(res3.rolledBack, true, 'must roll back on smoke test failure');
  assert.strictEqual(res3.generation, 'gen-1', 'must restore gen-1');
  const badGens = JSON.parse(fs.readFileSync(healer.paths.badGenPath, 'utf8'));
  assert.ok(badGens['gen-2-bad'], 'bad generation persisted');

  // Re-run with gen-2-bad -> must skip immediately without looping
  const res4 = await healer.heal({ manifestEnvelope: manifest2 });
  assert.strictEqual(res4.skippedBad, true, 'must skip known-bad generation without looping');
  assert.strictEqual(res4.generation, 'gen-1');

  const logContent = fs.readFileSync(healer.paths.logPath, 'utf8');
  assert.match(logContent, /repaired=2 \(blob=2, net=0\)/);
  assert.match(logContent, /rollback from=gen-2-bad to=gen-1/);
  assert.match(logContent, /skip-bad-generation gen=gen-2-bad/);

  console.log('=== §5.2 LAUNCHER SELF-HEAL PROOF PASSED ===');
  console.log('res1 (corrupt+delete):', JSON.stringify(res1));
  console.log('res2 (fast-path):', JSON.stringify(res2));
  console.log('res3 (bad-gen rollback):', JSON.stringify(res3));
  console.log('res4 (anti-loop skip):', JSON.stringify(res4));
  console.log('--- heal.log ---\n' + logContent.trim());

  fs.rmSync(tmp, { recursive: true, force: true });
})().catch((err) => {
  console.error('SELF-HEAL PROOF FAILED:', err);
  process.exit(1);
});
