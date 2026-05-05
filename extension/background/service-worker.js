/**
 * MV3 service worker: cache, extract content via content script, call hosted proxy.
 */

import { PROXY_SUMMARIZE_URL } from "./config.js";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CONTENT_CHARS = 12_000;
const MIN_CONTENT_CHARS = 200;
const FETCH_TIMEOUT_MS = 30_000;

const MESSAGE = {
  SUMMARIZE: "SUMMARIZE",
  CLEAR_CACHE: "CLEAR_CACHE",
  EXTRACT_CONTENT: "EXTRACT_CONTENT",
};

chrome.runtime.onInstalled.addListener((details) => {
  console.log(
    "[AI Page Summarizer] installed",
    chrome.runtime.getManifest().version,
    details.reason,
  );
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== "object" || typeof message.type !== "string") {
    return false;
  }

  if (sender.id && sender.id !== chrome.runtime.id) {
    sendResponse({ ok: false, error: "Unauthorized message source." });
    return false;
  }

  if (message.type === MESSAGE.SUMMARIZE) {
    handleSummarize(message)
      .then(sendResponse)
      .catch((err) => {
        sendResponse({ ok: false, error: humanError(err) });
      });
    return true;
  }

  if (message.type === MESSAGE.CLEAR_CACHE) {
    handleClearCache(message)
      .then(sendResponse)
      .catch((err) => {
        sendResponse({ ok: false, error: humanError(err) });
      });
    return true;
  }

  return false;
});

async function handleSummarize(msg) {
  const { url, title = "", mode = "bullets" } = msg;
  if (!url || typeof url !== "string") {
    return { ok: false, error: "Missing page URL." };
  }
  if (mode !== "bullets" && mode !== "short") {
    return { ok: false, error: "Invalid summary mode." };
  }

  const cacheKey = `summary:${await sha1Hex(`${url}|${mode}`)}`;
  const stored = await chrome.storage.local.get(cacheKey);
  const entry = stored[cacheKey];
  if (entry && typeof entry.savedAt === "number" && Date.now() - entry.savedAt < CACHE_TTL_MS) {
    const s = entry.summary || {};
    return {
      ok: true,
      cached: true,
      provider: entry.provider || "cache",
      bullets: s.bullets || [],
      insights: s.insights || [],
      readingTimeMin: s.readingTimeMin,
      wordCount: s.wordCount,
    };
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    return { ok: false, error: "No active tab found." };
  }

  let extracted;
  try {
    extracted = await chrome.tabs.sendMessage(tab.id, { type: MESSAGE.EXTRACT_CONTENT });
  } catch {
    return {
      ok: false,
      error:
        "Could not read this page. Try a normal article tab (not chrome:// or the Web Store).",
    };
  }

  if (!extracted || extracted.ok === false) {
    return {
      ok: false,
      error: extracted?.error || "Failed to extract readable content from this page.",
    };
  }

  let text = typeof extracted.textContent === "string" ? extracted.textContent : "";
  text = text.trim();
  if (text.length < MIN_CONTENT_CHARS) {
    return {
      ok: false,
      error:
        "Not enough text on this page to summarize (need at least 200 characters of content).",
    };
  }
  if (text.length > MAX_CONTENT_CHARS) {
    text = text.slice(0, MAX_CONTENT_CHARS);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  let res;
  try {
    res = await fetch(PROXY_SUMMARIZE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url,
        title: typeof title === "string" ? title.slice(0, 300) : "",
        content: text,
        mode,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeoutId);
    if (err?.name === "AbortError") {
      return {
        ok: false,
        error: "Request timed out. Check your network or try again later.",
      };
    }
    return {
      ok: false,
      error:
        "Cannot reach the summarization service. Check extension config (PROXY_SUMMARIZE_URL) and your connection.",
    };
  } finally {
    clearTimeout(timeoutId);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    const errMsg =
      typeof data.error === "string"
        ? data.error
        : `Summarization failed (${res.status}). Check proxy logs and API keys.`;
    return { ok: false, error: errMsg };
  }

  const summary = data.summary;
  if (!summary || !Array.isArray(summary.bullets)) {
    return { ok: false, error: "Invalid response from summarization server." };
  }

  const provider = typeof data.provider === "string" ? data.provider : "unknown";

  await chrome.storage.local.set({
    [cacheKey]: {
      savedAt: Date.now(),
      url,
      mode,
      provider,
      summary: {
        bullets: summary.bullets,
        insights: Array.isArray(summary.insights) ? summary.insights : [],
        readingTimeMin: summary.readingTimeMin,
        wordCount: summary.wordCount,
      },
    },
  });

  return {
    ok: true,
    cached: false,
    provider,
    bullets: summary.bullets,
    insights: Array.isArray(summary.insights) ? summary.insights : [],
    readingTimeMin: summary.readingTimeMin,
    wordCount: summary.wordCount,
  };
}

async function handleClearCache(msg) {
  const url = msg.url;
  if (!url || typeof url !== "string") {
    return { ok: false, error: "Missing URL for cache clear." };
  }
  const all = await chrome.storage.local.get(null);
  const keysToRemove = [];
  for (const [key, value] of Object.entries(all)) {
    if (key.startsWith("summary:") && value && value.url === url) {
      keysToRemove.push(key);
    }
  }
  if (keysToRemove.length) {
    await chrome.storage.local.remove(keysToRemove);
  }
  return { ok: true };
}

async function sha1Hex(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-1", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function humanError(err) {
  if (err instanceof Error) return err.message || "Unexpected error.";
  return String(err || "Unexpected error.");
}
