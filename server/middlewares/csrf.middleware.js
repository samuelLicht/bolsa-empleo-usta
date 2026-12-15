const { doubleCsrf } = require('csrf-csrf');
const config = require('../config/env');
const { randomToken } = require('../utils/crypto');
const { audit } = require('../services/audit.service');

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

// Prefijo __Host- cuando es posible (requiere Secure, path=/ y sin Domain)
const useHostPrefix = config.COOKIE_SECURE && !config.COOKIE_DOMAIN;
const SID_COOKIE = useHostPrefix ? '__Host-usta.sid' : 'usta.sid';
const CSRF_COOKIE = useHostPrefix ? '__Host-usta.x-csrf-token' : 'usta.x-csrf-token';

const cookieOptions = {
  httpOnly: true,
  secure: config.COOKIE_SECURE,
  sameSite: config.COOKIE_SAMESITE,
  path: '/',
  domain: config.COOKIE_DOMAIN,
};

// Patrón Signed Double Submit Cookie (OWASP), ligado a un identificador de sesión aleatorio
const { generateCsrfToken, validateRequest } = doubleCsrf({
  getSecret: () => config.CSRF_SECRET,
  getSessionIdentifier: (req) => req.cookies?.[SID_COOKIE] || '',
  cookieName: CSRF_COOKIE,
  cookieOptions,
  getCsrfTokenFromRequest: (req) => req.headers['x-csrf-token'],
});

/**
 * Emite un token CSRF. Con rotate=true se genera un identificador de sesión nuevo
 * (se usa al iniciar y cerrar sesión para evitar fijación de sesión).
 */
const issueCsrfToken = (req, res, { rotate = false } = {}) => {
  if (rotate || !req.cookies?.[SID_COOKIE]) {
    const sid = randomToken(24);
    res.cookie(SID_COOKIE, sid, cookieOptions);
    req.cookies = { ...(req.cookies || {}), [SID_COOKIE]: sid };
  }
  return generateCsrfToken(req, res, { overwrite: true });
};

// Rechaza solicitudes que cambian estado desde orígenes no permitidos
const verifyOrigin = (req, res, next) => {
  if (SAFE_METHODS.includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin && !config.CORS_ORIGINS.includes(origin)) {
    audit(req, 'security.origin_rejected', { result: 'denied', metadata: { origin: origin.slice(0, 200) } });
    return res.status(403).json({ success: false, message: 'Origen no permitido' });
  }
  return next();
};

const csrfProtection = (req, res, next) => {
  if (SAFE_METHODS.includes(req.method)) return next();
  if (req.cookies?.[SID_COOKIE] && validateRequest(req)) return next();
  audit(req, 'security.csrf_rejected', { result: 'denied', metadata: { path: req.originalUrl.slice(0, 200) } });
  return res.status(403).json({
    success: false,
    message: 'Token CSRF inválido o ausente. Solicita uno nuevo en GET /api/auth/csrf',
  });
};

module.exports = { issueCsrfToken, verifyOrigin, csrfProtection, SID_COOKIE, CSRF_COOKIE };
