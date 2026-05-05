export const MESSAGE_TYPES = Object.freeze({
  SUMMARIZE: "SUMMARIZE",
  CLEAR_CACHE: "CLEAR_CACHE",
  EXTRACT_CONTENT: "EXTRACT_CONTENT",
  HIGHLIGHT: "HIGHLIGHT",
  UNHIGHLIGHT: "UNHIGHLIGHT",
});

const VALID_TYPES = new Set(Object.values(MESSAGE_TYPES));

export function validateMessage(msg) {
  if (!msg || typeof msg !== "object") return false;
  if (typeof msg.type !== "string") return false;
  if (!VALID_TYPES.has(msg.type)) return false;
  return true;
}

export function isFromOurExtension(sender) {
  if (!sender) return false;
  // In MV3 Chrome populates sender.id with the extension ID for runtime
  // messages and leaves it undefined for messages sent via chrome.tabs.* from
  // our own popup -> background flow. In both cases this check is valid.
  if (sender.id && sender.id !== chrome.runtime.id) return false;
  return true;
}
