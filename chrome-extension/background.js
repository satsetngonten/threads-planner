/* Threads Planner Bridge — MV3 service worker.
 *
 * Dashboard ──(onMessageExternal: GENERATE_THREAD)──▶ background
 *   ▶ Gemini Web tab  (content-gemini.js) → strict JSON thread
 *   ▶ Google Flow tab (content-flow.js)   → generated image blobs
 *   ▶ Cloudflare R2 Upload Worker          → public media_urls
 *   ◀ { ok, data: { title, topic_tag, nodes:[{ step, text, image_prompts, media_urls }] }, warnings }
 *
 * No secrets are hardcoded: R2 credentials come from the Dashboard message
 * (r2Config) or from chrome.storage.local (set in the popup).
 */

const DEFAULT_R2_URL = 'https://threads-r2-uploader.satset-ngonten.workers.dev';
const DEFAULT_FLOW_URL = 'https://flow.google.com/';
const DEFAULT_DASHBOARD_URL = 'https://threads-planner.satset-ngonten.workers.dev';
// JPEG/PNG only: Meta Threads API rejects WebP image URLs.
const ALLOWED_TYPES = ['image/jpeg', 'image/png'];
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MENU_ID = 'tp-clip-r2';
const MENU_AUTO_ID = 'tp-shopee-auto-draft';
const MENU_ADD_BUNDLE = 'tp-add-bundle';
const MENU_AMAZON_ADD_BUNDLE = 'tp-amazon-add-bundle';
const MENU_AMAZON_AUTO = 'tp-amazon-auto-draft';
const AMAZON_PATTERNS = [
  'https://www.amazon.com/*',
  'https://www.amazon.co.uk/*',
  'https://www.amazon.ca/*',
  'https://www.amazon.de/*',
  'https://www.amazon.co.jp/*',
  'https://www.amazon.sg/*',
];
const BUNDLE_LIMIT = 10;
const HISTORY_LIMIT = 30;

const jobs = new Map();
let selectorsCache = null;

// ------------------------------------------------------------------ helpers
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadSelectors() {
  if (selectorsCache) return selectorsCache;
  const res = await fetch(chrome.runtime.getURL('selectors.json'));
  selectorsCache = await res.json();
  return selectorsCache;
}

async function getConfig() {
  return chrome.storage.local.get({
    r2UploadUrl: DEFAULT_R2_URL,
    r2UploadApiKey: '',
    defaultAccountId: '',
    flowUrl: DEFAULT_FLOW_URL,
    dashboardUrl: DEFAULT_DASHBOARD_URL,
    imageMode: 'gemini',
    contentMode: 'affiliate',
    promptLang: 'id',
  });
}

/** Keep the service worker alive while a long job is running (Chrome 110+). */
function keepAlive() {
  const timer = setInterval(() => chrome.runtime.getPlatformInfo(() => void chrome.runtime.lastError), 20000);
  return () => clearInterval(timer);
}

function setJob(id, patch) {
  const prev = jobs.get(id) || { id, startedAt: Date.now() };
  const next = { ...prev, ...patch, updatedAt: Date.now() };
  jobs.set(id, next);
  return next;
}

function waitForTabComplete(tabId, timeoutMs) {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn, arg) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      fn(arg);
    };
    const listener = (id, info, tab) => {
      if (id === tabId && info.status === 'complete') finish(resolve, tab);
    };
    const timer = setTimeout(() => finish(reject, new Error('Tab tidak selesai dimuat (timeout).')), timeoutMs);
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError) return finish(reject, new Error(chrome.runtime.lastError.message));
      if (tab.status === 'complete') finish(resolve, tab);
    });
  });
}

/** Re-use an open tab matching `pattern`, otherwise open `url`. Focuses it for reliable rendering. */
async function ensureTab(url, pattern, timeoutMs, { freshIfConversation = false } = {}) {
  const existingTabs = await chrome.tabs.query({ url: pattern });
  let existing = existingTabs[0];
  if (freshIfConversation && existingTabs.length) {
    // Only reuse a clean /app tab; never pollute a prompt with an old conversation's history.
    existing = existingTabs.find((t) => /^https:\/\/gemini\.google\.com\/app\/?(\?.*)?$/.test(t.url || '')) || null;
  }
  let tab;
  if (existing) {
    tab = await chrome.tabs.update(existing.id, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true }).catch(() => {});
  } else {
    tab = await chrome.tabs.create({ url, active: true });
  }
  await waitForTabComplete(tab.id, timeoutMs);
  await sleep(existing ? 600 : 2500); // let the SPA hydrate
  return tab;
}

async function inject(tabId, file) {
  await chrome.scripting.executeScript({ target: { tabId }, files: [file] });
}

function sendToTab(tabId, message, timeoutMs) {
  return Promise.race([
    chrome.tabs.sendMessage(tabId, message),
    sleep(timeoutMs).then(() => {
      throw new Error(`Timeout menunggu tab (${Math.round(timeoutMs / 1000)} dtk).`);
    }),
  ]);
}

// ------------------------------------------------------------- image + R2
async function ensureUploadable(blob) {
  if (ALLOWED_TYPES.includes(blob.type) && blob.size <= MAX_UPLOAD_BYTES) return blob;
  // Re-encode unsupported (avif/gif/octet-stream) or oversized images to JPEG.
  const bitmap = await createImageBitmap(blob);
  let scale = 1;
  for (let attempt = 0; attempt < 5; attempt++) {
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 - attempt * 0.08 });
    if (out.size <= MAX_UPLOAD_BYTES) return out;
    scale *= 0.8;
  }
  throw new Error('Gambar terlalu besar (> 8 MB) setelah kompresi.');
}

async function payloadToBlob(payload) {
  if (payload?.dataUrl) return (await fetch(payload.dataUrl)).blob();
  if (payload?.url) {
    const res = await fetch(payload.url, { credentials: 'include' });
    if (!res.ok) throw new Error(`Gagal mengambil gambar (HTTP ${res.status}).`);
    return res.blob();
  }
  throw new Error('Payload gambar kosong.');
}

async function uploadToR2({ url, key }, accountId, blob) {
  if (!key) throw new Error('R2 UPLOAD_API_KEY belum diisi (popup extension atau Settings dashboard).');
  if (!accountId) throw new Error('account_id kosong.');
  const file = await ensureUploadable(blob);
  const endpoint = new URL(url || DEFAULT_R2_URL);
  endpoint.searchParams.set('account', accountId);
  const res = await fetch(endpoint.toString(), {
    method: 'POST',
    headers: { 'X-API-Key': key, 'Content-Type': file.type },
    body: file,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`R2 Worker HTTP ${res.status}: ${text.slice(0, 120)}`);
  }
  if (!res.ok || !json.ok || !json.url) throw new Error(json.error || `R2 Worker HTTP ${res.status}`);
  return json; // { ok, key, url }
}

// ------------------------------------------------------- generate pipeline
function normalizeThread(raw) {
  const nodes = (Array.isArray(raw?.nodes) ? raw.nodes : []).map((n, i) => ({
    step: Number(n?.step) || i + 1,
    text: String(n?.text || '').trim(),
    image_prompts: (Array.isArray(n?.image_prompts) ? n.image_prompts : [])
      .filter((p) => typeof p === 'string' && p.trim())
      .map((p) => p.trim()),
    media_urls: [],
  }));
  nodes.sort((a, b) => a.step - b.step);
  return {
    title: String(raw?.title || '').trim(),
    topic_tag: String(raw?.topic_tag || '').replace(/[.&]/g, '').trim().slice(0, 50),
    nodes,
  };
}

async function handleGenerate(msg, sender) {
  const jobId = msg.jobId || crypto.randomUUID();
  const { account, project } = msg;
  const warnings = [];
  const stopKeepAlive = keepAlive();
  const returnTabId = sender?.tab?.id;
  const update = (stage, message) => setJob(jobId, { stage, message });

  try {
    if (!account?.account_id) throw new Error('Payload account tidak valid.');
    update('starting', 'Menyiapkan bridge…');

    const [sel, stored] = await Promise.all([loadSelectors(), getConfig()]);
    const r2 = {
      url: msg.r2Config?.r2UploadUrl || stored.r2UploadUrl || DEFAULT_R2_URL,
      key: msg.r2Config?.r2UploadApiKey || stored.r2UploadApiKey,
    };

    // 1) Gemini Web → strict JSON (+ optional All-in-One image generation with reference photo)
    const imageMode = msg.imageMode || stored.imageMode || 'gemini';
    const generateImageInGemini = imageMode === 'gemini';
    update('gemini', 'Membuka Gemini Web…');
    const gTab = await ensureTab(sel.gemini.url, sel.gemini.matchPattern, sel.timeouts.pageLoadMs, {
      freshIfConversation: true,
    });
    await inject(gTab.id, 'content-gemini.js');
    update('gemini', generateImageInGemini ? 'Gemini menulis thread & membuat gambar…' : 'Gemini sedang menulis thread…');
    const g = await sendToTab(
      gTab.id,
      {
        type: 'TP_GEMINI_GENERATE',
        account,
        project,
        selectors: sel.gemini,
        timeouts: sel.timeouts,
        referenceImage: msg.referenceImage || null,
        generateImageInGemini,
        contentMode: msg.contentMode || project?.content_mode || stored.contentMode || '',
        langOverride: msg.langOverride || stored.promptLang || '',
      },
      sel.timeouts.geminiMs + (generateImageInGemini ? 150000 : 20000),
    );
    if (!g?.ok) throw new Error(`Gemini: ${g?.error || 'tidak ada respons'}`);
    const thread = normalizeThread(g.data);
    if (!thread.nodes.length) throw new Error('Gemini tidak mengembalikan nodes.');
    (g.warnings || []).forEach((w) => warnings.push(w));

    // Upload any images generated directly in Gemini Web to Cloudflare R2.
    if (Array.isArray(g.images) && g.images.length) {
      if (!r2.key) {
        warnings.push('UPLOAD_API_KEY kosong — gambar Gemini tidak diupload ke R2.');
      } else {
        for (const img of g.images) {
          try {
            update('upload', 'Upload gambar Gemini ke R2…');
            const blob = await payloadToBlob(img);
            const up = await uploadToR2(r2, account.account_id, blob);
            thread.nodes[0].media_urls.push(up.url);
          } catch (err) {
            warnings.push(`Upload gambar Gemini gagal: ${err.message}`);
          }
        }
      }
    }

    // 2) Google Flow → images → R2 (only when imageMode === 'flow')
    const queue = [];
    thread.nodes.forEach((node, idx) => node.image_prompts.forEach((prompt) => queue.push({ idx, prompt })));
    const jobsToRun = imageMode === 'flow' ? queue.slice(0, sel.limits?.maxImagesPerThread ?? 6) : [];
    if (imageMode === 'flow' && queue.length > jobsToRun.length) {
      warnings.push(`Hanya ${jobsToRun.length} dari ${queue.length} image prompt yang diproses.`);
    }

    if (imageMode === 'flow' && jobsToRun.length && !r2.key) {
      warnings.push('UPLOAD_API_KEY kosong — gambar Flow dilewati. Prompt gambar tetap disertakan.');
    } else if (jobsToRun.length) {
      update('flow', 'Membuka Google Flow…');
      try {
        const flowTargetUrl = stored.flowUrl || sel.flow.url;
        const fTab = await ensureTab(flowTargetUrl, sel.flow.matchPattern, sel.timeouts.pageLoadMs);
        await inject(fTab.id, 'content-flow.js');
        for (let i = 0; i < jobsToRun.length; i++) {
          const { idx, prompt } = jobsToRun[i];
          update('flow', `Google Flow: gambar ${i + 1}/${jobsToRun.length} (Node ${idx + 1})…`);
          try {
            const r = await sendToTab(
              fTab.id,
              {
                type: 'TP_FLOW_GENERATE',
                prompt,
                selectors: sel.flow,
                timeouts: sel.timeouts,
                count: sel.flow.imagesPerPrompt || 1,
              },
              sel.timeouts.flowMs + 20000,
            );
            if (!r?.ok) throw new Error(r?.error || 'Flow tidak merespons');
            for (const img of r.images || []) {
              update('upload', `Upload ke R2: Node ${idx + 1}…`);
              const blob = await payloadToBlob(img);
              const up = await uploadToR2(r2, account.account_id, blob);
              thread.nodes[idx].media_urls.push(up.url);
            }
          } catch (err) {
            warnings.push(`Node ${idx + 1}: ${err.message}`);
          }
        }
      } catch (err) {
        warnings.push(`Google Flow dilewati: ${err.message}`);
      }
    }

    if (returnTabId) {
      chrome.tabs.update(returnTabId, { active: true }).catch(() => {});
      if (sender.tab?.windowId) chrome.windows.update(sender.tab.windowId, { focused: true }).catch(() => {});
    }
    update('done', 'Selesai ✓');
    return { ok: true, jobId, data: thread, warnings };
  } catch (err) {
    update('error', err.message);
    return { ok: false, jobId, error: err.message, warnings };
  } finally {
    stopKeepAlive();
    setTimeout(() => jobs.delete(jobId), 10 * 60 * 1000);
  }
}

// ------------------------------------------------------- external messages
chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
  switch (msg?.type) {
    case 'PING':
      sendResponse({
        ok: true,
        name: chrome.runtime.getManifest().name,
        version: chrome.runtime.getManifest().version,
        extensionId: chrome.runtime.id,
      });
      return false;
    case 'JOB_STATUS':
      sendResponse({ ok: true, job: jobs.get(msg.jobId) || null });
      return false;
    case 'GENERATE_THREAD':
      handleGenerate(msg, sender).then(sendResponse);
      return true; // async response
    case 'GET_PENDING_DRAFT':
      chrome.storage.local.get({ pendingDraft: null }).then(({ pendingDraft }) => {
        sendResponse({ ok: true, draft: pendingDraft || null });
      });
      return true;
    case 'CLEAR_PENDING_DRAFT':
      chrome.storage.local.get({ pendingDraft: null }).then(async ({ pendingDraft }) => {
        if (!msg.id || pendingDraft?.id === msg.id) {
          await chrome.storage.local.remove('pendingDraft');
          chrome.action.setBadgeText({ text: '' });
        }
        sendResponse({ ok: true });
      });
      return true;
    default:
      sendResponse({ ok: false, error: `Tipe pesan tidak dikenal: ${msg?.type}` });
      return false;
  }
});

// ------------------------------------------------- Shopee context-menu clip
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ADD_BUNDLE,
      title: '+ Tambah ke Paket Threads (Carousel)',
      contexts: ['page', 'image', 'selection'],
      documentUrlPatterns: ['https://shopee.co.id/*'],
    });
    chrome.contextMenus.create({
      id: MENU_AUTO_ID,
      title: 'Kirim 1 Produk ke Threads Planner (Auto)',
      contexts: ['page', 'image', 'selection'],
      documentUrlPatterns: ['https://shopee.co.id/*'],
    });
    chrome.contextMenus.create({
      id: MENU_ID,
      title: 'Clip Image ke Threads Planner R2',
      contexts: ['image'],
      documentUrlPatterns: ['https://shopee.co.id/*'],
    });
    chrome.contextMenus.create({
      id: MENU_AMAZON_ADD_BUNDLE,
      title: '+ Tambah ke Paket Threads (Amazon · AI Only)',
      contexts: ['page', 'image', 'selection'],
      documentUrlPatterns: AMAZON_PATTERNS,
    });
    chrome.contextMenus.create({
      id: MENU_AMAZON_AUTO,
      title: 'Kirim 1 Produk Amazon ke Threads Planner (AI Only)',
      contexts: ['page', 'image', 'selection'],
      documentUrlPatterns: AMAZON_PATTERNS,
    });
  });
});

/** Shopee CDN thumbnails end with "_tn"; strip it to get the full-resolution image. */
function shopeeCandidates(src) {
  const full = src.replace(/_tn(?=($|[?.#]))/, '');
  return full !== src ? [full, src] : [src];
}

async function fetchFirstOk(urls) {
  let lastErr;
  for (const u of urls) {
    try {
      const res = await fetch(u, { credentials: 'omit' });
      if (res.ok) return { blob: await res.blob(), source: u };
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Gagal mengambil gambar.');
}

async function notifyTab(tabId, { ok, message, copyText }) {
  if (!tabId) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      args: [ok, message, copyText || ''],
      func: async (isOk, text, toCopy) => {
        let copied = false;
        if (toCopy) {
          try {
            await navigator.clipboard.writeText(toCopy);
            copied = true;
          } catch {
            const ta = document.createElement('textarea');
            ta.value = toCopy;
            ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
            document.body.appendChild(ta);
            ta.select();
            try {
              copied = document.execCommand('copy');
            } catch {
              copied = false;
            }
            ta.remove();
          }
        }
        const el = document.createElement('div');
        el.textContent = text + (toCopy ? (copied ? ' · URL disalin ✓' : ' · buka popup untuk salin URL') : '');
        el.style.cssText = [
          'position:fixed', 'z-index:2147483647', 'left:50%', 'bottom:28px', 'transform:translateX(-50%)',
          'max-width:90vw', 'padding:10px 16px', 'border-radius:9999px', 'font:600 13px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
          'background:#181818', 'color:#F3F5F7', `border:1px solid ${isOk ? '#2B2B2B' : '#FF453A'}`, 'box-shadow:none',
        ].join(';');
        document.body.appendChild(el);
        setTimeout(() => el.remove(), 3500);
      },
    });
  } catch {
    /* page may block injection; history in popup still works */
  }
}

async function clipImage(info, tab) {
  const stopKeepAlive = keepAlive();
  try {
    const cfg = await getConfig();
    if (!cfg.r2UploadApiKey) throw new Error('Isi UPLOAD_API_KEY di popup Threads Planner Bridge.');
    if (!cfg.defaultAccountId) throw new Error('Isi default account_id di popup Threads Planner Bridge.');
    if (!info.srcUrl) throw new Error('Tidak ada sumber gambar.');
    await notifyTab(tab?.id, { ok: true, message: 'Mengupload ke R2…' });

    const { blob, source } = await fetchFirstOk(shopeeCandidates(info.srcUrl));
    const up = await uploadToR2({ url: cfg.r2UploadUrl, key: cfg.r2UploadApiKey }, cfg.defaultAccountId, blob);

    const { clipHistory = [] } = await chrome.storage.local.get('clipHistory');
    const entry = { url: up.url, key: up.key, source, page: tab?.url || '', account: cfg.defaultAccountId, at: Date.now() };
    await chrome.storage.local.set({ clipHistory: [entry, ...clipHistory].slice(0, HISTORY_LIMIT) });

    chrome.action.setBadgeBackgroundColor({ color: '#22C55E' });
    chrome.action.setBadgeText({ text: '✓' });
    setTimeout(() => chrome.action.setBadgeText({ text: '' }), 3000);
    await notifyTab(tab?.id, { ok: true, message: 'Tersimpan di R2', copyText: up.url });
  } catch (err) {
    chrome.action.setBadgeBackgroundColor({ color: '#FF453A' });
    chrome.action.setBadgeText({ text: '!' });
    setTimeout(() => chrome.action.setBadgeText({ text: '' }), 4000);
    await notifyTab(tab?.id, { ok: false, message: `Clip gagal: ${err.message}` });
  } finally {
    stopKeepAlive();
  }
}

async function openOrFocusDashboard(dashboardUrl) {
  const target = (dashboardUrl || DEFAULT_DASHBOARD_URL).replace(/\/+$/, '');
  const patterns = ['https://threads-planner.satset-ngonten.workers.dev/*', 'http://localhost:5173/*', 'https://*.pages.dev/*'];
  try {
    const originPattern = `${new URL(target).origin}/*`;
    if (!patterns.includes(originPattern)) patterns.unshift(originPattern);
  } catch {
    /* ignore */
  }
  const tabs = await chrome.tabs.query({ url: patterns });
  if (tabs.length) {
    const tab = await chrome.tabs.update(tabs[0].id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    return tab;
  }
  return chrome.tabs.create({ url: target, active: true });
}

async function handleShopeeAutoDraft(info, tab) {
  const stopKeepAlive = keepAlive();
  try {
    const cfg = await getConfig();
    if (!tab?.id) throw new Error('Tab Shopee tidak ditemukan.');
    await notifyTab(tab.id, { ok: true, message: 'Mengambil data produk Shopee…' });

    await inject(tab.id, 'content-shopee.js');
    const extRes = await sendToTab(tab.id, { type: 'TP_SHOPEE_EXTRACT', srcUrl: info.srcUrl || '' }, 10000);
    if (!extRes?.ok || !extRes.product?.title) {
      throw new Error(extRes?.error || 'Gagal membaca data produk di halaman Shopee.');
    }

    const p = extRes.product;
    const accountId = cfg.defaultAccountId || 'acc_01';

    // Fetch Shopee product image as reference photo for Gemini All-in-One mode.
    let referenceImage = null;
    if (p.image_url) {
      try {
        const { blob } = await fetchFirstOk(shopeeCandidates(p.image_url));
        const uploadable = await ensureUploadable(blob);
        const buf = new Uint8Array(await uploadable.arrayBuffer());
        let binary = '';
        for (let i = 0; i < buf.length; i += 0x8000) {
          binary += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        }
        referenceImage = {
          dataUrl: `data:${uploadable.type};base64,${btoa(binary)}`,
          mimeType: uploadable.type,
          filename: 'shopee-product.jpg',
        };
      } catch {
        referenceImage = null;
      }
    }

    const briefLines = [
      `Produk Shopee: ${p.title}`,
      p.price ? `Harga: ${p.price}` : '',
      p.rating ? `Rating: ${p.rating}` : '',
      p.sold ? `Terjual: ${p.sold}` : '',
      p.description ? `Ringkasan: ${p.description}` : '',
      `Link produk (ganti dengan link afiliasi s.shopee.co.id bila perlu): ${p.url}`,
    ].filter(Boolean);

    chrome.action.setBadgeBackgroundColor({ color: '#F59E0B' });
    chrome.action.setBadgeText({ text: '…' });
    const modeLabel = (cfg.imageMode || 'gemini') === 'gemini' ? 'Gemini (All-in-One)' : 'Gemini + Google Flow';
    await notifyTab(tab.id, { ok: true, message: `Membuat caption & gambar via ${modeLabel}…` });

    const genRes = await handleGenerate(
      {
        jobId: `shopee-${Date.now().toString(36)}`,
        imageMode: cfg.imageMode || 'gemini',
        referenceImage,
        account: {
          account_id: accountId,
          handle: '',
          monetization_type: 'SHOPEE_ID',
          language: 'id',
          niche: 'Shopee Affiliate Indonesia',
        },
        project: {
          title: p.title.slice(0, 80),
          topic_tag: '',
          thread_nodes_json: JSON.stringify([{ step: 1, text: briefLines.join('\n'), media_urls: [] }]),
        },
        r2Config: { r2UploadUrl: cfg.r2UploadUrl, r2UploadApiKey: cfg.r2UploadApiKey },
      },
      { tab },
    );

    if (!genRes?.ok) throw new Error(genRes?.error || 'Gagal generate thread.');

    const pendingDraft = {
      id: `draft-${Date.now().toString(36)}`,
      account_id: accountId,
      createdAt: Date.now(),
      data: genRes.data,
      warnings: genRes.warnings || [],
      product: p,
    };
    await chrome.storage.local.set({ pendingDraft, lastAutoError: null });

    chrome.action.setBadgeBackgroundColor({ color: '#22C55E' });
    chrome.action.setBadgeText({ text: '1' });
    await openOrFocusDashboard(cfg.dashboardUrl);
    await notifyTab(tab.id, { ok: true, message: 'Draft siap direview di Dashboard ✓' });
  } catch (err) {
    chrome.action.setBadgeBackgroundColor({ color: '#FF453A' });
    chrome.action.setBadgeText({ text: '!' });
    setTimeout(() => chrome.action.setBadgeText({ text: '' }), 4000);
    await chrome.storage.local.set({ lastAutoError: { message: err.message, at: Date.now() } });
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await notifyTab(activeTab?.id || tab?.id, { ok: false, message: `Auto-draft gagal: ${err.message}` });
  } finally {
    stopKeepAlive();
  }
}

async function blobToDataUrl(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < buf.length; i += 0x8000) {
    binary += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  }
  return `data:${blob.type};base64,${btoa(binary)}`;
}

async function addToBundle(info, tab) {
  try {
    if (!tab?.id) throw new Error('Tab Shopee tidak ditemukan.');
    await inject(tab.id, 'content-shopee.js');
    const extRes = await sendToTab(tab.id, { type: 'TP_SHOPEE_EXTRACT', srcUrl: info.srcUrl || '' }, 10000);
    if (!extRes?.ok || !extRes.product?.title) {
      throw new Error(extRes?.error || 'Gagal membaca data produk Shopee.');
    }
    const p = extRes.product;
    const { bundleItems = [] } = await chrome.storage.local.get({ bundleItems: [] });
    if (bundleItems.some((x) => x.url === p.url && x.image_url === p.image_url)) {
      await notifyTab(tab.id, { ok: true, message: `Sudah ada di Paket (${bundleItems.length}/${BUNDLE_LIMIT})` });
      return;
    }
    if (bundleItems.length >= BUNDLE_LIMIT) {
      throw new Error(`Keranjang Paket penuh (maks ${BUNDLE_LIMIT} produk).`);
    }
    const nextItem = {
      id: `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      title: p.title,
      label: p.title.slice(0, 40),
      price: p.price || '',
      url: p.url,
      affiliate_url: '',
      image_url: p.image_url || '',
    };
    const updated = [...bundleItems, nextItem];
    await chrome.storage.local.set({ bundleItems: updated });
    chrome.action.setBadgeBackgroundColor({ color: '#0095F6' });
    chrome.action.setBadgeText({ text: String(updated.length) });
    await notifyTab(tab.id, {
      ok: true,
      message: `+ Paket (${updated.length}/${BUNDLE_LIMIT}): ${nextItem.label}`,
    });
  } catch (err) {
    await notifyTab(tab?.id, { ok: false, message: `Gagal tambah ke paket: ${err.message}` });
  }
}

async function handleGenerateBundle({ preset = 'fashion', hookAngle = 'auto', imageAngle = 'auto_rotate', theme = '' } = {}) {
  const stopKeepAlive = keepAlive();
  const warnings = [];
  try {
    const [cfg, sel, stored] = await Promise.all([
      getConfig(),
      loadSelectors(),
      chrome.storage.local.get({ bundleItems: [] }),
    ]);
    const items = Array.isArray(stored.bundleItems) ? stored.bundleItems : [];
    if (!items.length) throw new Error('Keranjang Paket masih kosong.');

    const r2 = { url: cfg.r2UploadUrl || DEFAULT_R2_URL, key: cfg.r2UploadApiKey };
    const accountId = cfg.defaultAccountId || 'acc_01';

    // 1) Fetch Shopee product images (used both as Gemini references AND R2 reply carousels).
    const downloadedBlobs = [];
    const referenceImages = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.image_url) {
        downloadedBlobs.push(null);
        continue;
      }
      try {
        const { blob } = await fetchFirstOk(shopeeCandidates(it.image_url));
        const uploadable = await ensureUploadable(blob);
        downloadedBlobs.push(uploadable);
        referenceImages.push({
          dataUrl: await blobToDataUrl(uploadable),
          mimeType: uploadable.type,
          filename: `ref-${i + 1}.jpg`,
        });
      } catch (err) {
        downloadedBlobs.push(null);
        referenceImages.push(null);
        warnings.push(`Foto item ${i + 1} gagal diambil: ${err.message}`);
      }
    }

    // 2) Run Gemini Web (hook + labels + 1 cohesive AI cover photo).
    const gTab = await ensureTab(sel.gemini.url, sel.gemini.matchPattern, sel.timeouts.pageLoadMs, {
      freshIfConversation: true,
    });
    await inject(gTab.id, 'content-gemini.js');
    const gRes = await sendToTab(
      gTab.id,
      {
        type: 'TP_GEMINI_BUNDLE',
        preset,
        hookAngle,
        imageAngle,
        theme,
        items,
        referenceImages,
        selectors: sel.gemini,
        timeouts: sel.timeouts,
      },
      sel.timeouts.geminiMs + Math.max(160000, items.length * 140000),
    );
    if (!gRes?.ok) throw new Error(`Gemini: ${gRes?.error || 'tidak merespons'}`);
    (gRes.warnings || []).forEach((w) => warnings.push(w));

    const ai = gRes.data || {};
    const labelMap = new Map();
    if (Array.isArray(ai.items)) {
      ai.items.forEach((x) => {
        const idx = Number(x?.index);
        if (idx >= 1 && x?.short_label) labelMap.set(idx, String(x.short_label).trim());
      });
    }

    // 3) Upload ALL generated per-item AI images to R2 (placed into Node 1 carousel!).
    const aiCarouselUrls = new Array(items.length).fill('');
    if (Array.isArray(gRes.images) && gRes.images.length) {
      if (!r2.key) {
        warnings.push('UPLOAD_API_KEY kosong — gambar AI tidak diupload ke R2.');
      } else {
        for (const img of gRes.images) {
          try {
            const imgBlob = await payloadToBlob(img);
            const up = await uploadToR2(r2, accountId, imgBlob);
            if (typeof img.itemIndex === 'number' && img.itemIndex >= 0 && img.itemIndex < aiCarouselUrls.length) {
              aiCarouselUrls[img.itemIndex] = up.url;
            } else {
              aiCarouselUrls.push(up.url);
            }
          } catch (err) {
            warnings.push(`Upload gambar AI gagal: ${err.message}`);
          }
        }
      }
    }

    // 4) Upload original Shopee product images to R2 as fallback for any slot where AI generation failed.
    const itemR2Urls = [];
    if (!r2.key) {
      warnings.push('UPLOAD_API_KEY kosong — foto produk Shopee tidak diupload ke R2.');
      for (let i = 0; i < items.length; i++) itemR2Urls.push('');
    } else {
      for (let i = 0; i < items.length; i++) {
        if (aiCarouselUrls[i]) {
          itemR2Urls.push(''); // already have a freshly generated AI photo for this slot
          continue;
        }
        if (!downloadedBlobs[i]) {
          itemR2Urls.push('');
          continue;
        }
        try {
          const up = await uploadToR2(r2, accountId, downloadedBlobs[i]);
          itemR2Urls.push(up.url);
        } catch (err) {
          itemR2Urls.push('');
          warnings.push(`Upload R2 item ${i + 1} gagal: ${err.message}`);
        }
      }
    }

    // Node 1 carousel = 1 generated AI image per Shopee link (falling back to original Shopee R2 image if a slot failed).
    const node1Carousel = [];
    for (let i = 0; i < items.length; i++) {
      const url = aiCarouselUrls[i] || itemR2Urls[i];
      if (url) node1Carousel.push(url);
    }
    for (let i = items.length; i < aiCarouselUrls.length; i++) {
      if (aiCarouselUrls[i]) node1Carousel.push(aiCarouselUrls[i]);
    }

    // 5) Build deterministic multi-node thread: Node 1 = Hook + AI Carousel (1 image per link), Node 2..N = Shopee links (max 5/node).
    const chunks = [];
    for (let i = 0; i < items.length; i += 5) {
      chunks.push(items.slice(i, i + 5).map((item, j) => ({ item, num: i + j + 1 })));
    }
    const totalNodes = 1 + chunks.length;

    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const tLabel = theme ? ` buat ${theme}` : '';
    const defaultHooks = {
      hemat: pick([
        `Kirain harganya bakal mahal💸\nTernyata ${items.length} item ini ramah kantong banget${tLabel}. Save dulu biar gak ilang pas gajian, aku spill di bawah ya 👇`,
        `Plot twist belanja bulan ini✨\nNemu ${items.length} item cakep yang gak bikin dompet nangis${tLabel}. Link-nya udah aku rapiin di bawah 👇`,
      ]),
      problem: pick([
        `Baru sadar selama ini sering salah pilih pas checkout online😅\nNih ${items.length} item yang paling aman & kepake banget${tLabel}. Cek di bawah ya 👇`,
        `Tim yang suka bingung sendiri tiap nyari barang pas${tLabel}, sini ngumpul!\nAku udah pilihin ${items.length} item tinggal checkout 👇`,
      ]),
      review: pick([
        `Awalnya iseng doang masukin keranjang…\nEh gak nyangka ${items.length} item ini sebagus itu${tLabel}. Aku spill satu-satu di bawah ya 👇`,
        `Jujurly gak ekspek buat harga segini😭\nIni ${items.length} item favorit yang paling sering ditanyain${tLabel}. Link lengkap di bawah 👇`,
      ]),
      story: pick([
        `Kemarin pas acara, ada yang nyamperin nanya beli di mana🤭\nDaripada bales satu-satu, aku spill ${items.length} item-nya lengkap di bawah ya${tLabel} 👇`,
        `Cerita dikit ya bun, awalnya iseng nyobain gara-gara lewat di beranda…\nEh malah kepake terus! Ini ${items.length} item-nya${tLabel} 👇`,
      ]),
    };
    const fallbackPresetHook =
      preset === 'fashion'
        ? `FIX GAK BINGUNG LAGI✨\nMix & match ${items.length} item outfit${theme ? ` ${theme}` : ''} yang kelihatan mahal padahal ramah kantong. Save dulu, link aku spill di bawah ya 👇`
        : preset === 'furniture'
          ? `BISA HEMAT JUTAAN💸\nNgerumpi dikit bun, ketemu ${items.length} rekomendasi isi ruangan estetik budget ramah kantong${theme ? ` buat ${theme}` : ''}. Catet baik-baik ya 👇`
          : preset === 'skincare'
            ? `Nyesel baru tau sekarang😭\nIni ${items.length} produk skincare pilihan yang beneran kepake & gak bikin zonk${theme ? ` buat ${theme}` : ''}. Link aku taruh di bawah ya 👇`
            : `REKOMENDASI ${items.length} ITEM PILIHAN✨\nSemuanya udah aku kumpulin rapi biar tinggal checkout${theme ? ` (${theme})` : ''}. Save dulu, aku spill di bawah ya 👇`;

    const hookText = `${String(ai.hook || defaultHooks[hookAngle] || fallbackPresetHook).trim()}\n\n(1/${totalNodes})`;

    const nodes = [
      {
        step: 1,
        text: hookText,
        media_urls: node1Carousel,
        image_prompts: [],
      },
    ];

    const replyIntro = String(ai.reply_intro || 'Aku spill satu-satu disini ya ✨').trim();
    const closingCta = String(
      ai.closing_cta || 'Cek dulu selagi stok & vouchernya masih ada ya, takut keburu sold out 👇',
    ).trim();

    chunks.forEach((chunk, ci) => {
      const lines = chunk.map(({ item, num }) => {
        const label = (labelMap.get(num) || item.label || item.title).slice(0, 48);
        const link = (item.affiliate_url || item.url || '').trim();
        return `${num}. ${label}\n${link}`;
      });
      if (ci === 0 && replyIntro) lines.unshift(replyIntro);
      // Append closing CTA only if the final node stays safely under 480 bytes.
      let body = lines.join('\n\n');
      if (ci === chunks.length - 1 && closingCta) {
        const withCta = `${body}\n\n${closingCta}\n\n(${ci + 2}/${totalNodes})`;
        if (new TextEncoder().encode(withCta).length <= 490) {
          body = `${body}\n\n${closingCta}`;
        }
      }
      const nodeText = `${body}\n\n(${ci + 2}/${totalNodes})`;
      nodes.push({
        step: ci + 2,
        text: nodeText,
        media_urls: [],
        image_prompts: [],
      });
    });

    const presetTitle =
      preset === 'fashion'
        ? 'Paket Fashion Mix & Match'
        : preset === 'furniture'
          ? 'Paket Furniture Estetik'
          : preset === 'skincare'
            ? 'Paket Skincare Pilihan'
            : 'Paket Rekomendasi Shopee';

    const pendingDraft = {
      id: `bundle-${Date.now().toString(36)}`,
      account_id: accountId,
      createdAt: Date.now(),
      data: {
        title: String(ai.title || `${presetTitle}${theme ? ` — ${theme}` : ''}`).slice(0, 120),
        topic_tag: String(ai.topic_tag || presetTitle).replace(/[.&]/g, '').slice(0, 50),
        nodes,
      },
      warnings,
      product: { title: `${items.length} item (${preset})` },
    };

    await chrome.storage.local.set({ pendingDraft, bundleItems: [], lastAutoError: null });
    chrome.action.setBadgeBackgroundColor({ color: '#22C55E' });
    chrome.action.setBadgeText({ text: '1' });
    await openOrFocusDashboard(cfg.dashboardUrl);
    return { ok: true, pendingDraft, warnings };
  } catch (err) {
    chrome.action.setBadgeBackgroundColor({ color: '#FF453A' });
    chrome.action.setBadgeText({ text: '!' });
    await chrome.storage.local.set({ lastAutoError: { message: err.message, at: Date.now() } });
    return { ok: false, error: err.message };
  } finally {
    stopKeepAlive();
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'GENERATE_BUNDLE') {
    handleGenerateBundle(msg).then(sendResponse);
    return true;
  }
  return false;
});

async function addAmazonToBundle(tab) {
  try {
    if (!tab?.id) throw new Error('Tab Amazon tidak ditemukan.');
    await inject(tab.id, 'content-amazon.js');
    const extRes = await sendToTab(tab.id, { type: 'TP_AMAZON_EXTRACT' }, 10000);
    if (!extRes?.ok || !extRes.product?.title) {
      throw new Error(extRes?.error || 'Gagal membaca data produk Amazon.');
    }
    const p = extRes.product;
    const { bundleItems = [] } = await chrome.storage.local.get({ bundleItems: [] });
    if (bundleItems.some((x) => x.url === p.url)) {
      await notifyTab(tab.id, { ok: true, message: `Sudah ada di Paket (${bundleItems.length}/${BUNDLE_LIMIT})` });
      return;
    }
    if (bundleItems.length >= BUNDLE_LIMIT) {
      throw new Error(`Keranjang Paket penuh (maks ${BUNDLE_LIMIT} produk).`);
    }
    const nextItem = {
      id: `amz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      source: 'AMAZON_GLOBAL',
      title: p.title,
      label: p.title.slice(0, 40),
      price: p.price || '',
      url: p.url,
      affiliate_url: '',
      image_url: '', // Strictly empty for Amazon Associates compliance
    };
    const updated = [...bundleItems, nextItem];
    await chrome.storage.local.set({ bundleItems: updated });
    chrome.action.setBadgeBackgroundColor({ color: '#0095F6' });
    chrome.action.setBadgeText({ text: String(updated.length) });
    await notifyTab(tab.id, {
      ok: true,
      message: `+ Paket Amazon AI-Only (${updated.length}/${BUNDLE_LIMIT}): ${nextItem.label}`,
    });
  } catch (err) {
    await notifyTab(tab?.id, { ok: false, message: `Gagal tambah Amazon: ${err.message}` });
  }
}

async function handleAmazonAutoDraft(tab) {
  const stopKeepAlive = keepAlive();
  try {
    const cfg = await getConfig();
    if (!tab?.id) throw new Error('Tab Amazon tidak ditemukan.');
    await notifyTab(tab.id, { ok: true, message: 'Mengambil teks produk Amazon (tanpa foto)…' });

    await inject(tab.id, 'content-amazon.js');
    const extRes = await sendToTab(tab.id, { type: 'TP_AMAZON_EXTRACT' }, 10000);
    if (!extRes?.ok || !extRes.product?.title) {
      throw new Error(extRes?.error || 'Gagal membaca halaman produk Amazon.');
    }

    const p = extRes.product;
    const accountId = cfg.defaultAccountId || 'acc_01';
    const briefLines = [
      `Amazon Product: ${p.title}`,
      p.price ? `Price: ${p.price}` : '',
      p.rating ? `Rating: ${p.rating}${p.reviews ? ` (${p.reviews})` : ''}` : '',
      p.bullets?.length ? `Key Features:\n- ${p.bullets.join('\n- ')}` : '',
      `Link (replace with amzn.to / tagged affiliate link): ${p.url}`,
    ].filter(Boolean);

    chrome.action.setBadgeBackgroundColor({ color: '#F59E0B' });
    chrome.action.setBadgeText({ text: '…' });
    await notifyTab(tab.id, { ok: true, message: 'Generating copy + original AI image (Amazon safe)…' });

    const genRes = await handleGenerate(
      {
        jobId: `amz-${Date.now().toString(36)}`,
        imageMode: cfg.imageMode || 'gemini',
        referenceImage: null, // NEVER attach Amazon photos
        contentMode: 'affiliate',
        langOverride: 'en',
        account: {
          account_id: accountId,
          handle: '',
          monetization_type: 'AMAZON_GLOBAL',
          language: 'en',
          niche: 'Amazon Finds',
        },
        project: {
          title: p.title.slice(0, 80),
          topic_tag: '',
          thread_nodes_json: JSON.stringify([{ step: 1, text: briefLines.join('\n'), media_urls: [] }]),
        },
        r2Config: { r2UploadUrl: cfg.r2UploadUrl, r2UploadApiKey: cfg.r2UploadApiKey },
      },
      { tab },
    );

    if (!genRes?.ok) throw new Error(genRes?.error || 'Gagal generate thread Amazon.');

    const pendingDraft = {
      id: `amz-draft-${Date.now().toString(36)}`,
      account_id: accountId,
      createdAt: Date.now(),
      data: genRes.data,
      warnings: genRes.warnings || [],
      product: p,
    };
    await chrome.storage.local.set({ pendingDraft, lastAutoError: null });
    chrome.action.setBadgeBackgroundColor({ color: '#22C55E' });
    chrome.action.setBadgeText({ text: '1' });
    await openOrFocusDashboard(cfg.dashboardUrl);
    await notifyTab(tab.id, { ok: true, message: 'Draft Amazon (AI-only) siap direview ✓' });
  } catch (err) {
    chrome.action.setBadgeBackgroundColor({ color: '#FF453A' });
    chrome.action.setBadgeText({ text: '!' });
    await chrome.storage.local.set({ lastAutoError: { message: err.message, at: Date.now() } });
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await notifyTab(activeTab?.id || tab?.id, { ok: false, message: `Amazon auto-draft gagal: ${err.message}` });
  } finally {
    stopKeepAlive();
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID) clipImage(info, tab);
  if (info.menuItemId === MENU_AUTO_ID) handleShopeeAutoDraft(info, tab);
  if (info.menuItemId === MENU_ADD_BUNDLE) addToBundle(info, tab);
  if (info.menuItemId === MENU_AMAZON_ADD_BUNDLE) addAmazonToBundle(tab);
  if (info.menuItemId === MENU_AMAZON_AUTO) handleAmazonAutoDraft(tab);
});
