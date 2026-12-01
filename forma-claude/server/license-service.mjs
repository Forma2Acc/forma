import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Forma Claude — license service.
 *
 * Everything that matters lives here, server-side:
 *   - key issuance (Ed25519 signed, FORMA1.<payload>.<sig>)
 *   - device binding on first activation
 *   - short-lived leases (15 min) that gate the protected module
 *   - revocation, extension, batch minting
 *
 * The client holds only the public key. Forging a key requires the private key,
 * which never leaves this process.
 */

const KEY_PREFIX = 'FORMA1';
const LEASE_PREFIX = 'FLEASE1';
const LEASE_TTL_MS = 15 * 60 * 1000;
const CLOCK_SKEW_MS = 60 * 1000;

/**
 * Every key carries a rolling access window. Each successful validation slides
 * the window forward, so a key that is in use never lapses; a key that is idle
 * for the whole window releases its seat and can be reissued by the checkpoint.
 */
const KEY_WINDOW_HOURS = Math.max(1, Number(process.env.KEY_WINDOW_HOURS || 5));
const KEY_WINDOW_MS = KEY_WINDOW_HOURS * 3_600_000;

function b64url(buf) {
  return Buffer.from(buf).toString('base64url');
}

function fromB64url(str) {
  return Buffer.from(String(str), 'base64url');
}

function loadOrCreateKeyPair(keyDir) {
  fs.mkdirSync(keyDir, { recursive: true });
  const privPath = path.join(keyDir, 'license-private.pem');
  const pubPath = path.join(keyDir, 'license-public.pem');
  if (fs.existsSync(privPath) && fs.existsSync(pubPath)) {
    return {
      privateKey: crypto.createPrivateKey(fs.readFileSync(privPath, 'utf8')),
      publicKey: crypto.createPublicKey(fs.readFileSync(pubPath, 'utf8')),
    };
  }
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(privPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  fs.writeFileSync(pubPath, publicKey.export({ type: 'spki', format: 'pem' }), { mode: 0o644 });
  return { privateKey, publicKey };
}

function sign(keyPair, payload) {
  return b64url(crypto.sign(null, Buffer.from(JSON.stringify(payload)), keyPair.privateKey));
}

function verifyWith(publicKey, payload, signature) {
  try {
    return crypto.verify(null, Buffer.from(JSON.stringify(payload)), publicKey, fromB64url(signature));
  } catch {
    return false;
  }
}

/**
 * Device ids are machine-generated (hex / base64url). New bindings must be at
 * least 8 characters of that alphabet; records already bound to a shorter
 * legacy device keep accepting that exact device.
 */
function isValidDeviceId(device) {
  const id = typeof device === 'string' ? device.trim() : '';
  return id.length >= 8 && /^[A-Za-z0-9_-]+$/.test(id);
}

/** Hours carried by a minted key payload, or null when it carries none. */
function payloadHours(payload) {
  const hours = Number(payload?.hours);
  return Number.isFinite(hours) && hours > 0 ? hours : null;
}

/**
 * Hard lifetime of a license record. Fresh activations stamp `hardExpiresAt`
 * from the key payload's `hours`; legacy records without one get it derived
 * from their activation time — never below the window they already hold, so
 * existing keys are not broken retroactively. Returns null for uncapped
 * records (no hours in the payload, or unlimited keys).
 */
function ensureHardExpiresAt(record, payload) {
  if (record.hardExpiresAt) return record.hardExpiresAt;
  if (record.unlimited) return null;
  const hours = payloadHours(payload);
  if (!hours) return null;
  const base = record.activatedAt || record.expiresAt || 0;
  record.hardExpiresAt = Math.max(base + hours * 3_600_000, record.expiresAt || 0);
  return record.hardExpiresAt;
}

/**
 * Storage adapter. Ships with a JSON file store so the service runs with zero
 * infrastructure; the interface is what a Mongo adapter must implement.
 *
 *   get(collection, id) -> object|null
 *   put(collection, id, value)
 *   all(collection) -> object[]
 *   del(collection, id)
 */
function createFileStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const cache = new Map();
  const writeChains = new Map();
  const fileFor = (c) => path.join(dir, `${c}.json`);
  const load = (c) => {
    if (cache.has(c)) return cache.get(c);
    let data = {};
    try {
      data = JSON.parse(fs.readFileSync(fileFor(c), 'utf8'));
    } catch {}
    cache.set(c, data);
    return data;
  };
  // Writes serialize per collection: each flush appends to that collection's
  // promise chain, so concurrent puts cannot interleave the whole-collection
  // rewrite. Reads keep using the live cached object.
  const queueWrite = (c, fn) => {
    const run = (writeChains.get(c) || Promise.resolve()).then(fn).catch(() => {});
    writeChains.set(c, run);
    return run;
  };
  const flush = (c) =>
    queueWrite(c, () => {
      const data = load(c);
      const tmp = `${fileFor(c)}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
      fs.renameSync(tmp, fileFor(c));
    });
  return {
    get: (c, id) => load(c)[id] || null,
    put: (c, id, value) => {
      load(c)[id] = value;
      return flush(c);
    },
    del: (c, id) => {
      delete load(c)[id];
      return flush(c);
    },
    all: (c) => Object.values(load(c)),
  };
}

function createLicenseService({ store, keyDir, tiers = {}, masterSecret = null, moduleSource = null }) {
  const keyPair = loadOrCreateKeyPair(keyDir);
  const publicPem = keyPair.publicKey.export({ type: 'spki', format: 'pem' });

  // The master secret never leaves the server. It is the root of every per-license
  // module key. If it is missing the service still issues licenses, but the
  // protected module cannot be sealed and the gated features stay off.
  const MASTER_SECRET =
    masterSecret ||
    process.env.FORMA_MASTER_SECRET ||
    (() => {
      const p = path.join(keyDir, 'master.secret');
      if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8').trim();
      const s = crypto.randomBytes(48).toString('base64');
      fs.writeFileSync(p, s, { mode: 0o600 });
      return s;
    })();

  const MODULE_SOURCE = moduleSource || null;

  function deriveKey(leaseSecret, deviceId) {
    return Buffer.from(
      crypto.hkdfSync(
        'sha256',
        Buffer.from(leaseSecret, 'base64'),
        Buffer.from(String(deviceId), 'utf8'),
        Buffer.from('forma-protected-v1', 'utf8'),
        32,
      ),
    );
  }

  /** Seal a module for one license/device pair. Same format as forma-protected.cjs. */
  function sealFor(leaseSecret, deviceId, source) {
    const key = deriveKey(leaseSecret, deviceId);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const body = Buffer.concat([cipher.update(Buffer.from(source, 'utf8')), cipher.final()]);
    const tag = cipher.getAuthTag();
    const header = Buffer.alloc(4);
    header.writeUInt32BE(1, 0);
    return Buffer.concat([Buffer.from('FORMASLD', 'ascii'), header, iv, tag, body]).toString('base64');
  }


  const DEFAULT_TIERS = {
    trial: { hours: 24, features: ['reset', 'archive'] },
    standard: { hours: 40, features: ['reset', 'archive', 'pool'] },
    pro: { hours: 168, features: ['reset', 'archive', 'pool', 'warp', 'priority'] },
  };
  const TIERS = { ...DEFAULT_TIERS, ...tiers };

  // ── key issuance ──────────────────────────────────────────────────────────

  function mint({ tier = 'standard', batch = 'manual', issuedBy = 'admin', count = 1, unlimited = false } = {}) {
    const spec = TIERS[tier];
    if (!spec) throw new Error(`unknown tier: ${tier}`);
    const keys = [];
    const now = Date.now();
    for (let i = 0; i < Math.min(count, 500); i++) {
      const id = crypto.randomUUID();
      const payload = {
        v: 1,
        id,
        tier,
        batch,
        hours: spec.hours,
        features: spec.features,
        unlimited: !!unlimited,
        iat: now,
        // exp is advisory: activation starts the clock, not minting.
      };
      const key = `${KEY_PREFIX}.${b64url(Buffer.from(JSON.stringify(payload)))}.${sign(keyPair, payload)}`;
      store.put('licenses', id, {
        id,
        key,
        tier,
        batch,
        hours: spec.hours,
        features: spec.features,
        unlimited: !!unlimited,
        issuedBy,
        issuedAt: now,
        status: 'unused',
        deviceId: null,
        activatedAt: null,
        expiresAt: unlimited ? now + 100 * 365 * 86400_000 : null,
        revokedAt: null,
        lastLeaseAt: null,
        leaseCount: 0,
      });
      keys.push({ id, key, tier, hours: unlimited ? 876000 : spec.hours, unlimited: !!unlimited });
    }
    return keys;
  }

  // ── verification ──────────────────────────────────────────────────────────

  function parseKey(key) {
    const parts = String(key || '').trim().split('.');
    if (parts.length !== 3 || parts[0] !== KEY_PREFIX) return { ok: false, reason: 'malformed' };
    let payload;
    try {
      payload = JSON.parse(fromB64url(parts[1]).toString('utf8'));
    } catch {
      return { ok: false, reason: 'payload' };
    }
    // The payload stays available on a signature failure: validate uses its
    // shape to decide whether the key may be relayed to the core bridge.
    if (!verifyWith(keyPair.publicKey, payload, parts[2])) return { ok: false, reason: 'signature', payload };
    return { ok: true, payload };
  }

  /**
   * Activate. First call binds the device; later calls from the same device are
   * idempotent. A different device is rejected unless the license was unbound.
   */
  function activate({ key, deviceId, appVersion = null, platform = null }) {
    if (!deviceId || typeof deviceId !== 'string') {
      return { ok: false, error: 'device_required' };
    }
    const parsed = parseKey(key);
    if (!parsed.ok) return { ok: false, error: parsed.reason };

    const record = store.get('licenses', parsed.payload.id);
    if (!record) return { ok: false, error: 'unknown_key' };
    if (record.revokedAt) return { ok: false, error: 'revoked' };

    const boundDevice = deviceId.trim();
    if (record.unlimited) {
      // Unlimited (admin) keys are multi-device by policy (maxDevices: 99) and
      // validate skips strict binding for them. Lease must agree, otherwise an
      // unlimited key whose bound device changed gets validate-ok / lease-fail
      // forever (observed live: leaseOk:0 / leaseFail:484 while validateOk:484).
      const rebind = record.deviceId !== boundDevice;
      record.deviceId = boundDevice;
      record.activatedAt = record.activatedAt || Date.now();
      record.status = 'active';
      if (rebind) record.sealedModule = null; // sealed blob is device-sealed
    } else if (record.deviceId) {
      // A record already bound to a short legacy device keeps accepting that
      // exact device; new bindings must pass the full device rule below.
      if (record.deviceId !== boundDevice) return { ok: false, error: 'device_mismatch' };
    } else if (!isValidDeviceId(boundDevice)) {
      return { ok: false, error: 'device_required' };
    }
    if (record.expiresAt && Date.now() > record.expiresAt) return { ok: false, error: 'expired' };

    const now = Date.now();
    if (!record.deviceId) {
      record.deviceId = boundDevice;
      record.activatedAt = now;
      record.status = 'active';
      if (record.unlimited) {
        record.expiresAt = now + KEY_WINDOW_MS;
      } else {
        const hours = payloadHours(parsed.payload) || KEY_WINDOW_HOURS;
        record.hardExpiresAt = now + hours * 3_600_000;
        record.expiresAt = Math.min(now + KEY_WINDOW_MS, record.hardExpiresAt);
      }
    } else if (record.expiresAt && now < record.expiresAt) {
      // Renewing an active key keeps the same window from now, capped at the
      // hard lifetime derived from the key's hours.
      const cap = ensureHardExpiresAt(record, parsed.payload);
      record.expiresAt = Math.min(Math.max(record.expiresAt, now + KEY_WINDOW_MS), cap || Infinity);
    }
    record.lastSeenAt = now;
    record.appVersion = appVersion;
    record.platform = platform;
    store.put('licenses', record.id, record);

    return {
      ok: true,
      license: {
        id: record.id,
        tier: record.tier,
        features: record.features,
        activatedAt: record.activatedAt,
        expiresAt: record.expiresAt,
        deviceId: record.deviceId,
      },
    };
  }

  // ── leases ────────────────────────────────────────────────────────────────

  /**
   * A lease is the short-lived token that unlocks the protected module. It is
   * signed independently of the license key, carries the feature set, and is
   * bound to the device so a copied lease does not work elsewhere.
   */
  /**
   * Signed validation envelope. This is what the client actually consumes.
   *
   * The envelope is Ed25519-signed over `FORMA-CLAUDE-LEASE-v1\n<payload>` and
   * echoes the request nonce, so a replay from another request cannot be used.
   */
  const bridgeVerifyCache = new Map();
  const CORE_VERIFY_POSITIVE_TTL_MS = 45_000;
  const CORE_VERIFY_NEGATIVE_TTL_MS = 60_000;
  const CORE_VERIFY_MAX_IN_FLIGHT = 4;
  let coreVerifyInFlight = 0;
  const CORE_VERIFY_BUSY = Symbol('core-verify-busy');

  /** Structural pre-check: only payloads shaped like core keys may trigger an
   * outbound bridge call, so junk with a parseable payload stops at the gate. */
  function looksLikeCoreKeyPayload(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
    if (payload.aud === 'forma' || payload.aud === 'forma-code') return true;
    return typeof payload.id === 'string' && payload.id.length >= 8 && Number.isFinite(payload.iat);
  }

  async function verifyUniversalCoreKey(key) {
    const bridgeSecret = process.env.CLAUDE_BRIDGE_SECRET || '';
    const coreUrl = (process.env.CORE_API_URL || 'https://forma-core-production.up.railway.app').replace(/\/+$/, '');
    if (!bridgeSecret || !coreUrl) return null;
    const cached = bridgeVerifyCache.get(key);
    if (cached && Date.now() - cached.at < cached.ttlMs) return cached.data || null;
    if (coreVerifyInFlight >= CORE_VERIFY_MAX_IN_FLIGHT) return CORE_VERIFY_BUSY;
    coreVerifyInFlight += 1;
    try {
      const res = await fetch(`${coreUrl}/v1/bridge/verify-key`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forma-bridge': bridgeSecret },
        body: JSON.stringify({ key }),
        signal: AbortSignal.timeout(8000),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && json.unlimited) {
        bridgeVerifyCache.set(key, { at: Date.now(), ttlMs: CORE_VERIFY_POSITIVE_TTL_MS, data: json });
        if (bridgeVerifyCache.size > 500) bridgeVerifyCache.clear();
        return json;
      }
      // Negative verdict from the core: cache it too, so a flood of forged
      // keys cannot keep the outbound relay busy.
      bridgeVerifyCache.set(key, { at: Date.now(), ttlMs: CORE_VERIFY_NEGATIVE_TTL_MS, data: null });
      if (bridgeVerifyCache.size > 500) bridgeVerifyCache.clear();
      return null;
    } catch {
      return null;
    } finally {
      coreVerifyInFlight -= 1;
    }
  }

  async function validate({ key, device, nonce, appVersion = null }) {
    const issuedAt = Date.now();
    const parsed = parseKey(key);

    const envelope = (payload) => ({
      payload: JSON.stringify(payload),
      signature: b64url(
        crypto.sign(
          null,
          Buffer.from(`FORMA-CLAUDE-LEASE-v1\n${JSON.stringify(payload)}`, 'utf8'),
          keyPair.privateKey,
        ),
      ),
    });

    const base = { v: 1, aud: 'forma-claude', device, nonce, issuedAt, appVersion };

    if (!parsed.ok) {
      if (parsed.reason === 'signature' && looksLikeCoreKeyPayload(parsed.payload)) {
        const verified = await verifyUniversalCoreKey(key);
        if (verified === CORE_VERIFY_BUSY) {
          // Outbound verification is saturated; give a clean signed refusal
          // instead of queueing another relay call.
          return {
            ok: true,
            envelope: envelope({
              ...base,
              status: 'invalid',
              code: 'temporarily_unverifiable',
              message: 'The key could not be verified right now. Try again shortly.',
            }),
          };
        }
        if (verified) {
          const validUntil = Math.min(issuedAt + LEASE_TTL_MS, verified.expiresAt);
          return {
            ok: true,
            envelope: envelope({
              ...base,
              status: 'active',
              licenseId: verified.id,
              accessType: verified.accessType || 'admin',
              features: verified.features || ['reset', 'archive', 'pool', 'warp', 'priority'],
              validUntil,
              licenseExpiresAt: verified.expiresAt,
              keyWindowMs: KEY_WINDOW_MS,
              policy: { maxDevices: 99, renewMs: 45_000, unlimited: true },
            }),
          };
        }
      }
      return { ok: true, envelope: envelope({ ...base, status: 'invalid', message: 'That key is not signed by Forma.' }) };
    }

    const record = store.get('licenses', parsed.payload.id);
    if (!record) {
      return { ok: true, envelope: envelope({ ...base, status: 'invalid', message: 'Unknown key.' }) };
    }
    if (record.revokedAt) {
      return { ok: true, envelope: envelope({ ...base, status: 'invalid', message: 'This key was revoked.' }) };
    }
    if (record.unlimited) {
      const expiresAt = Math.max(record.expiresAt || 0, issuedAt + 100 * 365 * 86400_000);
      record.activatedAt = record.activatedAt || issuedAt;
      record.expiresAt = expiresAt;
      record.lastSeenAt = issuedAt;
      record.appVersion = appVersion;
      record.status = 'active';
      store.put('licenses', record.id, record);
      return {
        ok: true,
        envelope: envelope({
          ...base,
          status: 'active',
          licenseId: record.id,
          accessType: 'admin',
          features: record.features || ['reset', 'archive', 'pool', 'warp', 'priority'],
          validUntil: Math.min(issuedAt + LEASE_TTL_MS, expiresAt),
          licenseExpiresAt: expiresAt,
          keyWindowMs: KEY_WINDOW_MS,
          policy: { maxDevices: 99, renewMs: 45_000, unlimited: true },
        }),
      };
    }
    const boundDevice = typeof device === 'string' ? device.trim() : '';
    if (record.deviceId) {
      // A record already bound to a short legacy device keeps accepting that
      // exact device; new bindings must pass the full device rule below.
      if (record.deviceId !== boundDevice) {
        return {
          ok: true,
          envelope: envelope({ ...base, status: 'invalid', message: 'This key is bound to another device.' }),
        };
      }
    } else if (!isValidDeviceId(boundDevice)) {
      // Same device rule as activate: no new bindings to short or oddly
      // formatted device ids.
      return { ok: false, error: 'device_required' };
    }
    if (record.expiresAt && issuedAt > record.expiresAt) {
      return { ok: true, envelope: envelope({ ...base, status: 'invalid', message: 'This key has expired.' }) };
    }

    if (!record.deviceId) {
      const hours = payloadHours(parsed.payload) || KEY_WINDOW_HOURS;
      record.deviceId = boundDevice;
      record.activatedAt = issuedAt;
      record.hardExpiresAt = issuedAt + hours * 3_600_000;
      record.expiresAt = Math.min(issuedAt + KEY_WINDOW_MS, record.hardExpiresAt);
      record.status = 'active';
    } else {
      // Sliding window: every accepted validation keeps the key alive for a
      // further full window. An idle key still lapses on its own, and the
      // slide never crosses the hard lifetime.
      const cap = ensureHardExpiresAt(record, parsed.payload);
      record.expiresAt = Math.min(Math.max(record.expiresAt || 0, issuedAt + KEY_WINDOW_MS), cap || Infinity);
    }
    record.lastSeenAt = issuedAt;
    record.appVersion = appVersion;
    store.put('licenses', record.id, record);

    // Short access window. The client renews well inside it; the license itself
    // is the long-lived thing.
    const validUntil = Math.min(issuedAt + LEASE_TTL_MS, record.expiresAt);

    return {
      ok: true,
      envelope: envelope({
        ...base,
        status: 'active',
        licenseId: record.id,
        accessType: record.tier,
        features: record.features,
        validUntil,
        licenseExpiresAt: record.expiresAt,
        keyWindowMs: KEY_WINDOW_MS,
        policy: { maxDevices: 1, renewMs: 45_000, keyWindowMs: KEY_WINDOW_MS },
      }),
    };
  }

  async function lease({ key, deviceId }) {
    const act = activate({ key, deviceId });
    if (!act.ok) {
      // Core-issued keys (aud "forma" / "forma-code") validate through the
      // bridge but have no local record, so activate() always fails on their
      // signature. Without a lease branch they get validate-ok / lease-fail
      // forever (observed live: leaseOk:0 / leaseFail:484 with validateOk:484).
      const parsed = parseKey(key);
      if (parsed.reason === 'signature' && looksLikeCoreKeyPayload(parsed.payload)) {
        const verified = await verifyUniversalCoreKey(key);
        if (verified && verified !== CORE_VERIFY_BUSY) {
          const now = Date.now();
          const exp = Math.min(now + LEASE_TTL_MS, verified.expiresAt || now + LEASE_TTL_MS);
          const payload = {
            v: 1,
            lid: verified.id,
            did: deviceId,
            tier: verified.accessType === 'admin' ? 'pro' : 'standard',
            features: verified.features || ['reset', 'archive', 'pool', 'warp', 'priority'],
            iat: now,
            exp,
            nonce: crypto.randomBytes(12).toString('base64url'),
            core: true,
            licenseExpiresAt: verified.expiresAt || 0,
          };
          const leaseSecret = crypto
            .createHmac('sha256', MASTER_SECRET)
            .update(`lease:core:${verified.id}`)
            .digest('base64');
          const sealedModule = MODULE_SOURCE ? sealFor(leaseSecret, deviceId, MODULE_SOURCE) : null;
          return {
            ok: true,
            lease: `${LEASE_PREFIX}.${b64url(Buffer.from(JSON.stringify(payload)))}.${sign(keyPair, payload)}`,
            leaseSecret,
            sealedModule,
            payload,
            ttlMs: LEASE_TTL_MS,
            features: payload.features,
          };
        }
      }
      return act;
    }

    const record = store.get('licenses', act.license.id);
    const now = Date.now();
    const payload = {
      v: 1,
      lid: record.id,
      did: deviceId,
      tier: record.tier,
      features: record.features,
      iat: now,
      exp: now + LEASE_TTL_MS,
      nonce: crypto.randomBytes(12).toString('base64url'),
    };
    record.lastLeaseAt = now;
    record.leaseCount = (record.leaseCount || 0) + 1;
    store.put('licenses', record.id, record);

    // Per-license secret: HMAC(master, licenseId). Stable for the license, so a
    // sealed module can be built once and reused, and useless without a lease.
    const leaseSecret = crypto
      .createHmac('sha256', MASTER_SECRET)
      .update(`lease:${record.id}`)
      .digest('base64');

    // Seal the protected module for this license on first lease, then cache it.
    // A rebind to another device invalidates the cache, because the blob is
    // sealed against the device id.
    let sealedModule = record.sealedModule?.deviceId === deviceId ? record.sealedModule.blob : null;
    if (!sealedModule && MODULE_SOURCE) {
      sealedModule = sealFor(leaseSecret, deviceId, MODULE_SOURCE);
      record.sealedModule = { deviceId, blob: sealedModule };
    }

    return {
      ok: true,
      lease: `${LEASE_PREFIX}.${b64url(Buffer.from(JSON.stringify(payload)))}.${sign(keyPair, payload)}`,
      leaseSecret,
      sealedModule,
      payload,
      ttlMs: LEASE_TTL_MS,
      features: record.features,
    };
  }

  function verifyLease(token, { deviceId } = {}) {
    const parts = String(token || '').split('.');
    if (parts.length !== 3 || parts[0] !== LEASE_PREFIX) return { ok: false, reason: 'malformed' };
    let payload;
    try {
      payload = JSON.parse(fromB64url(parts[1]).toString('utf8'));
    } catch {
      return { ok: false, reason: 'payload' };
    }
    if (!verifyWith(keyPair.publicKey, payload, parts[2])) return { ok: false, reason: 'signature' };
    if (payload.exp + CLOCK_SKEW_MS < Date.now()) return { ok: false, reason: 'expired' };
    if (deviceId && payload.did !== deviceId) return { ok: false, reason: 'device_mismatch' };
    const record = store.get('licenses', payload.lid);
    if (!record) {
      // Statelessly accept leases we signed for core-issued keys (no local
      // record exists; the signature above already proves we issued it).
      if (payload.core) {
        return {
          ok: true,
          payload,
          license: {
            id: payload.lid,
            tier: payload.tier || 'pro',
            features: payload.features || [],
            expiresAt: payload.licenseExpiresAt || payload.exp,
            unlimited: true,
          },
        };
      }
      return { ok: false, reason: 'unknown_license' };
    }
    if (record.revokedAt) return { ok: false, reason: 'revoked' };
    // A still-valid lease must not outlive its license: the heartbeat stops
    // once the rolling access window has lapsed.
    if (!record.expiresAt || record.expiresAt <= Date.now()) return { ok: false, reason: 'expired' };
    return { ok: true, payload, license: record };
  }

  // ── admin operations ──────────────────────────────────────────────────────

  function revoke(id, reason = 'admin') {
    const record = store.get('licenses', id);
    if (!record) return { ok: false, error: 'not_found' };
    record.revokedAt = Date.now();
    record.revokedReason = reason;
    record.status = 'revoked';
    store.put('licenses', id, record);
    return { ok: true };
  }

  function unrevoke(id) {
    const record = store.get('licenses', id);
    if (!record) return { ok: false, error: 'not_found' };
    record.revokedAt = null;
    record.revokedReason = null;
    record.status = record.deviceId ? 'active' : 'unused';
    store.put('licenses', id, record);
    return { ok: true };
  }

  function unbind(id) {
    const record = store.get('licenses', id);
    if (!record) return { ok: false, error: 'not_found' };
    record.deviceId = null;
    record.activatedAt = null;
    record.expiresAt = null;
    record.sealedModule = null;
    record.status = 'unused';
    store.put('licenses', id, record);
    return { ok: true };
  }

  function extend(id, hours) {
    const record = store.get('licenses', id);
    if (!record) return { ok: false, error: 'not_found' };
    const amount = Number(hours);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 24 * 365) {
      return { ok: false, error: 'invalid_hours' };
    }
    const base = record.expiresAt || Date.now();
    record.expiresAt = base + amount * 3600 * 1000;
    if (record.hardExpiresAt) record.hardExpiresAt += amount * 3600 * 1000;
    record.hours = (record.hours || 0) + amount;
    store.put('licenses', id, record);
    return { ok: true, expiresAt: record.expiresAt };
  }

  function remove(id) {
    store.del('licenses', id);
    return { ok: true };
  }

  function list({ status, batch, limit = 200, offset = 0 } = {}) {
    let rows = store.all('licenses');
    if (status) rows = rows.filter((r) => r.status === status);
    if (batch) rows = rows.filter((r) => r.batch === batch);
    rows.sort((a, b) => (b.issuedAt || 0) - (a.issuedAt || 0));
    return { total: rows.length, items: rows.slice(offset, offset + limit) };
  }

  function overview() {
    const rows = store.all('licenses');
    const now = Date.now();
    return {
      total: rows.length,
      unused: rows.filter((r) => r.status === 'unused').length,
      active: rows.filter((r) => r.status === 'active' && !r.revokedAt && (!r.expiresAt || r.expiresAt > now)).length,
      expired: rows.filter((r) => r.expiresAt && r.expiresAt <= now).length,
      revoked: rows.filter((r) => r.revokedAt).length,
      devices: new Set(rows.map((r) => r.deviceId).filter(Boolean)).size,
      batches: [...new Set(rows.map((r) => r.batch))].filter(Boolean),
    };
  }

  function exportBatch(batch) {
    return store
      .all('licenses')
      .filter((r) => r.batch === batch)
      .map((r) => r.key)
      .join('\n');
  }

  /**
   * Sign a release manifest. The updater refuses anything that is not signed
   * over `FORMA-CLAUDE-RELEASE-v1\n<payload>` by this key.
   */
  function signRelease(payload) {
    const body = JSON.stringify(payload);
    const signature = b64url(
      crypto.sign(null, Buffer.from(`FORMA-CLAUDE-RELEASE-v1\n${body}`, 'utf8'), keyPair.privateKey),
    );
    const envelope = { payload: body, signature };
    store.put('config', 'release', envelope);
    return envelope;
  }

  return {
    publicKeyPem: publicPem,
    mint,
    activate,
    validate,
    lease,
    verifyLease,
    parseKey,
    revoke,
    unrevoke,
    unbind,
    extend,
    remove,
    list,
    overview,
    exportBatch,
    signRelease,
    tiers: TIERS,
    KEY_PREFIX,
    LEASE_PREFIX,
    LEASE_TTL_MS,
    KEY_WINDOW_MS,
  };
}

export { createLicenseService, createFileStore, loadOrCreateKeyPair, KEY_WINDOW_MS };
