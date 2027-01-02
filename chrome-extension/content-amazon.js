/* Threads Planner Bridge — Amazon product extractor (TEXT-ONLY).
 * Strict Amazon Associates guardrail: extracts ONLY title, price, rating,
 * review count, feature bullets, ASIN, and clean product URL.
 * NEVER extracts or re-hosts Amazon product images.
 */
(() => {
  if (window.__tpAmazonLoaded) return;
  window.__tpAmazonLoaded = true;

  const cleanText = (s = '') => String(s).replace(/\s+/g, ' ').trim();

  function extractAsin() {
    const patterns = [
      /\/dp\/([A-Z0-9]{10})(?:[/?#]|$)/i,
      /\/gp\/product\/([A-Z0-9]{10})(?:[/?#]|$)/i,
      /\/product\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    ];
    for (const re of patterns) {
      const m = location.href.match(re);
      if (m) return m[1].toUpperCase();
    }
    const asinInput = document.querySelector('input#ASIN, input[name="ASIN"]');
    if (asinInput?.value) return cleanText(asinInput.value).toUpperCase();
    return '';
  }

  function extractTitle() {
    const candidates = [
      document.querySelector('#productTitle')?.innerText,
      document.querySelector('#title')?.innerText,
      document.querySelector('h1')?.innerText,
      document.title.replace(/\s*:\s*Amazon\..*$/i, '').replace(/^Amazon\.[^:]+:\s*/i, ''),
    ];
    for (const c of candidates) {
      const t = cleanText(c);
      if (t && t.length > 3) return t.slice(0, 200);
    }
    return '';
  }

  function extractPrice() {
    const selectors = [
      '#corePrice_feature_div .a-price .a-offscreen',
      '#corePriceDisplay_desktop_feature_div .a-price .a-offscreen',
      '.priceToPay .a-offscreen',
      '#priceblock_ourprice',
      '#priceblock_dealprice',
      '.a-price .a-offscreen',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const txt = cleanText(el?.textContent || '');
      if (txt && txt.length <= 24) return txt;
    }
    return '';
  }

  function extractRatingAndReviews() {
    let rating = '';
    let reviews = '';
    const ratingEl = document.querySelector('#acrPopover .a-icon-alt, [data-hook="rating-out-of-text"], i.a-icon-star span.a-icon-alt');
    if (ratingEl) {
      const m = cleanText(ratingEl.textContent || '').match(/(\d+(?:[.,]\d+)?)/);
      if (m) rating = `${m[1]}/5`;
    }
    const reviewEl = document.querySelector('#acrCustomerReviewText, [data-hook="total-review-count"]');
    if (reviewEl) {
      reviews = cleanText(reviewEl.textContent || '');
    }
    return { rating, reviews };
  }

  function extractBullets() {
    const nodes = [...document.querySelectorAll('#feature-bullets ul li span.a-list-item, #feature-bullets li')];
    const items = [];
    for (const el of nodes) {
      const txt = cleanText(el.innerText || el.textContent || '');
      if (!txt || txt.length < 10) continue;
      if (/make sure this fits|enter your model number/i.test(txt)) continue;
      if (!items.includes(txt)) items.push(txt.slice(0, 140));
      if (items.length >= 4) break;
    }
    return items;
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== 'TP_AMAZON_EXTRACT') return false;
    try {
      const asin = extractAsin();
      const urlObj = new URL(location.href);
      const cleanUrl = asin ? `${urlObj.origin}/dp/${asin}` : `${urlObj.origin}${urlObj.pathname}`;
      const { rating, reviews } = extractRatingAndReviews();
      const bullets = extractBullets();

      sendResponse({
        ok: true,
        product: {
          source: 'AMAZON_GLOBAL',
          asin,
          title: extractTitle(),
          price: extractPrice(),
          rating,
          reviews,
          description: bullets.join(' • ').slice(0, 500),
          bullets,
          url: cleanUrl,
          // Strictly empty: never capture or re-host Amazon product images.
          image_url: '',
        },
      });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
    return false;
  });
})();
