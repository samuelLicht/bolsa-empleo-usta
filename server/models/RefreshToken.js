const mongoose = require('mongoose');
const { ROLES } = require('../constants/enums');

// Refresh tokens opacos. Solo se guarda el hash SHA-256, nunca el token en claro.
const refreshTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    role: { type: String, enum: ROLES, required: true },
    // Todos los tokens rotados desde un mismo login comparten familia
    family: { type: String, required: true, index: true },
    // Inicio de la sesión original: limita la duración máxima aunque se siga rotando
    familyStartedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    replacedBy: { type: String, default: null },
    createdByIp: { type: String },
    userAgent: { type: String, maxlength: 300 },
  },
  { timestamps: true }
);

// MongoDB elimina automáticamente los tokens vencidos
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('RefreshToken', refreshTokenSchema);
