import { jest, test, expect, beforeEach, afterEach } from "@jest/globals";

import { createServer } from "node:http";
import jwt from "jsonwebtoken";
import { io as ioClient } from "socket.io-client";

process.env.JWT_SECRET = "test-secret-for-incidentflow";

const mockUser = {
  findByPk: jest.fn(),
};

const mockIncident = {
  findOne: jest.fn(),
};

jest.unstable_mockModule("../src/models/User.js", () => ({
  default: mockUser,
}));

jest.unstable_mockModule("../src/models/Incident.js", () => ({
  default: mockIncident,
}));

const { initializeSocket, removeUserFromIncidentRoom, getIO } =
  await import("../src/config/socket.js");

let httpServer;
let socketServer;
let serverUrl;
const clients = [];

const connectClient = (userId) => {
  const token = jwt.sign(
    { sub: String(userId), role: "engineer" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "15m",
    },
  );

  return new Promise((resolve, reject) => {
    const client = ioClient(serverUrl, {
      auth: { token },
      transports: ["websocket"],
      reconnection: false,
      timeout: 3000,
    });

    clients.push(client);

    client.once("connect", () => resolve(client));
    client.once("connect_error", reject);
  });
};

const joinIncident = (client, incidentId) => {
  return new Promise((resolve) => {
    client.emit("incident:join", incidentId, resolve);
  });
};

beforeEach(async () => {
  jest.clearAllMocks();

  mockUser.findByPk.mockImplementation(async (id) => ({
    id: Number(id),
    name: "Test Engineer",
    email: `engineer${id}@test.com`,
    role: "engineer",
  }));

  mockIncident.findOne.mockImplementation(async ({ where }) => ({
    id: where.id,
    userId: 1,
    assignedTo: 2,
  }));

  httpServer = createServer();
  socketServer = initializeSocket(httpServer);

  await new Promise((resolve) => {
    httpServer.listen(0, resolve);
  });

  serverUrl = `http://localhost:${httpServer.address().port}`;
});

afterEach(async () => {
  clients.forEach((client) => client.disconnect());
  clients.length = 0;

  if (socketServer) {
    await new Promise((resolve) => {
      socketServer.close(resolve);
    });
  }
});

test("should remove all sockets of an engineer from an incident room", async () => {
  // Two active connections belonging to engineer 2.
  const socket1 = await connectClient(2);
  const socket2 = await connectClient(2);

  // Both connections join incident 101.
  const response1 = await joinIncident(socket1, 101);
  const response2 = await joinIncident(socket2, 101);

  expect(response1.success).toBe(true);
  expect(response2.success).toBe(true);

  // Verify both sockets are inside the incident room.
  const socketsBefore = await getIO().in("user:2").fetchSockets();

  expect(
    socketsBefore.every((socket) => socket.rooms.has("incident:101")),
  ).toBe(true);

  // Admin reassignment: remove engineer 2 from incident 101.
  removeUserFromIncidentRoom(2, 101);

  // Fetch the active sockets again.
  const socketsAfter = await getIO().in("user:2").fetchSockets();

  // Both connections must lose access to the incident room.
  expect(socketsAfter).toHaveLength(2);

  expect(
    socketsAfter.every((socket) => !socket.rooms.has("incident:101")),
  ).toBe(true);
});

test("should disconnect all active sockets belonging to a user", async () => {
  const socket1 = await connectClient(2);
  const socket2 = await connectClient(2);

  expect(socket1.connected).toBe(true);
  expect(socket2.connected).toBe(true);

  // Disconnect every active socket belonging to user 2.
  const { disconnectUserSockets } = await import("../src/config/socket.js");

  disconnectUserSockets(2);

  // Wait for both clients to receive the disconnect event.
  await Promise.all(
    [socket1, socket2].map(
      (client) =>
        new Promise((resolve) => {
          if (!client.connected) {
            resolve();
            return;
          }

          client.once("disconnect", resolve);
        }),
    ),
  );

  expect(socket1.connected).toBe(false);
  expect(socket2.connected).toBe(false);
});
