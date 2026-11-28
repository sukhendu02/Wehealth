const SCHEMA = 'admin'; // admin tables live apart from the existing tables in "public"
const table = (tableName) => ({ tableName, schema: SCHEMA });

export async function up(queryInterface, Sequelize) {
  const { DataTypes, literal } = Sequelize;

  const id = { type: DataTypes.UUID, primaryKey: true, defaultValue: literal('gen_random_uuid()') };
  const timestamps = {
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: literal('now()') },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: literal('now()') },
  };

  await queryInterface.sequelize.transaction(async (transaction) => {
    await queryInterface.createSchema(SCHEMA, { transaction }); // no-op if it already exists

    await queryInterface.createTable(
      table('roles'),
      {
        id,
        key: { type: DataTypes.STRING(60), allowNull: false, unique: true },
        name: { type: DataTypes.STRING(100), allowNull: false },
        is_system: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
        ...timestamps,
      },
      { transaction }
    );

    await queryInterface.createTable(
      table('admin_users'),
      {
        id,
        email: { type: DataTypes.STRING(255), allowNull: false },
        password_hash: { type: DataTypes.STRING(255) },
        full_name: { type: DataTypes.STRING(150), allowNull: false },
        phone: { type: DataTypes.STRING(20) },
        status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'invited' },
        role_id: {
          type: DataTypes.UUID,
          allowNull: false,
          references: { model: table('roles'), key: 'id' },
        },
        last_login_at: { type: DataTypes.DATE },
        ...timestamps,
        deleted_at: { type: DataTypes.DATE }, // soft delete
      },
      { transaction }
    );

    // Unique email, ignoring case and soft-deleted rows
    await queryInterface.sequelize.query(
      `CREATE UNIQUE INDEX admin_users_email_uq ON ${SCHEMA}.admin_users (lower(email)) WHERE deleted_at IS NULL`,
      { transaction }
    );
  });
}

export async function down(queryInterface) {
  await queryInterface.sequelize.transaction(async (transaction) => {
    await queryInterface.dropTable(table('admin_users'), { transaction });
    await queryInterface.dropTable(table('roles'), { transaction });
  });
}