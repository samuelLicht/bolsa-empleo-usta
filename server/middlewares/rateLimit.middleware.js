const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { audit } = require('../services/audit.service');

const MINUTE = 60 * 1000;

const handler = (req, res, next, options) => {
  audit(req, 'security.rate_limited', {
    result: 'denied',
    metadata: { path: req.originalUrl.slice(0, 200), limiter: options.identifier },
  });
  res.status(options.statusCode).json({
    success: false,
    message: 'Demasiadas solicitudes. Intenta de nuevo más tarde.',
  });
};

const emailKey = (req) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
  return `${ipKeyGenerator(req.ip)}:${email}`;
};

const build = (identifier, windowMs, limit, keyGenerator) =>
  rateLimit({
    identifier,
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler,
    ...(keyGenerator ? { keyGenerator } : {}),
  });

// Límite general por IP para toda la API
const globalLimiter = build('global', 15 * MINUTE, 500);

// Login: por IP + correo (fuerza bruta) y por IP (password spraying / credential stuffing)
const loginLimiter = build('login', 15 * MINUTE, 10, emailKey);
const loginIpLimiter = build('login-ip', 15 * MINUTE, 50);

// Registro y acciones que envían correos
const registerLimiter = build('register', 60 * MINUTE, 10);
const emailActionLimiter = build('email-action', 60 * MINUTE, 5, emailKey);

// Endpoints de tokens (refresh, verificación, reset, MFA)
const tokenLimiter = build('token', 15 * MINUTE, 60);

module.exports = {
  globalLimiter,
  loginLimiter,
  loginIpLimiter,
  registerLimiter,
  emailActionLimiter,
  tokenLimiter,
};
