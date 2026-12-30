/* Threads Planner Bridge — Gemini Web content script.
 * Injected on demand by background.js on https://gemini.google.com/*
 */
(() => {
  if (window.__tpGeminiLoaded) return;
  window.__tpGeminiLoaded = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const encoder = new TextEncoder();
  const byteLen = (s = '') => encoder.encode(s).length;
  const countLinks = (s = '') => new Set(s.match(/https?:\/\/[^\s]+/g) || []).size;

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function queryFirst(selectors, root = document) {
    for (const sel of selectors || []) {
      try {
        const list = root.querySelectorAll(sel);
        for (const el of list) {
          if (isVisible(el)) return el;
        }
      } catch {
        /* ignore invalid selector */
      }
    }
    return null;
  }

  function queryAll(selectors, root = document) {
    for (const sel of selectors || []) {
      try {
        const list = [...root.querySelectorAll(sel)];
        if (list.length) return list;
      } catch {
        /* ignore */
      }
    }
    return [];
  }

  function waitForElement(selectors, timeoutMs = 15000) {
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
        () => finish(reject, new Error('Input prompt Gemini tidak ditemukan. Pastikan sudah login di gemini.google.com.')),
        timeoutMs,
      );
    });
  }

  function buildPrompt(account, project) {
    const mon = String(account?.monetization_type || 'SHOPEE_ID').toUpperCase();
    const lang = String(account?.language || 'id').toLowerCase();
    const niche = account?.niche || 'General';
    const handle = account?.handle || '';

    const brief = (() => {
      try {
        const parsed = typeof project?.thread_nodes_json === 'string'
          ? JSON.parse(project.thread_nodes_json)
          : project?.thread_nodes_json;
        if (Array.isArray(parsed)) {
          return parsed.map((n) => n?.text || '').filter(Boolean).join('\n').trim();
        }
      } catch {
        /* ignore */
      }
      return '';
    })();

    const topicBlock = [
      project?.title ? `Judul/Produk: ${project.title}` : '',
      project?.topic_tag ? `Topic tag: ${project.topic_tag}` : '',
      brief ? `Detail:\n${brief}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (lang.startsWith('id')) {
      const styleNote =
        mon === 'DIGITAL_PRODUCT'
          ? 'Gaya: edukatif & storytelling (masalah -> solusi -> soft CTA produk digital di balasan terakhir).'
          : mon === 'AMAZON_GLOBAL'
            ? 'Gaya: jujur & to-the-point. Jangan tulis #ad atau disclosure (ditambahkan otomatis saat publish).'
            : 'Gaya: santai & natural ala Threads Indonesia ("racun Shopee"), hook bikin berhenti scroll, manfaat nyata, tanpa lebay.';

      return [
        `Buatkan 1 utas (thread) Threads terdiri dari 3-4 node${handle ? ` untuk akun @${handle}` : ''} (niche: ${niche}).`,
        styleNote,
        '',
        topicBlock,
        '',
        'ATURAN WAJIB:',
        '- Node 1 (Root Post): hook kuat, TANPA link eksternal.',
        '- Node 2 sampai akhir: poin keunggulan/review singkat + link produk (atau placeholder https://s.shopee.co.id/LINK_AFILIASI) + ajakan lembut.',
        '- Setiap node.text MAKSIMAL 480 byte UTF-8 dan MAKSIMAL 5 link unik.',
        '- Balas HANYA 1 blok kode ```json valid sesuai format ini (tanpa teks lain di luar blok):',
        '```json',
        '{',
        '  "title": "Judul singkat projek",',
        '  "topic_tag": "Tag 1-50 karakter tanpa titik dan tanpa &",',
        '  "nodes": [',
        '    {',
        '      "step": 1,',
        '      "text": "Hook kuat tanpa link...",',
        '      "image_prompts": ["Photorealistic editorial photo prompt in English for Google Flow AI (max 1-2 total)"]',
        '    }',
        '  ]',
        '}',
        '```',
      ]
        .filter(Boolean)
        .join('\n');
    }

    return [
      `Write a 3-4 node Threads thread${handle ? ` for @${handle}` : ''} (niche: ${niche}, monetization: ${mon}).`,
      mon === 'AMAZON_GLOBAL'
        ? 'Style: crisp and trustworthy. Do NOT include #ad or disclosure text (auto-appended on publish).'
        : 'Style: conversational, scroll-stopping hook, value-first, soft CTA.',
      '',
      topicBlock,
      '',
      'RULES:',
      '- Node 1: strong hook, NO external links.',
      '- Node 2..N: concise benefits/review + product link + soft CTA.',
      '- Each node.text MUST be <= 480 UTF-8 bytes and <= 5 unique URLs.',
      '- Reply with ONLY ONE valid ```json code block:',
      '```json',
      '{',
      '  "title": "Short internal title",',
      '  "topic_tag": "1-50 chars, no period or &",',
      '  "nodes": [',
      '    {',
      '      "step": 1,',
      '      "text": "Hook with no links...",',
      '      "image_prompts": ["Photorealistic English prompt for Google Flow AI (1-2 total)"]',
      '    }',
      '  ]',
      '}',
      '```',
    ]
      .filter(Boolean)
      .join('\n');
  }

  function escapeHtml(s = '') {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  async function setInputText(el, text) {
    el.focus();
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set
        || Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      if (setter) setter.call(el, text);
      else el.value = text;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    // Contenteditable (Quill / rich-textarea on Gemini Web)
    // Clear existing content first
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);
    try {
      document.execCommand('delete', false);
    } catch {
      /* ignore */
    }

    // 1) Preferred: synthetic ClipboardEvent('paste') preserves multiline text in Quill cleanly.
    try {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      const pasteEvt = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      });
      el.dispatchEvent(pasteEvt);
    } catch {
      /* fallback below */
    }
    await sleep(200);

    // 2) Fallback: build <p> paragraphs (Quill's native DOM shape) if paste was empty or truncated.
    const minLen = Math.min(text.length * 0.7, 120);
    if ((el.innerText || '').trim().length < minLen) {
      const paragraphs = text
        .split('\n')
        .map((line) => (line.trim() ? `<p>${escapeHtml(line)}</p>` : '<p><br></p>'))
        .join('');
      el.innerHTML = paragraphs;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: text }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(200);
    }
  }

  function extractResponseText(container, selectors) {
    const codeBlocks = queryAll(selectors.codeBlock, container);
    if (codeBlocks.length) {
      for (let i = codeBlocks.length - 1; i >= 0; i--) {
        const txt = codeBlocks[i].innerText || codeBlocks[i].textContent || '';
        if (txt.includes('"nodes"')) return txt;
      }
    }
    const textEl = queryFirst(selectors.responseText, container) || container;
    return textEl.innerText || textEl.textContent || '';
  }

  function parseStrictJson(rawText) {
    const text = String(rawText || '').trim();
    if (!text) throw new Error('Respons Gemini kosong.');

    const candidates = [];
    const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
    let m;
    while ((m = fenceRe.exec(text)) !== null) candidates.push(m[1].trim());

    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      candidates.push(text.slice(firstBrace, lastBrace + 1));
    }
    candidates.push(text);

    for (const c of candidates) {
      try {
        const parsed = JSON.parse(c);
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.nodes)) return parsed;
      } catch {
        /* try next candidate */
      }
    }
    throw new Error('Gagal mem-parse JSON dari respons Gemini. Coba ulangi generate.');
  }

  function waitForGeneration(selectors, prevCount, timeouts) {
    const maxMs = timeouts?.geminiMs || 180000;
    const stableMs = timeouts?.stableMs || 2500;

    return new Promise((resolve, reject) => {
      let done = false;
      let lastText = '';
      let stableTimer = null;

      const finish = (fn, val) => {
        if (done) return;
        done = true;
        clearTimeout(hardTimer);
        clearTimeout(stableTimer);
        clearInterval(pollTimer);
        obs.disconnect();
        fn(val);
      };

      const check = () => {
        if (done) return;
        const responses = queryAll(selectors.responseContainer);
        if (responses.length <= prevCount) return;

        const latest = responses[responses.length - 1];
        const currentText = extractResponseText(latest, selectors).trim();
        const isStreaming = !!queryFirst(selectors.stopButton);

        if (currentText !== lastText) {
          lastText = currentText;
          clearTimeout(stableTimer);
          stableTimer = null;
        }

        if (!isStreaming && currentText.length > 10 && !stableTimer) {
          stableTimer = setTimeout(() => {
            if (!queryFirst(selectors.stopButton)) {
              finish(resolve, lastText);
            } else {
              stableTimer = null;
            }
          }, stableMs);
        }
      };

      const obs = new MutationObserver(check);
      obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
      const pollTimer = setInterval(check, 800);
      const hardTimer = setTimeout(
        () => finish(reject, new Error('Timeout menunggu jawaban Gemini selesai.')),
        maxMs,
      );
    });
  }

  async function runGeminiGenerate(msg) {
    const { account, project, selectors, timeouts } = msg;
    const inputEl = await waitForElement(selectors.input, 20000);
    const prevCount = queryAll(selectors.responseContainer).length;
    const prompt = buildPrompt(account, project);

    await setInputText(inputEl, prompt);
    await sleep(400);

    // Wait up to 3s for Gemini's Send button to become enabled after inserting multiline text.
    let sendBtn = null;
    for (let i = 0; i < 15; i++) {
      const candidate = queryFirst(selectors.sendButton);
      if (candidate && !candidate.disabled && candidate.getAttribute('aria-disabled') !== 'true') {
        sendBtn = candidate;
        break;
      }
      await sleep(200);
    }

    if (sendBtn) {
      sendBtn.click();
    } else {
      inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    }

    const rawText = await waitForGeneration(selectors, prevCount, timeouts);
    const parsed = parseStrictJson(rawText);

    const warnings = [];
    parsed.nodes.forEach((n, i) => {
      const b = byteLen(n?.text || '');
      const l = countLinks(n?.text || '');
      if (b > 500) warnings.push(`Node ${i + 1} dari Gemini melebihi 500 byte (${b} byte) — klik Auto-Split.`);
      if (l > 5) warnings.push(`Node ${i + 1} dari Gemini punya ${l} link (> 5) — klik Auto-Split.`);
    });

    return { ok: true, data: parsed, warnings };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== 'TP_GEMINI_GENERATE') return false;
    runGeminiGenerate(msg)
      .then(sendResponse)
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  });
})();
