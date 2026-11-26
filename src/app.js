
import express from "express";
import helmet from "helmet";

import authRoutes from "./routes/auth.routes.js";
import incidentRoutes from "./routes/incident.routes.js";

import { errorHandler } from "./middleware/error.middleware.js";
import { authenticateToken } from "./middleware/auth.middleware.js";
import { authorization } from "./middleware/authorize.middleware.js";
import { apiRateLimiter } from "./middleware/apiRateLimit.middleware.js";
import requestLogger from "./middleware/requestLogger.middleware.js";

import corsMiddleware from "./config/cors.js";

const app = express();

// 1. Security headers
app.use(helmet());

// 2. CORS
app.use(corsMiddleware);

// 3. Request logging
app.use(requestLogger);

// 4. Parse JSON
app.use(express.json({ limit: "100kb" }));

// 5. Liveness check
app.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Server is alive",
  });
});

// 6. Apply rate limiting BEFORE every API route
app.use("/api", apiRateLimiter);

// 7. Protected test route
app.get("/api/protected", authenticateToken, (req, res) => {
  return res.status(200).json({
    success: true,
    message: "You accessed a protected route",
    user: req.user,
  });
});

// 8. Admin-only test route
app.get(
  "/api/admin-only",
  authenticateToken,
  authorization("admin"),
  (req, res) => {
    return res.status(200).json({
      success: true,
      message: "Welcome, admin!",
    });
  }
);

// 9. Application routes
app.use("/api/auth", authRoutes);
app.use("/api/incidents", incidentRoutes);

// 10. Centralized error handler (must be last)
app.use(errorHandler);

export default app;
