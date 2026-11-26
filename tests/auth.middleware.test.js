
import { test, expect, jest } from "@jest/globals";
import jwt from "jsonwebtoken";

const mockUser = {
  findByPk: jest.fn(),
};

jest.unstable_mockModule("../src/models/User.js", () => ({
  default: mockUser,
}));

const { authenticateToken } = await import(
  "../src/middleware/auth.middleware.js"
);

const makeResponse = () => ({
  status: jest.fn().mockReturnThis(),
  json: jest.fn(),
});

beforeEach(() => {
  jest.clearAllMocks();
  process.env.JWT_SECRET = "incidentflow-test-secret";
});

test("missing token should return 401", async () => {
  const req = { headers: {} };
  const res = makeResponse();
  const next = jest.fn();

  await authenticateToken(req, res, next);

  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
});

test("invalid token should return 401", async () => {
  const req = {
    headers: {
      authorization: "Bearer invalid-token",
    },
  };

  const res = makeResponse();
  const next = jest.fn();

  await authenticateToken(req, res, next);

  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
  expect(mockUser.findByPk).not.toHaveBeenCalled();
});

test("valid token should populate req.user", async () => {
  const token = jwt.sign(
    { sub: "1", role: "engineer" },
    process.env.JWT_SECRET,
    { expiresIn: "15m" }
  );

  mockUser.findByPk.mockResolvedValue({
    id: 1,
    name: "Test Engineer",
    email: "engineer@test.com",
    role: "engineer",
  });

  const req = {
    headers: {
      authorization: `Bearer ${token}`,
    },
  };

  const res = makeResponse();
  const next = jest.fn();

  await authenticateToken(req, res, next);

  expect(mockUser.findByPk).toHaveBeenCalledWith(1, {
    attributes: ["id", "name", "email", "role"],
  });

  expect(req.user.sub).toBe("1");
  expect(req.user.role).toBe("engineer");
  expect(req.user.email).toBe("engineer@test.com");

  expect(next).toHaveBeenCalledTimes(1);
  expect(res.status).not.toHaveBeenCalled();
});

test("should reject token when database role has changed", async () => {
  const token = jwt.sign(
    { sub: "1", role: "admin" },
    process.env.JWT_SECRET,
    { expiresIn: "15m" }
  );

  mockUser.findByPk.mockResolvedValue({
    id: 1,
    name: "Test User",
    email: "user@test.com",
    role: "viewer",
  });

  const req = {
    headers: {
      authorization: `Bearer ${token}`,
    },
  };

  const res = makeResponse();
  const next = jest.fn();

  await authenticateToken(req, res, next);

  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
});

test("should reject token if user no longer exists", async () => {
  const token = jwt.sign(
    { sub: "1", role: "engineer" },
    process.env.JWT_SECRET,
    { expiresIn: "15m" }
  );

  mockUser.findByPk.mockResolvedValue(null);

  const req = {
    headers: {
      authorization: `Bearer ${token}`,
    },
  };

  const res = makeResponse();
  const next = jest.fn();

  await authenticateToken(req, res, next);

  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
});
