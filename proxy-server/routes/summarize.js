"use strict";

const express = require("express");
const { z } = require("zod");

const openai = require("../providers/openai");
const gemini = require("../providers/gemini");
const { summarizeRateLimiter } = require("../middleware/rateLimit");

const router = express.Router();

const BodySchema = z.object({
  url: z.string().url().max(2048),
  title: z.string().max(300).default(""),
  content: z.string().min(200).max(20_000),
  mode: z.enum(["bullets", "short"]).default("bullets"),
});

router.post("/summarize", summarizeRateLimiter, async (req, res) => {
  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      ok: false,
      error: "Invalid request body",
      details: parsed.error.flatten(),
    });
  }

  const { url, title, content, mode } = parsed.data;

  const startedAt = Date.now();
  const errors = [];

  // Try OpenAI first.
  try {
    const summary = await openai.summarize({ title, content, mode });
    const elapsed = Date.now() - startedAt;
    console.log(
      `[summarize] provider=openai mode=${mode} url=${redactUrl(url)} latencyMs=${elapsed}`,
    );
    return res.json({ ok: true, provider: "openai", summary });
  } catch (e) {
    errors.push({ provider: "openai", error: String(e.message || e) });
    console.warn(
      `[summarize] openai failed url=${redactUrl(url)} err="${String(e.message || e).slice(0, 200)}"`,
    );
  }

  // Fall back to Gemini.
  try {
    const summary = await gemini.summarize({ title, content, mode });
    const elapsed = Date.now() - startedAt;
    console.log(
      `[summarize] provider=gemini (fallback) mode=${mode} url=${redactUrl(url)} latencyMs=${elapsed}`,
    );
    return res.json({ ok: true, provider: "gemini", summary });
  } catch (e) {
    errors.push({ provider: "gemini", error: String(e.message || e) });
    console.error(
      `[summarize] gemini fallback failed url=${redactUrl(url)} err="${String(e.message || e).slice(0, 200)}"`,
    );
  }

  return res.status(502).json({
    ok: false,
    error: "Both AI providers failed. Check proxy server logs and API keys.",
    providers: errors,
  });
});

function redactUrl(url) {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    return "(invalid)";
  }
}

module.exports = router;
