"use strict";

const rateLimit = require("express-rate-limit");

const summarizeRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  limit: 30, // 30 requests per IP per window
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    ok: false,
    error: "Too many requests. Please slow down and try again in a few minutes.",
  },
});

module.exports = { summarizeRateLimiter };
