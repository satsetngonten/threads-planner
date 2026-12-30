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
    const lang = account?.language || 'id';
    const niche = account?.niche || 'General';
    const handle = account?.handle || '';

    const monetizationRules = {
      SHOPEE_ID: [
        'Monetization: Shopee Affiliate Indonesia (SHOPEE_ID).',
        'Style: conversational Indonesian Threads tone ("racun Shopee", honest review, relatable hook, concise bullet points).',
        'Put NO external links in Node 1 (Root Post). Place Shopee affiliate links or placeholders like https://s.shopee.co.id/PLACEHOLDER in Reply nodes (Node 2..N).',
        'Suggest realistic Indonesian lifestyle/product photography prompts in image_prompts (optional 1-2 per key node).',
      ],
      AMAZON_GLOBAL: [
        'Monetization: Amazon Associates Global (AMAZON_GLOBAL).',
        'Style: crisp, trustworthy, value-first Threads tone matching the account language.',
        'Put NO external links in Node 1 (Root Post). Place Amazon short links or placeholders like https://amzn.to/PLACEHOLDER in Reply nodes.',
        'CRITICAL: Do NOT rely on Amazon product photos. Write rich, photorealistic editorial scene prompts for Google Flow AI in image_prompts (e.g. desk setup, lifestyle usage, studio flat-lay without brand logos or watermarks).',
        'Do NOT include #ad or Amazon Associate disclosure text — the publisher appends disclosure automatically.',
      ],
      DIGITAL_PRODUCT: [
        'Monetization: Digital Product (DIGITAL_PRODUCT — templates, ebooks, courses, Notion kits).',
        'Style: educational, problem-agitate-solve storytelling with concrete takeaways before soft CTA in the final reply.',
        'Put NO external links in Node 1 (Root Post). Put the product landing link placeholder only in the final reply node.',
        'Write clean UI mockup / minimalist aesthetic workspace prompts for image_prompts.',
      ],
    };

    const existingNodes = (() => {
      try {
        const parsed = typeof project?.thread_nodes_json === 'string'
          ? JSON.parse(project.thread_nodes_json)
          : project?.thread_nodes_json;
        if (Array.isArray(parsed)) {
          return parsed.map((n) => n?.text || '').filter(Boolean).join('\n---\n');
        }
      } catch {
        /* ignore */
      }
      return '';
    })();

    return [
      'You are an expert Threads growth & affiliate copywriter.',
      `Account: @${handle} | Niche: ${niche} | Language: ${lang}`,
      ...(monetizationRules[mon] || monetizationRules.SHOPEE_ID),
      project?.title ? `Working Title / Topic Brief: ${project.title}` : '',
      project?.topic_tag ? `Preferred Topic Tag: ${project.topic_tag}` : '',
      existingNodes ? `Existing notes/draft to refine or expand:\n${existingNodes}` : '',
      '',
      'STRICT TECHNICAL CONSTRAINTS:',
      '1. Output ONLY a single valid JSON object inside a ```json code block — no intro, no outro, no commentary.',
      '2. Schema:',
      '{',
      '  "title": "string (short internal project title)",',
      '  "topic_tag": "string (1-50 chars, NO period \".\" and NO ampersand \"&\")",',
      '  "nodes": [',
      '    {',
      '      "step": 1,',
      '      "text": "string (MAX 480 UTF-8 bytes, MAX 5 unique URLs; NO URLs in step 1)",',
      '      "image_prompts": ["detailed English prompt for Google Flow AI image generation (0-2 items per node, max 4 total across thread)"]',
      '    }',
      '  ]',
      '}',
      '3. Every node.text MUST be <= 480 UTF-8 bytes (strictly under 500 bytes including emojis) and contain at most 5 unique https:// URLs.',
      '4. Create 3 to 5 nodes: Node 1 = strong scroll-stopping hook (zero links); Node 2..N = value + structured recommendations + soft CTA.',
      '5. Write all thread copy in language "' + lang + '", and write all image_prompts in clear English.',
    ]
      .filter(Boolean)
      .join('\n');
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
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    selection.removeAllRanges();
    selection.addRange(range);
    try {
      document.execCommand('delete', false);
      const inserted = document.execCommand('insertText', false, text);
      if (!inserted || !el.textContent?.trim()) {
        el.textContent = text;
      }
    } catch {
      el.textContent = text;
    }
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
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

    const sendBtn = queryFirst(selectors.sendButton);
    if (sendBtn && !sendBtn.disabled && sendBtn.getAttribute('aria-disabled') !== 'true') {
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
