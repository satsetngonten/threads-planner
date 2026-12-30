/* Threads Planner Bridge — Google Flow content script.
 * Injected on demand by background.js on https://labs.google/*
 */
(() => {
  if (window.__tpFlowLoaded) return;
  window.__tpFlowLoaded = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function queryFirst(selectors) {
    for (const sel of selectors || []) {
      try {
        for (const el of document.querySelectorAll(sel)) {
          if (isVisible(el)) return el;
        }
      } catch {
        /* ignore */
      }
    }
    return null;
  }

  function findSubmitButton(selectors) {
    const bySelector = queryFirst(selectors.submitButton);
    if (bySelector && !bySelector.disabled) return bySelector;
    const labels = (selectors.submitButtonText || []).map((t) => t.toLowerCase());
    for (const btn of document.querySelectorAll('button')) {
      if (!isVisible(btn) || btn.disabled) continue;
      const txt = (btn.innerText || btn.textContent || btn.getAttribute('aria-label') || '').trim().toLowerCase();
      if (labels.some((l) => txt === l || txt.includes(l))) return btn;
    }
    return null;
  }

  function waitForElement(selectors, timeoutMs = 20000) {
    const existing = queryFirst(selectors);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (fn, val) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        obs.disconnect();
        fn(val);
      };
      const obs = new MutationObserver(() => {
        const el = queryFirst(selectors);
        if (el) finish(resolve, el);
      });
      obs.observe(document.body, { childList: true, subtree: true, attributes: true });
      const timer = setTimeout(
        () => finish(reject, new Error('Input prompt Google Flow tidak ditemukan. Pastikan sudah masuk ke proyek Flow.')),
        timeoutMs,
      );
    });
  }

  function collectCandidateImages(selectors, minSize) {
    const found = new Map();
    for (const sel of selectors.generatedImage || ['img']) {
      let nodes;
      try {
        nodes = document.querySelectorAll(sel);
      } catch {
        continue;
      }
      for (const img of nodes) {
        if (!img.src || !img.complete) continue;
        if (img.naturalWidth < minSize || img.naturalHeight < minSize) continue;
        if (!found.has(img.src)) found.set(img.src, img);
      }
    }
    return found;
  }

  async function setInputText(el, text) {
    el.focus();
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, text);
      else el.value = text;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    selection.removeAllRanges();
    selection.addRange(range);
    try {
      document.execCommand('delete', false);
      if (!document.execCommand('insertText', false, text)) el.textContent = text;
    } catch {
      el.textContent = text;
    }
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
  }

  async function extractImagePayload(img) {
    const src = img.src;
    if (src.startsWith('data:image/')) return { dataUrl: src };

    // Prefer fetching blob: or same-origin/CORS URL directly as raw blob -> dataUrl
    try {
      const res = await fetch(src, { credentials: 'include' });
      if (res.ok) {
        const blob = await res.blob();
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('FileReader gagal'));
          reader.readAsDataURL(blob);
        });
        return { dataUrl };
      }
    } catch {
      /* fallback to canvas or raw URL */
    }

    // Canvas fallback
    try {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return { dataUrl: canvas.toDataURL('image/png') };
    } catch {
      // Cross-origin tainted canvas: pass URL back to background.js which has host_permissions
      return { url: src };
    }
  }

  function waitForNewImages(selectors, existingSrcs, wantedCount, timeoutMs) {
    const minSize = selectors.minImageSize || 256;
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (fn, val) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        clearInterval(poll);
        obs.disconnect();
        fn(val);
      };

      const check = () => {
        if (done) return;
        const all = collectCandidateImages(selectors, minSize);
        const fresh = [];
        for (const [src, img] of all.entries()) {
          if (!existingSrcs.has(src)) fresh.push(img);
        }
        if (fresh.length >= wantedCount) {
          finish(resolve, fresh.slice(0, wantedCount));
        }
      };

      const obs = new MutationObserver(check);
      obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
      const poll = setInterval(check, 1000);
      const timer = setTimeout(
        () => finish(reject, new Error('Timeout menunggu gambar baru dari Google Flow.')),
        timeoutMs,
      );
    });
  }

  async function runFlowGenerate(msg) {
    const { prompt, selectors, timeouts, count = 1 } = msg;
    const inputEl = await waitForElement(selectors.promptInput, 20000);
    const minSize = selectors.minImageSize || 256;
    const existingSrcs = new Set(collectCandidateImages(selectors, minSize).keys());

    await setInputText(inputEl, prompt);
    await sleep(350);

    const submitBtn = findSubmitButton(selectors);
    if (submitBtn) {
      submitBtn.click();
    } else {
      inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    }

    const newImgs = await waitForNewImages(selectors, existingSrcs, count, timeouts?.flowMs || 240000);
    await sleep(400);
    const images = [];
    for (const img of newImgs) {
      images.push(await extractImagePayload(img));
    }
    return { ok: true, images };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== 'TP_FLOW_GENERATE') return false;
    runFlowGenerate(msg)
      .then(sendResponse)
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  });
})();
