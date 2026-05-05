# AI Page Summarizer (Chrome Extension + hosted proxy)

Manifest V3 extension that extracts readable text from the active tab, sends it to a **Node.js proxy** (API keys live on the server), and shows a structured summary in the popup. **OpenAI** is called first; if that fails, **Gemini** is used automatically.

The proxy is designed to run on **Vercel** so keys stay in environment variables and never ship with the extension. Local development with `npm run dev` is still supported.

This project is meant for **local / developer installation** (Load unpacked), not the Chrome Web Store.

## Architecture

```mermaid
flowchart LR
  User["User opens popup"] --> Popup["popup.html"]
  Popup -->|"runtime.sendMessage"| BG["service-worker.js"]
  BG -->|"tabs.sendMessage"| CS["content-script.js + Readability"]
  CS -->|"plain text"| BG
  BG -->|"chrome.storage.local"| Cache[("Cached summaries")]
  BG -->|"POST /api/summarize"| Proxy["Express on Vercel"]
  Proxy -->|"primary"| OpenAI["OpenAI API"]
  Proxy -->|"fallback"| Gemini["Gemini API"]
  Proxy -->|"JSON summary"| BG
  BG --> Popup
```

## Repository layout

- `extension/` — Chrome extension (popup, service worker, content scripts, vendored Mozilla Readability).
- `proxy-server/` — Express app; deploy this folder to Vercel, or run locally with `.env`.

## Setup

### 1. Deploy the proxy to Vercel

1. Create a project on [Vercel](https://vercel.com) and set the **root directory** to `proxy-server` (or deploy from that folder only).
2. In **Settings → Environment Variables**, add (for Production, and Preview if you like):
   - `OPENAI_API_KEY` — your OpenAI key
   - `GEMINI_API_KEY` — your Gemini key (fallback)
   - `NODE_ENV` = `production` (optional; Vercel often sets this)
3. Deploy. Note your app URL, e.g. `https://your-app.vercel.app`.
4. Optional: set `ALLOWED_ORIGINS` to a comma-separated list of exact `chrome-extension://<id>` values to restrict CORS in production. If left empty, any `chrome-extension://` origin is allowed (convenient for development; tighten for a published extension).

Confirm `https://your-app.vercel.app/health` returns `{"ok":true,...}`.

### 2. Point the extension at your deployment

Edit `extension/background/config.js` and set `PROXY_SUMMARIZE_URL` to:

`https://your-app.vercel.app/api/summarize`

If you use a **custom domain** on Vercel, add its host to `host_permissions` in `extension/manifest.json` (in addition to or instead of `https://*.vercel.app/*`).

### 3. Load the extension

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → select the `extension/` folder inside this repo

### Local proxy (optional)

```bash
cd proxy-server
npm install
copy .env.example .env
# Edit .env: add OPENAI_API_KEY and/or GEMINI_API_KEY
npm run dev
```

Set `PROXY_SUMMARIZE_URL` in `extension/background/config.js` to `http://localhost:3000/api/summarize` and add `http://localhost:3000/*` to `host_permissions` in the manifest for local testing.

## Usage

1. Open a normal article page (`https://…`).
2. Click the extension icon.
3. Choose **Detailed** or **Short**, optionally enable **Highlight key sentences on page**.
4. Click **Summarize Page**.

**Reset** clears the visible summary, removes highlights, and deletes cached summaries for that URL.

## AI integration

- The extension **never** contains API keys. It only calls the URL in `extension/background/config.js`.
- The proxy calls **OpenAI** (`gpt-4o-mini`, JSON mode) first, then **Gemini** (`gemini-2.5-flash`) if OpenAI errors.
- Summaries are cached in `chrome.storage.local` for **24 hours** per URL + mode.

## Security decisions

- Secrets live in Vercel environment variables (or in `proxy-server/.env` for local use only; gitignored). Use `proxy-server/.env.example` as a template.
- The service worker validates `sender.id === chrome.runtime.id` for runtime messages.
- The popup renders model text with `textContent` / DOM APIs — not `innerHTML` for model output.
- Extracted page text is capped before the API call (see `MAX_CONTENT_CHARS` in `extension/background/service-worker.js`).
- Extension `host_permissions` are limited to `https://*.vercel.app/*` by default (adjust for a custom API domain).

## Trade-offs

- A public summarization URL can be abused for cost; the proxy uses rate limits per IP. For stronger control, add authentication or stricter CORS via `ALLOWED_ORIGINS`.
- Highlighting is **best-effort** (substring / regex match in text nodes); complex layouts may not match every bullet.
- Very short pages fail validation (proxy requires at least **200** characters of content).

## Smoke tests

- [ ] `GET /health` on the deployed host returns `ok`.
- [ ] Extension loads without errors in `chrome://extensions`.
- [ ] Wikipedia (or similar) article summarizes successfully.
- [ ] Second click on the same URL shows **cached** (if within TTL).
- [ ] Invalid OpenAI key + valid Gemini key still returns a summary (via **gemini**).

## Updating icons

Regenerate placeholder PNGs:

```bash
node extension/icons/generate-icons.cjs
```

## SUMMARY

I built this extension to work with both a hosted server and a local server because the OpenAI and Gemini APIs have usage limits.

The default hosted API may get exhausted. To continue using the extension, you can run the backend locally and provide your own API keys.

### Run Locally

```bash
npm run dev

Then open:

background/config.js

Update the PROXY_SUMMARIZE_URL to:

http://localhost:3000/api/summarize
```
