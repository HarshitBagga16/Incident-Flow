
import pino from "pino";

const logger = pino({
  level: process.env.LOG_LEVEL || "info",

  redact: {
    paths: [
      "password",
      "*.password",
      "req.body.password",

      "token",
      "*.token",
      "refreshToken",
      "*.refreshToken",

      "req.headers.authorization",
      "req.headers.cookie",
    ],

    censor: "[REDACTED]",
  },
});

export default logger;
