const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const RefreshToken = require('../models/RefreshToken');
const config = require('../config/env');
const { randomToken, sha256 } = require('../utils/crypto');

const ACCESS_COOKIE = 'access_token';
const REFRESH_COOKIE = 'refresh_token';
const MFA_AUDIENCE = `${config.JWT_AUDIENCE}:mfa`;
const DAY_MS = 24 * 60 * 60 * 1000;

// Convierte '15m', '1h', '30s', '7d' a milisegundos
const durationToMs = (value) => {
  const match = /^(\d+)\s*([smhd])$/.exec(String(value).trim());
  if (!match) throw new Error(`Duración inválida: ${value}`);
  const units = { s: 1000, m: 60 * 1000, h: 60 * 60 * 1000, d: DAY_MS };
  return Number(match[1]) * units[match[2]];
};

const ACCESS_TTL_MS = durationToMs(config.ACCESS_TOKEN_TTL);

const JWT_VERIFY_OPTIONS = {
  algorithms: ['HS256'],
  issuer: config.JWT_ISSUER,
};

// ---------- Access token (JWT corto) ----------
const signAccessToken = ({ id, role, tokenVersion = 0 }) =>
  jwt.sign({ role, tv: tokenVersion }, config.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    subject: String(id),
    issuer: config.JWT_ISSUER,
    audience: config.JWT_AUDIENCE,
    expiresIn: Math.floor(ACCESS_TTL_MS / 1000),
    jwtid: crypto.randomUUID(),
  });

const verifyAccessToken = (token) =>
  jwt.verify(token, config.JWT_ACCESS_SECRET, { ...JWT_VERIFY_OPTIONS, audience: config.JWT_AUDIENCE });

// ---------- Token intermedio de MFA (5 minutos, audiencia distinta) ----------
const signMfaToken = ({ id, tokenVersion = 0 }) =>
  jwt.sign({ role: 'admin', tv: tokenVersion, mfa: true }, config.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    subject: String(id),
    issuer: config.JWT_ISSUER,
    audience: MFA_AUDIENCE,
    expiresIn: 5 * 60,
  });

const verifyMfaToken = (token) =>
  jwt.verify(token, config.JWT_ACCESS_SECRET, { ...JWT_VERIFY_OPTIONS, audience: MFA_AUDIENCE });

// ---------- Cookies ----------
const baseCookieOptions = () => ({
  httpOnly: true,
  secure: config.COOKIE_SECURE,
  sameSite: config.COOKIE_SAMESITE,
  domain: config.COOKIE_DOMAIN,
});

const setAuthCookies = (res, { accessToken, refreshToken }) => {
  res.cookie(ACCESS_COOKIE, accessToken, {
    ...baseCookieOptions(),
    path: '/api',
    maxAge: ACCESS_TTL_MS,
  });
  if (refreshToken) {
    res.cookie(REFRESH_COOKIE, refreshToken, {
      ...baseCookieOptions(),
      path: '/api/auth',
      maxAge: config.REFRESH_TOKEN_TTL_DAYS * DAY_MS,
    });
  }
};

const clearAuthCookies = (res) => {
  res.clearCookie(ACCESS_COOKIE, { ...baseCookieOptions(), path: '/api' });
  res.clearCookie(REFRESH_COOKIE, { ...baseCookieOptions(), path: '/api/auth' });
};

// ---------- Refresh tokens (opacos, rotatorios) ----------
const computeExpiry = (familyStartedAt) =>
  new Date(
    Math.min(
      Date.now() + config.REFRESH_TOKEN_TTL_DAYS * DAY_MS,
      familyStartedAt.getTime() + config.MAX_SESSION_DAYS * DAY_MS
    )
  );

const createRefreshToken = async ({ userId, role, req, family, familyStartedAt }) => {
  const raw = randomToken(32);
  const startedAt = familyStartedAt || new Date();
  await RefreshToken.create({
    tokenHash: sha256(raw),
    user: userId,
    role,
    family: family || crypto.randomUUID(),
    familyStartedAt: startedAt,
    expiresAt: computeExpiry(startedAt),
    createdByIp: req?.ip,
    userAgent: req?.get?.('user-agent')?.slice(0, 300),
  });
  return raw;
};

const revokeFamily = (family) =>
  RefreshToken.updateMany({ family, revokedAt: null }, { revokedAt: new Date() });

// ¿El token fue reemplazado por una rotación hace muy poco? (otra pestaña renovó la sesión a la vez)
const isRecentRotation = (doc) =>
  Boolean(doc.replacedBy && doc.revokedAt) &&
  Date.now() - doc.revokedAt.getTime() < config.REFRESH_REUSE_GRACE_SECONDS * 1000;

/**
 * Rota un refresh token. Si se presenta uno ya usado se asume robo y se revoca toda la familia,
 * salvo que se haya rotado hace menos de REFRESH_REUSE_GRACE_SECONDS: eso es una carrera entre
 * pestañas del mismo navegador ('race') y no se emite ni se revoca nada.
 * @returns {{status: 'ok'|'invalid'|'expired'|'reused'|'race', raw?: string, doc?: object}}
 */
const rotateRefreshToken = async (raw, req) => {
  if (!raw || typeof raw !== 'string' || raw.length > 200) return { status: 'invalid' };

  const doc = await RefreshToken.findOne({ tokenHash: sha256(raw) });
  if (!doc) return { status: 'invalid' };

  if (doc.revokedAt) {
    if (isRecentRotation(doc)) return { status: 'race', doc };
    await revokeFamily(doc.family);
    return { status: 'reused', doc };
  }
  if (doc.expiresAt.getTime() <= Date.now()) return { status: 'expired', doc };

  const newRaw = randomToken(32);
  const newHash = sha256(newRaw);

  // Reclamo atómico: si dos peticiones usan el mismo token, solo una gana
  const claimed = await RefreshToken.findOneAndUpdate(
    { _id: doc._id, revokedAt: null },
    { revokedAt: new Date(), replacedBy: newHash }
  );
  if (!claimed) {
    // Otra petición ganó el reclamo en este mismo instante: se aplica la misma regla
    const current = await RefreshToken.findById(doc._id);
    if (current && isRecentRotation(current)) return { status: 'race', doc: current };
    await revokeFamily(doc.family);
    return { status: 'reused', doc };
  }

  await RefreshToken.create({
    tokenHash: newHash,
    user: doc.user,
    role: doc.role,
    family: doc.family,
    familyStartedAt: doc.familyStartedAt,
    expiresAt: computeExpiry(doc.familyStartedAt),
    createdByIp: req?.ip,
    userAgent: req?.get?.('user-agent')?.slice(0, 300),
  });

  return { status: 'ok', raw: newRaw, doc };
};

const revokeRefreshToken = async (raw) => {
  if (!raw || typeof raw !== 'string') return null;
  return RefreshToken.findOneAndUpdate(
    { tokenHash: sha256(raw), revokedAt: null },
    { revokedAt: new Date() }
  );
};

const revokeAllForUser = (userId) =>
  RefreshToken.updateMany({ user: userId, revokedAt: null }, { revokedAt: new Date() });

module.exports = {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  signAccessToken,
  verifyAccessToken,
  signMfaToken,
  verifyMfaToken,
  setAuthCookies,
  clearAuthCookies,
  createRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllForUser,
};
