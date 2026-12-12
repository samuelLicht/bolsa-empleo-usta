const mongoose = require('mongoose');
const { ADMIN_STATUSES } = require('../constants/enums');
const accountSecurity = require('./plugins/accountSecurity');

// Los administradores solo se crean con el script `npm run create-admin`
const adminSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'El nombre es obligatorio'],
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: [true, 'El email es obligatorio'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    status: { type: String, enum: ADMIN_STATUSES, default: 'Activo' },
    // Secreto TOTP cifrado con AES-256-GCM (DATA_ENCRYPTION_KEY)
    mfaSecret: { type: String, select: false },
    mfaEnabled: { type: Boolean, default: false },
    // Último paso TOTP usado: impide reutilizar el mismo código
    mfaLastUsedStep: { type: Number, select: false },
  },
  { timestamps: true }
);

adminSchema.plugin(accountSecurity);

module.exports = mongoose.model('Admin', adminSchema);
