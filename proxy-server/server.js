"use strict";

const app = require("./app");

const PORT = Number.parseInt(process.env.PORT, 10) || 3000;
const NODE_ENV = process.env.NODE_ENV || "development";

const allowedOriginsRaw = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.listen(PORT, () => {
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY);
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);

  console.log("=".repeat(60));
  console.log(`AI Page Summarizer proxy running on http://localhost:${PORT}`);
  console.log(`  Environment   : ${NODE_ENV}`);
  console.log(`  OpenAI key    : ${hasOpenAI ? "configured" : "MISSING"}`);
  console.log(`  Gemini key    : ${hasGemini ? "configured" : "MISSING"}`);
  console.log(
    `  CORS allowlist: ${allowedOriginsRaw.length ? allowedOriginsRaw.join(", ") : "(dev: chrome-extension://*, localhost)"}`,
  );
  if (!hasOpenAI && !hasGemini) {
    console.warn("  WARNING: no API keys configured. /api/summarize will return 502.");
  }
  console.log("=".repeat(60));
});
