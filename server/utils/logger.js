const pino = require('pino');
const { LOG_LEVEL } = require('../config/env');

// Logger estructurado. Nunca debe registrar contraseñas, tokens ni cookies.
const logger = pino({
  level: LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-csrf-token"]',
      'res.headers["set-cookie"]',
      '*.password',
      '*.newPassword',
      '*.token',
      '*.code',
      '*.refreshToken',
      '*.accessToken',
    ],
    censor: '[REDACTED]',
  },
});

module.exports = logger;
