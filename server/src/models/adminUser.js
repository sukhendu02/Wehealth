import { DataTypes } from 'sequelize';
import { db } from '../config/db/index.js';

export const ADMIN_USER_STATUSES = ['invited', 'active', 'suspended'];

const AdminUser = db.define(
    'AdminUser',
    {
        id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },

        email: {
            type: DataTypes.STRING(255),
            allowNull: false,
            validate: { isEmail: true },
            // Always stored lower-case so it matches the unique index on lower(email)
            set(value) {
                this.setDataValue('email', String(value).trim().toLowerCase());
            },
        },

        passwordHash: { type: DataTypes.STRING(255) }, // store a bcrypt/argon2 hash, never the password

        firstName: { type: DataTypes.STRING(150), allowNull: false },

        lastName: { type: DataTypes.STRING(150), allowNull: false },


        phone: { type: DataTypes.STRING(20) },

        status: {
            type: DataTypes.STRING(20),
            allowNull: false,
            defaultValue: 'invited',
            validate: { isIn: [ADMIN_USER_STATUSES] },
        },

        roleId: { type: DataTypes.UUID, allowNull: false },

        lastLoginAt: { type: DataTypes.DATE },
    },
    {
        schema: 'admin',
        tableName: 'admin_users',
        underscored: true, // fullName -> full_name, createdAt -> created_at ...
        paranoid: true,    // destroy() sets deleted_at instead of deleting the row

        // The password hash is left out of every query unless you ask for it
        defaultScope: { attributes: { exclude: ['passwordHash'] } },
        scopes: {
            withPassword: {}, // AdminUser.scope('withPassword').findOne(...) for login checks
        },
    }
);

// Never leak the hash in JSON responses, even for a freshly created instance
AdminUser.prototype.toJSON = function () {
    const values = { ...this.get() };
    delete values.passwordHash;
    return values;
};

export default AdminUser;