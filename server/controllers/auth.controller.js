const HttpError = require('../utils/httpError');
const { ok, accepted, done } = require('../utils/respond');
const { getModelForRole } = require('../utils/roles');
const { issueCsrfToken } = require('../middlewares/csrf.middleware');
const tokenService = require('../services/token.service');
const mailService = require('../services/mail.service');
const { audit } = require('../services/audit.service');
const {
  BLOCKED_STATUSES,
  assertPasswordPolicy,
  revokeSessions,
  createEmailToken,
  findValidEmailToken,
  consumeEmailToken,
} = require('../services/auth.service');

const GENERIC_EMAIL_MESSAGE = 'Si los datos son válidos, recibirás un correo con las instrucciones.';

// GET /api/auth/csrf
const getCsrfToken = (req, res) => {
  const csrfToken = issueCsrfToken(req, res);
  ok(res, { csrfToken });
};

// POST /api/auth/refresh
const refresh = async (req, res) => {
  const raw = req.cookies?.[tokenService.REFRESH_COOKIE];
  const result = await tokenService.rotateRefreshToken(raw, req);

  if (result.status === 'race') {
    // Otra pestaña acaba de renovar la sesión: el navegador ya tiene las cookies nuevas.
    // No se borran cookies ni se revoca nada; el cliente solo debe reintentar su petición.
    audit(req, 'auth.refresh_race', { result: 'failure', actorId: result.doc.user, actorRole: result.doc.role });
    return res.status(409).json({
      success: false,
      message: 'La sesión se renovó en otra pestaña. Reintenta la solicitud.',
    });
  }

  if (result.status === 'reused') {
    // Posible robo de token: se cierran todas las sesiones de la cuenta
    const Model = getModelForRole(result.doc.role);
    if (Model) await revokeSessions(Model, result.doc.user);
    audit(req, 'auth.refresh_reuse_detected', {
      result: 'denied',
      actorId: result.doc.user,
      actorRole: result.doc.role,
      metadata: { family: result.doc.family },
    });
  }

  if (result.status !== 'ok') {
    tokenService.clearAuthCookies(res);
    return res.status(401).json({ success: false, message: 'Sesión inválida o expirada' });
  }

  const Model = getModelForRole(result.doc.role);
  const account = await Model.findById(result.doc.user).select('+tokenVersion status emailVerified').lean();

  if (!account || BLOCKED_STATUSES.includes(account.status) || !account.emailVerified) {
    await tokenService.revokeRefreshToken(result.raw);
    tokenService.clearAuthCookies(res);
    return res.status(401).json({ success: false, message: 'La cuenta no está habilitada' });
  }

  const accessToken = tokenService.signAccessToken({
    id: account._id,
    role: result.doc.role,
    tokenVersion: account.tokenVersion,
  });
  tokenService.setAuthCookies(res, { accessToken, refreshToken: result.raw });
  return ok(res);
};

// POST /api/auth/logout
const logout = async (req, res) => {
  const revoked = await tokenService.revokeRefreshToken(req.cookies?.[tokenService.REFRESH_COOKIE]);
  tokenService.clearAuthCookies(res);
  const csrfToken = issueCsrfToken(req, res, { rotate: true });
  if (revoked) audit(req, 'auth.logout', { actorId: revoked.user, actorRole: revoked.role });
  ok(res, { csrfToken }, { message: 'Sesión cerrada' });
};

// POST /api/auth/logout-all (protegido)
const logoutAll = async (req, res) => {
  const Model = getModelForRole(req.user.role);
  await revokeSessions(Model, req.user.id);
  tokenService.clearAuthCookies(res);
  const csrfToken = issueCsrfToken(req, res, { rotate: true });
  audit(req, 'auth.logout_all', { targetType: req.user.role, targetId: req.user.id });
  ok(res, { csrfToken }, { message: 'Se cerraron todas las sesiones' });
};

// GET /api/auth/me (protegido)
const me = async (req, res) => {
  const Model = getModelForRole(req.user.role);
  const account = await Model.findById(req.user.id);
  if (!account) throw new HttpError(404, 'Cuenta no encontrada');
  ok(res, { role: req.user.role, user: account });
};

// POST /api/auth/verify-email
const verifyEmail = async (req, res) => {
  const tokenDoc = await consumeEmailToken(req.body.token, 'verify');
  if (!tokenDoc) throw new HttpError(400, 'El enlace es inválido o ya expiró');

  const Model = getModelForRole(tokenDoc.role);
  await Model.updateOne({ _id: tokenDoc.user }, { emailVerified: true });
  audit(req, 'auth.email_verified', {
    actorId: tokenDoc.user,
    actorRole: tokenDoc.role,
    targetType: tokenDoc.role,
    targetId: tokenDoc.user,
  });
  done(res, 'Correo verificado. Ya puedes iniciar sesión.');
};

// POST /api/auth/resend-verification
const resendVerification = async (req, res) => {
  const { email, role } = req.body;
  const Model = getModelForRole(role);
  const account = await Model.findOne({ email });
  if (account && !account.emailVerified) {
    const token = await createEmailToken(account, role, 'verify');
    mailService.sendVerificationEmail(account.email, account.name || account.companyName, token);
  }
  accepted(res, GENERIC_EMAIL_MESSAGE);
};

// POST /api/auth/forgot-password
const forgotPassword = async (req, res) => {
  const { email, role } = req.body;
  const Model = getModelForRole(role);
  const account = await Model.findOne({ email });
  if (account && !BLOCKED_STATUSES.includes(account.status)) {
    const token = await createEmailToken(account, role, 'reset');
    mailService.sendPasswordResetEmail(account.email, account.name || account.companyName, token);
    audit(req, 'auth.password_reset_requested', { actorId: account._id, actorRole: role });
  }
  accepted(res, GENERIC_EMAIL_MESSAGE);
};

// POST /api/auth/reset-password
// El token se consume solo después de validar la contraseña: si no cumple la política, el mismo
// enlace sigue sirviendo para intentarlo de nuevo.
const resetPassword = async (req, res) => {
  const invalidLink = () => new HttpError(400, 'El enlace es inválido o ya expiró');

  const tokenDoc = await findValidEmailToken(req.body.token, 'reset');
  if (!tokenDoc) throw invalidLink();

  const Model = getModelForRole(tokenDoc.role);
  const account = await Model.findById(tokenDoc.user).select('+password');
  if (!account) throw invalidLink();

  await assertPasswordPolicy(req.body.password, {
    email: account.email,
    name: account.name || account.companyName,
  });

  // Consumo atómico: si otra petición usó el enlace entretanto, esta falla
  if (!(await consumeEmailToken(req.body.token, 'reset'))) throw invalidLink();

  account.password = req.body.password;
  // Restablecer por correo demuestra la titularidad del correo
  account.emailVerified = true;
  account.failedLoginAttempts = 0;
  account.lockUntil = null;
  await account.save();
  await revokeSessions(Model, account._id);
  mailService.sendPasswordChangedEmail(account.email, account.name || account.companyName);

  audit(req, 'auth.password_reset', {
    actorId: account._id,
    actorRole: tokenDoc.role,
    targetType: tokenDoc.role,
    targetId: account._id,
  });
  done(res, 'Contraseña actualizada. Inicia sesión de nuevo.');
};

// POST /api/auth/change-password (protegido, exige la contraseña actual)
const changePassword = async (req, res) => {
  const Model = getModelForRole(req.user.role);
  const account = await Model.findById(req.user.id).select('+password +failedLoginAttempts +lockUntil');
  if (!account) throw new HttpError(404, 'Cuenta no encontrada');

  // Comparte el contador de intentos con el login: con una sesión robada no se puede adivinar la contraseña
  if (account.isLocked()) {
    audit(req, 'auth.password_change', { result: 'denied', metadata: { reason: 'locked' } });
    throw new HttpError(429, 'Demasiados intentos fallidos. Intenta de nuevo más tarde.');
  }

  const valid = await account.comparePassword(req.body.currentPassword);
  if (!valid) {
    const { locked, attempts } = await account.registerFailedLogin();
    audit(req, locked ? 'auth.account_locked' : 'auth.password_change', {
      result: 'failure',
      metadata: { reason: 'bad_current_password', attempts },
    });
    throw new HttpError(400, 'La contraseña actual no es correcta');
  }
  if (req.body.currentPassword === req.body.newPassword) {
    throw new HttpError(400, 'La nueva contraseña debe ser distinta a la actual');
  }
  await assertPasswordPolicy(req.body.newPassword, {
    email: account.email,
    name: account.name || account.companyName,
  });

  account.password = req.body.newPassword;
  account.failedLoginAttempts = 0;
  account.lockUntil = null;
  account.$locals.skipPasswordChangedAt = false;
  await account.save();
  await revokeSessions(Model, account._id);
  tokenService.clearAuthCookies(res);
  mailService.sendPasswordChangedEmail(account.email, account.name || account.companyName);

  audit(req, 'auth.password_change', { targetType: req.user.role, targetId: account._id });
  done(res, 'Contraseña actualizada. Inicia sesión de nuevo.');
};

module.exports = {
  getCsrfToken,
  refresh,
  logout,
  logoutAll,
  me,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  changePassword,
};
