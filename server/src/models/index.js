import AdminUser from './adminUser.js';
import Role from './role.js';

// Associations live in one place
Role.hasMany(AdminUser, { foreignKey: 'roleId', as: 'users' });
AdminUser.belongsTo(Role, { foreignKey: 'roleId', as: 'role' });

export { AdminUser, Role };