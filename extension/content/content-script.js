/* global Readability */
(function () {
  "use strict";

  const MESSAGE = {
    EXTRACT_CONTENT: "EXTRACT_CONTENT",
    HIGHLIGHT: "HIGHLIGHT",
    UNHIGHLIGHT: "UNHIGHLIGHT",
  };

  const MAX_CHARS = 16_000;
  const STYLE_ID = "aps-highlight-style";

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!sender || sender.id !== chrome.runtime.id) {
      return false;
    }

    if (message.type === MESSAGE.EXTRACT_CONTENT) {
      queueMicrotask(() => {
        try {
          sendResponse(extractReadableText());
        } catch (e) {
          sendResponse({ ok: false, error: String(e && e.message ? e.message : e) });
        }
      });
      return true;
    }

    if (message.type === MESSAGE.HIGHLIGHT) {
      queueMicrotask(() => {
        try {
          const sentences = Array.isArray(message.sentences) ? message.sentences : [];
          highlightSentences(sentences);
          sendResponse({ ok: true });
        } catch (e) {
          sendResponse({ ok: false, error: String(e && e.message ? e.message : e) });
        }
      });
      return true;
    }

    if (message.type === MESSAGE.UNHIGHLIGHT) {
      queueMicrotask(() => {
        try {
          unhighlight();
          sendResponse({ ok: true });
        } catch (e) {
          sendResponse({ ok: false, error: String(e && e.message ? e.message : e) });
        }
      });
      return true;
    }

    return false;
  });

  function extractReadableText() {
    try {
      const clone = document.cloneNode(true);
      if (typeof Readability === "function") {
        const reader = new Readability(clone, { charThreshold: 100 });
        const article = reader.parse();
        if (article && article.textContent && article.textContent.trim().length > 0) {
          const textContent = normalizeText(article.textContent);
          return {
            ok: true,
            title: article.title || document.title || "",
            byline: article.byline || "",
            excerpt: article.excerpt || "",
            content: article.content || "",
            textContent,
            length: textContent.length,
          };
        }
      }
    } catch {
      /* fall through to heuristic */
    }

    const textContent = heuristicMainText();
    return {
      ok: true,
      title: document.title || "",
      byline: "",
      excerpt: "",
      content: "",
      textContent,
      length: textContent.length,
    };
  }

  function heuristicMainText() {
    const candidates = [];
    const roots = document.querySelectorAll("article, main, [role='main'], body");
    const elements =
      roots.length > 0
        ? Array.from(roots)
        : [document.body, document.documentElement].filter(Boolean);
    elements.forEach((root) => {
      const clone = root.cloneNode(true);
      stripNoise(clone);
      const text = (clone.innerText || "").trim();
      if (!text) return;
      const words = text.split(/\s+/).filter(Boolean).length;
      const links = clone.querySelectorAll("a").length;
      const score = words - links * 3;
      candidates.push({ text, score });
    });

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    const raw = best ? best.text : "";
    return normalizeText(raw);
  }

  function stripNoise(root) {
    root
      .querySelectorAll(
        "script, style, noscript, svg, canvas, iframe, template, " +
          "nav, aside, footer, form, [aria-hidden='true']",
      )
      .forEach((el) => el.remove());
  }

  function normalizeText(text) {
    let t = String(text || "").replace(/\s+/g, " ").trim();
    if (t.length > MAX_CHARS) {
      t = t.slice(0, MAX_CHARS);
    }
    return t;
  }

  function injectHighlightStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent =
      "mark.aps-highlight{background-color:rgba(250,204,21,0.45);color:inherit;padding:0 2px;border-radius:2px;}" +
      "@media (prefers-color-scheme: dark){mark.aps-highlight{background-color:rgba(234,179,8,0.35);}}";
    (document.head || document.documentElement).appendChild(style);
  }

  function unhighlight() {
    document.querySelectorAll("mark.aps-highlight").forEach((mark) => {
      const parent = mark.parentNode;
      if (!parent) return;
      while (mark.firstChild) {
        parent.insertBefore(mark.firstChild, mark);
      }
      parent.removeChild(mark);
    });
    const style = document.getElementById(STYLE_ID);
    if (style) style.remove();
  }

  /**
   * Best-effort: find each sentence (or its first ~10 words) inside a single
   * text node and wrap with <mark>. Does not inject model HTML.
   */
  function highlightSentences(sentences) {
    unhighlight();
    injectHighlightStyle();

    for (const raw of sentences) {
      const sentence = String(raw || "").trim();
      if (sentence.length < 12) continue;

      const phrases = [];
      phrases.push(sentence);
      const words = sentence.split(/\s+/).filter(Boolean);
      if (words.length > 10) {
        phrases.push(words.slice(0, 10).join(" "));
      }
      if (words.length > 6) {
        phrases.push(words.slice(0, 6).join(" "));
      }

      let wrapped = false;
      for (const phrase of phrases) {
        if (tryWrapPhraseInDocument(phrase)) {
          wrapped = true;
          break;
        }
      }
      if (!wrapped) {
        /* skip — no safe single-node match */
      }
    }
  }

  function tryWrapPhraseInDocument(phrase) {
    const needle = phrase.trim();
    if (needle.length < 8) return false;

    const words = needle.split(/\s+/).filter(Boolean);
    if (words.length === 0) return false;

    const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const body = words.map(escapeRegExp).join("\\s+");
    let re;
    try {
      re = new RegExp(body, "i");
    } catch {
      return false;
    }

    const root = document.body || document.documentElement;
    if (!root) return false;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.textContent || !node.textContent.trim()) {
          return NodeFilter.FILTER_REJECT;
        }
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest("script, style, noscript, textarea, mark.aps-highlight")) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    let node;
    while ((node = walker.nextNode())) {
      const text = node.textContent;
      const m = text.match(re);
      if (m && m.index !== undefined) {
        wrapRange(node, m.index, m.index + m[0].length);
        return true;
      }
    }
    return false;
  }

  function wrapRange(textNode, start, end) {
    const range = document.createRange();
    range.setStart(textNode, start);
    range.setEnd(textNode, end);
    const mark = document.createElement("mark");
    mark.className = "aps-highlight";
    try {
      range.surroundContents(mark);
    } catch {
      /* Range may split elements; skip this match */
    }
  }
})();
