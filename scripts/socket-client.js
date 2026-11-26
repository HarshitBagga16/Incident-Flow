import { io } from "socket.io-client";

const token = process.env.SOCKET_TEST_TOKEN;

if (!token) {
  console.error("SOCKET_TEST_TOKEN is missing");
  process.exit(1);
}

const socket = io("http://localhost:3001", {
  auth: {
    token,
  },
  reconnection: true,
  reconnectionAttempts: 5,
  reconnectionDelay: 1000,
});

// Connection successful
socket.on("connect", () => {
  console.log("Connected to Socket.IO server");
  console.log("Socket ID:", socket.id);
});

// Connection rejected or failed
socket.on("connect_error", (error) => {
  console.error("Connection error:", error.message);
});

// Incident created
socket.on("incident:created", (data) => {
  console.log("\nNew incident created:");
  console.log(data.incident);
});

// Incident updated
socket.on("incident:updated", (data) => {
  console.log("\nIncident updated:");
  console.log(data.incident);
});

// Incident archived
socket.on("incident:archived", (data) => {
  console.log("\nIncident archived:");
  console.log(data);
});

socket.on("incident:assigned", (data) => {
  console.log("\n🔔 INCIDENT ASSIGNED");
  console.log("Message:", data.message);
  console.log("Incident:", data.incident);
});

// Disconnection
socket.on("disconnect", (reason) => {
  console.log("Disconnected:", reason);
});