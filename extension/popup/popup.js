import { MESSAGE_TYPES } from "../lib/messaging.js";
import { appendBullets, summaryToPlainText, toSafeText } from "../lib/sanitize.js";

const els = {
  pageTitle: document.getElementById("pageTitle"),
  summarizeBtn: document.getElementById("summarizeBtn"),
  resetBtn: document.getElementById("resetBtn"),
  modeToggle: document.getElementById("modeToggle"),
  highlightToggle: document.getElementById("highlightToggle"),
  status: document.getElementById("status"),
  summary: document.getElementById("summary"),
  bullets: document.getElementById("bullets"),
  insights: document.getElementById("insights"),
  providerBadge: document.getElementById("providerBadge"),
  cachedBadge: document.getElementById("cachedBadge"),
  wordCount: document.getElementById("wordCount"),
  readingTime: document.getElementById("readingTime"),
  copyBtn: document.getElementById("copyBtn"),
};

let activeTab = null;
let lastSummary = null;

async function init() {
  // Load persisted user prefs.
  try {
    const prefs = await chrome.storage.sync.get({ mode: "bullets", highlight: false });
    if (prefs.mode === "short" || prefs.mode === "bullets") {
      els.modeToggle.value = prefs.mode;
    }
    els.highlightToggle.checked = Boolean(prefs.highlight);
  } catch {
    /* storage may be unavailable in some test contexts; ignore */
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tab || null;
    if (tab?.title) {
      els.pageTitle.textContent = toSafeText(tab.title);
      els.pageTitle.title = tab.title;
    } else {
      els.pageTitle.textContent = "(no active tab)";
    }
    if (!isSummarizable(tab?.url)) {
      els.summarizeBtn.disabled = true;
      setStatus("info", "This page can't be summarized (browser internal page).");
    }
  } catch (e) {
    setStatus("error", "Could not access the active tab.");
  }

  els.summarizeBtn.addEventListener("click", onSummarize);
  els.resetBtn.addEventListener("click", onReset);
  els.copyBtn.addEventListener("click", onCopy);
  els.modeToggle.addEventListener("change", onModeChange);
  els.highlightToggle.addEventListener("change", onHighlightToggleChange);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") clearStatus();
  });
}

function isSummarizable(url) {
  if (!url) return false;
  return /^https?:\/\//i.test(url) || /^file:\/\//i.test(url);
}

function setStatus(state, text) {
  els.status.dataset.state = state;
  // Build content safely.
  els.status.replaceChildren();
  if (state === "loading") {
    const spinner = document.createElement("span");
    spinner.className = "spinner";
    spinner.setAttribute("aria-hidden", "true");
    els.status.appendChild(spinner);
  }
  const span = document.createElement("span");
  span.textContent = toSafeText(text);
  els.status.appendChild(span);
}

function clearStatus() {
  delete els.status.dataset.state;
  els.status.replaceChildren();
}

async function onSummarize() {
  if (!activeTab) return;
  els.summarizeBtn.disabled = true;
  els.resetBtn.disabled = true;
  els.summary.hidden = true;
  setStatus("loading", "Reading the page and summarizing\u2026");

  const mode = els.modeToggle.value === "short" ? "short" : "bullets";
  const message = {
    type: MESSAGE_TYPES.SUMMARIZE,
    url: activeTab.url,
    title: activeTab.title || "",
    mode,
  };

  try {
    const response = await chrome.runtime.sendMessage(message);
    if (!response || response.ok === false) {
      const err = response?.error || "Unknown error";
      setStatus("error", err);
      return;
    }

    renderSummary(response);
    clearStatus();

    // Optional in-page highlighting.
    if (els.highlightToggle.checked && Array.isArray(response.bullets)) {
      try {
        await chrome.tabs.sendMessage(activeTab.id, {
          type: MESSAGE_TYPES.HIGHLIGHT,
          sentences: response.bullets,
        });
      } catch {
        /* highlighting is best-effort; ignore failures */
      }
    }
  } catch (e) {
    setStatus("error", `Could not reach the extension background. ${String(e.message || e)}`);
  } finally {
    els.summarizeBtn.disabled = false;
    els.resetBtn.disabled = false;
  }
}

function renderSummary(payload) {
  const { provider, cached, bullets = [], insights = [], readingTimeMin, wordCount } = payload;
  lastSummary = { bullets, insights, readingTimeMin, wordCount };

  els.providerBadge.textContent = provider ? `via ${provider}` : "summary";
  els.cachedBadge.hidden = !cached;

  els.bullets.replaceChildren();
  appendBullets(els.bullets, bullets);

  els.insights.replaceChildren();
  appendBullets(els.insights, insights);

  els.wordCount.textContent = Number.isFinite(wordCount) ? `${wordCount} words` : "";
  els.readingTime.textContent = Number.isFinite(readingTimeMin)
    ? `${readingTimeMin} min read`
    : "";

  els.summary.hidden = false;
  els.summary.scrollTop = 0;
}

async function onReset() {
  els.summary.hidden = true;
  els.bullets.replaceChildren();
  els.insights.replaceChildren();
  lastSummary = null;
  clearStatus();

  try {
    if (activeTab?.url) {
      await chrome.runtime.sendMessage({
        type: MESSAGE_TYPES.CLEAR_CACHE,
        url: activeTab.url,
      });
    }
    if (activeTab?.id) {
      try {
        await chrome.tabs.sendMessage(activeTab.id, { type: MESSAGE_TYPES.UNHIGHLIGHT });
      } catch {
        /* tab may not have content script; ignore */
      }
    }
    setStatus("info", "Cleared. Click Summarize to start fresh.");
  } catch (e) {
    setStatus("error", `Reset failed: ${String(e.message || e)}`);
  }
}

async function onCopy() {
  if (!lastSummary) return;
  const text = summaryToPlainText(lastSummary);
  try {
    await navigator.clipboard.writeText(text);
    const orig = els.copyBtn.textContent;
    els.copyBtn.textContent = "Copied!";
    setTimeout(() => {
      els.copyBtn.textContent = orig;
    }, 1200);
  } catch {
    setStatus("error", "Could not access clipboard.");
  }
}

async function onModeChange() {
  try {
    await chrome.storage.sync.set({ mode: els.modeToggle.value });
  } catch {
    /* ignore */
  }
}

async function onHighlightToggleChange() {
  try {
    await chrome.storage.sync.set({ highlight: els.highlightToggle.checked });
  } catch {
    /* ignore */
  }
  if (!els.highlightToggle.checked && activeTab?.id) {
    try {
      await chrome.tabs.sendMessage(activeTab.id, { type: MESSAGE_TYPES.UNHIGHLIGHT });
    } catch {
      /* ignore */
    }
  }
}

document.addEventListener("DOMContentLoaded", init);
