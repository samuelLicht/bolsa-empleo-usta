const logger = require('../utils/logger');

// Middleware de manejo de errores globales: nunca expone detalles internos al cliente
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let statusCode = 500;
  let message = 'Error interno del servidor';
  let details;

  if (err.expose && err.statusCode) {
    // HttpError propio o errores de body-parser (JSON mal formado, cuerpo demasiado grande)
    statusCode = err.statusCode;
    message = err.name === 'HttpError' ? err.message : statusCode === 413 ? 'Solicitud demasiado grande' : 'Solicitud inválida';
    details = err.details;
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = 'Identificador o valor inválido';
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Datos inválidos';
    details = Object.values(err.errors || {}).map((e) => ({ field: e.path, message: e.message }));
  } else if (err.code === 11000) {
    statusCode = 409;
    message = 'El recurso ya existe';
  }

  if (statusCode >= 500) {
    logger.error({ err, requestId: req.id }, 'Error no controlado');
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(details ? { errors: details } : {}),
    ...(statusCode >= 500 && req.id ? { requestId: String(req.id) } : {}),
  });
};

// Middleware para rutas no encontradas (sin reflejar la URL solicitada)
const notFound = (req, res) => {
  res.status(404).json({ success: false, message: 'Ruta no encontrada' });
};

module.exports = { errorHandler, notFound };
