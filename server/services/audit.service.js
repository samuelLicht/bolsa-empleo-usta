const mongoose = require('mongoose');
const AuditLog = require('../models/AuditLog');
const logger = require('../utils/logger');

const toObjectId = (value) =>
  value && mongoose.isValidObjectId(value) ? new mongoose.Types.ObjectId(String(value)) : null;

// Elimina saltos de línea y caracteres de control (previene Log Injection)
const clean = (value, max = 300) =>
  typeof value === 'string' ? value.replace(/[\r\n\t\x00-\x1f\x7f]/g, ' ').slice(0, max) : value;

/**
 * Registra un evento de auditoría. Nunca lanza errores: si falla, queda en el log de la aplicación.
 * @param {import('express').Request} req
 * @param {string} action Ej: auth.login, company.approve
 * @param {object} data { result, actorId, actorRole, targetType, targetId, metadata }
 */
const audit = async (req, action, data = {}) => {
  const entry = {
    action,
    result: data.result || 'success',
    actorId: toObjectId(data.actorId ?? req?.user?.id),
    actorRole: data.actorRole ?? req?.user?.role ?? null,
    targetType: data.targetType || null,
    targetId: toObjectId(data.targetId),
    ip: req?.ip,
    userAgent: clean(req?.get?.('user-agent')),
    requestId: req?.id ? String(req.id) : undefined,
    metadata: data.metadata,
  };

  try {
    await AuditLog.create(entry);
  } catch (error) {
    logger.error({ err: error.message, action }, 'No se pudo registrar el evento de auditoría');
  }

  const level = entry.result === 'success' ? 'info' : 'warn';
  logger[level]({ audit: { ...entry, actorId: String(entry.actorId || '') } }, `audit ${action}`);
};

module.exports = { audit };
