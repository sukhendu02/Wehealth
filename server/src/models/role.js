import { DataTypes } from 'sequelize';
import { db } from '../config/db/index.js';

const Role = db.define(
    'Role',
    {
        id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
        key: { type: DataTypes.STRING(60), allowNull: false, unique: true },
        name: { type: DataTypes.STRING(100), allowNull: false },
        isSystem: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    },
    {
        schema: 'admin',
        tableName: 'roles',
        underscored: true, // isSystem -> is_system, createdAt -> created_at
    }
);

export default Role;