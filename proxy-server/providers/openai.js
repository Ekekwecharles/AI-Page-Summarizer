"use strict";

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const MODEL = "gpt-4o-mini";

function buildSystemPrompt(mode) {
  const bulletCount = mode === "short" ? "exactly 3" : "between 5 and 7";
  return [
    "You are an expert technical writer. Summarize the provided web page content.",
    "Respond ONLY with valid JSON matching this exact shape:",
    "{",
    `  "bullets": string[],   // ${bulletCount} concise bullet points capturing the page's key takeaways`,
    '  "insights": string[],  // exactly 3 deeper insights, implications, or non-obvious points',
    '  "readingTimeMin": number,  // estimated reading time of the original article in minutes (integer >= 1)',
    '  "wordCount": number    // approximate word count of the original article (integer)',
    "}",
    "Rules:",
    "- Each bullet must be a complete sentence, <= 200 characters.",
    "- Do not include the article title in the bullets.",
    "- Do not invent facts not present in the content.",
    "- Do not include markdown, code fences, or any text outside the JSON object.",
  ].join("\n");
}

function buildUserPrompt({ title, content }) {
  return [
    `TITLE: ${title || "(untitled)"}`,
    "",
    "CONTENT:",
    content,
  ].join("\n");
}

async function summarize({ title, content, mode }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    const err = new Error("OPENAI_API_KEY is not configured");
    err.code = "NO_KEY";
    throw err;
  }

  const body = {
    model: MODEL,
    temperature: 0.3,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: buildSystemPrompt(mode) },
      { role: "user", content: buildUserPrompt({ title, content }) },
    ],
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);

  let response;
  try {
    response = await fetch(OPENAI_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const err = new Error(
      `OpenAI request failed: ${response.status} ${response.statusText} ${text.slice(0, 200)}`,
    );
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  const raw = data?.choices?.[0]?.message?.content;
  if (!raw) {
    throw new Error("OpenAI response missing message content");
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    throw new Error(`OpenAI returned non-JSON content: ${String(e.message || e)}`);
  }

  return normalizeSummary(parsed);
}

function normalizeSummary(obj) {
  const bullets = Array.isArray(obj?.bullets)
    ? obj.bullets.filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim())
    : [];
  const insights = Array.isArray(obj?.insights)
    ? obj.insights.filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim())
    : [];
  const readingTimeMin = Math.max(1, Math.round(Number(obj?.readingTimeMin) || 1));
  const wordCount = Math.max(0, Math.round(Number(obj?.wordCount) || 0));

  if (bullets.length === 0) {
    throw new Error("OpenAI summary contained no bullets");
  }

  return { bullets, insights, readingTimeMin, wordCount };
}

module.exports = { summarize };
