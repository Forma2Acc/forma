import crypto from 'node:crypto';

/**
 * Forma Claude — key checkpoint.
 *
 * A key is only issued after a challenge that is
 *   - signed (cannot be invented client-side)
 *   - short-lived (20 min)
 *   - single-use (the second request gets nothing)
 *   - bound to one installation and one IP
 *   - rate-limited per IP and cooled down per installation
 *
 * Three modes, chosen by configuration:
 *
 *   postback     strongest. The challenge is only completable after Linkvertise
 *                calls our postback endpoint with the shared secret. The return
 *                page alone is not enough.
 *   linkvertise  redirect to a Linkvertise link. Completion is accepted when the
 *                user returns with the challenge cookie. Single-use and
 *                cooldown still apply, but a determined user can skip the ad.
 *                This is the honest limit of a redirect-only gate.
 *   direct       no checkpoint. Development and testing only.
 *
 * Everything is server-side. The client never sees a challenge secret.
 */

const TTL_MS = 20 * 60 * 1000;
// A claim marker older than this cannot still be waiting on the provider, so
// it belongs to a crashed request and may be reclaimed.
const CLAIM_STALE_MS = 60 * 1000;
// Growth guards for the JSON store on the volume. Used hashes are single-use
// and worthless after a week, rate buckets expire with their window, and
// expired checkpoints keep answering "expired" for a grace hour.
const CHECKPOINT_KEEP_MS = 60 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const USED_HASH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
// Every collection is capped; above the cap the oldest records are dropped,
// trimming down to the cap minus a small headroom so pruning stays occasional.
const STORE_CAP = 5000;
const STORE_HEADROOM = 500;

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

function fromB64url(input) {
  return Buffer.from(String(input), 'base64url');
}

function createCheckpointService({
  store,
  secret,
  mode = 'direct',
  linkvertiseUrl = '',
  linkvertiseUrl2 = '',
  linkvertiseUrl3 = '',
  linkvertiseToken = '',
  postbackSecret = '',
  tier = 'trial',
  steps = undefined,
  cooldownMs = 60_000,
  ipLimitPerHour = 6,
  origin = '',
  verifyUrl = 'https://publisher.linkvertise.com/api/v1/anti_bypassing',
} = {}) {
  if (!secret) throw new Error('checkpoint secret is required');
  const totalSteps = Math.max(1, Math.min(2, Number(steps) || (mode === 'linkvertise' ? 2 : 1)));

  function linkForStep(step = 1) {
    if (step >= 3) return linkvertiseUrl3 || linkvertiseUrl2 || linkvertiseUrl;
    if (step === 2) return linkvertiseUrl2 || linkvertiseUrl;
    return linkvertiseUrl;
  }

  const sign = (body) => crypto.createHmac('sha256', secret).update(body).digest('base64url');

  function issueToken(record) {
    const body = b64url(
      JSON.stringify({ id: record.id, inst: record.installation || '', exp: record.expiresAt }),
    );
    return `c1.${body}.${sign(body)}`;
  }

  function parseToken(token) {
    const parts = String(token || '').split('.');
    if (parts.length !== 3 || parts[0] !== 'c1') return null;
    const expected = sign(parts[1]);
    const a = Buffer.from(parts[2]);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    let body;
    try {
      body = JSON.parse(fromB64url(parts[1]).toString('utf8'));
    } catch {
      return null;
    }
    if (!body?.id || !Number.isFinite(body.exp)) return null;
    return body;
  }

  function ipKey(ip) {
    return crypto.createHash('sha256').update(String(ip || 'unknown')).digest('hex').slice(0, 24);
  }

  // Growth guard. Every insert prunes its collection: expired checkpoints,
  // rate buckets outside their window, used hashes older than a week. Rows
  // that do not carry their own key (written before this guard) are skipped.
  function pruneCollection(name, { ttlMs, ageOf, keyOf }) {
    const cutoff = Date.now() - ttlMs;
    for (const row of store.all(name)) {
      const key = keyOf(row);
      const at = ageOf(row);
      if (key != null && Number.isFinite(at) && at < cutoff) store.del(name, key);
    }
    const rows = store.all(name);
    if (rows.length <= STORE_CAP) return;
    let excess = rows.length - (STORE_CAP - STORE_HEADROOM);
    const oldest = rows
      .filter((row) => keyOf(row) != null && Number.isFinite(ageOf(row)))
      .sort((a, b) => ageOf(a) - ageOf(b));
    for (const row of oldest) {
      if (excess <= 0) break;
      store.del(name, keyOf(row));
      excess -= 1;
    }
  }

  function rate(ip) {
    const key = ipKey(ip);
    const bucket = store.get('checkpoint_rate', key) || { hits: [] };
    const since = Date.now() - 60 * 60 * 1000;
    bucket.hits = (bucket.hits || []).filter((t) => t > since);
    if (bucket.hits.length >= ipLimitPerHour) {
      return { ok: false, retryAt: bucket.hits[0] + 60 * 60 * 1000 };
    }
    bucket.hits.push(Date.now());
    bucket.key = key;
    store.put('checkpoint_rate', key, bucket);
    pruneCollection('checkpoint_rate', {
      ttlMs: RATE_WINDOW_MS,
      ageOf: (row) => (Array.isArray(row.hits) && row.hits.length ? Math.max(...row.hits) : 0),
      keyOf: (row) => row.key || null,
    });
    return { ok: true };
  }

  function grantFor(installation) {
    if (!installation) return null;
    return store.get('checkpoint_grants', String(installation)) || null;
  }

  /** The live key for an installation, if one exists. Read-only. */
  function peek(installation) {
    const grant = grantFor(installation);
    if (!grant?.keyId) return null;
    const license = store.get('licenses', grant.keyId);
    if (!license || license.revokedAt) return null;
    if (license.expiresAt && license.expiresAt <= Date.now()) return null;
    return {
      key: license.key,
      keyId: license.id,
      tier: license.tier,
      expiresAt: license.expiresAt,
    };
  }

  /**
   * Start a challenge. Returns the URL the user must visit.
   */
  async function start({ installation = '', ip = '', ua = '', origin: requestOrigin = '' } = {}) {
    const now = Date.now();

    if ((mode === 'linkvertise' || mode === 'postback') && !linkvertiseUrl) {
      return {
        ok: false,
        error: 'not_configured',
        message: 'The key checkpoint is not configured yet.',
      };
    }

    const grant = grantFor(installation);
    const base = (requestOrigin || origin || '').replace(/\/+$/, '');
    if (grant) {
      const live = peek(installation);
      if (live) {
        // The same installation already holds a live key. Hand it back instead
        // of dead-ending the user on a "try again tomorrow" page.
        return {
          ok: true,
          existing: true,
          ...live,
          mode,
          provider: 'existing',
          url: `${base}/get-key`,
        };
      }
      // The previous key lapsed on its own. The configured cool-down stops a
      // refresh loop; it defaults to one minute.
      if (now - grant.at < cooldownMs) {
        return {
          ok: false,
          error: 'cooldown',
          retryAt: grant.at + cooldownMs,
          message: 'Your previous key just lapsed. Try again soon.',
        };
      }
    }

    const limit = rate(ip);
    if (!limit.ok) {
      return { ok: false, error: 'rate_limited', retryAt: limit.retryAt, message: 'Too many attempts. Try again later.' };
    }

    const id = crypto.randomUUID();
    const record = {
      id,
      installation: String(installation || '').slice(0, 128),
      ip: ipKey(ip),
      ua: String(ua || '').slice(0, 200),
      mode,
      tier,
      totalSteps,
      completedSteps: 0,
      proofs: [],
      createdAt: now,
      expiresAt: now + TTL_MS,
      verified: mode === 'direct',
      usedAt: null,
      keyId: null,
    };
    store.put('checkpoints', id, record);
    pruneCollection('checkpoints', {
      ttlMs: CHECKPOINT_KEEP_MS,
      ageOf: (row) => row.expiresAt,
      keyOf: (row) => row.id || null,
    });

    const token = issueToken(record);
    const returnUrl = `${base}/get-key/return?c=${encodeURIComponent(token)}`;

    let url = returnUrl;
    let provider = 'direct';

    if (mode === 'linkvertise' || mode === 'postback') {
      // Multi-step Linkvertise gate: each return increments completedSteps on
      // the server record until completedSteps === totalSteps (default 3).
      provider = 'linkvertise';
      url = linkForStep(1);
    }

    return { ok: true, id, token, url, mode, provider, totalSteps, expiresAt: record.expiresAt };
  }

  /**
   * Ask Linkvertise whether a hash belongs to a completed ad.
   * https://publisher.linkvertise.com/api/v1/anti_bypassing
   */
  async function verifyHash(hash) {
    if (!linkvertiseToken) return { verified: false, state: 'not_configured' };
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(String(hash || ''))) {
      return { verified: false, state: 'invalid_proof' };
    }
    const url = new URL(verifyUrl);
    url.searchParams.set('token', linkvertiseToken);
    url.searchParams.set('hash', hash);
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          redirect: 'manual',
          headers: { 'user-agent': 'FormaClaude/2.2' },
          signal: AbortSignal.timeout(8_000),
        });
        const body = (await res.text()).trim();
        if (res.ok && /^true$/i.test(body)) return { verified: true, state: 'verified' };
        if (/invalid token/i.test(body)) return { verified: false, state: 'invalid_configuration' };
        if (res.ok) {
          try {
            const parsed = JSON.parse(body);
            if (parsed && typeof parsed.status === 'boolean') {
              return { verified: parsed.status, state: parsed.status ? 'verified' : 'not_verified' };
            }
          } catch {}
        }
        if (res.status >= 500 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        return { verified: false, state: 'not_verified', status: res.status };
      } catch (err) {
        lastErr = err;
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
      }
    }
    return { verified: false, state: 'unavailable', err: lastErr?.name || 'error' };
  }

  /**
   * Postback from the provider. Marks a challenge as genuinely completed.
   * Refuses everything without the shared secret.
   */
  function postback({ token, signature, ip = '' }) {
    if (!postbackSecret) return { ok: false, error: 'postback_disabled' };
    const body = parseToken(token);
    if (!body) return { ok: false, error: 'bad_token' };

    const expected = crypto.createHmac('sha256', postbackSecret).update(token).digest('base64url');
    const a = Buffer.from(String(signature || ''));
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, error: 'bad_signature' };

    const record = store.get('checkpoints', body.id);
    if (!record) return { ok: false, error: 'unknown' };
    if (record.usedAt) return { ok: false, error: 'used' };
    if (record.expiresAt < Date.now()) return { ok: false, error: 'expired' };

    record.verified = true;
    record.verifiedAt = Date.now();
    record.verifiedIp = ipKey(ip);
    store.put('checkpoints', record.id, record);
    return { ok: true, id: record.id };
  }

  /**
   * Finish a challenge. Returns the challenge on success, never a key.
   */
  async function complete({ token, hash = '', ip = '' } = {}) {
    const body = parseToken(token);
    if (!body) return { ok: false, error: 'bad_token', message: 'This link is not valid.' };

    const record = store.get('checkpoints', body.id);
    if (!record) return { ok: false, error: 'unknown', message: 'This link is not valid.' };
    if (record.usedAt) return { ok: false, error: 'used', message: 'This key was already claimed.' };
    if (record.expiresAt < Date.now()) return { ok: false, error: 'expired', message: 'This link expired. Start again.' };

    // In linkvertise mode nothing is trusted until the provider confirms the
    // hash it appended to the destination for EVERY required checkpoint step.
    if (!record.verified && record.mode === 'linkvertise') {
      if (!hash) {
        return {
          ok: false,
          error: 'not_verified',
          message: 'The checkpoint was not completed.',
          state: 'missing_proof',
        };
      }
      const cleanHash = String(hash).slice(0, 128);
      const proofs = Array.isArray(record.proofs) ? record.proofs : [];
      if (proofs.includes(cleanHash) || store.get('used_hashes', cleanHash)) {
        return {
          ok: false,
          error: 'hash_reused',
          message: 'This Linkvertise checkpoint was already redeemed. Complete the next ad checkpoint to continue.',
          state: 'already_used',
        };
      }
      // Claim the record BEFORE the slow provider check. Two concurrent
      // returns would both pass the single-use checks above and both mint a
      // key from one ad hash while verifyHash is in flight.
      const claim = record.claiming;
      if (claim && Date.now() - claim.at < CLAIM_STALE_MS) {
        return { ok: false, error: 'used', message: 'This key was already claimed.' };
      }
      record.claiming = { hash: cleanHash, at: Date.now() };
      store.put('checkpoints', record.id, record);
      const check = await verifyHash(cleanHash);
      if (!check.verified) {
        // Release the claim so the user can retry with a correct hash.
        delete record.claiming;
        store.put('checkpoints', record.id, record);
        return {
          ok: false,
          error: 'not_verified',
          message:
            check.state === 'invalid_configuration'
              ? 'The key checkpoint is misconfigured.'
              : 'The checkpoint was not completed.',
          state: check.state,
        };
      }
      delete record.claiming;
      proofs.push(cleanHash);
      store.put('used_hashes', cleanHash, { at: Date.now(), checkpoint: record.id, hash: cleanHash });
      pruneCollection('used_hashes', {
        ttlMs: USED_HASH_TTL_MS,
        ageOf: (row) => row.at,
        keyOf: (row) => row.hash || null,
      });
      record.proofs = proofs;
      record.completedSteps = proofs.length;
      record.proof = cleanHash;

      const reqSteps = Math.max(1, Math.min(3, Number(record.totalSteps) || totalSteps));
      if (record.completedSteps < reqSteps) {
        const nextStep = record.completedSteps + 1;
        store.put('checkpoints', record.id, record);
        return {
          ok: false,
          pendingNextStep: true,
          completedSteps: record.completedSteps,
          nextStep,
          totalSteps: reqSteps,
          nextUrl: linkForStep(nextStep),
          checkpoint: record,
        };
      }

      record.verified = true;
      record.verifiedAt = Date.now();
    }

    if (!record.verified) {
      return { ok: false, error: 'not_verified', message: 'The checkpoint was not completed.' };
    }

    record.usedAt = Date.now();
    record.usedIp = ipKey(ip);
    store.put('checkpoints', record.id, record);

    if (record.installation) {
      store.put('checkpoint_grants', String(record.installation), {
        at: record.usedAt,
        checkpoint: record.id,
        tier: record.tier,
      });
    }

    return { ok: true, checkpoint: record };
  }

  /** Called after a key is minted, so the grant points at the real license. */
  function attachKey(checkpointId, keyId) {
    const record = store.get('checkpoints', checkpointId);
    if (!record) return;
    record.keyId = keyId;
    store.put('checkpoints', record.id, record);
    if (record.installation) {
      const grant = grantFor(record.installation);
      if (grant) {
        grant.keyId = keyId;
        store.put('checkpoint_grants', String(record.installation), grant);
      }
    }
  }

  function stats() {
    const all = store.all('checkpoints');
    const now = Date.now();
    return {
      total: all.length,
      completed: all.filter((c) => c.usedAt).length,
      pending: all.filter((c) => !c.usedAt && c.expiresAt > now).length,
      expired: all.filter((c) => !c.usedAt && c.expiresAt <= now).length,
      mode,
      tier,
      cooldownSeconds: Math.round(cooldownMs / 1000),
      reuseExisting: true,
    };
  }

  return {
    start,
    complete,
    postback,
    verifyHash,
    attachKey,
    peek,
    stats,
    parseToken,
    issueToken,
    mode,
    tier,
    steps: totalSteps,
    linkForStep,
    TTL_MS,
    cooldownMs,
  };
}

export { createCheckpointService, TTL_MS };
