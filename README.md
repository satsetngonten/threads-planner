# Threads Affiliate Engine

Production-ready monorepo containing two modules:

1. **`./dashboard/` — Threads Planner**: Vite + React + Tailwind CSS + Lucide + Recharts static SPA (zero-cost Cloudflare Pages deployment).
2. **`./chrome-extension/` — Threads Planner Bridge**: Chrome Extension (Manifest V3, unpacked local load) connecting the Dashboard to Gemini Web (`gemini.google.com`), Google Flow (`labs.google`), Shopee image clipping (`shopee.co.id`), and the Cloudflare R2 Upload Worker.

> **Security:** Zero API keys or secrets are hardcoded anywhere in source code. All credentials are stored locally in browser `localStorage` (Dashboard) and `chrome.storage.local` (Extension).

---

## 1. Local Development (`./dashboard/`)

```bash
cd dashboard
npm install
npm run dev
```

The dev server runs on **`http://localhost:5173`** (pinned to match `externally_connectable` in `chrome-extension/manifest.json`).

---

## 2. Deploy Dashboard to Cloudflare Pages

1. Push this repository to GitHub/GitLab (or upload directly via Wrangler).
2. In Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Configure build settings:
   - **Root directory:** `dashboard`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Node version:** `20` (also specified in `dashboard/.nvmrc`)
4. Deploy. Static security & cache headers are included in `dashboard/public/_headers`.
5. Open the deployed `https://<your-project>.pages.dev` URL, click **Settings** (gear icon), enter:
   - `GAS Web App URL` (your Google Apps Script `/exec` URL)
   - `API_SECRET_KEY`
   - `R2 Upload URL` (default: `https://threads-r2-uploader.satset-ngonten.workers.dev`)
   - `UPLOAD_API_KEY`
   - `Extension ID` (optional, see step 3)
6. Click **Test Connection** to verify live account & project counts, or toggle **Demo Mode** to explore with realistic mock data.

---

## 3. Load Chrome Extension (`./chrome-extension/`)

1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `chrome-extension/` directory.
4. Click the **Threads Planner Bridge** extension icon in the toolbar (pin it for quick access):
   - Copy the **Extension ID** using the 1-click **Copy** button.
   - Fill in `R2 Upload URL`, `UPLOAD_API_KEY`, and your default `account_id` (used for Shopee right-click clipping), then click **Simpan Konfigurasi**.
5. Paste the copied **Extension ID** into **Threads Planner → Settings → Extension ID** and click **Tes Extension**.

### Extension Workflows
- **Generate via Extension**: In `Projek & Builder`, click **Generate via Extension**. The bridge opens/focuses `gemini.google.com` to generate strict JSON nodes tailored to the account's `monetization_type`, sends `image_prompts` to Google Flow (`labs.google`), uploads generated images to Cloudflare R2, and populates the composer with real `media_urls`.
- **Shopee R2 Clip**: On `shopee.co.id`, right-click any product image → **Clip Image ke Threads Planner R2**. The full-resolution image is uploaded directly to R2, copied to your clipboard, and saved in the popup's clip history.
- **Updating DOM Selectors**: If Gemini Web or Google Flow changes its DOM, patch `chrome-extension/selectors.json` and click **Reload** on `chrome://extensions`.
