
"use strict";

export async function up(queryInterface) {
  // Ensure the trigram extension exists
  await queryInterface.sequelize.query(`
    CREATE EXTENSION IF NOT EXISTS pg_trgm;
  `);

  // GIN trigram index for incident titles
  await queryInterface.sequelize.query(`
    CREATE INDEX incidents_title_trgm_active_idx
    ON incidents
    USING GIN ("title" gin_trgm_ops)
    WHERE "isArchived" = false;
  `);

  // GIN trigram index for incident descriptions
  await queryInterface.sequelize.query(`
    CREATE INDEX incidents_description_trgm_active_idx
    ON incidents
    USING GIN ("description" gin_trgm_ops)
    WHERE "isArchived" = false;
  `);
}

export async function down(queryInterface) {
  await queryInterface.sequelize.query(`
    DROP INDEX IF EXISTS incidents_title_trgm_active_idx;
  `);

  await queryInterface.sequelize.query(`
    DROP INDEX IF EXISTS incidents_description_trgm_active_idx;
  `);
}
