import { jest, test, expect, beforeEach, afterEach } from "@jest/globals";

import { createServer } from "node:http";
import jwt from "jsonwebtoken";
import { io as ioClient } from "socket.io-client";

process.env.JWT_SECRET = "test-secret-for-incidentflow";

// Mock User model before importing socket.js.
const mockUser = {
  findByPk: jest.fn(),
};
const mockIncident = {
  findOne: jest.fn(),
};

jest.unstable_mockModule("../src/models/Incident.js", () => ({
  default: mockIncident,
}));

jest.unstable_mockModule("../src/models/User.js", () => ({
  default: mockUser,
}));

// Dynamically import after registering the mock.
const { initializeSocket } = await import("../src/config/socket.js");

process.env.JWT_SECRET = "test-secret-for-incidentflow";

let httpServer;
let socketServer;
let serverUrl;
let client;

beforeEach(async () => {
  httpServer = createServer();

  socketServer = initializeSocket(httpServer);

  await new Promise((resolve) => {
    httpServer.listen(0, resolve);
  });
  mockUser.findByPk.mockResolvedValue({
    id: 1,
    name: "Test Engineer",
    email: "engineer@test.com",
    role: "engineer",
  });

  mockIncident.findOne.mockResolvedValue({
    id: 101,
    userId: 1,
    assignedTo: 2,
  });

  const port = httpServer.address().port;
  serverUrl = `http://localhost:${port}`;
  mockUser.findByPk.mockResolvedValue({
    id: 1,
    name: "Test Engineer",
    email: "engineer@test.com",
    role: "engineer",
  });
});

afterEach(async () => {
  if (client) {
    client.disconnect();
    client = null;
  }

  if (socketServer) {
    await new Promise((resolve) => {
      socketServer.close(resolve);
    });
  }
  jest.clearAllMocks();
});

// Helper to establish a Socket.IO connection.
const connectSocket = (auth) => {
  return new Promise((resolve, reject) => {
    client = ioClient(serverUrl, {
      auth,
      transports: ["websocket"],
      reconnection: false,
      timeout: 3000,
    });

    client.once("connect", () => {
      resolve(client);
    });

    client.once("connect_error", (error) => {
      reject(error);
    });
  });
};

// 1. Valid JWT
test("valid JWT should allow Socket.IO connection", async () => {
  const token = jwt.sign(
    { sub: "1", role: "engineer" },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "15m" },
  );

  const socket = await connectSocket({ token });

  expect(socket.connected).toBe(true);
});

// 2. Missing JWT
test("missing JWT should reject Socket.IO connection", async () => {
  await expect(connectSocket({})).rejects.toThrow(
    "Authentication token missing",
  );
});

// 3. Invalid JWT
test("invalid JWT should reject Socket.IO connection", async () => {
  await expect(connectSocket({ token: "invalid-token" })).rejects.toThrow(
    "Invalid or expired authentication token",
  );
});

// 4. Expired JWT
test("expired JWT should reject Socket.IO connection", async () => {
  const token = jwt.sign(
    { sub: "1", role: "engineer" },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: -1 },
  );

  await expect(connectSocket({ token })).rejects.toThrow(
    "Invalid or expired authentication token",
  );
});

test("should reject socket connection when database role differs from JWT role", async () => {
  mockUser.findByPk.mockResolvedValue({
    id: 1,
    name: "Test User",
    email: "user@test.com",
    role: "viewer",
  });

  const token = jwt.sign({ sub: "1", role: "admin" }, process.env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: "15m",
  });

  await expect(connectSocket({ token })).rejects.toThrow(
    "User permissions have changed. Please log in again.",
  );
});

test("should reject socket connection when user no longer exists", async () => {
  mockUser.findByPk.mockResolvedValue(null);

  const token = jwt.sign(
    { sub: "1", role: "engineer" },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "15m" },
  );

  await expect(connectSocket({ token })).rejects.toThrow(
    "User account no longer exists",
  );
});

test("reporter should be allowed to join their own incident room", async () => {
  const token = jwt.sign(
    { sub: "1", role: "engineer" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "15m",
    },
  );

  const socket = await connectSocket({ token });

  const response = await new Promise((resolve) => {
    socket.emit("incident:join", 101, resolve);
  });

  expect(response).toEqual({
    success: true,
    message: "Joined incident room",
    room: "incident:101",
  });

  expect(mockIncident.findOne).toHaveBeenCalledWith({
    where: {
      id: 101,
      isArchived: false,
    },
    attributes: ["id", "userId", "assignedTo"],
  });
});

test("assigned engineer should be allowed to join incident room", async () => {
  mockUser.findByPk.mockResolvedValue({
    id: 2,
    name: "Assigned Engineer",
    email: "engineer2@test.com",
    role: "engineer",
  });

  const token = jwt.sign(
    { sub: "2", role: "engineer" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "15m",
    },
  );

  const socket = await connectSocket({ token });

  const response = await new Promise((resolve) => {
    socket.emit("incident:join", 101, resolve);
  });

  expect(response).toEqual({
    success: true,
    message: "Joined incident room",
    room: "incident:101",
  });
});


test("admin should be allowed to join any active incident room", async () => {
  mockUser.findByPk.mockResolvedValue({
    id: 3,
    name: "Admin User",
    email: "admin@test.com",
    role: "admin",
  });

  const token = jwt.sign(
    { sub: "3", role: "admin" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "15m",
    },
  );

  const socket = await connectSocket({ token });

  const response = await new Promise((resolve) => {
    socket.emit("incident:join", 101, resolve);
  });

  expect(response).toEqual({
    success: true,
    message: "Joined incident room",
    room: "incident:101",
  });
});


test("unassigned engineer should be denied access to incident room", async () => {
  mockUser.findByPk.mockResolvedValue({
    id: 4,
    name: "Unassigned Engineer",
    email: "engineer4@test.com",
    role: "engineer",
  });

  const token = jwt.sign(
    { sub: "4", role: "engineer" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "15m",
    },
  );

  const socket = await connectSocket({ token });

  const response = await new Promise((resolve) => {
    socket.emit("incident:join", 101, resolve);
  });

  expect(response).toEqual({
    success: false,
    message: "Incident not found or access denied",
  });
});


test("viewer should be denied access to another user's incident room", async () => {
  mockUser.findByPk.mockResolvedValue({
    id: 5,
    name: "Viewer User",
    email: "viewer@test.com",
    role: "viewer",
  });

  const token = jwt.sign(
    { sub: "5", role: "viewer" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "15m",
    },
  );

  const socket = await connectSocket({ token });

  const response = await new Promise((resolve) => {
    socket.emit("incident:join", 101, resolve);
  });

  expect(response).toEqual({
    success: false,
    message: "Incident not found or access denied",
  });
});

test("should reject joining a nonexistent incident", async () => {
  mockIncident.findOne.mockResolvedValue(null);

  const token = jwt.sign(
    { sub: "1", role: "engineer" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "15m",
    },
  );

  const socket = await connectSocket({ token });

  const response = await new Promise((resolve) => {
    socket.emit("incident:join", 99999, resolve);
  });

  expect(response).toEqual({
    success: false,
    message: "Incident not found or access denied",
  });

  expect(mockIncident.findOne).toHaveBeenCalledWith({
    where: {
      id: 99999,
      isArchived: false,
    },
    attributes: ["id", "userId", "assignedTo"],
  });
});


test("should reject joining an archived incident room", async () => {
  mockIncident.findOne.mockResolvedValue(null);

  mockUser.findByPk.mockResolvedValue({
    id: 3,
    name: "Admin User",
    email: "admin@test.com",
    role: "admin",
  });

  const token = jwt.sign(
    { sub: "3", role: "admin" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "15m",
    },
  );

  const socket = await connectSocket({ token });

  const response = await new Promise((resolve) => {
    socket.emit("incident:join", 101, resolve);
  });

  expect(response).toEqual({
    success: false,
    message: "Incident not found or access denied",
  });

  expect(mockIncident.findOne).toHaveBeenCalledWith({
    where: {
      id: 101,
      isArchived: false,
    },
    attributes: ["id", "userId", "assignedTo"],
  });
});
