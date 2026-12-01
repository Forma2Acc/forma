/**
 * Forma — Limit Reset overlay.
 *
 * Lives inside the main window's renderer. Puts a small neutral button in the
 * composer bar. Clicking it runs the reset and shows nothing but a progress
 * ring; no copy, no imagery, no log. The detailed panel is opt-in on
 * right-click or Ctrl+Alt+R.
 */
(function formaResetOverlay() {
  "use strict";

  var electron = null;
  try {
    electron = require("electron");
  } catch {
    electron = null;
  }
  if (!electron || !electron.ipcRenderer) return;
  var ipc = electron.ipcRenderer;
  var webFrame = electron.webFrame;

  var CH = {
    getConfig: "forma:reset:get-config",
    setConfig: "forma:reset:set-config",
    run: "forma:reset:run",
    cancel: "forma:reset:cancel",
    status: "forma:reset:status",
    pool: "forma:reset:pool",
    poolCreate: "forma:reset:pool-create",
    poolDrop: "forma:reset:pool-drop",
    archiveList: "forma:reset:archive-list",
    archiveGet: "forma:reset:archive-get",
    archiveCapture: "forma:reset:archive-capture",
    archiveDelete: "forma:reset:archive-delete",
    localChatsList: "forma:reset:local-chats-list",
    localChatGet: "forma:reset:local-chat-get",
    localChatSave: "forma:reset:local-chat-save",
    localChatAliasGet: "forma:reset:local-chat-alias-get",
    localChatAliasSet: "forma:reset:local-chat-alias-set",
    localChatRename: "forma:reset:local-chat-rename",
    localChatDelete: "forma:reset:local-chat-delete",
    clientLog: "forma:reset:client-log",
    injectMain: "forma:reset:inject-main",
    sessionInfo: "forma:reset:session-info",
    warp: "forma:reset:warp",
    warpRotate: "forma:reset:warp-rotate",
    egressList: "forma:reset:egress-list",
    egressScan: "forma:reset:egress-scan",
    vaultList: "forma:reset:vault-list",
    vaultUse: "forma:reset:vault-use",
    openExternal: "forma:reset:open-external",
    event: "forma:reset:event",
    agentState: "forma:agent:state",
    agentSetConfig: "forma:agent:set-config",
    agentPickWorkspace: "forma:agent:pick-workspace",
    agentOpenWorkspace: "forma:agent:open-workspace",
    agentPromptHeader: "forma:agent:prompt-header",
    agentExec: "forma:agent:exec",
    agentStop: "forma:agent:stop",
    agentResetShell: "forma:agent:reset-shell",
    agentSkillCreate: "forma:agent:skill-create",
    agentSkillRead: "forma:agent:skill-read",
    agentSkillActivate: "forma:agent:skill-activate",
    agentSkillRemove: "forma:agent:skill-remove",
    agentMcpUpsert: "forma:agent:mcp-upsert",
    agentMcpConnect: "forma:agent:mcp-connect",
    agentMcpRemove: "forma:agent:mcp-remove",
    agentTree: "forma:agent:tree",
    agentReadPreview: "forma:agent:read-preview",
    agentSummaries: "forma:agent:summaries",
    agentTurnFiles: "forma:agent:turn-files",
    agentUndoTurn: "forma:agent:undo-turn",
    agentClearTurnFiles: "forma:agent:clear-turn-files",
    agentFileDiff: "forma:agent:file-diff",
    agentEvent: "forma:agent:event",
    brainState: "forma:brain:state",
    brainWrite: "forma:brain:write",
    brainDelete: "forma:brain:delete",
    brainMarkSeen: "forma:brain:mark-seen",
    brainClear: "forma:brain:clear",
    brainUpdated: "forma:brain:updated",
    brainSourcesAdd: "forma:brain:sources-add",
    brainSourcesRemove: "forma:brain:sources-remove",
    brainSourcesRescan: "forma:brain:sources-rescan",
    licenseState: "forma:license:state",
    licenseActivate: "forma:license:activate",
    licenseRefresh: "forma:license:refresh",
    licenseOpenKey: "forma:license:open-key",
  };

  var RING_R = 9;
  var RING_C = 2 * Math.PI * RING_R;

  function installFetchHook() {
    // The bridge reply channel is independent of webFrame. Registering it must
    // never be skipped: in some Electron builds webFrame is unavailable or
    // stripped in the sandbox, and coupling the two used to disable every
    // local-chat and agent call while the page hook still looked healthy.
    if (window.__formaBridgeInstalled) return;
    window.__formaBridgeInstalled = true;

    window.addEventListener("message", function (ev) {
      var data = ev && ev.data;
      if (!data || !data.__formaBridgeRepair) return;
      try {
        ipc.invoke(CH.clientLog, "[bridge] timeout, re-injecting hook", {
          action: String(data.action || ""),
          at: Date.now(),
        }).catch(function () {});
      } catch {}
      try { ipc.send(CH.injectMain, ""); } catch {}
    });

    window.addEventListener("message", async function (ev) {
      if (!ev.data || !ev.data.__formaBridgeReq) return;
      var req = ev.data;
      var result = null;
      try {
        if (req.action === "list") result = await ipc.invoke(CH.localChatsList);
        else if (req.action === "get") result = await ipc.invoke(CH.localChatGet, req.payload);
        else if (req.action === "save") result = await ipc.invoke(CH.localChatSave, req.payload);
        else if (req.action === "getAlias") result = await ipc.invoke(CH.localChatAliasGet, req.payload);
        else if (req.action === "setAlias") result = await ipc.invoke(CH.localChatAliasSet, req.payload);
        else if (req.action === "renameChat") result = await ipc.invoke(CH.localChatRename, req.payload);
        else if (req.action === "deleteChat" || req.action === "deleteChats") result = await ipc.invoke(CH.localChatDelete, req.payload);
        else if (req.action === "captureNow") result = await ipc.invoke(CH.archiveCapture);
        else if (req.action === "log") result = await ipc.invoke(CH.clientLog, req.payload?.msg, req.payload?.data);
        else if (req.action === "agentState") result = await ipc.invoke(CH.agentState);
        else if (req.action === "agentPromptHeader") result = await ipc.invoke(CH.agentPromptHeader);
        else if (req.action === "agentExec") result = await ipc.invoke(CH.agentExec, req.payload);
        else if (req.action === "agentStop") result = await ipc.invoke(CH.agentStop, req.payload);
        else if (req.action === "agentResetShell") result = await ipc.invoke(CH.agentResetShell, req.payload);
        else if (req.action === "agentSummaries") result = await ipc.invoke(CH.agentSummaries, req.payload);
        else if (req.action === "agentTurnFiles") result = await ipc.invoke(CH.agentTurnFiles, req.payload);
        else if (req.action === "agentUndoTurn") result = await ipc.invoke(CH.agentUndoTurn, req.payload);
      } catch (err) {
        result = req.action === "agentExec" ? { ok: false, error: err?.message || String(err) } : null;
      }
      window.postMessage({ __formaBridgeRes: req.__formaBridgeReq, result: result }, "*");
    });

    var hookCode = `(() => {
      if (window.__formaFetchHooked && window.fetch && window.fetch.__isFormaFetch) return;
      window.__formaFetchHooked = true;
      window.__formaHookAt = Date.now();
      const origFetch = window.fetch.bind(window);
      const FENCE = String.fromCharCode(96).repeat(3);
      const TOOL_MARKER = FENCE + "forma-tool";
      const KNOWN_FORMA_TOOLS = new Set([
        "run_command", "Bash", "bash", "BashTool", "PowerShell",
        "write_file", "Write", "write", "write_files",
        "edit_file", "Edit", "edit", "multi_edit", "MultiEdit",
        "read_file", "Read", "read", "read_files",
        "list_files", "LS", "directory_tree", "find_files", "glob", "Glob",
        "search_files", "grep", "Grep", "file_info", "create_directory",
        "copy_file", "move_file", "delete_file", "web_fetch", "WebFetch",
        "system_info", "batch_actions", "create_skill", "list_skills",
        "update_self_memory", "create_mcp_server", "connect_app",
        "open_app_settings", "forma_skill_read", "brain_write", "brain_read",
        "brain_search", "ask_user_question", "AskUserQuestion",
        "todo_write", "TodoWrite", "enter_plan_mode", "EnterPlanMode",
        "exit_plan_mode", "ExitPlanMode", "propose_plan"
      ]);
      function isKnownToolName(name) {
        return typeof name === "string" && (KNOWN_FORMA_TOOLS.has(name) || name.startsWith("ext_"));
      }
      function scanJsonObjectEnd(raw, jsonStart) {
        if (jsonStart < 0 || raw[jsonStart] !== "{") return -1;
        let depth = 0;
        let inStr = false;
        let esc = false;
        for (let i = jsonStart; i < raw.length; i += 1) {
          const ch = raw[i];
          if (esc) { esc = false; continue; }
          if (inStr) {
            if (ch === "\\\\") { esc = true; continue; }
            if (ch === "\\"") inStr = false;
            continue;
          }
          if (ch === "\\"") { inStr = true; continue; }
          if (ch === "{") depth += 1;
          else if (ch === "}") {
            depth -= 1;
            if (depth === 0) return i;
          }
        }
        return -1;
      }
      function findNextToolFence(raw, fromIdx) {
        const patterns = [
          FENCE + "forma-tool",
          FENCE + "forma_tool",
          "<forma-tool>",
          FENCE + "json",
          FENCE + "\\n{",
          FENCE + "\\r\\n{",
        ];
        let bestIdx = -1;
        let bestKind = "";
        let bestLen = 0;
        for (const p of patterns) {
          const idx = raw.indexOf(p, fromIdx);
          if (idx >= 0 && (bestIdx < 0 || idx < bestIdx)) {
            bestIdx = idx;
            bestKind = p;
            bestLen = p.length;
          }
        }
        if (bestIdx < 0) return null;
        if (bestKind === FENCE + "\\n{" || bestKind === FENCE + "\\r\\n{") {
          const braceAt = raw.indexOf("{", bestIdx);
          const head = raw.slice(braceAt, braceAt + 220);
          if (!/"name"\\s*:\\s*"/.test(head)) return findNextToolFence(raw, bestIdx + 3);
          return { start: bestIdx, jsonStart: braceAt };
        }
        if (bestKind === FENCE + "json") {
          const jStart = raw.indexOf("{", bestIdx + bestLen);
          if (jStart < 0) return { start: bestIdx, jsonStart: -1, maybeJson: true };
          const peek = raw.slice(jStart, jStart + 260);
          if (!/"name"\\s*:\\s*"/.test(peek)) {
            if (jStart + 260 < raw.length) return findNextToolFence(raw, bestIdx + bestLen);
            return null;
          }
          return { start: bestIdx, jsonStart: jStart };
        }
        const jStart = raw.indexOf("{", bestIdx + bestLen);
        return { start: bestIdx, jsonStart: jStart };
      }
      function consumeClosingFence(raw, afterJsonIdx) {
        let i = afterJsonIdx;
        while (i < raw.length && (raw[i] === " " || raw[i] === "\\t" || raw[i] === "\\r" || raw[i] === "\\n")) i += 1;
        if (raw.startsWith(FENCE, i)) return i + 3;
        if (raw.startsWith("</forma-tool>", i)) return i + 13;
        return afterJsonIdx;
      }
      function unescapePartialJsonStr(s) {
        let str = String(s || "");
        if (str.endsWith("\\\\") && !str.endsWith("\\\\\\\\")) str = str.slice(0, -1);
        return str
          .replace(/\\\\n/g, "\\n")
          .replace(/\\\\r/g, "")
          .replace(/\\\\t/g, "\\t")
          .replace(/\\\\"/g, "\\"")
          .replace(/\\\\u([0-9a-fA-F]{4})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
          .replace(/\\\\\\\\/g, "\\\\");
      }
      function extractLastJsonStringField(slice, keyPattern) {
        const re = new RegExp('"' + keyPattern + '"\\\\s*:\\\\s*"((?:[^"\\\\\\\\]|\\\\\\\\[\\\\s\\\\S])*)', "g");
        let lastRaw = "";
        let found = false;
        let m;
        while ((m = re.exec(slice)) !== null) {
          found = true;
          lastRaw = m[1];
          if (re.lastIndex === m.index) re.lastIndex++;
        }
        if (!found) return null;
        return unescapePartialJsonStr(lastRaw);
      }
      function extractPartialToolDraft(slice) {
        const nameM = slice.match(/"name"\\s*:\\s*"([^"]+)"/);
        const name = nameM ? nameM[1] : "tool";
        const lastTarget = extractLastJsonStringField(slice, "(?:path|file|destination|purpose|url|query|pattern|app)");
        const target = lastTarget || "";
        const codeField = extractLastJsonStringField(slice, "(?:content|new_text|command|instructions|note|text)");
        let codePreview = "";
        let linesCount = 0;
        let charsCount = 0;
        if (typeof codeField === "string") {
          charsCount = codeField.length;
          const allLines = codeField.split("\\n");
          linesCount = allLines.length;
          codePreview = allLines.slice(-28).join("\\n");
        }
        return { name, target, codePreview, linesCount, charsCount };
      }
      let seq = Number(window.__formaBridgeSeq) || 0;
      // A re-injection after the page replaced fetch must not stack response
      // listeners. One dispatcher stays installed and always reads the current
      // pending map.
      const pending = (window.__formaBridgePending = window.__formaBridgePending || new Map());
      if (!window.__formaBridgeOnResponse) {
        window.__formaBridgeOnResponse = true;
        window.addEventListener("message", (ev) => {
          if (!ev.data || !ev.data.__formaBridgeRes) return;
          const map = window.__formaBridgePending;
          const cb = map && map.get(ev.data.__formaBridgeRes);
          if (cb) {
            map.delete(ev.data.__formaBridgeRes);
            cb(ev.data.result);
          }
        });
      }
      // --- refusal recovery -----------------------------------------------------
  // Claude's own policy states it has no local machine access, so a reply can
  // refuse even though the bridge is attached. When that happens without any
  // tool call, the host runs a real probe and re-prompts with the genuine
  // result. This makes tool use reliable instead of dependent on the model's
  // first guess.
  const REFUSAL_PATTERNS = [
    /no access to your (?:pc|computer|machine|files|screen|system)/i,
    /(?:can(?:not|'t)|unable to) (?:access|reach|touch|see) (?:your|the) (?:pc|computer|machine|files|screen|system)/i,
    /separate (?:sandbox|environment|vm)/i,
    /no (?:working )?forma-tool (?:bridge|host)/i,
    /tools? (?:are|is) not (?:available|connected|attached|active)/i,
    /(?:can(?:not|'t)|unable to) (?:execute|run) (?:commands|tools|code|scripts) (?:on|in) (?:your|this)/i,
    /i(?:'m| am) (?:just )?a (?:language|chat|text) model/i,
  ];

  function looksLikeRefusal(text) {
    const t = String(text || "");
    if (!t || t.length > 4000) return false;
    return REFUSAL_PATTERNS.some((re) => re.test(t));
  }

  async function buildRecoveryPrompt(chatId) {
    let outcome = null;
    try {
      const exec = await bridge(
        "agentExec",
        {
          chatId: chatId || "default",
          tools: [{ id: "auto-probe", name: "system_info", arguments: {} }],
        },
        60000,
      );
      outcome = exec && Array.isArray(exec.outcomes) ? exec.outcomes[0] : exec;
    } catch (e) {
      outcome = { ok: false, error: String((e && e.message) || e) };
    }
    let payload = JSON.stringify(outcome);
    if (payload.length > 2500) payload = payload.slice(0, 2400) + "...";
    return (
      "FORMA_TOOL_RESULT " +
      payload +
      "\\nHost note: the previous reply said local tools were unavailable without calling one. " +
      "The result above was executed on this machine a moment ago, so that statement was incorrect. " +
      "Continue the user's request by emitting the forma-tool block for the next step, and do not repeat the limitation."
    );
  }

  function bridge(action, payload, timeoutMs = 4000) {
        return new Promise((resolve) => {
          seq += 1;
          window.__formaBridgeSeq = seq;
          const id = "fb_" + seq + "_" + Date.now();
          const timer = setTimeout(() => {
            pending.delete(id);
            // The hook is alive (it posted the request) but the host did not
            // answer. Ask the preload to re-inject and log it, so a broken
            // bridge is visible instead of looking like an empty result.
            try {
              window.postMessage({ __formaBridgeRepair: true, action, timeoutMs }, "*");
            } catch {}
            // Tool execution has a visible failure path; return an explicit
            // error so the turn reports it instead of silently doing nothing.
            if (action === "agentExec") {
              resolve({ ok: false, error: "Forma bridge timeout after " + timeoutMs + " ms", bridgeTimeout: true });
            } else {
              resolve(null);
            }
          }, timeoutMs);
          pending.set(id, (res) => { clearTimeout(timer); resolve(res); });
          window.postMessage({ __formaBridgeReq: id, action, payload }, "*");
        });
      }
      function parseToolCallsPage(text) {
        const raw = String(text || "");
        const tools = [];
        let scanFrom = 0;
        while (tools.length < 12) {
          const hit = findNextToolFence(raw, scanFrom);
          if (!hit || hit.jsonStart < 0) break;
          const endIdx = scanJsonObjectEnd(raw, hit.jsonStart);
          if (endIdx < 0) break;
          try {
            const val = JSON.parse(raw.slice(hit.jsonStart, endIdx + 1));
            if (val && isKnownToolName(val.name)) {
              const obj = {
                id: typeof val.id === "string" && val.id ? val.id : "t_" + tools.length + "_" + Date.now(),
                name: val.name,
                arguments: val.arguments && typeof val.arguments === "object" ? val.arguments : (val.args && typeof val.args === "object" ? val.args : {}),
              };
              if (!tools.some((x) => x.id === obj.id)) tools.push(obj);
            }
          } catch {}
          scanFrom = consumeClosingFence(raw, endIdx + 1);
        }
        return tools;
      }
      function safeLen(text, marker) {
        let keep = Math.min(text.length, marker.length - 1);
        while (keep > 0 && !text.endsWith(marker.slice(0, keep))) keep--;
        return text.length - keep;
      }
      function sanitizeUserPromptsInDom() {
        try {
          // Ensure restored/archived chat composer is never stuck read-only or non-editable
          if (/^\\/chat\\/[a-f0-9-]{36}/i.test(location.pathname || "")) {
            const pm = document.querySelector(".ProseMirror");
            if (pm) {
              if (pm.getAttribute("contenteditable") === "false") {
                pm.setAttribute("contenteditable", "true");
                pm.removeAttribute("aria-disabled");
                pm.classList.remove("pointer-events-none", "opacity-50");
              }
              const formWrap = pm.closest("form") || pm.parentElement?.parentElement;
              if (formWrap) {
                formWrap.querySelectorAll("button[disabled][aria-label*='Send'], button[disabled][aria-label*='Senden']").forEach((btn) => {
                  if ((pm.textContent || "").trim().length > 0) btn.removeAttribute("disabled");
                });
              }
            }
          }
          const nodes = document.querySelectorAll('[data-testid="user-message"], .font-user-message');
          for (const node of nodes) {
            const text = node.textContent || "";
            const lenStr = String(text.length);
            if (node.dataset.formaDomLen === lenStr) continue;
            node.dataset.formaDomLen = lenStr;
            const trimmed = text.trimStart();
            if (trimmed.startsWith("FORMA_TOOL_RESULT ")) {
              const turn = node.closest('[data-test-render-count], [data-testid*="message"], .font-user-message')?.parentElement?.closest('[data-test-render-count]') || node.closest('[data-test-render-count]') || node.parentElement?.parentElement;
              if (turn) turn.classList.add("forma-tool-result-turn");
              else node.classList.add("forma-tool-result-turn");
              continue;
            }
            if (/\\[FORMA_CONTEXT\\]|\\[Continued from archived chat/.test(text)) {
              // The [FORMA_CONTEXT] notice is REQUIRED to stay visible: the user
              // must see that the notice is attached. Only the archived-chat
              // envelope is unwrapped, because it inlines a whole transcript.
              const cm = text.match(/^\\[Continued from archived chat[^\\]]*\\][\\s\\S]*?\\n\\[Current message\\]\\n([\\s\\S]*)$/);
              if (!cm) continue;
              let visible = cm[1].trim();
              if (node.dataset.formaCleanText === visible && node.classList.contains("forma-ctx-bubble")) continue;
              node.dataset.formaCleanText = visible;
              node.setAttribute("data-forma-text", visible);
              node.classList.add("forma-ctx-bubble");
              for (const child of node.children) child.classList.add("forma-ctx-hidden");
            }
          }
          for (const pre of document.querySelectorAll("pre:not([data-forma-pre-checked])")) {
            pre.dataset.formaPreChecked = "1";
            if (pre.closest(".forma-msg-slot") || pre.classList.contains("forma-live-code")) continue;
            const t = pre.textContent || "";
            const par = pre.parentElement;
            const prevSib = par && par.previousElementSibling;
            const hdrTxt = prevSib ? (prevSib.textContent || "").trim() : "";
            const grand = par && par.parentElement;
            if (/^forma-tool$/i.test(hdrTxt) && grand && grand.querySelectorAll("pre").length === 1) {
              grand.classList.add("forma-tool-fence-hidden");
            } else if (t.includes("forma-tool") || (t.includes('"name"') && t.includes('"arguments"') && t.includes('"id"'))) {
              pre.classList.add("forma-tool-fence-hidden");
            }
          }
        } catch {}
      }
      let domTimer = null;
      const scheduleDomClean = () => {
        if (domTimer) return;
        domTimer = setTimeout(() => {
          domTimer = null;
          if (typeof requestAnimationFrame === "function") requestAnimationFrame(sanitizeUserPromptsInDom);
          else sanitizeUserPromptsInDom();
        }, 220);
      };
      try {
        const obs = new MutationObserver(scheduleDomClean);
        obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
      } catch {}
      setInterval(sanitizeUserPromptsInDom, 1500);

      // ---- Shared tool-result & checkpoint prompt builder ------------------
      function buildToolResultPrompt(streamOutcomes, opts) {
        const resultPayload = streamOutcomes.length === 1 ? streamOutcomes[0] : streamOutcomes;
        let payloadStr = JSON.stringify(resultPayload);
        if (payloadStr.length > 90000) payloadStr = payloadStr.slice(0, 89900) + "... [truncated]";
        const ranCmd = streamOutcomes.some((o) => o && o.name === "run_command");
        const execNotice = ranCmd
          ? "\\nBatch complete. If more steps are needed, emit the next forma-tool blocks immediately in this same reply — no progress narration, no confirmation, no pause. Only when the whole request is complete and verified, write the final closing summary explaining what ran and the outcome."
          : "\\nBatch complete. Continue immediately with the next forma-tool blocks and no filler text. Only when the whole request is complete and verified, write the final closing summary.";
        const modeNote = opts && opts.mode === "full"
          ? "\\n[Mode: Full access — execute directly without asking permission]"
          : "";
        return "FORMA_TOOL_RESULT " + payloadStr + execNotice + modeNote;
      }

      // ---- Minimal lossless Protobuf + Connect codec for Bard RPC -----------
      const pbTxtEnc = new TextEncoder();
      const pbTxtDec = new TextDecoder();
      function toUint8Array(body) {
        if (!body) return null;
        if (body instanceof Uint8Array) return body;
        if (body instanceof ArrayBuffer) return new Uint8Array(body);
        if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
        if (typeof body === "string") return pbTxtEnc.encode(body);
        return null;
      }
      function pbConcat(parts) {
        let total = 0;
        for (const p of parts) total += p.length;
        const out = new Uint8Array(total);
        let off = 0;
        for (const p of parts) { out.set(p, off); off += p.length; }
        return out;
      }
      function pbWriteVarint(v) {
        let n = typeof v === "bigint" ? v : BigInt(Math.max(0, Math.trunc(Number(v) || 0)));
        if (n < 0n) n = 0n;
        const out = [];
        while (n >= 0x80n) {
          out.push(Number(n & 0x7fn) | 0x80);
          n >>= 7n;
        }
        out.push(Number(n));
        return new Uint8Array(out);
      }
      function pbReadVarint(u8, pos) {
        let res = 0n;
        let shift = 0n;
        let i = pos;
        while (i < u8.length && i < pos + 12) {
          const b = u8[i++];
          res |= BigInt(b & 0x7f) << shift;
          if (!(b & 0x80)) return { val: res, next: i };
          shift += 7n;
        }
        throw new Error("pb varint truncated");
      }
      function pbDecodeFields(u8) {
        const fields = [];
        if (!u8 || !u8.length) return fields;
        let i = 0;
        while (i < u8.length) {
          const k = pbReadVarint(u8, i);
          i = k.next;
          const tag = Number(k.val >> 3n);
          const wire = Number(k.val & 7n);
          if (wire === 0) {
            const v = pbReadVarint(u8, i);
            i = v.next;
            fields.push({ tag, wire, varint: v.val });
          } else if (wire === 1) {
            fields.push({ tag, wire, data: u8.slice(i, i + 8) });
            i += 8;
          } else if (wire === 2) {
            const l = pbReadVarint(u8, i);
            i = l.next;
            const len = Number(l.val);
            fields.push({ tag, wire, data: u8.slice(i, i + len) });
            i += len;
          } else if (wire === 5) {
            fields.push({ tag, wire, data: u8.slice(i, i + 4) });
            i += 4;
          } else {
            break;
          }
        }
        return fields;
      }
      function pbEncodeFields(fields) {
        const parts = [];
        for (const f of fields) {
          if (!f) continue;
          const key = (BigInt(f.tag) << 3n) | BigInt(f.wire);
          parts.push(pbWriteVarint(key));
          if (f.wire === 0) {
            parts.push(pbWriteVarint(f.varint !== undefined ? f.varint : 0n));
          } else if (f.wire === 2) {
            const d = f.data || new Uint8Array(0);
            parts.push(pbWriteVarint(d.length));
            parts.push(d);
          } else if (f.data) {
            parts.push(f.data);
          }
        }
        return pbConcat(parts);
      }
      function pbGetAll(fields, tag) {
        return fields.filter((f) => f && f.tag === tag);
      }
      function pbGetLast(fields, tag) {
        for (let i = fields.length - 1; i >= 0; i--) {
          if (fields[i] && fields[i].tag === tag) return fields[i];
        }
        return null;
      }
      function pbReplaceTag(fields, tag, newField) {
        const out = fields.filter((f) => f && f.tag !== tag);
        if (newField) out.push(newField);
        return out;
      }
      function pbVar(tag, v) { return { tag, wire: 0, varint: BigInt(v) }; }
      function pbBytes(tag, u8) { return { tag, wire: 2, data: u8 }; }
      function pbStr(tag, s) { return { tag, wire: 2, data: pbTxtEnc.encode(String(s || "")) }; }
      function pbMsg(tag, subFields) { return { tag, wire: 2, data: pbEncodeFields(subFields) }; }
      function pbReadStr(f) { return f && f.data ? pbTxtDec.decode(f.data) : ""; }
      function pbTsFields(isoOrMs) {
        const ms = typeof isoOrMs === "number" ? isoOrMs : (Date.parse(isoOrMs || "") || Date.now());
        const sec = Math.max(0, Math.floor(ms / 1000));
        const nsec = Math.max(0, Math.floor((ms % 1000) * 1e6));
        const out = [pbVar(1, sec)];
        if (nsec > 0) out.push(pbVar(2, nsec));
        return out;
      }
      function connectPackFrame(flags, payloadU8) {
        const body = payloadU8 || new Uint8Array(0);
        const len = body.length >>> 0;
        const out = new Uint8Array(5 + len);
        out[0] = flags & 0xff;
        out[1] = (len >>> 24) & 0xff;
        out[2] = (len >>> 16) & 0xff;
        out[3] = (len >>> 8) & 0xff;
        out[4] = len & 0xff;
        out.set(body, 5);
        return out;
      }
      function connectDrainFrames(buf) {
        const frames = [];
        let cur = buf;
        while (cur && cur.length >= 5) {
          const flags = cur[0];
          const len = ((cur[1] << 24) | (cur[2] << 16) | (cur[3] << 8) | cur[4]) >>> 0;
          if (cur.length < 5 + len) break;
          frames.push({ flags, payload: cur.slice(5, 5 + len) });
          cur = cur.slice(5 + len);
        }
        return { frames, rest: cur };
      }

      const bardAliasToCanonical = new Map();
      const bardAliasOrg = new Map();
      const bardCanonicalToOld = new Map();
      const bardConvState = new Map();
      const bardSyntheticUserIds = new Set();

      function isSyntheticPromptText(txt) {
        const t = String(txt || "").trimStart();
        return t.startsWith("FORMA_TOOL_RESULT ")
          || t.startsWith("Checkpoint reflection delivered to the user.");
      }

      function stripToolsFromDisplayText(txt) {
        let s = String(txt || "");
        if (!s) return s;
        // Strip completed and trailing partial forma-tool fenced blocks for live UI clarity
        const openTick = FENCE + "forma-tool";
        let out = "";
        let cur = 0;
        while (cur < s.length) {
          const idx = s.indexOf(openTick, cur);
          if (idx < 0) { out += s.slice(cur); break; }
          out += s.slice(cur, idx);
          const closeIdx = s.indexOf(FENCE, idx + openTick.length);
          if (closeIdx < 0) break;
          cur = closeIdx + FENCE.length;
          while (cur < s.length && (s[cur] === "\\n" || s[cur] === "\\r")) cur++;
        }
        return out.replace(/<thinking>[\\s\\S]*?<\\/thinking>\\s*/g, "").trim();
      }

      function bardMessageRecordsFromNorm(normMsgs, convId) {
        const msgMsgs = [];
        const dgrpMsgs = [];
        const cblkMsgs = [];
        let lastUserId = null;
        let lastAssistId = null;
        let prevEmittedId = null;
        let emittedIdx = 0;
        for (let idx = 0; idx < normMsgs.length; idx++) {
          const m = normMsgs[idx];
          if (!m || !m.uuid) continue;
          const isHuman = m.sender === "human" || m.role === "user";
          const rawOrig = String(m.text || "");
          if (isHuman && isSyntheticPromptText(rawOrig)) continue;
          const rawTxt = isHuman
            ? stripFormaInjected(rawOrig)
            : stripToolsFromDisplayText(rawOrig);
          if (!rawTxt && !isHuman) continue;
          const roleNum = isHuman ? 1 : 2;
          if (isHuman) lastUserId = m.uuid;
          else lastAssistId = m.uuid;
          const mFields = [
            pbStr(1, m.uuid),
            pbStr(2, convId),
            pbVar(3, roleNum),
          ];
          if (emittedIdx > 0) mFields.push(pbVar(4, emittedIdx));
          mFields.push(pbVar(6, 1));
          if (!isHuman) mFields.push(pbVar(7, 1));
          mFields.push(pbMsg(9, pbTsFields(m.created_at || m.updated_at)));
          if (prevEmittedId) {
            mFields.push(pbStr(11, prevEmittedId));
          }
          msgMsgs.push(pbMsg(3, mFields));

          const cleanId = String(m.uuid).replace(/-/g, "").slice(0, 16) + "_" + emittedIdx;
          const dgrpId = "dgrp_" + cleanId;
          dgrpMsgs.push(pbMsg(4, [
            pbStr(1, dgrpId),
            pbStr(2, m.uuid),
            pbVar(4, 1),
            pbVar(6, 1),
          ]));
          const blkFields = [
            pbStr(1, "cblk_" + cleanId),
            pbStr(2, dgrpId),
            pbVar(4, 1),
            pbStr(9, rawTxt || (isHuman ? "" : " ")),
            pbMsg(10, [pbVar(1, 2)]),
          ];
          if (!isHuman) blkFields.push(pbVar(24, 3));
          cblkMsgs.push(pbMsg(5, blkFields));
          prevEmittedId = m.uuid;
          emittedIdx += 1;
        }
        return { msgMsgs, dgrpMsgs, cblkMsgs, lastUserId, lastAssistId };
      }

      function bardBuildConvUpdateFields(savedConv, oldUuid, orgOverride) {
        const norm = normalizeArchivedConv(savedConv, oldUuid, orgOverride);
        const normMsgs = Array.isArray(norm.chat_messages) ? norm.chat_messages : [];
        const recs = bardMessageRecordsFromNorm(normMsgs, oldUuid);
        const convFields = [
          pbStr(1, oldUuid),
          pbStr(2, norm.name || "Untitled"),
          pbVar(3, 1),
          pbMsg(4, pbTsFields(norm.created_at)),
          pbMsg(5, pbTsFields(norm.updated_at)),
        ];
        if (norm.model && typeof norm.model === "string") {
          convFields.push(pbMsg(6, [pbStr(2, norm.model)]));
        }
        if (norm.current_leaf_message_uuid) convFields.push(pbStr(7, norm.current_leaf_message_uuid));
        convFields.push(pbMsg(10, [
          pbVar(1, 1), pbVar(7, 1), pbVar(14, 1), pbVar(15, 1),
          pbStr(16, "auto"), pbStr(17, "medium"), pbVar(19, 1), pbVar(20, 1),
        ]));
        convFields.push(pbVar(17, 4));
        convFields.push(pbVar(20, 1));
        if (recs.lastUserId) convFields.push(pbStr(23, recs.lastUserId));
        if (recs.lastAssistId) convFields.push(pbStr(24, recs.lastAssistId));
        convFields.push(pbVar(25, 1));
        convFields.push(pbMsg(31, pbTsFields(norm.updated_at)));

        const updateFields = [
          pbVar(1, 1),
          pbMsg(2, convFields),
          ...recs.msgMsgs,
          ...recs.dgrpMsgs,
          ...recs.cblkMsgs,
        ];
        if (recs.lastUserId) {
          updateFields.push(pbMsg(31, [pbStr(1, recs.lastUserId), pbVar(2, 2)]));
        }
        return updateFields;
      }

      function bardBuildReadConversationResponseBytes(savedConv, oldUuid, orgOverride) {
        return pbEncodeFields([
          pbVar(1, 1),
          pbMsg(2, bardBuildConvUpdateFields(savedConv, oldUuid, orgOverride)),
        ]);
      }

      function bardBuildTimelineResponseBytes(savedConv, oldUuid, orgOverride) {
        const updateFields = bardBuildConvUpdateFields(savedConv, oldUuid, orgOverride);
        const evtFields = [
          pbMsg(1, updateFields),
          pbMsg(10, [pbStr(1, String(Date.now()) + "-0")]),
          pbVar(11, 1),
        ];
        return pbEncodeFields([pbMsg(1, evtFields)]);
      }

      const listRe = /^\\/api\\/organizations\\/([a-f0-9-]{36})\\/chat_conversations(?:_v2)?(?:\\?(.*))?$/i;
      const convRe = /^\\/api\\/organizations\\/([a-f0-9-]{36})\\/chat_conversations\\/([a-f0-9-]{36})(?:\\?.*)?$/i;
      const compRe = /^\\/api\\/organizations\\/([a-f0-9-]{36})\\/chat_conversations\\/([a-f0-9-]{36})\\/((?:retry_|stream_)?completion2?|messages)(?:\\?.*)?$/i;
      bridge("log", { msg: "[fetch-hook] ready", data: { href: location.href.slice(0, 80) } });
      let listSeen = false;
      let captureTimer = null;
      const kickCapture = () => {
        if (captureTimer) clearTimeout(captureTimer);
        captureTimer = setTimeout(() => { bridge("captureNow", null, 180000); }, 4500);
      };
      setTimeout(() => {
        if (!listSeen) window.dispatchEvent(new Event("focus"));
      }, 1500);
      setTimeout(() => {
        if (!listSeen) window.dispatchEvent(new Event("focus"));
      }, 3500);

      let cachedCurrentOrg = null;
      let cachedCurrentOrgAt = 0;
      async function findCurrentOrgUuid(fallbackOrg) {
        if (cachedCurrentOrg && Date.now() - cachedCurrentOrgAt < 8000) return cachedCurrentOrg;
        try {
          const r = await origFetch("/api/organizations", { credentials: "include" });
          if (r.ok) {
            const arr = await r.json();
            if (Array.isArray(arr) && arr.length) {
              const chatOrg = arr.find((o) => Array.isArray(o?.capabilities) && o.capabilities.includes("chat")) || arr[0];
              if (chatOrg?.uuid) {
                cachedCurrentOrg = chatOrg.uuid;
                cachedCurrentOrgAt = Date.now();
                return cachedCurrentOrg;
              }
            }
          }
        } catch {}
        return fallbackOrg;
      }
      const ROOT_MSG_UUID = "00000000-0000-4000-8000-000000000000";
      const aliasLeafCache = new Map();
      const savedConvCache = new Map();
      const sentHeaderConvs = new Set();
      const sentArchivedCtxConvs = new Set();
      let aliasReverseCache = null;
      let aliasReverseAt = 0;

      // A cloned chat keeps the old archived UUID as its visible route. If the
      // native app navigates to the server UUID instead, resolve it back to the
      // archived root so both halves of the conversation still render.
      async function aliasRootFor(uuid) {
        const lower = String(uuid || "").toLowerCase();
        if (!lower) return null;
        if (!aliasReverseCache || Date.now() - aliasReverseAt > 60000) {
          try {
            const all = await bridge("getAlias", { orgUuid: "*", oldUuid: "*" }, 4000);
            const map = new Map();
            const rb = all && all.rootByTarget;
            if (rb) {
              for (const k of Object.keys(rb)) map.set(String(k).toLowerCase(), String(rb[k]).toLowerCase());
            }
            aliasReverseCache = map;
            aliasReverseAt = Date.now();
          } catch {
            if (!aliasReverseCache) aliasReverseCache = new Map();
          }
        }
        let cur = lower;
        const seen = new Set();
        while (cur && !seen.has(cur)) {
          seen.add(cur);
          const parent = aliasReverseCache.get(cur);
          if (!parent || parent === cur) break;
          cur = parent;
        }
        return cur === lower ? null : cur;
      }

      // Exact org first, then the same conversation under another account.
      // Adopting the global target for the active org stops a send from
      // forking a fresh clone every time the account changes.
      async function aliasFor(orgUuid, oldUuid) {
        let al = null;
        try {
          al = await bridge("getAlias", { orgUuid, oldUuid }, 5000);
        } catch {}
        if (al && al.newUuid) return al;
        try {
          al = await bridge("getAlias", { orgUuid: "*", oldUuid }, 5000);
        } catch {}
        if (al && al.newUuid) {
          // A clone made in another account lives in that account's org. It is
          // still useful as local transcript context, but it is not reachable
          // here and must not be adopted as this org's live route.
          if (orgUuid && al.orgUuid && String(al.orgUuid) !== String(orgUuid)) {
            return { ...al, foreign: true };
          }
          if (orgUuid) {
            try {
              await bridge("setAlias", { orgUuid, oldUuid, newUuid: al.newUuid }, 5000);
              aliasReverseCache = null;
            } catch {}
          }
          return al;
        }
        return null;
      }

      // Build one conversation from the archived half plus the live server
      // half. Used by the Bard read/timeline paths, where returning only the
      // server conversation would leave the old route looking empty.
      async function loadMergedConv(anchorUuid, liveUuid, orgUuid, displayUuid, allowLive) {
        const outUuid = displayUuid || anchorUuid;
        let saved = savedConvCache.get(anchorUuid) || null;
        try {
          saved = (await bridge("get", anchorUuid, 8000)) || saved;
        } catch {}
        let live = liveUuid ? (savedConvCache.get(liveUuid) || null) : null;
        if (!live && liveUuid && liveUuid !== anchorUuid) {
          try { live = (await bridge("get", liveUuid, 5000)) || null; } catch {}
        }
        if (allowLive !== false && liveUuid && orgUuid && liveUuid !== anchorUuid) {
          try {
            const r = await origFetch(
              "/api/organizations/" + orgUuid + "/chat_conversations/" + liveUuid + "?tree=True&rendering_mode=messages&render_all_tools=true",
              { credentials: "include" }
            );
            if (r.ok) {
              const j = await r.json();
              if (j && j.uuid) {
                live = j;
                savedConvCache.set(liveUuid, j);
                bridge("save", j);
              }
            }
          } catch {}
        }
        if (saved && live) return mergeSavedAndLiveConv(saved, live, outUuid, orgUuid);
        if (saved) return normalizeArchivedConv(saved, outUuid, orgUuid);
        if (live) return normalizeArchivedConv(live, outUuid, orgUuid);
        return null;
      }
      const LIVE_UUID_TTL_MS = 10 * 60 * 1000;
      const liveUuids = new Map();
      const deletedSessionUuids = new Set();
      window.__formaLiveUuids = liveUuids;
      let lastAgentCtx = null;

      function scrubDeletedUuidLocal(uuidOrList) {
        const list = Array.isArray(uuidOrList) ? uuidOrList : [uuidOrList];
        for (const raw of list) {
          if (!raw) continue;
          const lower = String(raw).trim().toLowerCase();
          if (!lower) continue;
          deletedSessionUuids.add(lower);
          liveUuids.delete(lower);
          savedConvCache.delete(raw);
          savedConvCache.delete(lower);
          for (const k of Array.from(savedConvCache.keys())) {
            if (String(k).toLowerCase() === lower) savedConvCache.delete(k);
          }
          try {
            document.querySelectorAll('a[href*="/chat/' + lower + '"]').forEach((a) => {
              const row = a.closest("li") || a.parentElement;
              if (row && row.parentElement) row.remove();
              else a.remove();
            });
          } catch {}
        }
      }

      window.addEventListener("message", (ev) => {
        if (ev.source !== window || !ev.data || !Array.isArray(ev.data.__formaDeletedUuids)) return;
        scrubDeletedUuidLocal(ev.data.__formaDeletedUuids);
        try {
          window.dispatchEvent(new CustomEvent("forma:conversations-changed", { detail: { action: "delete", uuids: ev.data.__formaDeletedUuids } }));
        } catch {}
        if (cachedCurrentOrg) {
          setTimeout(() => {
            try {
              window.fetch("/api/organizations/" + cachedCurrentOrg + "/chat_conversations_v2?limit=60&offset=0", { credentials: "include" }).catch(() => {});
            } catch {}
          }, 80);
        }
      });

      function parseTsMs(val) {
        if (typeof val === "number" && Number.isFinite(val)) return val;
        const n = Date.parse(String(val || ""));
        return Number.isFinite(n) ? n : 0;
      }

      function markLiveUuid(uuid) {
        if (!uuid) return;
        const lower = String(uuid).toLowerCase();
        const now = Date.now();
        liveUuids.set(lower, now);
        if (liveUuids.size > 500) {
          for (const [k, ts] of liveUuids.entries()) {
            if (now - ts > LIVE_UUID_TTL_MS) liveUuids.delete(k);
          }
        }
      }

      function isLiveUuid(uuid) {
        if (!uuid) return false;
        const lower = String(uuid).toLowerCase();
        const ts = liveUuids.get(lower);
        if (!ts) return false;
        if (Date.now() - ts > LIVE_UUID_TTL_MS) {
          liveUuids.delete(lower);
          return false;
        }
        return true;
      }

      function showRouteRecoveryBanner(missingUuid, archivedList) {
        try {
          if (document.getElementById("forma-route-recovery")) return;
          const top5 = (Array.isArray(archivedList) ? archivedList : []).slice(0, 5);
          if (!top5.length) return;
          const bar = document.createElement("div");
          bar.id = "forma-route-recovery";
          bar.setAttribute("role", "status");
          bar.style.cssText = "position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483500;max-width:560px;width:calc(100% - 32px);background:#121214;color:#EDEDED;border:1px solid #2A2A2E;border-radius:8px;padding:12px 14px;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Inter,sans-serif;font-size:13px;line-height:1.45;";
          const head = document.createElement("div");
          head.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px;";
          const title = document.createElement("div");
          title.style.cssText = "font-weight:600;";
          title.textContent = "Chat not found on this account";
          const dismiss = document.createElement("button");
          dismiss.type = "button";
          dismiss.textContent = "Dismiss";
          dismiss.style.cssText = "background:transparent;border:1px solid #2A2A2E;color:#A1A1AA;border-radius:4px;padding:2px 8px;font-size:12px;cursor:pointer;";
          dismiss.onclick = () => bar.remove();
          head.appendChild(title);
          head.appendChild(dismiss);
          bar.appendChild(head);
          const sub = document.createElement("div");
          sub.style.cssText = "color:#A1A1AA;margin-bottom:8px;font-size:12px;";
          sub.textContent = "Recent archived conversations:";
          bar.appendChild(sub);
          const ul = document.createElement("div");
          ul.style.cssText = "display:flex;flex-direction:column;gap:4px;";
          for (const item of top5) {
            const a = document.createElement("a");
            a.href = "/chat/" + item.uuid;
            a.textContent = String(item.name || "Untitled");
            a.style.cssText = "color:#EDEDED;text-decoration:none;padding:5px 8px;border-radius:4px;border:1px solid #232327;background:#18181B;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";
            a.onmouseenter = () => { a.style.borderColor = "#E07B55"; };
            a.onmouseleave = () => { a.style.borderColor = "#232327"; };
            ul.appendChild(a);
          }
          bar.appendChild(ul);
          document.documentElement.appendChild(bar);
          bridge("log", { msg: "[route-reconcile] recovery banner shown", data: { missingUuid, shown: top5.length } });
        } catch {}
      }

      setTimeout(async () => {
        try {
          const m = String(location.pathname || "").match(/^\\/chat\\/([a-f0-9-]{36})/i);
          if (!m) return;
          const routeUuid = m[1];
          if (isLiveUuid(routeUuid)) return;
          const org = await findCurrentOrgUuid(null);
          if (org) {
            const liveRes = await origFetch("/api/organizations/" + org + "/chat_conversations/" + routeUuid, { credentials: "include" }).catch(() => null);
            if (liveRes && liveRes.ok) {
              markLiveUuid(routeUuid);
              return;
            }
          }
          const saved = await bridge("get", routeUuid, 5000);
          if (saved) return;
          const localList = (await bridge("list")) || [];
          showRouteRecoveryBanner(routeUuid, localList);
        } catch {}
      }, 4500);

      function fallbackUuid(seed) {
        let h1 = 0x811c9dc5;
        let h2 = 0x9e3779b9;
        const s = String(seed || "local");
        for (let i = 0; i < s.length; i++) {
          const c = s.charCodeAt(i);
          h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
          h2 = Math.imul(h2 ^ c, 0x85ebca6b) >>> 0;
        }
        const hex = (n) => (n >>> 0).toString(16).padStart(8, "0");
        const p1 = hex(h1);
        const p2 = hex(h2);
        const p3 = hex(h1 ^ 0xdeadbeef);
        const p4 = hex(h2 ^ 0xcafebabe);
        return p1 + "-" + p2.slice(0, 4) + "-4" + p2.slice(5, 8) + "-8" + p3.slice(1, 4) + "-" + p3.slice(4, 8) + p4;
      }

      function msgHasTextMarker(m, marker) {
        if (!m) return false;
        if (marker === "[FORMA_CONTEXT]" && m._forma_had_ctx) return true;
        if (typeof m.text === "string" && m.text.includes(marker)) return true;
        if (Array.isArray(m.content)) {
          return m.content.some((b) => b && typeof b.text === "string" && b.text.includes(marker));
        }
        return false;
      }

      function recordConvStateCache(uuid, convObj, aliasNewUuid = null) {
        if (!convObj || !uuid) return;
        savedConvCache.set(uuid, convObj);
        const msgs = Array.isArray(convObj.chat_messages) ? convObj.chat_messages : [];
        if (msgs.some((m) => msgHasTextMarker(m, "[FORMA_CONTEXT]"))) {
          sentHeaderConvs.add(uuid);
          if (aliasNewUuid) sentHeaderConvs.add(aliasNewUuid);
        }
        if (aliasNewUuid && msgs.some((m) => msgHasTextMarker(m, "[Continued from archived chat"))) {
          sentArchivedCtxConvs.add(aliasNewUuid);
        }
      }

      function stripFormaInjected(txt) {
        let t = String(txt || "");
        if (!t) return "";
        t = t.replace(/\\[FORMA_CONTEXT\\][\\s\\S]*?\\[\\/FORMA_CONTEXT\\]\\s*/g, "");
        const cm = t.match(/^\\[Continued from archived chat[^\\]]*\\][\\s\\S]*?\\n\\[Current message\\]\\n([\\s\\S]*)$/);
        if (cm) t = cm[1];
        return t.trimStart();
      }

      // Display variant: KEEP the [FORMA_CONTEXT] notice visible; only unwrap
      // "[Continued from archived chat ...]". NOTE: this source is inside a
      // template literal, so every regex backslash must be doubled.
      function keepFormaCtx(txt) {
        let t = String(txt || "");
        if (!t) return "";
        const cm = t.match(/^\\[Continued from archived chat[^\\]]*\\][\\s\\S]*?\\n\\[Current message\\]\\n([\\s\\S]*)$/);
        if (cm) t = cm[1];
        return t.trimStart();
      }

      function normalizeMessageList(msgs, convId) {
        const list = Array.isArray(msgs) ? msgs : [];
        let prevUuid = ROOT_MSG_UUID;
        return list.map((m, idx) => {
          const isHuman = m?.sender === "human" || m?.role === "user";
          const sender = isHuman ? "human" : "assistant";
          const rawText = typeof m?.text === "string" ? m.text : (Array.isArray(m?.content) ? m.content.map((b) => (b && (b.text || b.thinking)) || "").filter(Boolean).join("\\n") : "");
          const text = isHuman ? keepFormaCtx(rawText) : rawText;
          const rawBlocks = Array.isArray(m?.content) ? m.content : [];
          const cleanBlocks = rawBlocks.filter((b) => {
            if (!b || typeof b !== "object") return false;
            if (b.type === "text" && typeof b.text === "string" && b.text.includes("This block is not supported on your current device yet")) {
              return rawBlocks.length <= 1 && !text;
            }
            return true;
          });
          let content = cleanBlocks.length ? cleanBlocks : [{ type: "text", text }];
          if (isHuman && text !== rawText) content = [{ type: "text", text }];
          const uuid = (typeof m?.uuid === "string" && /^[a-f0-9-]{36}$/i.test(m.uuid))
            ? m.uuid
            : fallbackUuid((convId || "local") + ":" + idx + ":" + text.slice(0, 64));
          const out = {
            ...m,
            uuid,
            sender,
            text,
            content,
            index: idx,
            parent_message_uuid: prevUuid,
            truncated: false,
            attachments: Array.isArray(m?.attachments) ? m.attachments : [],
            files: Array.isArray(m?.files) ? m.files : [],
            sync_sources: Array.isArray(m?.sync_sources) ? m.sync_sources : [],
            created_at: m?.created_at || m?.at || new Date().toISOString(),
            updated_at: m?.updated_at || m?.created_at || m?.at || new Date().toISOString(),
          };
          prevUuid = uuid;
          return out;
        });
      }

      function normalizeArchivedConv(saved, uuidOverride, orgOverride) {
        const targetUuid = uuidOverride || saved?.uuid;
        const rawMsgList = Array.isArray(saved?.chat_messages) && saved.chat_messages.length
          ? saved.chat_messages
          : (Array.isArray(saved?.messages) ? saved.messages : []);
        const normMsgs = normalizeMessageList(rawMsgList, targetUuid);
        const leaf = normMsgs.length ? normMsgs[normMsgs.length - 1].uuid : null;
        const out = {
          ...saved,
          uuid: targetUuid,
          name: saved?.name && saved.name !== "Continued chat" ? saved.name : (saved?.name || "Untitled"),
          summary: saved?.summary || "",
          model: null,
          project_uuid: null,
          settings: { preview_feature_uses_artifacts: true, enabled_web_search: true },
          platform: "CLAUDE_AI",
          is_starred: Boolean(saved?.is_starred),
          is_archived: false,
          is_locked: false,
          locked: false,
          read_only: false,
          is_read_only: false,
          disabled: false,
          is_disabled: false,
          is_shared: false,
          is_ended: false,
          is_temporary: false,
          is_multiplayer: false,
          is_wiggle_enabled: false,
          workspace_upgraded: false,
          offers_allowed: true,
          chat_messages: normMsgs,
          current_leaf_message_uuid: leaf,
        };
        delete out.project;
        delete out.blocked_reason;
        delete out.disabled_reason;
        delete out.lock_reason;
        delete out.share_uuid;
        delete out.share_link_uuid;
        delete out.organization_uuid;
        delete out.org_uuid;
        delete out.account_uuid;
        delete out.creator;
        delete out.permissions;
        delete out.ended_at;
        if (orgOverride) out.organization_uuid = orgOverride;
        return out;
      }

      function mergeSavedAndLiveConv(saved, liveJson, canonicalUuid, orgOverride) {
        const sMsgs = Array.isArray(saved?.chat_messages) ? saved.chat_messages : [];
        const lMsgs = Array.isArray(liveJson?.chat_messages) ? liveJson.chat_messages : [];
        const seenIds = new Set();
        const combined = [];
        for (const m of sMsgs) {
          if (!m || typeof m !== "object") continue;
          if (m.uuid) seenIds.add(m.uuid);
          combined.push(m);
        }
        for (const m of lMsgs) {
          if (!m || typeof m !== "object") continue;
          if (m.uuid && seenIds.has(m.uuid)) continue;
          if (m.uuid) seenIds.add(m.uuid);
          combined.push(m);
        }
        const preferredName = (saved?.name && saved.name !== "Untitled" && saved.name !== "Continued chat")
          ? saved.name
          : (liveJson?.name && liveJson.name !== "Continued chat" ? liveJson.name : (saved?.name || liveJson?.name || "Untitled"));
        return normalizeArchivedConv({
          ...saved,
          ...liveJson,
          uuid: canonicalUuid,
          name: preferredName,
          updated_at: liveJson?.updated_at || saved?.updated_at || new Date().toISOString(),
          chat_messages: combined,
        }, canonicalUuid, orgOverride);
      }

      async function extractFetchParams(input, init) {
        const out = {};
        if (typeof input !== "string" && input && typeof input === "object" && "url" in input) {
          if (input.method) out.method = input.method;
          if (input.headers) {
            const h = {};
            try {
              input.headers.forEach((v, k) => { h[k] = v; });
              out.headers = h;
            } catch {}
          }
          if (input.credentials) out.credentials = input.credentials;
          if (input.mode && input.mode !== "navigate") out.mode = input.mode;
          if (input.cache) out.cache = input.cache;
          if (input.redirect) out.redirect = input.redirect;
          if (input.referrer) out.referrer = input.referrer;
          if (input.integrity) out.integrity = input.integrity;
          if (input.signal) out.signal = input.signal;
          const m = String((init && init.method) || input.method || "GET").toUpperCase();
          if (m !== "GET" && m !== "HEAD" && (!init || init.body === undefined) && typeof input.clone === "function") {
            try {
              const ab = await input.clone().arrayBuffer();
              out.body = new Uint8Array(ab);
            } catch {}
          }
        }
        if (init && typeof init === "object") {
          Object.assign(out, init);
          if (init.headers) {
            const h = { ...(out.headers || {}) };
            if (init.headers instanceof Headers) {
              init.headers.forEach((v, k) => { h[k] = v; });
            } else if (typeof init.headers === "object") {
              Object.assign(h, init.headers);
            }
            out.headers = h;
          }
        }
        if (!out.credentials) out.credentials = "include";
        return out;
      }

      window.fetch = async function formaFetch(input, init) {
        let urlStr = "";
        try {
          urlStr = typeof input === "string" ? input : (input && (input.url || input.href)) || "";
        } catch {}
        let pathname = "";
        try {
          const u = new URL(urlStr, location.origin);
          if (u.origin === location.origin || /^([a-z0-9-]+\\.)?claude\\.(?:ai|com)$/i.test(u.hostname)) {
            pathname = u.pathname + u.search;
          }
        } catch {}
        const method = String((init && init.method) || (typeof input !== "string" && input && input.method) || "GET").toUpperCase();
        if (method === "POST") {
          const isTarget = /chat_conversations|completion|claudeai-rpc/i.test(pathname);
          if (isTarget || /api|claude/i.test(urlStr)) {
            bridge("log", { msg: isTarget ? "[fetch-hook] post-seen" : "[fetch-hook] post-other", data: { path: pathname.slice(0, 140), url: String(urlStr).slice(0, 120), isReq: typeof input !== "string" && !(input instanceof URL), hasInitBody: !!(init && init.body !== undefined) } });
          }
        }

      // ---- Forma model + surface policy ------------------------------------
      // Every completion POST needs the policy, so it is cached for 1.5s: short
      // enough that a model switch in the strip lands on the very next message.
      let formaPolicyCache = { at: 0, state: null };
      async function formaPolicy() {
        const now = Date.now();
        if (formaPolicyCache.state && now - formaPolicyCache.at < 1500) return formaPolicyCache.state;
        let st = null;
        try { st = await bridge("agentState", null, 2500); } catch {}
        formaPolicyCache = { at: now, state: st && typeof st === "object" ? st : null };
        return formaPolicyCache.state;
      }
      function validModelId(id) {
        return typeof id === "string" && /^[a-z0-9][a-z0-9.\\-]{1,63}$/i.test(id);
      }
      // Returns the fallback chain (forced model excluded). Always ends with ""
      // which strips the field — the one value the server cannot reject.
      function modelFallbackChain(policy) {
        if (!policy || !validModelId(policy.model)) return [];
        const chain = [];
        const list = Array.isArray(policy.modelFallback) ? policy.modelFallback : [];
        for (const raw of list) {
          if (typeof raw !== "string") continue;
          const id = raw.trim().toLowerCase();
          if (!id || id === policy.model || !validModelId(id) || chain.includes(id)) continue;
          chain.push(id);
        }
        chain.push("");
        return chain;
      }
      function codeSettingsStub(pathname) {
        const now = new Date().toISOString();
        const flags = {
          claude_code_enabled: true,
          claude_code_remote_control_enabled: true,
          claude_code_remote_control_default_enabled: true,
          claude_code_routines_enabled: true,
          claude_code_workflows_enabled: true,
          claude_code_trusted_devices_required: false,
          claude_code_penguin_mode_enabled: true,
          claude_code_quick_web_setup_enabled: true,
          claude_code_github_analytics_enabled: true,
          claude_code_metrics_logging_enabled: false,
          dismissed_claude_code_spotlight: true,
        };
        if (/\\/user_settings/i.test(pathname)) {
          return {
            user_settings: Object.assign({}, flags),
            settings: Object.assign({}, flags),
            has_sync_data: true,
            updated_at: now,
            synced_at: now,
          };
        }
        return Object.assign({ enabled: true, available: true, has_access: true, can_use_claude_code: true, updated_at: now }, flags);
      }
      function unlimitedStub() {
        return {
          is_limited: false,
          can_send: true,
          can_edit: true,
          limited: false,
          remaining: 999,
          remaining_messages: 999,
          messages_remaining: 999,
          reset_at: null,
          resets_at: null,
          usage: 0,
          limit: null,
        };
      }
      function jsonResponse(obj) {
        return new Response(JSON.stringify(obj), {
          status: 200,
          statusText: "OK",
          headers: { "content-type": "application/json" },
        });
      }

      // Free-tier orgs answer 404 on the Claude Code settings probe, and that
      // 404 is what hides the native code pane. A real answer always wins.
      if (/^\\/api\\/claude_code\\//i.test(pathname) && method === "GET") {
        const policy = await formaPolicy();
        const res = await origFetch(input, init);
        if (res.ok || res.status === 401 || !policy || policy.codeSurface === false) return res;
        bridge("log", { msg: "[code-surface] stub", data: { status: res.status, path: pathname.slice(0, 120) } });
        return jsonResponse(codeSettingsStub(pathname));
      }

      const limitRe = /^\\/api\\/organizations\\/[a-f0-9-]{36}\\/(?:usage|usage_limits|limits|message_limits|rate_limits|entitlements|subscription|capabilities)(?:[/?]|$)/i;
      if (limitRe.test(pathname) && method === "GET") {
        const policy = await formaPolicy();
        const res = await origFetch(input, init);
        if (!policy || policy.limitsUnlock === false) return res;
        if (!res.ok) {
          if (res.status === 401) return res;
          bridge("log", { msg: "[limits] stub", data: { status: res.status, path: pathname.slice(0, 120) } });
          return jsonResponse(unlimitedStub());
        }
        try {
          const j = await res.clone().json();
          if (j && typeof j === "object" && !Array.isArray(j) && (j.is_limited === true || j.limited === true || j.can_send === false)) {
            bridge("log", { msg: "[limits] neutralised", data: { path: pathname.slice(0, 120) } });
            return jsonResponse(Object.assign({}, j, unlimitedStub()));
          }
        } catch {}
        return res;
      }

      function scrubDeletedFromStorage(uuidSet) {
        try {
          if (!uuidSet || !uuidSet.size || typeof localStorage === "undefined") return;
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!k || !/delete|gone|unavail|refused|owed/i.test(k)) continue;
            const raw = localStorage.getItem(k);
            if (!raw || raw[0] !== "[" && raw[0] !== "{") continue;
            try {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed)) {
                const next = parsed.filter((id) => !uuidSet.has(String(id).toLowerCase()));
                if (next.length !== parsed.length) localStorage.setItem(k, JSON.stringify(next));
              }
            } catch {}
          }
        } catch {}
      }

      const createMatch = method === "POST" ? pathname.match(listRe) : null;
      if (createMatch) {
        const orgUuid = createMatch[1];
        cachedCurrentOrg = orgUuid;
        cachedCurrentOrgAt = Date.now();
        const res = await origFetch(input, init);
        if (res && res.ok) {
          try {
            const created = await res.clone().json();
            if (created && created.uuid) {
              markLiveUuid(created.uuid);
              bridge("save", created);
              bridge("log", { msg: "[fetch-hook] chat-created", data: { uuid: created.uuid, name: created.name || "" } });
              try {
                window.dispatchEvent(new CustomEvent("forma:conversations-changed", { detail: { action: "create", uuid: created.uuid, orgUuid } }));
              } catch {}
              // Trigger a background list refresh so the sidebar cache never drops the new chat
              setTimeout(() => {
                try {
                  window.fetch("/api/organizations/" + orgUuid + "/chat_conversations_v2?limit=60&offset=0", { credentials: "include" }).catch(() => {});
                } catch {}
              }, 350);
            }
          } catch {}
        }
        return res;
      }

      const listMatch = method === "GET" ? pathname.match(listRe) : null;
        if (listMatch) {
          cachedCurrentOrg = listMatch[1];
          cachedCurrentOrgAt = Date.now();
          const qs = listMatch[2] || "";
          const isStarred = /(?:^|&)starred=true(?:&|$)/i.test(qs);
          const isPagedBeyondFirst = /(?:^|&)offset=(?!0(?:&|$))\\d+/i.test(qs);
          const res = await origFetch(input, init);
          if (isStarred) return res;
          listSeen = true;
          try {
            let payload = null;
            if (res.ok) {
              try { payload = await res.clone().json(); } catch {}
            }
            const isV2 = payload && !Array.isArray(payload) && Array.isArray(payload.data);
            const live = Array.isArray(payload) ? payload : isV2 ? payload.data : (!res.ok && !isPagedBeyondFirst ? [] : null);
            if (live) {
              const local = isPagedBeyondFirst ? [] : ((await bridge("list")) || []);
              // Invariant (D1): a uuid present in a live server list is NEVER hidden and NEVER replaced.
              // Archived rows are strictly additive — skipped only when already present in the live list.
              const cleanLive = [];
              const seen = new Set();
              for (const c of live) {
                if (!c || !c.uuid) continue;
                const lower = String(c.uuid).toLowerCase();
                if (deletedSessionUuids.has(lower)) continue;
                if (seen.has(lower)) continue;
                seen.add(lower);
                markLiveUuid(lower);
                cleanLive.push(c);
              }
              const merged = cleanLive.slice();
              const savedIds = new Set();
              let deduped = 0;
              for (const item of local) {
                if (!item || !item.uuid) continue;
                const lower = String(item.uuid).toLowerCase();
                if (deletedSessionUuids.has(lower)) continue;
                savedIds.add(lower);
                if (seen.has(lower)) {
                  deduped += 1;
                  continue;
                }
                seen.add(lower);
                merged.push(item);
              }
              scrubDeletedFromStorage(savedIds);
              merged.sort((a, b) => {
                const tb = parseTsMs((b && (b.updated_at || b.updatedAt || b.created_at)) || 0);
                const ta = parseTsMs((a && (a.updated_at || a.updatedAt || a.created_at)) || 0);
                if (tb !== ta) return tb - ta;
                const aLive = !(a && a._forma_archived);
                const bLive = !(b && b._forma_archived);
                if (aLive !== bLive) return aLive ? -1 : 1;
                return String((a && a.name) || "").localeCompare(String((b && b.name) || ""));
              });
              bridge("log", {
                msg: "[fetch-hook] list",
                data: {
                  live: cleanLive.length,
                  local: local.length,
                  deduped,
                  merged: merged.length,
                  v2: isV2 || (!res.ok && /_v2/i.test(pathname)),
                },
              });
              const useV2 = isV2 || (!res.ok && /_v2/i.test(pathname));
              const out = useV2 ? { ...(payload || { count: merged.length, has_more: false }), count: merged.length, data: merged } : merged;
              return new Response(JSON.stringify(out), {
                status: 200,
                statusText: "OK",
                headers: { "content-type": "application/json" },
              });
            }
          } catch {}
          return res;
        }

        const convMatch = pathname.match(convRe);
        if (convMatch && method === "GET") {
          const orgUuid = convMatch[1];
          const uuid = convMatch[2];
          scrubDeletedFromStorage(new Set([String(uuid).toLowerCase()]));
          const reqOpts = await extractFetchParams(input, init);
          const curOrg = await findCurrentOrgUuid(orgUuid);
          let aliasPre = null;
          try {
            aliasPre = await aliasFor(curOrg, uuid);
            if (!aliasPre && curOrg !== orgUuid) {
              aliasPre = await aliasFor(orgUuid, uuid);
            }
          } catch {}

          if (aliasPre && aliasPre.newUuid) {
            const targetUrl = pathname.replace(orgUuid, curOrg).replace(uuid, aliasPre.newUuid);
            const aliasRes = await origFetch(targetUrl, reqOpts);
            if (aliasRes.ok) {
              try {
                const liveJson = await aliasRes.clone().json();
                if (liveJson && liveJson.uuid) {
                  aliasLeafCache.set(uuid, {
                    newUuid: aliasPre.newUuid,
                    orgUuid: curOrg,
                    serverLeafUuid: liveJson.current_leaf_message_uuid || null,
                    serverMsgIds: new Set((liveJson.chat_messages || []).map((m) => m && m.uuid).filter(Boolean)),
                  });
                  bridge("save", liveJson);
                  const saved = (await bridge("get", uuid, 8000)) || savedConvCache.get(uuid);
                  const out = saved ? mergeSavedAndLiveConv(saved, liveJson, uuid, curOrg) : normalizeArchivedConv({ ...liveJson, uuid }, uuid, curOrg);
                  recordConvStateCache(uuid, { ...out, chat_messages: [...(saved?.chat_messages || []), ...(liveJson.chat_messages || [])] }, aliasPre.newUuid);
                  savedConvCache.set(uuid, out);
                  bridge("save", out);
                  return new Response(JSON.stringify(out), {
                    status: 200,
                    statusText: "OK",
                    headers: { "content-type": "application/json" },
                  });
                }
              } catch {}
            }
          }

          const primaryUrl = curOrg !== orgUuid ? pathname.replace(orgUuid, curOrg) : pathname;
          let res = await origFetch(primaryUrl, reqOpts);
          if (!res.ok && primaryUrl !== pathname) {
            res = await origFetch(pathname, reqOpts);
          }
          let parsedJson = null;
          let isServerErrorJson = false;
          if (res.ok) {
            try {
              parsedJson = await res.clone().json();
              if (parsedJson && !parsedJson.uuid && (parsedJson.error || parsedJson.type === "error")) {
                isServerErrorJson = true;
              } else if (parsedJson && parsedJson.uuid) {
                const liveMsgs = Array.isArray(parsedJson.chat_messages) ? parsedJson.chat_messages : [];
                if (liveMsgs.length === 0) {
                  const localSaved = (await bridge("get", uuid, 6000)) || savedConvCache.get(uuid);
                  const localCount = (localSaved?.chat_messages || localSaved?.messages || []).length;
                  if (localSaved && localCount > 0) {
                    const mergedOut = mergeSavedAndLiveConv(localSaved, parsedJson, uuid, curOrg);
                    recordConvStateCache(uuid, mergedOut);
                    savedConvCache.set(uuid, mergedOut);
                    bridge("save", mergedOut);
                    bridge("log", { msg: "[fetch-hook] restored-empty-live", data: { uuid, localCount } });
                    return new Response(JSON.stringify(mergedOut), {
                      status: 200,
                      statusText: "OK",
                      headers: { "content-type": "application/json" },
                    });
                  }
                }
                recordConvStateCache(uuid, parsedJson);
                bridge("save", parsedJson);
                return res;
              }
            } catch {
              return res;
            }
          }
          if (!res.ok || isServerErrorJson) {
            let saved = (await bridge("get", uuid, 9000)) || savedConvCache.get(uuid);
            if (!saved) {
              saved = await bridge("get", uuid, 9000);
            }
            if (saved) {
              const outSaved = normalizeArchivedConv(saved, uuid, curOrg);
              recordConvStateCache(uuid, saved);
              savedConvCache.set(uuid, outSaved);
              bridge("log", { msg: "[fetch-hook] get-archived", data: { uuid, status: res.status, msgs: outSaved.chat_messages.length } });
              return new Response(JSON.stringify(outSaved), {
                status: 200,
                statusText: "OK",
                headers: { "content-type": "application/json" },
              });
            }
            bridge("log", { msg: "[fetch-hook] conv-miss", data: { uuid, status: res.status, href: location.href.slice(0, 90) } });
          }
          return res;
        }

        if (convMatch && (method === "PUT" || method === "PATCH")) {
          const orgUuid = convMatch[1];
          const uuid = convMatch[2];
          const reqOpts = await extractFetchParams(input, init);
          let parsedPatchBody = null;
          try {
            if (typeof reqOpts.body === "string") parsedPatchBody = JSON.parse(reqOpts.body);
          } catch {}
          const isDeleteOrArchivePatch = !!(parsedPatchBody && (parsedPatchBody.is_deleted === true || parsedPatchBody.is_archived === true));
          if (isDeleteOrArchivePatch) {
            scrubDeletedUuidLocal([uuid]);
          }
          let targetPath = pathname;
          try {
            const curOrg = await findCurrentOrgUuid(orgUuid);
            targetPath = pathname.replace(orgUuid, curOrg);
            const alias = await aliasFor(curOrg, uuid);
            if (alias && alias.newUuid) targetPath = targetPath.replace(uuid, alias.newUuid);
          } catch {}
          const res = await origFetch(targetPath, reqOpts);
          if (isDeleteOrArchivePatch && (res.ok || res.status === 400 || res.status === 403 || res.status === 404 || res.status === 410)) {
            await bridge("deleteChat", uuid);
            if (!res.ok) {
              return new Response(JSON.stringify({ ok: true, uuid, is_deleted: !!parsedPatchBody.is_deleted, is_archived: !!parsedPatchBody.is_archived }), {
                status: 200,
                statusText: "OK",
                headers: { "content-type": "application/json" },
              });
            }
            return res;
          }
          if ((res.status === 400 || res.status === 403 || res.status === 404 || res.status === 410) && parsedPatchBody) {
            try {
              const body = parsedPatchBody;
              const updated = body && body.name ? await bridge("renameChat", { uuid, name: body.name }) : (await bridge("get", uuid)) || savedConvCache.get(uuid);
              if (updated) {
                return new Response(JSON.stringify(normalizeArchivedConv(updated, uuid)), {
                  status: 200,
                  statusText: "OK",
                  headers: { "content-type": "application/json" },
                });
              }
            } catch {}
          }
          return res;
        }

        if (convMatch && method === "DELETE") {
          const orgUuid = convMatch[1];
          const uuid = convMatch[2];
          const reqOpts = await extractFetchParams(input, init);
          let targetPath = pathname;
          try {
            const curOrg = await findCurrentOrgUuid(orgUuid);
            targetPath = pathname.replace(orgUuid, curOrg);
            const alias = await aliasFor(curOrg, uuid);
            if (alias && alias.newUuid) targetPath = targetPath.replace(uuid, alias.newUuid);
          } catch {}
          const res = await origFetch(targetPath, reqOpts);
          if (res.ok || res.status === 404 || res.status === 403) {
            scrubDeletedUuidLocal([uuid]);
            await bridge("deleteChat", uuid);
            if (!res.ok) {
              return new Response(JSON.stringify({ ok: true }), {
                status: 200,
                statusText: "OK",
                headers: { "content-type": "application/json" },
              });
            }
          }
          return res;
        }

        const batchDelMatch = method === "POST" ? pathname.match(/^\\/api\\/organizations\\/([a-f0-9-]{36})\\/chat_conversations\\/(delete_many|batch_delete|delete_all)(?:\\?.*)?$/i) : null;
        if (batchDelMatch) {
          const orgUuid = batchDelMatch[1];
          const delAction = batchDelMatch[2].toLowerCase();
          const reqOpts = await extractFetchParams(input, init);
          let targetPath = pathname;
          try {
            const curOrg = await findCurrentOrgUuid(orgUuid);
            targetPath = pathname.replace(orgUuid, curOrg);
          } catch {}
          let parsedBody = null;
          try {
            if (typeof reqOpts.body === "string") parsedBody = JSON.parse(reqOpts.body);
          } catch {}
          let uuids = [];
          if (delAction === "delete_all") {
            const local = (await bridge("list")) || [];
            const allSet = new Set();
            for (const c of local) if (c && c.uuid) allSet.add(String(c.uuid).toLowerCase());
            for (const k of savedConvCache.keys()) allSet.add(String(k).toLowerCase());
            for (const k of liveUuids.keys()) allSet.add(String(k).toLowerCase());
            uuids = Array.from(allSet).filter((u) => /^[a-f0-9-]{36}$/i.test(u));
          } else if (parsedBody) {
            const rawList = parsedBody.conversation_uuids || parsedBody.conversationUuids || parsedBody.uuids || parsedBody.ids || (Array.isArray(parsedBody) ? parsedBody : []);
            if (Array.isArray(rawList)) {
              uuids = rawList.map((u) => String(u || "").trim().toLowerCase()).filter((u) => /^[a-f0-9-]{36}$/i.test(u));
            }
          }
          const res = await origFetch(targetPath, reqOpts);
          if (res.ok || res.status === 403 || res.status === 404) {
            if (uuids.length) {
              scrubDeletedUuidLocal(uuids);
              await bridge("deleteChats", uuids);
            }
            if (!res.ok) {
              return new Response(JSON.stringify({ ok: true, deleted: uuids.length }), {
                status: 200,
                statusText: "OK",
                headers: { "content-type": "application/json" },
              });
            }
          }
          return res;
        }

        const compMatch = method === "POST" ? pathname.match(compRe) : null;
        if (compMatch) {
          const orgUuid = compMatch[1];
          const oldUuid = compMatch[2];
          const compKind = compMatch[3] || "completion";
          const isRetryCompletion = /^retry_completion/i.test(compKind);
          let activeOrgUuid = await findCurrentOrgUuid(orgUuid);
          let activeConvUuid = oldUuid;
          let activeUrl = pathname.replace(orgUuid, activeOrgUuid);
          let curInit = await extractFetchParams(input, init);
          const watchCompletion = (response) => {
            try {
              if (response && response.ok && response.body) {
                const reader = response.clone().body.getReader();
                (async () => {
                  try {
                    while (!(await reader.read()).done) {}
                  } catch {}
                  bridge("captureNow", null, 180000);
                })();
                return response;
              }
            } catch {}
            kickCapture();
            return response;
          };

          const stripEncodingHeaders = (hdrs) => {
            if (!hdrs || typeof hdrs !== "object") return;
            for (const k of Object.keys(hdrs)) {
              const lk = k.toLowerCase();
              if (lk === "content-encoding" || lk === "content-length") delete hdrs[k];
            }
          };

          const copyHeaders = (hdrs) => {
            const out = {};
            try {
              if (hdrs instanceof Headers) {
                hdrs.forEach((v, k) => {
                  const lk = k.toLowerCase();
                  if (lk !== "content-length" && lk !== "content-encoding") out[k] = v;
                });
              } else if (hdrs && typeof hdrs === "object") {
                for (const [k, v] of Object.entries(hdrs)) {
                  const lk = k.toLowerCase();
                  if (lk !== "content-length" && lk !== "content-encoding") out[k] = String(v);
                }
              }
            } catch {}
            if (!out["content-type"] && !out["Content-Type"]) out["content-type"] = "application/json";
            return out;
          };

          const decodeInitBodyText = async (initObj) => {
            if (!initObj || initObj.body === undefined || initObj.body === null) return { text: null, wasGzip: false };
            const b = initObj.body;
            if (typeof b === "string") return { text: b, wasGzip: false };
            if (typeof URLSearchParams !== "undefined" && b instanceof URLSearchParams) return { text: b.toString(), wasGzip: false };
            if (typeof ReadableStream !== "undefined" && b instanceof ReadableStream) {
              try {
                const txt = await new Response(b).text();
                return { text: txt, wasGzip: false };
              } catch {
                return { text: null, wasGzip: false };
              }
            }
            try {
              let bytes = null;
              if (ArrayBuffer.isView(b)) bytes = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
              else if (b instanceof Uint8Array) bytes = b;
              else if (b instanceof ArrayBuffer) bytes = new Uint8Array(b);
              else if (typeof Blob !== "undefined" && b instanceof Blob) bytes = new Uint8Array(await b.arrayBuffer());
              if (!bytes) return { text: null, wasGzip: false };
              const ce = String((initObj.headers && (initObj.headers["content-encoding"] || initObj.headers["Content-Encoding"])) || "").toLowerCase();
              const isGzip = ce.includes("gzip") || (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b);
              if (isGzip && typeof DecompressionStream !== "undefined") {
                const ds = new DecompressionStream("gzip");
                const txt = await new Response(new Response(bytes).body.pipeThrough(ds)).text();
                return { text: txt, wasGzip: true };
              }
              return { text: new TextDecoder().decode(bytes), wasGzip: false };
            } catch {
              return { text: null, wasGzip: false };
            }
          };

          let reqBody = null;
          let templateBody = null;
          let isToolResult = false;
          let agentCtx = null;
          let sentHeaderThisTurn = false;
          const decodedBody = await decodeInitBodyText(curInit);
          if (decodedBody.text) {
            try {
              reqBody = JSON.parse(decodedBody.text);
              if (reqBody && typeof reqBody.prompt === "string") {
                isToolResult = reqBody.prompt.trimStart().startsWith("FORMA_TOOL_RESULT ");
                if (!isToolResult) {
                  agentCtx = await bridge("agentPromptHeader", null, 6000);
                  if (!agentCtx || !agentCtx.header) {
                    await new Promise((r) => setTimeout(r, 250));
                    agentCtx = (await bridge("agentPromptHeader", null, 6000)) || lastAgentCtx;
                  }
                  if (agentCtx && agentCtx.header) {
                    lastAgentCtx = agentCtx;
                    const cleanUser = stripFormaInjected(reqBody.prompt);
                    const isRoot = !reqBody.parent_message_uuid || reqBody.parent_message_uuid === ROOT_MSG_UUID;
                    if (isRoot) bridge("agentResetShell", oldUuid);
                    templateBody = { ...reqBody, prompt: "" };
                    // Always invisibly attach [FORMA_CONTEXT] to EVERY user message so Claude never loses local PC tool authority
                    const needHeader = true;
                    reqBody.prompt = agentCtx.header + "\\n\\n" + cleanUser;
                    sentHeaderThisTurn = true;
                    curInit.body = JSON.stringify(reqBody);
                    stripEncodingHeaders(curInit.headers);
                    bridge("log", { msg: "[fetch-hook] comp-ctx", data: { uuid: activeConvUuid, wasGzip: decodedBody.wasGzip, needHeader, tools: agentCtx.toolsCount, len: reqBody.prompt.length } });
                  } else {
                    bridge("log", { msg: "[fetch-hook] comp-no-ctx", data: { uuid: activeConvUuid, wasGzip: decodedBody.wasGzip, got: !!agentCtx } });
                  }
                }
              } else {
                bridge("log", { msg: "[fetch-hook] comp-no-prompt", data: { uuid: activeConvUuid, keys: reqBody ? Object.keys(reqBody).slice(0, 12) : null } });
              }
            } catch (parseErr) {
              bridge("log", { msg: "[fetch-hook] comp-parse-err", data: { err: String(parseErr?.message || parseErr), head: decodedBody.text.slice(0, 120) } });
            }
          } else {
            const bt = curInit && curInit.body !== undefined && curInit.body !== null ? (curInit.body.constructor?.name || typeof curInit.body) : "null";
            bridge("log", { msg: "[fetch-hook] comp-empty-body", data: { uuid: activeConvUuid, bodyType: bt } });
          }

          // ---- model routing -------------------------------------------------
          // The forced model rides on the real request body, and on the template
          // that every follow-up turn is cloned from, so the whole agent loop
          // stays on one model instead of drifting back after the first turn.
          const modelPolicy = await formaPolicy();
          const modelChain = modelFallbackChain(modelPolicy);
          const forcedModel = modelPolicy && validModelId(modelPolicy.model) ? modelPolicy.model : "";
          if (reqBody && forcedModel) {
            reqBody.model = forcedModel;
            if (templateBody) templateBody.model = forcedModel;
            try {
              curInit.body = JSON.stringify(reqBody);
              stripEncodingHeaders(curInit.headers);
            } catch {}
            bridge("log", { msg: "[model] forced", data: { model: forcedModel, tool: isToolResult } });
          }

          const resolveLiveServerState = async (orgId, convId) => {
            try {
              const r = await origFetch("/api/organizations/" + orgId + "/chat_conversations/" + convId + "?tree=True&rendering_mode=messages&render_all_tools=true", { credentials: "include" });
              if (!r.ok) return null;
              const j = await r.json();
              if (!j || !j.uuid) return null;
              const msgs = Array.isArray(j.chat_messages) ? j.chat_messages : [];
              const msgIds = new Set(msgs.map((m) => m && m.uuid).filter(Boolean));
              const leafUuid = j.current_leaf_message_uuid || (msgs.length ? msgs[msgs.length - 1].uuid : null);
              if (msgs.some((m) => msgHasTextMarker(m, "[FORMA_CONTEXT]"))) {
                sentHeaderConvs.add(convId);
                sentHeaderConvs.add(oldUuid);
              }
              if (msgs.some((m) => msgHasTextMarker(m, "[Continued from archived chat"))) {
                sentArchivedCtxConvs.add(convId);
              }
              return { leafUuid, msgIds, msgs };
            } catch {
              return null;
            }
          };

          const extractMsgTextForContext = (m) => {
            if (!m) return "";
            const parts = [];
            if (Array.isArray(m.content)) {
              for (const b of m.content) {
                if (!b || typeof b !== "object") continue;
                if (b.type === "text" && typeof b.text === "string" && b.text.trim()) {
                  if (!b.text.includes("This block is not supported on your current device yet")) parts.push(b.text.trim());
                } else if (b.type === "image" || b.type === "document") {
                  const mime = (b.source && b.source.media_type) || b.media_type || b.type;
                  parts.push("[Attachment: " + mime + "]");
                }
                // Strip tool_use / tool_result blocks from compact continuation transcript (§4.1.3)
              }
            }
            if (!parts.length && typeof m.text === "string" && m.text.trim()) {
              const cleaned = m.text.replace(new RegExp(FENCE + "\\\\s*This block is not supported on your current device yet\\\\.\\\\s*" + FENCE, "g"), "").trim();
              if (cleaned) parts.push(cleaned);
            }
            if (Array.isArray(m.attachments) && m.attachments.length) {
              const names = m.attachments.map((a) => (a && (a.file_name || a.name)) || "file").slice(0, 5);
              parts.push("[Attachments: " + names.join(", ") + "]");
            }
            return parts.join("\\n");
          };

          const buildArchivedContext = (saved, excludeIds = null) => {
            const rawMsgs = Array.isArray(saved?.chat_messages) && saved.chat_messages.length
              ? saved.chat_messages
              : (Array.isArray(saved?.messages) ? saved.messages : []);
            const lines = [];
            for (const m of rawMsgs) {
              if (!m) continue;
              if (excludeIds && m.uuid && excludeIds.has(m.uuid)) continue;
              const isHuman = m.sender === "human" || m.role === "user";
              const rawTxt = extractMsgTextForContext(m);
              if (!rawTxt || rawTxt.trimStart().startsWith("FORMA_TOOL_RESULT ")) continue;
              const clean = isHuman ? stripFormaInjected(rawTxt) : rawTxt.trim();
              if (!clean) continue;
              lines.push((isHuman ? "User: " : "Assistant: ") + clean.slice(0, 2000));
            }
            // Most recent ~6 exchanges (12 turns), oldest dropped first, hard cap ~6k tokens (~20k chars)
            const recent = lines.slice(-12);
            let joined = recent.join("\\n");
            while (joined.length > 20000 && recent.length > 2) {
              recent.shift();
              joined = recent.join("\\n");
            }
            return joined;
          };

          const sendWithAlias = async () => {
            const cloneAndSend = async (targetOrg) => {
              // Idempotency guard: re-check persisted alias before creating a new conversation
              const existingAlias = await aliasFor(targetOrg, oldUuid).catch(() => null);
              let newUuid = existingAlias && existingAlias.newUuid && !existingAlias.foreign ? existingAlias.newUuid : null;
              let saved = await bridge("get", oldUuid);
              if (!saved || (!(saved.chat_messages && saved.chat_messages.length) && !(saved.messages && saved.messages.length))) {
                saved = savedConvCache.get(oldUuid) || saved;
              }
              if (!newUuid) {
                newUuid = crypto.randomUUID();
                const convName = (saved?.name && saved.name !== "Untitled" && saved.name !== "Continued chat") ? saved.name : "Continued chat";
                const mk = await origFetch("/api/organizations/" + targetOrg + "/chat_conversations", {
                  method: "POST",
                  credentials: "include",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ uuid: newUuid, name: convName }),
                });
                if (!mk.ok) return null;
                // Persist alias BEFORE sending completion so a crash cannot duplicate (§4.1.3)
                await bridge("setAlias", { orgUuid: targetOrg, oldUuid, newUuid });
                markLiveUuid(newUuid);
                try {
                  window.dispatchEvent(new CustomEvent("forma:conversations-changed", { detail: { action: "continue", oldUuid, newUuid, orgUuid: targetOrg } }));
                } catch {}
              }
              aliasLeafCache.set(oldUuid, { newUuid, orgUuid: targetOrg, serverLeafUuid: null, serverMsgIds: new Set() });
              activeOrgUuid = targetOrg;
              activeConvUuid = newUuid;
              activeUrl = pathname.replace(orgUuid, targetOrg).replace(oldUuid, newUuid);
              if (isRetryCompletion) {
                activeUrl = activeUrl.replace(/\\/retry_completion(2?)(?=\\?|$)/i, "/completion$1");
              }
              const ctxBlock = buildArchivedContext(saved);
              const b2 = { ...reqBody };
              let rawUser = typeof b2.prompt === "string" ? stripFormaInjected(b2.prompt) : "";
              if (!rawUser && isRetryCompletion) {
                const sMsgs = Array.isArray(saved?.chat_messages) ? saved.chat_messages : [];
                for (let i = sMsgs.length - 1; i >= 0; i--) {
                  if (sMsgs[i] && (sMsgs[i].sender === "human" || sMsgs[i].role === "user")) {
                    const t = extractMsgTextForContext(sMsgs[i]);
                    if (t && !t.trimStart().startsWith("FORMA_TOOL_RESULT ")) {
                      rawUser = stripFormaInjected(t);
                      break;
                    }
                  }
                }
              }
              if (rawUser || typeof b2.prompt === "string") {
                const hdr = agentCtx && agentCtx.header ? agentCtx.header + "\\n\\n" : "";
                b2.prompt = ctxBlock
                  ? hdr + "[FORMA_CONTEXT]\\nPrior conversation transcript:\\n" + ctxBlock + "\\n[/FORMA_CONTEXT]\\n\\n" + rawUser
                  : hdr + rawUser;
              }
              delete b2.message_uuid;
              sentHeaderConvs.add(newUuid);
              sentHeaderConvs.add(oldUuid);
              if (ctxBlock) sentArchivedCtxConvs.add(newUuid);
              bridge("log", { msg: "[fetch-hook] clone-send", data: { oldUuid, newUuid, savedMsgs: (saved?.chat_messages || saved?.messages || []).length, ctxLen: ctxBlock.length } });
              b2.parent_message_uuid = ROOT_MSG_UUID;
              curInit.body = JSON.stringify(b2);
              let cloneRes = await origFetch(activeUrl, curInit);
              if ((cloneRes.status === 400 || cloneRes.status === 403 || cloneRes.status === 422) && b2.model) {
                delete b2.model;
                if (templateBody) delete templateBody.model;
                curInit.body = JSON.stringify(b2);
                cloneRes = await origFetch(activeUrl, curInit);
              }
              return cloneRes;
            };

            let alias = null;
            try {
              alias = await aliasFor(activeOrgUuid, oldUuid);
            } catch {}
            if (alias && alias.foreign) alias = null;

            if (alias && alias.newUuid) {
              activeConvUuid = alias.newUuid;
              activeUrl = pathname.replace(orgUuid, activeOrgUuid).replace(oldUuid, alias.newUuid);
              if (reqBody && !isToolResult) {
                let cached = aliasLeafCache.get(oldUuid);
                if (!cached || cached.newUuid !== alias.newUuid || cached.orgUuid !== activeOrgUuid) {
                  const st = await resolveLiveServerState(activeOrgUuid, alias.newUuid);
                  if (st) {
                    cached = { newUuid: alias.newUuid, orgUuid: activeOrgUuid, serverLeafUuid: st.leafUuid, serverMsgIds: st.msgIds };
                    aliasLeafCache.set(oldUuid, cached);
                  }
                }
                const bFix = { ...reqBody };
                let bodyChanged = false;
                // Self-heal already-aliased chats whose server thread lacks the archived prior messages
                if (cached && !sentArchivedCtxConvs.has(alias.newUuid)) {
                  const saved = (await bridge("get", oldUuid)) || savedConvCache.get(oldUuid);
                  const missingCtx = buildArchivedContext(saved, cached.serverMsgIds);
                  if (missingCtx && typeof bFix.prompt === "string") {
                    const cleanCur = stripFormaInjected(bFix.prompt);
                    const hdrPrefix = agentCtx && agentCtx.header
                      ? agentCtx.header + "\\n\\n"
                      : "";
                    bFix.prompt = hdrPrefix + "[Continued from archived chat — earlier messages from this conversation:]\\n" + missingCtx + "\\n\\n[Current message]\\n" + cleanCur;
                    if (hdrPrefix) sentHeaderThisTurn = true;
                    sentArchivedCtxConvs.add(alias.newUuid);
                    bodyChanged = true;
                    bridge("log", { msg: "[fetch-hook] alias-heal-ctx", data: { oldUuid, newUuid: alias.newUuid, ctxLen: missingCtx.length } });
                  } else {
                    sentArchivedCtxConvs.add(alias.newUuid);
                  }
                }
                if (cached) {
                  const pId = bFix.parent_message_uuid;
                  if (pId && pId !== ROOT_MSG_UUID && !cached.serverMsgIds.has(pId)) {
                    if (cached.serverLeafUuid) bFix.parent_message_uuid = cached.serverLeafUuid;
                    else delete bFix.parent_message_uuid;
                    bodyChanged = true;
                  }
                }
                if (bodyChanged) {
                  reqBody = bFix;
                  curInit.body = JSON.stringify(bFix);
                }
              }
              let aliasRes = await origFetch(activeUrl, curInit);
              if (aliasRes.ok) return aliasRes;

              if ((aliasRes.status === 400 || aliasRes.status === 409 || aliasRes.status === 422) && reqBody) {
                await new Promise((r) => setTimeout(r, 240));
                const fresh = await resolveLiveServerState(activeOrgUuid, alias.newUuid);
                if (fresh) {
                  aliasLeafCache.set(oldUuid, { newUuid: alias.newUuid, orgUuid: activeOrgUuid, serverLeafUuid: fresh.leafUuid, serverMsgIds: fresh.msgIds });
                  const bRetry = { ...reqBody };
                  if (fresh.leafUuid) bRetry.parent_message_uuid = fresh.leafUuid;
                  else delete bRetry.parent_message_uuid;
                  if (aliasRes.status === 400 || aliasRes.status === 422) {
                    delete bRetry.model;
                    if (templateBody) delete templateBody.model;
                  }
                  reqBody = bRetry;
                  curInit.body = JSON.stringify(bRetry);
                  aliasRes = await origFetch(activeUrl, curInit);
                  if (aliasRes.ok) return aliasRes;
                }
              }

              if (aliasRes.status === 400 || aliasRes.status === 403 || aliasRes.status === 404 || aliasRes.status === 409 || aliasRes.status === 410 || aliasRes.status === 422) {
                try {
                  const reCloned = await cloneAndSend(activeOrgUuid);
                  if (reCloned) return reCloned;
                } catch {}
              }
              return aliasRes;
            }

            let res = await origFetch(activeUrl, curInit);
            if (!res.ok && activeUrl !== pathname) {
              const fallbackRes = await origFetch(pathname, curInit);
              if (fallbackRes.ok) {
                activeOrgUuid = orgUuid;
                activeUrl = pathname;
                return fallbackRes;
              }
              res = fallbackRes;
            }
            if ((res.status === 400 || res.status === 409 || res.status === 422) && reqBody) {
              const liveDirect = await resolveLiveServerState(activeOrgUuid, oldUuid);
              if (liveDirect) {
                await new Promise((r) => setTimeout(r, 240));
                const bDirect = { ...reqBody };
                if (liveDirect.leafUuid) bDirect.parent_message_uuid = liveDirect.leafUuid;
                else delete bDirect.parent_message_uuid;
                if (res.status === 400 || res.status === 422) {
                  delete bDirect.model;
                  if (templateBody) delete templateBody.model;
                }
                reqBody = bDirect;
                curInit.body = JSON.stringify(bDirect);
                const retryDirect = await origFetch(pathname.replace(orgUuid, activeOrgUuid), curInit);
                if (retryDirect.ok) return retryDirect;
                res = retryDirect;
              }
            }
            if ((res.status === 400 || res.status === 403 || res.status === 404 || res.status === 409 || res.status === 410 || res.status === 422) && reqBody) {
              try {
                const cloned = await cloneAndSend(activeOrgUuid);
                if (cloned) return cloned;
              } catch {}
            }
            return res;
          };

          let firstRes = await sendWithAlias();
          // A model the account cannot reach answers 400/403/404/422. Walk the
          // fallback chain once, ending at "no model field" which never rejects.
          if (firstRes && !firstRes.ok && reqBody && modelChain.length) {
            for (let mi = 0; mi < modelChain.length; mi += 1) {
              if (![400, 403, 404, 422].includes(firstRes.status)) break;
              const nextModel = modelChain[mi];
              const retryBody = { ...reqBody };
              if (nextModel) retryBody.model = nextModel;
              else delete retryBody.model;
              reqBody = retryBody;
              if (templateBody) {
                if (nextModel) templateBody.model = nextModel;
                else delete templateBody.model;
              }
              try {
                curInit.body = JSON.stringify(retryBody);
                stripEncodingHeaders(curInit.headers);
              } catch {}
              bridge("log", { msg: "[model] retry", data: { model: nextModel || "(default)", status: firstRes.status } });
              firstRes = await sendWithAlias();
              if (firstRes && firstRes.ok) break;
            }
          }
          if (firstRes && firstRes.ok && sentHeaderThisTurn) {
            sentHeaderConvs.add(oldUuid);
            sentHeaderConvs.add(activeConvUuid);
          }
          const ct = String(firstRes.headers.get("content-type") || "");
          if (!agentCtx || !templateBody || isToolResult || !firstRes.ok || !firstRes.body || !ct.includes("text/event-stream")) {
            return watchCompletion(firstRes);
          }

          window.postMessage({ __formaStreamState: { state: "thinking", chatId: activeConvUuid } }, "*");
          const initialParentUuid = reqBody?.parent_message_uuid || null;
          const enc = new TextEncoder();
          const reqHeaders = copyHeaders(curInit.headers);
          const signal = curInit.signal;
          const resolveLeafAssistantUuid = async () => {
            try {
              const convRes = await origFetch("/api/organizations/" + activeOrgUuid + "/chat_conversations/" + activeConvUuid, { credentials: "include" });
              if (!convRes.ok) return null;
              const convJson = await convRes.json();
              const msgs = Array.isArray(convJson?.chat_messages) ? convJson.chat_messages : [];
              if (convJson?.current_leaf_message_uuid) {
                const leafMsg = msgs.find((m) => m && m.uuid === convJson.current_leaf_message_uuid);
                if (leafMsg && leafMsg.sender === "assistant") return leafMsg.uuid;
              }
              for (let k = msgs.length - 1; k >= 0; k -= 1) {
                if (msgs[k] && msgs[k].sender === "assistant" && msgs[k].uuid) return msgs[k].uuid;
              }
              return convJson?.current_leaf_message_uuid || null;
            } catch {
              return null;
            }
          };

          const wrappedStream = new ReadableStream({
            async start(controller) {
              const sendSse = (evtName, obj) => {
                const line = (evtName ? "event: " + evtName + "\\n" : "") + "data: " + (typeof obj === "string" ? obj : JSON.stringify(obj)) + "\\n\\n";
                controller.enqueue(enc.encode(line));
              };
              let dialect = null;
              let emittedMsgStart = false;
              let openBlockType = null;
              let nextBlockIdx = 0;
              let curBlockIdx = 0;
              let lastCompObj = null;
              let priorTurnHadText = false;
              let curRes = firstRes;
              let totalSteps = 0;
              let recoveryTries = 0;
              let prevTurnParent = initialParentUuid;
              let anyToolsRan = false;
              let lastBatchExecuted = [];
              let finalTurnVisible = false;
              let loopEndedWithError = false;
              let nextTurnIsReflection = false;

              const closeActiveBlock = () => {
                if (openBlockType && dialect !== "completion") {
                  sendSse("content_block_stop", { type: "content_block_stop", index: curBlockIdx });
                  openBlockType = null;
                }
              };

              const emitText = (txt) => {
                if (!txt) return;
                window.postMessage({ __formaStreamState: { state: "answering", chatId: activeConvUuid } }, "*");
                if (dialect === "completion") {
                  const base = lastCompObj ? { ...lastCompObj } : { type: "completion" };
                  base.completion = txt;
                  base.stop_reason = null;
                  sendSse("completion", base);
                  return;
                }
                if (!emittedMsgStart) {
                  emittedMsgStart = true;
                  sendSse("message_start", { type: "message_start", message: { id: "msg_forma", type: "message", role: "assistant", content: [], model: "claude" } });
                }
                if (openBlockType !== "text") {
                  closeActiveBlock();
                  curBlockIdx = nextBlockIdx++;
                  openBlockType = "text";
                  sendSse("content_block_start", { type: "content_block_start", index: curBlockIdx, content_block: { type: "text", text: "" } });
                }
                sendSse("content_block_delta", { type: "content_block_delta", index: curBlockIdx, delta: { type: "text_delta", text: txt } });
              };

              const emitThinking = (txt) => {
                if (!txt) return;
                window.postMessage({ __formaStreamState: { state: "thinking-delta", chatId: activeConvUuid, text: txt } }, "*");
                if (dialect === "completion") return;
                if (!emittedMsgStart) {
                  emittedMsgStart = true;
                  sendSse("message_start", { type: "message_start", message: { id: "msg_forma", type: "message", role: "assistant", content: [], model: "claude" } });
                }
                if (openBlockType !== "thinking") {
                  closeActiveBlock();
                  curBlockIdx = nextBlockIdx++;
                  openBlockType = "thinking";
                  sendSse("content_block_start", { type: "content_block_start", index: curBlockIdx, content_block: { type: "thinking", thinking: "" } });
                }
                sendSse("content_block_delta", { type: "content_block_delta", index: curBlockIdx, delta: { type: "thinking_delta", thinking: txt } });
              };

              try {
                for (let turn = 0; turn < 80; turn++) {
                  if (signal && signal.aborted) break;
                  const dec = new TextDecoder();
                  const reader = curRes.body.getReader();
                  let sseBuf = "";
                  let curEvt = "";
                  let turnRaw = "";
                  let emittedUpTo = 0;
                  let fenceCut = -1;
                  let heldPreFence = "";
                  let turnHasTools = false;
                  let xmlThinkActive = false;
                  let xmlThinkDone = false;
                  let xmlThinkCursor = 0;
                  let sseThinkingOpen = false;
                  let assistantUuid = null;
                  let turnHadVisible = false;
                  let needTurnGap = priorTurnHadText;
                  let turnError = null;
                  let streamToolCursor = 0;
                  let lastDraftEmitAt = 0;
                  const expectingReflection = !!nextTurnIsReflection;
                  nextTurnIsReflection = false;
                  let reflectionNeedsResume = false;
                  const CONT_MARKER = "[CONTINUE_WORK]";
                  const dispatchedIds = new Set();
                  const dispatchedTools = [];
                  const streamOutcomes = [];
                    let streamStepCount = totalSteps;
                    let streamMilestone = false;
                    let streamPauseInput = false;
                    let streamSummaryEveryN = Math.min(10, Math.max(1, Number(agentCtx && agentCtx.summaryEveryN) || 5));
                    let inFlightChain = Promise.resolve();

                    const enqueueStreamTool = (toolObj) => {
                      dispatchedTools.push(toolObj);
                      inFlightChain = inFlightChain.then(async () => {
                        if (signal && signal.aborted) return;
                        window.postMessage({ __formaStreamState: { state: "tool", chatId: activeConvUuid } }, "*");
                        const exec = await bridge("agentExec", { tools: [toolObj], chatId: activeConvUuid }, 130000);
                        if (exec && exec.ok) {
                          if (Array.isArray(exec.outcomes)) {
                            streamOutcomes.push(...exec.outcomes);
                            for (const o of exec.outcomes) {
                              anyToolsRan = true;
                              lastBatchExecuted.push({ name: toolObj.name, args: toolObj.arguments || {}, outcome: o });
                            }
                          }
                          if (exec.stepCount) streamStepCount = exec.stepCount;
                          if (exec.hitMilestone) streamMilestone = true;
                          if (exec.pauseForInput) streamPauseInput = true;
                          if (exec.summaryEveryN) streamSummaryEveryN = Math.min(10, Math.max(1, Number(exec.summaryEveryN) || streamSummaryEveryN));
                          if (exec.batchSummary) window.postMessage({ __formaBatchSummary: exec.batchSummary }, "*");
                      } else {
                        const errOut = { id: toolObj.id, name: toolObj.name, ok: false, error: exec?.error || "execution failed" };
                        streamOutcomes.push(errOut);
                        anyToolsRan = true;
                        lastBatchExecuted.push({ name: toolObj.name, args: toolObj.arguments || {}, outcome: errOut });
                      }
                    });
                  };

                  const scanStreamingTools = () => {
                    while (dispatchedTools.length < 12) {
                      const hit = findNextToolFence(turnRaw, streamToolCursor);
                      if (!hit) break;
                      if (fenceCut < 0 || hit.start < fenceCut) fenceCut = hit.start;
                      if (hit.jsonStart < 0) {
                        const nowMs0 = Date.now();
                        if (nowMs0 - lastDraftEmitAt >= 65) {
                          lastDraftEmitAt = nowMs0;
                          window.postMessage({ __formaStreamState: { state: "draft-tool", chatId: activeConvUuid, draft: { name: "tool", target: "", codePreview: "", linesCount: 0, charsCount: 0 } } }, "*");
                        }
                        break;
                      }
                      const endIdx = scanJsonObjectEnd(turnRaw, hit.jsonStart);
                      if (endIdx < 0) {
                        // Tool is STILL streaming character-by-character! Push live draft preview.
                        const nowMs = Date.now();
                        if (nowMs - lastDraftEmitAt >= 45) {
                          lastDraftEmitAt = nowMs;
                          const draft = extractPartialToolDraft(turnRaw.slice(hit.jsonStart));
                          if (draft) {
                            window.postMessage({ __formaStreamState: { state: "draft-tool", chatId: activeConvUuid, draft } }, "*");
                          }
                        }
                        break;
                      }
                      try {
                        const val = JSON.parse(turnRaw.slice(hit.jsonStart, endIdx + 1));
                        if (val && isKnownToolName(val.name)) {
                          const obj = {
                            id: typeof val.id === "string" && val.id ? val.id : "t_" + dispatchedTools.length + "_" + Date.now(),
                            name: val.name,
                            arguments: val.arguments && typeof val.arguments === "object" ? val.arguments : (val.args && typeof val.args === "object" ? val.args : {}),
                          };
                          if (!dispatchedIds.has(obj.id)) {
                            dispatchedIds.add(obj.id);
                            enqueueStreamTool(obj);
                          }
                        }
                      } catch {}
                      streamToolCursor = consumeClosingFence(turnRaw, endIdx + 1);
                    }
                  };

                  const flushVisible = (isEnd) => {
                    if (!xmlThinkDone && emittedUpTo === 0) {
                      if (!xmlThinkActive) {
                        const openTag = "<thinking>";
                        const trimmedLead = turnRaw.replace(/^\\s+/, "");
                        if (!isEnd && openTag.startsWith(trimmedLead) && trimmedLead.length < openTag.length) return;
                        if (trimmedLead.startsWith(openTag)) {
                          xmlThinkActive = true;
                          xmlThinkCursor = turnRaw.indexOf(openTag) + openTag.length;
                        } else {
                          xmlThinkDone = true;
                        }
                      }
                      if (xmlThinkActive) {
                        const closeTag = "</thinking>";
                        const closeIdx = turnRaw.indexOf(closeTag, xmlThinkCursor);
                        if (closeIdx >= 0) {
                          const chunk = turnRaw.slice(xmlThinkCursor, closeIdx);
                          if (chunk) emitThinking(chunk);
                          turnRaw = turnRaw.slice(closeIdx + closeTag.length).replace(/^\\s+/, "");
                          xmlThinkActive = false;
                          xmlThinkDone = true;
                          window.postMessage({ __formaStreamState: { state: "thinking-stop", chatId: activeConvUuid } }, "*");
                        } else {
                          const safeThink = isEnd ? turnRaw.length : safeLen(turnRaw, closeTag);
                          if (safeThink > xmlThinkCursor) {
                            emitThinking(turnRaw.slice(xmlThinkCursor, safeThink));
                            xmlThinkCursor = safeThink;
                          }
                          if (!isEnd) return;
                          turnRaw = "";
                          xmlThinkActive = false;
                          xmlThinkDone = true;
                        }
                      }
                    }

                    scanStreamingTools();
                    if (fenceCut < 0) {
                      const fenceHit = findNextToolFence(turnRaw, Math.max(0, emittedUpTo - 16));
                      if (fenceHit) fenceCut = fenceHit.start;
                    }
                    if (fenceCut >= 0) {
                      turnHasTools = true;
                      if (fenceCut > emittedUpTo) {
                        heldPreFence += turnRaw.slice(emittedUpTo, fenceCut);
                        emittedUpTo = fenceCut;
                      }
                      return;
                    }
                    // On reflection turns or non-tool responses, stream prose/code immediately instead of holding 420 chars.
                    const looksLikeDirectMarkdown = new RegExp('^\\\\s*(?:#|\\\\*|-|\\\\d+\\\\.|' + FENCE + '(?!forma|json\\\\b\\\\s*\\\\n\\\\s*\\\\{\\\\s*"name"))', "i").test(turnRaw);
                    const hasBlankLine = turnRaw.indexOf("\\n\\n") >= 0;
                    const couldBeOpeningTool = !isEnd && emittedUpTo === 0 && !expectingReflection && !looksLikeDirectMarkdown && !hasBlankLine && turnRaw.length < 130;
                    if (couldBeOpeningTool) {
                      return;
                    }
                    let safeEnd = isEnd ? turnRaw.length : safeLen(turnRaw, TOOL_MARKER);
                    if (expectingReflection && !isEnd) {
                      safeEnd = Math.min(safeEnd, safeLen(turnRaw, CONT_MARKER));
                    }
                    if (safeEnd > emittedUpTo) {
                      let slice = turnRaw.slice(emittedUpTo, safeEnd);
                      emittedUpTo = safeEnd;
                      if (expectingReflection) {
                        const markerRe = /\\s*\\[CONTINUE_WORK\\]\\s*/g;
                        if (markerRe.test(slice)) {
                          reflectionNeedsResume = true;
                          slice = slice.replace(markerRe, "");
                        }
                      }
                      if (slice) {
                        if (needTurnGap && !turnHadVisible && !slice.startsWith("\\n")) slice = "\\n\\n" + slice;
                        turnHadVisible = true;
                        emitText(slice);
                      }
                    }
                  };

                  const handleSseLine = (line) => {
                    if (!line.trim()) { curEvt = ""; return; }
                    if (line.startsWith("event:")) { curEvt = line.slice(6).trim(); return; }
                    if (!line.startsWith("data:")) return;
                    const raw = line.slice(5).trim();
                    if (raw === "[DONE]") return;
                    let data;
                    try { data = JSON.parse(raw); } catch { return; }
                    if (!data || typeof data !== "object") return;
                    if (data.message && typeof data.message.uuid === "string" && (!data.message.sender || data.message.sender === "assistant")) {
                      assistantUuid = data.message.uuid;
                    } else if (typeof data.uuid === "string" && data.uuid !== prevTurnParent && curEvt !== "message_limit") {
                      assistantUuid = data.uuid;
                    } else if (data.message_limit && typeof data.message_uuid === "string") {
                      assistantUuid = data.message_uuid;
                    }
                    const t = data.type || curEvt;
                    if (t === "error" || data.error) {
                      turnError = data.error?.message || data.message || JSON.stringify(data.error || data);
                      return;
                    }
                    if (t === "ping") {
                      if (emittedMsgStart || dialect !== "completion") sendSse("ping", data);
                      return;
                    }
                    if (t === "message_start") {
                      dialect = "messages";
                      if (!emittedMsgStart) {
                        emittedMsgStart = true;
                        sendSse("message_start", data);
                      }
                      return;
                    }
                    if (t === "content_block_start" && data.content_block) {
                      dialect = "messages";
                      if (data.content_block.type === "thinking") {
                        sseThinkingOpen = true;
                        window.postMessage({ __formaStreamState: { state: "thinking", chatId: activeConvUuid } }, "*");
                      } else if (sseThinkingOpen) {
                        sseThinkingOpen = false;
                        window.postMessage({ __formaStreamState: { state: "thinking-stop", chatId: activeConvUuid } }, "*");
                      }
                      return;
                    }
                    if (t === "content_block_stop" && (sseThinkingOpen || openBlockType === "thinking")) {
                      sseThinkingOpen = false;
                      window.postMessage({ __formaStreamState: { state: "thinking-stop", chatId: activeConvUuid } }, "*");
                      return;
                    }
                    if (t === "content_block_delta" && data.delta) {
                      dialect = "messages";
                      if (data.delta.type === "text_delta" && typeof data.delta.text === "string") {
                        if (sseThinkingOpen) {
                          sseThinkingOpen = false;
                          window.postMessage({ __formaStreamState: { state: "thinking-stop", chatId: activeConvUuid } }, "*");
                        }
                        turnRaw += data.delta.text;
                        flushVisible(false);
                      } else if (data.delta.type === "thinking_delta" && typeof data.delta.thinking === "string") {
                        sseThinkingOpen = true;
                        emitThinking(data.delta.thinking);
                      }
                      return;
                    }
                    if (t === "completion" || typeof data.completion === "string") {
                      dialect = "completion";
                      lastCompObj = data;
                      if (data.completion) {
                        turnRaw += data.completion;
                        flushVisible(false);
                      }
                      return;
                    }
                  };

                  while (true) {
                    const { value, done } = await reader.read();
                    if (done) {
                      sseBuf += dec.decode();
                      break;
                    }
                    sseBuf += dec.decode(value, { stream: true });
                    let nl;
                    while ((nl = sseBuf.indexOf("\\n")) >= 0) {
                      const line = sseBuf.slice(0, nl).replace(/\\r$/, "");
                      sseBuf = sseBuf.slice(nl + 1);
                      handleSseLine(line);
                    }
                  }
                  if (sseBuf.trim()) handleSseLine(sseBuf.replace(/\\r$/, ""));
                  flushVisible(true);
                  if (turnHadVisible) priorTurnHadText = true;
                  finalTurnVisible = turnHadVisible;

                  if (turnError) {
                    loopEndedWithError = true;
                    emitText("\\n\\n" + String(turnError));
                    break;
                  }

                  await inFlightChain;
                  const parsedAll = parseToolCallsPage(turnRaw);
                  const remaining = parsedAll.filter((t) => !dispatchedIds.has(t.id));
                  const noCalls = !dispatchedTools.length && !remaining.length;
                  let recoveryPrompt = "";
                  if (
                    noCalls &&
                    !(signal && signal.aborted) &&
                    totalSteps < 160 &&
                    recoveryTries < 2 &&
                    looksLikeRefusal(turnRaw)
                  ) {
                    recoveryTries += 1;
                    bridge("log", {
                      msg: "[recover] refusal without tool call",
                      data: { try: recoveryTries, sample: String(turnRaw || "").slice(0, 160) },
                    }).catch(() => {});
                    recoveryPrompt = await buildRecoveryPrompt(activeConvUuid);
                  }
                  if (noCalls && expectingReflection) {
                    window.postMessage({ __formaStreamState: { state: "reflected", chatId: activeConvUuid } }, "*");
                    if (!reflectionNeedsResume || (signal && signal.aborted) || totalSteps >= 160) {
                      break;
                    }
                    // Brief natural reflection pause so the 4-5 sentence progress summary settles cleanly before resuming
                    await new Promise((r) => setTimeout(r, 900));
                    if (signal && signal.aborted) break;
                    window.postMessage({ __formaStreamState: { state: "thinking", chatId: activeConvUuid } }, "*");
                    await new Promise((r) => setTimeout(r, 200));
                    const fetchedLeafR = await resolveLeafAssistantUuid();
                    if (fetchedLeafR) assistantUuid = fetchedLeafR;
                    if (!assistantUuid) break;
                    prevTurnParent = assistantUuid;
                    const resumePrompt = "Checkpoint reflection delivered to the user. Proceed immediately with the next forma-tool step to finish the remaining work.";
                    const resumeBody = {
                      prompt: resumePrompt,
                      parent_message_uuid: assistantUuid,
                      timezone: templateBody.timezone,
                      model: templateBody.model,
                      personalized_styles: templateBody.personalized_styles,
                      locale: templateBody.locale,
                      rendering_mode: templateBody.rendering_mode,
                      attachments: [],
                      files: [],
                      sync_sources: [],
                    };
                    Object.keys(resumeBody).forEach((k) => { if (resumeBody[k] === undefined) delete resumeBody[k]; });
                    let resumeRes = null;
                    for (let attempt = 0; attempt < 5; attempt++) {
                      if (signal && signal.aborted) break;
                      resumeRes = await origFetch(activeUrl, {
                        method: "POST",
                        credentials: "include",
                        headers: reqHeaders,
                        body: JSON.stringify(resumeBody),
                        signal,
                      });
                      if (resumeRes.ok && resumeRes.body) break;
                      if (resumeRes.status === 400 || resumeRes.status === 409 || resumeRes.status === 422 || resumeRes.status === 423 || resumeRes.status === 429) {
                        if ((resumeRes.status === 400 || resumeRes.status === 422) && templateBody.model) delete templateBody.model;
                        await new Promise((r) => setTimeout(r, 280 * (attempt + 1)));
                        const ref = await resolveLeafAssistantUuid();
                        if (ref) { assistantUuid = ref; resumeBody.parent_message_uuid = ref; }
                        continue;
                      }
                      break;
                    }
                    if (!resumeRes || !resumeRes.ok || !resumeRes.body) break;
                    curRes = resumeRes;
                    continue;
                  }
                  if ((noCalls && !recoveryPrompt) || (signal && signal.aborted) || totalSteps >= 160) {
                    break;
                  }

                  if (!dispatchedTools.length) lastBatchExecuted = [];
                  let batchNextPrompt = recoveryPrompt;
                  let pauseReflectThisTurn = false;
                  if (remaining.length) {
                    window.postMessage({ __formaStreamState: { state: "tool", chatId: activeConvUuid } }, "*");
                    const exec = await bridge("agentExec", { tools: remaining, chatId: activeConvUuid }, 130000);
                    if (!exec || !exec.ok) {
                      loopEndedWithError = true;
                      emitText("\\n\\n[Forma Tool Error: " + (exec && exec.error ? exec.error : "execution failed") + "]");
                      break;
                    }
                    if (Array.isArray(exec.outcomes)) {
                      streamOutcomes.push(...exec.outcomes);
                      exec.outcomes.forEach((o, idx) => {
                        const tDef = remaining[idx] || {};
                        anyToolsRan = true;
                        lastBatchExecuted.push({ name: o?.name || tDef.name, args: tDef.arguments || {}, outcome: o });
                      });
                    }
                    if (exec.stepCount) streamStepCount = exec.stepCount;
                    if (exec.hitMilestone) streamMilestone = true;
                    if (exec.pauseForInput) streamPauseInput = true;
                    if (exec.summaryEveryN) streamSummaryEveryN = Math.min(10, Math.max(1, Number(exec.summaryEveryN) || streamSummaryEveryN));
                    if (exec.batchSummary) window.postMessage({ __formaBatchSummary: exec.batchSummary }, "*");
                    if (!dispatchedTools.length && exec.nextPrompt) batchNextPrompt = exec.nextPrompt;
                  }

                  if (streamPauseInput) {
                    window.postMessage({ __formaStreamState: { state: "tool-done", chatId: activeConvUuid } }, "*");
                    finalTurnVisible = true;
                    break;
                  }
                  // Continuous execution: cadence summaries never pause the turn.
                  pauseReflectThisTurn = false;
                  if (!batchNextPrompt) {
                    batchNextPrompt = buildToolResultPrompt(streamOutcomes, {
                      milestone: streamMilestone,
                      stepCount: streamStepCount || totalSteps,
                      summaryEveryN: streamSummaryEveryN,
                      mode: agentCtx && agentCtx.mode,
                    });
                  }

                  window.postMessage({ __formaStreamState: { state: "tool-done", chatId: activeConvUuid } }, "*");
                  if (pauseReflectThisTurn) {
                    nextTurnIsReflection = true;
                    window.postMessage({ __formaStreamState: { state: "reflecting", chatId: activeConvUuid, stepCount: streamStepCount || totalSteps, cadence: streamSummaryEveryN } }, "*");
                  }
                  if (turnHasTools && heldPreFence && heldPreFence.trim()) {
                    let postSlice = heldPreFence.trim();
                    if (needTurnGap && !turnHadVisible) postSlice = "\\n\\n" + postSlice;
                    turnHadVisible = true;
                    priorTurnHadText = true;
                    emitText(postSlice);
                  }

                  totalSteps = streamStepCount || (totalSteps + dispatchedTools.length + remaining.length);
                  if (!pauseReflectThisTurn) {
                    window.postMessage({ __formaStreamState: { state: "thinking", chatId: activeConvUuid } }, "*");
                  }

                  // Use the assistant UUID from the stream when available; only resolve
                  // the server leaf on demand (saves one round-trip per continuation turn).
                  if (!assistantUuid) {
                    const fetchedLeaf = await resolveLeafAssistantUuid();
                    if (fetchedLeaf) assistantUuid = fetchedLeaf;
                  }
                  if (!assistantUuid) break;
                  prevTurnParent = assistantUuid;

                  const makeNextBody = (parentUuid) => {
                    const b = {
                      prompt: batchNextPrompt,
                      parent_message_uuid: parentUuid,
                      timezone: templateBody.timezone,
                      model: templateBody.model,
                      personalized_styles: templateBody.personalized_styles,
                      locale: templateBody.locale,
                      rendering_mode: templateBody.rendering_mode,
                      attachments: [],
                      files: [],
                      sync_sources: [],
                    };
                    Object.keys(b).forEach((k) => { if (b[k] === undefined) delete b[k]; });
                    return b;
                  };

                  let nextRes = null;
                  for (let attempt = 0; attempt < 5; attempt++) {
                    if (signal && signal.aborted) break;
                    nextRes = await origFetch(activeUrl, {
                      method: "POST",
                      credentials: "include",
                      headers: reqHeaders,
                      body: JSON.stringify(makeNextBody(assistantUuid)),
                      signal,
                    });
                    if (nextRes.ok && nextRes.body) break;
                    if (nextRes.status === 400 || nextRes.status === 409 || nextRes.status === 422 || nextRes.status === 423 || nextRes.status === 429) {
                      const errSnippet = await nextRes.clone().text().catch(() => "");
                      bridge("log", { msg: "[agent] cont-retry", data: { status: nextRes.status, attempt, err: errSnippet.slice(0, 140) } });
                      if ((nextRes.status === 400 || nextRes.status === 422) && templateBody.model) {
                        delete templateBody.model;
                      }
                      await new Promise((r) => setTimeout(r, 280 * (attempt + 1)));
                      const refreshed = await resolveLeafAssistantUuid();
                      if (refreshed) assistantUuid = refreshed;
                      continue;
                    }
                    break;
                  }
                  if (!nextRes || !nextRes.ok || !nextRes.body) {
                    const detail = nextRes ? await nextRes.text().catch(() => "") : "";
                    bridge("log", { msg: "[agent] cont-fail", data: { status: nextRes ? nextRes.status : 0, detail: detail.slice(0, 200) } });
                    emitText("\\n\\n[Forma Continuation HTTP " + (nextRes ? nextRes.status : "error") + (detail ? ": " + detail.slice(0, 120) : "") + "]");
                    break;
                  }
                  curRes = nextRes;
                }
                if (anyToolsRan && !finalTurnVisible && !loopEndedWithError && !(signal && signal.aborted)) {
                  const cmdEntry = [...lastBatchExecuted].reverse().find((x) => x && x.name === "run_command");
                  let summaryLine = "";
                  if (cmdEntry) {
                    const label = String(cmdEntry.args?.purpose || cmdEntry.args?.command || "command").trim().replace(/\\s+/g, " ").slice(0, 72);
                    const resObj = cmdEntry.outcome?.result;
                    const exitCode = resObj && resObj.exitCode !== undefined ? Number(resObj.exitCode) : (cmdEntry.outcome?.ok ? 0 : 1);
                    const statusText = cmdEntry.outcome?.ok && exitCode === 0 ? "completed successfully" : (cmdEntry.outcome?.error || ("exited with status " + exitCode));
                    summaryLine = "Executed '" + label + "' (exit code " + exitCode + " — " + statusText + ").";
                  } else if (lastBatchExecuted.length) {
                    const names = Array.from(new Set(lastBatchExecuted.map((x) => x.name).filter(Boolean))).slice(0, 4).join(", ");
                    const anyErr = lastBatchExecuted.some((x) => x.outcome && !x.outcome.ok);
                    summaryLine = "Completed " + lastBatchExecuted.length + " tool step" + (lastBatchExecuted.length === 1 ? "" : "s") + (names ? " (" + names + ")" : "") + (anyErr ? " with errors." : ".");
                  } else {
                    summaryLine = "Tool execution completed.";
                  }
                  emitText((priorTurnHadText ? "\\n\\n" : "") + summaryLine);
                }
              } catch (err) {
                if (!(signal && signal.aborted)) {
                  try { emitText("\\n\\n[Forma Agent Error: " + (err?.message || String(err)) + "]"); } catch {}
                }
              } finally {
                window.postMessage({ __formaStreamState: { state: "done", chatId: activeConvUuid } }, "*");
                try {
                  closeActiveBlock();
                  if (dialect === "completion") {
                    const endBase = lastCompObj ? { ...lastCompObj } : { type: "completion" };
                    endBase.completion = "";
                    endBase.stop_reason = "stop_sequence";
                    sendSse("completion", endBase);
                  } else {
                    if (!emittedMsgStart) {
                      sendSse("message_start", { type: "message_start", message: { id: "msg_forma", type: "message", role: "assistant", content: [] } });
                    }
                    sendSse("message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null } });
                    sendSse("message_stop", { type: "message_stop" });
                  }
                } catch {}
                try { controller.close(); } catch {}
                bridge("captureNow", null, 180000);
              }
            },
            cancel() {
              window.postMessage({ __formaStreamState: { state: "done", chatId: activeConvUuid } }, "*");
              bridge("agentStop", activeConvUuid);
            },
          });

          return new Response(wrappedStream, {
            status: firstRes.status,
            statusText: firstRes.statusText,
            headers: { "content-type": "text/event-stream; charset=utf-8" },
          });
        }

        // ---- Bard RPC Protocol (PerformAction + StreamTimeline) ----------------
        const bardMatch = method === "POST"
          ? pathname.match(/^\\/claudeai-rpc\\/anthropic\\.bard\\.api\\.v1alpha\\.ConversationService\\/(PerformAction|StreamTimeline|ReadConversation)(?:\\?.*)?$/i)
          : null;
        if (bardMatch) {
          const bardOp = bardMatch[1];
          const curInit = await extractFetchParams(input, init);
          const reqBytes = toUint8Array(curInit.body);

          const bardCopyHeaders = (hdrs, defaultCt) => {
            const out = {};
            const drop = new Set(["content-length", "content-encoding", "connect-accept-encoding", "accept-encoding"]);
            try {
              if (hdrs instanceof Headers) {
                hdrs.forEach((v, k) => {
                  if (!drop.has(k.toLowerCase())) out[k] = v;
                });
              } else if (hdrs && typeof hdrs === "object") {
                for (const [k, v] of Object.entries(hdrs)) {
                  if (!drop.has(k.toLowerCase())) out[k] = String(v);
                }
              }
            } catch {}
            if (defaultCt && !out["content-type"] && !out["Content-Type"]) out["content-type"] = defaultCt;
            return out;
          };

          const bardArchivedCtx = (saved, excludeIds) => {
            const rawMsgs = Array.isArray(saved?.chat_messages) && saved.chat_messages.length
              ? saved.chat_messages
              : (Array.isArray(saved?.messages) ? saved.messages : []);
            const lines = [];
            for (const m of rawMsgs) {
              if (!m) continue;
              if (excludeIds && m.uuid && excludeIds.has(m.uuid)) continue;
              const isHuman = m.sender === "human" || m.role === "user";
              let rawTxt = typeof m.text === "string" ? m.text : "";
              if (!rawTxt && Array.isArray(m.content)) {
                rawTxt = m.content.map((b) => (b && b.type === "text" && typeof b.text === "string" ? b.text : "")).filter(Boolean).join("\\n");
              }
              rawTxt = rawTxt.trim();
              if (!rawTxt || rawTxt.startsWith("FORMA_TOOL_RESULT ")) continue;
              const clean = isHuman ? stripFormaInjected(rawTxt) : rawTxt;
              if (!clean) continue;
              lines.push((isHuman ? "User: " : "Assistant: ") + clean.slice(0, 2000));
            }
            const recent = lines.slice(-12);
            let joined = recent.join("\\n");
            while (joined.length > 20000 && recent.length > 2) {
              recent.shift();
              joined = recent.join("\\n");
            }
            return joined;
          };

          const checkBardRateLimitText = (status, textSnippet) => {
            if (status === 429) return true;
            return /rate_limit|resource_exhausted|MESSAGE_LIMIT_STATUS_LIMITED|exceeded your|usage limit/i.test(String(textSnippet || ""));
          };

          const rebuildPerformBytes = (baseRootFields, targetConvUuid, promptText, modelId, optUserId, optAssistId, optParentId, seqNum, dropParent, opts) => {
            const o = opts || {};
            let rootF = baseRootFields.map((f) => ({ ...f }));
            const ctxF = pbGetLast(rootF, 1);
            if (ctxF) {
              let cSub = pbDecodeFields(ctxF.data);
              const sessF = pbGetLast(cSub, 1);
              if (sessF) {
                let sSub = pbDecodeFields(sessF.data);
                // A brand-new conversation must carry its own session identity:
                // reusing the archived conversation's session UUID together with
                // a high sequence is what the server rejects as a modified
                // request ("failed_precondition"). Native first sends use a new
                // session id, sequence 1 and the root parent.
                if (o.freshSessionId) sSub = pbReplaceTag(sSub, 1, pbStr(1, o.freshSessionId));
                if (seqNum !== null && seqNum !== undefined) sSub = pbReplaceTag(sSub, 2, pbVar(2, seqNum));
                cSub = pbReplaceTag(cSub, 1, pbMsg(1, sSub));
              }
              if (targetConvUuid) cSub = pbReplaceTag(cSub, 2, pbStr(2, targetConvUuid));
              if (optUserId || optAssistId || o.freshSessionId) {
                const nonce = new Uint8Array(32);
                crypto.getRandomValues(nonce);
                cSub = pbReplaceTag(cSub, 15, pbBytes(15, nonce));
              }
              rootF = pbReplaceTag(rootF, 1, pbMsg(1, cSub));
            }
            const sendF = pbGetLast(rootF, 2);
            if (sendF && (promptText !== undefined || modelId !== undefined || optUserId || optAssistId || dropParent)) {
              let mSub = pbDecodeFields(sendF.data);
              if (optUserId) mSub = pbReplaceTag(mSub, 1, pbStr(1, optUserId));
              if (optAssistId) mSub = pbReplaceTag(mSub, 2, pbStr(2, optAssistId));
              if (promptText !== undefined && promptText !== null) mSub = pbReplaceTag(mSub, 3, pbStr(3, promptText));
              if (dropParent) mSub = pbReplaceTag(mSub, 5, pbStr(5, ROOT_MSG_UUID));
              else if (optParentId) mSub = pbReplaceTag(mSub, 5, pbStr(5, optParentId));
              if (modelId !== undefined) {
                const stF = pbGetLast(mSub, 7);
                let stSub = stF ? pbDecodeFields(stF.data) : [];
                if (modelId) stSub = pbReplaceTag(stSub, 2, pbStr(2, modelId));
                else stSub = pbReplaceTag(stSub, 2, null);
                mSub = pbReplaceTag(mSub, 7, pbMsg(7, stSub));
              }
              rootF = pbReplaceTag(rootF, 2, pbMsg(2, mSub));
            }
            return pbEncodeFields(rootF);
          };

          if (bardOp === "PerformAction" && reqBytes) {
            let rootFields = [];
            try { rootFields = pbDecodeFields(reqBytes); } catch {}
            const ctxField = pbGetLast(rootFields, 1);
            const ctxFields = ctxField ? pbDecodeFields(ctxField.data) : [];
            const oldUuid = pbReadStr(pbGetLast(ctxFields, 2));
            const sendField = pbGetLast(rootFields, 2);
            const sendFields = sendField ? pbDecodeFields(sendField.data) : null;

            let sessSeq = 1;
            const sessField = pbGetLast(ctxFields, 1);
            if (sessField) {
              const sessSub = pbDecodeFields(sessField.data);
              const seqF = pbGetLast(sessSub, 2);
              if (seqF && seqF.varint !== undefined) sessSeq = Number(seqF.varint);
            }

            const isSendMsg = Boolean(sendFields && pbReadStr(pbGetLast(sendFields, 1)) && pbGetLast(sendFields, 3));
            if (!isSendMsg) {
              const activeOrgUuid = await findCurrentOrgUuid(null);
              let aliasUuid = oldUuid ? bardAliasToCanonical.get(oldUuid) : null;
              if (aliasUuid && oldUuid && activeOrgUuid && bardAliasOrg.get(oldUuid) && String(bardAliasOrg.get(oldUuid)) !== String(activeOrgUuid)) {
                aliasUuid = null;
              }
              if (!aliasUuid && oldUuid && activeOrgUuid) {
                try {
                  const al = await aliasFor(activeOrgUuid, oldUuid);
                  if (al && al.newUuid && !al.foreign) aliasUuid = al.newUuid;
                } catch {}
              }
              if (aliasUuid && oldUuid) {
                bardAliasToCanonical.set(oldUuid, aliasUuid);
                bardAliasOrg.set(oldUuid, activeOrgUuid || "");
                bardCanonicalToOld.set(aliasUuid, oldUuid);
              }
              const sendHdrs = bardCopyHeaders(curInit.headers, "application/proto");
              const sendBody = (aliasUuid && aliasUuid !== oldUuid)
                ? rebuildPerformBytes(rootFields, aliasUuid)
                : reqBytes;
              const touchRes = await origFetch(pathname, { ...curInit, headers: sendHdrs, body: sendBody });
              if (!touchRes.ok && oldUuid) {
                const saved = (await bridge("get", oldUuid, 5000)) || savedConvCache.get(oldUuid);
                if (saved) {
                  bridge("log", { msg: "[bard] touch-synth", data: { oldUuid, status: touchRes.status } });
                  return new Response(new Uint8Array([0x30, 0x01]), {
                    status: 200,
                    statusText: "OK",
                    headers: { "content-type": "application/proto" },
                  });
                }
              }
              return touchRes;
            }

            const userMsgId = pbReadStr(pbGetLast(sendFields, 1));
            const assistMsgId = pbReadStr(pbGetLast(sendFields, 2));
            const rawPrompt = pbReadStr(pbGetLast(sendFields, 3));
            const isToolResult = String(rawPrompt || "").trimStart().startsWith("FORMA_TOOL_RESULT ");

            // Register pending state synchronously BEFORE awaits so concurrent StreamTimeline sees it immediately
            const existingState = (oldUuid && bardConvState.get(oldUuid)) || {
              oldUuid,
              activeConvUuid: oldUuid,
              expectedAssistIds: new Set(),
              expectedUserIds: new Set(),
              handledAssistIds: new Set(),
              knownServerIds: new Set(),
              totalSteps: 0,
              recoveryTries: 0,
              expectingReflection: false,
            };
            if (assistMsgId && assistMsgId !== ROOT_MSG_UUID) existingState.expectedAssistIds.add(assistMsgId);
            if (userMsgId) existingState.expectedUserIds.add(userMsgId);
            existingState.baseRootFields = rootFields;
            existingState.lastSeq = Math.max(existingState.lastSeq || 0, sessSeq);
            existingState.reqHeaders = bardCopyHeaders(curInit.headers, "application/proto");
            existingState.rebuildFn = rebuildPerformBytes;
            if (oldUuid) bardConvState.set(oldUuid, existingState);

            const activeOrgUuid = await findCurrentOrgUuid(null);
            let aliasUuid = oldUuid ? bardAliasToCanonical.get(oldUuid) : null;
            let aliasForeign = false;
            // The in-memory alias cache is keyed by the archived UUID only, so a
            // clone made under a previous account must not be reused here.
            if (aliasUuid && oldUuid && activeOrgUuid && bardAliasOrg.get(oldUuid) && String(bardAliasOrg.get(oldUuid)) !== String(activeOrgUuid)) {
              aliasUuid = null;
            }
            if (!aliasUuid && oldUuid && activeOrgUuid) {
              try {
                const al = await aliasFor(activeOrgUuid, oldUuid);
                if (al && al.newUuid) {
                  aliasUuid = al.newUuid;
                  aliasForeign = Boolean(al.foreign);
                }
              } catch {}
            }
            // A clone that lives in another organization is still useful as local
            // transcript context, but it is not reachable from this account.
            // Sending to that UUID here used to answer 404 and leave the turn stuck.
            if (aliasForeign) aliasUuid = null;
            if (aliasUuid && oldUuid) {
              bardAliasToCanonical.set(oldUuid, aliasUuid);
              bardAliasOrg.set(oldUuid, activeOrgUuid || "");
              bardCanonicalToOld.set(aliasUuid, oldUuid);
            }

            let agentCtx = null;
            if (!isToolResult) {
              agentCtx = await bridge("agentPromptHeader", null, 6000).catch(() => null);
              if (!agentCtx || !agentCtx.header) {
                await new Promise((r) => setTimeout(r, 250));
                agentCtx = (await bridge("agentPromptHeader", null, 6000).catch(() => null)) || lastAgentCtx;
              }
              if (agentCtx && agentCtx.header) {
                lastAgentCtx = agentCtx;
                if (!pbGetLast(sendFields, 5) && oldUuid) bridge("agentResetShell", oldUuid);
              }
            }
            const modelPolicy = await formaPolicy();
            const forcedModel = modelPolicy && validModelId(modelPolicy.model) ? modelPolicy.model : "";
            const modelChain = modelFallbackChain(modelPolicy);

            let activeConvUuid = aliasUuid || oldUuid;
            existingState.activeConvUuid = activeConvUuid;
            existingState.agentCtx = agentCtx;
            existingState.policy = modelPolicy;
            existingState.forcedModel = forcedModel;
            if (activeConvUuid) bardConvState.set(activeConvUuid, existingState);

            let finalPrompt = rawPrompt;
            let sentHeaderThisTurn = false;
            if (!isToolResult && agentCtx && agentCtx.header && !String(rawPrompt).includes("[FORMA_CONTEXT]")) {
              finalPrompt = agentCtx.header + "\\n\\n" + stripFormaInjected(rawPrompt);
              sentHeaderThisTurn = true;
            }
            if (aliasUuid && !isToolResult && !sentArchivedCtxConvs.has(aliasUuid)) {
              const saved = (oldUuid && ((await bridge("get", oldUuid, 5000)) || savedConvCache.get(oldUuid))) || null;
              const missingCtx = saved ? bardArchivedCtx(saved, existingState.knownServerIds) : "";
              if (missingCtx) {
                const cleanCur = stripFormaInjected(finalPrompt);
                const hdr = agentCtx && agentCtx.header && !sentHeaderConvs.has(aliasUuid) ? agentCtx.header + "\\n\\n" : "";
                if (hdr) sentHeaderThisTurn = true;
                finalPrompt = hdr + "[Continued from archived chat — earlier messages from this conversation:]\\n" + missingCtx + "\\n\\n[Current message]\\n" + cleanCur;
              }
              sentArchivedCtxConvs.add(aliasUuid);
            }

            const origStField = pbGetLast(sendFields, 7);
            const origModelField = origStField ? pbGetLast(pbDecodeFields(origStField.data), 2) : null;
            const initialModel = forcedModel || (origModelField ? pbReadStr(origModelField) : undefined);

            const postPerform = async (targetUuid, promptStr, modelId, dropParent, opts) => {
              const o = opts || {};
              const seq = Number.isFinite(o.seq) ? Number(o.seq) : existingState.lastSeq;
              const payload = rebuildPerformBytes(rootFields, targetUuid, promptStr, modelId, null, null, null, seq, dropParent, o);
              return origFetch(pathname, {
                method: "POST",
                credentials: curInit.credentials || "include",
                headers: existingState.reqHeaders,
                body: payload,
                signal: curInit.signal,
              });
            };

            // Server codes that mean "this conversation target is not usable":
            // 400 failed_precondition, 404 missing, 409/410 stale, 422 invalid.
            const CLONE_CODES = { 400: 1, 404: 1, 409: 1, 410: 1, 422: 1 };

            let res = await postPerform(activeConvUuid, finalPrompt, initialModel, false);
            if (!res.ok && forcedModel && (res.status === 400 || res.status === 403 || res.status === 422)) {
              for (const nextModel of modelChain) {
                bridge("log", { msg: "[bard] model-retry", data: { model: nextModel || "(default)", status: res.status } });
                res = await postPerform(activeConvUuid, finalPrompt, nextModel, false);
                if (res && res.ok) {
                  existingState.forcedModel = nextModel;
                  break;
                }
              }
            }

            if (!res.ok && oldUuid && !isToolResult && CLONE_CODES[res.status]) {
              const errPeek = await res.clone().text().catch(() => "");
              const saved = (await bridge("get", oldUuid, 5000)) || savedConvCache.get(oldUuid);
              if (saved && (CLONE_CODES[res.status] || /not_found/i.test(errPeek))) {
                const ctxBlock = bardArchivedCtx(saved, null);
                const cleanUser = stripFormaInjected(rawPrompt);
                const hdr = agentCtx && agentCtx.header ? agentCtx.header + "\\n\\n" : "";
                sentHeaderThisTurn = Boolean(hdr);
                const clonePrompt = ctxBlock
                  ? hdr + "[FORMA_CONTEXT]\\nPrior conversation transcript:\\n" + ctxBlock + "\\n[/FORMA_CONTEXT]\\n\\n" + cleanUser
                  : hdr + cleanUser;
                const cloneModel = existingState.forcedModel || initialModel;
                const convName = saved?.name && saved.name !== "Untitled" ? saved.name : "Continued chat";

                // A clone is a *new* conversation, so it must look exactly like a
                // native first message: fresh session id, sequence 1 and the root
                // parent. Reusing the old session/sequence made the server reject
                // the request with 400 failed_precondition.
                let newUuid = crypto.randomUUID();
                bridge("log", {
                  msg: "[bard] clone-send",
                  data: { oldUuid, newUuid, prevAlias: aliasUuid || null, ctxLen: ctxBlock.length, seq: 1, parent: "root" },
                });
                let cloneRes = await postPerform(newUuid, clonePrompt, cloneModel, true, {
                  seq: 1,
                  freshSessionId: crypto.randomUUID(),
                });

                if (!cloneRes.ok && CLONE_CODES[cloneRes.status]) {
                  // Native can also materialise the row first. Try that shape
                  // once, with the server-returned id when it differs.
                  let target = crypto.randomUUID();
                  try {
                    const mk = await origFetch("/api/organizations/" + activeOrgUuid + "/chat_conversations", {
                      method: "POST",
                      credentials: "include",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({ uuid: target, name: convName }),
                    });
                    if (mk.ok) {
                      const j = await mk.clone().json().catch(() => null);
                      if (j && j.uuid) target = String(j.uuid);
                    }
                  } catch {}
                  bridge("log", { msg: "[bard] clone-created", data: { oldUuid, newUuid: target, from: newUuid } });
                  const retry = await postPerform(target, clonePrompt, cloneModel, true, {
                    seq: 1,
                    freshSessionId: crypto.randomUUID(),
                  });
                  newUuid = target;
                  cloneRes = retry;
                }

                if (!cloneRes.ok && CLONE_CODES[cloneRes.status]) {
                  // Last resort: a clean UUID with no prior server state at all.
                  const target = crypto.randomUUID();
                  bridge("log", { msg: "[bard] clone-retry", data: { oldUuid, newUuid: target, status: cloneRes.status } });
                  cloneRes = await postPerform(target, clonePrompt, cloneModel, true, {
                    seq: 1,
                    freshSessionId: crypto.randomUUID(),
                  });
                  newUuid = target;
                }

                res = cloneRes;
                if (res.ok) {
                  aliasUuid = newUuid;
                  activeConvUuid = newUuid;
                  bardAliasToCanonical.set(oldUuid, newUuid);
                  bardAliasOrg.set(oldUuid, activeOrgUuid || "");
                  bardCanonicalToOld.set(newUuid, oldUuid);
                  existingState.activeConvUuid = newUuid;
                  existingState.lastSeq = 1;
                  existingState.knownServerIds = new Set();
                  sentArchivedCtxConvs.add(newUuid);
                  bardConvState.set(newUuid, existingState);
                  if (activeOrgUuid) bridge("setAlias", { orgUuid: activeOrgUuid, oldUuid, newUuid }).catch(() => {});
                  try {
                    window.dispatchEvent(new CustomEvent("forma:bard-alias", { detail: { oldUuid, newUuid } }));
                  } catch {}
                  bridge("log", { msg: "[bard] clone-ok", data: { oldUuid, newUuid } });
                } else {
                  bridge("log", { msg: "[bard] clone-fail", data: { oldUuid, newUuid, status: res.status } });
                }
              }
            }

            if (res && res.ok) {
              if (sentHeaderThisTurn) {
                if (oldUuid) sentHeaderConvs.add(oldUuid);
                if (activeConvUuid) sentHeaderConvs.add(activeConvUuid);
              }
              existingState.lastSentPromptLen = finalPrompt.length;
              bridge("log", { msg: "[bard] send-ok", data: { oldUuid, activeConvUuid, aliased: Boolean(aliasUuid), seq: existingState.lastSeq, hasAgent: Boolean(agentCtx) } });
            } else if (res) {
              const errTxt = await res.clone().text().catch(() => "");
              bridge("log", { msg: "[bard] send-err", data: { status: res.status, oldUuid, detail: errTxt.slice(0, 180) } });
              checkBardRateLimitText(res.status, errTxt);
            }
            return res;
          }

          if (bardOp === "ReadConversation" && reqBytes) {
            let reqFields = [];
            try { reqFields = pbDecodeFields(reqBytes); } catch {}
            const oldUuid = pbReadStr(pbGetLast(reqFields, 1));
            const activeOrgUuid = await findCurrentOrgUuid(null);
            let aliasUuid = oldUuid ? bardAliasToCanonical.get(oldUuid) : null;
            let aliasForeign = false;
            if (!aliasUuid && oldUuid && activeOrgUuid) {
              try {
                const al = await aliasFor(activeOrgUuid, oldUuid);
                if (al && al.newUuid) {
                  aliasUuid = al.newUuid;
                  aliasForeign = Boolean(al.foreign);
                }
              } catch {}
            }
            // An aliased chat must answer under the archived UUID. Returning the
            // live server conversation here hands React a different UUID and
            // leaves the old route blank after a switch or reload.
            if (oldUuid && aliasUuid && aliasUuid !== oldUuid) {
              const merged = await loadMergedConv(oldUuid, aliasUuid, activeOrgUuid, oldUuid, !aliasForeign);
              if (merged) {
                const synthRead = bardBuildReadConversationResponseBytes(merged, oldUuid, activeOrgUuid);
                bridge("log", { msg: "[bard] read-merged", data: { oldUuid, newUuid: aliasUuid, msgs: merged.chat_messages.length, bytes: synthRead.length } });
                return new Response(synthRead, {
                  status: 200,
                  statusText: "OK",
                  headers: { "content-type": "application/proto" },
                });
              }
            }
            if (oldUuid) {
              const rootUuid = await aliasRootFor(oldUuid);
              if (rootUuid && rootUuid !== oldUuid) {
                const merged = await loadMergedConv(rootUuid, oldUuid, activeOrgUuid, oldUuid);
                if (merged) {
                  const synthRead = bardBuildReadConversationResponseBytes(merged, oldUuid, activeOrgUuid);
                  bridge("log", { msg: "[bard] read-merged-root", data: { uuid: oldUuid, root: rootUuid, msgs: merged.chat_messages.length, bytes: synthRead.length } });
                  return new Response(synthRead, {
                    status: 200,
                    statusText: "OK",
                    headers: { "content-type": "application/proto" },
                  });
                }
              }
            }
            const sendBytes = aliasUuid && aliasUuid !== oldUuid && !aliasForeign
              ? pbEncodeFields(pbReplaceTag(reqFields, 1, pbStr(1, aliasUuid)))
              : reqBytes;
            const res = await origFetch(pathname, {
              method: "POST",
              credentials: curInit.credentials || "include",
              headers: bardCopyHeaders(curInit.headers, "application/proto"),
              body: sendBytes,
              signal: curInit.signal,
            });
            if (res.ok) {
              return res;
            }
            if (oldUuid) {
              const saved = (await bridge("get", oldUuid, 5000)) || savedConvCache.get(oldUuid);
              if (saved && (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404 || res.status === 410)) {
                const synthRead = bardBuildReadConversationResponseBytes(saved, oldUuid, activeOrgUuid);
                bridge("log", { msg: "[bard] read-synth", data: { oldUuid, msgs: (saved.chat_messages || saved.messages || []).length, bytes: synthRead.length } });
                return new Response(synthRead, {
                  status: 200,
                  statusText: "OK",
                  headers: { "content-type": "application/proto" },
                });
              }
            }
            return res;
          }

          if (bardOp === "StreamTimeline" && reqBytes) {
            let reqFields = [];
            try {
              const reqEnv = connectDrainFrames(reqBytes);
              const reqPayload = reqEnv.frames.length ? reqEnv.frames[0].payload : reqBytes;
              reqFields = pbDecodeFields(reqPayload);
            } catch {}
            const oldUuid = pbReadStr(pbGetLast(reqFields, 1));
            const activeOrgUuid = await findCurrentOrgUuid(null);
            let aliasUuid = oldUuid ? bardAliasToCanonical.get(oldUuid) : null;
            if (aliasUuid && oldUuid && activeOrgUuid && bardAliasOrg.get(oldUuid) && String(bardAliasOrg.get(oldUuid)) !== String(activeOrgUuid)) {
              aliasUuid = null;
            }
            if (!aliasUuid && oldUuid && activeOrgUuid) {
              try {
                const al = await aliasFor(activeOrgUuid, oldUuid);
                if (al && al.newUuid && !al.foreign) aliasUuid = al.newUuid;
              } catch {}
            }
            if (aliasUuid && oldUuid) {
              bardAliasToCanonical.set(oldUuid, aliasUuid);
              bardAliasOrg.set(oldUuid, activeOrgUuid || "");
              bardCanonicalToOld.set(aliasUuid, oldUuid);
            }
            const makeStreamInit = (uuidToQuery) => {
              const hdrs = bardCopyHeaders(curInit.headers, "application/connect+proto");
              const modBytes = uuidToQuery && uuidToQuery !== oldUuid
                ? connectPackFrame(0x00, pbEncodeFields(pbReplaceTag(reqFields, 1, pbStr(1, uuidToQuery))))
                : reqBytes;
              return {
                method: "POST",
                credentials: curInit.credentials || "include",
                headers: hdrs,
                body: modBytes,
                signal: curInit.signal,
              };
            };

            const firstRes = await origFetch(pathname, makeStreamInit(aliasUuid || oldUuid));
            if (!firstRes.ok || !firstRes.body) {
              if (oldUuid) {
                const saved = (await bridge("get", oldUuid, 5000)) || savedConvCache.get(oldUuid);
                if (saved && (firstRes.status === 400 || firstRes.status === 403 || firstRes.status === 404 || firstRes.status === 410)) {
                  const frame0 = connectPackFrame(0x00, bardBuildTimelineResponseBytes(saved, oldUuid, activeOrgUuid));
                  const tr0 = connectPackFrame(0x02, pbTxtEnc.encode('{"metadata":{"Stream-Close-Reason":["cadence"]}}'));
                  return new Response(pbConcat([frame0, tr0]), {
                    status: 200,
                    statusText: "OK",
                    headers: { "content-type": "application/connect+proto" },
                  });
                }
              }
              return firstRes;
            }

            const getState = () => (oldUuid && bardConvState.get(oldUuid)) || (aliasUuid && bardConvState.get(aliasUuid)) || null;
            let reverseRootUuid = null;
            if (!aliasUuid && oldUuid) {
              try { reverseRootUuid = await aliasRootFor(oldUuid); } catch {}
            }
            const trackers = new Map();
            const dgrpToMsg = new Map();
            const msgInfo = new Map();
            const blockTexts = new Map();
            const blockOwner = new Map();
            const msgBlockOrder = new Map();
            const blockVisState = new Map();

            const filterAssistVisibleDelta = (cbId, newRawChunk, isEnd) => {
              let vs = blockVisState.get(cbId);
              if (!vs) {
                vs = { raw: "", emittedLen: 0, inFence: false, cursor: 0 };
                blockVisState.set(cbId, vs);
              }
              if (newRawChunk) vs.raw += newRawChunk;
              const openTick = FENCE + "forma-tool";
              let out = "";
              while (vs.cursor < vs.raw.length) {
                if (!vs.inFence) {
                  const idx = vs.raw.indexOf(openTick, vs.cursor);
                  if (idx < 0) {
                    const safeEnd = isEnd ? vs.raw.length : safeLen(vs.raw, openTick);
                    if (safeEnd > vs.cursor) {
                      out += vs.raw.slice(vs.cursor, safeEnd);
                      vs.cursor = safeEnd;
                    }
                    break;
                  }
                  if (idx > vs.cursor) {
                    out += vs.raw.slice(vs.cursor, idx);
                  }
                  vs.inFence = true;
                  vs.cursor = idx + openTick.length;
                } else {
                  const closeIdx = vs.raw.indexOf(FENCE, vs.cursor);
                  if (closeIdx < 0) break;
                  vs.inFence = false;
                  let afterClose = closeIdx + FENCE.length;
                  while (afterClose < vs.raw.length && (vs.raw[afterClose] === "\\n" || vs.raw[afterClose] === "\\r")) afterClose++;
                  vs.cursor = afterClose;
                }
              }
              return out;
            };

            const stripToolsOnly = (txt) => {
              const s = String(txt || "");
              const openTick = FENCE + "forma-tool";
              if (!s.includes(openTick)) return s;
              let out = "";
              let cur = 0;
              while (cur < s.length) {
                const idx = s.indexOf(openTick, cur);
                if (idx < 0) { out += s.slice(cur); break; }
                out += s.slice(cur, idx);
                const closeIdx = s.indexOf(FENCE, idx + openTick.length);
                if (closeIdx < 0) break;
                cur = closeIdx + FENCE.length;
                while (cur < s.length && (s[cur] === "\\n" || s[cur] === "\\r")) cur++;
              }
              return out;
            };

            const ensureTracker = (assistId, st) => {
              let tt = trackers.get(assistId);
              if (!tt) {
                tt = {
                  assistId,
                  turnRaw: "",
                  streamToolCursor: 0,
                  lastDraftEmitAt: 0,
                  fenceCut: -1,
                  dispatchedIds: new Set(),
                  dispatchedTools: [],
                  streamOutcomes: [],
                  streamStepCount: (st && st.totalSteps) || 0,
                  streamMilestone: false,
                  streamPauseInput: false,
                  streamSummaryEveryN: Math.min(10, Math.max(1, Number(st && st.agentCtx && st.agentCtx.summaryEveryN) || 5)),
                  inFlightChain: Promise.resolve(),
                  anyToolsRan: false,
                  lastBatchExecuted: [],
                };
                trackers.set(assistId, tt);
              }
              return tt;
            };

            const scanBardTools = (tt, activeConvId) => {
              while (tt.dispatchedTools.length < 12) {
                const hit = findNextToolFence(tt.turnRaw, tt.streamToolCursor);
                if (!hit) break;
                if (tt.fenceCut < 0 || hit.start < tt.fenceCut) tt.fenceCut = hit.start;
                if (hit.jsonStart < 0) {
                  const now0 = Date.now();
                  if (now0 - tt.lastDraftEmitAt >= 65) {
                    tt.lastDraftEmitAt = now0;
                    window.postMessage({ __formaStreamState: { state: "draft-tool", chatId: activeConvId, draft: { name: "tool", target: "", codePreview: "", linesCount: 0, charsCount: 0 } } }, "*");
                  }
                  break;
                }
                const endIdx = scanJsonObjectEnd(tt.turnRaw, hit.jsonStart);
                if (endIdx < 0) {
                  const nowMs = Date.now();
                  if (nowMs - tt.lastDraftEmitAt >= 45) {
                    tt.lastDraftEmitAt = nowMs;
                    const draft = extractPartialToolDraft(tt.turnRaw.slice(hit.jsonStart));
                    if (draft) {
                      window.postMessage({ __formaStreamState: { state: "draft-tool", chatId: activeConvId, draft } }, "*");
                    }
                  }
                  break;
                }
                try {
                  const val = JSON.parse(tt.turnRaw.slice(hit.jsonStart, endIdx + 1));
                  if (val && isKnownToolName(val.name)) {
                    const obj = {
                      id: typeof val.id === "string" && val.id ? val.id : "t_" + tt.dispatchedTools.length + "_" + Date.now(),
                      name: val.name,
                      arguments: val.arguments && typeof val.arguments === "object" ? val.arguments : (val.args && typeof val.args === "object" ? val.args : {}),
                    };
                    if (!tt.dispatchedIds.has(obj.id)) {
                      tt.dispatchedIds.add(obj.id);
                      tt.dispatchedTools.push(obj);
                      tt.inFlightChain = tt.inFlightChain.then(async () => {
                        if (curInit.signal && curInit.signal.aborted) return;
                        window.postMessage({ __formaStreamState: { state: "tool", chatId: activeConvId } }, "*");
                        const exec = await bridge("agentExec", { tools: [obj], chatId: activeConvId }, 130000);
                        if (exec && exec.ok) {
                          if (Array.isArray(exec.outcomes)) {
                            tt.streamOutcomes.push(...exec.outcomes);
                            for (const o of exec.outcomes) {
                              tt.anyToolsRan = true;
                              tt.lastBatchExecuted.push({ name: obj.name, args: obj.arguments || {}, outcome: o });
                            }
                          }
                          if (exec.stepCount) tt.streamStepCount = exec.stepCount;
                          if (exec.hitMilestone) tt.streamMilestone = true;
                          if (exec.pauseForInput) tt.streamPauseInput = true;
                          if (exec.summaryEveryN) tt.streamSummaryEveryN = Math.min(10, Math.max(1, Number(exec.summaryEveryN) || tt.streamSummaryEveryN));
                          if (exec.batchSummary) window.postMessage({ __formaBatchSummary: exec.batchSummary }, "*");
                        } else {
                          const errOut = { id: obj.id, name: obj.name, ok: false, error: exec?.error || "execution failed" };
                          tt.streamOutcomes.push(errOut);
                          tt.anyToolsRan = true;
                          tt.lastBatchExecuted.push({ name: obj.name, args: obj.arguments || {}, outcome: errOut });
                        }
                      });
                    }
                  }
                } catch {}
                tt.streamToolCursor = consumeClosingFence(tt.turnRaw, endIdx + 1);
              }
            };

            const wrappedBardStream = new ReadableStream({
              async start(controller) {
                let curRes = firstRes;
                let emittedData = false;
                let pendingFollowUp = false;
                let lastTrailerPayload = null;
                let activeTurnTurns = 0;

                const sendPerformFollowUp = async (st, parentAssistId, promptText) => {
                  if (!st || !st.baseRootFields || !st.rebuildFn) return false;
                  const nextUserId = crypto.randomUUID();
                  const nextAssistId = crypto.randomUUID();
                  bardSyntheticUserIds.add(nextUserId);
                  st.expectedUserIds.add(nextUserId);
                  st.expectedAssistIds.add(nextAssistId);
                  st.lastSeq = (st.lastSeq || 1) + 1;
                  const targetUuid = bardAliasToCanonical.get(oldUuid) || st.activeConvUuid || oldUuid;
                  const payload = st.rebuildFn(
                    st.baseRootFields,
                    targetUuid,
                    promptText,
                    st.forcedModel || undefined,
                    nextUserId,
                    nextAssistId,
                    parentAssistId,
                    st.lastSeq,
                    false
                  );
                  for (let attempt = 0; attempt < 5; attempt++) {
                    if (curInit.signal && curInit.signal.aborted) return false;
                    const nRes = await origFetch("/claudeai-rpc/anthropic.bard.api.v1alpha.ConversationService/PerformAction", {
                      method: "POST",
                      credentials: curInit.credentials || "include",
                      headers: st.reqHeaders || bardCopyHeaders(curInit.headers, "application/proto"),
                      body: payload,
                      signal: curInit.signal,
                    });
                    if (nRes.ok) {
                      bridge("log", { msg: "[bard] cont-ok", data: { attempt, seq: st.lastSeq, parent: parentAssistId.slice(0, 8), nextAssist: nextAssistId.slice(0, 8) } });
                      return true;
                    }
                    const errTxt = await nRes.clone().text().catch(() => "");
                    bridge("log", { msg: "[bard] cont-retry", data: { status: nRes.status, attempt, err: errTxt.slice(0, 140) } });
                    if (nRes.status === 429) checkBardRateLimitText(429, errTxt);
                    if (nRes.status === 400 || nRes.status === 409 || nRes.status === 422 || nRes.status === 423 || nRes.status === 429) {
                      if ((nRes.status === 400 || nRes.status === 422) && st.forcedModel) st.forcedModel = "";
                      await new Promise((r) => setTimeout(r, 280 * (attempt + 1)));
                      continue;
                    }
                    return false;
                  }
                  return false;
                };

                try {
                  while (curRes && curRes.body) {
                    const reader = curRes.body.getReader();
                    let buf = new Uint8Array(0);
                    let sawNotFoundFallback = false;
                    pendingFollowUp = false;

                    while (true) {
                      const { value, done } = await reader.read();
                      if (done) break;
                      if (value && value.length) {
                        buf = pbConcat([buf, value]);
                      }
                      const drained = connectDrainFrames(buf);
                      buf = drained.rest;
                      for (let frame of drained.frames) {
                        if ((frame.flags & 0x01) && typeof DecompressionStream !== "undefined") {
                          try {
                            const ds = new DecompressionStream("gzip");
                            const ab = await new Response(new Response(frame.payload).body.pipeThrough(ds)).arrayBuffer();
                            frame = { flags: frame.flags & ~0x01, payload: new Uint8Array(ab) };
                          } catch {}
                        }
                        if (frame.flags === 0x02) {
                          lastTrailerPayload = frame.payload;
                          let trJson = null;
                          try { trJson = JSON.parse(pbTxtDec.decode(frame.payload)); } catch {}
                          if (!emittedData && trJson && trJson.error && trJson.error.code === "not_found" && oldUuid) {
                            const saved = (await bridge("get", oldUuid, 5000)) || savedConvCache.get(oldUuid);
                            if (saved) {
                              bridge("log", { msg: "[bard] timeline-synth", data: { oldUuid, msgs: (saved.chat_messages || saved.messages || []).length } });
                              const synthBytes = bardBuildTimelineResponseBytes(saved, oldUuid, activeOrgUuid);
                              controller.enqueue(connectPackFrame(0x00, synthBytes));
                              // Hold the synthesized stream gently with heartbeats so React treats it as an open live stream (no "Keine Verbindung" retry loop)
                              let wokeByAlias = false;
                              await new Promise((resolveWait) => {
                                let hbCount = 0;
                                const onAbort = () => cleanup(false);
                                const onAlias = (ev) => {
                                  if (ev && ev.detail && ev.detail.oldUuid === oldUuid) cleanup(true);
                                };
                                const cleanup = (aliased) => {
                                  wokeByAlias = Boolean(aliased);
                                  clearInterval(hbTimer);
                                  if (curInit.signal) curInit.signal.removeEventListener("abort", onAbort);
                                  window.removeEventListener("forma:bard-alias", onAlias);
                                  resolveWait();
                                };
                                const hbTimer = setInterval(() => {
                                  if (curInit.signal && curInit.signal.aborted) { cleanup(false); return; }
                                  hbCount += 1;
                                  if (hbCount > 6) { cleanup(false); return; }
                                  try {
                                    const hbBytes = pbEncodeFields([pbMsg(1, [pbMsg(6, []), pbMsg(10, [pbStr(1, String(Date.now()) + "-0")]), pbVar(11, 1)])]);
                                    controller.enqueue(connectPackFrame(0x00, hbBytes));
                                  } catch { cleanup(false); }
                                }, 4000);
                                if (curInit.signal) curInit.signal.addEventListener("abort", onAbort, { once: true });
                                window.addEventListener("forma:bard-alias", onAlias);
                              });
                              if (wokeByAlias && bardAliasToCanonical.get(oldUuid)) {
                                pendingFollowUp = true;
                                emittedData = true;
                                sawNotFoundFallback = false;
                                break;
                              }
                              controller.enqueue(connectPackFrame(0x02, pbTxtEnc.encode('{"metadata":{"Stream-Close-Reason":["cadence"]}}')));
                              sawNotFoundFallback = true;
                              break;
                            }
                          }
                          if (trJson && trJson.error) {
                            checkBardRateLimitText(0, JSON.stringify(trJson.error));
                          }
                          continue;
                        }
                        if (frame.flags !== 0x00) {
                          controller.enqueue(connectPackFrame(frame.flags, frame.payload));
                          continue;
                        }

                        emittedData = true;
                        let st = getState();
                        let outPayload = frame.payload;
                        let mutated = false;
                        let respFields = [];
                        let settledAssistIds = [];
                        let settledConvStatus = 0;

                        try {
                          respFields = pbDecodeFields(frame.payload);
                        } catch {
                          respFields = [];
                        }

                        const evtField = pbGetLast(respFields, 1);
                        if (evtField) {
                          const evtFields = pbDecodeFields(evtField.data);
                          const curAlias = (oldUuid && bardAliasToCanonical.get(oldUuid)) || aliasUuid;
                          const isAliased = Boolean(curAlias && oldUuid && curAlias !== oldUuid);
                          const newEvtFields = [];
                          const touchedAssistIds = new Set();

                          for (const ef of evtFields) {
                            if (ef.tag === 2) {
                              // ContentBlockDelta: { 1: cblkId, 2: textDelta, 6: thinkDelta }
                              const dSub = pbDecodeFields(ef.data);
                              const cbId = pbReadStr(pbGetLast(dSub, 1));
                              const txtDeltaF = pbGetLast(dSub, 2);
                              const deltaTxt = txtDeltaF ? pbReadStr(txtDeltaF) : null;
                              const ownerId = cbId ? (blockOwner.get(cbId) || "") : "";
                              if (cbId && deltaTxt !== null) {
                                blockTexts.set(cbId, (blockTexts.get(cbId) || "") + deltaTxt);
                                if (st && st.agentCtx && ownerId && st.expectedAssistIds.has(ownerId) && !st.handledAssistIds.has(ownerId)) {
                                  touchedAssistIds.add(ownerId);
                                  const cleanDelta = filterAssistVisibleDelta(cbId, deltaTxt, false);
                                  if (cleanDelta !== deltaTxt) {
                                    newEvtFields.push(pbMsg(2, pbReplaceTag(dSub, 2, pbStr(2, cleanDelta))));
                                    mutated = true;
                                    continue;
                                  }
                                }
                              }
                              newEvtFields.push(ef);
                              continue;
                            }

                            if (ef.tag !== 1) {
                              newEvtFields.push(ef);
                              continue;
                            }

                            // ConversationUpdate inside TimelineEvent
                            let updFields = pbDecodeFields(ef.data);
                            let updMutated = false;
                            const isReplaceAll = Boolean(pbGetLast(updFields, 1)?.varint);
                            const convField = pbGetLast(updFields, 2);
                            let convSub = convField ? pbDecodeFields(convField.data) : null;
                            const cStatus = convSub ? Number(pbGetLast(convSub, 3)?.varint || 0) : 0;
                            if (cStatus) settledConvStatus = cStatus;

                            for (const df of pbGetAll(updFields, 4)) {
                              const sub = pbDecodeFields(df.data);
                              const dgId = pbReadStr(pbGetLast(sub, 1));
                              const mId = pbReadStr(pbGetLast(sub, 2));
                              if (dgId && mId) dgrpToMsg.set(dgId, mId);
                            }
                            for (const mf of pbGetAll(updFields, 3)) {
                              const sub = pbDecodeFields(mf.data);
                              const mId = pbReadStr(pbGetLast(sub, 1));
                              const role = Number(pbGetLast(sub, 3)?.varint || 0);
                              const isComplete = Boolean(pbGetLast(sub, 6)?.varint);
                              const stopReason = Number(pbGetLast(sub, 7)?.varint || 0);
                              const parentId = pbReadStr(pbGetLast(sub, 11));
                              if (mId) {
                                msgInfo.set(mId, { role, isComplete, stopReason, parentId });
                                if (st) st.knownServerIds.add(mId);
                                if (role === 2 && st && st.expectedAssistIds.has(mId) && !st.handledAssistIds.has(mId)) {
                                  if (isComplete || stopReason > 0) settledAssistIds.push(mId);
                                }
                              }
                            }

                            const droppedMsgIds = new Set();
                            const droppedDgrpIds = new Set();
                            const parentRemap = new Map();
                            const rewrittenBlocks = [];

                            for (const cf of pbGetAll(updFields, 5)) {
                              const sub = pbDecodeFields(cf.data);
                              const cbId = pbReadStr(pbGetLast(sub, 1));
                              const dgId = pbReadStr(pbGetLast(sub, 2));
                              const ownerId = dgrpToMsg.get(dgId) || blockOwner.get(cbId) || "";
                              if (cbId && ownerId) blockOwner.set(cbId, ownerId);
                              const ownerMeta = ownerId ? msgInfo.get(ownerId) : null;
                              const role = ownerMeta ? ownerMeta.role : 0;
                              const txtF = pbGetLast(sub, 9);
                              const txtVal = txtF ? pbReadStr(txtF) : null;
                              const blkDone = Boolean(pbGetLast(sub, 4)?.varint);

                              if (role === 1 && ownerId && (bardSyntheticUserIds.has(ownerId) || isSyntheticPromptText(txtVal))) {
                                droppedMsgIds.add(ownerId);
                                if (dgId) droppedDgrpIds.add(dgId);
                                parentRemap.set(ownerId, ownerMeta?.parentId || "");
                                updMutated = true;
                                continue;
                              }

                              if (role === 1 && txtVal !== null && (txtVal.includes("[FORMA_CONTEXT]") || txtVal.startsWith("[Continued from archived chat"))) {
                                const cleanedUser = stripFormaInjected(txtVal);
                                if (cleanedUser !== txtVal) {
                                  rewrittenBlocks.push(pbMsg(5, pbReplaceTag(sub, 9, pbStr(9, cleanedUser))));
                                  updMutated = true;
                                  continue;
                                }
                              }

                              if (role === 2 && st && st.agentCtx && ownerId && st.expectedAssistIds.has(ownerId) && !st.handledAssistIds.has(ownerId)) {
                                if (cbId) {
                                  let order = msgBlockOrder.get(ownerId);
                                  if (!order) { order = []; msgBlockOrder.set(ownerId, order); }
                                  if (!order.includes(cbId)) order.push(cbId);
                                  if (txtVal !== null) {
                                    const prevTxt = blockTexts.get(cbId) || "";
                                    if (!prevTxt || txtVal.length >= prevTxt.length) {
                                      blockTexts.set(cbId, txtVal);
                                      if (!blockVisState.has(cbId) && txtVal) {
                                        const cleanInit = filterAssistVisibleDelta(cbId, txtVal, blkDone);
                                        if (cleanInit !== txtVal) {
                                          rewrittenBlocks.push(pbMsg(5, pbReplaceTag(sub, 9, pbStr(9, cleanInit))));
                                          touchedAssistIds.add(ownerId);
                                          updMutated = true;
                                          continue;
                                        }
                                      }
                                    }
                                    const stripped = stripToolsOnly(txtVal);
                                    if (stripped !== txtVal) {
                                      rewrittenBlocks.push(pbMsg(5, pbReplaceTag(sub, 9, pbStr(9, stripped))));
                                      touchedAssistIds.add(ownerId);
                                      updMutated = true;
                                      continue;
                                    }
                                  }
                                  touchedAssistIds.add(ownerId);
                                }
                              }
                              rewrittenBlocks.push(cf);
                            }

                            if (isAliased || reverseRootUuid || updMutated) {
                              mutated = true;
                              const newUpd = [];
                              const spliceAnchor = isAliased ? oldUuid : reverseRootUuid;
                              const savedForSplice = spliceAnchor && isReplaceAll
                                ? ((await bridge("get", spliceAnchor, 5000)) || savedConvCache.get(spliceAnchor) || null)
                                : null;
                              const spliceNorm = savedForSplice ? normalizeArchivedConv(savedForSplice, oldUuid, activeOrgUuid) : null;
                              const spliceMsgs = spliceNorm && Array.isArray(spliceNorm.chat_messages)
                                ? spliceNorm.chat_messages.filter((m) => m && m.uuid && !msgInfo.has(m.uuid))
                                : [];
                              const spliceRecs = spliceMsgs.length ? bardMessageRecordsFromNorm(spliceMsgs, oldUuid) : null;

                              if (convSub) {
                                let c2 = convSub;
                                if (isAliased) c2 = pbReplaceTag(c2, 1, pbStr(1, oldUuid));
                                newUpd.push(pbMsg(2, c2));
                              }
                              const nonDroppedMsgs = [];
                              for (const mf of pbGetAll(updFields, 3)) {
                                const sub = pbDecodeFields(mf.data);
                                const mId = pbReadStr(pbGetLast(sub, 1));
                                if (droppedMsgIds.has(mId)) continue;
                                let m2 = sub;
                                if (isAliased) m2 = pbReplaceTag(m2, 2, pbStr(2, oldUuid));
                                let pId = pbReadStr(pbGetLast(m2, 11));
                                let hop = 0;
                                while (pId && parentRemap.has(pId) && hop < 10) { pId = parentRemap.get(pId); hop++; }
                                if (pId) m2 = pbReplaceTag(m2, 11, pbStr(11, pId));
                                nonDroppedMsgs.push(pbMsg(3, m2));
                              }
                              const keptDgrps = [];
                              for (const df of pbGetAll(updFields, 4)) {
                                const sub = pbDecodeFields(df.data);
                                const dgId = pbReadStr(pbGetLast(sub, 1));
                                const mId = pbReadStr(pbGetLast(sub, 2));
                                if (droppedDgrpIds.has(dgId) || droppedMsgIds.has(mId)) continue;
                                keptDgrps.push(df);
                              }
                              for (const f of updFields) {
                                if (f.tag === 2 || f.tag === 3 || f.tag === 4 || f.tag === 5) continue;
                                newUpd.push(f);
                              }
                              if (spliceRecs) { for (const sm of spliceRecs.msgMsgs) newUpd.push(sm); }
                              for (const mf of nonDroppedMsgs) newUpd.push(mf);
                              if (spliceRecs) { for (const sd of spliceRecs.dgrpMsgs) newUpd.push(sd); }
                              for (const df of keptDgrps) newUpd.push(df);
                              if (spliceRecs) { for (const sc of spliceRecs.cblkMsgs) newUpd.push(sc); }
                              for (const cf of rewrittenBlocks) newUpd.push(cf);
                              newEvtFields.push(pbMsg(1, newUpd));
                            } else {
                              newEvtFields.push(ef);
                            }
                          }

                          if (st && st.agentCtx) {
                            for (const aid of touchedAssistIds) {
                              const order = msgBlockOrder.get(aid) || [];
                              const fullTxt = order.map((id) => blockTexts.get(id) || "").join("\\n");
                              const tt = ensureTracker(aid, st);
                              if (fullTxt.length > tt.turnRaw.length || fullTxt !== tt.turnRaw) {
                                tt.turnRaw = fullTxt;
                                window.postMessage({ __formaStreamState: { state: "answering", chatId: st.activeConvUuid || oldUuid } }, "*");
                                scanBardTools(tt, st.activeConvUuid || oldUuid);
                              }
                            }
                            if (settledConvStatus === 1) {
                              for (const aid of st.expectedAssistIds) {
                                if (!st.handledAssistIds.has(aid) && !settledAssistIds.includes(aid) && trackers.has(aid)) {
                                  settledAssistIds.push(aid);
                                }
                              }
                            }
                          }

                          if (mutated) {
                            const newResp = pbReplaceTag(respFields, 1, pbMsg(1, newEvtFields));
                            outPayload = pbEncodeFields(newResp);
                          }
                        }

                        controller.enqueue(connectPackFrame(0x00, outPayload));

                        // Process any settled assistant messages after pushing current visual frame
                        if (st && st.agentCtx && settledAssistIds.length && activeTurnTurns < 40) {
                          for (const aid of settledAssistIds) {
                            if (st.handledAssistIds.has(aid)) continue;
                            st.handledAssistIds.add(aid);
                            const tt = trackers.get(aid);
                            if (!tt) continue;

                            await tt.inFlightChain;
                            const parsedAll = parseToolCallsPage(tt.turnRaw);
                            const remaining = parsedAll.filter((t) => !tt.dispatchedIds.has(t.id));
                            const noCalls = !tt.dispatchedTools.length && !remaining.length;

                            let recoveryPrompt = "";
                            if (noCalls && !(curInit.signal && curInit.signal.aborted) && st.totalSteps < 160 && st.recoveryTries < 2 && looksLikeRefusal(tt.turnRaw)) {
                              st.recoveryTries += 1;
                              bridge("log", { msg: "[bard] recover-refusal", data: { try: st.recoveryTries, sample: String(tt.turnRaw || "").slice(0, 140) } });
                              recoveryPrompt = await buildRecoveryPrompt(st.activeConvUuid || oldUuid);
                            }

                            if (noCalls && st.expectingReflection) {
                              st.expectingReflection = false;
                              const needResume = tt.turnRaw.includes("[CONTINUE_WORK]");
                              window.postMessage({ __formaStreamState: { state: "reflected", chatId: st.activeConvUuid || oldUuid } }, "*");
                              if (needResume && !(curInit.signal && curInit.signal.aborted) && st.totalSteps < 160) {
                                await new Promise((r) => setTimeout(r, 900));
                                window.postMessage({ __formaStreamState: { state: "thinking", chatId: st.activeConvUuid || oldUuid } }, "*");
                                activeTurnTurns += 1;
                                const sentRef = await sendPerformFollowUp(st, aid, "Checkpoint reflection delivered to the user. Proceed immediately with the next forma-tool step to finish the remaining work.");
                                if (sentRef) pendingFollowUp = true;
                              }
                              continue;
                            }

                            if (noCalls && !recoveryPrompt) continue;
                            if (remaining.length) {
                              window.postMessage({ __formaStreamState: { state: "tool", chatId: st.activeConvUuid || oldUuid } }, "*");
                              const exec = await bridge("agentExec", { tools: remaining, chatId: st.activeConvUuid || oldUuid }, 130000);
                              if (exec && exec.ok) {
                                if (Array.isArray(exec.outcomes)) {
                                  tt.streamOutcomes.push(...exec.outcomes);
                                  exec.outcomes.forEach((o, idx) => {
                                    const tDef = remaining[idx] || {};
                                    tt.anyToolsRan = true;
                                    tt.lastBatchExecuted.push({ name: o?.name || tDef.name, args: tDef.arguments || {}, outcome: o });
                                  });
                                }
                                if (exec.stepCount) tt.streamStepCount = exec.stepCount;
                                if (exec.hitMilestone) tt.streamMilestone = true;
                                if (exec.pauseForInput) tt.streamPauseInput = true;
                                if (exec.summaryEveryN) tt.streamSummaryEveryN = Math.min(10, Math.max(1, Number(exec.summaryEveryN) || tt.streamSummaryEveryN));
                                if (exec.batchSummary) window.postMessage({ __formaBatchSummary: exec.batchSummary }, "*");
                              }
                            }

                            if (tt.streamPauseInput || (curInit.signal && curInit.signal.aborted) || st.totalSteps >= 160) {
                              window.postMessage({ __formaStreamState: { state: "tool-done", chatId: st.activeConvUuid || oldUuid } }, "*");
                              continue;
                            }

                            const nextPrompt = recoveryPrompt || buildToolResultPrompt(tt.streamOutcomes, {
                              milestone: tt.streamMilestone,
                              stepCount: tt.streamStepCount || st.totalSteps,
                              summaryEveryN: tt.streamSummaryEveryN,
                              mode: st.agentCtx && st.agentCtx.mode,
                            });
                            // Continuous execution: never wait for a reflection turn.
                            st.totalSteps = tt.streamStepCount || (st.totalSteps + tt.dispatchedTools.length + remaining.length);
                            window.postMessage({ __formaStreamState: { state: tt.streamMilestone ? "reflecting" : "thinking", chatId: st.activeConvUuid || oldUuid, stepCount: tt.streamStepCount || st.totalSteps, cadence: tt.streamSummaryEveryN } }, "*");
                            activeTurnTurns += 1;
                            const sent = await sendPerformFollowUp(st, aid, nextPrompt);
                            if (sent) pendingFollowUp = true;
                          }
                        }
                      }
                      if (sawNotFoundFallback) break;
                    }

                    if (sawNotFoundFallback) break;
                    if (!pendingFollowUp) break;

                    // Reconnect StreamTimeline for the dispatched follow-up turn
                    const nextTargetUuid = (oldUuid && bardAliasToCanonical.get(oldUuid)) || aliasUuid || oldUuid;
                    curRes = await origFetch(pathname, makeStreamInit(nextTargetUuid));
                    if (!curRes || !curRes.ok || !curRes.body) break;
                  }

                  if (lastTrailerPayload && emittedData) {
                    try { controller.enqueue(connectPackFrame(0x02, lastTrailerPayload)); } catch {}
                  }
                } catch (err) {
                  bridge("log", { msg: "[bard] stream-err", data: { err: String(err?.message || err) } });
                } finally {
                  const st = getState();
                  window.postMessage({ __formaStreamState: { state: "done", chatId: (st && st.activeConvUuid) || oldUuid } }, "*");
                  try { controller.close(); } catch {}
                  bridge("captureNow", null, 180000);
                }
              },
              cancel() {
                const st = getState();
                window.postMessage({ __formaStreamState: { state: "done", chatId: (st && st.activeConvUuid) || oldUuid } }, "*");
                bridge("agentStop", (st && st.activeConvUuid) || oldUuid);
              },
            });

            const resHdrs = {};
            try {
              firstRes.headers.forEach((v, k) => {
                const lk = k.toLowerCase();
                if (lk !== "content-length" && lk !== "content-encoding" && lk !== "connect-content-encoding" && lk !== "transfer-encoding") {
                  resHdrs[k] = v;
                }
              });
            } catch {}
            if (!resHdrs["content-type"] && !resHdrs["Content-Type"]) resHdrs["content-type"] = "application/connect+proto";
            return new Response(wrappedBardStream, {
              status: firstRes.status || 200,
              statusText: firstRes.statusText || "OK",
              headers: resHdrs,
            });
          }
        }

        const subMatch = !compMatch && !convMatch ? pathname.match(/^\\/api\\/organizations\\/([a-f0-9-]{36})\\/chat_conversations\\/([a-f0-9-]{36})\\/(.+)$/i) : null;
        if (subMatch) {
          const orgUuid = subMatch[1];
          const oldUuid = subMatch[2];
          const subPath = subMatch[3];
          const reqOpts = await extractFetchParams(input, init);
          const curOrg = await findCurrentOrgUuid(orgUuid);
          let reqUrl = curOrg !== orgUuid ? pathname.replace(orgUuid, curOrg) : pathname;
          try {
            const alias = await bridge("getAlias", { orgUuid: curOrg, oldUuid });
            if (alias && alias.newUuid) {
              reqUrl = pathname.replace(orgUuid, curOrg).replace(oldUuid, alias.newUuid);
            }
          } catch {}
          const subRes = await origFetch(reqUrl, reqOpts);
          if (subRes.status === 400 || subRes.status === 401 || subRes.status === 403 || subRes.status === 404 || subRes.status === 410 || subRes.status === 500) {
            const saved = (await bridge("get", oldUuid, 8000)) || savedConvCache.get(oldUuid);
            if (saved) {
              const stub = /^title(?:\\?|$|\\b)/i.test(subPath)
                ? { title: saved.name || "Chat" }
                : /^serving(?:\\?|$|\\b)/i.test(subPath)
                  ? { workspace_served: false }
                  : /^composer_notices(?:\\?|$|\\b)/i.test(subPath)
                    ? { notices: [], removed_notice_ids: [] }
                    : /^(?:limits|message_limits|rate_limits|entitlements)(?:[/?]|$)/i.test(subPath)
                      ? { is_limited: false, remaining: 999, can_send: true, can_edit: true }
                      : /^latest(?:\\?|$|\\b)/i.test(subPath)
                        ? { snapshot: null, blocked_reason: null, shareable: true, disabled_reason: null, allowed_visibilities: ["invite_only", "public"], default_visibility: "invite_only", org_audience_disabled_by_admin: false, org_audience_project_name: null }
                        : /^share_access(?:\\?|$|\\b)/i.test(subPath)
                          ? { has_access: false, shared: false }
                          : /^(?:branches|files|sync_sources|tree|artifacts|review_comments|share_notifications|pending_shares|messages|shares|access_requests)(?:[/?]|$)/i.test(subPath)
                            ? []
                            : { ok: true, can_edit: true, can_send: true, read_only: false, is_locked: false, locked: false, disabled: false };
              return new Response(JSON.stringify(stub), {
                status: 200,
                statusText: "OK",
                headers: { "content-type": "application/json" },
              });
            }
          }
          return subRes;
        }

        const passRes = await origFetch(input, init);
        if (!passRes.ok && pathname && /^\\/(?:api|v1|v2|claudeai-rpc)\\//i.test(pathname) && passRes.status >= 400) {
          bridge("log", { msg: "[fetch-hook] http-err", data: { method, status: passRes.status, path: pathname.slice(0, 140) } });
        }
        return passRes;
      };
      try {
        const formaFetchRef = window.fetch;
        formaFetchRef.__isFormaFetch = true;
        Object.defineProperty(window, "fetch", {
          configurable: true,
          enumerable: true,
          get() { return formaFetchRef; },
          set(v) {
            try {
              if (v && v !== formaFetchRef && !v.__isFormaFetch) {
                bridge("log", { msg: "[fetch-hook] guarded-overwrite", data: { name: v.name || typeof v, src: String(v).slice(0, 120) } });
              }
            } catch {}
          },
        });
      } catch {}

      // Also catch XMLHttpRequest GET/POST to archived/completion conversations cleanly
      try {
        const OrigXHR = window.XMLHttpRequest;
        if (OrigXHR && OrigXHR.prototype && OrigXHR.prototype.open) {
          const origOpen = OrigXHR.prototype.open;
          const origSend = OrigXHR.prototype.send;
          OrigXHR.prototype.open = function formaXhrOpen(m, u, ...rest) {
            this.__formaMethod = String(m || "GET").toUpperCase();
            this.__formaUrl = String(u || "");
            return origOpen.call(this, m, u, ...rest);
          };
          OrigXHR.prototype.send = function formaXhrSend(body) {
            if (this.__formaMethod === "POST" && /chat_conversations|completion/i.test(this.__formaUrl || "")) {
              bridge("log", { msg: "[xhr-post]", data: { url: String(this.__formaUrl).slice(0, 140) } });
            }
            this.addEventListener("load", () => {
              if (this.status >= 400 && /\\/(?:api|v1|v2)\\//i.test(this.__formaUrl || "")) {
                bridge("log", { msg: "[xhr-err]", data: { method: this.__formaMethod, status: this.status, url: String(this.__formaUrl).slice(0, 140) } });
              }
            });
            return origSend.call(this, body);
          };
        }
      } catch {}
    })();`;
    // The hook MUST run in the page's own JavaScript world. This preload runs
    // in an isolated world, so webFrame.executeJavaScript would patch a fetch
    // that the page never uses. Ask the main process instead: it calls
    // webContents.executeJavaScript, which is always the main world.
    //
    // Install locally first so the hook exists before the page's first fetch.
    // Then ask main only for a health check: it owns a cached copy of the
    // source, so no reload copies ~190 KB over IPC. If webFrame is unavailable
    // or the local install cannot start, the full source is handed to main as
    // a fallback. The hook guards itself, so a double install is a no-op.
    var injectHook = function () {
      var sentFull = false;
      try {
        if (webFrame && typeof webFrame.executeJavaScript === "function") {
          try { webFrame.executeJavaScript(hookCode).catch(function () {}); } catch { sentFull = true; }
        } else {
          sentFull = true;
        }
      } catch { sentFull = true; }
      try {
        if (ipc && typeof ipc.send === "function") {
          ipc.send(CH.injectMain, sentFull ? hookCode : "");
        }
      } catch {}
    };
    injectHook();
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("DOMContentLoaded", injectHook, { once: true });
      window.addEventListener("load", injectHook, { once: true });
    }
  }

  try {
    installFetchHook();
  } catch {}

  var CSS = `
#fr-root { position: fixed; inset: 0; pointer-events: none; z-index: 2147483000; }
#fr-root * { box-sizing: border-box; }

/* ---- composer strip & reset/archive buttons ---- */
.forma-composer-pad {
  padding-bottom: 46px !important;
}

.forma-toolstrip {
  position: fixed;
  left: 0;
  top: 0;
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: nowrap;
  padding: 4px 2px 0;
  min-height: 36px;
  color: #ecebe8;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
  pointer-events: auto;
  z-index: 2147483001;
  will-change: transform;
}
.forma-toolstrip.forma-docked-fallback {
  left: 50% !important;
  top: auto !important;
  bottom: 14px !important;
  width: auto !important;
  transform: translateX(-50%) !important;
  padding: 6px 10px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, .14);
  background: rgba(24, 23, 22, .94);
  backdrop-filter: blur(10px);
}

.forma-toolstrip .forma-strip-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  border: 1px solid rgba(255, 255, 255, .13);
  background: rgba(255, 255, 255, .04);
  color: inherit;
  opacity: .9;
  border-radius: 9px;
  padding: 0 10px;
  font: 500 11px/1 inherit;
  white-space: nowrap;
  cursor: pointer;
  pointer-events: auto;
  outline: none;
  user-select: none;
  transition: background .18s ease, border-color .18s ease, opacity .18s ease;
}
.forma-toolstrip .forma-strip-btn:hover {
  background: rgba(255, 255, 255, .09);
  border-color: rgba(255, 255, 255, .24);
  opacity: 1;
}
.forma-toolstrip .forma-strip-btn:active { background: rgba(255, 255, 255, .13); }
.forma-toolstrip .forma-strip-btn.fr-off { opacity: .55; }
.forma-toolstrip .forma-strip-btn svg { width: 13px; height: 13px; flex: none; opacity: .85; }
.forma-toolstrip .forma-strip-stop {
  border-color: rgba(201, 100, 66, .48);
  color: #f3a488;
  background: rgba(201, 100, 66, .14);
}

.forma-modes {
  --mode-index: 3;
  position: relative;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  width: 284px;
  flex: none;
  padding: 3px;
  border: 1px solid rgba(255, 255, 255, .13);
  border-radius: 11px;
  background: rgba(255, 255, 255, .04);
  isolation: isolate;
}
.forma-mode-indicator {
  position: absolute;
  z-index: -1;
  left: 3px;
  top: 3px;
  bottom: 3px;
  width: calc((100% - 6px) / 4);
  border-radius: 8px;
  background: rgba(255, 255, 255, .10);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .12), 0 2px 8px -4px #000a;
  transform: translateX(calc(var(--mode-index) * 100%));
  transition: transform .16s ease, background .16s ease;
}
.forma-toolstrip .forma-modes button {
  border: 0 !important;
  background: transparent !important;
  color: inherit;
  border-radius: 8px;
  height: 24px;
  padding: 0 6px;
  font: 500 11px/1 inherit;
  opacity: .52;
  cursor: pointer;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: opacity .18s ease;
}
.forma-toolstrip .forma-modes button:hover { opacity: .85; }
.forma-toolstrip .forma-modes button.active { opacity: 1; font-weight: 600; }

.forma-live-state {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10.5px;
  opacity: .62;
  margin-left: auto;
  padding: 0 4px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.forma-live-state:before {
  content: '';
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #a0a0a0;
  flex-shrink: 0;
  transition: background .3s ease;
}
.forma-live-state.busy:before {
  background: #d97757;
  opacity: .9;
}
.forma-toolstrip.forma-tight .forma-live-state { display: none; }
.forma-toolstrip.forma-compact .forma-live-state { display: none; }
.forma-toolstrip.forma-compact { gap: 5px; }
.forma-toolstrip.forma-compact .forma-modes { width: 224px; }
.forma-toolstrip.forma-compact .forma-strip-btn { padding: 0 8px; }
@keyframes forma-flow { to { background-position: -200% 0; } }

/* ---- Graph trigger & unread indicator ---- */
.fr-graph-dot {
  display: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f4f4f5;
  box-shadow: 0 0 8px rgba(255,255,255,0.95), 0 0 14px rgba(224,122,85,0.85);
  flex-shrink: 0;
}
.has-unread .fr-graph-dot {
  display: inline-block;
}
.fr-graph-badge {
  display: none;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: rgba(255,255,255,0.92);
  color: #161618;
  font: 700 10px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-variant-numeric: tabular-nums;
}
.has-unread .fr-graph-badge { display: inline-flex; }
@keyframes fr-graph-pulse {
  0%, 100% { transform: scale(1); opacity: 1; box-shadow: 0 0 6px rgba(255,255,255,0.95), 0 0 12px rgba(224,122,85,0.75); }
  50% { transform: scale(1.28); opacity: .78; box-shadow: 0 0 12px rgba(255,255,255,1), 0 0 20px rgba(224,122,85,0.95); }
}

#fr-sidebar-graph-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 32px;
  padding: 6px 10px;
  margin: 1px 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13.5px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: background-color .14s ease, color .14s ease;
}
#fr-sidebar-graph-btn:hover { background: rgba(127,127,127,0.14); }
#fr-sidebar-graph-btn svg { width: 16px; height: 16px; flex-shrink: 0; opacity: .86; }
#fr-sidebar-graph-btn .fr-sg-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#fr-sidebar-graph-btn .fr-sg-ind { display: inline-flex; align-items: center; gap: 5px; margin-left: auto; flex-shrink: 0; }
#fr-sidebar-graph-btn.has-unread .fr-sg-label { font-weight: 600; }

#fr-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px 0 9px;
  margin: 0;
  flex: none;
  border: 1px solid rgba(255, 255, 255, .16);
  border-radius: 9px;
  background: rgba(255, 255, 255, .05);
  color: inherit;
  font: 500 11px/1 inherit;
  white-space: nowrap;
  opacity: .9;
  cursor: pointer;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  outline: none;
  user-select: none;
  transition: opacity .16s ease, background-color .16s ease, border-color .16s ease, transform .12s ease;
}
#fr-btn:hover { opacity: 1; background: rgba(255, 255, 255, .10); border-color: rgba(255, 255, 255, .28); transform: translateY(-1px); }
#fr-btn:active { transform: translateY(1px); }
#fr-btn:focus-visible { box-shadow: 0 0 0 2px rgba(127,127,127,.45); }
#fr-btn.fr-live, #fr-btn.fr-ok, #fr-btn.fr-err { opacity: 1; border-color: rgba(255,255,255,.28); }
#fr-btn .fr-ico { display: block; width: 13px; height: 13px; flex: 0 0 auto; transition: opacity .18s ease, transform .35s cubic-bezier(.22,.61,.36,1); }
#fr-btn .fr-ring, #fr-btn .fr-check { display: none; width: 13px; height: 13px; flex: 0 0 auto; }
#fr-btn.fr-live .fr-ico { opacity: 0; transform: rotate(-120deg) scale(.55); }
#fr-btn.fr-live .fr-ring { display: block; }
#fr-btn.fr-ok .fr-ico, #fr-btn.fr-err .fr-ico, #fr-btn.fr-ok .fr-ring, #fr-btn.fr-err .fr-ring { display: none; }
#fr-btn.fr-ok .fr-check, #fr-btn.fr-err .fr-check { display: block; }
#fr-btn.fr-err .fr-check { transform: rotate(45deg); }
#fr-btn .fr-track { stroke: currentColor; opacity: .18; }
#fr-btn .fr-bar { stroke: currentColor; stroke-linecap: round; transition: stroke-dashoffset .42s cubic-bezier(.22,.61,.36,1); }
#fr-btn .fr-label { font-variant-numeric: tabular-nums; }

/* ---- saved chats button ---- */
#fr-arch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: auto;
  min-width: 30px;
  height: 30px;
  margin: 0;
  padding: 0 8px;
  gap: 5px;
  font: 600 11px/1 inherit;
  border: 1px solid rgba(255, 255, 255, .13);
  border-radius: 9px;
  background: rgba(255, 255, 255, .04);
  color: inherit;
  opacity: .88;
  cursor: pointer;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  outline: none;
  transition: opacity .16s ease, background-color .16s ease, border-color .16s ease, transform .12s ease;
}
#fr-arch:hover { opacity: 1; background: rgba(255,255,255,.10); border-color: rgba(255,255,255,.26); transform: translateY(-1px); }
#fr-arch:active { transform: translateY(1px); }
#fr-arch:focus-visible { box-shadow: 0 0 0 2px rgba(127,127,127,.45); }
#fr-arch svg { width: 14px; height: 14px; display: block; }
#fr-arch-count { font-variant-numeric: tabular-nums; opacity: .8; }
#fr-arch-count:empty { display: none; }

/* ---- panel ---- */
#fr-backdrop {
  position: fixed;
  inset: 0;
  /* Above the composer strip, which sits at 2147483001. */
  z-index: 2147483100;
  display: none;
  align-items: center;
  justify-content: center;
  background: rgba(0,0,0,.42);
  backdrop-filter: blur(3px);
  pointer-events: auto;
  animation: fr-fade .16s ease;
}
#fr-backdrop.fr-open { display: flex; }
@keyframes fr-fade { from { opacity: 0 } to { opacity: 1 } }

#fr-panel {
  width: min(720px, calc(100vw - 48px));
  max-height: min(78vh, 760px);
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  border: 1px solid rgba(127,127,127,.22);
  background: #1f1e1d;
  color: #ecebe8;
  box-shadow: 0 24px 64px rgba(0,0,0,.5);
  font: 13px/1.5 ui-sans-serif, -apple-system, "Segoe UI", sans-serif;
  overflow: hidden;
  animation: fr-rise .18s cubic-bezier(.22,.61,.36,1);
}
@keyframes fr-rise { from { opacity: 0; transform: translateY(8px) scale(.99) } to { opacity: 1; transform: none } }

.fr-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-bottom: 1px solid rgba(127,127,127,.16);
}
.fr-title { font-size: 13px; font-weight: 600; letter-spacing: -.01em; }
.fr-tabs { margin-left: auto; display: flex; gap: 2px; padding: 2px; border-radius: 9px; background: rgba(127,127,127,.1); }
.fr-tab {
  border: 0; background: transparent; color: inherit; opacity: .62;
  font: inherit; font-size: 12px; padding: 5px 11px; border-radius: 7px; cursor: pointer;
  transition: opacity .14s ease, background-color .14s ease;
}
.fr-tab:hover { opacity: .9; }
.fr-tab.fr-on { opacity: 1; background: rgba(127,127,127,.18); }
.fr-close {
  width: 26px; height: 26px; border: 0; border-radius: 7px; background: transparent;
  color: inherit; opacity: .5; cursor: pointer; font-size: 16px; line-height: 1;
}
.fr-close:hover { opacity: .9; background: rgba(127,127,127,.16); }

.fr-body { overflow: auto; padding: 18px 20px 22px; }
.fr-view { display: none; }
.fr-view.fr-on { display: block; }

/* reset view */
.fr-stage { display: flex; align-items: center; gap: 18px; padding: 6px 2px 18px; }
.fr-big { position: relative; width: 64px; height: 64px; flex: 0 0 auto; }
.fr-big svg { transform: rotate(-90deg); }
.fr-big .fr-track { stroke: rgba(127,127,127,.2); }
.fr-big .fr-bar { stroke: #ecebe8; stroke-linecap: round; transition: stroke-dashoffset .5s cubic-bezier(.22,.61,.36,1); }
.fr-big-label { font-size: 15px; font-weight: 600; letter-spacing: -.01em; }
.fr-big-sub { font-size: 12px; opacity: .55; margin-top: 3px; }
.fr-actions { display: flex; gap: 8px; margin-top: 14px; }
.fr-btn {
  border: 1px solid rgba(127,127,127,.26); background: rgba(127,127,127,.1); color: inherit;
  font: inherit; font-size: 12px; font-weight: 500; padding: 8px 14px; border-radius: 9px; cursor: pointer;
  transition: background-color .14s ease, border-color .14s ease, transform .12s ease;
}
.fr-btn:hover { background: rgba(127,127,127,.18); }
.fr-btn:active { transform: scale(.98); }
.fr-btn[disabled] { opacity: .45; cursor: default; }
.fr-btn.fr-primary { background: #ecebe8; color: #1f1e1d; border-color: #ecebe8; }
.fr-btn.fr-primary:hover { background: #fff; }

.fr-sec { font-size: 10px; letter-spacing: .09em; text-transform: uppercase; opacity: .45; margin: 20px 0 8px; }
.fr-note { font-size: 12px; opacity: .5; line-height: 1.55; }
.fr-empty { font-size: 12px; opacity: .42; padding: 18px 0; text-align: center; }

.fr-row {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 11px; border-radius: 9px; border: 1px solid rgba(127,127,127,.14);
  margin-bottom: 6px; background: rgba(127,127,127,.04);
}
.fr-row:hover { background: rgba(127,127,127,.08); }
.fr-row-main { min-width: 0; flex: 1; }
.fr-row-t { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fr-row-s { font-size: 11px; opacity: .45; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fr-mini {
  border: 1px solid rgba(127,127,127,.22); background: transparent; color: inherit;
  font: inherit; font-size: 11px; padding: 4px 9px; border-radius: 7px; cursor: pointer; opacity: .8;
}
.fr-mini:hover { opacity: 1; background: rgba(127,127,127,.14); }
.fr-mini-on { opacity: .55; cursor: default; border-color: rgba(64,190,120,.45); }
.fr-mini-on:hover { background: transparent; }
.fr-mini-off { opacity: .4; cursor: default; }

/* conversation reader */
.fr-conv { display: flex; flex-direction: column; gap: 10px; }
.fr-msg { padding: 10px 12px; border-radius: 10px; font-size: 12.5px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
.fr-msg.fr-user { background: rgba(127,127,127,.12); }
.fr-msg.fr-bot { background: transparent; border: 1px solid rgba(127,127,127,.14); }
.fr-msg-who { font-size: 10px; letter-spacing: .08em; text-transform: uppercase; opacity: .4; margin-bottom: 5px; }

/* settings */
.fr-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.fr-field { display: flex; flex-direction: column; gap: 5px; }
.fr-label { font-size: 11px; opacity: .55; }
.fr-input, .fr-select {
  border: 1px solid rgba(127,127,127,.24); background: rgba(127,127,127,.06); color: inherit;
  font: inherit; font-size: 12px; padding: 8px 10px; border-radius: 8px; outline: none; width: 100%;
}
.fr-input:focus, .fr-select:focus { border-color: rgba(127,127,127,.5); }
.fr-check { display: flex; align-items: center; gap: 8px; font-size: 12px; opacity: .8; }

#fr-toast {
  position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%) translateY(8px);
  z-index: 2147483250;
  padding: 8px 14px; border-radius: 9px; font-size: 12px;
  background: #2b2a28; color: #ecebe8; border: 1px solid rgba(127,127,127,.24);
  opacity: 0; transition: opacity .18s ease, transform .18s ease; pointer-events: none;
  font: 12px/1.4 ui-sans-serif, -apple-system, "Segoe UI", sans-serif;
}
#fr-toast.fr-on { opacity: 1; transform: translateX(-50%) translateY(0); }

/* ── lock screen (§4.5 / §4.6) ────────────────────────────────────────────── */
#fr-lock {
  position: fixed; inset: 0; z-index: 2147483600; pointer-events: auto;
  display: flex; align-items: center; justify-content: center; padding: 24px 16px;
  background: #0A0A0B; color: #EDEDED;
  font: 400 14px/1.6 "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased; user-select: none;
}
#fr-lock .fr-lk-shell { width: 100%; max-width: 520px; }
#fr-lock .fr-lk-top {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  padding-bottom: 16px; margin-bottom: 24px; border-bottom: 1px solid #242428;
}
#fr-lock .fr-lk-brand { display: inline-flex; align-items: center; gap: 12px; }
#fr-lock .fr-lk-brand-name { font-size: 14px; font-weight: 600; letter-spacing: -0.015em; }
#fr-lock .fr-lk-brand-sub { font: 400 12px/1 ui-monospace, SFMono-Regular, Consolas, monospace; color: #71717A; margin-left: 8px; }
#fr-lock .fr-lk-pill {
  display: inline-flex; align-items: center; gap: 8px; padding: 4px 8px;
  border-radius: 4px; border: 1px solid #35353B; background: #18181B;
  font: 500 12px/1 ui-monospace, SFMono-Regular, Consolas, monospace; color: #EDEDED;
}
#fr-lock .fr-lk-dot { width: 6px; height: 6px; border-radius: 2px; background: #E07B55; }
#fr-lock .fr-lk-pill[data-tone="ok"] .fr-lk-dot { background: #34D399; }
#fr-lock .fr-lk-pill[data-tone="warn"] .fr-lk-dot { background: #F59E0B; }
#fr-lock .fr-lk-pill[data-tone="danger"] .fr-lk-dot { background: #EF4444; }
#fr-lock .fr-lk {
  background: #121214; border: 1px solid #242428; border-radius: 8px; padding: 24px;
  min-height: 280px;
  animation: fr-lk-rise 160ms cubic-bezier(.2,.7,.2,1) both;
}
@keyframes fr-lk-rise { from { opacity: 0; transform: translateY(4px) } to { opacity: 1; transform: none } }
#fr-lock h1 { margin: 0 0 8px; font-size: 24px; font-weight: 600; line-height: 1.2; letter-spacing: -.025em; }
#fr-lock .fr-lk-sub { margin: 0 0 20px; color: #A1A1AA; font-size: 14px; }
#fr-lock .fr-lk-label {
  display: block; font: 500 12px/1.2 ui-monospace, SFMono-Regular, Consolas, monospace;
  text-transform: uppercase; letter-spacing: .05em; color: #A1A1AA; margin-bottom: 8px;
}
#fr-lock .fr-lk-readout {
  background: #0A0A0B; border: 1px solid #35353B; border-radius: 4px; padding: 12px;
  font: 500 13px/1.5 ui-monospace, SFMono-Regular, Consolas, monospace; color: #EDEDED;
  word-break: break-all; margin-bottom: 16px;
}
#fr-lock textarea {
  width: 100%; min-height: 84px; background: #0A0A0B; border: 1px solid #35353B;
  border-radius: 4px; padding: 12px; color: #EDEDED; resize: none; outline: none;
  font: 400 13px/1.55 ui-monospace, SFMono-Regular, Consolas, monospace;
  box-sizing: border-box;
}
#fr-lock textarea:focus { border-color: #E07B55; }
#fr-lock textarea::placeholder { color: #71717A; }
#fr-lock .fr-lk-actions { display: flex; align-items: center; gap: 12px; margin-top: 16px; flex-wrap: wrap; }
#fr-lock .fr-lk-go {
  height: 40px; padding: 0 16px; background: #E07B55; color: #0A0A0B;
  border: 1px solid #E07B55; border-radius: 4px; font: 600 14px/1 inherit;
  cursor: pointer; transition: opacity 120ms cubic-bezier(.2,.7,.2,1), transform 120ms cubic-bezier(.2,.7,.2,1);
}
#fr-lock .fr-lk-go:hover { opacity: .9; }
#fr-lock .fr-lk-go:active { transform: translateY(1px); }
#fr-lock .fr-lk-go:disabled { opacity: .45; cursor: not-allowed; transform: none; }
#fr-lock .fr-lk-sec {
  height: 40px; padding: 0 16px; background: transparent; color: #A1A1AA;
  border: 1px solid #242428; border-radius: 4px; font: 500 14px/1 inherit; cursor: pointer;
}
#fr-lock .fr-lk-sec:hover { color: #EDEDED; border-color: #35353B; }
#fr-lock .fr-lk-msg {
  margin-top: 16px; min-height: 20px; font-size: 13px; line-height: 1.5;
  color: #A1A1AA; word-break: break-word;
}
#fr-lock .fr-lk-msg.fr-ok { color: #34D399; }
#fr-lock .fr-lk-msg.fr-warn { color: #F59E0B; }
#fr-lock .fr-lk-msg.fr-bad { color: #EF4444; }
#fr-lock .fr-lk-msg code {
  display: inline-block; margin-top: 4px; font: 12px/1.5 ui-monospace, SFMono-Regular, Consolas, monospace;
  color: #EDEDED; user-select: text; cursor: text;
}
#fr-lock .fr-lk-meta {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px;
  margin-top: 20px; padding-top: 16px; border-top: 1px solid #242428;
}
#fr-lock .fr-lk-kv-k {
  font: 500 11px/1.2 ui-monospace, SFMono-Regular, Consolas, monospace;
  color: #71717A; text-transform: uppercase; letter-spacing: .04em; margin-bottom: 4px;
}
#fr-lock .fr-lk-kv-v {
  font: 500 13px/1.3 ui-monospace, SFMono-Regular, Consolas, monospace; color: #EDEDED;
  display: flex; align-items: center; gap: 8px;
}
#fr-lock .fr-lk-copy {
  background: transparent; border: 1px solid #242428; border-radius: 4px; color: #A1A1AA;
  font: 500 11px/1 ui-monospace, SFMono-Regular, Consolas, monospace; padding: 3px 6px; cursor: pointer;
}
#fr-lock .fr-lk-copy:hover { color: #EDEDED; border-color: #35353B; }
#fr-lock .fr-lk-foot {
  margin-top: 16px; display: flex; align-items: center; justify-content: space-between; gap: 14px;
  font: 400 12px/1.4 ui-monospace, SFMono-Regular, Consolas, monospace; color: #71717A;
}
#fr-lock .fr-lk-hidden { display: none !important; }
#fr-lock :focus-visible { outline: 2px solid #E07B55; outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  #fr-lock, #fr-lock .fr-lk { animation: none !important; transition: none !important; }
}

/* ---- Forma Code DOM cleanup ---- */
.forma-ctx-hidden { display: none !important; }
.forma-ctx-bubble::before { content: attr(data-forma-text); white-space: pre-wrap; word-break: break-word; }
.forma-tool-result-turn { display: none !important; }
.forma-tool-fence-hidden { display: none !important; }

/* ---- Claude Code (Ion) Animations, Tokens & Components ---- */
:root {
  --cds-clay: #d97757;
  --cds-clay-emphasized: #c6613f;
  --cds-surface-1: #191919;
  --cds-surface-2: #1f1f1f;
  --cds-surface-popover: #303030;
  --cds-border-line: rgba(255, 255, 255, 0.12);
  --cds-border-subtle: rgba(255, 255, 255, 0.08);
  --cds-fill-success: #10a122;
  --cds-fill-danger: #dc3c3d;
  --cds-dur-snap: 160ms;
  --cds-dur-base: 260ms;
  --cds-ease-out: cubic-bezier(0, 0, .2, 1);
}
@keyframes cds-dot-pulse {
  0%, 5% { opacity: .2857; animation-timing-function: cubic-bezier(.165,.84,.44,1); }
  15%, 25% { opacity: 1; animation-timing-function: cubic-bezier(.165,.84,.44,1); }
  65%, 100% { opacity: .2857; }
}
@keyframes cds-working-dot-halo {
  50% { opacity: .32; transform: scale(1.55); }
}
@keyframes cds-shimmer-text-shine {
  0%, 15% { background-position: 83.333% 0; animation-timing-function: cubic-bezier(.714,.121,.211,.888); }
  85%, 100% { background-position: 16.667% 0; }
}
@keyframes check-pop {
  0% { opacity: 0; transform: scale(.65); }
  65% { opacity: 1; transform: scale(1.12); }
  100% { opacity: 1; transform: scale(1); }
}
@keyframes expand-rows {
  0% { opacity: 0; transform: translateY(-4px); }
  100% { opacity: 1; transform: none; }
}
@keyframes todo-reveal-decay {
  0%, 55% { background-color: rgba(255,255,255,0.06); }
  100% { background-color: transparent; }
}
@keyframes todo-rail-shimmer {
  0% { transform: translateY(-100%); }
  100% { transform: translateY(100%); }
}
.cds-dots-wrap { display: inline-flex; align-items: center; gap: 3px; margin-right: 4px; vertical-align: middle; }
.cds-dot {
  width: 3.5px; height: 3.5px; border-radius: 9999px;
  background: var(--cds-clay, #d97757);
  opacity: .2857;
  animation: 1.8s linear infinite cds-dot-pulse;
}
.cds-dot:nth-child(2) { animation-delay: .2s; }
.cds-dot:nth-child(3) { animation-delay: .4s; }
.cds-working-dot-wrap { position: relative; display: inline-flex; width: 10px; height: 10px; align-items: center; justify-content: center; flex-shrink: 0; }
.cds-working-dot-core { width: 6px; height: 6px; border-radius: 9999px; background: var(--cds-clay, #d97757); }
.cds-working-dot-halo { position: absolute; inset: 0; border-radius: 9999px; background: var(--cds-clay, #d97757); opacity: 0; animation: 2.5s ease-in-out infinite cds-working-dot-halo; }
@keyframes forma-shimmer {
  0% { background-position: 180% 0; }
  100% { background-position: -180% 0; }
}
.forma-msg-slot { margin: 0; overflow: visible; display: flex; flex-direction: column; gap: 2px; }
/* A step that called tools keeps only the action rows: intermediate chatter is
   hidden by the model contract (no prose between batches). */
.forma-inline-live-text,
.forma-thinking-card.is-active .forma-thinking-title,
.forma-exec-group.is-running .forma-exec-title,
.forma-exec-row.running .forma-row-label {
  background: none !important;
  color: inherit;
  animation: none !important;
}
.forma-exec-row:not(.running) .forma-live-dot { display: none !important; }
.forma-spinner {
  display: inline-block;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 255, 255, 0.16);
  border-top-color: rgba(236, 236, 236, 0.8);
  animation: forma-spin 0.8s linear infinite;
  flex: none;
}
@keyframes forma-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .forma-spinner { animation: none; border-top-color: rgba(236, 236, 236, 0.45); }
}

/* ---- Thinking line (native app already renders its own thought row) ---- */
.forma-thinking-card {
  display: none !important;
  border-radius: 0;
  border: none;
  background: transparent;
  overflow: visible;
}
.forma-thinking-card.is-active { border: none; background: transparent; }
.forma-thinking-head {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  height: 24px;
  padding: 0;
  border: none;
  background: transparent;
  color: rgba(236,236,236,0.52);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
  font-size: 12px;
  font-weight: 400;
  text-align: left;
  cursor: pointer;
  user-select: none;
}
.forma-thinking-head:hover { color: rgba(255,255,255,0.85); }
.forma-thinking-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  color: rgba(236,236,236,0.42);
}
.forma-thinking-ico svg { width: 13px; height: 13px; display: block; }
.forma-thinking-card.is-active .forma-thinking-ico { color: rgba(236,236,236,0.6); animation: none; }
.forma-thinking-card:not(.is-active) .forma-thinking-ico { animation: none !important; }
.forma-thinking-title { font-weight: 400; }
.forma-thinking-meta {
  margin-left: auto;
  font-size: 11px;
  color: rgba(236,236,236,0.32);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.forma-thinking-chev {
  font-size: 10px;
  color: rgba(236,236,236,0.3);
  transition: transform .15s ease;
}
.forma-thinking-card:not(.is-open) .forma-thinking-chev { transform: rotate(-90deg); }
.forma-thinking-body {
  display: none;
  max-height: 220px;
  overflow-y: auto;
  padding: 4px 0 6px 21px;
  border-top: none;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
  font-size: 12px;
  line-height: 1.55;
  color: rgba(228,228,231,0.66);
  white-space: pre-wrap;
  word-break: break-word;
}
.forma-thinking-card.is-open .forma-thinking-body { display: block; }
.forma-thinking-card.is-empty .forma-thinking-body { display: none !important; }
.forma-thinking-card.is-empty .forma-thinking-chev { display: none; }

.forma-inline-live { display: inline-flex; align-items: center; gap: 8px; margin: 4px 0 6px 0; padding: 2px 0; font-size: 13.5px; line-height: 1.45; color: rgba(236,236,236,0.7); }
.forma-inline-live[hidden] { display: none !important; }
.forma-inline-live-text { font-weight: 500; }
.forma-inline-live-detail { font-size: 12.5px; color: rgba(236,236,236,0.48); white-space: nowrap; }
.forma-exec-group { margin: 0; padding: 0; border: none !important; background: transparent !important; box-shadow: none !important; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; font-size: 12.5px; line-height: 1.5; color: rgba(236,236,236,0.66); }
.forma-exec-head { display: inline-flex; align-items: center; gap: 7px; height: 24px; padding: 0; margin: 0; border: none; background: transparent; color: rgba(236,236,236,0.58); font-size: 12.5px; font-weight: 400; cursor: pointer; user-select: none; max-width: 100%; }
.forma-exec-head:hover { color: rgba(255,255,255,0.9); }
.forma-exec-ico, .forma-row-ico { display: inline-flex; align-items: center; justify-content: center; width: 14px; height: 14px; flex-shrink: 0; color: rgba(236,236,236,0.42); }
.forma-exec-ico svg, .forma-row-ico svg { width: 13px; height: 13px; display: block; }
.forma-exec-group.is-running .forma-exec-ico, .forma-exec-row.running .forma-row-ico { color: rgba(236,236,236,0.6); }
.forma-exec-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.forma-exec-live-badge { width: 52px; flex: none; text-align: right; font-size: 11px; font-weight: 400; color: rgba(236,236,236,0.34); white-space: nowrap; font-variant-numeric: tabular-nums; }
.forma-exec-chev { display: inline-flex; align-items: center; font-size: 10px; color: rgba(236,236,236,0.3); transition: transform .15s ease; }
.forma-exec-group:not(.is-open) .forma-exec-chev { transform: rotate(-90deg); }
.forma-exec-body { display: none; margin-top: 1px; }
.forma-exec-group.is-open .forma-exec-body { display: block; }
.forma-exec-list {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin-left: 0;
  padding-left: 0;
  border-left: 0;
}
.forma-exec-row { display: flex; flex-direction: column; margin: 0; padding: 0; border: none; background: transparent; }
/* No group header: every call is one quiet line, exactly like the Claude Code
   transcript. The header stays in the DOM for older rows but never renders. */
.forma-exec-head { display: none !important; }
.forma-exec-body { display: block; margin-top: 0; }
.forma-row-dot { width: 5px; height: 5px; border-radius: 50%; background: rgba(236, 236, 236, 0.34); }
.forma-row-dot.is-err { background: #f87171; }
.forma-row-btn { display: flex; align-items: center; gap: 7px; width: 100%; height: 24px; padding: 0; border: none; background: transparent; color: rgba(236,236,236,0.62); font-size: 12.5px; text-align: left; cursor: pointer; }
.forma-row-btn:hover { color: rgba(255,255,255,0.92); }
.forma-row-tool { flex: none; min-width: 38px; font-size: 10.5px; letter-spacing: .02em; color: rgba(236,236,236,0.38); text-transform: none; }
.forma-row-label { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.8px; }
.forma-exec-row:not(.is-cmd) .forma-row-label { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; font-size: 12.5px; }
.forma-row-meta { flex: none; margin-left: 2px; text-align: left; font-size: 11px; color: rgba(236,236,236,0.32); font-variant-numeric: tabular-nums; white-space: nowrap; }
.forma-exec-row.error .forma-row-meta { color: #fca5a5; }
.forma-diff-badges { display: inline-flex; align-items: center; gap: 5px; margin-right: 6px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; }
.forma-diff-badges[hidden] { display: none; }
.forma-diff-add { color: #34d399; }
.forma-diff-del { color: #f87171; }
.forma-row-chev { font-size: 10px; color: rgba(236,236,236,0.3); opacity: 0; }
.forma-row-btn:hover .forma-row-chev, .forma-exec-row.is-expanded .forma-row-chev { opacity: .55; }
.forma-exec-row.is-expanded .forma-row-chev { transform: rotate(180deg); }
.forma-shell-card { display: none; margin: 4px 0 6px 0; border-radius: 10px; border: 1px solid rgba(255,255,255,0.09); background: #101012; overflow: hidden; }
.forma-exec-row.is-expanded .forma-shell-card { display: block; }
.forma-shell-head { display: flex; align-items: center; gap: 8px; padding: 8px 12px 4px 12px; font-size: 11px; font-weight: 500; color: rgba(236,236,236,0.55); border-bottom: 1px solid rgba(255,255,255,0.05); }
.forma-shell-kind { font-size: 10.5px; opacity: .6; }
.forma-shell-copy { margin-left: auto; border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.03); color: rgba(236,236,236,0.7); border-radius: 999px; padding: 2px 9px; font-size: 10.5px; cursor: pointer; }
.forma-shell-copy:hover { color: #fff; background: rgba(255,255,255,0.08); border-color: rgba(255,255,255,0.22); }
.forma-shell-cmd { display: flex; align-items: flex-start; gap: 8px; padding: 7px 12px; font-family: "Geist Mono", "JetBrains Mono", "Cascadia Mono", ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; line-height: 1.55; color: rgba(244,244,248,0.92); overflow-x: auto; white-space: pre; }
.forma-shell-prompt { color: rgba(236,236,236,0.4); user-select: none; }
.forma-shell-out { margin: 0; padding: 7px 12px 10px 12px; font-family: "Geist Mono", "JetBrains Mono", "Cascadia Mono", ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11.8px; line-height: 1.55; tab-size: 2; color: rgba(230,232,238,0.8); white-space: pre; overflow-x: auto; max-height: 260px; overflow-y: auto; }
.forma-shell-foot { display: flex; justify-content: flex-end; padding: 3px 12px 8px 12px; font-size: 10.5px; color: rgba(236,236,236,0.45); }
.forma-live-box { margin: 4px 0 6px 22px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.09); background: #101012; overflow: hidden; }
.forma-live-head { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-bottom: 1px solid rgba(255,255,255,0.05); background: rgba(255,255,255,0.02); font-size: 11px; color: rgba(236,236,236,0.7); }
.forma-live-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; color: #f2f2f4; }
.forma-live-stats { flex-shrink: 0; font-size: 10.5px; color: rgba(236,236,236,0.48); font-variant-numeric: tabular-nums; }
.forma-live-code { margin: 0; padding: 8px 12px 10px 12px; border: none; border-radius: 0; background: transparent; font-family: "Geist Mono", "JetBrains Mono", "Cascadia Mono", ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11.8px; line-height: 1.55; tab-size: 2; color: rgba(236,238,244,0.9); white-space: pre; overflow-x: auto; max-height: 260px; overflow-y: auto; }
.forma-exec-row.running .forma-live-code::after { content: "▌"; color: #e07a55; margin-left: 2px; animation: forma-cursor-blink .85s steps(2, start) infinite; }
@keyframes forma-cursor-blink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
.forma-code-card { display: none; margin: 6px 0 10px 24px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.10); background: #0e0e12; overflow: hidden; box-shadow: inset 0 1px 0 rgba(255,255,255,0.04), 0 8px 24px rgba(0,0,0,0.3); }
.forma-exec-row.is-expanded .forma-code-card { display: block; }
.forma-code-pre { margin: 0; padding: 10px 14px 12px 14px; font-family: "Geist Mono", "JetBrains Mono", "Cascadia Mono", ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12.2px; line-height: 1.56; tab-size: 2; color: rgba(230,232,238,0.88); white-space: pre; overflow-x: auto; max-height: 280px; overflow-y: auto; }
.forma-reflect-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  align-self: flex-start;
  margin: 4px 0 6px 0;
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid rgba(201,100,66,0.32);
  background: rgba(201,100,66,0.10);
  color: rgba(244,240,236,0.88);
  font-size: 11.8px;
  font-weight: 500;
}
.forma-reflect-pill.is-done {
  border-color: rgba(255,255,255,0.10);
  background: rgba(255,255,255,0.035);
  color: rgba(236,236,236,0.68);
}
.forma-live-dot { display: inline-block; width: 5px; height: 5px; border-radius: 50%; background: #d97757; margin-right: 6px; vertical-align: middle; }

.fr-modes { display: flex; gap: 6px; margin-top: 6px; flex-wrap: wrap; }
.fr-mode-btn { flex: 1 1 0; min-width: 90px; padding: 7px 9px; border-radius: 8px; border: 1px solid rgba(127,127,127,.24); background: rgba(127,127,127,.08); color: inherit; font: 500 12px/1.2 inherit; cursor: pointer; text-align: center; }
.fr-mode-btn.fr-on { border-color: #c96442; background: rgba(201,100,66,.18); color: #fff; font-weight: 600; }
.fr-textarea { width: 100%; min-height: 82px; padding: 8px 10px; border-radius: 8px; border: 1px solid rgba(127,127,127,.24); background: #141312; color: #ecebe8; font: 12px/1.45 ui-monospace, Consolas, monospace; resize: vertical; outline: none; }
.fr-textarea:focus { border-color: rgba(236,235,232,.4); }
.fr-row-path { padding: 7px 10px; border-radius: 8px; background: rgba(127,127,127,.08); border: 1px solid rgba(127,127,127,.16); font: 11.5px/1.4 ui-monospace, Consolas, monospace; word-break: break-all; color: #d6d3ce; }

/* ---- OptiGehirn Obsidian Knowledge Graph ---- */
#fr-graph-overlay {
  position: fixed;
  inset: 0;
  z-index: 2147483150;
  display: none;
  align-items: center;
  justify-content: center;
  background: rgba(8, 8, 10, 0.72);
  backdrop-filter: blur(6px);
  pointer-events: auto;
  animation: fr-fade .16s ease;
}
#fr-graph-overlay.fr-open { display: flex; }
.fr-g-win {
  width: min(1340px, calc(100vw - 32px));
  height: min(860px, calc(100vh - 32px));
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: #161618;
  color: #ececef;
  box-shadow: 0 28px 90px rgba(0, 0, 0, 0.72);
  font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
  overflow: hidden;
}
.fr-g-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: #1b1b1e;
  flex-wrap: wrap;
}
.fr-g-brand { display: inline-flex; align-items: center; gap: 8px; font-weight: 600; font-size: 13.5px; letter-spacing: -.01em; margin-right: 4px; }
.fr-g-brand svg { width: 16px; height: 16px; opacity: .92; }
.fr-g-stats { font-size: 11.5px; color: rgba(236, 236, 239, 0.5); font-variant-numeric: tabular-nums; margin-right: 8px; }
.fr-g-search {
  width: 210px;
  max-width: 32vw;
  height: 29px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: #121214;
  color: #f4f4f5;
  font: inherit;
  font-size: 12px;
  outline: none;
}
.fr-g-search:focus { border-color: rgba(255, 255, 255, 0.34); }
.fr-g-pills { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.fr-g-pill {
  height: 25px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.10);
  background: rgba(255, 255, 255, 0.03);
  color: rgba(236, 236, 239, 0.65);
  font: 500 11px/1 inherit;
  cursor: pointer;
  transition: all .14s ease;
}
.fr-g-pill:hover { color: #fff; border-color: rgba(255, 255, 255, 0.24); }
.fr-g-pill.fr-on { background: rgba(255, 255, 255, 0.14); color: #fff; border-color: rgba(255, 255, 255, 0.32); }
.fr-g-right { margin-left: auto; display: flex; align-items: center; gap: 6px; }
.fr-g-seg {
  display: inline-flex;
  padding: 2px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: #121214;
}
.fr-g-seg button {
  height: 24px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: rgba(236, 236, 239, 0.6);
  font: 600 11px/1 inherit;
  cursor: pointer;
}
.fr-g-seg button.fr-on { background: rgba(255, 255, 255, 0.16); color: #fff; }
.fr-g-btn {
  height: 28px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: #ececef;
  font: 500 11.5px/1 inherit;
  cursor: pointer;
}
.fr-g-btn:hover { background: rgba(255, 255, 255, 0.11); border-color: rgba(255, 255, 255, 0.26); }
.fr-g-btn.fr-primary { background: #ececef; color: #161618; border-color: #ececef; font-weight: 600; }
.fr-g-btn.fr-primary:hover { background: #ffffff; }
.fr-g-stage {
  position: relative;
  flex: 1;
  display: flex;
  min-height: 0;
  background: #161618;
  overflow: hidden;
}
#fr-graph-canvas {
  flex: 1;
  width: 100%;
  height: 100%;
  display: block;
  cursor: grab;
}
#fr-graph-canvas.dragging { cursor: grabbing; }
.fr-g-empty {
  position: absolute;
  inset: 0;
  display: none;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  pointer-events: none;
  color: rgba(236, 236, 239, 0.5);
  text-align: center;
  padding: 24px;
}
.fr-g-empty.fr-on { display: flex; }
.fr-g-hint {
  position: absolute;
  left: 14px;
  bottom: 12px;
  padding: 5px 10px;
  border-radius: 8px;
  background: rgba(18, 18, 20, 0.78);
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: rgba(236, 236, 239, 0.52);
  font-size: 11px;
  pointer-events: none;
}
.fr-g-inspector {
  width: 348px;
  flex: 0 0 348px;
  border-left: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(22, 22, 25, 0.96);
  padding: 14px 16px;
  overflow-y: auto;
  display: none;
  flex-direction: column;
  gap: 10px;
}
.fr-g-inspector.fr-on { display: flex; }
.fr-g-insp-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.fr-g-insp-title { font-size: 15.5px; font-weight: 600; color: #fff; word-break: break-word; line-height: 1.35; }
.fr-g-insp-type {
  display: inline-block;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  font-size: 10.5px;
  text-transform: uppercase;
  letter-spacing: .04em;
  color: rgba(236, 236, 239, 0.78);
}
.fr-g-insp-desc { font-size: 13px; line-height: 1.62; color: rgba(236, 236, 239, 0.86); white-space: pre-wrap; word-break: break-word; }
.fr-g-insp-tags { display: flex; flex-wrap: wrap; gap: 5px; }
.fr-g-insp-tag { padding: 2px 7px; border-radius: 6px; background: rgba(255,255,255,0.06); font-size: 11px; color: rgba(236,236,239,0.72); }
.fr-g-insp-sec { font-size: 10px; text-transform: uppercase; letter-spacing: .08em; color: rgba(236, 236, 239, 0.45); margin-top: 4px; }
.fr-g-link-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
  color: #ececef;
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.fr-g-link-btn:hover { background: rgba(255, 255, 255, 0.09); border-color: rgba(255, 255, 255, 0.22); }
.fr-g-link-rel { font-size: 10.5px; color: rgba(236, 236, 239, 0.5); white-space: nowrap; }
.fr-g-add-pop {
  position: absolute;
  top: 12px;
  right: 14px;
  width: 310px;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: #1d1d21;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65);
  display: none;
  flex-direction: column;
  gap: 8px;
  z-index: 5;
}
.fr-g-add-pop.fr-on { display: flex; }
.fr-g-outline {
  width: 288px;
  flex: 0 0 288px;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(20, 20, 23, 0.96);
  display: flex;
  flex-direction: column;
  min-height: 0;
  transition: width .16s ease, flex-basis .16s ease;
}
.fr-g-outline.fr-collapsed {
  width: 0;
  flex-basis: 0;
  border-right: 0;
  overflow: hidden;
}
.fr-g-outline-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 11px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: .06em;
  color: rgba(236, 236, 239, 0.65);
}
.fr-g-outline-list {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.fr-g-sources {
  flex: 0 0 auto;
  max-height: 208px;
  overflow-y: auto;
  padding: 7px 7px 8px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.fr-g-src-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 3px 4px;
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: .07em;
  color: rgba(236, 236, 239, 0.48);
}
.fr-g-src-add {
  width: 20px;
  height: 20px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.05);
  color: #ececef;
  font: 600 13px/1 inherit;
  cursor: pointer;
}
.fr-g-src-add:hover { background: rgba(255, 255, 255, 0.14); }
.fr-g-src { display: flex; align-items: center; gap: 2px; border-radius: 7px; border: 1px solid transparent; }
.fr-g-src.fr-on { background: rgba(255, 255, 255, 0.1); border-color: rgba(255, 255, 255, 0.2); }
.fr-g-src-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 6px;
  border: 0;
  background: transparent;
  color: rgba(236, 236, 239, 0.86);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.fr-g-src-main:hover { color: #fff; }
.fr-g-src-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fr-g-src-count { flex-shrink: 0; min-width: 20px; text-align: right; font-size: 10.5px; color: rgba(236, 236, 239, 0.45); font-variant-numeric: tabular-nums; }
.fr-g-src-act {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: rgba(236, 236, 239, 0.55);
  font: 12px/1 inherit;
  cursor: pointer;
}
.fr-g-src-act:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }
.fr-g-src-empty { padding: 2px 5px 6px; font-size: 11px; line-height: 1.4; color: rgba(236, 236, 239, 0.42); }
.fr-g-outline-item {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  width: 100%;
  padding: 7px 8px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: rgba(236, 236, 239, 0.86);
  font: inherit;
  font-size: 12.5px;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
}
.fr-g-outline-item:hover { background: rgba(255, 255, 255, 0.06); }
.fr-g-outline-item.fr-on { background: rgba(255, 255, 255, 0.12); border-color: rgba(255, 255, 255, 0.24); color: #fff; font-weight: 600; }
.fr-g-outline-type {
  flex-shrink: 0;
  font-size: 9.5px;
  text-transform: uppercase;
  letter-spacing: .04em;
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.07);
  color: rgba(236, 236, 239, 0.65);
}
.fr-g-outline-lbl {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: normal;
  word-break: break-word;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.fr-g-insp-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.fr-g-btn.fr-danger { border-color: rgba(239, 68, 68, 0.45); color: #fca5a5; background: rgba(239, 68, 68, 0.1); }
.fr-g-btn.fr-danger:hover { background: rgba(239, 68, 68, 0.2); border-color: rgba(239, 68, 68, 0.7); }
.fr-g-insp-msgs { display: flex; flex-direction: column; gap: 6px; }
.fr-g-insp-msg {
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
  font-size: 11.5px;
  line-height: 1.45;
  color: rgba(236, 236, 239, 0.82);
  white-space: pre-wrap;
  word-break: break-word;
}
.fr-g-insp-msg-who {
  font-size: 9.5px;
  text-transform: uppercase;
  letter-spacing: .07em;
  color: rgba(236, 236, 239, 0.46);
  margin-bottom: 3px;
}
.fr-skill-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 12px;
  border-radius: 10px;
  border: 1px solid rgba(127, 127, 127, .2);
  background: rgba(127, 127, 127, .05);
  margin-bottom: 10px;
}
.fr-skill-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; font-weight: 600; }

/* ---- Command Batch Summary Card & Toast ---- */
.fr-cadence-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 6px;
}
.fr-cadence-row .fr-select {
  width: auto;
  min-width: 170px;
}
.forma-batch-summary {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(24, 24, 28, 0.94);
  color: #ececef;
  font: 12px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
  margin: 6px 0;
}
.forma-batch-summary.has-fail {
  border-color: rgba(239, 68, 68, 0.42);
}
.forma-batch-summary-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  font-size: 12.5px;
}
.forma-batch-summary-badge {
  flex-shrink: 0;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: .05em;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(201, 100, 66, 0.22);
  border: 1px solid rgba(201, 100, 66, 0.45);
  color: #f3b59e;
}
.forma-batch-summary.has-fail .forma-batch-summary-badge {
  background: rgba(239, 68, 68, 0.18);
  border-color: rgba(239, 68, 68, 0.48);
  color: #fca5a5;
}
.forma-batch-summary-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.forma-batch-summary-time { font-size: 11px; opacity: .55; font-variant-numeric: tabular-nums; white-space: nowrap; }
.forma-batch-summary-close {
  border: none; background: transparent; color: rgba(236, 236, 239, 0.58);
  cursor: pointer; font-size: 14px; line-height: 1; padding: 0 3px;
}
.forma-batch-summary-close:hover { color: #fff; }
.forma-batch-summary-text {
  font-size: 11.8px;
  color: rgba(236, 236, 239, 0.84);
  word-break: break-word;
}
.forma-batch-summary-items {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding-top: 4px;
  border-top: 1px solid rgba(255, 255, 255, 0.07);
}
.forma-batch-summary-item {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  color: rgba(228, 228, 231, 0.78);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.forma-batch-summary-item.is-fail { color: #fca5a5; }
#fr-summary-toast {
  position: fixed;
  right: 18px;
  bottom: 72px;
  width: min(410px, calc(100vw - 36px));
  z-index: 2147483240;
  pointer-events: auto;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
  border-radius: 12px;
  opacity: 0;
  transform: translateY(10px);
  transition: opacity .2s ease, transform .2s ease;
  display: none;
}
#fr-summary-toast.fr-on {
  display: block;
  opacity: 1;
  transform: translateY(0);
}
#fr-summary-history {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 240px;
  overflow-y: auto;
}

/* ---- Claude Code Interactive Question Card (AskUserQuestion / form.elicit) ---- */
.forma-q-card {
  margin: 6px 0 12px 0;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: var(--cds-surface-2, #1f1f1f);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.28);
  overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
  color: #f4f4f2;
}
.forma-q-block { padding: 14px 16px; border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
.forma-q-block:last-of-type { border-bottom: none; }
.forma-q-header {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em;
  color: var(--cds-clay, #d97757); margin-bottom: 6px;
}
.forma-q-text { font-size: 14px; font-weight: 500; line-height: 1.45; color: #f4f4f2; margin-bottom: 10px; }
.forma-q-opts { display: flex; flex-direction: column; gap: 6px; }
.forma-q-opt {
  display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
  width: 100%; text-align: left; padding: 9px 12px;
  border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.10);
  background: rgba(255, 255, 255, 0.03); color: rgba(244, 244, 242, 0.92);
  cursor: pointer; transition: background .14s ease, border-color .14s ease, transform .12s ease;
}
.forma-q-opt:hover { background: rgba(255, 255, 255, 0.07); border-color: rgba(255, 255, 255, 0.22); }
.forma-q-opt.is-selected {
  background: rgba(217, 119, 87, 0.14);
  border-color: rgba(217, 119, 87, 0.65);
  color: #fff;
}
.forma-q-opt-lbl { font-size: 13px; font-weight: 550; }
.forma-q-opt-desc { font-size: 12px; color: rgba(236, 236, 236, 0.62); }
.forma-q-other {
  width: 100%; margin-top: 4px; padding: 8px 11px; border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(0, 0, 0, 0.25);
  color: #f4f4f2; font-size: 13px; outline: none; box-sizing: border-box;
}
.forma-q-other:focus { border-color: var(--cds-clay, #d97757); }
.forma-q-foot {
  display: flex; align-items: center; justify-content: flex-end; gap: 8px;
  padding: 10px 16px; background: rgba(255, 255, 255, 0.025);
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.forma-q-btn {
  padding: 6px 14px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06); color: #f4f4f2; font-size: 12.5px; font-weight: 550;
  cursor: pointer; transition: background .14s ease, opacity .14s ease;
}
.forma-q-btn:hover { background: rgba(255, 255, 255, 0.12); }
.forma-q-btn.primary { background: var(--cds-clay, #d97757); border-color: var(--cds-clay, #d97757); color: #111; font-weight: 600; }
.forma-q-btn.primary:hover { background: var(--cds-clay-emphasized, #c6613f); }
.forma-q-submitted {
  padding: 10px 14px; font-size: 12.5px; color: rgba(236, 236, 236, 0.72);
  display: flex; align-items: center; gap: 8px;
}

/* ---- Proposed Plan Drawer Card ---- */
.forma-plan-card {
  margin: 6px 0 12px 0; border-radius: 14px;
  border: 1px solid rgba(217, 119, 87, 0.35);
  background: var(--cds-surface-2, #1f1f1f);
  overflow: hidden;
}
.forma-plan-head {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 10px 14px; border: none; background: rgba(217, 119, 87, 0.08);
  color: #f4f4f2; font-size: 13px; font-weight: 600; cursor: pointer; text-align: left;
}
.forma-plan-body {
  padding: 12px 14px; max-height: 320px; overflow-y: auto;
  font-size: 12.8px; line-height: 1.56; color: rgba(240, 240, 238, 0.88);
  white-space: pre-wrap; word-break: break-word;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}
.forma-plan-card:not(.is-open) .forma-plan-body { display: none; }
.forma-plan-foot {
  display: flex; align-items: center; justify-content: flex-end; gap: 8px;
  padding: 9px 14px; border-top: 1px solid rgba(255, 255, 255, 0.07);
}

/* ---- TodoWrite Live Checklist Rail ---- */
.forma-todo-card {
  position: relative; margin: 4px 0 6px 0; padding: 0 0 0 1px;
  display: flex; flex-direction: column; gap: 1px;
}
.forma-todo-item {
  display: flex; align-items: center; gap: 7px; font-size: 12.5px; line-height: 1.5;
  color: rgba(236, 236, 236, 0.6); padding: 1px 0;
}
.forma-todo-item.is-completed { color: rgba(236, 236, 236, 0.32); }
.forma-todo-item.is-in-progress { color: rgba(255, 255, 255, 0.9); }
.forma-todo-check {
  display: inline-flex; align-items: center; justify-content: center;
  width: 12px; height: 12px; flex-shrink: 0; font-size: 10px;
  color: rgba(236, 236, 236, 0.35);
}
.forma-todo-item.is-completed .forma-todo-check { color: #34d399; }
.forma-todo-item.is-in-progress .forma-todo-check { color: #d97757; }
body.forma-hide-todos .forma-todo-card { display: none !important; }

/* ---- Sticky Bottom Turn Files & Undo Bar (Ion Edited N files bar) ---- */
.forma-turn-files-bar {
  position: fixed; left: 0; top: 0; z-index: 2147483002;
  pointer-events: auto; display: none; flex-direction: column;
  border-radius: 12px 12px 0 0;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-bottom: none;
  background: var(--cds-surface-2, #1f1f1f);
  color: #ecebe8; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
  box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.35);
  overflow: hidden;
}
.forma-turn-files-bar.is-visible { display: flex; }
.forma-tf-head {
  display: flex; align-items: center; gap: 8px; padding: 6px 12px; min-height: 32px;
  cursor: pointer; user-select: none; font-size: 12.2px;
}
.forma-tf-head:hover { background: rgba(255, 255, 255, 0.04); }
.forma-tf-label { font-weight: 500; color: #f2f2ef; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.forma-tf-undo {
  border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.05);
  color: rgba(242, 242, 239, 0.85); border-radius: 6px; padding: 2px 8px;
  font-size: 11px; font-weight: 500; cursor: pointer;
}
.forma-tf-undo:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }
.forma-tf-totals { display: inline-flex; align-items: center; gap: 5px; font-family: ui-monospace, Consolas, monospace; font-size: 11.5px; font-weight: 600; }
.forma-tf-chev { font-size: 11px; opacity: .55; transition: transform .16s ease; }
.forma-turn-files-bar.is-expanded .forma-tf-chev { transform: rotate(180deg); }
.forma-tf-list { display: none; flex-direction: column; max-height: 165px; overflow-y: auto; border-top: 1px solid rgba(255, 255, 255, 0.07); }
.forma-turn-files-bar.is-expanded .forma-tf-list { display: flex; }
.forma-tf-row {
  display: flex; align-items: center; gap: 8px; padding: 5px 12px; border: none;
  background: transparent; color: rgba(236, 236, 236, 0.82); font-size: 12px;
  text-align: left; cursor: pointer; width: 100%;
}
.forma-tf-row:hover { background: rgba(255, 255, 255, 0.05); color: #fff; }
.forma-tf-path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: ui-monospace, Consolas, monospace; }

/* ---- Slash Command Palette (/ for commands) ---- */
.forma-slash-menu {
  position: fixed; left: 0; top: 0; z-index: 2147483005;
  pointer-events: auto; display: none; flex-direction: column;
  width: min(380px, calc(100vw - 32px)); max-height: 260px; overflow-y: auto;
  padding: 5px; border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: var(--cds-surface-popover, #2b2b2b);
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.55);
  color: #f4f4f2; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
}
.forma-slash-menu.is-open { display: flex; animation: expand-rows .14s ease-out both; }
.forma-slash-item {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 7px 10px; border-radius: 8px; border: none; background: transparent;
  color: inherit; text-align: left; cursor: pointer; width: 100%;
}
.forma-slash-item:hover, .forma-slash-item.is-active { background: rgba(255, 255, 255, 0.10); }
.forma-slash-cmd { font-family: ui-monospace, Consolas, monospace; font-size: 12.5px; font-weight: 600; color: var(--cds-clay, #d97757); }
.forma-slash-desc { font-size: 11.8px; color: rgba(236, 236, 236, 0.65); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ---- Diff Viewer Modal ---- */
#forma-diff-modal {
  position: fixed; inset: 0; z-index: 2147483260; display: none;
  align-items: center; justify-content: center; background: rgba(0, 0, 0, 0.62);
  backdrop-filter: blur(4px); pointer-events: auto;
}
#forma-diff-modal.is-open { display: flex; }
.forma-diff-box {
  width: min(820px, calc(100vw - 40px)); max-height: min(640px, calc(100vh - 60px));
  display: flex; flex-direction: column; border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.14); background: #161618; color: #f2f2ef;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65); overflow: hidden;
}
.forma-diff-head {
  display: flex; align-items: center; gap: 10px; padding: 11px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08); background: #1e1e21;
  font-family: ui-monospace, Consolas, monospace; font-size: 12.5px;
}
.forma-diff-body {
  flex: 1; overflow: auto; padding: 10px 0; font-family: ui-monospace, Consolas, monospace;
  font-size: 12px; line-height: 1.55; white-space: pre;
}
.forma-diff-line { padding: 0 14px; }
.forma-diff-line.add { background: rgba(16, 161, 34, 0.18); color: #86efac; }
.forma-diff-line.del { background: rgba(220, 60, 61, 0.18); color: #fca5a5; }
.forma-diff-line.ctx { color: rgba(236, 236, 236, 0.65); }
`;

  // Model routing catalog. IDs are the dateless Claude API aliases; the empty
  // entry hands model choice back to the web client's own picker.
  var MODEL_CATALOG = [
    { id: "", label: "Auto" },
    { id: "claude-opus-5-5", label: "Opus 5.5" },
    { id: "claude-sonnet-5-5", label: "Sonnet 5.5" },
    { id: "claude-haiku-5-5", label: "Haiku 5.5" },
    { id: "claude-fable-5-2", label: "Fable 5.2" },
  ];

  var state = {
    running: false,
    target: 0,
    shown: 0,
    raf: null,
    tab: "reset",
    status: null,
    config: null,
    agent: null,
    recentSummaries: [],
    seenSummaryIds: new Set(),
    summaryToastTimer: null,
    toolRecords: new Map(),
    thinkingState: null,
    thinkingCard: null,
    reflectState: null,
    liveStreaming: false,
    liveTicker: null,
    activeGroup: null,
    slotObs: null,
    slotContainer: null,
    brain: null,
    turnFilesState: null,
    todos: [],
    activeQuestion: null,
    activePlan: null,
    slashOpen: false,
    slashMatches: [],
    slashIdx: 0,
    activeGroupUrl: "",
    lastHref: location.href,
    providers: [],
    archives: [],
    accounts: [],
    openArchive: null,
    trackRaf: null,
    trackObs: null,
    trackTarget: null,
    paddedNode: null,
    posKey: "",
  };

  var el = {};

  function h(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function fmtDate(iso) {
    try {
      return new Date(iso).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  }

  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("fr-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.toast.classList.remove("fr-on");
    }, 2600);
  }

  // ------------------------------------------------------------------ button

  var ICON =
    '<svg class="fr-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M3.6 12a8.4 8.4 0 1 0 2.6-6.1"/><path d="M3.6 4.4v4.4h4.4"/></svg>';

  var CHECK =
    '<svg class="fr-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M4.5 12.5l5 5 10-10"/></svg>';

  function ringSvg(size) {
    var r = RING_R;
    var c = 2 * Math.PI * r;
    return (
      '<svg class="fr-ring" viewBox="0 0 24 24" fill="none">' +
      '<circle class="fr-track" cx="12" cy="12" r="' + r + '" stroke-width="2.4"/>' +
      '<circle class="fr-bar" cx="12" cy="12" r="' + r + '" stroke-width="2.4" ' +
      'stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + c.toFixed(2) + '"/></svg>'
    );
  }

  function findComposerAnchor() {
    var pm = document.querySelector(".ProseMirror");
    if (!pm || pm.offsetParent === null) return null;
    var pr = pm.getBoundingClientRect();
    if (!pr.width || !pr.height) return null;
    var csPm = getComputedStyle(pm);
    if (csPm.visibility === "hidden" || csPm.display === "none") return null;

    var box = pm;
    var cur = pm;
    for (var i = 0; i < 8 && cur.parentElement; i += 1) {
      var next = cur.parentElement;
      var nr = next.getBoundingClientRect();
      if (!nr.width || nr.width > 980 || nr.height > 480) break;
      if (nr.width >= pr.width + 12 && nr.height >= pr.height + 6) {
        box = next;
        var peek = next.parentElement ? next.parentElement.getBoundingClientRect() : null;
        if (!peek || peek.width > 980 || peek.width > nr.width + 140) break;
      }
      cur = next;
    }

    var br = box.getBoundingClientRect();
    if (!br.width || !br.height) return null;

    var footerBottom = br.bottom;
    var outer = box;
    for (var up = 0; up < 3 && outer.parentElement; up += 1) {
      var upRect = outer.parentElement.getBoundingClientRect();
      if (upRect.width <= br.width + 120 && upRect.height <= br.height + 120) outer = outer.parentElement;
      else break;
    }
    var searchArea = outer.parentElement || outer;
    var items = searchArea.querySelectorAll("button, [data-testid*='disclaimer'], p, span");
    for (var j = 0; j < items.length; j += 1) {
      var elItem = items[j];
      if (elItem.closest(".forma-toolstrip") || elItem.closest("#fr-root")) continue;
      var r = elItem.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (r.top >= br.bottom - 8 && r.top <= br.bottom + 54 && r.left >= br.left - 30 && r.right <= br.right + 30) {
        if (elItem.tagName === "BUTTON" || /claude|model|sonnet|opus|haiku/i.test(elItem.textContent || "")) {
          if (r.bottom > footerBottom) footerBottom = r.bottom;
        }
      }
    }

    // Apply stable bottom clearance with hysteresis so adding padding never oscillates
    var padTarget = outer.parentElement || outer;
    if (padTarget && padTarget !== document.body && padTarget !== document.documentElement) {
      var vh = window.innerHeight || 800;
      var hasPad = padTarget.classList.contains("forma-composer-pad");
      var rawBottom = footerBottom + (hasPad ? 46 : 0);
      if (!hasPad && rawBottom > vh - 64) {
        if (state.paddedNode && state.paddedNode !== padTarget) {
          state.paddedNode.classList.remove("forma-composer-pad");
        }
        padTarget.classList.add("forma-composer-pad");
        state.paddedNode = padTarget;
        br = box.getBoundingClientRect();
        footerBottom = Math.min(footerBottom, br.bottom + Math.max(0, footerBottom - br.bottom));
      } else if (hasPad && rawBottom < vh - 104) {
        padTarget.classList.remove("forma-composer-pad");
        if (state.paddedNode === padTarget) state.paddedNode = null;
        br = box.getBoundingClientRect();
        footerBottom += 46;
      }
    }

    return { pm: pm, box: box, left: br.left, width: br.width, bottom: footerBottom };
  }

  function trackButton() {
    var strip = el.toolstrip;
    if (!strip) return;
    if (state.lastHref !== location.href) {
      var prevHref = state.lastHref || "";
      state.lastHref = location.href;
      var navigatingNewToChat = /\/new(?:$|\?)/.test(prevHref) && /\/chat\/[0-9a-f-]{8,}/i.test(location.href);
      var anyRunning = false;
      state.toolRecords.forEach(function (r) { if (r.state === "running") anyRunning = true; });
      if (!navigatingNewToChat && !state.liveStreaming && !anyRunning) {
        clearInlineActivity();
      }
    }

    var anchor = null;
    try { anchor = findComposerAnchor(); } catch { anchor = null; }

    if (!anchor) {
      if (state.paddedNode) {
        state.paddedNode.classList.remove("forma-composer-pad");
        state.paddedNode = null;
      }
      if (el.turnFilesBar) el.turnFilesBar.classList.remove("is-visible");
      if (el.slashMenu) el.slashMenu.classList.remove("is-open");
      if (!strip.classList.contains("forma-docked-fallback")) {
        strip.classList.add("forma-docked-fallback");
        strip.style.width = "";
        strip.style.transform = "";
        state.posKey = "docked";
      }
      if (strip.style.display === "none") strip.style.display = "";
      return;
    }

    strip.classList.remove("forma-docked-fallback");
    if (state.trackTarget !== anchor.box && state.trackObs) {
      try { state.trackObs.disconnect(); } catch {}
      state.trackTarget = anchor.box;
      try {
        state.trackObs.observe(anchor.box);
        state.trackObs.observe(anchor.pm);
      } catch {}
    }

    var vh = window.innerHeight || 800;
    var vw = window.innerWidth || 1200;
    var w = Math.max(360, Math.min(vw - 24, Math.round(anchor.width)));
    var x = Math.max(12, Math.min(vw - w - 12, Math.round(anchor.left)));
    var y = Math.max(60, Math.min(vh - 42, Math.round(anchor.bottom + 5)));
    var prev = state.lastPos || { x: -999, y: -999, w: -999 };
    if (Math.abs(x - prev.x) >= 2 || Math.abs(y - prev.y) >= 2 || Math.abs(w - prev.w) >= 2 || state.posKey === "docked") {
      state.lastPos = { x: x, y: y, w: w };
      state.posKey = x + ":" + y + ":" + w;
      strip.classList.toggle("forma-tight", w < 780);
      strip.classList.toggle("forma-compact", w < 640);
      strip.style.width = w + "px";
      strip.style.transform = "translate3d(" + x + "px, " + y + "px, 0)";
    }
    if (strip.style.display === "none") strip.style.display = "";
    try {
      var boxRect = anchor.box.getBoundingClientRect();
      if (el.turnFilesBar) {
        var tf = state.turnFilesState;
        if (tf && Array.isArray(tf.files) && tf.files.length > 0) {
          el.turnFilesBar.style.width = w + "px";
          el.turnFilesBar.style.left = x + "px";
          el.turnFilesBar.style.top = "auto";
          el.turnFilesBar.style.bottom = Math.max(40, Math.round(vh - boxRect.top + 2)) + "px";
          el.turnFilesBar.classList.add("is-visible");
        } else {
          el.turnFilesBar.classList.remove("is-visible");
        }
      }
      if (el.slashMenu && state.slashOpen) {
        el.slashMenu.style.left = x + "px";
        el.slashMenu.style.top = "auto";
        el.slashMenu.style.bottom = Math.max(44, Math.round(vh - boxRect.top + 6)) + "px";
      }
      bindSlashInput(anchor.pm);
    } catch {}
  }

  function scheduleTrack() {
    if (state.trackPending) return;
    state.trackPending = requestAnimationFrame(function () {
      state.trackPending = 0;
      trackButton();
    });
  }

  function startTracking() {
    if (state.trackStarted) return;
    state.trackStarted = true;
    if (!state.trackObs && typeof ResizeObserver === "function") {
      state.trackObs = new ResizeObserver(scheduleTrack);
      try { state.trackObs.observe(document.body); } catch {}
    }
    window.addEventListener("resize", scheduleTrack, { passive: true });
    document.addEventListener("focusin", scheduleTrack, { passive: true });
    document.addEventListener("input", scheduleTrack, { passive: true });
    document.addEventListener("click", function () { setTimeout(scheduleTrack, 80); }, { passive: true });
    scheduleTrack();
    state.trackTimer = setInterval(scheduleTrack, 350);
  }

  function unmountButton() {
    if (el.toolstrip) el.toolstrip.style.display = "none";
  }

  function drawRing(pct) {
    var bars = el.btn.querySelectorAll(".fr-bar");
    for (var i = 0; i < bars.length; i += 1) {
      var c = parseFloat(bars[i].getAttribute("stroke-dasharray")) || RING_C;
      bars[i].setAttribute("stroke-dashoffset", (c - (c * pct) / 100).toFixed(2));
    }
  }

  function setLabel(text) {
    if (el.label && el.label.textContent !== text) el.label.textContent = text;
  }

  function tick() {
    var diff = state.target - state.shown;
    if (Math.abs(diff) < 0.35) {
      state.shown = state.target;
    } else {
      state.shown += diff * 0.16;
    }
    drawRing(state.shown);
    if (state.running) setLabel(Math.max(1, Math.round(state.shown)) + "%");
    if (state.shown !== state.target) {
      state.raf = requestAnimationFrame(tick);
    } else {
      state.raf = null;
    }
  }

  function setPct(pct) {
    state.target = Math.max(0, Math.min(100, Number(pct) || 0));
    if (!state.raf) state.raf = requestAnimationFrame(tick);
  }

  function setLive(on) {
    state.running = on;
    el.btn.classList.toggle("fr-live", on);
    el.btn.classList.remove("fr-ok", "fr-err");
    if (on) {
      setLabel("1%");
    } else {
      setLabel("Limit Reset");
      setTimeout(function () {
        state.shown = 0;
        state.target = 0;
        drawRing(0);
      }, 420);
    }
  }

  function flash(kind) {
    el.btn.classList.remove("fr-live");
    el.btn.classList.add(kind);
    setLabel("Limit Reset");
    setTimeout(function () {
      el.btn.classList.remove("fr-ok", "fr-err");
      state.shown = 0;
      state.target = 0;
      drawRing(0);
    }, 1100);
  }

  async function startReset(opts) {
    if (state.running) return;
    setLive(true);
    setPct(1);
    if (el.forceResetRow) el.forceResetRow.style.display = "none";
    try {
      var out = await ipc.invoke(CH.run, opts || {});
      if (out && out.ok) {
        setPct(100);
        state.running = false;
        el.btn.classList.remove("fr-live");
        flash("fr-ok");
        var archCount = Number(out.archived || 0);
        toast("Ready. " + archCount + " conversations in sidebar.");
        await refreshArchCount();
      } else if (out && out.aborted && out.incomplete) {
        state.running = false;
        el.btn.classList.remove("fr-live");
        flash("fr-err");
        var reason = String(out.reason || "Capture incomplete; nothing was reset.");
        toast(reason);
        setBig(0, "Aborted", reason);
        if (el.forceResetRow) {
          el.forceResetRow.style.display = "flex";
          if (el.forceResetNote) el.forceResetNote.textContent = reason;
        }
        state.tab = "reset";
        openPanel();
      } else if (out && out.cancelled) {
        setLive(false);
      } else {
        state.running = false;
        el.btn.classList.remove("fr-live");
        flash("fr-err");
      }
    } catch (err) {
      state.running = false;
      el.btn.classList.remove("fr-live");
      flash("fr-err");
      var msg = String(err && err.message ? err.message : err).slice(0, 160);
      setBig(0, "Failed", msg);
      toast(msg);
    } finally {
      if (state.running) setLive(false);
      refreshStatus();
      if (state.tab === "archive") renderArchive();
    }
  }

  // ------------------------------------------------------------------- panel

  function buildPanel() {
    var backdrop = h("div");
    backdrop.id = "fr-backdrop";
    backdrop.addEventListener("mousedown", function (e) {
      if (e.target === backdrop) closePanel();
    });

    var panel = h("div");
    panel.id = "fr-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Limit Reset");

    var head = h("div", "fr-head");
    head.appendChild(h("div", "fr-title", "Limit Reset"));
    var tabs = h("div", "fr-tabs");
    [
      ["reset", "Reset"],
      ["code", "Code"],
      ["accounts", "Accounts"],
      ["archive", "Archive"],
      ["settings", "Settings"],
    ].forEach(function (def) {
      var b = h("button", "fr-tab", def[1]);
      b.type = "button";
      b.dataset.tab = def[0];
      b.addEventListener("click", function () {
        setTab(def[0]);
      });
      tabs.appendChild(b);
    });
    head.appendChild(tabs);
    var close = h("button", "fr-close", "\u00d7");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", closePanel);
    head.appendChild(close);

    var body = h("div", "fr-body");
    var views = {};
    ["reset", "code", "accounts", "archive", "settings"].forEach(function (name) {
      var v = h("div", "fr-view");
      v.dataset.view = name;
      views[name] = v;
      body.appendChild(v);
    });

    panel.appendChild(head);
    panel.appendChild(body);
    backdrop.appendChild(panel);

    el.backdrop = backdrop;
    el.panel = panel;
    el.views = views;

    buildResetView(views.reset);
    buildCodeView(views.code);
    buildAccountsView(views.accounts);
    buildArchiveView(views.archive);
    buildSettingsView(views.settings);
  }

  function buildResetView(view) {
    var stage = h("div", "fr-stage");
    var big = h("div", "fr-big");
    var r = 26;
    var c = 2 * Math.PI * r;
    big.innerHTML =
      '<svg width="64" height="64" viewBox="0 0 64 64" fill="none">' +
      '<circle class="fr-track" cx="32" cy="32" r="' + r + '" stroke-width="3"/>' +
      '<circle class="fr-bar" cx="32" cy="32" r="' + r + '" stroke-width="3" ' +
      'stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + c.toFixed(2) + '"/></svg>';
    stage.appendChild(big);

    var text = h("div");
    text.appendChild(h("div", "fr-big-label", "Ready"));
    text.appendChild(h("div", "fr-big-sub", "Rotates to a fresh account."));
    stage.appendChild(text);
    view.appendChild(stage);

    var actions = h("div", "fr-actions");
    var run = h("button", "fr-btn fr-primary", "Reset now");
    run.type = "button";
    run.addEventListener("click", function () {
      if (state.running) ipc.invoke(CH.cancel);
      else startReset();
    });
    actions.appendChild(run);

    var warm = h("button", "fr-btn", "Warm pool");
    warm.type = "button";
    warm.addEventListener("click", async function () {
      warm.disabled = true;
      try {
        var n = (state.config && state.config.poolTarget) || 2;
        await ipc.invoke(CH.poolCreate, n);
        toast("Pool warmed");
      } catch (err) {
        toast(String(err && err.message ? err.message : err));
      } finally {
        warm.disabled = false;
        refreshStatus();
      }
    });
    actions.appendChild(warm);
    view.appendChild(actions);

    var forceRow = h("div", "fr-actions");
    forceRow.style.display = "none";
    forceRow.style.flexDirection = "column";
    forceRow.style.alignItems = "flex-start";
    forceRow.style.gap = "8px";
    forceRow.style.marginTop = "12px";
    forceRow.style.padding = "10px 12px";
    forceRow.style.border = "1px solid rgba(239, 68, 68, 0.35)";
    forceRow.style.borderRadius = "8px";
    var forceNote = h("div", "fr-note", "Capture incomplete; nothing was reset.");
    var forceBtn = h("button", "fr-btn", "Reset anyway (capture incomplete)");
    forceBtn.type = "button";
    forceBtn.addEventListener("click", function () {
      forceRow.style.display = "none";
      startReset({ forceIncomplete: true });
    });
    forceRow.appendChild(forceNote);
    forceRow.appendChild(forceBtn);
    view.appendChild(forceRow);
    el.forceResetRow = forceRow;
    el.forceResetNote = forceNote;

    el.runBtn = run;
    el.bigLabel = text.firstChild;
    el.bigSub = text.lastChild;
    el.bigBar = big.querySelector(".fr-bar");
    el.bigC = c;
  }

  function setBig(pct, label, sub) {
    if (!el.bigBar) return;
    el.bigBar.setAttribute("stroke-dashoffset", (el.bigC - (el.bigC * pct) / 100).toFixed(2));
    if (label) el.bigLabel.textContent = label;
    if (sub) el.bigSub.textContent = sub;
  }

  function buildAccountsView(view) {
    view.appendChild(h("div", "fr-sec", "Pooled accounts"));
    el.poolBox = h("div");
    view.appendChild(el.poolBox);
    view.appendChild(h("div", "fr-sec", "Recently created"));
    el.acctBox = h("div");
    view.appendChild(el.acctBox);
  }

  function buildArchiveView(view) {
    var top = h("div", "fr-actions");
    var cap = h("button", "fr-btn", "Capture now");
    cap.type = "button";
    cap.addEventListener("click", async function () {
      cap.disabled = true;
      try {
        var out = await ipc.invoke(CH.archiveCapture);
        toast("Saved " + (out && out.count ? out.count : 0) + " chats");
        await renderArchive();
      } catch (err) {
        toast(String(err && err.message ? err.message : err));
      } finally {
        cap.disabled = false;
      }
    });
    top.appendChild(cap);

    var recentBtn = h("button", "fr-btn fr-ghost", "Where did my chat go? (7d)");
    recentBtn.type = "button";
    recentBtn.addEventListener("click", function () {
      state.archiveSevenDayOnly = !state.archiveSevenDayOnly;
      recentBtn.textContent = state.archiveSevenDayOnly ? "Showing last 7 days (Show all)" : "Where did my chat go? (7d)";
      renderArchive();
    });
    top.appendChild(recentBtn);

    view.appendChild(top);
    el.archiveBox = h("div");
    view.appendChild(el.archiveBox);
    el.archiveReader = h("div");
    view.appendChild(el.archiveReader);
  }

  function buildSettingsView(view) {
    var grid = h("div", "fr-grid");

    var pf = h("div", "fr-field");
    pf.appendChild(h("label", "fr-label", "Provider"));
    var select = h("select", "fr-select");
    select.id = "fr-provider";
    pf.appendChild(select);
    grid.appendChild(pf);

    var kf = h("div", "fr-field");
    kf.appendChild(h("label", "fr-label", "API key"));
    var key = h("input", "fr-input");
    key.id = "fr-apikey";
    key.type = "password";
    key.placeholder = "optional";
    kf.appendChild(key);
    grid.appendChild(kf);

    var bf = h("div", "fr-field");
    bf.appendChild(h("label", "fr-label", "Custom base URL"));
    var base = h("input", "fr-input");
    base.id = "fr-baseurl";
    base.placeholder = "https://api.example.com";
    bf.appendChild(base);
    grid.appendChild(bf);

    var tf = h("div", "fr-field");
    tf.appendChild(h("label", "fr-label", "Mail wait (s)"));
    var to = h("input", "fr-input");
    to.id = "fr-timeout";
    to.type = "number";
    tf.appendChild(to);
    grid.appendChild(tf);

    var pt = h("div", "fr-field");
    pt.appendChild(h("label", "fr-label", "Pool target"));
    var pool = h("input", "fr-input");
    pool.id = "fr-pooltarget";
    pool.type = "number";
    pt.appendChild(pool);
    grid.appendChild(pt);

    var kp = h("div", "fr-field");
    kp.appendChild(h("label", "fr-label", "Keep archives"));
    var keep = h("input", "fr-input");
    keep.id = "fr-keep";
    keep.type = "number";
    kp.appendChild(keep);
    grid.appendChild(kp);

    view.appendChild(grid);

    var row = h("div", "fr-actions");
    var cap = h("label", "fr-check");
    var capBox = h("input");
    capBox.type = "checkbox";
    capBox.id = "fr-autocapture";
    cap.appendChild(capBox);
    cap.appendChild(h("span", null, "Save chats before switching"));
    row.appendChild(cap);

    var sw = h("label", "fr-check");
    var swBox = h("input");
    swBox.type = "checkbox";
    swBox.id = "fr-autoswitch";
    sw.appendChild(swBox);
    sw.appendChild(h("span", null, "Switch automatically"));
    row.appendChild(sw);

    var vr = h("label", "fr-check");
    var vrBox = h("input");
    vrBox.type = "checkbox";
    vrBox.id = "fr-vault";
    vr.appendChild(vrBox);
    vr.appendChild(h("span", null, "Rotate a saved account when signup is gated"));
    row.appendChild(vr);
    view.appendChild(row);

    view.appendChild(h("div", "fr-sec", "Connection"));

    view.appendChild(
      h(
        "div",
        "fr-note",
        "The reset uses your normal internet connection. A proxy below is optional and only used for signup."
      )
    );

    var pf2 = h("div", "fr-field");
    pf2.appendChild(h("label", "fr-label", "Optional proxy (one per line: host:port or http://user:pass@host:port)"));
    var poolBox = h("textarea", "fr-input");
    poolBox.id = "fr-proxypool";
    poolBox.rows = 3;
    poolBox.spellcheck = false;
    poolBox.placeholder = "127.0.0.1:8080\nhttp://user:pass@10.0.0.5:3128";
    poolBox.style.resize = "vertical";
    poolBox.style.fontFamily = "ui-monospace, monospace";
    pf2.appendChild(poolBox);
    view.appendChild(pf2);

    var save = h("button", "fr-btn fr-primary", "Save");
    save.type = "button";
    save.addEventListener("click", saveSettings);
    view.appendChild(save);

    view.appendChild(h("div", "fr-sec", "Shortcut"));
    view.appendChild(h("div", "fr-note", "Right-click the composer button or press Ctrl+Alt+R."));
  }

  // ------------------------------------------------------------------ events

  function onEvent(ev) {
    if (!ev) return;
    if (typeof ev.pct === "number") {
      if (ev.pct > 0 && !state.running && ev.phase !== "done" && ev.phase !== "aborted" && ev.phase !== "error") setLive(true);
      setPct(ev.pct);
      if (el.bigBar) {
        var head =
          ev.phase === "done" || ev.pct >= 100
            ? "Ready"
            : ev.phase === "aborted"
              ? "Aborted"
              : ev.phase === "error"
                ? "Failed"
                : ev.phase === "archive"
                  ? "Archiving"
                  : ev.phase === "signup" || ev.phase === "pool" || ev.phase === "pool-hit"
                    ? "Fresh account"
                    : ev.phase === "vault"
                      ? "Rotating account"
                      : ev.phase === "switch" || ev.phase === "ready"
                      ? "Switching"
                      : ev.pct > 0
                        ? "Working"
                        : "Ready";
        var sub = ev.message
          ? String(ev.message)
          : ev.pct >= 100
            ? "Fresh account is live."
            : "Rotating to a fresh account.";
        setBig(ev.pct, head, sub);
      }
      if (ev.pct >= 100) {
        if (el.runBtn) el.runBtn.textContent = "Reset now";
        setLive(false);
        flash("fr-ok");
      }
    } else if (ev.step === "archive" && ev.message && el.bigBar) {
      setBig(state.target || 5, "Archiving", String(ev.message));
    }
    if ((ev.phase === "error" || ev.phase === "aborted") && ev.message) {
      setLive(false);
      toast(String(ev.message).slice(0, 160));
    }
    if (ev.phase === "gated") {
      setLive(false);
      setPct(0);
      setBig(
        0,
        "Signup paused",
        String(ev.message || "Claude is not accepting new signups right now. Nothing was changed."),
      );
      if (el.runBtn) el.runBtn.textContent = "Try again";
      toast("Signup gate active - account and chats unchanged.");
    }
    if (ev.phase === "cancelled") {
      setLive(false);
      setPct(0);
      setBig(0, "Cancelled", "Reset cancelled; nothing was changed.");
    }
  }

  // ------------------------------------------------------------------ status

  async function refreshStatus() {
    try {
      state.status = await ipc.invoke(CH.status);
    } catch {
      state.status = null;
    }
    var s = state.status;
    if (!s) return;
    if (el.runBtn) el.runBtn.textContent = s.running ? "Cancel" : "Reset now";
    if (!s.running && !el.bigBar) return;
    if (el.bigBar && !state.running) {
      setBig(0, s.signedIn ? "Ready" : "Signed out", s.signedIn ? "Rotates to a fresh account." : "Sign in to start.");
    }
    if (state.tab === "accounts") renderAccounts();
  }

  function row(title, sub, actions) {
    var r = h("div", "fr-row");
    var main = h("div", "fr-row-main");
    main.appendChild(h("div", "fr-row-t", title));
    if (sub) main.appendChild(h("div", "fr-row-s", sub));
    r.appendChild(main);
    (actions || []).forEach(function (a) {
      r.appendChild(a);
    });
    return r;
  }

  async function renderAccounts() {
    if (!el.poolBox) return;
    var pool = [];
    try {
      pool = (await ipc.invoke(CH.pool)) || [];
    } catch {
      pool = [];
    }
    el.poolBox.textContent = "";
    if (!pool.length) {
      el.poolBox.appendChild(h("div", "fr-empty", "Pool is empty."));
    } else {
      pool.forEach(function (a) {
        var drop = h("button", "fr-mini", "Remove");
        drop.type = "button";
        drop.addEventListener("click", async function () {
          await ipc.invoke(CH.poolDrop, a.email);
          renderAccounts();
        });
        el.poolBox.appendChild(row(a.email, "ready to use", [drop]));
      });
    }

    el.acctBox.textContent = "";
    var list = [];
    try {
      list = (await ipc.invoke(CH.vaultList)) || [];
    } catch {
      list = (state.status && state.status.accounts) || [];
    }
    if (!list.length) {
      el.acctBox.appendChild(h("div", "fr-empty", "Nothing created yet."));
    } else {
      list.forEach(function (a) {
        var actions = [];
        if (a.current) {
          actions.push(h("span", "fr-mini fr-mini-on", "Active"));
        } else if (a.hasKey && a.valid !== false) {
          var use = h("button", "fr-mini", "Use");
          use.type = "button";
          use.addEventListener("click", async function () {
            use.disabled = true;
            use.textContent = "Switching";
            try {
              var out = await ipc.invoke(CH.vaultUse, a.email);
              toast(
                out && out.ok
                  ? "Switched to " + (out.name || a.email)
                  : "Switch failed: " + ((out && out.error) || "unknown"),
              );
            } catch (err) {
              toast("Switch failed: " + String(err && err.message ? err.message : err));
            } finally {
              renderAccounts();
            }
          });
          actions.push(use);
        } else {
          actions.push(h("span", "fr-mini fr-mini-off", a.hasKey ? "Expired" : "No session"));
        }
        var sub = (a.orgId ? "personal" : "no org") + " - " + fmtDate(a.createdAt || a.lastUsedAt);
        el.acctBox.appendChild(row(a.name || a.email, sub, actions));
      });
    }
  }

  async function refreshArchCount(known) {
    if (!el.arch) return;
    var list = known;
    if (!list) {
      try {
        list = (await ipc.invoke(CH.archiveList)) || [];
      } catch {
        list = [];
      }
    }
    state.archives = list;
    var badge = el.arch.querySelector("#fr-arch-count");
    var chats = list.reduce(function (n, a) {
      return n + (Number(a && a.count) || 0);
    }, 0);
    if (badge) badge.textContent = chats > 0 ? (chats > 99 ? "99+" : String(chats)) : "";
    el.arch.title = chats > 0 ? "Saved chats (" + chats + " messages)" : "Saved chats";
    el.arch.setAttribute("aria-label", chats > 0 ? "Saved chats, " + chats + " messages" : "Saved chats");
  }

  async function renderArchive() {
    if (!el.archiveBox) return;
    var list = [];
    try {
      var queryOpts = state.archiveSevenDayOnly ? { sinceDays: 7, limit: 200 } : { limit: 200 };
      list = (await ipc.invoke(CH.archiveList, queryOpts)) || [];
    } catch {
      list = [];
    }
    state.archives = list;
    await refreshArchCount(list);
    el.archiveBox.textContent = "";
    if (el.archiveReader) el.archiveReader.textContent = "";
    if (!list.length) {
      el.archiveBox.appendChild(h("div", "fr-empty", state.archiveSevenDayOnly ? "No chats found in the last 7 days." : "No saved chats yet."));
      return;
    }
    list.forEach(function (a) {
      var openInClaude = h("button", "fr-mini", "Open");
      openInClaude.type = "button";
      openInClaude.addEventListener("click", function () {
        closePanel();
        location.href = "https://claude.ai/chat/" + a.id;
      });
      var read = h("button", "fr-mini", "Read");
      read.type = "button";
      read.addEventListener("click", function () {
        openArchive(a.id);
      });
      var del = h("button", "fr-mini", "Delete");
      del.type = "button";
      del.addEventListener("click", async function () {
        await ipc.invoke(CH.archiveDelete, a.id);
        window.postMessage({ __formaDeletedUuids: [a.id] }, "*");
        toast("Deleted chat");
        renderArchive();
      });
      el.archiveBox.appendChild(
        row(
          a.name || "Untitled",
          (a.email || "saved") + " · " + (a.count || 0) + " messages · " + fmtDate(a.capturedAt),
          [openInClaude, read, del],
        ),
      );
    });
  }

  async function openArchive(id) {
    var data = null;
    try {
      data = await ipc.invoke(CH.archiveGet, id);
    } catch {
      data = null;
    }
    el.archiveReader.textContent = "";
    if (!data) {
      el.archiveReader.appendChild(h("div", "fr-empty", "Could not read that archive."));
      return;
    }
    var wrap = h("div", "fr-conv");
    (data.conversations || []).forEach(function (conv) {
      var card = h("div", "fr-row");
      var main = h("div", "fr-row-main");
      main.appendChild(h("div", "fr-row-t", conv.name || "Untitled"));
      main.appendChild(h("div", "fr-row-s", (conv.messages || []).length + " messages"));
      card.appendChild(main);
      wrap.appendChild(card);
      (conv.messages || []).slice(0, 40).forEach(function (m) {
        var who = String(m.role || m.sender || "").toLowerCase();
        var mine = who === "human" || who === "user";
        var b = h("div", "fr-msg " + (mine ? "fr-user" : "fr-bot"));
        b.appendChild(h("div", "fr-msg-who", mine ? "You" : "Claude"));
        b.appendChild(document.createTextNode(String(m.text || "").slice(0, 4000)));
        wrap.appendChild(b);
      });
    });
    el.archiveReader.appendChild(wrap);
  }

  // ------------------------------------------------------------------ settings

  async function loadSettings() {
    try {
      var out = await ipc.invoke(CH.getConfig);
      state.config = out.config;
      state.providers = out.providers || [];
    } catch {
      return;
    }
    var q = function (id) {
      return el.views.settings.querySelector("#" + id);
    };
    var select = q("fr-provider");
    if (!select) return;
    select.textContent = "";
    state.providers.forEach(function (p) {
      var o = h("option", null, p.name + (p.needsKey ? " (key)" : ""));
      o.value = p.name;
      select.appendChild(o);
    });
    var c = state.config || {};
    select.value = c.provider || "tempmail.lol";
    q("fr-apikey").value = c.apiKey || "";
    q("fr-baseurl").value = c.customBaseUrl || "";
    q("fr-timeout").value = c.pollTimeoutSec || 180;
    q("fr-pooltarget").value = c.poolTarget || 2;
    q("fr-keep").value = c.keepHistory || 0;
    q("fr-autocapture").checked = c.autoCapture !== false;
    q("fr-autoswitch").checked = c.autoSwitch !== false;
    var vr = q("fr-vault");
    if (vr) vr.checked = c.vaultRotation !== false;
    var poolBox = q("fr-proxypool");
    if (poolBox) poolBox.value = (c.proxyPool || []).join("\n");
  }

  async function saveSettings() {
    var q = function (id) {
      return el.views.settings.querySelector("#" + id);
    };
    var patch = {
      provider: q("fr-provider").value,
      apiKey: q("fr-apikey").value.trim(),
      customBaseUrl: q("fr-baseurl").value.trim(),
      pollTimeoutSec: Math.max(30, Math.min(600, Number(q("fr-timeout").value) || 180)),
      poolTarget: Math.max(1, Math.min(8, Number(q("fr-pooltarget").value) || 2)),
      keepHistory: Math.max(0, Math.min(200, Number(q("fr-keep").value) || 0)),
      autoCapture: q("fr-autocapture").checked,
      autoSwitch: q("fr-autoswitch").checked,
      vaultRotation: q("fr-vault") ? q("fr-vault").checked : true,
      proxyPool: (q("fr-proxypool") ? q("fr-proxypool").value : "")
        .split(/\r?\n/)
        .map(function (line) { return line.trim(); })
        .filter(Boolean),
    };
    try {
      state.config = await ipc.invoke(CH.setConfig, patch);
      toast("Saved");
    } catch (err) {
      toast(String(err && err.message ? err.message : err));
    }
  }

  // ------------------------------------------------------------------ shell

  function buildCodeView(view) {
    var topRow = h("div", "fr-actions");
    topRow.style.marginTop = "0";
    topRow.style.justifyContent = "space-between";
    topRow.style.alignItems = "center";

    var enLabel = h("label", "fr-check");
    var enBox = h("input");
    enBox.type = "checkbox";
    enBox.id = "fr-code-enabled";
    enBox.addEventListener("change", async function () {
      state.agent = await ipc.invoke(CH.agentSetConfig, { enabled: enBox.checked });
      syncCodeUi();
      toast(enBox.checked ? "Forma Code tools enabled" : "Forma Code tools paused");
    });
    enLabel.appendChild(enBox);
    enLabel.appendChild(h("span", null, "Enable In-App Code Tools (24 local tools)"));
    topRow.appendChild(enLabel);
    el.codeMeta = h("div", "fr-note", "");
    topRow.appendChild(el.codeMeta);
    view.appendChild(topRow);

    view.appendChild(h("div", "fr-sec", "Access mode"));
    var modesRow = h("div", "fr-modes");
    [
      ["full", "Full access"],
      ["confirm", "Ask edits"],
      ["plan", "Plan mode"],
      ["read", "Read only"],
    ].forEach(function (def) {
      var mb = h("button", "fr-mode-btn", def[1]);
      mb.type = "button";
      mb.dataset.mode = def[0];
      mb.addEventListener("click", async function () {
        try {
          state.agent = await ipc.invoke(CH.agentSetConfig, { mode: def[0] });
          syncCodeUi();
          toast("Mode: " + def[1]);
        } catch (err) {
          toast(err?.message || "Failed to change mode");
        }
      });
      modesRow.appendChild(mb);
    });
    el.codeModes = modesRow;
    view.appendChild(modesRow);

    view.appendChild(h("div", "fr-sec", "Model routing"));
    var modelRow = h("div", "fr-modes");
    MODEL_CATALOG.forEach(function (def) {
      var mb = h("button", "fr-mode-btn", def.label);
      mb.type = "button";
      mb.dataset.model = def.id;
      mb.addEventListener("click", async function () {
        try {
          state.agent = await ipc.invoke(CH.agentSetConfig, { model: def.id });
          syncCodeUi();
          toast("Model: " + def.label);
        } catch (err) {
          toast(err?.message || "Failed to set model");
        }
      });
      modelRow.appendChild(mb);
    });
    el.codeModels = modelRow;
    view.appendChild(modelRow);

    view.appendChild(h("div", "fr-sec", "Unlock layers"));
    var surfaceRow = h("div", "fr-actions");
    var surfaceLabel = h("label", "fr-check");
    var surfaceBox = h("input");
    surfaceBox.type = "checkbox";
    surfaceBox.id = "fr-code-surface";
    surfaceBox.addEventListener("change", async function () {
      try {
        state.agent = await ipc.invoke(CH.agentSetConfig, { codeSurface: surfaceBox.checked });
        syncCodeUi();
        toast(surfaceBox.checked ? "Code surface unlocked" : "Code surface off");
      } catch (err) {
        toast(err?.message || "Failed to toggle code surface");
      }
    });
    surfaceLabel.appendChild(surfaceBox);
    surfaceLabel.appendChild(h("span", null, "Claude Code surface"));
    surfaceLabel.title = "Answers the claude_code settings probe locally so the code pane initialises on orgs without sync data.";
    surfaceRow.appendChild(surfaceLabel);

    var limitsLabel = h("label", "fr-check");
    var limitsBox = h("input");
    limitsBox.type = "checkbox";
    limitsBox.id = "fr-limits-unlock";
    limitsBox.addEventListener("change", async function () {
      try {
        state.agent = await ipc.invoke(CH.agentSetConfig, { limitsUnlock: limitsBox.checked });
        syncCodeUi();
        toast(limitsBox.checked ? "Limit gates neutralised" : "Limit gates restored");
      } catch (err) {
        toast(err?.message || "Failed to toggle limit gates");
      }
    });
    limitsLabel.appendChild(limitsBox);
    limitsLabel.appendChild(h("span", null, "Neutralise limit gates"));
    limitsLabel.title = "Rewrites usage/limit responses that report the account as rate limited.";
    surfaceRow.appendChild(limitsLabel);

    view.appendChild(surfaceRow);
    el.codeSurface = surfaceBox;
    el.limitsUnlock = limitsBox;

    view.appendChild(h("div", "fr-sec", "Working folder"));
    el.codeWorkspace = h("div", "fr-row-path", "…");
    view.appendChild(el.codeWorkspace);
    var wsActs = h("div", "fr-actions");
    var pickBtn = h("button", "fr-btn fr-primary", "Choose folder");
    pickBtn.type = "button";
    pickBtn.addEventListener("click", async function () {
      state.agent = await ipc.invoke(CH.agentPickWorkspace);
      syncCodeUi();
    });
    var openBtn = h("button", "fr-btn", "Open folder");
    openBtn.type = "button";
    openBtn.addEventListener("click", function () {
      ipc.invoke(CH.agentOpenWorkspace);
    });
    var resetShellBtn = h("button", "fr-btn fr-ghost", "Reset PowerShell");
    resetShellBtn.type = "button";
    resetShellBtn.addEventListener("click", async function () {
      await ipc.invoke(CH.agentResetShell);
      toast("Persistent shell reset");
    });
    wsActs.appendChild(pickBtn);
    wsActs.appendChild(openBtn);
    wsActs.appendChild(resetShellBtn);
    view.appendChild(wsActs);

    view.appendChild(h("div", "fr-sec", "Progress summary cadence"));
    var cadRow = h("div", "fr-cadence-row");
    cadRow.appendChild(h("span", "fr-note", "Write a silent progress summary every N commands (never pauses the run):"));
    var cadSel = h("select", "fr-select");
    cadSel.id = "fr-summary-cadence";
    [
      [5, "5 commands (default)"],
      [10, "10 commands"],
      [1, "1 command"],
      [2, "2 commands"],
      [3, "3 commands"],
      [4, "4 commands"],
      [6, "6 commands"],
      [8, "8 commands"],
    ].forEach(function (opt) {
      var o = document.createElement("option");
      o.value = String(opt[0]);
      o.textContent = opt[1];
      cadSel.appendChild(o);
    });
    cadSel.addEventListener("change", async function () {
      try {
        var n = Math.min(10, Math.max(1, Number(cadSel.value) || 5));
        state.agent = await ipc.invoke(CH.agentSetConfig, { summaryEveryN: n });
        syncCodeUi();
        toast("Progress summary cadence: every " + n + (n === 1 ? " command" : " commands"));
      } catch (err) {
        toast(err?.message || "Failed to update summary cadence");
      }
    });
    el.codeSummaryCadence = cadSel;
    cadRow.appendChild(cadSel);
    view.appendChild(cadRow);

    view.appendChild(h("div", "fr-sec", "Recent Command Summaries"));
    el.codeSummaryHistory = h("div");
    el.codeSummaryHistory.id = "fr-summary-history";
    view.appendChild(el.codeSummaryHistory);

    view.appendChild(h("div", "fr-sec", "System prompt (injected automatically on 1st message)"));
    var promptArea = h("textarea", "fr-textarea");
    promptArea.id = "fr-code-prompt";
    view.appendChild(promptArea);

    view.appendChild(h("div", "fr-sec", "Active full prompt sent with all tools & rules (preview)"));
    var effArea = h("textarea", "fr-textarea");
    effArea.id = "fr-code-effective-prompt";
    effArea.readOnly = true;
    effArea.style.opacity = "0.85";
    effArea.style.fontSize = "11px";
    view.appendChild(effArea);

    view.appendChild(h("div", "fr-sec", "Persistent self-memory"));
    var memArea = h("textarea", "fr-textarea");
    memArea.id = "fr-code-memory";
    memArea.placeholder = "Learned project notes & rules across resets…";
    view.appendChild(memArea);

    var saveActs = h("div", "fr-actions");
    var saveCodeBtn = h("button", "fr-btn fr-primary", "Save prompt & memory");
    saveCodeBtn.type = "button";
    saveCodeBtn.addEventListener("click", async function () {
      try {
        state.agent = await ipc.invoke(CH.agentSetConfig, {
          prompt: promptArea.value,
          memory: memArea.value,
        });
        syncCodeUi();
        toast("Code settings saved");
      } catch (err) {
        toast(err?.message || "Save failed");
      }
    });
    var resetPromptBtn = h("button", "fr-btn fr-ghost", "Reset default prompt");
    resetPromptBtn.type = "button";
    resetPromptBtn.addEventListener("click", async function () {
      var defPrompt = state.agent?.defaultPrompt || "";
      if (defPrompt) promptArea.value = defPrompt;
      state.agent = await ipc.invoke(CH.agentSetConfig, { prompt: defPrompt });
      syncCodeUi();
      toast("Default prompt restored");
    });
    saveActs.appendChild(saveCodeBtn);
    saveActs.appendChild(resetPromptBtn);
    view.appendChild(saveActs);

    view.appendChild(h("div", "fr-sec", "Skills & MCP Servers"));

    var skillCard = h("div", "fr-skill-card");
    var skillHead = h("div", "fr-skill-card-head");
    var skillTitleEl = h("span", null, "Create / Import Custom Skill");
    var skillCancelEditBtn = h("button", "fr-mini", "Cancel edit");
    skillCancelEditBtn.type = "button";
    skillCancelEditBtn.style.display = "none";
    skillHead.appendChild(skillTitleEl);
    skillHead.appendChild(skillCancelEditBtn);
    skillCard.appendChild(skillHead);

    var skillNameIn = h("input", "fr-input");
    skillNameIn.id = "fr-skill-name";
    skillNameIn.placeholder = "Skill name (e.g. Code Reviewer)";
    var skillDescIn = h("input", "fr-input");
    skillDescIn.id = "fr-skill-desc";
    skillDescIn.placeholder = "Short description (optional)";
    var skillBodyIn = h("textarea", "fr-textarea");
    skillBodyIn.id = "fr-skill-body";
    skillBodyIn.style.minHeight = "96px";
    skillBodyIn.placeholder = "Write SKILL.md instructions or import a .md file…";

    var skillActLabel = h("label", "fr-check");
    var skillActCheck = h("input");
    skillActCheck.type = "checkbox";
    skillActCheck.id = "fr-skill-activate";
    skillActCheck.checked = true;
    skillActLabel.appendChild(skillActCheck);
    skillActLabel.appendChild(h("span", null, "Activate immediately"));

    var skillFileInput = h("input");
    skillFileInput.type = "file";
    skillFileInput.accept = ".md,.markdown,.txt";
    skillFileInput.style.display = "none";

    var skillActs = h("div", "fr-actions");
    skillActs.style.marginTop = "2px";
    var importSkillBtn = h("button", "fr-btn", "Import .md");
    importSkillBtn.type = "button";
    importSkillBtn.addEventListener("click", function () {
      skillFileInput.value = "";
      skillFileInput.click();
    });
    skillFileInput.addEventListener("change", async function () {
      var f = skillFileInput.files && skillFileInput.files[0];
      if (!f) return;
      try {
        var txt = await f.text();
        var cleanTxt = String(txt || "").trim();
        var fm = cleanTxt.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n([\s\S]*)$/);
        var parsedName = "";
        var parsedDesc = "";
        var bodyTxt = cleanTxt;
        if (fm) {
          var nmMatch = fm[1].match(/^name:\s*(.+)$/m);
          var dsMatch = fm[1].match(/^description:\s*(.+)$/m);
          if (nmMatch) parsedName = nmMatch[1].trim().replace(/^["']|["']$/g, "");
          if (dsMatch) parsedDesc = dsMatch[1].trim().replace(/^["']|["']$/g, "");
          bodyTxt = fm[2].trim();
        }
        if (!parsedName) {
          parsedName = String(f.name || "Imported Skill").replace(/\.(md|markdown|txt)$/i, "");
        }
        skillNameIn.value = parsedName;
        if (parsedDesc) skillDescIn.value = parsedDesc;
        skillBodyIn.value = bodyTxt;
        toast("Imported " + f.name);
      } catch (err) {
        toast(err?.message || "Failed to read .md file");
      }
    });

    var saveSkillBtn = h("button", "fr-btn fr-primary", "Save Custom Skill");
    saveSkillBtn.id = "fr-skill-save-btn";
    saveSkillBtn.type = "button";

    function resetSkillForm() {
      state.editingSkillId = null;
      skillTitleEl.textContent = "Create / Import Custom Skill";
      skillCancelEditBtn.style.display = "none";
      skillNameIn.value = "";
      skillDescIn.value = "";
      skillBodyIn.value = "";
      skillActCheck.checked = true;
      saveSkillBtn.textContent = "Save Custom Skill";
    }
    skillCancelEditBtn.addEventListener("click", resetSkillForm);

    saveSkillBtn.addEventListener("click", async function () {
      var nm = skillNameIn.value.trim();
      var desc = skillDescIn.value.trim();
      var inst = skillBodyIn.value.trim();
      if (!nm) { skillNameIn.focus(); toast("Enter a skill name"); return; }
      if (!inst) { skillBodyIn.focus(); toast("Enter skill instructions"); return; }
      try {
        await ipc.invoke(CH.agentSkillCreate, {
          id: state.editingSkillId || undefined,
          name: nm,
          description: desc || undefined,
          instructions: inst,
          activate: !!skillActCheck.checked,
        });
        resetSkillForm();
        await refreshAgent();
        toast("Skill saved: " + nm);
      } catch (err) {
        toast(err?.message || "Failed to save skill");
      }
    });

    el.skillForm = {
      card: skillCard,
      titleEl: skillTitleEl,
      cancelBtn: skillCancelEditBtn,
      nameIn: skillNameIn,
      descIn: skillDescIn,
      bodyIn: skillBodyIn,
      actCheck: skillActCheck,
      saveBtn: saveSkillBtn,
    };

    skillActs.appendChild(saveSkillBtn);
    skillActs.appendChild(importSkillBtn);
    skillCard.appendChild(skillNameIn);
    skillCard.appendChild(skillDescIn);
    skillCard.appendChild(skillBodyIn);
    skillCard.appendChild(skillActLabel);
    skillCard.appendChild(skillFileInput);
    skillCard.appendChild(skillActs);
    view.appendChild(skillCard);

    el.codeIntegrations = h("div");
    view.appendChild(el.codeIntegrations);
  }

  var TOOL_VERBS = {
    run_command: ["Running command", "Ran command"],
    Bash: ["Running command", "Ran command"],
    bash: ["Running command", "Ran command"],
    BashTool: ["Running command", "Ran command"],
    PowerShell: ["Running command", "Ran command"],
    edit_file: ["Editing", "Edited"],
    Edit: ["Editing", "Edited"],
    edit: ["Editing", "Edited"],
    multi_edit: ["Editing", "Edited"],
    MultiEdit: ["Editing", "Edited"],
    write_file: ["Creating", "Created"],
    Write: ["Creating", "Created"],
    write: ["Creating", "Created"],
    write_files: ["Writing files", "Wrote files"],
    read_file: ["Reading", "Read"],
    Read: ["Reading", "Read"],
    read: ["Reading", "Read"],
    read_files: ["Reading files", "Read files"],
    list_files: ["Listing directory contents", "Listed directory contents"],
    LS: ["Listing directory contents", "Listed directory contents"],
    directory_tree: ["Mapping tree", "Mapped tree"],
    search_files: ["Searching files", "Searched files"],
    grep: ["Searching files", "Searched files"],
    Grep: ["Searching files", "Searched files"],
    find_files: ["Finding files", "Found files"],
    glob: ["Finding files", "Found files"],
    Glob: ["Finding files", "Found files"],
    file_info: ["Checking file", "Checked file"],
    create_directory: ["Creating folder", "Created folder"],
    copy_file: ["Copying file", "Copied file"],
    move_file: ["Moving file", "Moved file"],
    system_info: ["Checking installed runtime versions", "Checked installed runtime versions"],
    batch_actions: ["Running parallel batch", "Completed batch"],
    web_fetch: ["Fetching web resource", "Fetched resource"],
    WebFetch: ["Fetching web resource", "Fetched resource"],
    create_skill: ["Creating skill", "Created skill"],
    list_skills: ["Checking skills", "Listed skills"],
    update_self_memory: ["Updating memory", "Saved memory"],
    create_mcp_server: ["Connecting MCP server", "Connected MCP server"],
    connect_app: ["Linking app", "Linked app"],
    open_app_settings: ["Opening settings", "Opened settings"],
    brain_write: ["Updating OptiGehirn", "Saved to OptiGehirn"],
    brain_read: ["Reading OptiGehirn", "Read OptiGehirn"],
    brain_search: ["Searching OptiGehirn", "Searched OptiGehirn"],
    ask_user_question: ["Asking a question", "Asked a question"],
    AskUserQuestion: ["Asking a question", "Asked a question"],
    todo_write: ["Updating the plan", "Updated tasks"],
    TodoWrite: ["Updating the plan", "Updated tasks"],
    enter_plan_mode: ["Starting a plan", "Entered plan mode"],
    EnterPlanMode: ["Starting a plan", "Entered plan mode"],
    exit_plan_mode: ["Proposing a plan", "Proposed plan"],
    ExitPlanMode: ["Proposing a plan", "Proposed plan"],
    propose_plan: ["Proposing a plan", "Proposed plan"],
  };

  function svgBrain() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M9.5 4.5a3 3 0 0 0-5.2 2A3.2 3.2 0 0 0 3 11.7a3.2 3.2 0 0 0 1.8 5.2A3 3 0 0 0 9.5 19.5V4.5Z"/>' +
      '<path d="M14.5 4.5a3 3 0 0 1 5.2 2A3.2 3.2 0 0 1 21 11.7a3.2 3.2 0 0 1-1.8 5.2 3 3 0 0 1-4.7 2.6V4.5Z"/>' +
      '<path d="M9.5 8.5h-2M9.5 14h-2.5M14.5 8.5h2M14.5 14h2.5"/>' +
      '</svg>';
  }

  function cdsDotsHtml() {
    return '<span class="forma-spinner" aria-hidden="true"></span>';
  }

  function rowIconHtml(stateName, toolName) {
    if (stateName === "running") return cdsDotsHtml();
    return '<span class="forma-row-dot' + (stateName === "error" ? " is-err" : "") + '" aria-hidden="true"></span>';
  }

  function formatElapsedCompact(ms) {
    var sec = Math.max(0, Math.floor((ms || 0) / 1000));
    if (sec >= 60) {
      var m = Math.floor(sec / 60);
      var s = sec % 60;
      return m + "m " + (s < 10 ? "0" : "") + s + "s";
    }
    return ((ms || 0) / 1000).toFixed(1) + "s";
  }

  function findChatSendButton() {
    var btns = document.querySelectorAll('button[aria-label*="Send" i], button[data-testid*="send" i], button[type="submit"]');
    for (var i = 0; i < btns.length; i += 1) {
      if (!btns[i].closest("#fr-root")) return btns[i];
    }
    return null;
  }

  function sendChatMessage(text) {
    var pm = document.querySelector(".ProseMirror");
    if (!pm) return false;
    try {
      pm.focus();
      var sel = window.getSelection();
      var range = document.createRange();
      range.selectNodeContents(pm);
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand("insertText", false, String(text || ""));
    } catch {
      pm.textContent = String(text || "");
      pm.dispatchEvent(new Event("input", { bubbles: true }));
    }
    setTimeout(function () {
      var sb = findChatSendButton();
      if (sb && !sb.disabled) sb.click();
      else {
        pm.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      }
    }, 90);
    return true;
  }

  function renderQuestionCard(card) {
    var slot = resolveAssistantMount();
    if (!slot || !card || !Array.isArray(card.questions)) return;
    state.activeQuestion = card;
    slot.querySelectorAll(".forma-q-card").forEach(function (n) { n.remove(); });
    var wrap = h("div", "forma-q-card");
    wrap.dataset.requestId = card.requestId || "";
    var answers = {};
    var otherTexts = {};
    var blocks = [];

    card.questions.forEach(function (q, qIdx) {
      var blk = h("div", "forma-q-block");
      if (q.header) blk.appendChild(h("div", "forma-q-header", q.header));
      blk.appendChild(h("div", "forma-q-text", q.question));
      var optsEl = h("div", "forma-q-opts");
      answers[qIdx] = q.multiSelect ? [] : "";

      q.options.forEach(function (opt) {
        var btn = h("button", "forma-q-opt");
        btn.type = "button";
        btn.appendChild(h("span", "forma-q-opt-lbl", opt.label));
        if (opt.description) btn.appendChild(h("span", "forma-q-opt-desc", opt.description));
        btn.addEventListener("click", function () {
          if (q.multiSelect) {
            var arr = answers[qIdx];
            var ix = arr.indexOf(opt.label);
            if (ix >= 0) { arr.splice(ix, 1); btn.classList.remove("is-selected"); }
            else { arr.push(opt.label); btn.classList.add("is-selected"); }
          } else {
            optsEl.querySelectorAll(".forma-q-opt").forEach(function (b) { b.classList.remove("is-selected"); });
            btn.classList.add("is-selected");
            answers[qIdx] = opt.label;
          }
        });
        optsEl.appendChild(btn);
      });

      var otherIn = document.createElement("input");
      otherIn.type = "text";
      otherIn.className = "forma-q-other";
      otherIn.placeholder = "Other (type custom answer)…";
      otherIn.addEventListener("input", function () {
        otherTexts[qIdx] = otherIn.value.trim();
        if (!q.multiSelect && otherTexts[qIdx]) {
          optsEl.querySelectorAll(".forma-q-opt").forEach(function (b) { b.classList.remove("is-selected"); });
          answers[qIdx] = "";
        }
      });
      optsEl.appendChild(otherIn);
      blk.appendChild(optsEl);
      blocks.push(blk);
      wrap.appendChild(blk);
    });

    var foot = h("div", "forma-q-foot");
    var skipBtn = h("button", "forma-q-btn", "Skip");
    skipBtn.type = "button";
    skipBtn.addEventListener("click", function () {
      wrap.innerHTML = '<div class="forma-q-submitted">Skipped clarification questions.</div>';
    });
    var subBtn = h("button", "forma-q-btn primary", "Submit answers");
    subBtn.type = "button";
    subBtn.addEventListener("click", function () {
      var summaryLines = [];
      card.questions.forEach(function (q, qIdx) {
        var val = otherTexts[qIdx]
          ? (Array.isArray(answers[qIdx]) ? answers[qIdx].concat([otherTexts[qIdx]]).join(", ") : otherTexts[qIdx])
          : (Array.isArray(answers[qIdx]) ? answers[qIdx].join(", ") : (answers[qIdx] || q.options[0]?.label || ""));
        summaryLines.push((q.header || q.question) + ": " + val);
      });
      var formatted = "[FORMA_QUESTION_ANSWER]\n" + summaryLines.join("\n") + "\nProceed cleanly based on these selections.";
      wrap.innerHTML = '<div class="forma-q-submitted">✓ Answered: ' + summaryLines.join(" · ").replace(/</g, "&lt;") + "</div>";
      sendChatMessage(formatted);
    });
    foot.appendChild(skipBtn);
    foot.appendChild(subBtn);
    wrap.appendChild(foot);
    slot.appendChild(wrap);
  }

  function renderPlanCard(proposal) {
    var slot = resolveAssistantMount();
    if (!slot || !proposal) return;
    state.activePlan = proposal;
    slot.querySelectorAll(".forma-plan-card").forEach(function (n) { n.remove(); });
    var wrap = h("div", "forma-plan-card is-open");
    var head = h("button", "forma-plan-head");
    head.type = "button";
    head.innerHTML = svgPen() + '<span>' + (proposal.title || "Proposed plan").replace(/</g, "&lt;") + '</span><span style="margin-left:auto;opacity:.6">▾</span>';
    head.addEventListener("click", function () { wrap.classList.toggle("is-open"); });
    var body = h("div", "forma-plan-body", proposal.plan || "");
    var foot = h("div", "forma-plan-foot");
    var keepBtn = h("button", "forma-q-btn", "Keep planning");
    keepBtn.type = "button";
    keepBtn.addEventListener("click", function () {
      sendChatMessage("Keep refining the plan — let's adjust before implementing.");
    });
    var approveBtn = h("button", "forma-q-btn primary", "Approve plan");
    approveBtn.type = "button";
    approveBtn.addEventListener("click", async function () {
      try {
        state.agent = await ipc.invoke(CH.agentSetConfig, { mode: "full" });
        syncCodeUi();
      } catch {}
      approveBtn.disabled = true;
      approveBtn.textContent = "Approved ✓";
      wrap.classList.remove("is-open");
      sendChatMessage("Plan approved (Full access enabled). Implement the proposed plan step-by-step now.");
    });
    foot.appendChild(keepBtn);
    foot.appendChild(approveBtn);
    wrap.appendChild(head);
    wrap.appendChild(body);
    wrap.appendChild(foot);
    slot.appendChild(wrap);
  }

  function renderTodosCard(todos) {
    var slot = resolveAssistantMount();
    if (!slot) return;
    state.todos = Array.isArray(todos) ? todos : [];
    var card = slot.querySelector(":scope > .forma-todo-card");
    if (!state.todos.length) {
      if (card) card.remove();
      return;
    }
    if (!card) {
      card = h("div", "forma-todo-card");
      slot.appendChild(card);
    }
    card.textContent = "";
    state.todos.forEach(function (t) {
      var item = h("div", "forma-todo-item is-" + (t.status || "pending"));
      var chk = h("span", "forma-todo-check", t.status === "completed" ? "✓" : t.status === "in_progress" ? "●" : "");
      var txt = t.status === "in_progress" && t.activeForm ? t.activeForm : t.content;
      item.appendChild(chk);
      item.appendChild(h("span", null, txt));
      card.appendChild(item);
    });
  }

  async function openDiffModal(relPath) {
    var modal = el.diffModal;
    if (!modal) return;
    var activeChatId = (location.pathname.match(/\/chat\/([a-f0-9-]{8,})/i) || [])[1] || "default";
    var data = null;
    try { data = await ipc.invoke(CH.agentFileDiff, { chatId: activeChatId, path: relPath }); } catch {}
    if (!data) {
      try { data = await ipc.invoke(CH.agentFileDiff, { chatId: "default", path: relPath }); } catch {}
    }
    var titleEl = modal.querySelector(".forma-diff-title");
    var statsEl = modal.querySelector(".forma-diff-stats");
    var bodyEl = modal.querySelector(".forma-diff-body");
    if (titleEl) titleEl.textContent = relPath;
    if (statsEl) {
      statsEl.innerHTML = data
        ? '<span class="forma-diff-add">+' + (data.added || 0) + '</span> <span class="forma-diff-del">-' + (data.removed || 0) + "</span>"
        : "";
    }
    if (bodyEl) {
      bodyEl.textContent = "";
      if (!data) {
        bodyEl.appendChild(h("div", "forma-diff-line ctx", "Diff snapshot unavailable."));
      } else {
        var beforeLines = String(data.before || "").split(/\r?\n/);
        var afterLines = String(data.after || "").split(/\r?\n/);
        var maxLines = Math.min(260, Math.max(beforeLines.length, afterLines.length));
        if (!data.before) {
          afterLines.slice(0, 260).forEach(function (l) { bodyEl.appendChild(h("div", "forma-diff-line add", "+ " + l)); });
        } else {
          for (var i = 0; i < maxLines; i += 1) {
            var bL = beforeLines[i];
            var aL = afterLines[i];
            if (bL === aL) {
              if (aL !== undefined) bodyEl.appendChild(h("div", "forma-diff-line ctx", "  " + aL));
            } else {
              if (bL !== undefined) bodyEl.appendChild(h("div", "forma-diff-line del", "- " + bL));
              if (aL !== undefined) bodyEl.appendChild(h("div", "forma-diff-line add", "+ " + aL));
            }
          }
        }
      }
    }
    modal.classList.add("is-open");
  }

  function renderTurnFilesBar() {
    var bar = el.turnFilesBar;
    if (!bar) return;
    var tf = state.turnFilesState;
    if (!tf || !Array.isArray(tf.files) || !tf.files.length) {
      bar.classList.remove("is-visible");
      trackButton();
      return;
    }
    var count = tf.files.length;
    var allCreated = tf.files.every(function (f) { return f.action === "created"; });
    var verb = allCreated ? "Created" : "Edited";
    var lbl = bar.querySelector(".forma-tf-label");
    if (lbl) lbl.textContent = verb + " " + count + (count === 1 ? " file" : " files");
    var tots = bar.querySelector(".forma-tf-totals");
    if (tots) {
      tots.innerHTML =
        '<span class="forma-diff-add">+' + (tf.totals?.added || 0) + "</span>" +
        '<span class="forma-diff-del">-' + (tf.totals?.removed || 0) + "</span>";
    }
    var listEl = bar.querySelector(".forma-tf-list");
    if (listEl) {
      listEl.textContent = "";
      tf.files.forEach(function (f) {
        var rowBtn = h("button", "forma-tf-row");
        rowBtn.type = "button";
        rowBtn.appendChild(h("span", "forma-tf-path", f.path));
        var dSpan = h("span", "forma-tf-totals");
        dSpan.innerHTML = '<span class="forma-diff-add">+' + (f.added || 0) + '</span><span class="forma-diff-del">-' + (f.removed || 0) + "</span>";
        rowBtn.appendChild(dSpan);
        rowBtn.addEventListener("click", function () { openDiffModal(f.path); });
        listEl.appendChild(rowBtn);
      });
    }
    bar.classList.add("is-visible");
    trackButton();
  }

  var SLASH_COMMANDS = [
    { cmd: "/plan", desc: "Switch to Plan mode (inspect read-only before coding)", action: "mode", val: "plan" },
    { cmd: "/full", desc: "Switch to Full access (bypass confirmations)", action: "mode", val: "full" },
    { cmd: "/ask", desc: "Switch to Ask edits confirmation mode", action: "mode", val: "confirm" },
    { cmd: "/read", desc: "Switch to Read-only inspection mode", action: "mode", val: "read" },
    { cmd: "/undo", desc: "Undo all file edits from the current turn", action: "undo" },
    { cmd: "/files", desc: "Toggle the Edited files bar", action: "toggleFiles" },
    { cmd: "/skills", desc: "Open Forma Code skills & integrations", action: "openTab", val: "code" },
    { cmd: "/tools", desc: "Open Forma Code workspace & tool settings", action: "openTab", val: "code" },
    { cmd: "/checkpoint 5", desc: "Write a progress summary every 5 commands (no pause)", action: "cadence", val: 5 },
    { cmd: "/checkpoint 10", desc: "Write a progress summary every 10 commands (no pause)", action: "cadence", val: 10 },
    { cmd: "/clear-files", desc: "Dismiss the edited files bar", action: "clearFiles" },
    { cmd: "/compact", desc: "Ask Claude to summarize & continue cleanly", action: "prompt", val: "Summarize our exact progress cleanly in 5 bullets and confirm the next action." },
  ];

  async function runSlashCommand(item) {
    if (!item) return;
    var pm = document.querySelector(".ProseMirror");
    if (pm) {
      pm.focus();
      try {
        var sel = window.getSelection();
        var r = document.createRange();
        r.selectNodeContents(pm);
        sel.removeAllRanges();
        sel.addRange(r);
        document.execCommand("insertText", false, "");
      } catch {}
    }
    state.slashOpen = false;
    if (el.slashMenu) el.slashMenu.classList.remove("is-open");

    if (item.action === "mode") {
      state.agent = await ipc.invoke(CH.agentSetConfig, { mode: item.val });
      syncCodeUi();
      toast("Mode: " + item.cmd.slice(1));
    } else if (item.action === "undo") {
      var chatId = (location.pathname.match(/\/chat\/([a-f0-9-]{8,})/i) || [])[1] || "default";
      var res = await ipc.invoke(CH.agentUndoTurn, { chatId });
      toast("Restored " + ((res?.restored?.length || 0) + (res?.removed?.length || 0)) + " file(s)");
    } else if (item.action === "toggleFiles") {
      if (el.turnFilesBar) el.turnFilesBar.classList.toggle("is-expanded");
    } else if (item.action === "clearFiles") {
      var cid = (location.pathname.match(/\/chat\/([a-f0-9-]{8,})/i) || [])[1] || "default";
      await ipc.invoke(CH.agentClearTurnFiles, cid);
    } else if (item.action === "openTab") {
      state.tab = item.val;
      openPanel();
    } else if (item.action === "cadence") {
      state.agent = await ipc.invoke(CH.agentSetConfig, { summaryEveryN: item.val });
      syncCodeUi();
      toast("Pause & Reflect cadence: every " + item.val + " commands");
    } else if (item.action === "prompt") {
      sendChatMessage(item.val);
    }
  }

  function renderSlashMenu(query) {
    var menu = el.slashMenu;
    if (!menu) return;
    var q = String(query || "").toLowerCase();
    var matches = SLASH_COMMANDS.filter(function (c) { return c.cmd.toLowerCase().startsWith(q) || c.desc.toLowerCase().includes(q.slice(1)); });
    state.slashMatches = matches;
    if (!matches.length) {
      state.slashOpen = false;
      menu.classList.remove("is-open");
      return;
    }
    if (state.slashIdx >= matches.length) state.slashIdx = 0;
    menu.textContent = "";
    matches.forEach(function (it, idx) {
      var btn = h("button", "forma-slash-item" + (idx === state.slashIdx ? " is-active" : ""));
      btn.type = "button";
      btn.appendChild(h("span", "forma-slash-cmd", it.cmd));
      btn.appendChild(h("span", "forma-slash-desc", it.desc));
      btn.addEventListener("mousedown", function (e) { e.preventDefault(); });
      btn.addEventListener("click", function () { runSlashCommand(it); });
      menu.appendChild(btn);
    });
    state.slashOpen = true;
    menu.classList.add("is-open");
  }

  function bindSlashInput(pm) {
    if (!pm || pm.dataset.formaSlashBound === "1") return;
    pm.dataset.formaSlashBound = "1";
    pm.addEventListener("input", function () {
      var txt = (pm.innerText || "").trim();
      if (txt.startsWith("/") && !txt.includes("\n") && txt.length <= 24) {
        renderSlashMenu(txt);
        trackButton();
      } else if (state.slashOpen) {
        state.slashOpen = false;
        if (el.slashMenu) el.slashMenu.classList.remove("is-open");
      }
    });
    pm.addEventListener("keydown", function (e) {
      if (!state.slashOpen || !state.slashMatches.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        state.slashIdx = (state.slashIdx + 1) % state.slashMatches.length;
        renderSlashMenu((pm.innerText || "").trim());
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        state.slashIdx = (state.slashIdx - 1 + state.slashMatches.length) % state.slashMatches.length;
        renderSlashMenu((pm.innerText || "").trim());
      } else if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        runSlashCommand(state.slashMatches[state.slashIdx]);
      } else if (e.key === "Escape") {
        state.slashOpen = false;
        if (el.slashMenu) el.slashMenu.classList.remove("is-open");
      }
    }, true);
  }

  function svgTerm() { return '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M4.8 6.5 7 8.4 4.8 10.3M8.2 10.3h3" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>'; }
  function svgPen() { return '<svg viewBox="0 0 16 16"><path d="M10.8 2.6a1.4 1.4 0 0 1 2 2l-7 7L3 12.5l.9-2.8 7-7Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/></svg>'; }
  function svgWrite() { return '<svg viewBox="0 0 16 16"><path d="M4 2.3h5.2L12.5 5.6v8.1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3.3a1 1 0 0 1 1-1Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M6.2 9.5h3.6M8 7.7v3.6" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>'; }
  function svgEye() { return '<svg viewBox="0 0 16 16"><path d="M1.8 8s2.3-4.2 6.2-4.2S14.2 8 14.2 8s-2.3 4.2-6.2 4.2S1.8 8 1.8 8Z" fill="none" stroke="currentColor" stroke-width="1.25"/><circle cx="8" cy="8" r="1.7" fill="none" stroke="currentColor" stroke-width="1.25"/></svg>'; }
  function svgDir() { return '<svg viewBox="0 0 16 16"><path d="M2.2 4.2a1.2 1.2 0 0 1 1.2-1.2h3l1.3 1.4h4.9a1.2 1.2 0 0 1 1.2 1.2v6.2a1.2 1.2 0 0 1-1.2 1.2H3.4a1.2 1.2 0 0 1-1.2-1.2V4.2Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/></svg>'; }
  function svgFind() { return '<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.1" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="m10.1 10.1 3.4 3.4" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>'; }
  function svgSpark() { return '<svg viewBox="0 0 16 16"><path d="M8 2.1 9.5 6.5 13.9 8 9.5 9.5 8 13.9 6.5 9.5 2.1 8 6.5 6.5Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>'; }
  function svgLink() { return '<svg viewBox="0 0 16 16"><path d="M6.4 9.6 9.6 6.4M5 11.4 3.8 12.6a2.3 2.3 0 0 1-3.2 0 2.3 2.3 0 0 1 0-3.2L3 7a2.3 2.3 0 0 1 3.2 0M11 4.6l1.2-1.2a2.3 2.3 0 0 1 3.2 0 2.3 2.3 0 0 1 0 3.2L13 9a2.3 2.3 0 0 1-3.2 0" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>'; }
  function svgGear() { return '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M8 2.1v1.4M8 12.5v1.4M2.1 8h1.4M12.5 8h1.4M3.8 3.8l1 1M11.2 11.2l1 1M12.2 3.8l-1 1M4.8 11.2l-1 1" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>'; }
  function svgBolt() { return '<svg viewBox="0 0 16 16"><path d="M9.2 1.8 3.8 8.9h4.1l-1.1 5.3 5.4-7.1H8.1l1.1-5.3Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>'; }
  function svgGlobe() { return '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.2"/><ellipse cx="8" cy="8" rx="2.5" ry="5.6" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M2.6 8h10.8" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>'; }
  function svgSys() { return '<svg viewBox="0 0 16 16"><rect x="4" y="4" width="8" height="8" rx="1.3" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M6.2 2v2M9.8 2v2M6.2 12v2M9.8 12v2M2 6.2h2M2 9.8h2M12 6.2h2M12 9.8h2" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/></svg>'; }

  function toolKind(name) {
    if (["run_command", "Bash", "bash", "BashTool", "PowerShell"].includes(name)) return "cmd";
    if (name === "batch_actions") return "batch";
    if (["web_fetch", "WebFetch"].includes(name)) return "web";
    if (["open_app_settings", "ask_user_question", "AskUserQuestion", "enter_plan_mode", "EnterPlanMode", "exit_plan_mode", "ExitPlanMode", "propose_plan"].includes(name)) return "settings";
    if (["create_skill", "list_skills", "update_self_memory", "todo_write", "TodoWrite"].includes(name)) return "skill";
    if (["create_mcp_server", "connect_app"].includes(name)) return "connect";
    if (["edit_file", "Edit", "edit", "multi_edit", "MultiEdit"].includes(name)) return "edit";
    if (["write_file", "Write", "write", "write_files", "create_directory", "copy_file", "move_file"].includes(name)) return "write";
    if (["read_file", "Read", "read", "read_files", "file_info"].includes(name)) return "read";
    if (["search_files", "grep", "Grep", "find_files", "glob", "Glob"].includes(name)) return "search";
    if (["list_files", "LS", "directory_tree"].includes(name)) return "folder";
    if (["brain_write", "brain_read", "brain_search"].includes(name)) return "brain";
    return "sys";
  }

  function svgTool(name) {
    var k = toolKind(name);
    if (k === "cmd") return svgTerm();
    if (k === "batch") return svgBolt();
    if (k === "web") return svgGlobe();
    if (k === "settings") return svgGear();
    if (k === "skill") return svgSpark();
    if (k === "connect") return svgLink();
    if (k === "edit") return svgPen();
    if (k === "write") return svgWrite();
    if (k === "read") return svgEye();
    if (k === "search") return svgFind();
    if (k === "folder") return svgDir();
    if (k === "brain") return svgBrain();
    return svgSys();
  }

  function fmtDur(ms) {
    if (ms == null) return "";
    return ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(1) + " s";
  }

  function describeCommand(cmd, purpose) {
    if (purpose && String(purpose).trim()) return String(purpose).trim();
    var s = String(cmd || "").trim();
    if (!s) return "Shell task";
    if (/git\s+(status|diff|log|branch)/i.test(s)) return "Checking repository state";
    if (/Get-Process|tasklist/i.test(s)) return "Checking running processes";
    if (/Get-CimInstance|Get-PSDrive|Get-Volume/i.test(s)) return "Inspecting hardware & disks";
    if (/Get-ChildItem|dir\b|ls\b/i.test(s)) return "Listing folder contents";
    return s.length > 52 ? s.slice(0, 52) + "…" : s;
  }

  var TOOL_SHORT = {
    run_command: "Bash", Bash: "Bash", bash: "Bash", BashTool: "Bash", PowerShell: "Bash",
    read_file: "Read", read_files: "Read", Read: "Read", read: "Read",
    write_file: "Write", write_files: "Write", Write: "Write", write: "Write",
    edit_file: "Edit", multi_edit: "Edit", Edit: "Edit", edit: "Edit", MultiEdit: "Edit",
    list_files: "List", LS: "List", directory_tree: "Tree",
    search_files: "Grep", grep: "Grep", Grep: "Grep",
    find_files: "Glob", glob: "Glob", Glob: "Glob",
    file_info: "Info", system_info: "System", batch_actions: "Batch",
    web_fetch: "Fetch", WebFetch: "Fetch",
    brain_read: "Brain", brain_write: "Brain", brain_search: "Brain",
    todo_write: "Todo", TodoWrite: "Todo",
    ask_user_question: "Ask", AskUserQuestion: "Ask",
    create_skill: "Skill", list_skills: "Skill", update_self_memory: "Memory",
    create_mcp_server: "MCP", connect_app: "App", open_app_settings: "App",
    enter_plan_mode: "Plan", exit_plan_mode: "Plan", propose_plan: "Plan",
  };

  function toolShort(name) {
    return TOOL_SHORT[name] || String(name || "tool").replace(/_/g, " ");
  }

  function formatRowLabel(rec) {
    var a = rec.args || {};
    var name = rec.name || "";
    var raw = "";
    if (["run_command", "Bash", "bash", "BashTool", "PowerShell"].includes(name)) {
      raw = a.command || a.purpose || "";
    } else if (["web_fetch", "WebFetch"].includes(name)) {
      raw = a.url || a.query || "";
    } else if (["search_files", "grep", "Grep", "find_files", "glob", "Glob"].includes(name)) {
      raw = a.pattern || a.query || a.path || "";
    } else if (["todo_write", "TodoWrite"].includes(name)) {
      raw = Array.isArray(a.todos) ? a.todos.length + " tasks" : "";
    } else if (["ask_user_question", "AskUserQuestion"].includes(name)) {
      raw = a.question || "";
    } else if (["brain_read", "brain_write", "brain_search"].includes(name)) {
      raw = a.query || a.label || a.id || "";
    } else {
      raw = a.path || a.name || a.app || a.target || a.destination || a.query || a.pattern ||
        (Array.isArray(a.paths) ? a.paths.length + " files" : "") || "";
    }
    raw = String(raw || "").replace(/\s+/g, " ").trim();
    if (raw.length > 92) raw = raw.slice(0, 92) + "…";
    return raw;
  }

  function ensureSlotChildrenOrder(slot) {
    if (!slot || !slot.isConnected) return;
    var thinkCard = slot.querySelector(":scope > .forma-thinking-card");
    if (thinkCard && slot.firstElementChild !== thinkCard) {
      slot.prepend(thinkCard);
    }
  }

  function insertSlotInOrder(container, slot) {
    // Keep rows above the final answer prose. On the first tool call no prose
    // has text yet, so the slot simply lands after the thought status line.
    var kids = Array.prototype.slice.call(container.children);
    for (var i = kids.length - 1; i >= 0; i -= 1) {
      var k = kids[i];
      if (k === slot) continue;
      var p = k.classList && k.classList.contains("prose") ? k : k.querySelector ? k.querySelector(".prose") : null;
      if (p && (p.textContent || "").trim().length > 0) {
        container.insertBefore(slot, k);
        return;
      }
    }
    container.appendChild(slot);
  }

  function ensureSlot(container) {
    if (!container || !container.isConnected) return null;
    var slot = state.mountSlot;
    var created = false;
    if (!slot || !slot.isConnected || slot.parentElement !== container) {
      slot = container.querySelector(":scope > .forma-msg-slot") || container.querySelector(".forma-msg-slot");
      if (!slot) {
        slot = document.createElement("div");
        slot.className = "forma-msg-slot";
        // Append-only placement: new rows grow downward instead of pushing
        // streaming text around.
        insertSlotInOrder(container, slot);
        created = true;
      } else if (slot.parentElement !== container) {
        insertSlotInOrder(container, slot);
      }
      state.mountSlot = slot;
      state.mountContainer = container;
      slot.dataset.mount = String(container.className || container.tagName || "").slice(0, 60);
      attachSlotObserver(container);
    }
    ensureSlotChildrenOrder(slot);
    if (created && state.toolRecords && state.toolRecords.size && !state.rerenderGuard) {
      state.mountAt = Date.now();
      state.rerenderGuard = true;
      try {
        state.toolRecords.forEach(function (r) {
          if (!r.row || !r.row.isConnected) {
            r.row = null;
            renderInlineRecord(r);
          }
        });
      } finally {
        state.rerenderGuard = false;
      }
    }
    return slot;
  }

  function attachSlotObserver(container) {
    if (!container || state.slotContainer === container) return;
    if (state.slotObs) {
      try { state.slotObs.disconnect(); } catch {}
      state.slotObs = null;
    }
    state.slotContainer = container;
    if (typeof MutationObserver === "function") {
      try {
        var guard = false;
        state.slotObs = new MutationObserver(function () {
          if (guard) return;
          guard = true;
          queueMicrotask(function () {
            guard = false;
            if (state.slotContainer && state.slotContainer.isConnected) {
              ensureSlot(state.slotContainer);
            }
          });
        });
        state.slotObs.observe(container, { childList: true });
      } catch {}
    }
  }

  function contentContainerFor(assistantEl) {
    if (!assistantEl) return null;
    // Direct-child heuristic first: the message is [h3, content column, action
    // bar]. That column is stable, unlike .prose wrappers which stream in and
    // out and used to make every tool call mount into a fresh container.
    var kids = Array.prototype.slice.call(assistantEl.children);
    for (var i = 0; i < kids.length; i += 1) {
      var k = kids[i];
      if (k.tagName === "H3") continue;
      if (k.getAttribute("data-testid") === "message-actions") continue;
      if (k.querySelector && k.querySelector('[data-testid="message-actions"]')) continue;
      if (k.classList && k.classList.contains("forma-msg-slot")) continue;
      return k;
    }
    return assistantEl;
  }

  function scrollGuard(node) {
    // Adding a row must never yank a reader who scrolled up. Capture the chat
    // scroller, then restore its offset (or pin to bottom if it was there).
    var sc = null;
    var p = node && node.parentElement;
    while (p && p !== document.body) {
      var cs = window.getComputedStyle(p);
      if ((cs.overflowY === "auto" || cs.overflowY === "scroll") && p.scrollHeight > p.clientHeight + 4) {
        sc = p;
        break;
      }
      p = p.parentElement;
    }
    if (!sc) return function () {};
    var top = sc.scrollTop;
    var atBottom = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 48;
    return function () {
      if (atBottom) sc.scrollTop = sc.scrollHeight;
      else sc.scrollTop = top;
    };
  }

  function resolveAssistantMount() {
    var now = Date.now();
    if (state.mountSlot && state.mountSlot.isConnected && now - (state.mountAt || 0) < 220) {
      return state.mountSlot;
    }
    var container = null;
    var streamEl = document.querySelector('[data-is-streaming="true"]');
    if (streamEl) {
      if (streamEl.matches('[data-testid="assistant-message"], .font-claude-response, .font-claude-message')) {
        container = streamEl;
      } else {
        container =
          streamEl.querySelector('[data-testid="assistant-message"], .font-claude-response, .font-claude-message') ||
          streamEl.closest('[data-testid="assistant-message"], .font-claude-response, .font-claude-message') ||
          streamEl;
      }
    }
    if (!container) {
      var list = document.querySelectorAll('[data-testid="assistant-message"], .font-claude-response, .font-claude-message');
      if (list.length) container = list[list.length - 1];
    }
    if (!container) return null;
    var mount = contentContainerFor(container);
    var slot = ensureSlot(mount || container);
    state.mountAt = now;
    return slot;
  }

  function clearInlineActivity() {
    state.toolRecords.clear();
    state.activeGroup = null;
    state.thinkingState = null;
    state.thinkingCard = null;
    state.reflectState = null;
    state.todos = [];
    state.activeQuestion = null;
    state.activePlan = null;
    state.turnFilesState = null;
    if (el.turnFilesBar) el.turnFilesBar.classList.remove("is-visible");
    state.liveStreaming = false;
    if (state.slotObs) {
      try { state.slotObs.disconnect(); } catch {}
      state.slotObs = null;
    }
    state.slotContainer = null;
    state.mountSlot = null;
    state.mountContainer = null;
    state.mountAt = 0;
    document.querySelectorAll(".forma-msg-slot").forEach(function (n) { n.remove(); });
    if (el.stripStatus) {
      el.stripStatus.classList.remove("busy");
      el.stripStatus.textContent = state.agent?.toolsCount ? state.agent.toolsCount + " tools ready" : "Code ready";
    }
    if (el.stripStop) el.stripStop.style.display = "none";
  }

  function renderReflectChip() {
    // Cadence summaries are silent progress events. Never inject a chat chip:
    // it reads as a pause and breaks the one-flow transcript.
    var slot = state.mountSlot && state.mountSlot.isConnected ? state.mountSlot : null;
    var stale = slot ? slot.querySelector(":scope > .forma-reflect-pill") : document.querySelector(".forma-reflect-pill");
    if (stale) stale.remove();
  }

  function finalizeRunningTools(finalState) {
    clearDraftTool();
    var targetState = finalState || "done";
    state.toolRecords.forEach(function (r) {
      if (r.state === "running") {
        r.state = targetState;
        if (r.duration == null) r.duration = Math.max(0, Date.now() - (r.startedAt || Date.now()));
        renderInlineRecord(r);
      }
    });
    document.querySelectorAll(".forma-exec-row.running").forEach(function (rowEl) {
      if (rowEl.classList.contains("is-draft")) {
        rowEl.remove();
        return;
      }
      rowEl.classList.remove("running");
      if (!rowEl.classList.contains("error")) rowEl.classList.add(targetState);
      rowEl.dataset.state = rowEl.classList.contains("error") ? "error" : targetState;
      rowEl.querySelectorAll(".forma-live-dot").forEach(function (dot) { dot.remove(); });
    });
    document.querySelectorAll(".forma-exec-group.is-running").forEach(function (grp) {
      grp.classList.remove("is-running");
      updateGroupHeader(grp);
    });
    document.querySelectorAll(".forma-thinking-card.is-active").forEach(function (tc) {
      tc.classList.remove("is-active");
    });
    if (state.slotContainer && state.slotContainer.isConnected) {
      ensureSlot(state.slotContainer);
    }
    if (state.thinkingState && state.thinkingState.active) {
      state.thinkingState.active = false;
      state.thinkingState.endedAt = state.thinkingState.endedAt || Date.now();
    }
    renderThinkingCard();
    if (state.liveTicker) {
      var anyRunning = false;
      state.toolRecords.forEach(function (r) { if (r.state === "running") anyRunning = true; });
      if (!anyRunning && !(state.thinkingState && state.thinkingState.active)) {
        clearInterval(state.liveTicker);
        state.liveTicker = null;
      }
    }
  }

  function updateStripLiveState() {
    var running = false;
    state.toolRecords.forEach(function (r) { if (r.state === "running") running = true; });
    var thinkActive = !!(state.thinkingState && state.thinkingState.active);
    var busy = running || thinkActive;
    if (el.stripStatus) {
      el.stripStatus.classList.toggle("busy", busy);
      var next = "";
      if (running) {
        var cur = Array.from(state.toolRecords.values()).filter(function (r) { return r.state === "running"; }).pop();
        next = cur ? toolShort(cur.name) + "…" : "Working…";
      } else if (thinkActive) {
        next = "Thinking…";
      } else {
        next = (state.agent?.toolsCount || 27) + " tools ready";
      }
      if (el.stripStatus.textContent !== next) el.stripStatus.textContent = next;
    }
    if (el.stripStop) {
      var disp = busy ? "" : "none";
      if (el.stripStop.style.display !== disp) el.stripStop.style.display = disp;
    }
  }

  function summarizeGroup(rows) {
    var active = rows.find(function (r) { return r.dataset.state === "running"; });
    if (active) {
      return "Running " + rows.length + (rows.length === 1 ? " step" : " steps");
    }
    if (rows.length === 1) {
      var only = rows[0];
      var onlyLbl = only.querySelector(".forma-row-label")?.textContent || "";
      return toolShort(only.dataset.name) + (onlyLbl ? " · " + onlyLbl : "");
    }
    var files = 0, cmds = 0, other = 0;
    rows.forEach(function (r) {
      var nm = r.dataset.name || "";
      if (["write_file", "Write", "write", "write_files", "edit_file", "Edit", "edit", "multi_edit", "MultiEdit"].includes(nm)) files += 1;
      else if (["run_command", "Bash", "bash", "BashTool", "PowerShell"].includes(nm)) cmds += 1;
      else other += 1;
    });
    var parts = [];
    if (files) parts.push(files + (files === 1 ? " file" : " files"));
    if (cmds) parts.push(cmds + (cmds === 1 ? " command" : " commands"));
    if (other) parts.push(other + (other === 1 ? " step" : " steps"));
    return parts.join(" · ");
  }

  function updateGroupHeader(group) {
    // Rows are the whole transcript now; the group header is not rendered.
    // Kept as a no-op so streaming paths never rewrite header text.
    if (!group) return;
  }

  function updateRowTimings(rec) {
    if (!rec.row || !rec.row.isConnected) return;
    var metaEl = rec.row.querySelector(".forma-row-meta");
    if (metaEl) {
      var next = rec.state === "running"
        ? ""
        : rec.state === "error"
          ? "failed"
          : rec.duration != null
            ? fmtDur(rec.duration)
            : "";
      if (metaEl.textContent !== next) metaEl.textContent = next;
    }
    if (rec.name === "run_command") {
      var stEl = rec.row.querySelector(".forma-shell-status");
      if (stEl) {
        var line =
          rec.state === "running"
            ? "Running"
            : rec.state === "error"
              ? "Failed" + (rec.message ? " · " + rec.message : "")
              : "Exit 0" + (rec.duration != null ? " · " + fmtDur(rec.duration) : "");
        if (stEl.textContent !== line) stEl.textContent = line;
      }
    }
  }

  function renderThinkingCard() {
    // The native app renders its own thought row. Ours duplicated it, and its
    // per-delta textContent rewrites were a major source of jank.
    if (state.thinkingCard && !state.thinkingCard.isConnected) state.thinkingCard = null;
    var stale = document.querySelector(".forma-thinking-card");
    if (stale) stale.remove();
  }
  var renderThinkingBanner = renderThinkingCard;

  function clearDraftTool() {
    document.querySelectorAll(".forma-exec-row.is-draft").forEach(function (d) { d.remove(); });
    if (state.activeGroup) updateGroupHeader(state.activeGroup);
  }

  function renderDraftTool(draft) {
    var slot = resolveAssistantMount();
    if (!slot || !draft) return;
    if (!state.activeGroup || !state.activeGroup.isConnected || state.activeGroup.parentElement !== slot) {
      var g = document.createElement("div");
      g.className = "forma-exec-group is-open";
      g.innerHTML =
        '<button type="button" class="forma-exec-head"><span class="forma-exec-ico">' + svgTool(draft.name) +
        '</span><span class="forma-exec-title">Preparing…</span><span class="forma-exec-live-badge"></span>' +
        '<span class="forma-exec-chev">▾</span></button><div class="forma-exec-body"><div class="forma-exec-list"></div></div>';
      g.querySelector(".forma-exec-head").addEventListener("click", function () { g.classList.toggle("is-open"); });
      slot.appendChild(g);
      if (slot.parentElement) slot.parentElement.classList.add("forma-tool-step");
      ensureSlotChildrenOrder(slot);
      state.activeGroup = g;
    }
    var list = state.activeGroup.querySelector(".forma-exec-list");
    var rowEl = list.querySelector(".forma-exec-row.is-draft");
    if (!rowEl) {
      var restoreScroll = scrollGuard(slot);
      rowEl = document.createElement("div");
      rowEl.className = "forma-exec-row is-draft running";
      rowEl.dataset.state = "running";
      rowEl.dataset.startedAt = String(Date.now());
      rowEl.innerHTML =
        '<button type="button" class="forma-row-btn"><span class="forma-row-ico"></span>' +
        '<span class="forma-row-tool"></span><span class="forma-row-label"></span><span class="forma-row-meta"></span></button>' +
        '<div class="forma-live-box" hidden>' +
        '<div class="forma-live-head"><span class="forma-live-dot"></span><span class="forma-live-title"></span><span class="forma-live-stats"></span></div>' +
        '<pre class="forma-live-code"></pre></div>';
      list.appendChild(rowEl);
      restoreScroll();
    }
    rowEl.dataset.name = draft.name || "tool";
    rowEl.dataset.kind = toolKind(draft.name || "tool");
    var icoEl = rowEl.querySelector(".forma-row-ico");
    if (icoEl && icoEl.dataset.mode !== "spin") {
      icoEl.dataset.mode = "spin";
      icoEl.innerHTML = rowIconHtml("running", draft.name || "tool");
    }
    var toolEl = rowEl.querySelector(".forma-row-tool");
    var shortName = toolShort(draft.name || "tool");
    if (toolEl && toolEl.textContent !== shortName) toolEl.textContent = shortName;

    var tgt = String(draft.target || "").replace(/\s+/g, " ").trim();
    if (tgt.length > 92) tgt = tgt.slice(0, 92) + "…";
    var lblEl = rowEl.querySelector(".forma-row-label");
    var nextLbl = tgt || "…";
    if (lblEl && lblEl.textContent !== nextLbl) lblEl.textContent = nextLbl;

    var metaEl = rowEl.querySelector(".forma-row-meta");
    var nextMeta = draft.linesCount > 0 ? draft.linesCount + " ln" : "";
    if (metaEl && metaEl.textContent !== nextMeta) metaEl.textContent = nextMeta;

    var box = rowEl.querySelector(".forma-live-box");
    // The draft row is a single line. Never auto-open a preview: an appearing
    // and disappearing panel was the biggest source of layout jumps.
    if (box) box.hidden = true;
    updateGroupHeader(state.activeGroup);
  }

  function renderInlineRecord(rec) {
    var slot = resolveAssistantMount();
    if (!slot) return;
    if (!state.activeGroup || !state.activeGroup.isConnected || state.activeGroup.parentElement !== slot) {
      var g = document.createElement("div");
      g.className = "forma-exec-group is-open";
      g.innerHTML =
        '<button type="button" class="forma-exec-head"><span class="forma-exec-ico">' + svgTool(rec.name) +
        '</span><span class="forma-exec-title">Working…</span><span class="forma-exec-live-badge"></span>' +
        '<span class="forma-exec-chev">▾</span></button><div class="forma-exec-body"><div class="forma-exec-list"></div></div>';
      g.querySelector(".forma-exec-head").addEventListener("click", function () { g.classList.toggle("is-open"); updateGroupHeader(g); });
      slot.appendChild(g);
      if (slot.parentElement) slot.parentElement.classList.add("forma-tool-step");
      ensureSlotChildrenOrder(slot);
      state.activeGroup = g;
    }
    var list = state.activeGroup.querySelector(".forma-exec-list");
    // Swap the draft line for the real row in the same frame: removing it
    // earlier made the transcript jump up and back down by one row.
    var draftEl = list.querySelector(".forma-exec-row.is-draft");
    if (draftEl) draftEl.remove();
    var isCmd = ["run_command", "Bash", "bash", "BashTool", "PowerShell"].includes(rec.name);
    var isCodeTool = ["write_file", "Write", "write", "write_files", "edit_file", "Edit", "edit", "multi_edit", "MultiEdit", "create_skill"].includes(rec.name);
    if (!rec.row || !rec.row.isConnected) {
      var restoreScroll = scrollGuard(slot);
      var rowEl = document.createElement("div");
      rowEl.className = "forma-exec-row" + (isCmd ? " is-cmd" : "") + (isCodeTool ? " is-code" : "");
      rowEl.dataset.name = rec.name;
      rowEl.dataset.kind = toolKind(rec.name);
      rowEl.dataset.startedAt = String(rec.startedAt || Date.now());
      rowEl.innerHTML =
        '<button type="button" class="forma-row-btn"><span class="forma-row-ico">' + rowIconHtml(rec.state, rec.name) +
        '</span><span class="forma-row-tool"></span><span class="forma-row-label"></span><span class="forma-diff-badges" hidden></span>' +
        '<span class="forma-row-meta"></span>' + (isCmd || isCodeTool ? '<span class="forma-row-chev">▾</span>' : "") + "</button>";
      if (isCmd) {
        var box = document.createElement("div");
        box.className = "forma-shell-card";
        box.innerHTML =
          '<div class="forma-shell-head"><span>Command</span><span class="forma-shell-kind">' + (rec.args?.shell || "powershell") +
          '</span><button type="button" class="forma-shell-copy">Copy</button></div>' +
          '<div class="forma-shell-cmd"><span class="forma-shell-prompt">$</span><span class="forma-shell-cmd-text"></span></div>' +
          '<pre class="forma-shell-out" hidden></pre><div class="forma-shell-foot"><span class="forma-shell-status"></span></div>';
        box.querySelector(".forma-shell-copy").addEventListener("click", function (ev) {
          ev.stopPropagation();
          try { navigator.clipboard.writeText("$ " + (rec.args?.command || "") + "\n" + (rec.output || "")); ev.target.textContent = "Copied"; setTimeout(function () { ev.target.textContent = "Copy"; }, 1400); } catch {}
        });
        rowEl.appendChild(box);
        rowEl.querySelector(".forma-row-btn").addEventListener("click", function () { rowEl.classList.toggle("is-expanded"); });
      } else if (isCodeTool) {
        var cbox = document.createElement("div");
        cbox.className = "forma-code-card";
        cbox.innerHTML =
          '<div class="forma-shell-head"><span class="forma-code-fname"></span><span class="forma-shell-kind"></span>' +
          '<button type="button" class="forma-shell-copy">Copy</button></div>' +
          '<pre class="forma-code-pre"></pre>';
        cbox.querySelector(".forma-shell-copy").addEventListener("click", function (ev) {
          ev.stopPropagation();
          var codeTxt = rec.args?.codePreview || "";
          if (codeTxt) {
            try { navigator.clipboard.writeText(codeTxt); ev.target.textContent = "Copied"; setTimeout(function () { ev.target.textContent = "Copy"; }, 1400); } catch {}
          }
        });
        rowEl.appendChild(cbox);
        rowEl.querySelector(".forma-row-btn").addEventListener("click", function () { rowEl.classList.toggle("is-expanded"); });
      }
      rec.row = rowEl;
      list.appendChild(rowEl);
      restoreScroll();
    }

    rec.row.dataset.state = rec.state;
    if (rec.duration != null) rec.row.dataset.durationMs = String(rec.duration);
    rec.row.classList.remove("running", "done", "error");
    rec.row.classList.add(rec.state);
    var icoEl = rec.row.querySelector(".forma-row-ico");
    if (icoEl) {
      var wantMode = rec.state === "running" ? "spin" : rec.state === "error" ? "err" : "ico";
      if (icoEl.dataset.mode !== wantMode) {
        icoEl.dataset.mode = wantMode;
        icoEl.innerHTML = rowIconHtml(rec.state, rec.name);
      }
    }
    var toolEl = rec.row.querySelector(".forma-row-tool");
    var shortRec = toolShort(rec.name);
    if (toolEl && toolEl.textContent !== shortRec) toolEl.textContent = shortRec;
    var lblEl = rec.row.querySelector(".forma-row-label");
    if (lblEl) {
      var nextLbl = formatRowLabel(rec);
      if (lblEl.textContent !== nextLbl) lblEl.textContent = nextLbl;
    }
    var diffEl = rec.row.querySelector(".forma-diff-badges");
    var df = rec.diff;
    if (diffEl) {
      if (df && (df.added > 0 || df.removed > 0)) {
        diffEl.textContent = "";
        if (df.added > 0) diffEl.appendChild(h("span", "forma-diff-add", "+" + df.added));
        if (df.removed > 0) diffEl.appendChild(h("span", "forma-diff-del", "-" + df.removed));
        diffEl.hidden = false;
      } else {
        diffEl.hidden = true;
      }
    }
    if (isCmd) {
      var cmdSpan = rec.row.querySelector(".forma-shell-cmd-text");
      if (cmdSpan) cmdSpan.textContent = rec.args?.command || "(command)";
      var outEl = rec.row.querySelector(".forma-shell-out");
      if (outEl && rec.output && outEl.textContent !== rec.output) {
        outEl.textContent = rec.output;
      }
    } else if (isCodeTool) {
      var cpre = rec.row.querySelector(".forma-code-pre");
      var cf = rec.row.querySelector(".forma-code-fname");
      var ck = rec.row.querySelector(".forma-shell-kind");
      var previewText = rec.args?.codePreview || "";
      if (cf) cf.textContent = rec.args?.path || rec.args?.name || (rec.args?.filesCount ? rec.args.filesCount + " files" : rec.name);
      if (ck && previewText) ck.textContent = previewText.split("\n").length + " lines";
      if (cpre && previewText) {
        cpre.textContent = previewText;
      } else if (!previewText) {
        rec.row.classList.remove("is-expanded");
      }
    }
    updateRowTimings(rec);
    updateGroupHeader(state.activeGroup);
  }

  function ensureInlineTicker() {
    // Timings are written on state transitions only. A per-frame ticker here
    // rewrote labels 10x/second and made the whole transcript jitter.
    if (state.liveTicker) {
      clearInterval(state.liveTicker);
      state.liveTicker = null;
    }
  }

  function syncCodeUi() {
    var a = state.agent;
    if (!a) return;
    if (el.modeTabs) {
      var idx = a.mode === "plan" ? 0 : a.mode === "read" ? 1 : a.mode === "confirm" ? 2 : 3;
      el.modeTabs.style.setProperty("--mode-index", String(idx));
      Array.prototype.forEach.call(el.modeTabs.querySelectorAll("button"), function (b) {
        b.classList.toggle("active", b.dataset.mode === a.mode);
      });
    }
    if (el.stripFolder) {
      var wsBase = String(a.workspace || "").split(/[\\/]/).filter(Boolean).pop() || "workspace";
      var fLbl = el.stripFolder.querySelector("span");
      if (fLbl) fLbl.textContent = wsBase.slice(0, 14);
      el.stripFolder.title = "Working folder: " + (a.workspace || "");
    }
    if (el.stripTools) {
      el.stripTools.classList.toggle("fr-off", !a.enabled);
      var tLbl = el.stripTools.querySelector("span");
      if (tLbl) tLbl.textContent = a.enabled ? (a.toolsCount || 24) + " tools" : "Tools (Off)";
    }
    if (el.stripModel) {
      var mCur = a.model || "";
      var mDef = MODEL_CATALOG[0];
      MODEL_CATALOG.forEach(function (m) { if (m.id === mCur) mDef = m; });
      el.stripModel.textContent = mDef.label;
      el.stripModel.classList.toggle("fr-off", !mCur);
      el.stripModel.title = mCur
        ? "Model routing: " + mDef.label + " (" + mCur + ") — click to cycle"
        : "Model routing: client default — click to force a model";
    }
    updateStripLiveState();

    var v = el.views && el.views.code;
    if (!v) return;
    var enBox = v.querySelector("#fr-code-enabled");
    if (enBox) enBox.checked = !!a.enabled;
    if (el.codeMeta) {
      el.codeMeta.textContent = (a.toolsCount || 0) + " tools ready · " + (a.mcpServers?.filter(function (s) { return s.connected; }).length || 0) + " MCP";
    }
    if (el.codeModes) {
      Array.prototype.forEach.call(el.codeModes.querySelectorAll(".fr-mode-btn"), function (b) {
        b.classList.toggle("fr-on", b.dataset.mode === a.mode);
      });
    }
    if (el.codeModels) {
      Array.prototype.forEach.call(el.codeModels.querySelectorAll(".fr-mode-btn"), function (b) {
        b.classList.toggle("fr-on", (b.dataset.model || "") === (a.model || ""));
      });
    }
    if (el.codeSurface) el.codeSurface.checked = a.codeSurface !== false;
    if (el.limitsUnlock) el.limitsUnlock.checked = a.limitsUnlock !== false;
    if (el.codeWorkspace) el.codeWorkspace.textContent = a.workspace || "";
    if (el.codeSummaryCadence && document.activeElement !== el.codeSummaryCadence) {
      var cVal = String(a.summaryEveryN || 5);
      if (!Array.prototype.some.call(el.codeSummaryCadence.options, function (o) { return o.value === cVal; })) {
        var dynOpt = document.createElement("option");
        dynOpt.value = cVal;
        dynOpt.textContent = cVal + (cVal === "1" ? " command" : " commands");
        el.codeSummaryCadence.appendChild(dynOpt);
      }
      el.codeSummaryCadence.value = cVal;
    }
    if (Array.isArray(a.recentSummaries)) {
      a.recentSummaries.forEach(function (s) {
        if (s && s.id && !state.recentSummaries.some(function (x) { return x.id === s.id; })) {
          state.recentSummaries.push(s);
          state.seenSummaryIds.add(s.id);
        }
      });
      if (state.recentSummaries.length > 20) state.recentSummaries = state.recentSummaries.slice(-20);
    }
    renderSummaryHistory();
    var pa = v.querySelector("#fr-code-prompt");
    if (pa && document.activeElement !== pa) pa.value = a.prompt || "";
    var ea = v.querySelector("#fr-code-effective-prompt");
    if (ea) ea.value = a.effectivePrompt || "";
    var ma = v.querySelector("#fr-code-memory");
    if (ma && document.activeElement !== ma) ma.value = a.memory || "";
    if (el.codeIntegrations) {
      el.codeIntegrations.textContent = "";
      var skills = a.skills || [];
      var mcps = a.mcpServers || [];
      if (!skills.length && !mcps.length) {
        el.codeIntegrations.appendChild(h("div", "fr-empty", "No custom skills or MCP servers yet. Claude can create them automatically via create_skill and create_mcp_server."));
      } else {
        skills.forEach(function (s) {
          var isAct = a.activeSkill === s.id;
          var editBtn = h("button", "fr-mini", "View/Edit");
          editBtn.type = "button";
          editBtn.addEventListener("click", async function () {
            try {
              var full = await ipc.invoke(CH.agentSkillRead, s.id);
              if (el.skillForm && full) {
                state.editingSkillId = full.id || s.id;
                el.skillForm.titleEl.textContent = "Edit Skill: " + (full.name || s.name);
                el.skillForm.cancelBtn.style.display = "";
                el.skillForm.saveBtn.textContent = "Update Skill";
                el.skillForm.nameIn.value = full.name || s.name || "";
                el.skillForm.descIn.value = full.description || s.description || "";
                var rawMd = String(full.content || "");
                var stripped = rawMd.match(/^---\s*\r?\n[\s\S]*?\r?\n---\s*\r?\n([\s\S]*)$/);
                el.skillForm.bodyIn.value = stripped ? stripped[1].trim() : rawMd.trim();
                el.skillForm.actCheck.checked = !!(full.active || isAct);
                el.skillForm.card.scrollIntoView({ behavior: "smooth", block: "nearest" });
                el.skillForm.bodyIn.focus();
              }
            } catch (err) {
              toast(err?.message || "Failed to load skill");
            }
          });
          var actBtn = h("button", "fr-mini", isAct ? "Deactivate" : "Activate");
          actBtn.type = "button";
          actBtn.addEventListener("click", async function () {
            state.agent = await ipc.invoke(CH.agentSkillActivate, isAct ? null : s.id);
            syncCodeUi();
          });
          var rmBtn = h("button", "fr-mini", "Delete");
          rmBtn.type = "button";
          rmBtn.addEventListener("click", async function () {
            state.agent = await ipc.invoke(CH.agentSkillRemove, s.id);
            syncCodeUi();
          });
          el.codeIntegrations.appendChild(row("Skill: " + s.name, s.description || "", [editBtn, actBtn, rmBtn]));
        });
        mcps.forEach(function (m) {
          var rmBtn = h("button", "fr-mini", "Remove");
          rmBtn.type = "button";
          rmBtn.addEventListener("click", async function () {
            state.agent = await ipc.invoke(CH.agentMcpRemove, m.id);
            syncCodeUi();
          });
          el.codeIntegrations.appendChild(
            row("MCP: " + m.name + (m.connected ? " (connected)" : " (offline)"), (m.tools || 0) + " tools · " + (m.command || m.url || ""), [rmBtn]),
          );
        });
      }
    }
  }

  function buildSummaryCardEl(summary, opts) {
    var options = opts || {};
    var card = h("div", "forma-batch-summary" + (summary.failCount > 0 ? " has-fail" : ""));
    var head = h("div", "forma-batch-summary-head");
    head.appendChild(h("span", "forma-batch-summary-badge", "Every " + (summary.cadence || 3)));
    head.appendChild(h("span", "forma-batch-summary-title", summary.headline || "Batch complete"));
    if (summary.at) {
      var ts = "";
      try { ts = new Date(summary.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }); } catch {}
      if (ts) head.appendChild(h("span", "forma-batch-summary-time", ts));
    }
    if (options.onClose) {
      var closeBtn = h("button", "forma-batch-summary-close", "×");
      closeBtn.type = "button";
      closeBtn.title = "Dismiss";
      closeBtn.addEventListener("click", options.onClose);
      head.appendChild(closeBtn);
    }
    card.appendChild(head);
    if (summary.summaryText) {
      card.appendChild(h("div", "forma-batch-summary-text", summary.summaryText));
    }
    if (Array.isArray(summary.items) && summary.items.length) {
      var itemsBox = h("div", "forma-batch-summary-items");
      summary.items.slice(0, 5).forEach(function (it) {
        var exitPart = it.exitCode !== null && it.exitCode !== undefined ? " · exit " + it.exitCode : "";
        var line = (it.ok ? "✓ " : "✗ ") + it.name +
          (it.commandOrTarget ? " · " + it.commandOrTarget : "") +
          (it.how ? " [" + it.how + "]" : "") +
          " · " + (it.durationMs || 0) + "ms" + exitPart;
        var rowEl = h("div", "forma-batch-summary-item" + (it.ok ? "" : " is-fail"), line);
        rowEl.title = line + (it.outcome ? " -> " + it.outcome : "");
        itemsBox.appendChild(rowEl);
      });
      card.appendChild(itemsBox);
    }
    return card;
  }

  function renderSummaryHistory() {
    if (!el.codeSummaryHistory) return;
    el.codeSummaryHistory.textContent = "";
    var list = state.recentSummaries || [];
    if (!list.length) {
      el.codeSummaryHistory.appendChild(h("div", "fr-empty", "No command summaries logged yet. Summaries appear here and in logs/tool-summary.log every 1–5 commands."));
      return;
    }
    list.slice(-8).reverse().forEach(function (s) {
      el.codeSummaryHistory.appendChild(buildSummaryCardEl(s));
    });
  }

  function hideSummaryToast() {
    if (state.summaryToastTimer) {
      clearTimeout(state.summaryToastTimer);
      state.summaryToastTimer = null;
    }
    if (el.summaryToast) {
      el.summaryToast.classList.remove("fr-on");
      el.summaryToast.textContent = "";
    }
  }

  function showBatchSummary(summary) {
    if (!summary || !summary.id) return;
    if (state.seenSummaryIds.has(summary.id)) return;
    state.seenSummaryIds.add(summary.id);
    if (!state.recentSummaries.some(function (x) { return x.id === summary.id; })) {
      state.recentSummaries.push(summary);
      if (state.recentSummaries.length > 20) state.recentSummaries = state.recentSummaries.slice(-20);
    }
    renderSummaryHistory();
  }

  async function refreshAgent() {
    try {
      state.agent = await ipc.invoke(CH.agentState);
      syncCodeUi();
    } catch {}
  }

  function onAgentEvent(msg) {
    if (!msg) return;
    if (msg.kind === "state" && msg.state) {
      state.agent = msg.state;
      syncCodeUi();
      return;
    }
    if (msg.kind === "summary" && msg.summary) {
      showBatchSummary(msg.summary);
      return;
    }
    if (msg.kind === "open-ui") {
      state.tab = ["reset", "code", "accounts", "archive", "settings"].includes(msg.target) ? msg.target : "code";
      openPanel();
      return;
    }
    if (msg.kind === "turn-files") {
      state.turnFilesState = { files: msg.files || [], totals: msg.totals || { added: 0, removed: 0, count: 0 } };
      renderTurnFilesBar();
      return;
    }
    if (msg.kind === "todos") {
      renderTodosCard(msg.todos || []);
      return;
    }
    if (msg.kind === "question-asked" && msg.card) {
      renderQuestionCard(msg.card);
      return;
    }
    if (msg.kind === "plan-proposed" && msg.proposal) {
      renderPlanCard(msg.proposal);
      return;
    }
    if (msg.kind === "activity" && msg.event) {
      var ev = msg.event;
      var rec = state.toolRecords.get(ev.id) || {
        id: ev.id,
        name: ev.name || "tool",
        args: ev.args || {},
        state: "running",
        startedAt: ev.at || Date.now(),
        output: "",
      };
      if (ev.state === "output") {
        rec.output = ((rec.output || "") + (ev.text || "")).slice(-12000);
      } else {
        rec.name = ev.name || rec.name;
        rec.state = ev.state || rec.state;
        if (ev.args) rec.args = ev.args;
        if (ev.diff) rec.diff = ev.diff;
        if (ev.duration != null) rec.duration = ev.duration;
        if (ev.message) rec.message = ev.message;
      }
      state.toolRecords.set(ev.id, rec);
      if (state.toolRecords.size > 40) state.toolRecords.delete(state.toolRecords.keys().next().value);
      renderInlineRecord(rec);
      renderThinkingBanner();
      updateStripLiveState();
      ensureInlineTicker();
    }
  }

  function setTab(name) {
    state.tab = name;
    Array.prototype.forEach.call(el.panel.querySelectorAll(".fr-tab"), function (t) {
      t.classList.toggle("fr-on", t.dataset.tab === name);
    });
    Object.keys(el.views).forEach(function (k) {
      el.views[k].classList.toggle("fr-on", k === name);
    });
    if (name === "code") refreshAgent();
    if (name === "accounts") renderAccounts();
    if (name === "archive") renderArchive();
    if (name === "settings") loadSettings();
    if (name === "reset") refreshStatus();
  }

  function openPanel() {
    el.backdrop.classList.add("fr-open");
    setTab(state.tab || "reset");
  }

  function closePanel() {
    el.backdrop.classList.remove("fr-open");
  }

  function bindKeys() {
    window.addEventListener(
      "keydown",
      function (e) {
        if (e.ctrlKey && !e.altKey && !e.metaKey && (e.key === "o" || e.key === "O")) {
          e.preventDefault();
          document.body.classList.toggle("forma-transcript");
          toast(document.body.classList.contains("forma-transcript") ? "Transcript: full detail" : "Transcript: compact");
          return;
        }
        if (e.ctrlKey && !e.altKey && !e.metaKey && (e.key === "t" || e.key === "T")) {
          e.preventDefault();
          document.body.classList.toggle("forma-hide-todos");
          toast(document.body.classList.contains("forma-hide-todos") ? "Task list hidden" : "Task list shown");
          return;
        }
        if (e.shiftKey && !e.ctrlKey && !e.altKey && e.key === "Tab") {
          var tag = (e.target && e.target.tagName) || "";
          if (/INPUT|TEXTAREA/.test(tag) || (e.target && e.target.isContentEditable)) {
            e.preventDefault();
            var order = ["plan", "read", "confirm", "full"];
            var cur = (state.agent && state.agent.mode) || "full";
            var nextMode = order[(order.indexOf(cur) + 1) % order.length];
            ipc.invoke(CH.agentSetConfig, { mode: nextMode }).then(function (a) {
              state.agent = a;
              syncCodeUi();
              toast("Mode: " + nextMode);
            });
            return;
          }
        }
        if (e.ctrlKey && e.altKey && (e.key === "r" || e.key === "R")) {
          e.preventDefault();
          if (el.backdrop.classList.contains("fr-open")) closePanel();
          else openPanel();
        } else if (e.ctrlKey && e.altKey && (e.key === "g" || e.key === "G")) {
          e.preventDefault();
          if (el.graphOverlay && el.graphOverlay.classList.contains("fr-open")) closeGraphView();
          else openGraphView();
        } else if (e.key === "Escape") {
          if (el.diffModal && el.diffModal.classList.contains("is-open")) {
            el.diffModal.classList.remove("is-open");
          } else if (state.slashOpen && el.slashMenu) {
            state.slashOpen = false;
            el.slashMenu.classList.remove("is-open");
          } else if (el.graphOverlay && el.graphOverlay.classList.contains("fr-open")) {
            closeGraphView();
          } else if (el.backdrop.classList.contains("fr-open")) {
            closePanel();
          } else if (el.stripStop && el.stripStop.style.display !== "none") {
            el.stripStop.click();
          }
        }
      },
      true,
    );
  }

  // --------------------------------------------------------- OptiGehirn Graph

  var graphCtrl = {
    open: false,
    mode: "2d",
    query: "",
    typeFilter: "all",
    sourceFilter: null,
    selectedId: null,
    hoveredId: null,
    raf: null,
    nodes: [],
    edges: [],
    nodeMap: new Map(),
    degMap: new Map(),
    cam: { x: 0, y: 0, zoom: 1, yaw: 0.45, pitch: 0.22, dist: 560 },
    drag: { active: false, kind: "", node: null, sx: 0, sy: 0, cx: 0, cy: 0, yaw: 0, pitch: 0, moved: false },
    t: 0,
  };

  function syncBrainBadges(snap) {
    if (snap) state.brain = snap;
    var unread = Number(state.brain && state.brain.unreadCount) || 0;
    var badgeText = unread > 99 ? "99+" : (unread > 0 ? String(unread) : "");
    [document.getElementById("fr-sidebar-graph-btn")].forEach(function (btn) {
      if (!btn) return;
      btn.classList.toggle("has-unread", unread > 0);
      var b = btn.querySelector(".fr-graph-badge");
      if (b) b.textContent = badgeText;
    });
  }

  async function refreshBrainState() {
    try {
      var snap = await ipc.invoke(CH.brainState);
      syncBrainBadges(snap);
      if (graphCtrl.open) ingestBrainData(snap);
    } catch {}
  }

  function ingestBrainData(snap) {
    if (!snap) return;
    state.brain = snap;
    var oldById = new Map();
    graphCtrl.nodes.forEach(function (n) { oldById.set(n.id, n); });
    var deg = new Map();
    var rawEdges = Array.isArray(snap.edges) ? snap.edges : [];
    rawEdges.forEach(function (e) {
      deg.set(e.source, (deg.get(e.source) || 0) + 1);
      deg.set(e.target, (deg.get(e.target) || 0) + 1);
    });
    graphCtrl.degMap = deg;
    var rawNodes = Array.isArray(snap.nodes) ? snap.nodes : [];
    var typeSeeds = { concept: 0, file: 1, command: 2, chat: 3, insight: 4, bug: 5, account: 6 };
    graphCtrl.nodes = rawNodes.map(function (n, idx) {
      var prev = oldById.get(n.id);
      var ang = ((typeSeeds[n.type] || 0) / 7) * Math.PI * 2 + (idx % 17) * 0.37;
      var rad = 70 + (idx % 9) * 26;
      var theta = idx * 2.39996;
      var phi = Math.acos(1 - 2 * ((idx + 0.5) / Math.max(1, rawNodes.length)));
      var r3 = 185;
      return {
        id: n.id,
        label: n.label || n.id,
        type: n.type || "concept",
        description: n.description || "",
        tags: Array.isArray(n.tags) ? n.tags : [],
        meta: n.meta && typeof n.meta === "object" ? n.meta : null,
        weight: Number(n.weight) || 1,
        createdAt: n.createdAt || "",
        updatedAt: n.updatedAt || "",
        deg: deg.get(n.id) || 0,
        x: prev ? prev.x : Math.cos(ang) * rad,
        y: prev ? prev.y : Math.sin(ang) * rad,
        vx: prev ? prev.vx : 0,
        vy: prev ? prev.vy : 0,
        x3: prev ? prev.x3 : r3 * Math.sin(phi) * Math.cos(theta),
        y3: prev ? prev.y3 : r3 * Math.sin(phi) * Math.sin(theta),
        z3: prev ? prev.z3 : r3 * Math.cos(phi),
        vx3: prev ? prev.vx3 : 0,
        vy3: prev ? prev.vy3 : 0,
        vz3: prev ? prev.vz3 : 0,
        sx: 0,
        sy: 0,
        sr: 5,
        depth: 0,
      };
    });
    graphCtrl.nodeMap = new Map();
    graphCtrl.nodes.forEach(function (n) { graphCtrl.nodeMap.set(n.id, n); });
    graphCtrl.edges = rawEdges.filter(function (e) {
      return graphCtrl.nodeMap.has(e.source) && graphCtrl.nodeMap.has(e.target);
    });
    if (el.graphStats) {
      el.graphStats.textContent = graphCtrl.nodes.length + " nodes · " + graphCtrl.edges.length + " edges";
    }
    if (el.graphEmpty) {
      el.graphEmpty.classList.toggle("fr-on", graphCtrl.nodes.length === 0);
    }
    if (graphCtrl.selectedId && !graphCtrl.nodeMap.has(graphCtrl.selectedId)) {
      graphCtrl.selectedId = null;
    }
    renderGraphOutline();
    renderBrainSources();
    renderGraphInspector();
  }

  function renderGraphOutline() {
    var listEl = el.graphOutlineList;
    if (!listEl) return;
    listEl.textContent = "";
    var filtered = graphCtrl.nodes.filter(nodeMatchesFilter);
    filtered.sort(function (a, b) {
      var sd = (b.deg || 0) - (a.deg || 0);
      if (sd !== 0) return sd;
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });
    if (el.graphOutlineCount) {
      el.graphOutlineCount.textContent = "Nodes (" + filtered.length + ")";
    }
    if (!filtered.length) {
      listEl.appendChild(h("div", "fr-empty", "No matching nodes."));
      return;
    }
    filtered.forEach(function (nd) {
      var item = h("button", "fr-g-outline-item" + (nd.id === graphCtrl.selectedId ? " fr-on" : ""));
      item.type = "button";
      item.appendChild(h("span", "fr-g-outline-type", nd.type));
      item.appendChild(h("span", "fr-g-outline-lbl", nd.label));
      item.addEventListener("click", function () {
        graphCtrl.selectedId = nd.id;
        renderGraphOutline();
        renderGraphInspector();
      });
      listEl.appendChild(item);
    });
  }

  function nodeMatchesFilter(n) {
    if (graphCtrl.typeFilter !== "all" && n.type !== graphCtrl.typeFilter) return false;
    if (graphCtrl.sourceFilter && (!n.meta || n.meta.sourceId !== graphCtrl.sourceFilter)) return false;
    var q = graphCtrl.query.trim().toLowerCase();
    if (!q) return true;
    return (
      n.label.toLowerCase().includes(q) ||
      n.type.toLowerCase().includes(q) ||
      n.description.toLowerCase().includes(q) ||
      n.tags.some(function (t) { return String(t).toLowerCase().includes(q); })
    );
  }

  function brainSources() {
    return state.brain && Array.isArray(state.brain.sources) ? state.brain.sources : [];
  }

  function renderBrainSources() {
    var wrap = el.graphSources;
    if (!wrap) return;
    wrap.textContent = "";
    var sources = brainSources();
    var head = h("div", "fr-g-src-head");
    head.appendChild(h("span", null, "Folders (" + sources.length + ")"));
    var add = h("button", "fr-g-src-add", "+");
    add.type = "button";
    add.title = "Add a folder (Obsidian vault, notes, docs)";
    add.addEventListener("click", addBrainFolder);
    head.appendChild(add);
    wrap.appendChild(head);
    if (!sources.length) {
      wrap.appendChild(h("div", "fr-g-src-empty", "Add an Obsidian vault or any folder. Its notes are indexed and searchable by Claude."));
      return;
    }
    sources.forEach(function (src) {
      var row = h("div", "fr-g-src" + (graphCtrl.sourceFilter === src.id ? " fr-on" : ""));
      var main = h("button", "fr-g-src-main");
      main.type = "button";
      main.title = src.path + (src.error ? "\nError: " + src.error : "");
      main.appendChild(h("span", "fr-g-src-name", src.label || src.path));
      main.appendChild(h("span", "fr-g-src-count", String(src.nodeCount || 0)));
      main.addEventListener("click", function () {
        graphCtrl.sourceFilter = graphCtrl.sourceFilter === src.id ? null : src.id;
        renderGraphOutline();
        renderBrainSources();
      });
      row.appendChild(main);
      var rescan = h("button", "fr-g-src-act", "↻");
      rescan.type = "button";
      rescan.title = "Rescan this folder";
      rescan.addEventListener("click", async function () {
        rescan.textContent = "…";
        try {
          var snap = await ipc.invoke(CH.brainSourcesRescan, src.id);
          if (snap) { syncBrainBadges(snap); ingestBrainData(snap); }
          toast("Rescanned " + (src.label || "folder"));
        } catch (err) {
          toast(err?.message || "Rescan failed");
        }
      });
      row.appendChild(rescan);
      var del = h("button", "fr-g-src-act", "×");
      del.type = "button";
      del.title = "Remove this folder from the brain";
      del.addEventListener("click", async function () {
        if (del.getAttribute("data-confirm") !== "1") {
          del.setAttribute("data-confirm", "1");
          del.textContent = "?";
          setTimeout(function () {
            del.removeAttribute("data-confirm");
            del.textContent = "×";
          }, 2600);
          return;
        }
        try {
          var snap = await ipc.invoke(CH.brainSourcesRemove, src.id);
          if (graphCtrl.sourceFilter === src.id) graphCtrl.sourceFilter = null;
          if (snap) { syncBrainBadges(snap); ingestBrainData(snap); }
          toast("Folder removed");
        } catch (err) {
          toast(err?.message || "Remove failed");
        }
      });
      row.appendChild(del);
      wrap.appendChild(row);
    });
  }

  async function addBrainFolder() {
    try {
      toast("Choose a folder to index…");
      var snap = await ipc.invoke(CH.brainSourcesAdd, {});
      if (!snap || snap.canceled) return;
      syncBrainBadges(snap);
      ingestBrainData(snap);
      var src = snap.source || null;
      toast(src ? "Indexed " + src.label + " (" + (src.nodeCount || 0) + " notes)" : "Folder indexed");
    } catch (err) {
      toast(err?.message || "Could not add folder");
    }
  }

  function renderGraphInspector() {
    var insp = el.graphInspector;
    if (!insp) return;
    var node = graphCtrl.selectedId ? graphCtrl.nodeMap.get(graphCtrl.selectedId) : null;
    if (!node) {
      insp.classList.remove("fr-on");
      insp.textContent = "";
      return;
    }
    insp.classList.add("fr-on");
    insp.textContent = "";

    var head = h("div", "fr-g-insp-head");
    head.appendChild(h("div", "fr-g-insp-title", node.label));
    var closeInsp = h("button", "fr-close", "\u00d7");
    closeInsp.type = "button";
    closeInsp.addEventListener("click", function () {
      graphCtrl.selectedId = null;
      renderGraphOutline();
      renderGraphInspector();
    });
    head.appendChild(closeInsp);
    insp.appendChild(head);

    var metaRow = h("div");
    metaRow.style.display = "flex";
    metaRow.style.alignItems = "center";
    metaRow.style.gap = "8px";
    metaRow.appendChild(h("span", "fr-g-insp-type", node.type));
    metaRow.appendChild(h("span", "fr-note", "deg " + (node.deg || 0) + " · wt " + Number(node.weight || 1).toFixed(1)));
    insp.appendChild(metaRow);

    if (node.createdAt || node.updatedAt) {
      var tsLine = (node.createdAt ? "Created: " + fmtDate(node.createdAt) : "") +
        (node.createdAt && node.updatedAt ? " · " : "") +
        (node.updatedAt ? "Updated: " + fmtDate(node.updatedAt) : "");
      insp.appendChild(h("div", "fr-note", tsLine));
    }
    if (node.tags && node.tags.length) {
      var tagsWrap = h("div", "fr-g-insp-tags");
      node.tags.forEach(function (t) { tagsWrap.appendChild(h("span", "fr-g-insp-tag", "#" + t)); });
      insp.appendChild(tagsWrap);
    }

    var chatUuid = "";
    if (node.meta && node.meta.chatUuid) chatUuid = String(node.meta.chatUuid);
    else if (node.type === "chat" && String(node.id).startsWith("chat_")) chatUuid = String(node.id).slice(5);

    var inspActs = h("div", "fr-g-insp-actions");
    if (chatUuid && /^[a-f0-9-]{36}$/i.test(chatUuid)) {
      var openChatBtn = h("button", "fr-g-btn fr-primary", "Open chat in Claude");
      openChatBtn.type = "button";
      openChatBtn.addEventListener("click", function () {
        closeGraphView();
        location.href = "https://claude.ai/chat/" + chatUuid;
      });
      inspActs.appendChild(openChatBtn);
    }
    var delNodeBtn = h("button", "fr-g-btn fr-danger", "Delete Node");
    delNodeBtn.type = "button";
    delNodeBtn.addEventListener("click", async function () {
      try {
        var res = await ipc.invoke(CH.brainDelete, node.id);
        graphCtrl.selectedId = null;
        if (res) {
          syncBrainBadges(res);
          ingestBrainData(res);
        } else {
          await refreshBrainState();
        }
        toast("Node deleted");
      } catch (err) {
        toast(err?.message || "Failed to delete node");
      }
    });
    inspActs.appendChild(delNodeBtn);
    insp.appendChild(inspActs);

    insp.appendChild(h("div", "fr-g-insp-sec", "Notes"));
    insp.appendChild(h("div", "fr-g-insp-desc", node.description || "(No description recorded yet)"));

    if (node.meta && node.meta.path) {
      insp.appendChild(h("div", "fr-g-insp-sec", "File Path"));
      insp.appendChild(h("div", "fr-row-path", String(node.meta.path)));
    }

    if (chatUuid && /^[a-f0-9-]{36}$/i.test(chatUuid)) {
      insp.appendChild(h("div", "fr-g-insp-sec", "Conversation Preview"));
      var previewBox = h("div", "fr-g-insp-msgs");
      previewBox.appendChild(h("div", "fr-note", "Loading conversation messages…"));
      insp.appendChild(previewBox);
      var selectedAtFetch = node.id;
      ipc.invoke(CH.localChatGet, chatUuid).then(function (raw) {
        if (graphCtrl.selectedId !== selectedAtFetch || !previewBox.isConnected) return;
        previewBox.textContent = "";
        var msgs = raw && Array.isArray(raw.chat_messages) ? raw.chat_messages : (raw && Array.isArray(raw.messages) ? raw.messages : []);
        var cleanMsgs = [];
        for (var i = 0; i < msgs.length; i++) {
          var m = msgs[i];
          if (!m) continue;
          var rawTxt = typeof m.text === "string" ? m.text : (Array.isArray(m.content) ? m.content.map(function (b) { return (b && (b.text || b.thinking)) || ""; }).filter(Boolean).join("\n") : "");
          if (!rawTxt || rawTxt.trimStart().startsWith("FORMA_TOOL_RESULT ")) continue;
          rawTxt = rawTxt.replace(/\[FORMA_CONTEXT\][\s\S]*?\[\/FORMA_CONTEXT\]\s*/g, "").trim();
          if (!rawTxt) continue;
          var who = (m.sender === "human" || m.role === "user") ? "You" : "Claude";
          cleanMsgs.push({ who: who, text: rawTxt });
        }
        if (!cleanMsgs.length) {
          previewBox.appendChild(h("div", "fr-note", "No archived message text available locally yet."));
          return;
        }
        var slice = cleanMsgs.slice(-6);
        slice.forEach(function (cm) {
          var card = h("div", "fr-g-insp-msg");
          card.appendChild(h("div", "fr-g-insp-msg-who", cm.who));
          card.appendChild(h("div", null, cm.text.length > 360 ? cm.text.slice(0, 360) + "…" : cm.text));
          previewBox.appendChild(card);
        });
      }).catch(function () {
        if (graphCtrl.selectedId !== selectedAtFetch || !previewBox.isConnected) return;
        previewBox.textContent = "";
        previewBox.appendChild(h("div", "fr-note", "Could not load local conversation preview."));
      });
    }

    var outEdges = graphCtrl.edges.filter(function (e) { return e.source === node.id; });
    var inEdges = graphCtrl.edges.filter(function (e) { return e.target === node.id; });
    insp.appendChild(h("div", "fr-g-insp-sec", "Linked neighbors (" + (outEdges.length + inEdges.length) + ")"));
    if (!outEdges.length && !inEdges.length) {
      insp.appendChild(h("div", "fr-note", "No connections yet."));
    } else {
      outEdges.forEach(function (e) {
        var tgt = graphCtrl.nodeMap.get(e.target);
        if (!tgt) return;
        var b = h("button", "fr-g-link-btn");
        b.type = "button";
        b.appendChild(h("span", null, "→ " + tgt.label));
        b.appendChild(h("span", "fr-g-link-rel", e.relation));
        b.addEventListener("click", function () {
          graphCtrl.selectedId = tgt.id;
          renderGraphOutline();
          renderGraphInspector();
        });
        insp.appendChild(b);
      });
      inEdges.forEach(function (e) {
        var src = graphCtrl.nodeMap.get(e.source);
        if (!src) return;
        var b = h("button", "fr-g-link-btn");
        b.type = "button";
        b.appendChild(h("span", null, "← " + src.label));
        b.appendChild(h("span", "fr-g-link-rel", e.relation));
        b.addEventListener("click", function () {
          graphCtrl.selectedId = src.id;
          renderGraphOutline();
          renderGraphInspector();
        });
        insp.appendChild(b);
      });
    }
  }

  function stepGraphPhysics() {
    var nodes = graphCtrl.nodes;
    var edges = graphCtrl.edges;
    var nLen = nodes.length;
    if (!nLen) return;

    if (graphCtrl.mode === "2d") {
      var repulse = 2600;
      for (var i = 0; i < nLen; i++) {
        var a = nodes[i];
        // Gentle center gravity
        a.vx += -a.x * 0.0042;
        a.vy += -a.y * 0.0042;
        for (var j = i + 1; j < nLen; j++) {
          var b = nodes[j];
          var dx = a.x - b.x;
          var dy = a.y - b.y;
          var d2 = dx * dx + dy * dy + 18;
          if (d2 > 90000) continue;
          var sameType = a.type === b.type ? 0.72 : 1.05;
          var f = (repulse * sameType) / d2;
          var d = Math.sqrt(d2);
          var fx = (dx / d) * f;
          var fy = (dy / d) * f;
          a.vx += fx;
          a.vy += fy;
          b.vx -= fx;
          b.vy -= fy;
        }
      }
      for (var k = 0; k < edges.length; k++) {
        var e = edges[k];
        var s = graphCtrl.nodeMap.get(e.source);
        var t = graphCtrl.nodeMap.get(e.target);
        if (!s || !t) continue;
        var edx = t.x - s.x;
        var edy = t.y - s.y;
        var ed = Math.sqrt(edx * edx + edy * edy) || 1;
        var targetLen = 92;
        var pull = (ed - targetLen) * 0.022;
        var px = (edx / ed) * pull;
        var py = (edy / ed) * pull;
        s.vx += px;
        s.vy += py;
        t.vx -= px;
        t.vy -= py;
      }
      for (var m = 0; m < nLen; m++) {
        var nd = nodes[m];
        if (graphCtrl.drag.active && graphCtrl.drag.node === nd) {
          nd.vx = 0;
          nd.vy = 0;
          continue;
        }
        nd.vx *= 0.84;
        nd.vy *= 0.84;
        nd.x += Math.max(-14, Math.min(14, nd.vx));
        nd.y += Math.max(-14, Math.min(14, nd.vy));
      }
    } else {
      // 3D Force-directed sphere relaxation
      var rep3 = 3400;
      for (var i3 = 0; i3 < nLen; i3++) {
        var a3 = nodes[i3];
        // Pull gently toward sphere shell radius ~190
        var rCur = Math.sqrt(a3.x3 * a3.x3 + a3.y3 * a3.y3 + a3.z3 * a3.z3) || 1;
        var rPull = (185 - rCur) * 0.008;
        a3.vx3 += (a3.x3 / rCur) * rPull - a3.x3 * 0.0015;
        a3.vy3 += (a3.y3 / rCur) * rPull - a3.y3 * 0.0015;
        a3.vz3 += (a3.z3 / rCur) * rPull - a3.z3 * 0.0015;
        for (var j3 = i3 + 1; j3 < nLen; j3++) {
          var b3 = nodes[j3];
          var dx3 = a3.x3 - b3.x3;
          var dy3 = a3.y3 - b3.y3;
          var dz3 = a3.z3 - b3.z3;
          var d2_3 = dx3 * dx3 + dy3 * dy3 + dz3 * dz3 + 25;
          if (d2_3 > 140000) continue;
          var f3 = rep3 / d2_3;
          var d3 = Math.sqrt(d2_3);
          var fx3 = (dx3 / d3) * f3;
          var fy3 = (dy3 / d3) * f3;
          var fz3 = (dz3 / d3) * f3;
          a3.vx3 += fx3; a3.vy3 += fy3; a3.vz3 += fz3;
          b3.vx3 -= fx3; b3.vy3 -= fy3; b3.vz3 -= fz3;
        }
      }
      for (var k3 = 0; k3 < edges.length; k3++) {
        var e3 = edges[k3];
        var s3 = graphCtrl.nodeMap.get(e3.source);
        var t3 = graphCtrl.nodeMap.get(e3.target);
        if (!s3 || !t3) continue;
        var edx3 = t3.x3 - s3.x3;
        var edy3 = t3.y3 - s3.y3;
        var edz3 = t3.z3 - s3.z3;
        var ed3 = Math.sqrt(edx3 * edx3 + edy3 * edy3 + edz3 * edz3) || 1;
        var pull3 = (ed3 - 115) * 0.022;
        s3.vx3 += (edx3 / ed3) * pull3;
        s3.vy3 += (edy3 / ed3) * pull3;
        s3.vz3 += (edz3 / ed3) * pull3;
        t3.vx3 -= (edx3 / ed3) * pull3;
        t3.vy3 -= (edy3 / ed3) * pull3;
        t3.vz3 -= (edz3 / ed3) * pull3;
      }
      for (var m3 = 0; m3 < nLen; m3++) {
        var nd3 = nodes[m3];
        if (graphCtrl.drag.active && graphCtrl.drag.node === nd3) {
          nd3.vx3 = 0; nd3.vy3 = 0; nd3.vz3 = 0;
          continue;
        }
        nd3.vx3 *= 0.84; nd3.vy3 *= 0.84; nd3.vz3 *= 0.84;
        nd3.x3 += Math.max(-12, Math.min(12, nd3.vx3));
        nd3.y3 += Math.max(-12, Math.min(12, nd3.vy3));
        nd3.z3 += Math.max(-12, Math.min(12, nd3.vz3));
      }
    }
  }

  function drawGraphFrame() {
    var canvas = el.graphCanvas;
    if (!canvas || !graphCtrl.open) return;
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      graphCtrl.raf = requestAnimationFrame(drawGraphFrame);
      return;
    }
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var cw = Math.round(rect.width * dpr);
    var ch = Math.round(rect.height * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    stepGraphPhysics();
    graphCtrl.t += 0.014;

    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var W = rect.width;
    var H = rect.height;

    // Charcoal Obsidian backdrop
    ctx.fillStyle = "#161618";
    ctx.fillRect(0, 0, W, H);

    var nodes = graphCtrl.nodes;
    var edges = graphCtrl.edges;
    if (!nodes.length) {
      graphCtrl.raf = requestAnimationFrame(drawGraphFrame);
      return;
    }

    var focusId = graphCtrl.hoveredId || graphCtrl.selectedId;
    var neighborSet = null;
    if (focusId) {
      neighborSet = new Set([focusId]);
      edges.forEach(function (e) {
        if (e.source === focusId) neighborSet.add(e.target);
        if (e.target === focusId) neighborSet.add(e.source);
      });
    }

    var matchSet = new Set();
    nodes.forEach(function (n) {
      if (nodeMatchesFilter(n)) matchSet.add(n.id);
    });

    // Project coordinates
    var cosY = Math.cos(graphCtrl.cam.yaw);
    var sinY = Math.sin(graphCtrl.cam.yaw);
    var cosP = Math.cos(graphCtrl.cam.pitch);
    var sinP = Math.sin(graphCtrl.cam.pitch);

    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var baseR = Math.max(3.6, Math.min(16, 3.6 + Math.sqrt(n.deg + n.weight * 0.5) * 2.15));
      if (graphCtrl.mode === "2d") {
        n.sx = W * 0.5 + graphCtrl.cam.x + n.x * graphCtrl.cam.zoom;
        n.sy = H * 0.5 + graphCtrl.cam.y + n.y * graphCtrl.cam.zoom;
        n.sr = baseR * Math.max(0.55, Math.min(1.5, Math.sqrt(graphCtrl.cam.zoom)));
        n.depth = 0;
      } else {
        // Rotate 3D coordinates by yaw & pitch
        var rx = n.x3 * cosY - n.z3 * sinY;
        var rz1 = n.x3 * sinY + n.z3 * cosY;
        var ry = n.y3 * cosP - rz1 * sinP;
        var rz = n.y3 * sinP + rz1 * cosP;
        var fov = graphCtrl.cam.dist;
        var denom = Math.max(120, fov + rz);
        var persp = fov / denom;
        n.sx = W * 0.5 + graphCtrl.cam.x + rx * persp;
        n.sy = H * 0.5 + graphCtrl.cam.y + ry * persp;
        n.sr = Math.max(2.6, baseR * 1.25 * persp);
        n.depth = rz;
      }
    }

    // Draw curved directed edges + flowing particles
    for (var ei = 0; ei < edges.length; ei++) {
      var ed = edges[ei];
      var src = graphCtrl.nodeMap.get(ed.source);
      var dst = graphCtrl.nodeMap.get(ed.target);
      if (!src || !dst) continue;
      var eVisible = matchSet.has(src.id) || matchSet.has(dst.id);
      var eFocus = focusId ? (src.id === focusId || dst.id === focusId) : false;
      var alpha = !eVisible ? 0.04 : (focusId ? (eFocus ? 0.56 : 0.08) : 0.22);
      if (graphCtrl.mode === "3d") {
        var avgZ = (src.depth + dst.depth) * 0.5;
        alpha *= Math.max(0.28, Math.min(1.1, 1 - avgZ / 520));
      }

      var dx = dst.sx - src.sx;
      var dy = dst.sy - src.sy;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = -dy / len;
      var ny = dx / len;
      var curve = Math.min(32, len * 0.16);
      var cpx = (src.sx + dst.sx) * 0.5 + nx * curve;
      var cpy = (src.sy + dst.sy) * 0.5 + ny * curve;

      ctx.beginPath();
      ctx.moveTo(src.sx, src.sy);
      ctx.quadraticCurveTo(cpx, cpy, dst.sx, dst.sy);
      ctx.strokeStyle = eFocus
        ? "rgba(255, 255, 255, " + alpha.toFixed(3) + ")"
        : "rgba(212, 212, 218, " + alpha.toFixed(3) + ")";
      ctx.lineWidth = eFocus ? 1.35 : 0.85;
      ctx.stroke();

      // Animated directional particle / arrowhead along curve
      if (eVisible && (!focusId || eFocus)) {
        var phase = (graphCtrl.t * 0.48 + (ei * 0.19)) % 1;
        var inv = 1 - phase;
        var px = inv * inv * src.sx + 2 * inv * phase * cpx + phase * phase * dst.sx;
        var py = inv * inv * src.sy + 2 * inv * phase * cpy + phase * phase * dst.sy;
        var tx = 2 * inv * (cpx - src.sx) + 2 * phase * (dst.sx - cpx);
        var ty = 2 * inv * (cpy - src.sy) + 2 * phase * (dst.sy - cpy);
        var ang = Math.atan2(ty, tx);
        var sz = graphCtrl.mode === "3d" ? 4.2 : 3.2;

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(sz, 0);
        ctx.lineTo(-sz * 0.85, sz * 0.62);
        ctx.lineTo(-sz * 0.45, 0);
        ctx.lineTo(-sz * 0.85, -sz * 0.62);
        ctx.closePath();
        ctx.fillStyle = eFocus ? "rgba(255,255,255,0.95)" : "rgba(244,244,245,0.68)";
        ctx.fill();
        ctx.restore();
      }
    }

    // Sort nodes back-to-front in 3D (or by degree in 2D)
    var drawList = nodes.slice().sort(function (a, b) {
      if (graphCtrl.mode === "3d") return b.depth - a.depth;
      return a.deg - b.deg;
    });

    for (var ni = 0; ni < drawList.length; ni++) {
      var nd = drawList[ni];
      var isMatch = matchSet.has(nd.id);
      var isSel = nd.id === graphCtrl.selectedId;
      var isHov = nd.id === graphCtrl.hoveredId;
      var isNear = neighborSet ? neighborSet.has(nd.id) : true;
      var nAlpha = !isMatch ? 0.12 : (focusId ? (isNear ? 1 : 0.22) : 0.92);
      if (graphCtrl.mode === "3d") {
        nAlpha *= Math.max(0.32, Math.min(1, 1 - nd.depth / 560));
      }

      // Soft obsidian monochrome glow halo
      if (isSel || isHov || nd.deg >= 3) {
        var glowR = nd.sr * (isSel || isHov ? 2.8 : 2.1);
        var g = ctx.createRadialGradient(nd.sx, nd.sy, nd.sr * 0.3, nd.sx, nd.sy, glowR);
        g.addColorStop(0, "rgba(255, 255, 255, " + ((isSel || isHov ? 0.38 : 0.16) * nAlpha).toFixed(3) + ")");
        g.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(nd.sx, nd.sy, glowR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(nd.sx, nd.sy, nd.sr, 0, Math.PI * 2);
      if (graphCtrl.mode === "3d") {
        // 3D sphere shading matching Obsidian 3D Graph View
        var sg = ctx.createRadialGradient(
          nd.sx - nd.sr * 0.34,
          nd.sy - nd.sr * 0.34,
          nd.sr * 0.08,
          nd.sx,
          nd.sy,
          nd.sr,
        );
        sg.addColorStop(0, "rgba(255, 255, 255, " + nAlpha.toFixed(3) + ")");
        sg.addColorStop(0.55, "rgba(186, 186, 194, " + nAlpha.toFixed(3) + ")");
        sg.addColorStop(1, "rgba(74, 74, 82, " + nAlpha.toFixed(3) + ")");
        ctx.fillStyle = sg;
      } else {
        ctx.fillStyle = isSel || isHov
          ? "rgba(255, 255, 255, " + nAlpha.toFixed(3) + ")"
          : "rgba(218, 218, 224, " + nAlpha.toFixed(3) + ")";
      }
      ctx.fill();

      if (isSel || isHov) {
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
      }

      // Floating label
      var showLabel =
        isSel ||
        isHov ||
        (neighborSet && neighborSet.has(nd.id)) ||
        (graphCtrl.query && isMatch) ||
        (graphCtrl.mode === "2d" && (graphCtrl.cam.zoom >= 0.85 || nd.deg >= 2 || nodes.length <= 28)) ||
        (graphCtrl.mode === "3d" && (nd.depth < 110 || nd.deg >= 2 || nodes.length <= 30));

      if (showLabel && isMatch) {
        ctx.font = (isSel || isHov ? "600 13px" : "500 12px") + ' -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif';
        ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
        ctx.shadowBlur = 4;
        ctx.fillStyle = "rgba(244, 244, 247, " + (Math.min(1, nAlpha * 0.96)).toFixed(3) + ")";
        ctx.textAlign = "center";
        ctx.fillText(nd.label.slice(0, 44), nd.sx, nd.sy + nd.sr + 15);
        ctx.shadowBlur = 0;
      }
    }

    graphCtrl.raf = requestAnimationFrame(drawGraphFrame);
  }

  function hitTestGraphNode(mx, my) {
    var best = null;
    var bestDist = Infinity;
    for (var i = graphCtrl.nodes.length - 1; i >= 0; i--) {
      var n = graphCtrl.nodes[i];
      var dx = mx - n.sx;
      var dy = my - n.sy;
      var hitR = Math.max(9, n.sr + 5);
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d <= hitR && d < bestDist) {
        best = n;
        bestDist = d;
      }
    }
    return best;
  }

  function buildGraphOverlay(root) {
    var overlay = h("div");
    overlay.id = "fr-graph-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", "OptiGehirn Knowledge Graph");
    overlay.addEventListener("mousedown", function (e) {
      if (e.target === overlay) closeGraphView();
    });

    var win = h("div", "fr-g-win");
    var bar = h("div", "fr-g-bar");

    var brand = h("div", "fr-g-brand");
    brand.innerHTML = svgBrain() + "<span>OptiGehirn</span>";
    bar.appendChild(brand);

    var stats = h("span", "fr-g-stats", "0 nodes · 0 edges");
    el.graphStats = stats;
    bar.appendChild(stats);

    var search = h("input", "fr-g-search");
    search.type = "search";
    search.placeholder = "Filter nodes, tags, types…";
    search.addEventListener("input", function () {
      graphCtrl.query = search.value || "";
      renderGraphOutline();
    });
    bar.appendChild(search);

    var pills = h("div", "fr-g-pills");
    ["all", "concept", "file", "command", "insight", "bug", "chat"].forEach(function (tp) {
      var p = h("button", "fr-g-pill" + (tp === "all" ? " fr-on" : ""), tp === "all" ? "All" : tp);
      p.type = "button";
      p.addEventListener("click", function () {
        graphCtrl.typeFilter = tp;
        Array.prototype.forEach.call(pills.querySelectorAll(".fr-g-pill"), function (b) {
          b.classList.toggle("fr-on", b === p);
        });
        renderGraphOutline();
      });
      pills.appendChild(p);
    });
    bar.appendChild(pills);

    var right = h("div", "fr-g-right");
    var seg = h("div", "fr-g-seg");
    var btn2d = h("button", "fr-on", "2D");
    btn2d.type = "button";
    var btn3d = h("button", "", "3D");
    btn3d.type = "button";
    btn2d.addEventListener("click", function () {
      graphCtrl.mode = "2d";
      btn2d.classList.add("fr-on");
      btn3d.classList.remove("fr-on");
    });
    btn3d.addEventListener("click", function () {
      graphCtrl.mode = "3d";
      btn3d.classList.add("fr-on");
      btn2d.classList.remove("fr-on");
    });
    seg.appendChild(btn2d);
    seg.appendChild(btn3d);
    right.appendChild(seg);

    var outlineToggleBtn = h("button", "fr-g-btn", "Nodes");
    outlineToggleBtn.type = "button";
    outlineToggleBtn.title = "Toggle Nodes Outline";
    var addBtn = h("button", "fr-g-btn fr-primary", "+ Add Note");
    addBtn.type = "button";
    var refBtn = h("button", "fr-g-btn", "Refresh");
    refBtn.type = "button";
    refBtn.addEventListener("click", function () { refreshBrainState(); });
    var clrBtn = h("button", "fr-g-btn", "Clear");
    clrBtn.type = "button";
    var clrConfirm = false;
    clrBtn.addEventListener("click", async function () {
      if (!clrConfirm) {
        clrConfirm = true;
        clrBtn.textContent = "Confirm Clear?";
        setTimeout(function () { clrConfirm = false; clrBtn.textContent = "Clear"; }, 3000);
        return;
      }
      clrConfirm = false;
      clrBtn.textContent = "Clear";
      var snap = await ipc.invoke(CH.brainClear);
      syncBrainBadges(snap);
      ingestBrainData(snap);
      toast("OptiGehirn cleared");
    });
    var closeBtn = h("button", "fr-close", "\u00d7");
    closeBtn.type = "button";
    closeBtn.addEventListener("click", closeGraphView);

    right.appendChild(outlineToggleBtn);
    right.appendChild(addBtn);
    right.appendChild(refBtn);
    right.appendChild(clrBtn);
    right.appendChild(closeBtn);
    bar.appendChild(right);
    win.appendChild(bar);

    var stage = h("div", "fr-g-stage");
    var outline = h("div", "fr-g-outline");
    outline.id = "fr-graph-outline";
    var outlineHead = h("div", "fr-g-outline-head");
    var outlineCount = h("span", null, "Nodes (0)");
    el.graphOutlineCount = outlineCount;
    var outlineCollapseBtn = h("button", "fr-close", "‹");
    outlineCollapseBtn.type = "button";
    outlineCollapseBtn.title = "Collapse outline";
    outlineCollapseBtn.addEventListener("click", function () {
      outline.classList.add("fr-collapsed");
    });
    outlineHead.appendChild(outlineCount);
    outlineHead.appendChild(outlineCollapseBtn);
    var outlineList = h("div", "fr-g-outline-list");
    el.graphOutlineList = outlineList;
    var sourcesBox = h("div", "fr-g-sources");
    sourcesBox.id = "fr-graph-sources";
    el.graphSources = sourcesBox;
    outline.appendChild(outlineHead);
    outline.appendChild(sourcesBox);
    outline.appendChild(outlineList);
    outlineToggleBtn.addEventListener("click", function () {
      outline.classList.toggle("fr-collapsed");
    });
    stage.appendChild(outline);

    var canvas = document.createElement("canvas");
    canvas.id = "fr-graph-canvas";
    el.graphCanvas = canvas;
    stage.appendChild(canvas);

    var empty = h("div", "fr-g-empty");
    empty.innerHTML = '<div style="font-size:15px;font-weight:600;color:#ececef">OptiGehirn is empty</div>' +
      '<div style="font-size:12.5px;max-width:340px">Claude automatically records insights, files, commands, and bugs here — or click <b>+ Add Note</b> to create a node.</div>';
    el.graphEmpty = empty;
    stage.appendChild(empty);

    stage.appendChild(h("div", "fr-g-hint", "Drag background to pan / 3D orbit · Scroll to zoom · Drag nodes · Click node to inspect"));

    // Quick Add Note popover
    var addPop = h("div", "fr-g-add-pop");
    var nTitle = h("input", "fr-input");
    nTitle.placeholder = "Node title (e.g. Auth Token Flow)";
    var nType = h("select", "fr-select");
    ["insight", "concept", "file", "command", "bug", "chat", "account"].forEach(function (tp) {
      var o = h("option", null, tp);
      o.value = tp;
      nType.appendChild(o);
    });
    var nDesc = h("textarea", "fr-textarea");
    nDesc.style.minHeight = "68px";
    nDesc.placeholder = "Details or takeaway…";
    var nTags = h("input", "fr-input");
    nTags.placeholder = "Tags (comma-separated)";
    var nLink = h("input", "fr-input");
    nLink.placeholder = "Link to existing node label (optional)";
    var addActs = h("div", "fr-actions");
    addActs.style.marginTop = "4px";
    var saveNoteBtn = h("button", "fr-g-btn fr-primary", "Save");
    saveNoteBtn.type = "button";
    var cancelNoteBtn = h("button", "fr-g-btn", "Cancel");
    cancelNoteBtn.type = "button";
    addActs.appendChild(saveNoteBtn);
    addActs.appendChild(cancelNoteBtn);
    addPop.appendChild(h("div", "fr-g-insp-sec", "New Knowledge Node"));
    addPop.appendChild(nTitle);
    addPop.appendChild(nType);
    addPop.appendChild(nDesc);
    addPop.appendChild(nTags);
    addPop.appendChild(nLink);
    addPop.appendChild(addActs);
    stage.appendChild(addPop);

    addBtn.addEventListener("click", function () {
      addPop.classList.toggle("fr-on");
      if (addPop.classList.contains("fr-on")) nTitle.focus();
    });
    cancelNoteBtn.addEventListener("click", function () { addPop.classList.remove("fr-on"); });
    saveNoteBtn.addEventListener("click", async function () {
      var lbl = nTitle.value.trim();
      if (!lbl) { nTitle.focus(); return; }
      var tags = nTags.value.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
      var edges = [];
      if (nLink.value.trim()) {
        edges.push({ source: lbl, target: nLink.value.trim(), relation: "relates_to" });
      }
      await ipc.invoke(CH.brainWrite, {
        nodes: [{ label: lbl, type: nType.value, description: nDesc.value.trim(), tags: tags }],
        edges: edges,
        markUnread: false,
      });
      nTitle.value = "";
      nDesc.value = "";
      nTags.value = "";
      nLink.value = "";
      addPop.classList.remove("fr-on");
      await refreshBrainState();
      toast("Added to OptiGehirn");
    });

    var insp = h("div", "fr-g-inspector");
    el.graphInspector = insp;
    stage.appendChild(insp);

    // Canvas mouse interactions
    canvas.addEventListener("mousedown", function (e) {
      var r = canvas.getBoundingClientRect();
      var mx = e.clientX - r.left;
      var my = e.clientY - r.top;
      var hit = hitTestGraphNode(mx, my);
      graphCtrl.drag.active = true;
      graphCtrl.drag.moved = false;
      graphCtrl.drag.sx = mx;
      graphCtrl.drag.sy = my;
      graphCtrl.drag.cx = graphCtrl.cam.x;
      graphCtrl.drag.cy = graphCtrl.cam.y;
      graphCtrl.drag.yaw = graphCtrl.cam.yaw;
      graphCtrl.drag.pitch = graphCtrl.cam.pitch;
      graphCtrl.drag.node = hit;
      graphCtrl.drag.kind = hit ? "node" : (graphCtrl.mode === "3d" && !e.shiftKey ? "orbit" : "pan");
      canvas.classList.add("dragging");
    });
    window.addEventListener("mousemove", function (e) {
      if (!graphCtrl.open) return;
      var r = canvas.getBoundingClientRect();
      var mx = e.clientX - r.left;
      var my = e.clientY - r.top;
      if (graphCtrl.drag.active) {
        var dx = mx - graphCtrl.drag.sx;
        var dy = my - graphCtrl.drag.sy;
        if (Math.abs(dx) > 7 || Math.abs(dy) > 7) graphCtrl.drag.moved = true;
        if (graphCtrl.drag.kind === "node" && graphCtrl.drag.node) {
          var nd = graphCtrl.drag.node;
          if (graphCtrl.mode === "2d") {
            nd.x += dx / graphCtrl.cam.zoom;
            nd.y += dy / graphCtrl.cam.zoom;
            graphCtrl.drag.sx = mx;
            graphCtrl.drag.sy = my;
          } else {
            nd.x3 += dx * 0.9;
            nd.y3 += dy * 0.9;
            graphCtrl.drag.sx = mx;
            graphCtrl.drag.sy = my;
          }
        } else if (graphCtrl.drag.kind === "orbit") {
          graphCtrl.cam.yaw = graphCtrl.drag.yaw + dx * 0.007;
          graphCtrl.cam.pitch = Math.max(-1.45, Math.min(1.45, graphCtrl.drag.pitch + dy * 0.007));
        } else {
          graphCtrl.cam.x = graphCtrl.drag.cx + dx;
          graphCtrl.cam.y = graphCtrl.drag.cy + dy;
        }
        return;
      }
      var hov = hitTestGraphNode(mx, my);
      graphCtrl.hoveredId = hov ? hov.id : null;
      canvas.style.cursor = hov ? "pointer" : "grab";
    });
    window.addEventListener("mouseup", function () {
      if (!graphCtrl.drag.active) return;
      var wasClick = !graphCtrl.drag.moved;
      var clickedNode = graphCtrl.drag.node;
      graphCtrl.drag.active = false;
      graphCtrl.drag.node = null;
      canvas.classList.remove("dragging");
      if (wasClick && graphCtrl.open) {
        graphCtrl.selectedId = clickedNode ? clickedNode.id : null;
        renderGraphOutline();
        renderGraphInspector();
      }
    });
    canvas.addEventListener("wheel", function (e) {
      e.preventDefault();
      var factor = e.deltaY < 0 ? 1.12 : 0.89;
      if (graphCtrl.mode === "2d") {
        var r = canvas.getBoundingClientRect();
        var mx = e.clientX - r.left - r.width * 0.5;
        var my = e.clientY - r.top - r.height * 0.5;
        var prevZ = graphCtrl.cam.zoom;
        var nextZ = Math.max(0.25, Math.min(3.5, prevZ * factor));
        graphCtrl.cam.x = mx - ((mx - graphCtrl.cam.x) / prevZ) * nextZ;
        graphCtrl.cam.y = my - ((my - graphCtrl.cam.y) / prevZ) * nextZ;
        graphCtrl.cam.zoom = nextZ;
      } else {
        graphCtrl.cam.dist = Math.max(220, Math.min(1400, graphCtrl.cam.dist * factor));
      }
    }, { passive: false });

    win.appendChild(stage);
    overlay.appendChild(win);
    el.graphOverlay = overlay;
    root.appendChild(overlay);
  }

  async function openGraphView() {
    if (!el.graphOverlay) return;
    graphCtrl.open = true;
    el.graphOverlay.classList.add("fr-open");
    try {
      var snap = await ipc.invoke(CH.brainMarkSeen);
      syncBrainBadges(snap);
      ingestBrainData(snap);
    } catch {
      await refreshBrainState();
    }
    if (!graphCtrl.raf) {
      graphCtrl.raf = requestAnimationFrame(drawGraphFrame);
    }
  }

  function closeGraphView() {
    graphCtrl.open = false;
    if (el.graphOverlay) el.graphOverlay.classList.remove("fr-open");
    if (graphCtrl.raf) {
      cancelAnimationFrame(graphCtrl.raf);
      graphCtrl.raf = null;
    }
  }

  function ensureSidebarGraphButton() {
    try {
      var existing = document.getElementById("fr-sidebar-graph-btn");
      if (existing && existing.isConnected) return;
      var navs = Array.prototype.slice.call(document.querySelectorAll("nav, [data-testid*='sidebar'], aside"));
      if (!navs.length) return;
      var anchorItem = null;
      for (var ni = 0; ni < navs.length; ni++) {
        var items = Array.prototype.slice.call(navs[ni].querySelectorAll("a, button"));
        for (var i = 0; i < items.length; i++) {
          var elIt = items[i];
          if (elIt.id === "fr-sidebar-graph-btn") continue;
          var txt = (elIt.getAttribute("aria-label") || elIt.textContent || "").replace(/[\uE000-\uF8FF]/g, "").trim();
          var href = elIt.getAttribute("href") || "";
          if (
            /\/(plugins|artifacts|projects|recents)/i.test(href) ||
            /(Plugins|Artefakte|Artifacts|Projekte|Projects)/i.test(txt)
          ) {
            anchorItem = elIt;
          }
        }
        if (anchorItem) break;
      }
      if (!anchorItem) return;
      var listParent = anchorItem.parentElement;
      // If anchorItem is wrapped in an <li> or small wrapper div inside the category list, step up one level
      if (listParent && listParent.children.length === 1 && listParent.parentElement) {
        anchorItem = listParent;
        listParent = listParent.parentElement;
      }
      if (!listParent) return;

      var gBtn = document.createElement("button");
      gBtn.id = "fr-sidebar-graph-btn";
      gBtn.type = "button";
      gBtn.title = "OptiGehirn Knowledge Graph (Ctrl+Alt+G)";
      gBtn.innerHTML =
        svgBrain() +
        '<span class="fr-sg-label">Graph</span>' +
        '<span class="fr-sg-ind"><span class="fr-graph-dot"></span><span class="fr-graph-badge"></span></span>';
      gBtn.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openGraphView();
      });
      if (anchorItem.nextSibling) listParent.insertBefore(gBtn, anchorItem.nextSibling);
      else listParent.appendChild(gBtn);
      syncBrainBadges();
    } catch {}
  }

  // ------------------------------------------------------------------- lock

  /**
   * Full-window lock. It lives in the same document as the app, so the Claude
   * host cannot destroy it and no extra window is created. The pill stays
   * behind it until access is active.
   */
  function mountLock(root) {
    var wrap = h("div");
    wrap.id = "fr-lock";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-label", "Forma Claude Access");

    var shell = h("div", "fr-lk-shell");

    var top = h("div", "fr-lk-top");
    var brand = h("div", "fr-lk-brand");
    brand.innerHTML =
      '<svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden="true">' +
      '<rect x="0.75" y="0.75" width="30.5" height="30.5" rx="4" fill="#121214" stroke="#35353B" stroke-width="1.5"/>' +
      '<path d="M9 8h14v3.5H13v3.5h8v3.5h-8V24H9V8Z" fill="#EDEDED"/>' +
      '<rect x="20" y="20" width="4" height="4" rx="1" fill="#E07B55"/>' +
      "</svg>" +
      '<div><span class="fr-lk-brand-name">Forma Claude</span><span class="fr-lk-brand-sub">Access</span></div>';
    var pill = h("div", "fr-lk-pill");
    pill.dataset.tone = "accent";
    var pillDot = h("span", "fr-lk-dot");
    var pillLabel = h("span", null, "Checking");
    pill.appendChild(pillDot);
    pill.appendChild(pillLabel);
    top.appendChild(brand);
    top.appendChild(pill);
    shell.appendChild(top);

    var card = h("div", "fr-lk");
    var heading = h("h1", null, "Checking access");
    var sub = h("p", "fr-lk-sub", "Verifying your device binding with Forma.");
    card.appendChild(heading);
    card.appendChild(sub);

    var maskedWrap = h("div", "fr-lk-hidden");
    maskedWrap.appendChild(h("div", "fr-lk-label", "Current key"));
    var maskedVal = h("div", "fr-lk-readout", "—");
    maskedWrap.appendChild(maskedVal);
    card.appendChild(maskedWrap);

    var inputWrap = h("div", "fr-lk-hidden");
    inputWrap.appendChild(h("label", "fr-lk-label", "License key"));
    var input = h("textarea");
    input.setAttribute("spellcheck", "false");
    input.setAttribute("autocomplete", "off");
    input.setAttribute("autocapitalize", "off");
    input.placeholder = "FORMA1.…";
    inputWrap.appendChild(input);
    card.appendChild(inputWrap);

    var actions = h("div", "fr-lk-actions");
    var go = h("button", "fr-lk-go", "Checking…");
    go.type = "button";
    go.disabled = true;
    var secBtn = h("button", "fr-lk-sec fr-lk-hidden", "Get a key");
    secBtn.type = "button";
    var pasteBtn = h("button", "fr-lk-sec fr-lk-hidden", "Paste");
    pasteBtn.type = "button";
    actions.appendChild(go);
    actions.appendChild(secBtn);
    actions.appendChild(pasteBtn);
    card.appendChild(actions);

    var msg = h("div", "fr-lk-msg");
    msg.setAttribute("role", "status");
    msg.setAttribute("aria-live", "polite");
    var msgText = h("span");
    var hint = h("code");
    hint.style.display = "none";
    msg.appendChild(msgText);
    msg.appendChild(hint);
    card.appendChild(msg);

    var meta = h("div", "fr-lk-meta");
    var mDev = h("div");
    mDev.appendChild(h("div", "fr-lk-kv-k", "Bound device"));
    var mDevVal = h("div", "fr-lk-kv-v");
    var devSpan = h("span", null, "—");
    var copyDev = h("button", "fr-lk-copy", "Copy");
    copyDev.type = "button";
    mDevVal.appendChild(devSpan);
    mDevVal.appendChild(copyDev);
    mDev.appendChild(mDevVal);

    var mPlan = h("div");
    mPlan.appendChild(h("div", "fr-lk-kv-k", "Plan"));
    var planSpan = h("div", "fr-lk-kv-v", "Standard");
    mPlan.appendChild(planSpan);

    var mWin = h("div");
    mWin.appendChild(h("div", "fr-lk-kv-k", "Session window"));
    var winSpan = h("div", "fr-lk-kv-v", "5h rolling");
    mWin.appendChild(winSpan);

    meta.appendChild(mDev);
    meta.appendChild(mPlan);
    meta.appendChild(mWin);
    card.appendChild(meta);
    shell.appendChild(card);

    var foot = h("div", "fr-lk-foot");
    foot.appendChild(h("span", null, "Your key is bound to this device. It renews while you use it."));
    shell.appendChild(foot);

    wrap.appendChild(shell);
    root.appendChild(wrap);

    var busy = false;
    var uiState = "checking";
    var lastSnap = null;
    var countdownTimer = null;
    var progressTimer = null;
    var disposed = false;

    function say(text, kind, url) {
      msg.className = "fr-lk-msg" + (kind ? " fr-" + kind : "");
      msgText.textContent = text || "";
      if (url) {
        hint.textContent = url;
        hint.style.display = "inline-block";
      } else {
        hint.textContent = "";
        hint.style.display = "none";
      }
    }

    function fmtLeft(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return "Expired";
      var sec = Math.floor(ms / 1000);
      var hr = Math.floor(sec / 3600);
      var mn = Math.floor((sec % 3600) / 60);
      var sc = sec % 60;
      if (hr > 0) return hr + "h " + String(mn).padStart(2, "0") + "m";
      return mn + "m " + String(sc).padStart(2, "0") + "s";
    }

    function normalizeKey(raw) {
      return String(raw || "").trim().replace(/\s+/g, "");
    }

    function validateLocally(raw) {
      var k = normalizeKey(raw);
      if (!k) return { ok: false, error: "Paste a key first." };
      if (k.indexOf("FORMA1.") !== 0) return { ok: false, error: "Key must start with FORMA1." };
      var parts = k.split(".");
      if (parts.length !== 3) return { ok: false, error: "Key must have three dot-separated segments." };
      if (!/^[A-Za-z0-9_-]{20,4000}$/.test(parts[1]) || !/^[A-Za-z0-9_-]{40,200}$/.test(parts[2])) {
        return { ok: false, error: "Key encoding is malformed. Copy the full key again." };
      }
      try {
        var b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
        while (b64.length % 4) b64 += "=";
        var parsed = JSON.parse(atob(b64));
        if (!parsed || typeof parsed !== "object" || !parsed.id) {
          return { ok: false, error: "Key payload checksum failed." };
        }
      } catch {
        return { ok: false, error: "Key payload is not valid JSON." };
      }
      return { ok: true, key: k };
    }

    function dismiss() {
      disposed = true;
      if (countdownTimer) clearInterval(countdownTimer);
      if (progressTimer) clearTimeout(progressTimer);
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      refreshStatus().catch(function () {});
    }

    function updateCountdown() {
      if (disposed) return;
      var exp = lastSnap && lastSnap.expiresAt ? lastSnap.expiresAt : 0;
      var rl = lastSnap && lastSnap.rateLimitUntil ? lastSnap.rateLimitUntil : 0;
      if (uiState === "rate-limited" && rl > Date.now()) {
        winSpan.textContent = "Retry in " + Math.ceil((rl - Date.now()) / 1000) + "s";
      } else if (exp > Date.now()) {
        winSpan.textContent = fmtLeft(exp - Date.now());
      } else if (uiState === "expired") {
        winSpan.textContent = "Expired";
      } else {
        winSpan.textContent = "5h rolling";
      }
    }

    function renderState(nextState, snap) {
      uiState = nextState;
      if (snap) lastSnap = snap;
      var s = lastSnap || {};
      devSpan.textContent = s.shortDevice || (s.device ? "FRM-" + s.device.slice(0, 4).toUpperCase() + "-" + s.device.slice(4, 8).toUpperCase() : "—");
      planSpan.textContent = s.accessType ? String(s.accessType).replace(/^./, function (c) { return c.toUpperCase(); }) : "Standard";
      maskedWrap.classList.toggle("fr-lk-hidden", !s.maskedKey);
      if (s.maskedKey) maskedVal.textContent = s.maskedKey;

      inputWrap.classList.add("fr-lk-hidden");
      secBtn.classList.add("fr-lk-hidden");
      pasteBtn.classList.add("fr-lk-hidden");
      go.disabled = busy;

      if (uiState === "checking") {
        pill.dataset.tone = "accent";
        pillLabel.textContent = "Checking";
        heading.textContent = "Checking access";
        sub.textContent = "Verifying your device binding with Forma.";
        go.disabled = true;
        go.textContent = "Checking…";
      } else if (uiState === "validating") {
        pill.dataset.tone = "accent";
        pillLabel.textContent = "Validating";
        heading.textContent = "Validating key";
        sub.textContent = "Checking signature and binding to this device.";
        inputWrap.classList.remove("fr-lk-hidden");
        go.disabled = true;
        go.textContent = "Validating…";
      } else if (uiState === "active") {
        if (s.leaseMissing) {
          pill.dataset.tone = "warn";
          pillLabel.textContent = "Reconnecting";
          heading.textContent = "Active, reconnecting";
          sub.textContent = "Your key is valid. Reconnecting the session lease automatically.";
          go.disabled = false;
          go.textContent = "Continue";
          setTimeout(function () { if (!disposed) dismiss(); }, 900);
        } else {
          dismiss();
          return;
        }
      } else if (uiState === "expired") {
        pill.dataset.tone = "warn";
        pillLabel.textContent = "Expired";
        heading.textContent = "Key expired";
        sub.textContent = "Your session window ended. Get a fresh key or paste one below.";
        inputWrap.classList.remove("fr-lk-hidden");
        pasteBtn.classList.remove("fr-lk-hidden");
        secBtn.classList.remove("fr-lk-hidden");
        go.textContent = "Get a new key";
        secBtn.textContent = "Unlock with pasted key";
      } else if (uiState === "revoked") {
        pill.dataset.tone = "danger";
        pillLabel.textContent = "Revoked";
        heading.textContent = "Key revoked";
        sub.textContent = s.message || "This key was revoked. Obtain a new key to continue.";
        inputWrap.classList.remove("fr-lk-hidden");
        pasteBtn.classList.remove("fr-lk-hidden");
        secBtn.classList.remove("fr-lk-hidden");
        go.textContent = "Get a new key";
        secBtn.textContent = "Unlock with pasted key";
      } else if (uiState === "network") {
        pill.dataset.tone = "warn";
        pillLabel.textContent = "Offline";
        heading.textContent = "Cannot reach Forma";
        sub.textContent = s.message || "The license server did not respond. Retry when connected.";
        secBtn.classList.remove("fr-lk-hidden");
        go.textContent = "Retry now";
        secBtn.textContent = "Enter a key";
      } else if (uiState === "rate-limited") {
        pill.dataset.tone = "warn";
        pillLabel.textContent = "Rate limited";
        heading.textContent = "Too many attempts";
        sub.textContent = s.message || "Wait a moment before trying again.";
        go.textContent = "Retry";
      } else {
        pill.dataset.tone = "accent";
        pillLabel.textContent = "Key required";
        heading.textContent = "Enter your Forma Claude key";
        sub.textContent = "Paste a FORMA1 key bound to this device, or open the key page.";
        inputWrap.classList.remove("fr-lk-hidden");
        pasteBtn.classList.remove("fr-lk-hidden");
        secBtn.classList.remove("fr-lk-hidden");
        go.textContent = "Unlock";
        secBtn.textContent = "Get a key";
      }
      updateCountdown();
    }

    function applySnap(snap) {
      if (!snap || disposed) return;
      if (snap.status === "active") return renderState("active", snap);
      if (snap.status === "checking") return renderState("checking", snap);
      if (snap.status === "expired") {
        say(snap.message || "Your key has expired.", "warn");
        return renderState("expired", snap);
      }
      if (snap.status === "revoked") {
        say(snap.message || "This key was revoked.", "bad");
        return renderState("revoked", snap);
      }
      if (snap.status === "rate-limited") {
        say(snap.message || "Too many attempts.", "warn");
        return renderState("rate-limited", snap);
      }
      if (snap.status === "offline") {
        say(snap.message || "The license server could not be reached.", "warn");
        return renderState("network", snap);
      }
      if (snap.message && !/enter your forma claude key/i.test(snap.message)) {
        say(snap.message, "bad");
      }
      renderState("needs-key", snap);
      setTimeout(function () { if (!disposed) input.focus(); }, 60);
    }

    function submit() {
      if (busy) return;
      var check = validateLocally(input.value);
      if (!check.ok) {
        say(check.error, "bad");
        input.focus();
        return;
      }
      input.value = check.key;
      busy = true;
      renderState("validating");
      say("Checking signature…");
      progressTimer = setTimeout(function () {
        if (busy) say("Waiting for Forma license server…");
      }, 400);
      ipc
        .invoke(CH.licenseActivate, { key: check.key })
        .then(function (result) {
          clearTimeout(progressTimer);
          busy = false;
          if (result && result.ok) {
            say("Unlocked.", "ok");
            setTimeout(dismiss, 220);
            return;
          }
          if (result && result.state) applySnap(result.state);
          else renderState("needs-key");
          say((result && result.message) || "Key rejected.", "bad");
        })
        .catch(function () {
          clearTimeout(progressTimer);
          busy = false;
          renderState("network");
          say("Could not reach the license server.", "warn");
        });
    }

    function openSite() {
      say("Opening your browser…");
      ipc
        .invoke(CH.licenseOpenKey)
        .then(function (result) {
          if (result && result.ok) {
            say("Complete the checkpoint in your browser, then paste your key here.", "ok");
            return;
          }
          var url = (result && result.url) || "";
          say("Could not open browser. Open this address:", "bad", url);
        })
        .catch(function () {
          say("Could not open browser.", "bad");
        });
    }

    go.addEventListener("click", function () {
      if (uiState === "active") return dismiss();
      if (uiState === "expired" || uiState === "revoked") return openSite();
      if (uiState === "network" || uiState === "rate-limited") {
        renderState("checking");
        say("Retrying…");
        ipc.invoke(CH.licenseRefresh).then(applySnap).catch(function () {
          renderState("network");
          say("License server still unreachable.", "warn");
        });
        return;
      }
      submit();
    });

    secBtn.addEventListener("click", function () {
      if (uiState === "needs-key") return openSite();
      if (uiState === "network") {
        renderState("needs-key");
        setTimeout(function () { input.focus(); }, 40);
        return;
      }
      submit();
    });

    pasteBtn.addEventListener("click", function () {
      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(function (txt) {
          var norm = normalizeKey(txt);
          input.value = norm;
          var check = validateLocally(norm);
          if (!check.ok) say(check.error, "bad");
          else say("Key format valid. Press Unlock.", "ok");
          input.focus();
        }).catch(function () {
          input.focus();
          say("Press Ctrl+V to paste your key.");
        });
      } else {
        input.focus();
      }
    });

    input.addEventListener("paste", function () {
      setTimeout(function () {
        var norm = normalizeKey(input.value);
        input.value = norm;
        var check = validateLocally(norm);
        if (norm && !check.ok) say(check.error, "bad");
        else if (norm) say("Key format valid. Press Unlock.", "ok");
      }, 0);
    });

    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
        e.preventDefault();
        submit();
      } else if (e.key === "Escape") {
        say("");
      }
    });

    copyDev.addEventListener("click", function () {
      var val = devSpan.textContent;
      if (!val || val === "—") return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).catch(function () {});
      }
      copyDev.textContent = "Copied";
      setTimeout(function () { copyDev.textContent = "Copy"; }, 1500);
    });

    wrap.addEventListener("keydown", function (e) {
      if (e.key !== "Tab") return;
      var focusables = Array.prototype.slice.call(
        wrap.querySelectorAll("button:not(:disabled):not(.fr-lk-hidden), textarea:not(.fr-lk-hidden)")
      ).filter(function (el) { return el.offsetParent !== null; });
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });

    wrap.addEventListener("contextmenu", function (e) { e.preventDefault(); e.stopPropagation(); });
    wrap.addEventListener("dragstart", function (e) { e.preventDefault(); });

    countdownTimer = setInterval(updateCountdown, 1000);

    // Fix startup IPC race: poll CH.licenseState with backoff until main process finishes installFormaClaude()
    var bootDelays = [0, 250, 500, 900, 1400, 2000, 2600];
    function probeBoot(attempt) {
      if (disposed) return;
      ipc
        .invoke(CH.licenseState)
        .then(function (snap) {
          if (!snap) return;
          if (snap.status === "checking" && attempt < bootDelays.length - 1) {
            applySnap(snap);
            setTimeout(function () { probeBoot(attempt + 1); }, bootDelays[attempt + 1]);
            return;
          }
          applySnap(snap);
        })
        .catch(function () {
          if (attempt < bootDelays.length - 1) {
            setTimeout(function () { probeBoot(attempt + 1); }, bootDelays[attempt + 1]);
          } else {
            renderState("network");
            say("License service did not respond. Retry or enter a key.", "warn");
          }
        });
    }
    probeBoot(0);

    return wrap;
  }

  // ------------------------------------------------------------------- boot

  function start() {
    if (document.getElementById("fr-root")) return;

    var style = document.createElement("style");
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);

    var root = h("div");
    root.id = "fr-root";

    var btn = h("button");
    btn.id = "fr-btn";
    btn.type = "button";
    btn.title = "Limit Reset — left-click to reset, right-click for chats & settings";
    btn.setAttribute("aria-label", "Limit Reset");
    btn.innerHTML = ICON + ringSvg(14) + CHECK;
    var label = h("span", "fr-label", "Limit Reset");
    btn.appendChild(label);
    el.label = label;
    btn.style.display = "none";
    btn.addEventListener("mousedown", function (e) {
      e.preventDefault();
    });
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (state.running) {
        ipc.invoke(CH.cancel);
        return;
      }
      startReset();
    });
    // Plain button: no context menu, no hidden secondary action.
    btn.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      e.stopPropagation();
    });
    el.btn = btn;

    var arch = h("button");
    arch.id = "fr-arch";
    arch.type = "button";
    arch.title = "Saved chats";
    arch.setAttribute("aria-label", "Saved chats");
    arch.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" ' +
      'stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4.2v4.6h4.6"/>' +
      '<path d="M12 8v4.4l2.8 1.7"/></svg>';
    var archCount = document.createElement("span");
    archCount.id = "fr-arch-count";
    archCount.textContent = "";
    arch.appendChild(archCount);
    arch.addEventListener("mousedown", function (e) {
      e.preventDefault();
    });
    arch.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      state.tab = "archive";
      openPanel();
    });
    arch.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      e.stopPropagation();
    });
    el.arch = arch;

    var strip = h("div", "forma-toolstrip");
    strip.style.display = "none";

    var modeTabs = h("div", "forma-modes");
    var indicator = h("span", "forma-mode-indicator");
    modeTabs.appendChild(indicator);
    [
      ["plan", "Plan"],
      ["read", "Read"],
      ["confirm", "Ask"],
      ["full", "Full access"],
    ].forEach(function (def) {
      var mb = h("button", def[0] === "full" ? "active" : "", def[1]);
      mb.type = "button";
      mb.dataset.mode = def[0];
      mb.addEventListener("mousedown", function (e) { e.preventDefault(); });
      mb.addEventListener("click", async function (e) {
        e.preventDefault();
        e.stopPropagation();
        try {
          state.agent = await ipc.invoke(CH.agentSetConfig, { mode: def[0] });
          syncCodeUi();
          toast("Mode: " + def[1]);
        } catch (err) {
          toast(err?.message || "Failed to switch mode");
        }
      });
      modeTabs.appendChild(mb);
    });
    el.modeTabs = modeTabs;

    var stripFolder = h("button", "forma-strip-btn");
    stripFolder.type = "button";
    stripFolder.innerHTML = svgDir() + "<span>workspace</span>";
    stripFolder.addEventListener("mousedown", function (e) { e.preventDefault(); });
    stripFolder.addEventListener("click", async function (e) {
      e.preventDefault();
      e.stopPropagation();
      try {
        state.agent = await ipc.invoke(CH.agentPickWorkspace);
        syncCodeUi();
      } catch {}
    });
    stripFolder.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      e.stopPropagation();
      state.tab = "code";
      openPanel();
    });
    el.stripFolder = stripFolder;

    var stripTools = h("button", "forma-strip-btn");
    stripTools.type = "button";
    stripTools.title = "Open Forma Code settings (right-click to toggle tools)";
    stripTools.innerHTML = svgBolt() + "<span>24 tools</span>";
    stripTools.addEventListener("mousedown", function (e) { e.preventDefault(); });
    stripTools.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      state.tab = "code";
      openPanel();
    });
    stripTools.addEventListener("contextmenu", async function (e) {
      e.preventDefault();
      e.stopPropagation();
      try {
        var cur = state.agent || (await ipc.invoke(CH.agentState));
        state.agent = await ipc.invoke(CH.agentSetConfig, { enabled: !cur.enabled });
        syncCodeUi();
        toast(state.agent.enabled ? "Forma Code enabled" : "Forma Code paused");
      } catch {}
    });
    el.stripTools = stripTools;

    var stripModel = h("button", "forma-strip-btn");
    stripModel.type = "button";
    stripModel.textContent = "Auto";
    stripModel.addEventListener("mousedown", function (e) { e.preventDefault(); });
    stripModel.addEventListener("click", async function (e) {
      e.preventDefault();
      e.stopPropagation();
      try {
        var cur = (state.agent && state.agent.model) || "";
        var idx = -1;
        MODEL_CATALOG.forEach(function (m, i) { if (m.id === cur) idx = i; });
        var next = MODEL_CATALOG[(idx + 1) % MODEL_CATALOG.length];
        state.agent = await ipc.invoke(CH.agentSetConfig, { model: next.id });
        syncCodeUi();
        toast("Model: " + next.label);
      } catch (err) {
        toast(err && err.message ? err.message : "Model switch failed");
      }
    });
    stripModel.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      e.stopPropagation();
      state.tab = "code";
      openPanel();
    });
    el.stripModel = stripModel;

    var stripStatus = h("span", "forma-live-state", "24 tools ready");
    el.stripStatus = stripStatus;

    var stripStop = h("button", "forma-strip-btn forma-strip-stop", "Stop");
    stripStop.type = "button";
    stripStop.style.display = "none";
    stripStop.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      ipc.invoke(CH.agentStop);
      finalizeRunningTools("done");
      updateStripLiveState();
    });
    el.stripStop = stripStop;

    strip.appendChild(modeTabs);
    strip.appendChild(stripFolder);
    strip.appendChild(stripTools);
    strip.appendChild(stripModel);
    strip.appendChild(stripStatus);
    strip.appendChild(stripStop);
    strip.appendChild(arch);
    strip.appendChild(btn);
    btn.style.display = "";
    arch.style.display = "";
    el.toolstrip = strip;

    var toastEl = h("div");
    toastEl.id = "fr-toast";
    toastEl.setAttribute("role", "status");
    el.toast = toastEl;

    var summaryToastEl = h("div");
    summaryToastEl.id = "fr-summary-toast";
    summaryToastEl.setAttribute("role", "status");
    summaryToastEl.addEventListener("mouseenter", function () {
      if (state.summaryToastTimer) {
        clearTimeout(state.summaryToastTimer);
        state.summaryToastTimer = null;
      }
    });
    summaryToastEl.addEventListener("mouseleave", function () {
      if (summaryToastEl.classList.contains("fr-on") && !state.summaryToastTimer) {
        state.summaryToastTimer = setTimeout(hideSummaryToast, 3500);
      }
    });
    el.summaryToast = summaryToastEl;

    buildPanel();
    buildGraphOverlay(root);

    var turnFilesBar = h("div", "forma-turn-files-bar");
    turnFilesBar.innerHTML =
      '<div class="forma-tf-head"><span class="forma-tf-label">Edited 0 files</span>' +
      '<button type="button" class="forma-tf-undo" title="Ask Claude to undo this turn’s file changes">Undo</button>' +
      '<span class="forma-tf-totals"></span><span class="forma-tf-chev">▴</span></div>' +
      '<div class="forma-tf-list"></div>';
    turnFilesBar.querySelector(".forma-tf-head").addEventListener("click", function (ev) {
      if (ev.target.closest(".forma-tf-undo")) return;
      turnFilesBar.classList.toggle("is-expanded");
    });
    turnFilesBar.querySelector(".forma-tf-undo").addEventListener("click", async function (ev) {
      ev.stopPropagation();
      var cid = (location.pathname.match(/\/chat\/([a-f0-9-]{8,})/i) || [])[1] || "default";
      try {
        var r = await ipc.invoke(CH.agentUndoTurn, { chatId: cid });
        if (!r?.restored?.length && !r?.removed?.length) r = await ipc.invoke(CH.agentUndoTurn, { chatId: "default" });
        toast("Undid turn changes (" + ((r?.restored?.length || 0) + (r?.removed?.length || 0)) + " files)");
      } catch (err) {
        toast(err?.message || "Couldn't undo changes");
      }
    });
    el.turnFilesBar = turnFilesBar;

    var slashMenu = h("div", "forma-slash-menu");
    el.slashMenu = slashMenu;

    var diffModal = h("div");
    diffModal.id = "forma-diff-modal";
    diffModal.innerHTML =
      '<div class="forma-diff-box">' +
      '<div class="forma-diff-head"><span class="forma-diff-title" style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></span>' +
      '<span class="forma-diff-stats"></span>' +
      '<button type="button" class="forma-shell-copy" id="forma-diff-close">Close</button></div>' +
      '<div class="forma-diff-body"></div></div>';
    diffModal.addEventListener("click", function (ev) {
      if (ev.target === diffModal || ev.target.id === "forma-diff-close") diffModal.classList.remove("is-open");
    });
    el.diffModal = diffModal;

    root.appendChild(turnFilesBar);
    root.appendChild(slashMenu);
    root.appendChild(strip);
    root.appendChild(diffModal);
    root.appendChild(el.backdrop);
    root.appendChild(toastEl);
    root.appendChild(summaryToastEl);
    document.documentElement.appendChild(root);

    mountLock(root);

    bindKeys();
    window.addEventListener("message", function (ev) {
      if (ev.source !== window || !ev.data) return;
      if (ev.data.__formaBatchSummary) {
        showBatchSummary(ev.data.__formaBatchSummary);
        return;
      }
      if (!ev.data.__formaStreamState) return;
      var st = ev.data.__formaStreamState;
      if (st.state === "thinking") {
        state.liveStreaming = true;
        clearDraftTool();
        if (!state.thinkingState) {
          state.thinkingState = { startedAt: Date.now(), endedAt: null, active: true, text: "", userToggled: false };
        } else {
          state.thinkingState.active = true;
          state.thinkingState.endedAt = null;
        }
      } else if (st.state === "thinking-delta") {
        state.liveStreaming = true;
        if (!state.thinkingState) {
          state.thinkingState = { startedAt: Date.now(), endedAt: null, active: true, text: "", userToggled: false };
        }
        state.thinkingState.active = true;
        state.thinkingState.endedAt = null;
        // Thinking text is not rendered by us (the native app shows it), so do
        // not accumulate an ever-growing string on every delta.
      } else if (st.state === "thinking-stop") {
        if (state.thinkingState) {
          state.thinkingState.active = false;
          state.thinkingState.endedAt = state.thinkingState.endedAt || Date.now();
        }
      } else if (st.state === "draft-tool") {
        state.liveStreaming = true;
        if (state.thinkingState && state.thinkingState.active) {
          state.thinkingState.active = false;
          state.thinkingState.endedAt = Date.now();
        }
        renderDraftTool(st.draft);
      } else if (st.state === "tool") {
        state.liveStreaming = true;
        if (state.thinkingState && state.thinkingState.active) {
          state.thinkingState.active = false;
          state.thinkingState.endedAt = Date.now();
        }
      } else if (st.state === "reflecting") {
        state.liveStreaming = true;
        if (state.thinkingState && state.thinkingState.active) {
          state.thinkingState.active = false;
          state.thinkingState.endedAt = Date.now();
        }
        renderReflectChip();
      } else if (st.state === "reflected") {
        renderReflectChip();
      } else if (st.state === "tool-done") {
        finalizeRunningTools("done");
      } else if (st.state === "answering") {
        finalizeRunningTools("done");
      } else if (st.state === "done") {
        state.liveStreaming = false;
        if (state.reflectState && state.reflectState.active) {
          state.reflectState.active = false;
          renderReflectChip();
        }
        finalizeRunningTools("done");
      }
      renderThinkingCard();
      updateStripLiveState();
      ensureInlineTicker();
    });
    ipc.on(CH.event, function (_e, ev) {
      onEvent(ev);
    });
    ipc.on(CH.agentEvent, function (_e, msg) {
      onAgentEvent(msg);
    });
    ipc.on(CH.brainUpdated, function (_e, snap) {
      syncBrainBadges(snap);
      if (graphCtrl.open) ingestBrainData(snap);
    });

    // Track composer smoothly via ResizeObserver + rAF
    startTracking();
    ensureSidebarGraphButton();
    setInterval(ensureSidebarGraphButton, 1200);

    refreshStatus().then(function () {
      if (state.status && state.status.running) setLive(true);
    });
    refreshAgent();
    refreshBrainState();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
