const mongoose = require('mongoose');
const EmailToken = require('../models/EmailToken');
const HttpError = require('../utils/httpError');
const { checkPasswordPolicy, verifyDummy, hashPassword } = require('../utils/password');
const { randomToken, sha256 } = require('../utils/crypto');
const { audit } = require('./audit.service');
const tokenService = require('./token.service');
const { issueCsrfToken } = require('../middlewares/csrf.middleware');

const GENERIC_LOGIN_ERROR =
  'Credenciales incorrectas. Después de varios intentos fallidos la cuenta se bloquea temporalmente.';
const { BLOCKED_STATUSES } = require('../constants/enums');

const EMAIL_TOKEN_TTL = {
  verify: 24 * 60 * 60 * 1000, // 24 horas
  reset: 30 * 60 * 1000, // 30 minutos
};

const assertPasswordPolicy = async (password, context) => {
  const error = await checkPasswordPolicy(password, context);
  if (error) throw new HttpError(400, error, [{ field: 'body.password', message: error }]);
};

// Igualar el costo de una respuesta cuando no se crea la cuenta (evita enumeración por tiempo)
const simulatePasswordHash = (password) => hashPassword(typeof password === 'string' ? password : 'x');

/**
 * Login con correo y contraseña. Respuestas genéricas, bloqueo progresivo y auditoría.
 * Devuelve el documento de la cuenta (con tokenVersion) si las credenciales son válidas.
 */
const loginWithPassword = async ({ Model, role, email, password, req }) => {
  const account = await Model.findOne({ email }).select(
    '+password +tokenVersion +failedLoginAttempts +lockUntil'
  );

  if (!account) {
    await verifyDummy(password);
    audit(req, 'auth.login', { result: 'failure', actorRole: role, metadata: { reason: 'unknown_account' } });
    throw new HttpError(401, GENERIC_LOGIN_ERROR);
  }

  const auditBase = { actorId: account._id, actorRole: role, targetType: role, targetId: account._id };

  if (account.isLocked()) {
    await verifyDummy(password);
    audit(req, 'auth.login', { ...auditBase, result: 'denied', metadata: { reason: 'locked' } });
    throw new HttpError(401, GENERIC_LOGIN_ERROR);
  }

  const valid = await account.comparePassword(password);
  if (!valid) {
    const { locked, attempts } = await account.registerFailedLogin();
    audit(req, locked ? 'auth.account_locked' : 'auth.login', {
      ...auditBase,
      result: 'failure',
      metadata: { reason: 'bad_password', attempts },
    });
    throw new HttpError(401, GENERIC_LOGIN_ERROR);
  }

  if (BLOCKED_STATUSES.includes(account.status)) {
    audit(req, 'auth.login', { ...auditBase, result: 'denied', metadata: { reason: `status_${account.status}` } });
    throw new HttpError(403, 'La cuenta no está habilitada. Contacta al administrador.');
  }
  if (!account.emailVerified) {
    audit(req, 'auth.login', { ...auditBase, result: 'denied', metadata: { reason: 'email_not_verified' } });
    throw new HttpError(403, 'Debes verificar tu correo antes de iniciar sesión.');
  }

  await account.registerSuccessfulLogin();
  return account;
};

/**
 * Crea la sesión: access token + refresh token en cookies HttpOnly y nuevo token CSRF
 * (se rota el identificador de sesión para evitar fijación de sesión).
 */
const startSession = async (req, res, account, role) => {
  const accessToken = tokenService.signAccessToken({
    id: account._id,
    role,
    tokenVersion: account.tokenVersion || 0,
  });
  const refreshToken = await tokenService.createRefreshToken({ userId: account._id, role, req });
  tokenService.setAuthCookies(res, { accessToken, refreshToken });
  const csrfToken = issueCsrfToken(req, res, { rotate: true });
  audit(req, 'auth.login', { actorId: account._id, actorRole: role, targetType: role, targetId: account._id });
  return csrfToken;
};

// Invalida todas las sesiones de una cuenta (tokens de acceso y refresh)
const revokeSessions = async (Model, accountId) => {
  await Model.updateOne({ _id: accountId }, { $inc: { tokenVersion: 1 } });
  await tokenService.revokeAllForUser(accountId);
};

// Token de un solo uso para correo. Invalida los anteriores del mismo tipo.
const createEmailToken = async (account, role, type) => {
  await EmailToken.updateMany({ user: account._id, type, usedAt: null }, { usedAt: new Date() });
  const raw = randomToken(32);
  await EmailToken.create({
    tokenHash: sha256(raw),
    user: account._id,
    role,
    type,
    expiresAt: new Date(Date.now() + EMAIL_TOKEN_TTL[type]),
  });
  return raw;
};

const validTokenFilter = (raw, type) => ({
  tokenHash: sha256(raw),
  type,
  usedAt: null,
  expiresAt: mongoose.trusted({ $gt: new Date() }),
});

// Consulta sin consumir: permite validar los datos antes de gastar el token
const findValidEmailToken = (raw, type) => EmailToken.findOne(validTokenFilter(raw, type)).lean();

// Consumo atómico: el token solo funciona una vez y dentro de su vigencia
const consumeEmailToken = (raw, type) =>
  EmailToken.findOneAndUpdate(validTokenFilter(raw, type), { usedAt: new Date() });

module.exports = {
  GENERIC_LOGIN_ERROR,
  BLOCKED_STATUSES,
  assertPasswordPolicy,
  simulatePasswordHash,
  loginWithPassword,
  startSession,
  revokeSessions,
  createEmailToken,
  findValidEmailToken,
  consumeEmailToken,
};
