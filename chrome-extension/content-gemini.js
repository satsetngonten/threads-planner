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

  function resolveDefaultContentMode(mon) {
    if (mon === 'DIGITAL_PRODUCT') return 'digital_product';
    return 'affiliate';
  }

  function buildPrompt(account, project, contentModeOverride = '', langOverride = '') {
    const mon = String(account?.monetization_type || 'SHOPEE_ID').toUpperCase();
    const lang = String(langOverride || account?.language || 'id').toLowerCase();
    const mode = String(contentModeOverride || project?.content_mode || resolveDefaultContentMode(mon)).toLowerCase();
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
      project?.title ? `Judul/Topik: ${project.title}` : '',
      project?.topic_tag ? `Topic tag: ${project.topic_tag}` : '',
      brief ? `Detail:\n${brief}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (lang.startsWith('id')) {
      const modeInstructionsId = {
        persona: [
          'MODE KONTEN: BANGUN PERSONA / PERSONAL BRAND (TANPA JUALAN & TANPA LINK).',
          '- Tujuan: bangun kepercayaan, followers baru, save, dan diskusi ramai di komentar.',
          '- Node 1 (Root Post): opini/insight tajam atau fakta relatable yang bikin orang berhenti scroll (0 link).',
          '- Node 2-3: sudut pandang jujur, contoh nyata, atau pengalaman pribadi singkat.',
          '- Node terakhir: pertanyaan santai pemicu komentar ("Kalau kamu tim mana?", "Menurutmu gimana bun?"). DILARANG menyisipkan link produk.',
        ],
        storytelling: [
          'MODE KONTEN: STORYTELLING (CERITA HIDUP / PENGALAMAN).',
          '- Tujuan: koneksi emosional, share, dan membangun karakter akun.',
          '- Node 1 (Root Post): buka dengan potongan momen nyata yang bikin kepo (DILARANG pakai awalan "Capek gak sih").',
          '- Node 2-3: konflik kecil, proses, dan titik balik / pelajaran yang didapat.',
          '- Node terakhir: takeaway reflektif + pertanyaan hangat untuk pembaca (tanpa jualan kasar; link hanya jika diminta di detail).',
        ],
        digital_product: [
          'MODE KONTEN: PRODUK DIGITAL (template, ebook, kelas, tools).',
          '- Tujuan: edukasi + tunjukkan hasil nyata → soft CTA ke landing page.',
          '- Node 1 (Root Post): masalah spesifik & hasil yang dirasakan (0 link).',
          '- Node 2-3: value praktis, ringkasan cara kerja / isi utama produk digitalnya.',
          '- Node terakhir: soft CTA + link produk digital (atau placeholder https://LINK_PRODUK_DIGITAL).',
        ],
        affiliate: [
          mon === 'AMAZON_GLOBAL'
            ? 'MODE KONTEN: AFFILIATE AMAZON GLOBAL (jangan tulis #ad atau disclosure — otomatis ditambahkan saat publish).'
            : 'MODE KONTEN: AFFILIATE SHOPEE INDONESIA ("racun Shopee" yang jujur & natural).',
          'VARIASI HOOK (pilih 1 yang paling fresh untuk Node 1 — DILARANG pakai awalan "Capek gak sih"):',
          '- Hemat / Dupe: "Kirain harganya ratusan ribu…" / "Plot twist belanja bulan ini…" / "Yang lagi ngirit tapi pengen tetep cakep, merapat…"',
          '- Problem → Solution: "Baru sadar salah pilih selama ini…" / "Tim yang sering zonk pas checkout online, sini dulu…"',
          '- Review Jujur: "Awalnya iseng doang masukin keranjang…" / "Jujurly gak ekspek sebagus ini pas paket dateng…"',
          '- Storytelling: "Kemarin pas acara, ada yang nyamperin nanya…" / "Cerita dikit bun, awalnya cuma iseng nyobain…"',
          '- Node 1 (Root Post): 2-3 baris hook bikin kepo, TANPA link eksternal, pemicu save & buka komentar.',
          '- Node 2 sampai akhir: keunggulan singkat + link produk (atau placeholder https://s.shopee.co.id/LINK_AFILIASI) + CTA urgensi halus di node terakhir.',
        ],
      };

      return [
        `Buatkan 1 utas (thread) Threads terdiri dari 3-4 node${handle ? ` untuk akun @${handle}` : ''} (niche: ${niche}).`,
        'Gaya bahasa: obrolan sehari-hari yang hangat & akrab ala anak muda / ibu-ibu lagi ngerumpi ("bun", "bestie", "jujurly", "nyesel baru tau"). DILARANG pakai bahasa kaku/iklan AI ("solusi terbaik", "temukan", "tingkatkan", "dapatkan sekarang", "jangan lewatkan", "Capek gak sih").',
        '',
        ...(modeInstructionsId[mode] || modeInstructionsId.affiliate),
        '',
        topicBlock,
        '',
        'ATURAN TEKNIS:',
        '- Setiap node.text MAKSIMAL 480 byte UTF-8 dan MAKSIMAL 5 link unik (Node 1 WAJIB 0 link).',
        '- Balas HANYA 1 blok kode ```json valid sesuai format ini (tanpa teks lain di luar blok):',
        '```json',
        '{',
        '  "title": "Judul singkat projek",',
        '  "topic_tag": "Tag 1-50 karakter tanpa titik dan tanpa &",',
        '  "nodes": [',
        '    {',
        '      "step": 1,',
        '      "text": "Hook akrab tanpa link...",',
        '      "image_prompts": ["Photorealistic English photo prompt (0-2 total, no text/watermark)"]',
        '    }',
        '  ]',
        '}',
        '```',
      ]
        .filter(Boolean)
        .join('\n');
    }

    const modeInstructionsEn = {
      persona: [
        'CONTENT MODE: PERSONAL BRAND / AUTHORITY (ZERO SALES, ZERO LINKS).',
        '- Node 1: sharp opinion, relatable truth, or counter-intuitive insight (0 links).',
        '- Node 2-3: honest perspective, mini example, or lived experience.',
        '- Final node: conversational question that invites replies.',
      ],
      storytelling: [
        'CONTENT MODE: STORYTELLING.',
        '- Node 1: vivid opening scene or specific moment that sparks curiosity (0 links).',
        '- Node 2-3: tension, turning point, and honest lesson learned.',
        '- Final node: reflective takeaway + warm question for readers.',
      ],
      digital_product: [
        'CONTENT MODE: DIGITAL PRODUCT (template, ebook, course, micro-tool).',
        '- Node 1: relatable pain point + tangible outcome (0 links).',
        '- Node 2-3: actionable value / quick breakdown of how the system works.',
        '- Final node: soft CTA + landing page link placeholder (https://YOUR_LINK).',
      ],
      affiliate: [
        mon === 'AMAZON_GLOBAL'
          ? 'CONTENT MODE: AMAZON AFFILIATE (do NOT write #ad or disclosure — auto-appended on publish; editorial AI scene prompts ONLY, no Amazon photos).'
          : 'CONTENT MODE: AFFILIATE PRODUCT THREAD.',
        '- Node 1: scroll-stopping hook (budget dupe / problem-solution / honest review / mini-story), ZERO external links.',
        '- Node 2..N: concise benefits + affiliate link + natural soft urgency CTA.',
      ],
    };

    return [
      `Write a 3-4 node Threads thread${handle ? ` for @${handle}` : ''} (niche: ${niche}, monetization: ${mon}).`,
      'Tone: human, conversational, candid. Avoid robotic AI clichés like "unlock", "game-changer", "elevate", "discover", "don\'t miss out".',
      '',
      ...(modeInstructionsEn[mode] || modeInstructionsEn.affiliate),
      '',
      topicBlock,
      '',
      'TECHNICAL RULES:',
      '- Each node.text MUST be <= 480 UTF-8 bytes and <= 5 unique URLs (Node 1 has 0 links).',
      '- Reply with ONLY ONE valid ```json code block:',
      '```json',
      '{',
      '  "title": "Short internal title",',
      '  "topic_tag": "1-50 chars, no period or &",',
      '  "nodes": [',
      '    {',
      '      "step": 1,',
      '      "text": "Hook with no links...",',
      '      "image_prompts": ["Photorealistic English prompt (0-2 total, no text/watermark)"]',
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
        if (
          txt.includes('"nodes"') ||
          txt.includes('"hook"') ||
          txt.includes('"items"') ||
          txt.includes('"short_label"')
        ) {
          return txt;
        }
      }
      // Fallback: last code block if it looks like a JSON object
      const lastBlock = (codeBlocks[codeBlocks.length - 1].innerText || codeBlocks[codeBlocks.length - 1].textContent || '').trim();
      if (lastBlock.startsWith('{')) return lastBlock;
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

  function waitForGeneration(selectors, prevCount, timeouts, { requireJson = false } = {}) {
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

      const looksComplete = (txt) => {
        if (!txt || txt.length <= 10) return false;
        if (!requireJson) return true;
        const first = txt.indexOf('{');
        const last = txt.lastIndexOf('}');
        if (first === -1 || last <= first) return false;
        try {
          JSON.parse(txt.slice(first, last + 1));
          return true;
        } catch {
          return false;
        }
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

        if (!isStreaming && looksComplete(currentText) && !stableTimer) {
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

      const isUserOrPreviewImg = (img) =>
        !!img.closest('user-query, uploader-file-preview, .file-preview-container, rich-textarea');

      const check = () => {
        if (done) return;
        const isStreaming = !!queryFirst(selectors.stopButton);
        if (isStreaming) return;

        // 1) Prefer inside the newest model response
        const responses = queryAll(selectors.responseContainer);
        if (responses.length > prevResponseCount) {
          const latest = responses[responses.length - 1];
          const imgs = collectLargeImages(latest, 250);
          for (const [src, img] of imgs.entries()) {
            if (!existingSrcs.has(src) && !isUserOrPreviewImg(img)) {
              finish(resolve, img);
              return;
            }
          }
        }

        // 2) Fallback: scan whole document for any new large generated image (excluding user uploads)
        const allImgs = collectLargeImages(document, 250);
        for (const [src, img] of allImgs.entries()) {
          if (!existingSrcs.has(src) && !isUserOrPreviewImg(img)) {
            if (img.closest('model-response, message-content, .model-response, [data-test-id="model-response"]')) {
              finish(resolve, img);
              return;
            }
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
    const { account, project, selectors, timeouts, referenceImage, generateImageInGemini, contentMode, langOverride } = msg;
    const inputEl = await waitForElement(selectors.input, 20000);
    const prevCount = queryAll(selectors.responseContainer).length;
    const prompt = buildPrompt(account, project, contentMode, langOverride);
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

    const rawText = await waitForGeneration(selectors, prevCount, timeouts, { requireJson: true });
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

  function buildBundlePrompt(preset, theme, items, hookAngle = 'auto') {
    const presetGuide = {
      fashion:
        'Format: FASHION MIX & MATCH (paket outfit siap pakai dari atasan sampai sepatu/tas).',
      furniture:
        'Format: FURNITURE / HOME LIVING (paket isi ruangan estetik budget ramah kantong).',
      skincare:
        'Format: SKINCARE / BEAUTY (paket perawatan/makeup pilihan yang beneran kepake & gak bikin zonk).',
      custom:
        'Format: PAKET KURASI PRODUK (paket rekomendasi produk Shopee yang saling melengkapi).',
    };

    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const openers = {
      hemat: [
        'Kirain bakal mahal banget, ternyata harganya masih masuk akal banget bun',
        'Plot twist belanja bulan ini: kualitas cakep tapi gak bikin dompet nangis',
        'Yang lagi ngirit tapi tetep pengen tampil/punya barang estetik, merapat dulu',
        'Bisa hemat banyak nih, nemu versi ramah kantong yang tampilannya gak murahan',
      ],
      problem: [
        'Baru sadar selama ini tuh aku sering salah pilih pas checkout online',
        'Tim yang suka bingung sendiri tiap mau nyari barang yang pas, sini ngumpul',
        'Dulu tuh sering banget zonk pas belanja murah, untung akhirnya ketemu yang ini',
        'Satu list yang beneran bikin hidup lebih praktis & gak perlu pusing mikir lagi',
      ],
      review: [
        'Awalnya iseng doang masukin keranjang, eh pas dateng malah kepake terus',
        'Jujurly gak ekspek sebagus ini buat harga segini, asli kaget pas unboxing',
        'Ngerumpi dikit ya bestie, kemarin sempet ragu karena murah tapi ternyata oke banget',
        'Fix gak nyesel udah checkout, ini detail barang yang paling sering ditanyain',
      ],
      story: [
        'Kemarin pas acara, tiba-tiba ada yang nyamperin nanya beli di mana',
        'Cerita dikit ya bun, awalnya cuma iseng nyobain gara-gara lewat di beranda',
        'Gara-gara satu rekomendasi minggu lalu, aku jadi buktiin sendiri dan ternyata nagih',
        'Dari yang tadinya ragu, eh sekarang malah jadi andalan tiap kali butuh',
      ],
    };

    const hookGuide = {
      hemat: `ANGLE HOOK WAJIB — HEMAT / BUDGET FRIENDLY: tonjolkan selisih harga vs mall/brand besar (boleh sensor tipis kayak "infor*a / ik*a / za*a"). Inspirasi nuansa pembuka (jangan copy mentah, kembangkan natural): "${pick(openers.hemat)}".`,
      problem: `ANGLE HOOK WAJIB — PROBLEM → SOLUTION: angkat keluhan sehari-hari yang relate lalu tawarkan paket yang tinggal checkout. Inspirasi nuansa pembuka (jangan copy mentah, kembangkan natural): "${pick(openers.problem)}".`,
      review: `ANGLE HOOK WAJIB — REVIEW JUJUR / NGERUMPI: gaya curhat teman dekat yang jujur & bikin penasaran pengen lihat isinya. Inspirasi nuansa pembuka (jangan copy mentah, kembangkan natural): "${pick(openers.review)}".`,
      story: `ANGLE HOOK WAJIB — STORYTELLING: buka dengan potongan cerita singkat yang hidup & relatable (kejadian kecil, ditanyain teman/keluarga, atau momen pertama nyobain) lalu sambungkan natural ke daftar produknya. Inspirasi nuansa pembuka (jangan copy mentah, kembangkan natural): "${pick(openers.story)}".`,
      auto: `PILIH 1 ANGLE HOOK PALING FRESH & NATURAL (rotasi bebas, jangan monoton). Inspirasi nuansa pembuka (jangan copy mentah):\n  (a) HEMAT: "${pick(openers.hemat)}"\n  (b) PROBLEM→SOLUTION: "${pick(openers.problem)}"\n  (c) REVIEW JUJUR: "${pick(openers.review)}"\n  (d) STORYTELLING: "${pick(openers.story)}"`,
    };

    const itemList = items
      .map((it, i) => `${i + 1}. ${it.label || it.title}${it.price ? ` (${it.price})` : ''}`)
      .join('\n');

    return [
      'Kamu teman akrab (gaya anak muda & ibu-ibu lagi ngerumpi santai di Threads Indonesia) yang jago bikin orang pengen SAVE dan langsung CHECKOUT.',
      'GAYA BAHASA WAJIB:',
      '- Pakai bahasa obrolan sehari-hari yang hangat & hidup ("jujurly", "bun", "bestie", "sumpah nyesel baru tau", "cakep banget gak sih", "asli worth it").',
      '- DILARANG pakai bahasa kaku/iklan robot AI seperti: "solusi terbaik", "temukan", "tingkatkan", "dapatkan sekarang", "jangan lewatkan", "berkualitas tinggi".',
      '- DILARANG membuka kalimat hook dengan "Capek gak sih" atau mengulang kalimat template yang sama. Buat pembuka yang segar & natural.',
      '',
      presetGuide[preset] || presetGuide.custom,
      hookGuide[hookAngle] || hookGuide.auto,
      theme ? `Tema / Acara / Target: ${theme}` : '',
      '',
      `Daftar ${items.length} produk dalam paket:`,
      itemList,
      '',
      'TUGAS:',
      '- `hook` (Node 1 / Root Post): 2-3 baris singkat bikin berhenti scroll, TANPA link eksternal, diakhiri pemicu save & buka komentar (mis. "Save dulu biar gak ilang pas gajian, semua link aku spill di bawah ya 👇").',
      '- `reply_intro` (kalimat pembuka singkat di balasan pertama): 1 baris natural (mis. "Aku spill satu-satu disini ya bun ✨" atau "Nih yang paling dicari, jangan sampe kehabisan 👇").',
      '- `closing_cta` (1 baris penutup di balasan terakhir untuk dongkrak klik & checkout): soft urgency natural tanpa memaksa (mis. "Cek dulu selagi stok & vouchernya masih ada ya, nyesel banget kalau keburu sold out 😭").',
      '- `title` internal singkat dan `topic_tag` (1-50 karakter, tanpa titik "." dan tanpa "&").',
      '- Untuk setiap item, buat `short_label` padat & menggoda (maks 35 karakter, contoh: "Atasan — Kemeja Batik Adem" atau "Dipan & Kasur — Zinus").',
      '- Balas HANYA 1 blok kode ```json valid:',
      '```json',
      '{',
      '  "title": "Judul paket singkat",',
      '  "topic_tag": "Tag tanpa titik dan &",',
      '  "hook": "Hook 2-3 baris ala ngerumpi tanpa link...",',
      '  "reply_intro": "Aku spill satu-satu disini ya ✨",',
      '  "closing_cta": "Cek dulu selagi stok & voucher masih ada ya 👇",',
      '  "items": [',
      '    { "index": 1, "short_label": "Label singkat produk 1" }',
      '  ]',
      '}',
      '```',
    ]
      .filter(Boolean)
      .join('\n');
  }

  const ROTATE_ANGLES = ['mirror_selfie', 'flatlay_sofa', 'product_focus', 'topdown_pov', 'headless_detail'];

  function buildAngleImageInstruction(angle = 'auto_rotate', itemIndex = 0, label = '', preset = 'fashion', theme = '') {
    const resolved = angle === 'auto_rotate' ? ROTATE_ANGLES[itemIndex % ROTATE_ANGLES.length] : angle;
    const itemDesc = label ? `produk "${label}"` : 'produk referensi yang saya lampirkan';
    const themeNote = theme ? ` dengan nuansa "${theme}"` : '';

    const templates = {
      mirror_selfie: `Berdasarkan foto referensi ${itemDesc} yang saya lampirkan, buatkan 1 foto REALISTIS mirror selfie di kamar tidur minimalis Indonesia${themeNote} (dinding krem polos, lantai kayu hangat, jendela dengan tirai putih tipis terkena sinar matahari pagi). Model mengenakan ${itemDesc} yang SANGAT MIRIP motif, warna, potongan, dan detail aslinya. WAJIB: wajah model TIDAK BOLEH terlihat sama sekali — seluruh wajah tertutup penuh oleh HP SILVER iPhone 17 Pro Max dengan softcase putih/bening MagSafe (cincin putih di tengah belakang). Pose santai natural berdiri depan cermin, rasio vertikal 4:5, foto seperti hasil kamera HP asli, tanpa teks, tanpa watermark.`,
      product_focus: `Berdasarkan foto referensi ${itemDesc} yang saya lampirkan, buatkan 1 foto REALISTIS yang HANYA FOKUS pada produk (TANPA model/manusia)${themeNote}. Pertahankan 100% warna, motif, tekstur bahan, dan detail produk aslinya. Pencahayaan natural siang hari lembut, latar belakang bersih estetik khas rumah minimalis Indonesia, komposisi tajam ala katalog editorial, rasio vertikal 4:5, tanpa teks, tanpa watermark, tanpa logo tambahan.`,
      flatlay_sofa: `Berdasarkan foto referensi ${itemDesc} yang saya lampirkan, buatkan 1 foto flat-lay estetik di atas sofa kain krem/beige bertekstur lembut dengan bantal cokelat muda di dekat jendela ber-tirai putih tipis${themeNote}. Letakkan ${itemDesc} (SANGAT MIRIP warna, motif, dan detail aslinya) secara rapi & natural — tanpa model/wajah. Pencahayaan natural hangat siang hari, rasio vertikal 4:5, foto seperti hasil kamera HP asli, tanpa teks, tanpa watermark.`,
      topdown_pov: `Berdasarkan foto referensi ${itemDesc} yang saya lampirkan, buatkan 1 foto POV / angle dari atas menunduk ke bawah${themeNote} yang menampilkan ${itemDesc} yang sedang dipakai atau ditata di atas lantai kayu/karpet netral hangat. WAJIB: TANPA memperlihatkan wajah sama sekali (hanya dari bahu/dada ke bawah atau sudut pandang mata sendiri). Pertahankan 100% warna, motif, dan detail produk aslinya. Pencahayaan natural siang hari, rasio vertikal 4:5, tanpa teks, tanpa watermark.`,
      headless_detail: `Berdasarkan foto referensi ${itemDesc} yang saya lampirkan, buatkan 1 foto close-up crop dari leher ke bawah (atau tampak samping/belakang) di dalam ruangan minimalis terang${themeNote}. WAJIB: wajah model TIDAK BOLEH terlihat sama sekali (crop di bawah dagu atau menghadap ke samping/bawah). Fokus menonjolkan potongan, bahan, dan detail ${itemDesc} agar sangat mirip produk asli. Pencahayaan natural siang hari, rasio vertikal 4:5, tanpa teks, tanpa watermark.`,
    };

    return templates[resolved] || templates[preset === 'furniture' ? 'product_focus' : 'mirror_selfie'];
  }

  function buildBundleCoverInstruction(preset, theme) {
    return buildAngleImageInstruction(preset === 'furniture' ? 'product_focus' : 'flatlay_sofa', 0, '', preset, theme);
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
    const {
      preset = 'custom',
      hookAngle = 'auto',
      imageAngle = 'auto_rotate',
      theme = '',
      items = [],
      referenceImages = [],
      selectors,
      timeouts,
    } = msg;
    const inputEl = await waitForElement(selectors.input, 20000);
    const prevCount = queryAll(selectors.responseContainer).length;
    const warnings = [];

    // 1) Generate hook, title, topic_tag & concise labels.
    await setInputText(inputEl, buildBundlePrompt(preset, theme, items, hookAngle));
    await sleep(400);
    await waitAndClickSend(inputEl, selectors);

    let parsed = null;
    try {
      const rawText = await waitForGeneration(selectors, prevCount, timeouts, { requireJson: true });
      parsed = parseBundleJson(rawText);
    } catch (err) {
      warnings.push(`Hook Gemini fallback dipakai: ${err?.message || err}`);
    }

    // 2) Generate 1 AI image PER Shopee link (all placed into Node 1 carousel!).
    // Each slot attaches its own Shopee reference photo so the generated output matches the real product.
    const images = [];
    const maxAiPerBundle = Math.min(items.length, 6);
    for (let i = 0; i < maxAiPerBundle; i++) {
      const ref = referenceImages[i];
      const itemLabel = items[i]?.label || items[i]?.title || `Item ${i + 1}`;
      try {
        const imgInput = await waitForElement(selectors.input, 10000);
        if (ref?.dataUrl) {
          const attached = await attachReferenceImage(imgInput, ref);
          if (!attached) warnings.push(`Foto referensi item ${i + 1} gagal dilampirkan.`);
          await sleep(300);
        }
        const existingSrcs = new Set(collectLargeImages(document, 300).keys());
        const prevImgCount = queryAll(selectors.responseContainer).length;
        const anglePrompt = buildAngleImageInstruction(imageAngle, i, itemLabel, preset, theme);

        await setInputText(imgInput, anglePrompt);
        await sleep(400);
        await waitAndClickSend(imgInput, selectors);

        const generatedImg = await waitForGeneratedImage(selectors, prevImgCount, existingSrcs, 140000);
        await sleep(600);
        const extracted = await extractImagePayload(generatedImg);
        images.push({ ...extracted, itemIndex: i });
      } catch (err) {
        warnings.push(`Gambar AI item ${i + 1} dilewati: ${err?.message || err}`);
      }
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
