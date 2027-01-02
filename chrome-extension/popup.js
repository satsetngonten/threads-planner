const DEFAULT_R2_URL = 'https://threads-r2-uploader.satset-ngonten.workers.dev';
const DEFAULT_GEMINI_URL = 'https://gemini.google.com/app';
const DEFAULT_FLOW_URL = 'https://flow.google.com/';
const DEFAULT_DASHBOARD_URL = 'https://threads-planner.satset-ngonten.workers.dev';

const $ = (id) => document.getElementById(id);

function setStatus(id, msg, tone = '') {
  const el = $(id);
  if (!el) return;
  el.textContent = msg;
  el.className = `status ${tone}`.trim();
}

async function copyText(text, btn, defaultLabel = 'Copy') {
  try {
    await navigator.clipboard.writeText(text);
    if (btn) {
      const prev = btn.textContent;
      btn.textContent = 'Copied ✓';
      setTimeout(() => {
        btn.textContent = defaultLabel || prev;
      }, 1500);
    }
    return true;
  } catch {
    setStatus('status', 'Gagal menyalin ke clipboard.', 'err');
    return false;
  }
}

function buildGeminiPrompt(brief, accountId, contentMode = 'affiliate', lang = 'id') {
  const topic = brief.trim() || (lang === 'en' ? '[ENTER TOPIC / PRODUCT]' : '[ISI TOPIK / PRODUK / CERITA]');
  const accLine = accountId ? `Account ID: ${accountId}` : '';

  if (lang === 'en') {
    const modeEn = {
      persona: 'CONTENT MODE: PERSONAL BRAND / AUTHORITY (0 links). Node 1 = sharp opinion/insight; final node = reply-sparking question.',
      storytelling: 'CONTENT MODE: STORYTELLING (0 links). Node 1 = vivid opening moment; middle = tension & lesson; final = reflective takeaway.',
      digital_product: 'CONTENT MODE: DIGITAL PRODUCT. Node 1 = pain + outcome (0 links); middle = value breakdown; final = soft CTA + https://YOUR_LINK.',
      affiliate: 'CONTENT MODE: AFFILIATE. Node 1 = scroll-stopping hook (0 links); Node 2..N = benefits + link + soft urgency CTA.',
    };
    return [
      'Write a 3-4 node Threads thread. Tone: human, candid, conversational (no robotic AI clichés).',
      accLine,
      modeEn[contentMode] || modeEn.affiliate,
      `Topic / Brief: ${topic}`,
      '',
      'Output ONLY a valid ```json code block:',
      '{ "title": "...", "topic_tag": "1-50 chars no . or &", "nodes": [{ "step": 1, "text": "<= 480 UTF-8 bytes, <= 5 URLs, 0 URL in step 1", "image_prompts": ["English photorealistic prompt"] }] }',
    ]
      .filter(Boolean)
      .join('\n');
  }

  const modeId = {
    persona: 'MODE: BANGUN PERSONA (0 link). Node 1 = opini/insight relatable; Node 2-3 = sudut pandang & pengalaman; Node akhir = pertanyaan pemicu komentar.',
    storytelling: 'MODE: STORYTELLING. Node 1 = momen pembuka yang bikin kepo; Node 2-3 = konflik kecil & pelajaran; Node akhir = takeaway hangat + pertanyaan.',
    digital_product: 'MODE: PRODUK DIGITAL. Node 1 = masalah + hasil nyata (0 link); Node 2-3 = value/cara kerja; Node akhir = soft CTA + https://LINK_PRODUK_DIGITAL.',
    affiliate: 'MODE: AFFILIATE SHOPEE. Node 1 = hook fresh (hemat / problem-solution / review jujur / storytelling, 0 link); Node 2..N = review singkat + link + CTA urgensi halus.',
  };
  return [
    'Buatkan 1 utas Threads 3-4 node dengan bahasa sehari-hari akrab kayak anak muda / ibu-ibu lagi ngerumpi (DILARANG pakai "Capek gak sih" atau bahasa iklan kaku AI).',
    accLine,
    modeId[contentMode] || modeId.affiliate,
    `Topik / Brief: ${topic}`,
    '',
    'Balas HANYA 1 blok ```json valid:',
    '{ "title": "...", "topic_tag": "1-50 karakter tanpa . dan &", "nodes": [{ "step": 1, "text": "<= 480 byte UTF-8, <= 5 link, Node 1 wajib 0 link", "image_prompts": ["English photorealistic prompt"] }] }',
  ]
    .filter(Boolean)
    .join('\n');
}

function buildFlowPrompt(brief) {
  const topic = brief.trim() || 'minimalist modern lifestyle product';
  return `Photorealistic editorial product photography of ${topic}, natural soft daylight, clean uncluttered background, authentic Indonesian home aesthetic, high detail, 4:5 vertical framing, no text, no watermark, no brand logos.`;
}

async function openOrFocusTab(url, matchPattern) {
  const [existing] = await chrome.tabs.query({ url: matchPattern });
  if (existing) {
    await chrome.tabs.update(existing.id, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true }).catch(() => {});
    return existing;
  }
  return chrome.tabs.create({ url, active: true });
}

function renderHistory(items = []) {
  const root = $('historyList');
  root.textContent = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'Klik kanan gambar di shopee.co.id → "Clip Image ke Threads Planner R2".';
    root.appendChild(empty);
    return;
  }

  for (const item of items.slice(0, 12)) {
    const row = document.createElement('div');
    row.className = 'history-item';

    const img = document.createElement('img');
    img.className = 'history-thumb';
    img.src = item.url;
    img.alt = '';
    row.appendChild(img);

    const link = document.createElement('a');
    link.className = 'history-url';
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = item.url.replace(/^https?:\/\//, '');
    link.title = `${item.account || ''} · ${item.url}`;
    row.appendChild(link);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-secondary history-copy';
    btn.textContent = 'Copy';
    btn.addEventListener('click', () => copyText(item.url, btn, 'Copy'));
    row.appendChild(btn);

    root.appendChild(row);
  }
}

function renderBundle(items = []) {
  $('bundleCount').textContent = String(items.length);
  $('genBundleBtn').disabled = items.length === 0;
  const root = $('bundleList');
  root.textContent = '';

  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'Buka produk di shopee.co.id → klik kanan → "+ Tambah ke Paket Threads".';
    root.appendChild(empty);
    return;
  }

  items.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'bundle-item';

    if (item.image_url) {
      const img = document.createElement('img');
      img.className = 'history-thumb';
      img.src = item.image_url;
      img.alt = '';
      row.appendChild(img);
    }

    const fields = document.createElement('div');
    fields.className = 'bundle-fields';

    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'bundle-input';
    labelInput.placeholder = `${idx + 1}. Label singkat`;
    labelInput.value = item.label || item.title || '';
    labelInput.addEventListener('change', async () => {
      const { bundleItems = [] } = await chrome.storage.local.get({ bundleItems: [] });
      if (bundleItems[idx]) {
        bundleItems[idx].label = labelInput.value.trim();
        await chrome.storage.local.set({ bundleItems });
      }
    });

    const linkInput = document.createElement('input');
    linkInput.type = 'url';
    linkInput.className = 'bundle-input mono';
    linkInput.placeholder = 'Link afiliasi s.shopee.co.id/...';
    linkInput.value = item.affiliate_url || '';
    linkInput.addEventListener('change', async () => {
      const { bundleItems = [] } = await chrome.storage.local.get({ bundleItems: [] });
      if (bundleItems[idx]) {
        bundleItems[idx].affiliate_url = linkInput.value.trim();
        await chrome.storage.local.set({ bundleItems });
      }
    });

    fields.appendChild(labelInput);
    fields.appendChild(linkInput);
    row.appendChild(fields);

    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'btn btn-secondary bundle-remove';
    rm.textContent = '×';
    rm.title = 'Hapus item';
    rm.addEventListener('click', async () => {
      const { bundleItems = [] } = await chrome.storage.local.get({ bundleItems: [] });
      const next = bundleItems.filter((_, k) => k !== idx);
      await chrome.storage.local.set({ bundleItems: next });
      chrome.action.setBadgeText({ text: next.length ? String(next.length) : '' });
      renderBundle(next);
    });
    row.appendChild(rm);

    root.appendChild(row);
  });
}

async function init() {
  const extId = chrome.runtime.id || '—';
  $('extId').textContent = extId;
  $('copyIdBtn').addEventListener('click', () => copyText(extId, $('copyIdBtn'), 'Copy'));

  const data = await chrome.storage.local.get({
    r2UploadUrl: DEFAULT_R2_URL,
    r2UploadApiKey: '',
    defaultAccountId: '',
    flowUrl: DEFAULT_FLOW_URL,
    dashboardUrl: DEFAULT_DASHBOARD_URL,
    imageMode: 'gemini',
    contentMode: 'affiliate',
    promptLang: 'id',
    quickBrief: '',
    bundleItems: [],
    bundlePreset: 'fashion',
    bundleHookAngle: 'auto',
    bundleImageAngle: 'auto_rotate',
    bundleTheme: '',
    pendingDraft: null,
    lastAutoError: null,
    clipHistory: [],
  });

  $('bundlePreset').value = data.bundlePreset || 'fashion';
  $('bundleHookAngle').value = data.bundleHookAngle || 'auto';
  $('bundleImageAngle').value = data.bundleImageAngle || 'auto_rotate';
  $('bundleTheme').value = data.bundleTheme || '';
  renderBundle(data.bundleItems);

  $('bundlePreset').addEventListener('change', () => {
    chrome.storage.local.set({ bundlePreset: $('bundlePreset').value });
  });
  $('bundleHookAngle').addEventListener('change', () => {
    chrome.storage.local.set({ bundleHookAngle: $('bundleHookAngle').value });
  });
  $('bundleImageAngle').addEventListener('change', () => {
    chrome.storage.local.set({ bundleImageAngle: $('bundleImageAngle').value });
  });
  $('bundleTheme').addEventListener('input', () => {
    chrome.storage.local.set({ bundleTheme: $('bundleTheme').value });
  });

  $('clearBundleBtn').addEventListener('click', async () => {
    await chrome.storage.local.set({ bundleItems: [] });
    chrome.action.setBadgeText({ text: '' });
    renderBundle([]);
    setStatus('bundleStatus', 'Keranjang paket dikosongkan.');
  });

  $('genBundleBtn').addEventListener('click', async () => {
    const preset = $('bundlePreset').value || 'fashion';
    const hookAngle = $('bundleHookAngle').value || 'auto';
    const imageAngle = $('bundleImageAngle').value || 'auto_rotate';
    const theme = $('bundleTheme').value.trim();
    $('genBundleBtn').disabled = true;
    setStatus('bundleStatus', 'Menyusun hook, generate 1 foto AI per produk & upload R2…');
    try {
      const res = await chrome.runtime.sendMessage({ type: 'GENERATE_BUNDLE', preset, hookAngle, imageAngle, theme });
      if (!res?.ok) throw new Error(res?.error || 'Gagal membuat paket.');
      setStatus('bundleStatus', 'Paket siap direview di Dashboard ✓', 'ok');
      renderBundle([]);
    } catch (err) {
      setStatus('bundleStatus', `Gagal: ${err.message}`, 'err');
      $('genBundleBtn').disabled = false;
    }
  });

  if (data.lastAutoError?.message) {
    $('errorCard').style.display = 'block';
    $('errorText').textContent = data.lastAutoError.message;
  }

  if (data.pendingDraft?.data) {
    $('pendingCard').style.display = 'block';
    $('pendingTitle').textContent = data.pendingDraft.data.title || data.pendingDraft.product?.title || 'Draft Shopee baru';
    $('openDashboardBtn').addEventListener('click', async () => {
      const target = data.dashboardUrl || DEFAULT_DASHBOARD_URL;
      const [existing] = await chrome.tabs.query({
        url: ['https://threads-planner.satset-ngonten.workers.dev/*', 'http://localhost:5173/*', 'https://*.pages.dev/*'],
      });
      if (existing) {
        await chrome.tabs.update(existing.id, { active: true });
        await chrome.windows.update(existing.windowId, { focused: true }).catch(() => {});
      } else {
        await chrome.tabs.create({ url: target, active: true });
      }
    });
  }

  $('contentMode').value = data.contentMode || 'affiliate';
  $('promptLang').value = data.promptLang || 'id';
  $('imageMode').value = data.imageMode || 'gemini';
  $('flowUrl').value = data.flowUrl || DEFAULT_FLOW_URL;
  $('r2UploadUrl').value = data.r2UploadUrl || DEFAULT_R2_URL;
  $('r2UploadApiKey').value = data.r2UploadApiKey || '';
  $('defaultAccountId').value = data.defaultAccountId || '';
  $('quickBrief').value = data.quickBrief || '';
  renderHistory(data.clipHistory);

  $('contentMode').addEventListener('change', () => {
    chrome.storage.local.set({ contentMode: $('contentMode').value });
  });
  $('promptLang').addEventListener('change', () => {
    chrome.storage.local.set({ promptLang: $('promptLang').value });
  });
  $('quickBrief').addEventListener('input', () => {
    chrome.storage.local.set({ quickBrief: $('quickBrief').value });
  });

  $('openGeminiBtn').addEventListener('click', async () => {
    const prompt = buildGeminiPrompt(
      $('quickBrief').value,
      $('defaultAccountId').value.trim(),
      $('contentMode').value || 'affiliate',
      $('promptLang').value || 'id',
    );
    await copyText(prompt);
    await openOrFocusTab(DEFAULT_GEMINI_URL, 'https://gemini.google.com/*');
    setStatus('quickStatus', 'Prompt Gemini disalin — tinggal Cmd+V di tab Gemini ✓', 'ok');
  });

  $('openFlowBtn').addEventListener('click', async () => {
    const flowUrl = ($('flowUrl').value.trim() || DEFAULT_FLOW_URL);
    const prompt = buildFlowPrompt($('quickBrief').value);
    await copyText(prompt);
    await openOrFocusTab(flowUrl, ['https://flow.google.com/*', 'https://labs.google/*']);
    setStatus('quickStatus', 'Prompt gambar disalin — tinggal Cmd+V di Google Flow ✓', 'ok');
  });

  $('cfgForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const imageMode = $('imageMode').value === 'flow' ? 'flow' : 'gemini';
    const flowUrl = $('flowUrl').value.trim() || DEFAULT_FLOW_URL;
    const r2UploadUrl = ($('r2UploadUrl').value.trim() || DEFAULT_R2_URL).replace(/\/+$/, '');
    const r2UploadApiKey = $('r2UploadApiKey').value.trim();
    const defaultAccountId = $('defaultAccountId').value.trim();
    try {
      new URL(r2UploadUrl);
    } catch {
      setStatus('status', 'R2 Upload URL tidak valid.', 'err');
      return;
    }
    try {
      new URL(flowUrl);
    } catch {
      setStatus('status', 'Google Flow URL tidak valid.', 'err');
      return;
    }
    await chrome.storage.local.set({ imageMode, flowUrl, r2UploadUrl, r2UploadApiKey, defaultAccountId });
    setStatus('status', 'Konfigurasi tersimpan ✓', 'ok');
    setTimeout(() => setStatus('status', ''), 2500);
  });

  $('clearHistoryBtn').addEventListener('click', async () => {
    await chrome.storage.local.set({ clipHistory: [] });
    renderHistory([]);
  });
}

init();
