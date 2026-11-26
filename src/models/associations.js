import User from "./User.js";
import Incident from "./Incident.js";

User.hasMany(Incident, {
  foreignKey: "userId",
  as: "incidents",
});

Incident.belongsTo(User, {
  foreignKey: "userId",
  as: "reporter",
});

User.hasMany(Incident, {
  foreignKey: "assignedTo",
  as: "assignedIncidents",
});

Incident.belongsTo(User, {
  foreignKey: "assignedTo",
  as: "assignee",
});

export { User, Incident };
