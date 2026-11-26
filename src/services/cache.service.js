
import redis from "../config/redis.js";

// Store data in Redis with an expiration time.
export const setCache = async (key, value, ttl = 60) => {
  try {
    const serializedValue = JSON.stringify(value);

    await redis.set(key, serializedValue, "EX", ttl);

    return true;
  } catch (error) {
    console.error("Redis cache SET error:", error.message);
    return false;
  }
};

// Retrieve and deserialize cached data.
export const getCache = async (key) => {
  try {
    const cachedValue = await redis.get(key);

    if (cachedValue === null) {
      return null;
    }

    return JSON.parse(cachedValue);
  } catch (error) {
    console.error("Redis cache GET error:", error.message);
    return null;
  }
};

// Delete cached data.
export const deleteCache = async (key) => {
  try {
    return await redis.del(key);
  } catch (error) {
    console.error("Redis cache DELETE error:", error.message);
    return 0;
  }
};

// Get the current incident-list cache version.
export const getCacheVersion = async () => {
  try {
    const version = await redis.get("incidents:list:version");

    // Initialize the version if it doesn't exist.
    if (version === null) {
      await redis.set("incidents:list:version", "1", "NX");
      return Number(
        (await redis.get("incidents:list:version")) || 1
      );
    }

    return Number(version);
  } catch (error) {
    console.error("Redis cache VERSION error:", error.message);

    // Fail open: use version 0 when Redis is unavailable.
    return 0;
  }
};

// Invalidate all incident-list caches.
export const invalidateIncidentLists = async () => {
  try {
    return await redis.incr("incidents:list:version");
  } catch (error) {
    console.error("Redis cache INVALIDATION error:", error.message);
    return null;
  }
};

export const isRedisAvailable = () => {
  return redis.status === "ready";
};