const roles = [
  { key: 'super_admin', name: 'Super Admin' },
  { key: 'manager', name: 'Manager' },
  { key: 'admin', name: 'Admin' },
  { key: 'IT', name: 'IT' },
  { key: 'outlet_manager', name: 'Outlet Manager' },
  { key: 'kitchen_head', name: 'Kitchen Head' },
  { key: 'support_agent', name: 'Support Agent' },
  { key: 'marketing', name: 'Marketing Team' },

];

const table = { tableName: 'roles', schema: 'admin' };

export async function up(queryInterface) {
  // id and timestamps come from column defaults
  await queryInterface.bulkInsert(table, roles.map((role) => ({ ...role, is_system: true })));
}

export async function down(queryInterface) {
  await queryInterface.bulkDelete(table, { key: roles.map((role) => role.key) });
}