# AI Page Summarizer — Proxy Server

A small Node.js + Express proxy that holds your **OpenAI** and **Gemini** API
keys so the Chrome extension never sees them. The extension calls
`POST …/api/summarize` on your deployed or local host; this server calls the AI
providers and returns a structured JSON summary.

OpenAI is tried first. If it fails for any reason (network error, 4xx/5xx, bad
JSON), Gemini is tried automatically as a fallback.

## Deploy on Vercel

1. Push this repo (or only the `proxy-server` folder) and create a Vercel project with **root directory** `proxy-server` if the repo contains other folders.
2. Add environment variables in the Vercel dashboard: `OPENAI_API_KEY`, `GEMINI_API_KEY` (optional `ALLOWED_ORIGINS`, `NODE_ENV`).
3. Deploy. The included `vercel.json` rewrites all routes to the Express app in `api/index.js`.
4. Set `PROXY_SUMMARIZE_URL` in `extension/background/config.js` to `https://<your-deployment>.vercel.app/api/summarize`.

Local testing: run `npx vercel dev` from `proxy-server` to emulate Vercel locally.

## Requirements

- Node.js **18 or newer** (the server uses the global `fetch` API)
- An OpenAI API key and/or a Gemini API key

## Setup

```bash
cd proxy-server
npm install
cp .env.example .env
# then edit .env and paste your real API keys
npm run dev
```

You should see:

```
============================================================
AI Page Summarizer proxy running on http://localhost:3000
  Environment   : development
  OpenAI key    : configured
  Gemini key    : configured
  CORS allowlist: (dev: chrome-extension://*, localhost)
============================================================
```

## Endpoints

### `GET /health`

Returns `{ ok: true, uptime: <seconds> }`. Useful for smoke-testing.

### `POST /api/summarize`

**Request body**

```json
{
  "url": "https://example.com/some-article",
  "title": "Article title",
  "content": "Plain-text article body, 200 - 20000 chars",
  "mode": "bullets"
}
```

`mode` is one of:

- `"bullets"` (default) — 5 to 7 bullet points
- `"short"` — exactly 3 bullets

**Successful response**

```json
{
  "ok": true,
  "provider": "openai",
  "summary": {
    "bullets": ["...", "..."],
    "insights": ["...", "...", "..."],
    "readingTimeMin": 6,
    "wordCount": 1320
  }
}
```

**Failure response (both providers down)**

```json
{ "ok": false, "error": "Both AI providers failed...", "providers": [...] }
```

## Security notes

- API keys are read from `.env` only and never logged.
- Request bodies are not logged. Only the URL host + path, provider used, and
  latency are logged.
- CORS allows any `chrome-extension://` origin in development. In production
  set `ALLOWED_ORIGINS=chrome-extension://<your-extension-id>` and
  `NODE_ENV=production` to enforce a strict allowlist.
- A rate limiter caps each IP to **30 requests / 5 minutes** on
  `/api/summarize`.
- Request bodies are capped at **1 MB**.
- `content` is validated to be 200 - 20 000 characters.

## Scripts

| Script | What it does |
| --- | --- |
| `npm start` | Run the server normally |
| `npm run dev` | Run with `node --watch` for auto-reload |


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