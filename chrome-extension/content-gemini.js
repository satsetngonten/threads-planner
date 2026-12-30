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

  async function dataUrlToFile(dataUrl, filename = 'product-ref.jpg', mimeType = 'image/jpeg') {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], filename, { type: mimeType || blob.type || 'image/jpeg' });
  }

  async function attachReferenceImage(inputEl, refImg) {
    if (!refImg?.dataUrl) return false;
    try {
      const file = await dataUrlToFile(refImg.dataUrl, refImg.filename || 'product-ref.jpg', refImg.mimeType);
      inputEl.focus();

      // 1) Synthetic paste event with File (Gemini Web natively attaches pasted images).
      const dt = new DataTransfer();
      dt.items.add(file);
      const pasteEvt = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      });
      inputEl.dispatchEvent(pasteEvt);
      await sleep(1000);

      // Check if an attachment thumbnail preview appeared inside the composer area.
      const hasPreview = () =>
        !!document.querySelector(
          'uploader-file-preview, .file-preview-container, img[src^="blob:"][alt*="preview" i], img[src^="data:image/"]',
        );
      if (hasPreview()) return true;

      // 2) Fallback: set directly on any existing <input type="file"> accepting images.
      const fileInputs = [...document.querySelectorAll('input[type="file"]')].filter((el) => {
        const acc = (el.getAttribute('accept') || '').toLowerCase();
        return !acc || acc.includes('image') || acc.includes('*/*');
      });
      if (fileInputs.length) {
        const dt2 = new DataTransfer();
        dt2.items.add(file);
        fileInputs[0].files = dt2.files;
        fileInputs[0].dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(1200);
        return true;
      }
      return true;
    } catch {
      return false;
    }
  }

  function collectLargeImages(root = document, minSize = 300) {
    const found = new Map();
    for (const img of root.querySelectorAll('img')) {
      if (!img.src || !img.complete) continue;
      if (img.naturalWidth < minSize || img.naturalHeight < minSize) continue;
      if (!found.has(img.src)) found.set(img.src, img);
    }
    return found;
  }

  async function extractImagePayload(img) {
    const src = img.src;
    if (src.startsWith('data:image/')) return { dataUrl: src };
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
      /* fallback */
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d').drawImage(img, 0, 0);
      return { dataUrl: canvas.toDataURL('image/png') };
    } catch {
      return { url: src };
    }
  }

  function waitForGeneratedImage(selectors, prevResponseCount, existingSrcs, timeoutMs = 120000) {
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
        const responses = queryAll(selectors.responseContainer);
        if (responses.length <= prevResponseCount) return;
        const latest = responses[responses.length - 1];
        const imgs = collectLargeImages(latest, 300);
        for (const [src, img] of imgs.entries()) {
          if (!existingSrcs.has(src)) {
            finish(resolve, img);
            return;
          }
        }
      };

      const obs = new MutationObserver(check);
      obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
      const poll = setInterval(check, 1000);
      const timer = setTimeout(
        () => finish(reject, new Error('Timeout menunggu gambar hasil generate di Gemini.')),
        timeoutMs,
      );
    });
  }

  async function waitAndClickSend(inputEl, selectors) {
    let sendBtn = null;
    for (let i = 0; i < 15; i++) {
      const candidate = queryFirst(selectors.sendButton);
      if (candidate && !candidate.disabled && candidate.getAttribute('aria-disabled') !== 'true') {
        sendBtn = candidate;
        break;
      }
      await sleep(200);
    }
    if (sendBtn) sendBtn.click();
    else inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
  }

  async function runGeminiGenerate(msg) {
    const { account, project, selectors, timeouts, referenceImage, generateImageInGemini } = msg;
    const inputEl = await waitForElement(selectors.input, 20000);
    const prevCount = queryAll(selectors.responseContainer).length;
    const prompt = buildPrompt(account, project);
    const warnings = [];

    // 1) Optionally attach the real Shopee reference photo before sending the thread prompt.
    let refAttached = false;
    if (referenceImage?.dataUrl) {
      refAttached = await attachReferenceImage(inputEl, referenceImage);
      if (!refAttached) warnings.push('Foto referensi Shopee gagal dilampirkan ke Gemini.');
    }

    // 2) Send JSON thread prompt.
    await setInputText(inputEl, prompt);
    await sleep(400);
    await waitAndClickSend(inputEl, selectors);

    const rawText = await waitForGeneration(selectors, prevCount, timeouts);
    const parsed = parseStrictJson(rawText);

    parsed.nodes.forEach((n, i) => {
      const b = byteLen(n?.text || '');
      const l = countLinks(n?.text || '');
      if (b > 500) warnings.push(`Node ${i + 1} dari Gemini melebihi 500 byte (${b} byte) — klik Auto-Split.`);
      if (l > 5) warnings.push(`Node ${i + 1} dari Gemini punya ${l} link (> 5) — klik Auto-Split.`);
    });

    // 3) Optionally generate a matching editorial product image in the SAME Gemini chat.
    const images = [];
    if (generateImageInGemini) {
      try {
        const imgInput = await waitForElement(selectors.input, 10000);
        const existingSrcs = new Set(collectLargeImages(document, 300).keys());
        const prevImgCount = queryAll(selectors.responseContainer).length;
        const firstPrompt = parsed.nodes.flatMap((n) => n?.image_prompts || []).find((p) => typeof p === 'string' && p.trim());
        const imgInstruction = refAttached
          ? 'Berdasarkan foto produk referensi yang saya lampirkan di atas, buatkan 1 gambar foto editorial lifestyle baru yang SANGAT MIRIP dengan motif, warna, potongan, dan detail produk aslinya. Pencahayaan natural siang hari, latar bersih dan estetik khas Indonesia, rasio vertikal 4:5, tanpa teks, tanpa watermark, tanpa logo tambahan.'
          : firstPrompt
            ? `Buatkan 1 gambar berdasarkan deskripsi berikut (tanpa teks dan tanpa watermark): ${firstPrompt}`
            : `Buatkan 1 foto editorial produk untuk "${parsed.title || project?.title || 'produk ini'}", pencahayaan natural, estetik, rasio vertikal 4:5, tanpa teks, tanpa watermark.`;

        await setInputText(imgInput, imgInstruction);
        await sleep(350);
        await waitAndClickSend(imgInput, selectors);

        const generatedImg = await waitForGeneratedImage(selectors, prevImgCount, existingSrcs, 120000);
        await sleep(600);
        images.push(await extractImagePayload(generatedImg));
      } catch (err) {
        warnings.push(`Gambar Gemini dilewati: ${err?.message || err}`);
      }
    }

    return { ok: true, data: parsed, images, warnings };
  }

  function buildBundlePrompt(preset, theme, items) {
    const presetGuide = {
      fashion:
        'Format: FASHION MIX & MATCH (contoh hook viral: "FIX GAK BINGUNG LAGI✨ Mix & match outfit [acara] yang kelihatan mahal padahal ramah kantong. Semua link aku spill di bawah ya 👇").',
      furniture:
        'Format: FURNITURE / HOME LIVING (contoh hook viral: "BISA HEMAT JUTAAN💸 Ketemu rekomendasi isi ruangan estetik budget ramah kantong. Catet baik-baik ya list-nya 👇").',
      skincare:
        'Format: SKINCARE / BEAUTY (contoh hook viral: "Stop asal checkout! Ini paket skincare pilihan rating tinggi yang beneran worth it buat dicoba 👇").',
      custom:
        'Format: PAKET KURASI PRODUK (buat hook singkat, jujur, bikin penasaran & ingin simpan/checkout).',
    };
    const itemList = items
      .map((it, i) => `${i + 1}. ${it.label || it.title}${it.price ? ` (${it.price})` : ''}`)
      .join('\n');

    return [
      'Kamu copywriter Threads Indonesia spesialis afiliasi Shopee dengan CTR tinggi.',
      presetGuide[preset] || presetGuide.custom,
      theme ? `Tema / Acara / Target: ${theme}` : '',
      '',
      `Daftar ${items.length} produk dalam paket:`,
      itemList,
      '',
      'TUGAS:',
      '- Buat `hook` untuk Node 1 (Root Post): 2-3 baris singkat, menarik, memicu save & klik komentar, TANPA link eksternal, diakhiri ajakan cek balasan (mis. "Aku spill semua di bawah ya 👇").',
      '- Buat `title` internal singkat dan `topic_tag` (1-50 karakter, tanpa titik "." dan tanpa "&").',
      '- Untuk setiap item, buat `short_label` padat (maks 35 karakter, contoh: "Atasan — Kemeja Batik" atau "Dipan & Kasur — Zinus").',
      '- Balas HANYA 1 blok kode ```json valid:',
      '```json',
      '{',
      '  "title": "Judul paket singkat",',
      '  "topic_tag": "Tag tanpa titik dan &",',
      '  "hook": "Hook 2-3 baris tanpa link...",',
      '  "items": [',
      '    { "index": 1, "short_label": "Label singkat produk 1" }',
      '  ]',
      '}',
      '```',
    ]
      .filter(Boolean)
      .join('\n');
  }

  function buildBundleCoverInstruction(preset, theme) {
    const t = theme ? ` untuk tema "${theme}"` : '';
    if (preset === 'fashion') {
      return `Berdasarkan foto-foto produk fashion referensi yang saya lampirkan, buatkan 1 foto flat-lay outfit lengkap yang rapi dan estetik${t}. Susun semua item (atasan, bawahan, tas, sepatu, aksesori) di atas permukaan netral hangat (karpet abu-abu/krem atau lantai kayu), pencahayaan natural siang hari, rasio vertikal 4:5, foto sangat mirip produk asli, TANPA teks, TANPA watermark, TANPA logo tambahan.`;
    }
    if (preset === 'furniture') {
      return `Berdasarkan foto-foto produk furniture/rumah referensi yang saya lampirkan, buatkan 1 foto interior ruangan modern minimalis estetik${t} yang memadukan produk-produk tersebut secara harmonis. Pencahayaan natural hangat, komposisi seperti majalah desain rumah, rasio vertikal 4:5, sangat mirip bentuk & warna produk asli, TANPA teks, TANPA watermark, TANPA logo tambahan.`;
    }
    if (preset === 'skincare') {
      return `Berdasarkan foto-foto produk skincare/beauty referensi yang saya lampirkan, buatkan 1 foto estetis meja rias/vanity flat-lay yang menampilkan semua produk secara rapi dan mewah${t}. Latar marmer/krem lembut, pencahayaan natural siang hari, rasio vertikal 4:5, sangat mirip kemasan produk asli, TANPA teks, TANPA watermark, TANPA logo tambahan.`;
    }
    return `Berdasarkan foto-foto produk referensi yang saya lampirkan, buatkan 1 foto kolase/editorial flat-lay yang menyatukan seluruh produk secara rapi, bersih, dan estetik${t}. Pencahayaan natural siang hari, rasio vertikal 4:5, sangat mirip produk asli, TANPA teks, TANPA watermark, TANPA logo tambahan.`;
  }

  function parseBundleJson(rawText) {
    const text = String(rawText || '').trim();
    const candidates = [];
    const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
    let m;
    while ((m = fenceRe.exec(text)) !== null) candidates.push(m[1].trim());
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) candidates.push(text.slice(firstBrace, lastBrace + 1));
    candidates.push(text);
    for (const c of candidates) {
      try {
        const parsed = JSON.parse(c);
        if (parsed && typeof parsed === 'object' && (parsed.hook || parsed.title || Array.isArray(parsed.items))) {
          return parsed;
        }
      } catch {
        /* try next */
      }
    }
    throw new Error('Gagal mem-parse JSON paket dari Gemini.');
  }

  async function runGeminiBundle(msg) {
    const { preset = 'custom', theme = '', items = [], referenceImages = [], selectors, timeouts } = msg;
    const inputEl = await waitForElement(selectors.input, 20000);
    const prevCount = queryAll(selectors.responseContainer).length;
    const warnings = [];

    // 1) Generate hook, title, topic_tag & concise labels.
    await setInputText(inputEl, buildBundlePrompt(preset, theme, items));
    await sleep(400);
    await waitAndClickSend(inputEl, selectors);

    let parsed = null;
    try {
      const rawText = await waitForGeneration(selectors, prevCount, timeouts);
      parsed = parseBundleJson(rawText);
    } catch (err) {
      warnings.push(`Hook Gemini fallback dipakai: ${err?.message || err}`);
    }

    // 2) Attach up to 4 Shopee reference images and generate 1 cohesive cover photo.
    const images = [];
    try {
      const imgInput = await waitForElement(selectors.input, 10000);
      let attachedCount = 0;
      for (const ref of referenceImages.slice(0, 4)) {
        const ok = await attachReferenceImage(imgInput, ref);
        if (ok) attachedCount += 1;
        await sleep(300);
      }
      if (!attachedCount && referenceImages.length) {
        warnings.push('Foto referensi paket gagal dilampirkan ke Gemini.');
      }

      const existingSrcs = new Set(collectLargeImages(document, 300).keys());
      const prevImgCount = queryAll(selectors.responseContainer).length;
      await setInputText(imgInput, buildBundleCoverInstruction(preset, theme));
      await sleep(400);
      await waitAndClickSend(imgInput, selectors);

      const generatedImg = await waitForGeneratedImage(selectors, prevImgCount, existingSrcs, 140000);
      await sleep(600);
      images.push(await extractImagePayload(generatedImg));
    } catch (err) {
      warnings.push(`Foto cover AI dilewati: ${err?.message || err}`);
    }

    return { ok: true, data: parsed, images, warnings };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'TP_GEMINI_GENERATE') {
      runGeminiGenerate(msg)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;
    }
    if (msg?.type === 'TP_GEMINI_BUNDLE') {
      runGeminiBundle(msg)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;
    }
    return false;
  });
})();
