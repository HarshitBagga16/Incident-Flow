
import jwt from "jsonwebtoken";
import User from "../models/User.js";

const allowedRoles = ["admin", "engineer", "viewer"];

export const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authorization header missing or malformed",
      });
    }

    const match = authHeader.match(/^Bearer\s+(\S+)$/i);

    if (!match) {
      return res.status(401).json({
        success: false,
        message: "Invalid authorization header format",
      });
    }

    const token = match[1];

    // 1. Verify JWT signature and expiry.
    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });

    // 2. Validate JWT payload.
    const userId = Number(decoded.sub);

    if (
      !Number.isSafeInteger(userId) ||
      userId <= 0 ||
      !allowedRoles.includes(decoded.role)
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token",
      });
    }

    // 3. Fetch the current user from PostgreSQL.
    const currentUser = await User.findByPk(userId, {
      attributes: ["id", "name", "email", "role"],
    });

    if (!currentUser) {
      return res.status(401).json({
        success: false,
        message: "User account no longer exists",
      });
    }

    // 4. Check whether the user's role has changed.
    if (decoded.role !== currentUser.role) {
      return res.status(401).json({
        success: false,
        message: "Your permissions have changed. Please log in again.",
      });
    }

    // 5. Attach verified current user information.
    req.user = {
      ...decoded,
      sub: String(currentUser.id),
      name: currentUser.name,
      email: currentUser.email,
      role: currentUser.role,
    };

    return next();

  } catch (error) {
    if (
      error.name === "TokenExpiredError" ||
      error.name === "JsonWebTokenError" ||
      error.name === "NotBeforeError"
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired authentication token",
      });
    }

    // Database errors and unexpected errors go to error middleware.
    return next(error);
  }
};
