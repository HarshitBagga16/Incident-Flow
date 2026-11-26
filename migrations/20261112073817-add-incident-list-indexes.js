
"use strict";

export async function up(queryInterface) {
  // Index for incidents reported by a user
  await queryInterface.addIndex(
    "incidents",
    ["userId", "createdAt"],
    {
      name: "incidents_user_created_active_idx",
      where: {
        isArchived: false,
      },
    }
  );

  // Index for incidents assigned to an engineer
  await queryInterface.addIndex(
    "incidents",
    ["assignedTo", "createdAt"],
    {
      name: "incidents_assigned_created_active_idx",
      where: {
        isArchived: false,
      },
    }
  );
}

export async function down(queryInterface) {
  await queryInterface.removeIndex(
    "incidents",
    "incidents_user_created_active_idx"
  );

  await queryInterface.removeIndex(
    "incidents",
    "incidents_assigned_created_active_idx"
  );
}
