import "dotenv/config";

import { validateEnv } from "./config/validateEnv.js";
import app from "./app.js";
import sequelize from "./config/database.js";
import redis from "./config/redis.js";
import { createServer } from "node:http";
import { initializeSocket } from "./config/socket.js";

const PORT = Number(process.env.PORT || 3001);

let server;
let socketServer;

async function startServer() {
  try {
    // 1. Validate environment variables
    validateEnv();

    // 2. Connect to database
    await sequelize.authenticate();

    console.log("Database connection established successfully.");

    await redis.connect();
    console.log("Redis connected successfully.");

    // 3. Start HTTP server
    const httpServer = createServer(app);

    socketServer = initializeSocket(httpServer);

    server = httpServer.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });

    
  } catch (error) {
    console.error("Server startup failed:", error.message);
    await redis.quit().catch(() => {});
    await sequelize.close().catch(() => {});

    process.exit(1);
  }
}


let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`${signal} received. Shutting down gracefully...`);

  let exitCode = 0;

  try {
    // 1. Close Socket.IO connections.
    // Socket.IO also closes its attached HTTP server.
    if (socketServer) {
      await new Promise((resolve) => {
        socketServer.close(resolve);
      });
    } else if (server?.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    }

    console.log("HTTP and Socket.IO servers closed.");
  } catch (error) {
    exitCode = 1;
    console.error("Server shutdown error:", error.message);
  }

  // 2. Close Redis.
  try {
    if (redis.status === "ready") {
      await redis.quit();
    } else {
      redis.disconnect();
    }
    console.log("Redis connection closed.");
  } catch (error) {
    exitCode = 1;
    console.error("Redis shutdown error:", error.message);
  }

  // 3. Close PostgreSQL connection pool.
  try {
    await sequelize.close();
    console.log("PostgreSQL connection closed.");
  } catch (error) {
    exitCode = 1;
    console.error("Database shutdown error:", error.message);
  }

  console.log("Shutdown completed.");
  process.exit(exitCode);
}


process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

startServer();
