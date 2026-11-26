import Incident from "../models/Incident.js";
import { User } from "../models/associations.js";
import { Op } from "sequelize";
import {
  getCache,
  setCache,
  getCacheVersion,
  invalidateIncidentLists,
  isRedisAvailable,
} from "../services/cache.service.js";

import { incidentListCacheKey } from "../utils/cacheKeys.js";
import sequelize from "../config/database.js";
import {
  getIO,
  isSocketInitialized,
  removeUserFromIncidentRoom,
} from "../config/socket.js";

export const createIncident = async (req, res, next) => {
  try {
    const { title, description, severity } = req.body;

    const incident = await Incident.create({
      title,
      description,
      severity,
      userId: Number(req.user.sub),
    });

    await invalidateIncidentLists();

    // Broadcast real-time event to the incident owner.
    // Broadcast real-time event only when Socket.IO is initialized.
    if (isSocketInitialized()) {
      const io = getIO();

      io.to(`user:${incident.userId}`).emit("incident:created", {
        incident,
      });
    }

    return res.status(201).json({
      success: true,
      message: "Incident created successfully",
      incident,
    });
  } catch (error) {
    return next(error);
  }
};

export const getIncidents = async (req, res, next) => {
  try {
    const { search, status, severity, page = "1", limit = "10" } = req.query;

    // 1. Validate pagination
    if (
      !/^\d+$/.test(page) ||
      !/^\d+$/.test(limit) ||
      Number(page) < 1 ||
      Number(limit) < 1 ||
      Number(limit) > 30
    ) {
      return res.status(400).json({
        success: false,
        message: "page must be >= 1 and limit must be between 1 and 30",
      });
    }

    // 2. Validate filters
    const allowedStatuses = ["open", "in_progress", "resolved"];
    const allowedSeverities = ["low", "medium", "high", "critical"];

    if (status && !allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status filter",
      });
    }

    if (severity && !allowedSeverities.includes(severity)) {
      return res.status(400).json({
        success: false,
        message: "Invalid severity filter",
      });
    }

    if (search && search.length > 150) {
      return res.status(400).json({
        success: false,
        message: "Search must be 150 characters or fewer",
      });
    }

    // 3. Build database query conditions
    const userId = Number(req.user.sub);

    const conditions = [];

    // Viewer: only incidents reported by them
    if (req.user.role === "viewer") {
      conditions.push({
        userId,
      });
    }

    // Engineer: incidents reported by them OR assigned to them
    else if (req.user.role === "engineer") {
      conditions.push({
        [Op.or]: [{ userId }, { assignedTo: userId }],
      });
    }

    // Admin: no ownership restriction

    // 4. Apply search filter
    if (search && search.trim()) {
      const term = `%${search.trim()}%`;

      conditions.push({
        [Op.or]: [
          { title: { [Op.iLike]: term } },
          { description: { [Op.iLike]: term } },
        ],
      });
    }

    // 5. Build final WHERE condition
    const where = {
      isArchived: false,
    };

    if (status) where.status = status;
    if (severity) where.severity = severity;

    if (conditions.length > 0) {
      where[Op.and] = conditions;
    }

    // 6. Pagination calculations
    const currentPage = Number(page);
    const pageSize = Number(limit);
    const offset = (currentPage - 1) * pageSize;

    // 7. Check Redis availability
    let cacheKey = null;

    if (isRedisAvailable()) {
      const cacheVersion = await getCacheVersion();

      cacheKey = incidentListCacheKey(
        req.user,
        { search, status, severity, page, limit },
        cacheVersion,
      );

      // 8. Try Redis cache
      const cachedData = await getCache(cacheKey);

      if (cachedData !== null) {
        console.log("Incident list cache HIT");
        return res.status(200).json(cachedData);
      }

      console.log("Incident list cache MISS");
    } else {
      console.log("Redis unavailable. Fetching incidents from database.");
    }

    // 9. Fetch data from PostgreSQL
    const { count, rows: incidents } = await Incident.findAndCountAll({
      where,
      limit: pageSize,
      offset,
      order: [["createdAt", "DESC"]],
    });

    // 10. Build response
    const responseData = {
      success: true,
      count: incidents.length,
      pagination: {
        totalItems: count,
        currentPage,
        pageSize,
        totalPages: Math.ceil(count / pageSize),
      },
      incidents,
    };

    // 11. Cache response
    if (cacheKey) {
      await setCache(cacheKey, responseData, 60);
    }

    return res.status(200).json(responseData);
  } catch (error) {
    return next(error);
  }
};

export const getIncidentById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = Number(req.user.sub);

    // 1. Base query
    const where = {
      id,
      isArchived: false,
    };

    // 2. Viewer: only incidents reported by them
    if (req.user.role === "viewer") {
      where.userId = userId;
    }

    // 3. Engineer: incidents reported by them OR assigned to them
    else if (req.user.role === "engineer") {
      where[Op.or] = [{ userId }, { assignedTo: userId }];
    }

    // 4. Admin: no additional access restriction

    // 5. Fetch incident
    const incident = await Incident.findOne({ where });

    // 6. Handle missing or unauthorized incident
    if (!incident) {
      return res.status(404).json({
        success: false,
        message: "Incident not found",
      });
    }

    // 7. Return incident
    return res.status(200).json({
      success: true,
      incident,
    });
  } catch (error) {
    return next(error);
  }
};

export const updateIncident = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { role, sub } = req.user;

    const userId = Number(sub);

    // 1. Restrict viewer update fields
    const viewerAllowedFields = ["title", "description"];
    const requestedFields = Object.keys(req.body);

    if (
      role === "viewer" &&
      requestedFields.some((field) => !viewerAllowedFields.includes(field))
    ) {
      return res.status(403).json({
        success: false,
        message: "Viewers can only edit title and description",
      });
    }

    // 2. Build authorization conditions
    const where = {
      id,
      isArchived: false,
    };

    // Viewer: can update only incidents they reported
    if (role === "viewer") {
      where.userId = userId;
    }

    // Engineer: can update only incidents assigned to them
    else if (role === "engineer") {
      where.assignedTo = userId;
    }

    // Admin: no additional ownership restriction

    // 3. Find authorized incident
    const incident = await Incident.findOne({ where });

    if (!incident) {
      return res.status(404).json({
        success: false,
        message: "Incident not found",
      });
    }

    // 4. Update incident
    await incident.update(req.body);

    // 5. Invalidate Redis cache
    await invalidateIncidentLists();

    // 6. Broadcast update only when Socket.IO is initialized.
    if (isSocketInitialized()) {
      const io = getIO();

      io.to(`incident:${incident.id}`)
        .to(`user:${incident.userId}`)
        .emit("incident:updated", {
          incident,
        });
    }

    // 7. Send response
    return res.status(200).json({
      success: true,
      message: "Incident updated successfully",
      incident,
    });
  } catch (error) {
    return next(error);
  }
};

export const archiveIncident = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { role } = req.user;

    // Only admins can archive incidents.
    if (role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Only admins are allowed to archive incidents",
      });
    }

    // Admins can archive any non-archived incident.
    const incident = await Incident.findOne({
      where: {
        id,
        isArchived: false,
      },
    });

    if (!incident) {
      return res.status(404).json({
        success: false,
        message: "Incident not found",
      });
    }

    await incident.update({
      isArchived: true,
    });

    await invalidateIncidentLists();

    if (isSocketInitialized()) {
      const io = getIO();

      io.to(`incident:${incident.id}`)
        .to(`user:${incident.userId}`)
        .emit("incident:archived", {
          incidentId: incident.id,
          userId: incident.userId,
          isArchived: true,
        });
    }

    return res.status(200).json({
      success: true,
      message: "Incident archived successfully",
    });
  } catch (error) {
    return next(error);
  }
};

export const assignIncident = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { assignedTo } = req.body;

    const result = await sequelize.transaction(async (transaction) => {
      const incident = await Incident.findOne({
        where: {
          id,
          isArchived: false,
        },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (!incident) {
        return {
          error: "Incident not found",
          status: 404,
        };
      }

      const engineer = await User.findByPk(assignedTo, {
        transaction,
      });

      if (!engineer) {
        return {
          error: "User not found",
          status: 404,
        };
      }

      if (engineer.role !== "engineer") {
        return {
          error: "Incident can only be assigned to an engineer",
          status: 400,
        };
      }

      // Capture the previous assignee before updating.
      const previousAssigneeId = incident.assignedTo;

      await incident.update({ assignedTo: engineer.id }, { transaction });

      return {
        incident,
        previousAssigneeId,
      };
    });

    if (result.error) {
      return res.status(result.status).json({
        success: false,
        message: result.error,
      });
    }

    // The transaction has committed successfully.

    // The database transaction has committed successfully.
    const { incident, previousAssigneeId } = result;

    // Redis is a cache, not the source of truth.
    // Cache invalidation failures must not fail the API request.
    await invalidateIncidentLists();

    // Socket.IO notifications are best-effort operations.
    // They must never change the result of a successful DB transaction.
    if (isSocketInitialized()) {
      try {
        // Remove previous engineer from the incident room.
        if (previousAssigneeId && previousAssigneeId !== incident.assignedTo) {
          removeUserFromIncidentRoom(previousAssigneeId, incident.id);
        }

        const io = getIO();

        // Notify newly assigned engineer.
        io.to(`user:${incident.assignedTo}`).emit("incident:assigned", {
          message: "An incident has been assigned to you",
          incident,
        });

        // Notify incident reporter.
        io.to(`user:${incident.userId}`).emit("incident:assigned", {
          message: "Your incident has been assigned to an engineer",
          incident,
        });
      } catch (socketError) {
        console.error(
          "Incident assignment notification failed:",
          socketError.message,
        );
      }
    }

    return res.status(200).json({
      success: true,
      message: "Incident assigned successfully",
      data: { incident },
    });
  } catch (error) {
    return next(error);
  }
};
