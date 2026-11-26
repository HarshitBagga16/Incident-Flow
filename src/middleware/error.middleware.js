
import logger from "../utils/logger.js";

export const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  const requestId = req.id;

  // Log controlled error information
  logger.error(
    {
      err: {
        name: err.name,
        message: err.message,
        stack:
          process.env.NODE_ENV === "production"
            ? undefined
            : err.stack,
      },
      requestId,
      method: req.method,
      path: req.path,
    },
    "Request failed"
  );

  // Duplicate database record
  if (err.name === "SequelizeUniqueConstraintError") {
    return res.status(409).json({
      success: false,
      message: "A record with this value already exists",
      requestId,
    });
  }

  // Sequelize validation failure
  if (err.name === "SequelizeValidationError") {
    return res.status(400).json({
      success: false,
      message: "Invalid data provided",
      requestId,
    });
  }

  return res.status(500).json({
    success: false,
    message: "Internal server error",
    requestId,
  });
};
