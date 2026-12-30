// Threads composition rules: validators, (de)serialisation and Auto-Split.

export const MAX_BYTES = 500;
export const MAX_LINKS = 5;
export const SPLIT_TARGET_BYTES = 480;
export const MAX_CAROUSEL = 20;

const encoder = new TextEncoder();
export const byteLength = (s = '') => encoder.encode(s).length;

const LINK_RE = /https?:\/\/[^\s]+/g;
export function extractLinks(text = '') {
  return [...new Set(text.match(LINK_RE) || [])];
}

export function validateNode(text = '', index = 0) {
  const bytes = byteLength(text);
  const links = extractLinks(text).length;
  const bytesOver = bytes > MAX_BYTES;
  const linksOver = links > MAX_LINKS;
  return {
    bytes,
    links,
    bytesOver,
    linksOver,
    rootHasLink: index === 0 && links > 0,
    empty: text.trim().length === 0,
    valid: !bytesOver && !linksOver,
  };
}

export function validateTopicTag(tag = '') {
  const t = tag.trim();
  const len = [...t].length;
  if (len === 0) return { ok: false, empty: true, msg: 'Topic tag wajib diisi (1–50 karakter).' };
  if (len > 50) return { ok: false, msg: `Topic tag maksimal 50 karakter (${len}).` };
  if (/[.&]/.test(t)) return { ok: false, msg: 'Topic tag tidak boleh mengandung "." atau "&".' };
  return { ok: true, msg: '' };
}

const AMAZON_HOST_RE = /(^|\.)(media-amazon\.com|images-amazon\.com|ssl-images-amazon\.com|amazon\.[a-z.]+)$/i;
export function isAmazonHostedUrl(url) {
  try {
    return AMAZON_HOST_RE.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export const uid = () =>
  (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`).slice(0, 12);

export function newProjectId() {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `PRJ-${ymd}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

export const emptyNode = (text = '') => ({ id: uid(), text, media_urls: [], image_prompts: [] });

const toArray = (v) => {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim()) {
    const s = v.trim();
    if (s.startsWith('[')) {
      try {
        return JSON.parse(s);
      } catch {
        /* fallthrough */
      }
    }
    return s.split(/[\s,]+/);
  }
  return [];
};

/** Tolerant parser for `thread_nodes_json` (string | array | {nodes}). */
export function parseNodes(raw) {
  let data = raw;
  if (typeof data === 'string') {
    try {
      data = data.trim() ? JSON.parse(data) : [];
    } catch {
      data = [{ text: data }];
    }
  }
  if (data && !Array.isArray(data) && Array.isArray(data.nodes)) data = data.nodes;
  if (!Array.isArray(data)) data = [];
  const nodes = data
    .map((n) => {
      if (typeof n === 'string') return { ...emptyNode(n) };
      const media = toArray(n?.media_urls ?? n?.image_urls ?? n?.images ?? n?.media ?? [])
        .map((u) => (typeof u === 'string' ? u : u?.url))
        .filter((u) => typeof u === 'string' && /^(https?:|blob:)/.test(u));
      return {
        id: uid(),
        text: String(n?.text ?? n?.content ?? ''),
        media_urls: media,
        image_prompts: toArray(n?.image_prompts).filter((p) => typeof p === 'string'),
      };
    })
    .filter(Boolean);
  return nodes.length ? nodes : [emptyNode()];
}

/** Serialise to the backend `thread_nodes_json` string. */
export function serializeNodes(nodes) {
  return JSON.stringify(
    nodes.map((n, i) => ({
      step: i + 1,
      text: n.text,
      media_urls: (n.media_urls || []).filter((u) => /^https?:\/\//.test(u)),
    })),
  );
}

// ---------------------------------------------------------------- Auto-Split
const NUM_START = /^\s*\(\d+\/\d+\)\s*/;
const NUM_END = /\s*\(\d+\/\d+\)\s*$/;
export const stripNumbering = (t = '') => t.replace(NUM_START, '').replace(NUM_END, '').trim();

const numberSuffix = (i, n) => `\n\n(${i}/${n})`;
const CONTENT_BUDGET = SPLIT_TARGET_BYTES - byteLength(numberSuffix(99, 99));

const fits = (text, budget) => byteLength(text) <= budget && extractLinks(text).length <= MAX_LINKS;

function hardSplit(token, budget) {
  const out = [];
  let cur = '';
  for (const ch of token) {
    if (byteLength(cur + ch) > budget) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function pack(units, joiner, budget) {
  const chunks = [];
  let cur = '';
  for (const u of units) {
    const cand = cur ? cur + joiner + u : u;
    if (fits(cand, budget)) {
      cur = cand;
      continue;
    }
    if (cur.trim()) chunks.push(cur.trim());
    if (fits(u, budget)) {
      cur = u;
    } else {
      const words = u.split(/\s+/).filter(Boolean);
      const pieces = words.length > 1 ? pack(words, ' ', budget) : hardSplit(u, budget);
      chunks.push(...pieces.slice(0, -1));
      cur = pieces[pieces.length - 1] || '';
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}

/**
 * Splits any node exceeding 480 bytes / 5 unique links into several nodes
 * (line-aware, then word-aware), keeps media on the first chunk of each source
 * node, and renumbers the whole thread with "(i/N)".
 */
export function autoSplit(nodes) {
  const out = [];
  let splitCount = 0;
  nodes.forEach((node, idx) => {
    const text = stripNumbering(node.text);
    if (fits(text, CONTENT_BUDGET)) {
      out.push({ ...node, text });
      return;
    }
    const chunks = pack(text.split('\n'), '\n', CONTENT_BUDGET);
    splitCount += Math.max(0, chunks.length - 1);
    chunks.forEach((chunk, ci) => {
      out.push(
        ci === 0
          ? { ...node, text: chunk }
          : { ...emptyNode(chunk), id: `${node.id}-${ci}-${uid().slice(0, 4)}`, _from: idx },
      );
    });
  });
  const total = out.length;
  const result = out
    .filter((n, i) => i === 0 || n.text.trim() || n.media_urls?.length)
    .map((n, i, arr) => ({
      ...n,
      text: arr.length > 1 ? `${n.text}${numberSuffix(i + 1, arr.length)}` : n.text,
    }));
  return { nodes: result.length ? result : nodes, added: splitCount, total };
}
