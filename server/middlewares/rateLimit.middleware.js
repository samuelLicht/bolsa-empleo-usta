const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { RATE_LIMITS } = require('../config/env');
const { audit } = require('../services/audit.service');
const { REFRESH_COOKIE } = require('../services/token.service');
const { sha256 } = require('../utils/crypto');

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

const ipKey = (req) => ipKeyGenerator(req.ip);

const emailKey = (req) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
  return `${ipKey(req)}:${email}`;
};

// Cada refresh token es de un solo uso: limitar por token no frena a los usuarios que comparten IP
const refreshKey = (req) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  return typeof token === 'string' && token.length > 0 && token.length <= 200
    ? `rt:${sha256(token)}`
    : `ip:${ipKey(req)}`;
};

// Solo se usa después de verifyToken, así que req.user siempre existe
const userKey = (req) => `user:${req.user.id}`;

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

// Límite general por IP para toda la API (respaldo alto: una IP puede ser todo el campus)
const globalLimiter = build('global', 15 * MINUTE, RATE_LIMITS.GLOBAL_IP);

// Límite por usuario autenticado (se aplica dentro de `protect`)
const userLimiter = build('user', 15 * MINUTE, RATE_LIMITS.USER, userKey);

// Login: por IP + correo (fuerza bruta contra una cuenta) y por IP (password spraying / credential stuffing)
const loginLimiter = build('login', 15 * MINUTE, RATE_LIMITS.LOGIN, emailKey);
const loginIpLimiter = build('login-ip', 15 * MINUTE, RATE_LIMITS.LOGIN_IP);

// Registro y acciones que envían correos
const registerLimiter = build('register', 60 * MINUTE, RATE_LIMITS.REGISTER);
const emailActionLimiter = build('email-action', 60 * MINUTE, RATE_LIMITS.EMAIL_ACTION, emailKey);

// Endpoints con token de correo (verificación, restablecer) y cambio de contraseña
const tokenLimiter = build('token', 15 * MINUTE, RATE_LIMITS.TOKEN);

// Segundo paso del login de administrador (además del bloqueo por cuenta)
const mfaLimiter = build('mfa', 15 * MINUTE, RATE_LIMITS.MFA);

// Renovación de sesión: por refresh token
const refreshLimiter = build('refresh', 15 * MINUTE, RATE_LIMITS.REFRESH, refreshKey);

module.exports = {
  globalLimiter,
  userLimiter,
  loginLimiter,
  loginIpLimiter,
  registerLimiter,
  emailActionLimiter,
  tokenLimiter,
  mfaLimiter,
  refreshLimiter,
};
