const mongoose = require('mongoose');
const { AUDIT_RESULTS } = require('../constants/enums');
const { AUDIT_RETENTION_DAYS } = require('../config/env');

// Registro de auditoría: solo se inserta, no existen endpoints para modificarlo ni borrarlo
const auditLogSchema = new mongoose.Schema(
  {
    action: { type: String, required: true, index: true },
    result: { type: String, enum: AUDIT_RESULTS, default: 'success' },
    actorId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
    actorRole: { type: String, default: null },
    targetType: { type: String, default: null },
    targetId: { type: mongoose.Schema.Types.ObjectId, default: null },
    ip: { type: String },
    userAgent: { type: String, maxlength: 300 },
    requestId: { type: String },
    metadata: { type: mongoose.Schema.Types.Mixed },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

// Retención configurable (AUDIT_RETENTION_DAYS)
auditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: AUDIT_RETENTION_DAYS * 24 * 60 * 60 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
