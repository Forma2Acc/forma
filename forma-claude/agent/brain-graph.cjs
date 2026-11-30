'use strict';

/**
 * brain-graph.cjs — Persistent OptiGehirn Knowledge Graph for Forma Claude.
 *
 * Stores typed nodes (concept, file, command, chat, insight, bug, account) and
 * weighted directed edges (uses, fixes, relates_to, mentions, depends_on) with
 * atomic writes at %APPDATA%\Claude\forma-reset\brain-graph.json.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const NODE_TYPES = new Set(['concept', 'file', 'command', 'chat', 'insight', 'bug', 'account']);
const EDGE_RELATIONS = new Set(['uses', 'fixes', 'relates_to', 'mentions', 'depends_on']);
const MAX_NODES = 1500;
const MAX_EDGES = 4000;

function nowIso() {
  return new Date().toISOString();
}

function normKey(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function makeNodeId(type, label, explicitId) {
  if (explicitId && typeof explicitId === 'string') {
    const cleaned = explicitId.trim().slice(0, 120);
    if (cleaned) return cleaned;
  }
  const t = NODE_TYPES.has(type) ? type : 'concept';
  const k = normKey(label);
  const hash = crypto.createHash('sha1').update(`${t}:${k}`).digest('hex').slice(0, 10);
  const slug = k
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `${t}_${slug || 'node'}_${hash}`;
}

function normalizeNodeType(t) {
  const s = String(t || 'concept').trim().toLowerCase();
  return NODE_TYPES.has(s) ? s : 'concept';
}

function normalizeRelation(r) {
  const s = String(r || 'relates_to').trim().toLowerCase().replace(/\s+/g, '_');
  return EDGE_RELATIONS.has(s) ? s : 'relates_to';
}

function createBrainGraph({ rootDir, onUpdate = () => {}, log = () => {} }) {
  if (!rootDir) throw new Error('brain-graph requires rootDir');
  const filePath = path.join(rootDir, 'brain-graph.json');

  let state = {
    nodes: [],
    edges: [],
    unreadCount: 0,
    revision: 0,
    updatedAt: nowIso(),
  };

  // User-added folders (Obsidian vaults, notes, project docs) indexed as file nodes.
  const sourcesFile = path.join(rootDir, 'brain-sources.json');
  let sources = [];
  const scanning = new Set();

  // Indexes for fast O(1) deduplication
  const byId = new Map();
  const byTypeLabel = new Map();
  const edgeById = new Map();

  function rebuildIndexes() {
    byId.clear();
    byTypeLabel.clear();
    edgeById.clear();
    for (const n of state.nodes) {
      if (!n || !n.id) continue;
      byId.set(n.id, n);
      byTypeLabel.set(`${n.type}:${normKey(n.label)}`, n);
    }
    const validEdges = [];
    for (const e of state.edges) {
      if (!e || !e.source || !e.target) continue;
      if (!byId.has(e.source) || !byId.has(e.target)) continue;
      const eid = e.id || `${e.source}::${e.relation}::${e.target}`;
      e.id = eid;
      if (!edgeById.has(eid)) {
        edgeById.set(eid, e);
        validEdges.push(e);
      }
    }
    state.edges = validEdges;
  }

  function loadSync() {
    try {
      fs.mkdirSync(rootDir, { recursive: true });
      if (!fs.existsSync(filePath)) return;
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (raw && typeof raw === 'object') {
        state = {
          nodes: Array.isArray(raw.nodes) ? raw.nodes.slice(0, MAX_NODES) : [],
          edges: Array.isArray(raw.edges) ? raw.edges.slice(0, MAX_EDGES) : [],
          unreadCount: Math.max(0, Number(raw.unreadCount) || 0),
          revision: Math.max(0, Number(raw.revision) || 0),
          updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : nowIso(),
        };
        rebuildIndexes();
      }
    } catch (err) {
      log('[brain] load failed', { error: err?.message || String(err) });
    }
  }

  function saveSync() {
    try {
      fs.mkdirSync(rootDir, { recursive: true });
      const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', 'utf8');
      fs.renameSync(tmp, filePath);
    } catch (err) {
      log('[brain] save failed', { error: err?.message || String(err) });
    }
  }

  function pruneIfNeeded() {
    if (state.nodes.length <= MAX_NODES && state.edges.length <= MAX_EDGES) return;
    if (state.nodes.length > MAX_NODES) {
      // Keep higher-weight and newer nodes, prune lowest-weight auto nodes first
      const degree = new Map();
      for (const e of state.edges) {
        degree.set(e.source, (degree.get(e.source) || 0) + 1);
        degree.set(e.target, (degree.get(e.target) || 0) + 1);
      }
      state.nodes.sort((a, b) => {
        const sa = (Number(a.weight) || 1) + (degree.get(a.id) || 0) * 0.5 + (a.auto ? 0 : 5);
        const sb = (Number(b.weight) || 1) + (degree.get(b.id) || 0) * 0.5 + (b.auto ? 0 : 5);
        if (sa !== sb) return sb - sa;
        return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      });
      state.nodes = state.nodes.slice(0, MAX_NODES);
      rebuildIndexes();
    }
    if (state.edges.length > MAX_EDGES) {
      state.edges.sort((a, b) => (Number(b.weight) || 1) - (Number(a.weight) || 1));
      state.edges = state.edges.slice(0, MAX_EDGES);
      rebuildIndexes();
    }
  }

  function getSnapshot() {
    return {
      nodes: state.nodes,
      edges: state.edges,
      sources: sources.map((s) => ({ ...s })),
      unreadCount: state.unreadCount,
      revision: state.revision,
      updatedAt: state.updatedAt,
      stats: {
        nodeCount: state.nodes.length,
        edgeCount: state.edges.length,
        sourceCount: sources.length,
      },
    };
  }

  function notify() {
    try {
      onUpdate(getSnapshot());
    } catch {}
  }

  function upsertNodeInternal(input, opts = {}) {
    if (!input || typeof input !== 'object') return null;
    const label = String(input.label || input.title || input.name || '').trim().slice(0, 140);
    if (!label && !input.id) return null;
    const type = normalizeNodeType(input.type);
    const id = makeNodeId(type, label || input.id, input.id);
    const typeLabelKey = label ? `${type}:${normKey(label)}` : '';
    const existing = byId.get(id) || (typeLabelKey ? byTypeLabel.get(typeLabelKey) : null);
    const ts = nowIso();
    const desc = typeof input.description === 'string' ? input.description.trim().slice(0, 4000) : '';
    const tags = Array.isArray(input.tags)
      ? input.tags.map((t) => String(t || '').trim().slice(0, 40)).filter(Boolean)
      : [];

    if (existing) {
      let changed = false;
      if (label && label.length > existing.label.length && !existing.manualLabel) {
        existing.label = label;
        changed = true;
      }
      if (desc && desc !== existing.description) {
        if (!existing.description) {
          existing.description = desc;
          changed = true;
        } else if (!existing.description.includes(desc)) {
          if (opts.replaceDescription) {
            existing.description = desc;
          } else {
            existing.description = (existing.description + '\n' + desc).slice(0, 4000);
          }
          changed = true;
        }
      }
      if (tags.length) {
        const merged = new Set([...(existing.tags || []), ...tags]);
        if (merged.size !== (existing.tags || []).length) {
          existing.tags = [...merged].slice(0, 24);
          changed = true;
        }
      }
      if (input.meta && typeof input.meta === 'object') {
        existing.meta = { ...(existing.meta || {}), ...input.meta };
      }
      existing.weight = Math.min(100, (Number(existing.weight) || 1) + (Number(input.weightDelta) || 0.25));
      existing.updatedAt = ts;
      if (opts.auto === false) existing.auto = false;
      return { node: existing, isNew: false, changed };
    }

    const created = {
      id,
      label: label || id,
      type,
      description: desc,
      tags: [...new Set(tags)].slice(0, 24),
      weight: Math.max(1, Math.min(100, Number(input.weight) || 1)),
      auto: opts.auto !== false && input.auto !== false,
      meta: input.meta && typeof input.meta === 'object' ? input.meta : undefined,
      createdAt: ts,
      updatedAt: ts,
    };
    state.nodes.push(created);
    byId.set(created.id, created);
    if (typeLabelKey) byTypeLabel.set(typeLabelKey, created);
    return { node: created, isNew: true, changed: true };
  }

  function resolveNodeRef(ref) {
    if (!ref) return null;
    const str = String(ref).trim();
    if (!str) return null;
    if (byId.has(str)) return byId.get(str);
    const nk = normKey(str);
    for (const n of state.nodes) {
      if (normKey(n.label) === nk) return n;
    }
    return null;
  }

  function upsertEdgeInternal(input, opts = {}) {
    if (!input || typeof input !== 'object') return null;
    const rawSrc = input.source || input.from;
    const rawDst = input.target || input.to;
    if (!rawSrc || !rawDst) return null;

    let srcNode = resolveNodeRef(rawSrc);
    if (!srcNode) {
      const res = upsertNodeInternal({ label: String(rawSrc), type: input.sourceType || 'concept' }, opts);
      srcNode = res?.node || null;
    }
    let dstNode = resolveNodeRef(rawDst);
    if (!dstNode) {
      const res = upsertNodeInternal({ label: String(rawDst), type: input.targetType || 'concept' }, opts);
      dstNode = res?.node || null;
    }
    if (!srcNode || !dstNode || srcNode.id === dstNode.id) return null;

    const relation = normalizeRelation(input.relation || input.type || input.label);
    const eid = `${srcNode.id}::${relation}::${dstNode.id}`;
    const existing = edgeById.get(eid);
    const ts = nowIso();

    if (existing) {
      existing.weight = Math.min(50, (Number(existing.weight) || 1) + (Number(input.weightDelta) || 0.5));
      existing.updatedAt = ts;
      if (input.label && !existing.label) existing.label = String(input.label).slice(0, 60);
      return { edge: existing, isNew: false };
    }

    const created = {
      id: eid,
      source: srcNode.id,
      target: dstNode.id,
      relation,
      weight: Math.max(0.5, Math.min(50, Number(input.weight) || 1)),
      label: typeof input.label === 'string' && input.label.trim() ? input.label.trim().slice(0, 60) : relation,
      createdAt: ts,
      updatedAt: ts,
    };
    state.edges.push(created);
    edgeById.set(eid, created);
    return { edge: created, isNew: true };
  }

  function writeBatch(payload = {}, opts = {}) {
    const nodesIn = Array.isArray(payload.nodes)
      ? payload.nodes
      : payload.label || payload.title || payload.name
        ? [payload]
        : [];
    const edgesIn = Array.isArray(payload.edges) ? payload.edges : [];
    const markUnread = opts.markUnread !== false && payload.markUnread !== false;

    const writtenNodes = [];
    const writtenEdges = [];
    let addedCount = 0;

    for (const item of nodesIn.slice(0, 40)) {
      const res = upsertNodeInternal(item, opts);
      if (res?.node) {
        writtenNodes.push(res.node);
        if (res.isNew) addedCount += 1;
        if (Array.isArray(item.links)) {
          for (const lnk of item.links.slice(0, 12)) {
            if (typeof lnk === 'string') {
              edgesIn.push({ source: res.node.id, target: lnk, relation: 'relates_to' });
            } else if (lnk && typeof lnk === 'object') {
              edgesIn.push({
                source: res.node.id,
                target: lnk.target || lnk.to || lnk.label || lnk.id,
                relation: lnk.relation || 'relates_to',
              });
            }
          }
        }
      }
    }

    for (const edge of edgesIn.slice(0, 80)) {
      const res = upsertEdgeInternal(edge, opts);
      if (res?.edge) {
        writtenEdges.push(res.edge);
        if (res.isNew) addedCount += 1;
      }
    }

    if (writtenNodes.length || writtenEdges.length) {
      pruneIfNeeded();
      state.revision += 1;
      state.updatedAt = nowIso();
      if (markUnread && addedCount > 0) {
        state.unreadCount = Math.min(999, state.unreadCount + addedCount);
      }
      saveSync();
      notify();
    }

    return {
      ok: true,
      addedCount,
      nodes: writtenNodes,
      edges: writtenEdges,
      revision: state.revision,
      unreadCount: state.unreadCount,
      stats: { nodeCount: state.nodes.length, edgeCount: state.edges.length },
    };
  }

  function readNode(idOrLabel) {
    if (!idOrLabel) {
      // Return top hubs overview
      const deg = new Map();
      for (const e of state.edges) {
        deg.set(e.source, (deg.get(e.source) || 0) + 1);
        deg.set(e.target, (deg.get(e.target) || 0) + 1);
      }
      const topNodes = [...state.nodes]
        .sort((a, b) => (deg.get(b.id) || 0) + (b.weight || 1) - ((deg.get(a.id) || 0) + (a.weight || 1)))
        .slice(0, 25);
      return {
        ok: true,
        overview: true,
        stats: { nodeCount: state.nodes.length, edgeCount: state.edges.length },
        topNodes,
      };
    }
    const node = resolveNodeRef(idOrLabel);
    if (!node) return { ok: false, error: 'Node not found: ' + String(idOrLabel) };
    const outgoing = [];
    const incoming = [];
    for (const e of state.edges) {
      if (e.source === node.id) {
        const t = byId.get(e.target);
        if (t) outgoing.push({ relation: e.relation, weight: e.weight, node: { id: t.id, label: t.label, type: t.type } });
      } else if (e.target === node.id) {
        const s = byId.get(e.source);
        if (s) incoming.push({ relation: e.relation, weight: e.weight, node: { id: s.id, label: s.label, type: s.type } });
      }
    }
    return { ok: true, node, outgoing, incoming };
  }

  function search(query, opts = {}) {
    const q = normKey(query);
    const typeFilter = opts.type ? normalizeNodeType(opts.type) : null;
    const limit = Math.max(1, Math.min(80, Number(opts.limit) || 25));

    const deg = new Map();
    for (const e of state.edges) {
      deg.set(e.source, (deg.get(e.source) || 0) + 1);
      deg.set(e.target, (deg.get(e.target) || 0) + 1);
    }

    const scored = [];
    for (const n of state.nodes) {
      if (typeFilter && n.type !== typeFilter) continue;
      let score = 0;
      if (!q) {
        score = 1;
      } else {
        const lbl = normKey(n.label);
        const desc = normKey(n.description);
        const tagsStr = (n.tags || []).map(normKey).join(' ');
        if (lbl === q) score += 20;
        else if (lbl.includes(q)) score += 10;
        if (tagsStr.includes(q)) score += 6;
        if (desc.includes(q)) score += 4;
      }
      if (score > 0) {
        score += Math.min(5, (deg.get(n.id) || 0) * 0.4 + (n.weight || 1) * 0.1);
        scored.push({ node: n, score });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    const matches = scored.slice(0, limit).map((x) => x.node);
    const idSet = new Set(matches.map((n) => n.id));
    const inducedEdges = state.edges.filter((e) => idSet.has(e.source) && idSet.has(e.target));
    return {
      ok: true,
      query: query || '',
      count: matches.length,
      nodes: matches,
      edges: inducedEdges,
    };
  }

  function indexToolActivity({ chatId = 'default', name, args = {}, outcome }) {
    if (!name || name === 'brain_read' || name === 'brain_search' || name === 'brain_write') return;
    if (name === 'system_info' || name === 'list_skills' || name === 'open_app_settings') return;

    const nodes = [];
    const edges = [];
    const chatNodeId = chatId && chatId !== 'default' ? `chat_${String(chatId).slice(0, 36)}` : null;
    if (chatNodeId) {
      const chatUuid = String(chatId).slice(0, 36);
      nodes.push({
        id: chatNodeId,
        label: `Session ${chatUuid.slice(0, 8)}`,
        type: 'chat',
        description: `Claude session ${chatUuid.slice(0, 8)} — tool activity (${name}) recorded.`,
        tags: ['session'],
        meta: { chatUuid },
        auto: true,
      });
    }

    const filePathArg = args.path || args.destination || args.source;
    if (filePathArg && ['read_file', 'edit_file', 'multi_edit', 'write_file', 'copy_file', 'move_file'].includes(name)) {
      const base = path.basename(String(filePathArg)) || String(filePathArg);
      const fileId = makeNodeId('file', String(filePathArg));
      nodes.push({
        id: fileId,
        label: base,
        type: 'file',
        description: `Path: ${filePathArg} (last action: ${name})`,
        tags: [name, path.extname(base).replace(/^\./, '') || 'file'].filter(Boolean),
        meta: { path: String(filePathArg) },
        auto: true,
      });
      if (chatNodeId) edges.push({ source: chatNodeId, target: fileId, relation: 'uses' });
    } else if (name === 'write_files' && Array.isArray(args.files)) {
      for (const f of args.files.slice(0, 6)) {
        if (!f?.path) continue;
        const base = path.basename(String(f.path)) || String(f.path);
        const fileId = makeNodeId('file', String(f.path));
        nodes.push({
          id: fileId,
          label: base,
          type: 'file',
          description: `Path: ${f.path} (written via write_files)`,
          tags: ['write_files', path.extname(base).replace(/^\./, '') || 'file'].filter(Boolean),
          meta: { path: String(f.path) },
          auto: true,
        });
        if (chatNodeId) edges.push({ source: chatNodeId, target: fileId, relation: 'uses' });
      }
    } else if (name === 'run_command' && args.command) {
      const cmdLabel = String(args.purpose || args.command).trim().replace(/\s+/g, ' ').slice(0, 64);
      const cmdId = makeNodeId('command', cmdLabel);
      const failed = outcome && (!outcome.ok || (outcome.result && Number(outcome.result.exitCode) > 0));
      nodes.push({
        id: cmdId,
        label: cmdLabel,
        type: failed ? 'bug' : 'command',
        description: `Command: ${String(args.command).slice(0, 400)}` + (outcome?.error ? `\nError: ${outcome.error}` : ''),
        tags: ['run_command', failed ? 'error' : 'ok'],
        auto: true,
      });
      if (chatNodeId) edges.push({ source: chatNodeId, target: cmdId, relation: failed ? 'mentions' : 'uses' });
    } else if (name === 'create_skill' && args.name) {
      const sid = makeNodeId('concept', `Skill: ${args.name}`);
      nodes.push({
        id: sid,
        label: `Skill: ${args.name}`,
        type: 'concept',
        description: String(args.description || '').slice(0, 500),
        tags: ['skill'],
        auto: true,
      });
      if (chatNodeId) edges.push({ source: chatNodeId, target: sid, relation: 'uses' });
    } else if (name === 'create_mcp_server' && args.name) {
      const mid = makeNodeId('concept', `MCP: ${args.name}`);
      nodes.push({
        id: mid,
        label: `MCP: ${args.name}`,
        type: 'concept',
        description: `MCP Server (${args.type || 'stdio'}): ${args.command || args.url || ''}`,
        tags: ['mcp'],
        auto: true,
      });
      if (chatNodeId) edges.push({ source: chatNodeId, target: mid, relation: 'depends_on' });
    }

    if (nodes.length) {
      writeBatch({ nodes, edges }, { auto: true, markUnread: true });
    }
  }

  function indexChatMeta({ chatId, title, snippet, preview, messageCount, updatedAt, email } = {}) {
    if (!chatId || !title) return;
    const cleanUuid = String(chatId).trim().slice(0, 36);
    const cleanTitle = String(title).trim().slice(0, 100);
    if (!cleanUuid || !cleanTitle || cleanTitle === 'New chat' || cleanTitle === 'Untitled') return;
    const chatNodeId = `chat_${cleanUuid}`;
    const rawSnippet = String(preview || snippet || '').trim().replace(/\s+/g, ' ').slice(0, 400);
    const countNum = Number.isFinite(Number(messageCount)) ? Number(messageCount) : null;
    const parts = [];
    if (rawSnippet) {
      parts.push(rawSnippet);
    } else {
      parts.push(`Conversation: ${cleanTitle}`);
    }
    const metaBits = [];
    if (countNum !== null && countNum >= 0) metaBits.push(`${countNum} message${countNum === 1 ? '' : 's'}`);
    if (email) metaBits.push(String(email));
    if (updatedAt) metaBits.push(`updated ${String(updatedAt).slice(0, 19).replace('T', ' ')}`);
    if (metaBits.length && !rawSnippet.includes(metaBits[0])) {
      parts.push(metaBits.join(' · '));
    }
    const desc = parts.join('\n').slice(0, 800) || `Conversation: ${cleanTitle}`;
    const meta = { chatUuid: cleanUuid };
    if (countNum !== null && countNum >= 0) meta.messageCount = countNum;
    if (updatedAt) meta.updatedAt = String(updatedAt);
    if (email) meta.email = String(email);
    writeBatch(
      {
        nodes: [
          {
            id: chatNodeId,
            label: cleanTitle,
            type: 'chat',
            description: desc,
            tags: ['chat'],
            meta,
            auto: true,
          },
        ],
        edges: [],
      },
      { auto: true, markUnread: false, replaceDescription: !!rawSnippet },
    );
  }

  function removeNode(idOrLabel) {
    const node = resolveNodeRef(idOrLabel);
    if (!node) {
      return { ok: false, removedId: null, ...getSnapshot() };
    }
    const targetId = node.id;
    state.nodes = state.nodes.filter((n) => n && n.id !== targetId);
    state.edges = state.edges.filter((e) => e && e.source !== targetId && e.target !== targetId);
    state.revision += 1;
    state.updatedAt = nowIso();
    rebuildIndexes();
    saveSync();
    notify();
    return { ok: true, removedId: targetId, ...getSnapshot() };
  }

  function deleteChatNodes(uuids) {
    const list = (Array.isArray(uuids) ? uuids : [uuids])
      .map((u) => String(u || '').trim().toLowerCase())
      .filter(Boolean);
    if (!list.length) return { ok: true, removedCount: 0, ...getSnapshot() };
    const uuidSet = new Set(list);
    const idSet = new Set(list.map((u) => `chat_${u.slice(0, 36)}`));
    const before = state.nodes.length;
    state.nodes = state.nodes.filter((n) => {
      if (!n || !n.id) return false;
      const nidLower = String(n.id).toLowerCase();
      const metaUuid = n.meta && n.meta.chatUuid ? String(n.meta.chatUuid).toLowerCase() : '';
      if (idSet.has(nidLower) || (metaUuid && uuidSet.has(metaUuid))) return false;
      return true;
    });
    const removedCount = before - state.nodes.length;
    if (removedCount > 0) {
      const surviving = new Set(state.nodes.map((n) => n.id));
      state.edges = state.edges.filter((e) => e && surviving.has(e.source) && surviving.has(e.target));
      state.revision += 1;
      state.updatedAt = nowIso();
      rebuildIndexes();
      saveSync();
      notify();
    }
    return { ok: true, removedCount, ...getSnapshot() };
  }

  function markSeen() {
    if (state.unreadCount === 0) return getSnapshot();
    state.unreadCount = 0;
    state.revision += 1;
    state.updatedAt = nowIso();
    saveSync();
    notify();
    return getSnapshot();
  }

  function clear() {
    state.nodes = [];
    state.edges = [];
    sources = [];
    state.unreadCount = 0;
    state.revision += 1;
    state.updatedAt = nowIso();
    rebuildIndexes();
    saveSourcesSync();
    saveSync();
    notify();
    return getSnapshot();
  }

  // -------------------------------------------------------------------------
  // Folder sources (Obsidian vault / notes / docs)
  // -------------------------------------------------------------------------
  const SOURCE_EXTS = new Set([
    '.md', '.markdown', '.txt', '.canvas', '.json', '.yml', '.yaml',
    '.csv', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.py', '.html', '.css',
    '.sh', '.ps1', '.sql',
  ]);
  const SOURCE_SKIP_DIRS = new Set([
    'node_modules', '.git', '.obsidian', '.trash', '.venv', 'venv',
    '__pycache__', 'dist', 'build', '.next', 'target', '$recycle.bin',
    'system volume information',
  ]);
  const MAX_SOURCE_FILES = 900;
  const MAX_SOURCE_FILE_BYTES = 256 * 1024;

  function loadSourcesSync() {
    try {
      if (!fs.existsSync(sourcesFile)) return;
      const raw = JSON.parse(fs.readFileSync(sourcesFile, 'utf8'));
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.sources) ? raw.sources : [];
      sources = list
        .filter((s) => s && s.id && s.path)
        .slice(0, 24)
        .map((s) => ({
          id: String(s.id).slice(0, 60),
          path: String(s.path),
          label: String(s.label || path.basename(String(s.path)) || 'Folder').slice(0, 80),
          enabled: s.enabled !== false,
          addedAt: typeof s.addedAt === 'string' ? s.addedAt : nowIso(),
          lastScanAt: typeof s.lastScanAt === 'string' ? s.lastScanAt : null,
          fileCount: Math.max(0, Number(s.fileCount) || 0),
          nodeCount: Math.max(0, Number(s.nodeCount) || 0),
          error: s.error ? String(s.error).slice(0, 300) : null,
        }));
    } catch (err) {
      log('[brain] sources load failed', { error: err?.message || String(err) });
    }
  }

  function saveSourcesSync() {
    try {
      fs.mkdirSync(rootDir, { recursive: true });
      const tmp = `${sourcesFile}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ sources }, null, 2) + '\n', 'utf8');
      fs.renameSync(tmp, sourcesFile);
    } catch (err) {
      log('[brain] sources save failed', { error: err?.message || String(err) });
    }
  }

  function sourceIdFor(folderPath) {
    const key = path.resolve(String(folderPath || '')).toLowerCase();
    return 'src_' + crypto.createHash('sha1').update(key).digest('hex').slice(0, 12);
  }

  function getSources() {
    return sources.map((s) => ({ ...s }));
  }

  function parseSourceText(raw) {
    const text = String(raw || '').replace(/\r\n?/g, '\n');
    let body = text;
    const tags = [];
    if (text.startsWith('---\n')) {
      const end = text.indexOf('\n---', 4);
      if (end > 0) {
        const fm = text.slice(4, end);
        body = text.slice(end + 4).replace(/^\n+/, '');
        const inline = fm.match(/^tags\s*:\s*(.+)$/im);
        if (inline) {
          const val = inline[1].trim();
          if (val.startsWith('[')) {
            val.replace(/^\[|\]$/g, '').split(',').forEach((t) => tags.push(t.trim()));
          } else {
            val.split(',').forEach((t) => tags.push(t.trim()));
          }
        }
        const block = fm.match(/^tags\s*:\s*\n((?:[ \t]*-\s*.+\n?)+)/im);
        if (block) {
          block[1].split('\n').forEach((line) => {
            const m = line.match(/^[ \t]*-\s*(.+)$/);
            if (m) tags.push(m[1].trim());
          });
        }
      }
    }
    const cleanTags = [...new Set(
      tags
        .map((t) => String(t).trim().replace(/^["']|["']$/g, '').replace(/^#/, '').slice(0, 40))
        .filter(Boolean)
    )].slice(0, 12);
    return { tags: cleanTags, body };
  }

  async function collectSourceFiles(folder) {
    const out = [];
    const queue = [{ dir: folder, rel: '' }];
    let visited = 0;
    while (queue.length && out.length < MAX_SOURCE_FILES * 6 && visited < 30000) {
      const item = queue.shift();
      visited += 1;
      let entries = [];
      try {
        entries = await fs.promises.readdir(item.dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const ent of entries) {
        const name = ent.name;
        if (!name || name.startsWith('.')) continue;
        const abs = path.join(item.dir, name);
        const rel = item.rel ? `${item.rel}/${name}` : name;
        if (ent.isDirectory()) {
          if (SOURCE_SKIP_DIRS.has(name.toLowerCase())) continue;
          queue.push({ dir: abs, rel });
          continue;
        }
        if (!ent.isFile()) continue;
        const ext = path.extname(name).toLowerCase();
        if (!SOURCE_EXTS.has(ext)) continue;
        out.push({ abs, rel, ext });
      }
    }
    const rank = (ext) => (ext === '.md' || ext === '.markdown' ? 0 : ext === '.canvas' ? 1 : ext === '.txt' ? 2 : 3);
    out.sort((a, b) => rank(a.ext) - rank(b.ext) || a.rel.localeCompare(b.rel));
    return out.slice(0, MAX_SOURCE_FILES);
  }

  async function scanSource(source) {
    if (!source || scanning.has(source.id)) return { ok: false, id: source?.id || null, error: 'Scan already running' };
    scanning.add(source.id);
    try {
      const stat = await fs.promises.stat(source.path).catch(() => null);
      if (!stat || !stat.isDirectory()) throw new Error(`Folder not found: ${source.path}`);
      const files = await collectSourceFiles(source.path);

      // Replace only this source's nodes; keep manual knowledge untouched.
      const stale = new Set(
        state.nodes.filter((n) => n && n.meta && n.meta.sourceId === source.id).map((n) => n.id)
      );
      if (stale.size) {
        state.nodes = state.nodes.filter((n) => !stale.has(n.id));
        state.edges = state.edges.filter((e) => e && !stale.has(e.source) && !stale.has(e.target));
        rebuildIndexes();
      }

      const created = [];
      const byNote = new Map();
      for (const file of files) {
        let text = '';
        try {
          const fst = await fs.promises.stat(file.abs);
          if (!fst.isFile() || fst.size > MAX_SOURCE_FILE_BYTES) continue;
          text = await fs.promises.readFile(file.abs, 'utf8');
          if (text.includes('\0')) continue;
        } catch {
          continue;
        }
        const parsed = parseSourceText(text);
        const relNoExt = file.rel.replace(/\.[^.\\/]+$/, '');
        const node = {
          id: 'src_' + crypto.createHash('sha1').update(String(file.abs).toLowerCase()).digest('hex').slice(0, 14),
          label: relNoExt.slice(0, 140),
          type: 'file',
          description:
            `Folder: ${source.label}\nFile: ${file.rel}\n\n` +
            parsed.body.trim().slice(0, 3200),
          tags: [...new Set([source.label, file.ext.replace(/^\./, ''), ...parsed.tags])].slice(0, 24),
          weight: 3,
          auto: true,
          meta: {
            sourceId: source.id,
            sourceFolder: source.path,
            absolutePath: file.abs,
            relPath: file.rel,
            size: text.length,
          },
          createdAt: nowIso(),
          updatedAt: nowIso(),
        };
        created.push(node);
        const base = path.basename(relNoExt).toLowerCase();
        if (!byNote.has(base)) byNote.set(base, node);
        byNote.set(relNoExt.toLowerCase(), node);
      }

      for (const node of created) {
        state.nodes.push(node);
        byId.set(node.id, node);
        const key = `${node.type}:${normKey(node.label)}`;
        if (!byTypeLabel.has(key)) byTypeLabel.set(key, node);
      }

      let linkCount = 0;
      for (const node of created) {
        if (linkCount >= 2500) break;
        const links = new Set();
        const re = /\[\[([^\]|#]{1,120})(?:[#|][^\]]*)?\]\]/g;
        let m;
        while ((m = re.exec(node.description)) && links.size < 30) {
          const key = m[1].trim().toLowerCase().replace(/\.md$/, '');
          if (key) links.add(key);
        }
        for (const key of links) {
          const target = byNote.get(key);
          if (!target || target.id === node.id) continue;
          const eid = `${node.id}::mentions::${target.id}`;
          if (edgeById.has(eid)) continue;
          const edge = {
            id: eid,
            source: node.id,
            target: target.id,
            relation: 'mentions',
            weight: 1,
            label: 'mentions',
            createdAt: nowIso(),
            updatedAt: nowIso(),
          };
          state.edges.push(edge);
          edgeById.set(eid, edge);
          linkCount += 1;
        }
      }

      source.lastScanAt = nowIso();
      source.fileCount = files.length;
      source.nodeCount = created.length;
      source.error = null;
      pruneIfNeeded();
      state.revision += 1;
      state.updatedAt = nowIso();
      saveSourcesSync();
      saveSync();
      notify();
      log('[brain] source scanned', {
        id: source.id,
        folder: source.path,
        files: files.length,
        nodes: created.length,
        links: linkCount,
      });
      return { ok: true, id: source.id, files: files.length, nodesCreated: created.length, links: linkCount };
    } catch (err) {
      source.error = err?.message || String(err);
      source.lastScanAt = nowIso();
      saveSourcesSync();
      notify();
      log('[brain] source scan failed', { id: source.id, error: source.error });
      return { ok: false, id: source.id, error: source.error };
    } finally {
      scanning.delete(source.id);
    }
  }

  async function addSource(folderPath, label) {
    let real = '';
    try {
      real = await fs.promises.realpath(String(folderPath || ''));
    } catch {
      throw new Error('Folder not found: ' + String(folderPath || ''));
    }
    const stat = await fs.promises.stat(real).catch(() => null);
    if (!stat || !stat.isDirectory()) throw new Error('Not a folder: ' + real);
    let source = sources.find((s) => path.resolve(s.path).toLowerCase() === real.toLowerCase());
    if (!source) {
      if (sources.length >= 24) throw new Error('At most 24 folders can be indexed.');
      source = {
        id: sourceIdFor(real),
        path: real,
        label: String(label || path.basename(real) || real).slice(0, 80),
        enabled: true,
        addedAt: nowIso(),
        lastScanAt: null,
        fileCount: 0,
        nodeCount: 0,
        error: null,
      };
      sources.push(source);
      saveSourcesSync();
    }
    const result = await scanSource(source);
    return { ...result, source: { ...source }, ...getSnapshot() };
  }

  function removeSource(idOrPath) {
    const key = String(idOrPath || '').trim();
    const idx = sources.findIndex(
      (s) => s.id === key || path.resolve(s.path).toLowerCase() === path.resolve(key).toLowerCase()
    );
    if (idx < 0) return { ok: false, error: 'Folder not indexed', ...getSnapshot() };
    const [source] = sources.splice(idx, 1);
    const stale = new Set(
      state.nodes.filter((n) => n && n.meta && n.meta.sourceId === source.id).map((n) => n.id)
    );
    if (stale.size) {
      state.nodes = state.nodes.filter((n) => !stale.has(n.id));
      state.edges = state.edges.filter((e) => e && !stale.has(e.source) && !stale.has(e.target));
    }
    state.revision += 1;
    state.updatedAt = nowIso();
    rebuildIndexes();
    saveSourcesSync();
    saveSync();
    notify();
    return { ok: true, removedId: source.id, removedNodes: stale.size, ...getSnapshot() };
  }

  async function scanSourceById(id) {
    const source = sources.find((s) => s.id === id) || null;
    if (!source) return { ok: false, error: 'Folder not indexed', ...getSnapshot() };
    return { ...(await scanSource(source)), ...getSnapshot() };
  }

  async function rescanStale(maxAgeMs = 6 * 60 * 60 * 1000) {
    const results = [];
    for (const source of sources) {
      if (!source.enabled) continue;
      const last = Date.parse(source.lastScanAt || source.addedAt || '') || 0;
      if (maxAgeMs > 0 && Date.now() - last < maxAgeMs) continue;
      results.push(await scanSource(source));
    }
    return results;
  }

  loadSourcesSync();
  loadSync();

  return {
    filePath,
    sourcesFile,
    getState: getSnapshot,
    writeBatch,
    readNode,
    search,
    indexToolActivity,
    indexChatMeta,
    removeNode,
    deleteChatNodes,
    markSeen,
    clear,
    getSources,
    addSource,
    removeSource,
    scanSourceById,
    rescanStale,
  };
}

module.exports = {
  NODE_TYPES,
  EDGE_RELATIONS,
  createBrainGraph,
};
