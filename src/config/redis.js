import Redis from "ioredis";

const redis = new Redis({
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: Number(process.env.REDIS_PORT || 6379),

  // Retry connection attempts with increasing delays.
  retryStrategy(times) {
    if (times > 10) {
      return null;
    }

    return Math.min(times * 200, 2000);
  },

  // Don't queue commands indefinitely while Redis is unavailable.
  maxRetriesPerRequest: 1,

  // Wait for an explicit connection command.
  lazyConnect: true,
});

redis.on("connect", () => {
  console.log("Redis connection established.");
});

redis.on("ready", () => {
  console.log("Redis is ready to accept commands.");
});

redis.on("error", (error) => {
  console.error("Redis connection error:", error.message);
});

redis.on("close", () => {
  console.log("Redis connection closed.");
});

export default redis;
