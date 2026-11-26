import { createHash } from "node:crypto";

export const incidentListCacheKey = (user, query, version) => {
  const normalizedQuery = {
    search: query.search?.trim() || "",
    status: query.status || "",
    severity: query.severity || "",
    page: Number(query.page) || 1,
    limit: Number(query.limit) || 10,
  };

  const queryHash = createHash("sha256")
    .update(JSON.stringify(normalizedQuery))
    .digest("hex");

  return `incidents:list:version:${version}:user:${user.sub}:role:${user.role}:${queryHash}`;
};

export const incidentDetailCacheKey = (user, incidentId) => {
  return `incidents:detail:user:${user.sub}:role:${user.role}:id:${incidentId}`;
};