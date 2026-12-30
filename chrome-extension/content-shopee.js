/* Threads Planner Bridge — Shopee product extractor.
 * Injected on demand by background.js on https://shopee.co.id/*
 */
(() => {
  if (window.__tpShopeeLoaded) return;
  window.__tpShopeeLoaded = true;

  const cleanText = (s = '') => String(s).replace(/\s+/g, ' ').trim();

  function metaContent(selector) {
    const el = document.querySelector(selector);
    return el ? cleanText(el.getAttribute('content') || '') : '';
  }

  function stripShopeeThumb(url = '') {
    return url ? url.replace(/_tn(?=($|[?.#]))/, '') : '';
  }

  function cleanShopeeTitle(raw = '') {
    return cleanText(raw)
      .replace(/^Jual\s+/i, '')
      .replace(/\s*\|\s*Shopee Indonesia.*$/i, '')
      .replace(/\s*-\s*Shopee Indonesia.*$/i, '')
      .trim()
      .slice(0, 180);
  }

  function isGenericShopeeSeo(txt = '') {
    return /gratis ongkir|promo cod|cek review produk terlengkap|terbaru harga murah di shopee/i.test(txt);
  }

  function extractTitle() {
    const candidates = [
      document.querySelector('h1')?.innerText,
      document.querySelector('[data-sqe="name"]')?.innerText,
      metaContent('meta[property="og:title"]'),
      document.title,
    ];
    for (const c of candidates) {
      const t = cleanShopeeTitle(c);
      if (t && t.length > 3 && !/^shopee/i.test(t)) return t;
    }
    return '';
  }

  function extractPrice() {
    const priceRe = /Rp\s?[\d.]{3,}(?:\s?-\s?Rp\s?[\d.]{3,})?/;
    const nodes = document.querySelectorAll('div, span');
    for (const el of nodes) {
      if (el.children.length > 0) continue;
      const txt = cleanText(el.textContent || '');
      if (txt.length > 35) continue;
      if (priceRe.test(txt)) {
        const match = txt.match(priceRe);
        if (match) return match[0];
      }
    }
    return '';
  }

  function extractRatingAndSold() {
    let rating = '';
    let sold = '';
    const bodyText = document.body?.innerText || '';
    const soldMatch = bodyText.match(/([\d.,]+(?:RB|rb|K|k|\+)?)\s*Terjual/i);
    if (soldMatch) sold = cleanText(soldMatch[0]);

    const ratingEl = document.querySelector('[aria-label*="bintang" i], [aria-label*="star" i]');
    if (ratingEl) {
      const m = (ratingEl.getAttribute('aria-label') || '').match(/\d[.,]\d/);
      if (m) rating = m[0];
    }
    if (!rating) {
      const m = bodyText.match(/\b([345][.,]\d)\s*(?:\/\s*5)?\s*(?:\n|\s)*[\d.,]+\s*Penilaian/i);
      if (m) rating = m[1];
    }
    return { rating, sold };
  }

  function extractDescription() {
    const headings = [...document.querySelectorAll('h2, h3, div')].filter((el) =>
      /^deskripsi produk$/i.test(cleanText(el.textContent || '')),
    );
    for (const h of headings) {
      const next = h.nextElementSibling;
      const txt = cleanText(next?.innerText || '');
      if (txt.length > 20 && !isGenericShopeeSeo(txt)) return txt.slice(0, 400);
    }
    const metaDesc = metaContent('meta[name="description"]') || metaContent('meta[property="og:description"]');
    if (metaDesc && metaDesc.length > 30 && !isGenericShopeeSeo(metaDesc)) return metaDesc.slice(0, 400);
    return '';
  }

  function extractImage(clickedUrl) {
    if (clickedUrl && /^https?:\/\//.test(clickedUrl)) return stripShopeeThumb(clickedUrl);
    const ogImg = metaContent('meta[property="og:image"]');
    if (ogImg) return stripShopeeThumb(ogImg);
    const imgs = [...document.querySelectorAll('img')].filter(
      (img) => img.naturalWidth >= 300 && img.naturalHeight >= 300 && /^https?:\/\//.test(img.src),
    );
    return imgs[0] ? stripShopeeThumb(imgs[0].src) : '';
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== 'TP_SHOPEE_EXTRACT') return false;
    try {
      const { rating, sold } = extractRatingAndSold();
      const urlObj = new URL(location.href);
      const cleanUrl = `${urlObj.origin}${urlObj.pathname}`;
      sendResponse({
        ok: true,
        product: {
          title: extractTitle(),
          price: extractPrice(),
          rating,
          sold,
          description: extractDescription(),
          url: cleanUrl,
          image_url: extractImage(msg.srcUrl),
        },
      });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
    return false;
  });
})();
