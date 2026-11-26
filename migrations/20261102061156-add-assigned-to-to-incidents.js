export async function up(queryInterface, Sequelize) {
  await queryInterface.addColumn("incidents", "assignedTo", {
    type: Sequelize.INTEGER,
    allowNull: true,
    references: {
      model: "users",
      key: "id",
    },
    onUpdate: "CASCADE",
    onDelete: "SET NULL",
  });
}

export async function down(queryInterface, Sequelize) {
  await queryInterface.removeColumn("incidents", "assignedTo");
}