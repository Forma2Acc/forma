# Forma — Official Releases

Windows builds for the Forma suite. Every artifact on this page is published by the Forma team and verified by SHA-256.

## Products

| Product | Version | What it is |
| --- | --- | --- |
| **Forma Code** | 1.5.11 | Desktop coding workspace based on OpenCode. Ships fast browser OAuth Add Account, direct delete, 10 reset methods, Cloudflare One tunnel fix & signed OTA updates. |
| **Forma Claude** | 2.2.8 | Patched Claude Desktop with a calm append-only tool transcript, local folder ingestion for the Brain Graph, permanent chat delete tombstones, zero-prompt Full Access, and the Custom Skills Creator. |
| **Forma** | 1.9.6 | Desktop AI workspace based on Qwen with server-verified licensing, 4-provider Limit Reset email failover, MCP connections, skills, and signed updates. |
| **Forma Launcher** | 1.9.6 | Central auto-updating hub that detects, installs, self-heals, and launches Qwen, Forma Claude, and Forma Code from one window with built-in Tutorials. |

## Downloads

- **Forma Code 1.5.11** — [FormaCode-Setup-1.5.11.exe](https://github.com/Forma2Acc/forma/releases/download/forma-code-v1.5.11/FormaCode-Setup-1.5.11.exe)
- **Forma Claude 2.2.6** — [FormaClaude-2.2.6-win-x64.zip](https://github.com/Forma2Acc/forma/releases/download/forma-claude-v2.2.6/FormaClaude-2.2.6-win-x64.zip)
- **Forma 1.9.6** — [Forma-Setup-1.9.6.exe](https://github.com/Forma2Acc/forma/releases/download/v1.9.6/Forma-Setup-1.9.6.exe)
- **Forma Launcher 1.9.6** — [Forma-Launcher-1.9.6-win64.zip](https://github.com/Forma2Acc/forma/releases/download/forma-launcher-v1.9.6/Forma-Launcher-1.9.6-win64.zip)

## What changed in Forma Claude 2.2.8, Forma Code 1.5.11 & Forma 1.9.6

- **Clone-send fix, reset without VPN/WARP, chat restore (Forma Claude 2.2.8):** Send a message in an archived chat and Forma now continues it as a native first message - fresh session id, sequence 1, root parent - so the server no longer answers `400 failed_precondition`. Clones that live in another account are treated as local context instead of an unreachable target. Limit Reset no longer turns Cloudflare WARP or any VPN on or off, so it works on a plain connection and cannot drop the app offline mid-reset. Switching chats and refreshing keeps the full native transcript and the messages you sent.
- **Calm tool transcript & folder ingestion (Forma Claude 2.2.8):** Every tool call is one quiet 24 px line (`Bash  <command>`, `Read  <path>`) in a single append-only slot between the thought line and the answer. Nothing opens, expands, reorders, or scrolls on its own; click a line to see its output or code. Removed the live ticker, label swaps, shimmer and entry animations that caused wobble during streaming. Local folders (including Obsidian vaults) can be indexed into the Brain Graph as `file` nodes with wikilink edges.
- **Fast Browser OAuth Add Account & Direct Delete (Forma Code 1.5.11):** Clicking **+ Add Account** opens your browser automatically, copies any device code to your Windows clipboard, polls at `600ms`, and provides a one-click **I confirmed — finish now** button (plus temp-email helper). Account deletion runs directly in one click with idempotent cleanup, alongside **Cloudflare One / Zero Trust** egress routing, **10 cascading reset methods**, and silent DPAPI key restoration.
- **Self-healing Launcher, Redirect-safe Qwen & Email Failover (Forma 1.9.6 / Launcher 1.9.6):** Range-resuming Launcher auto-updates, Qwen CDN redirect support, 4-provider Limit Reset email failover (`mail.tm` -> `mail.gw` -> `1secmail` -> `guerrillamail`), `self-healer.cjs` blob verification, and in-app interactive **Tutorials**.
- **Rolling key continuity & returning-key gateway:** Every valid validation slides expiry forward server-side; `/get-key`, `/get-key/code`, and `/get-key/claude` immediately return active keys with reveal toggles and live countdowns.

## Auto-update and integrity

- Forma Code and Forma verify a signed release manifest before downloading an installer.
- The installer hash is checked against the published SHA-256 before it runs.
- Builds are per-user (`%LOCALAPPDATA%\Programs`) and do not require administrator rights.

## Access keys

Both desktop apps require a valid key at launch. Keys use a rolling 5-hour active session window, are bound to one PC, and can be obtained from the Forma gateway. Keys are never distributed in this repository.

## Notes

- Windows 10/11, 64-bit.
- The installers are not code-signed, so Windows SmartScreen may ask for confirmation.
