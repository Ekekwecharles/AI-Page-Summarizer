"use strict";

const GEMINI_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";

function buildPrompt({ title, content, mode }) {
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
    "- Output ONLY the JSON object, no markdown, no code fences, no commentary.",
    "",
    `TITLE: ${title || "(untitled)"}`,
    "",
    "CONTENT:",
    content,
  ].join("\n");
}

function extractJson(text) {
  if (typeof text !== "string") {
    throw new Error("Gemini returned non-string content");
  }

  // Strip common markdown code fences if the model added them.
  let cleaned = text.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "");
  }

  // Try direct parse first.
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    // Fall through to bracket-finding heuristic.
  }

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start !== -1 && end !== -1 && end > start) {
    const slice = cleaned.slice(start, end + 1);
    return JSON.parse(slice);
  }

  throw new Error("Gemini response did not contain a JSON object");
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
    throw new Error("Gemini summary contained no bullets");
  }

  return { bullets, insights, readingTimeMin, wordCount };
}

async function summarize({ title, content, mode }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error("GEMINI_API_KEY is not configured");
    err.code = "NO_KEY";
    throw err;
  }

  const body = {
    contents: [
      {
        role: "user",
        parts: [{ text: buildPrompt({ title, content, mode }) }],
      },
    ],
    generationConfig: {
      temperature: 0.3,
      responseMimeType: "application/json",
    },
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);

  let response;
  try {
    response = await fetch(`${GEMINI_URL}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const err = new Error(
      `Gemini request failed: ${response.status} ${response.statusText} ${text.slice(0, 200)}`,
    );
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p?.text || "").join("") || "";
  const parsed = extractJson(text);
  return normalizeSummary(parsed);
}

module.exports = { summarize };
