/**
 * Strip ASCII control characters (except common whitespace) and trim.
 * Used before rendering any model-produced text into the popup DOM.
 */
export function toSafeText(s) {
  if (typeof s !== "string") return "";
  // Remove control chars except \t, \n, \r.
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

/**
 * Append items to a <ul>/<ol> as <li> elements using textContent.
 * Never uses innerHTML, so model output cannot inject markup.
 */
export function appendBullets(listEl, items) {
  if (!listEl || !Array.isArray(items)) return;
  for (const item of items) {
    const text = toSafeText(item);
    if (!text) continue;
    const li = document.createElement("li");
    li.textContent = text;
    listEl.appendChild(li);
  }
}

/**
 * Build a plain-text version of the summary for the Copy button.
 */
export function summaryToPlainText({ bullets = [], insights = [], readingTimeMin, wordCount } = {}) {
  const lines = [];
  if (bullets.length) {
    lines.push("Summary");
    for (const b of bullets) lines.push(`- ${toSafeText(b)}`);
  }
  if (insights.length) {
    lines.push("");
    lines.push("Key insights");
    for (const i of insights) lines.push(`- ${toSafeText(i)}`);
  }
  if (Number.isFinite(readingTimeMin) || Number.isFinite(wordCount)) {
    lines.push("");
    if (Number.isFinite(wordCount)) lines.push(`Word count: ${wordCount}`);
    if (Number.isFinite(readingTimeMin)) lines.push(`Reading time: ${readingTimeMin} min`);
  }
  return lines.join("\n");
}
