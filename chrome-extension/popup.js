const DEFAULT_R2_URL = 'https://threads-r2-uploader.satset-ngonten.workers.dev';

const $ = (id) => document.getElementById(id);

function setStatus(msg, tone = '') {
  const el = $('status');
  el.textContent = msg;
  el.className = `status ${tone}`.trim();
}

async function copyText(text, btn, defaultLabel = 'Copy') {
  try {
    await navigator.clipboard.writeText(text);
    const prev = btn.textContent;
    btn.textContent = 'Copied ✓';
    setTimeout(() => {
      btn.textContent = defaultLabel || prev;
    }, 1500);
  } catch {
    setStatus('Gagal menyalin ke clipboard.', 'err');
  }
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

async function init() {
  const extId = chrome.runtime.id || '—';
  $('extId').textContent = extId;
  $('copyIdBtn').addEventListener('click', () => copyText(extId, $('copyIdBtn'), 'Copy'));

  const data = await chrome.storage.local.get({
    r2UploadUrl: DEFAULT_R2_URL,
    r2UploadApiKey: '',
    defaultAccountId: '',
    clipHistory: [],
  });

  $('r2UploadUrl').value = data.r2UploadUrl || DEFAULT_R2_URL;
  $('r2UploadApiKey').value = data.r2UploadApiKey || '';
  $('defaultAccountId').value = data.defaultAccountId || '';
  renderHistory(data.clipHistory);

  $('cfgForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r2UploadUrl = ($('r2UploadUrl').value.trim() || DEFAULT_R2_URL).replace(/\/+$/, '');
    const r2UploadApiKey = $('r2UploadApiKey').value.trim();
    const defaultAccountId = $('defaultAccountId').value.trim();
    try {
      new URL(r2UploadUrl);
    } catch {
      setStatus('R2 Upload URL tidak valid.', 'err');
      return;
    }
    await chrome.storage.local.set({ r2UploadUrl, r2UploadApiKey, defaultAccountId });
    setStatus('Konfigurasi tersimpan ✓', 'ok');
    setTimeout(() => setStatus(''), 2500);
  });

  $('clearHistoryBtn').addEventListener('click', async () => {
    await chrome.storage.local.set({ clipHistory: [] });
    renderHistory([]);
  });
}

init();
