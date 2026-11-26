import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import Incident from "../models/Incident.js";
import User from "../models/User.js";

let io;

export const initializeSocket = (httpServer) => {
  // 1. Initialize Socket.IO
  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || "http://localhost:3000",
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  // 2. Register JWT authentication middleware

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;

      if (!token) {
        return next(new Error("Authentication token missing"));
      }

      // 1. Verify JWT signature and expiry.
      const decoded = jwt.verify(token, process.env.JWT_SECRET, {
        algorithms: ["HS256"],
      });

      // 2. Validate JWT payload.
      const userId = Number(decoded.sub);

      if (
        !Number.isSafeInteger(userId) ||
        userId <= 0 ||
        !["admin", "engineer", "viewer"].includes(decoded.role) ||
        !Number.isFinite(decoded.exp)
      ) {
        return next(new Error("Invalid authentication token payload"));
      }

      // 3. Fetch current user from PostgreSQL.
      const currentUser = await User.findByPk(userId, {
        attributes: ["id", "name", "email", "role"],
      });

      if (!currentUser) {
        return next(new Error("User account no longer exists"));
      }

      // 4. Synchronize JWT role with database role.
      if (decoded.role !== currentUser.role) {
        return next(
          new Error("User permissions have changed. Please log in again."),
        );
      }

      // 5. Attach verified database identity.
      socket.user = {
        sub: currentUser.id,
        role: currentUser.role,
      };

      socket.data.tokenExpiresAt = decoded.exp * 1000;

      return next();
    } catch (error) {
      if (
        error.name === "TokenExpiredError" ||
        error.name === "JsonWebTokenError" ||
        error.name === "NotBeforeError"
      ) {
        return next(new Error("Invalid or expired authentication token"));
      }

      console.error("Socket authentication error:", error.message);

      return next(new Error("Socket authentication failed"));
    }
  });

  // 3. Handle successful connections
  io.on("connection", (socket) => {
    const remainingTime = socket.data.tokenExpiresAt - Date.now();

    if (remainingTime <= 0) {
      socket.disconnect(true);
      return;
    }

    const expirationTimer = setTimeout(() => {
      console.log(`JWT expired for socket: ${socket.id}`);

      socket.disconnect(true);
    }, remainingTime);

    socket.on("disconnect", (reason) => {
      clearTimeout(expirationTimer);

      console.log(`Socket disconnected: ${socket.id}`, reason);
    });
    console.log(`Socket connected: ${socket.id}`);

    socket.join(`user:${socket.user.sub}`);

    console.log("Authenticated user:", socket.user.sub);

    socket.on("incident:join", async (incidentId, callback) => {
      try {
        // 1. Validate incident ID
        const id = Number(incidentId);

        if (!Number.isSafeInteger(id) || id <= 0) {
          return callback?.({
            success: false,
            message: "Invalid incident ID",
          });
        }

        // 2. Find the incident
        const incident = await Incident.findOne({
          where: {
            id,
            isArchived: false,
          },
          attributes: ["id", "userId", "assignedTo"],
        });

        if (!incident) {
          return callback?.({
            success: false,
            message: "Incident not found or access denied",
          });
        }

        // 3. Check authorization
        const isAdmin = socket.user.role === "admin";

        const isReporter = incident.userId === socket.user.sub;

        const isAssignedEngineer =
          incident.assignedTo === socket.user.sub &&
          socket.user.role === "engineer";

        if (!isAdmin && !isReporter && !isAssignedEngineer) {
          return callback?.({
            success: false,
            message: "Incident not found or access denied",
          });
        }

        // 4. Join incident room
        const room = `incident:${incident.id}`;

        await socket.join(room);

        return callback?.({
          success: true,
          message: "Joined incident room",
          room,
        });
      } catch (error) {
        console.error("Incident room authorization error:", error);

        return callback?.({
          success: false,
          message: "Unable to join incident room",
        });
      }
    });
  });

  return io;
};

// 4. Access initialized Socket.IO instance
export const getIO = () => {
  if (!io) {
    throw new Error("Socket.IO has not been initialized");
  }

  return io;
};

export const isSocketInitialized = () => Boolean(io);

// Remove all sockets belonging to a user from a specific incident room.
export const removeUserFromIncidentRoom = (userId, incidentId) => {
  const io = getIO();

  const userRoom = `user:${userId}`;
  const incidentRoom = `incident:${incidentId}`;

  io.in(userRoom).socketsLeave(incidentRoom);
};

// Disconnect every active socket belonging to a user.
export const disconnectUserSockets = (userId) => {
  const io = getIO();

  const userRoom = `user:${userId}`;

  io.in(userRoom).disconnectSockets(true);
};
