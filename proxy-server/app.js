"use strict";

require("dotenv").config();

const express = require("express");
const cors = require("cors");

const summarizeRouter = require("./routes/summarize");

const app = express();

const NODE_ENV = process.env.NODE_ENV || "development";

app.set("trust proxy", 1);

const allowedOriginsRaw = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function isOriginAllowed(origin) {
  if (!origin) {
    return true;
  }

  if (allowedOriginsRaw.includes(origin)) {
    return true;
  }

  const looseMode = allowedOriginsRaw.length === 0 || NODE_ENV !== "production";
  if (looseMode) {
    if (origin.startsWith("chrome-extension://")) return true;
    if (/^http:\/\/localhost(:\d+)?$/.test(origin)) return true;
    if (/^http:\/\/127\.0\.0\.1(:\d+)?$/.test(origin)) return true;
  }

  return false;
}

app.use(
  cors({
    origin(origin, cb) {
      if (isOriginAllowed(origin)) return cb(null, true);
      return cb(new Error(`Origin not allowed by CORS: ${origin}`));
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type"],
    maxAge: 600,
  }),
);

app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true, uptime: process.uptime() });
});

app.use("/api", summarizeRouter);

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  const message =
    NODE_ENV === "production" ? "Internal server error" : String(err.message || err);
  res.status(status).json({ ok: false, error: message });
});

module.exports = app;
