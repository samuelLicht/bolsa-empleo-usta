const mongoose = require('mongoose');
const { ROLES, EMAIL_TOKEN_TYPES } = require('../constants/enums');

// Tokens de un solo uso para verificación de correo y recuperación de contraseña
const emailTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, required: true },
    role: { type: String, enum: ROLES, required: true },
    type: { type: String, enum: EMAIL_TOKEN_TYPES, required: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

emailTokenSchema.index({ user: 1, type: 1 });
emailTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('EmailToken', emailTokenSchema);
