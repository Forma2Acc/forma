# Forma Claude — integration patch for `claude-reset/src/forma-reset/main.cjs`

This is the drop-in that fixes the lost chats. It replaces the old archive block
(lines ~2165-2332) and the archive calls in `runReset()` / `autoCaptureTick()`.

## 1. Add the module near the top

```js
const { createChatStore } = require("./forma-chat-store.cjs");

const chatStore = createChatStore({
  rootDir,
  getSessionKey: currentSessionKey,
  getAccounts: readAccounts,
  log,
});
```

## 2. Replace `archiveAccount`, `pruneArchives`, `listArchives`

Delete them. They are superseded. The store owns the layout.

## 3. Replace the archive step in `runReset()`

Old (L2429-2445):

```js
pct(3, "archive");
let archived = 0;
if (cfg.autoCapture) {
  const key = await currentSessionKey();
  if (key) {
    const info = await claudeAccountInfo(key);
    if (info.ok) { ... }
  }
}
```

New:

```js
pct(3, "archive");
let archived = 0;
if (cfg.autoCapture) {
  const result = await chatStore.captureQuiet({
    email: cfg.currentEmail,
    signal,
    emit: (e) => emit({ runId: id, ...e }),
  });
  archived = result?.conversations || 0;
}
```

The store resolves the key itself and never gates on `claudeAccountInfo`. If the
session is dead it reports `{ ok:false, reason:"org-unavailable" }` and the reset
continues — but the previous archive file is untouched, so nothing is lost.

## 4. Replace `autoCaptureTick()` body

```js
async function autoCaptureTick() {
  if (running || !cfg.autoCapture) return;
  const result = await chatStore.captureQuiet({ email: cfg.currentEmail });
  if (result?.ok) log("[auto] archived", { conversations: result.conversations });
  else log("[auto] skipped", { reason: result?.reason || "unknown" });
}
```

Drop the `autoSig` map. The store's merge is cheap and idempotent, so the
signature optimisation is no longer needed — and it was a source of missed
captures when `updated_at` granularity collided.

## 5. Add the quit hook

```js
app.on("before-quit", (event) => {
  if (quitting) return;
  quitting = true;
  event.preventDefault();
  chatStore
    .captureOnQuit()
    .catch(() => {})
    .finally(() => app.exit(0));
});
```

Declare `let quitting = false;` beside `running`.

## 6. Replace the IPC handlers

```js
ipcMain.handle(CH.archiveList, async () => {
  const index = await chatStore.list();
  return index.items.map((c) => ({
    id: c.uuid,
    email: cfg.currentEmail,
    orgName: null,
    capturedAt: c.capturedAt,
    count: c.messageCount,
    name: c.name,
  }));
});

ipcMain.handle(CH.archiveGet, async (_e, id) => chatStore.get(id));
ipcMain.handle(CH.archiveDelete, async (_e, id) => chatStore.remove(id));

ipcMain.handle(CH.archiveCapture, async () => {
  const result = await chatStore.captureQuiet({ email: cfg.currentEmail });
  return { id: result?.email, count: result?.conversations || 0 };
});
```

## 7. UI

- The `#fr-arch` button already exists in `preload.js`. Point it at `archiveList`.
- Add a "Save now" button to the Reset tab that calls `CH.archiveCapture`.
- Show `stats().pendingRetries` when it is non-zero. Silent retry queues are how
  people stop trusting the archive.

## 8. Right-click

`forma-ui-guard.cjs` is already wired into the source at `preload.js:1123` and
`:1149`. The problem is that the **built asar predates those edits**:

```
app.asar       22 Nov 14:15:50
preload.js     22 Nov 14:23:27
```

Rebuild before testing:

```powershell
node patch.cjs --dest "$env:LOCALAPPDATA\Programs\ClaudeForma"
node check-asar.cjs
```

Then verify the guard is live:

```powershell
$root = "$env:APPDATA\Claude\forma-reset"
Set-Content "$root\debug.flag" "" -NoNewline
Start-Process "$env:LOCALAPPDATA\Programs\ClaudeForma\claude.exe"
Start-Sleep 40
Get-Content "$root\logs\forma-reset.log" | Select-String "probe"
```

Right-click the pill. Nothing should appear. If a menu still opens, the asar was
not rebuilt — the source guard cannot help a stale bundle.

## 9. Verify the fix end to end

```powershell
$root = "$env:APPDATA\Claude\forma-reset"
Set-Content "$root\selftest.flag" "reset" -NoNewline
Remove-Item "$root\selftest-report.json" -ErrorAction SilentlyContinue
Start-Process "$env:LOCALAPPDATA\Programs\ClaudeForma\claude.exe"
Start-Sleep 50
Get-Content "$root\selftest-report.json" -Raw
Get-ChildItem "$root\archive\conv" | Measure-Object | Select-Object Count
```

Expected: `saved > 0`, `conversations` equals the real chat count, and
`archive\conv\` holds one file per conversation with non-empty `messages`.

## 10. Current release state (verified 2026-11-27)

| Piece | Value |
| --- | --- |
| Main portal & key gateway (`forma-core`) | `https://forma-core-production.up.railway.app` (`/download`, `/get-key`, `/get-key/code`, `/get-key/claude`, `/metrics`) |
| Forma Claude service (`forma-claude`) | `https://forma-claude-production.up.railway.app` (`/get-key`, `/download`, `/api/key-status`, `/metrics`) |
| Forma Claude payload release | `2.1.15` (live release SHA-256 `7ec88c7e…`; local rebuilt ASAR SHA-256 `95e7717aee64562897768c936ff5658f34634c6f45b63cac37e8d02eb4c0524f`, pinned with `localPin: true`) |
| Forma Launcher release | `1.9.5`, GitHub `v1.9.5` (`Latest`, `Forma-Setup-1.9.5.exe` SHA-256 `98579c59c26e121cbb189a2870c2134d735aec67cf7671fdff46d3bb3e4ec415`, `forma-manifest.json` SHA-256 `58ab650cf02298264f5b75390c9744f30a6cc89305994684912c205d11faacfa`, `forma-update.json`, `SHA256SUMS.txt`) + `forma-launcher-v1.9.5` (`Forma-Launcher-1.9.5-win64.zip` SHA-256 `4a362fa40b5d1fa8fba0e4c3843a1579679a3adabc5e0534049677431c6932ba`) |
| Forma Code release | `1.5.8`, GitHub `forma-code-v1.5.8` (`FormaCode-Setup-1.5.8.exe` SHA-256 `e62481fedd6da86efd827949a4d9fbd943d5edcf8720edab65ef4be4e32b9f3e`, `SHA256SUMS.txt`) |
| Qwen Desktop runtime | `1.0.3`, ASAR fuse guard verified (`2a766982c8d23571e09c26e01d8d5ff9223f4c020ff783229adad56c9f5742ec`) via `tools/qwen-fuse-guard.cjs` |
| OTA catalog (`forma-core`) | `https://forma-core-production.up.railway.app/v1/releases/latest` -> `1.9.5` (`FORMA-UPDATE-v1\n`) |
| Code OTA catalog (`forma-core`) | `https://forma-core-production.up.railway.app/v1/code/releases/latest` -> `1.5.8` (`FORMA-CODE-UPDATE-v1\n`) |
| Claude OTA catalog (`forma-claude`) | `https://forma-claude-production.up.railway.app/v1/releases/latest` -> `2.1.15` (`FORMA-CLAUDE-RELEASE-v1\n`) |

### Key policy & continuity invariants

- **Rolling active window**: Every accepted `/v1/validate` (and `/v1/code/validate`) slides `expiresAt` forward server-side (`KEY_WINDOW_HOURS=5` on `forma-claude`, `KEY_HOURS=5` for `FORMA1` on `forma-core`, `CODE_KEY_HOURS=10` for `FCODE1` on `forma-core`). Active sessions never lapse; idle keys expire on their own.
- **Returning valid key**: `/get-key`, `/get-key/start`, and `/api/key-status` return the existing active key immediately (masked with reveal toggle, live countdown, bound device, and copy button) — never a cooldown screen.
- **Claude continuity**: Blocking pre-reset `captureBarrier()` reads live `session.defaultSession.cookies`, writes atomic `fsync` JSONs + content-addressed blobs + `journal.ndjson` + `pre-reset-snapshot.json`, and aborts cleanly if capture is incomplete (with explicit risky override). Live UUIDs are never hidden (`hiddenTargets` removed); archived rows are strictly additive and sorted numerically via `Date.parse`.
- **Launcher self-healing**: `launcher/self-healer.cjs` verifies Ed25519-signed `forma-manifest.json` (`FORMA-MANIFEST-v1\n`), caches verified blobs at `%LOCALAPPDATA%\Forma\cache\blobs\<sha256>`, repairs corrupt/missing files in place with zero installer download, rolls back A/B generations on smoke test failure, and logs to `%APPDATA%\Forma\logs\heal.log`.
- **Forma Code silent key**: DPAPI-sealed key + sealed last-known-good record with 24-hour offline grace (`offline — verified X h ago`), hard 5-second non-blocking boot cap, and `"Use a different key"` / `"Sign out"` controls.

### Linkvertise (D11 manual action + fallback)

The static Linkvertise link (`https://direct-link.net/6372742/p6racI82roPh`) currently targets `forma-core` and requires the account owner's Linkvertise dashboard login to repoint directly to `https://forma-claude-production.up.railway.app/get-key/return` (or `forma-core/complete`). Until repointed in the Linkvertise publisher dashboard, the key page provides a working **"Landed on a different page?"** input that accepts the full landed URL containing `?hash=…` and verifies it through `/get-key/claim`.
