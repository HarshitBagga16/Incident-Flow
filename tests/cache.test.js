import { jest, test, expect, beforeEach } from "@jest/globals";

// Mock Redis before importing the cache service.
jest.unstable_mockModule("../src/config/redis.js", () => ({
  default: {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    incr: jest.fn(),
  },
}));

const { default: redis } = await import("../src/config/redis.js");

const {
  setCache,
  getCache,
  deleteCache,
  getCacheVersion,
  invalidateIncidentLists,
  isRedisAvailable,
} = await import("../src/services/cache.service.js");

beforeEach(() => {
  jest.clearAllMocks();
});

// 1. SET cache successfully
test("setCache should serialize and store an object", async () => {
  redis.set.mockResolvedValue("OK");

  const result = await setCache(
    "test:user:1",
    { name: "Harshit" },
    60
  );

  expect(redis.set).toHaveBeenCalledWith(
    "test:user:1",
    JSON.stringify({ name: "Harshit" }),
    "EX",
    60
  );

  expect(result).toBe(true);
});

// 2. GET cache successfully
test("getCache should return parsed JSON data", async () => {
  redis.get.mockResolvedValue(
    JSON.stringify({ name: "Harshit" })
  );

  const result = await getCache("test:user:1");

  expect(redis.get).toHaveBeenCalledWith("test:user:1");

  expect(result).toEqual({ name: "Harshit" });
});

// 3. GET missing key
test("getCache should return null when key does not exist", async () => {
  redis.get.mockResolvedValue(null);

  const result = await getCache("missing:key");

  expect(result).toBeNull();
});

// 4. GET Redis failure
test("getCache should fail open when Redis throws an error", async () => {
  redis.get.mockRejectedValue(new Error("Redis unavailable"));

  const result = await getCache("test:user:1");

  expect(result).toBeNull();
});

// 5. SET Redis failure
test("setCache should return false when Redis throws an error", async () => {
  redis.set.mockRejectedValue(new Error("Redis unavailable"));

  const result = await setCache(
    "test:user:1",
    { name: "Harshit" }
  );

  expect(result).toBe(false);
});

// 6. DELETE cache
test("deleteCache should delete the requested key", async () => {
  redis.del.mockResolvedValue(1);

  const result = await deleteCache("test:user:1");

  expect(redis.del).toHaveBeenCalledWith("test:user:1");
  expect(result).toBe(1);
});

// 7. GET cache version
test("getCacheVersion should return the existing version", async () => {
  redis.get.mockResolvedValue("5");

  const result = await getCacheVersion();

  expect(redis.get).toHaveBeenCalledWith("incidents:list:version");
  expect(result).toBe(5);
});

// 8. Initialize cache version
test("getCacheVersion should initialize version when missing", async () => {
  redis.get
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce("1");

  redis.set.mockResolvedValue("OK");

  const result = await getCacheVersion();

  expect(redis.set).toHaveBeenCalledWith(
    "incidents:list:version",
    "1",
    "NX"
  );

  expect(result).toBe(1);
});

// 9. Invalidate incident lists
test("invalidateIncidentLists should increment the version", async () => {
  redis.incr.mockResolvedValue(6);

  const result = await invalidateIncidentLists();

  expect(redis.incr).toHaveBeenCalledWith(
    "incidents:list:version"
  );

  expect(result).toBe(6);
});

// 10. Invalidation failure
test("invalidateIncidentLists should return null on Redis failure", async () => {
  redis.incr.mockRejectedValue(new Error("Redis unavailable"));

  const result = await invalidateIncidentLists();

  expect(result).toBeNull();
});

test("isRedisAvailable should return true when Redis is ready", () => {
  redis.status = "ready";

  expect(isRedisAvailable()).toBe(true);
});

test("isRedisAvailable should return false when Redis is disconnected", () => {
  redis.status = "end";

  expect(isRedisAvailable()).toBe(false);
});