const HttpError = require('../utils/httpError');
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
  consumeEmailToken,
} = require('../services/auth.service');

const GENERIC_EMAIL_RESPONSE = {
  success: true,
  message: 'Si los datos son válidos, recibirás un correo con las instrucciones.',
};

// GET /api/auth/csrf
const getCsrfToken = (req, res) => {
  const csrfToken = issueCsrfToken(req, res);
  res.status(200).json({ success: true, csrfToken });
};

// POST /api/auth/refresh
const refresh = async (req, res) => {
  const raw = req.cookies?.[tokenService.REFRESH_COOKIE];
  const result = await tokenService.rotateRefreshToken(raw, req);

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
  return res.status(200).json({ success: true });
};

// POST /api/auth/logout
const logout = async (req, res) => {
  const revoked = await tokenService.revokeRefreshToken(req.cookies?.[tokenService.REFRESH_COOKIE]);
  tokenService.clearAuthCookies(res);
  const csrfToken = issueCsrfToken(req, res, { rotate: true });
  if (revoked) audit(req, 'auth.logout', { actorId: revoked.user, actorRole: revoked.role });
  res.status(200).json({ success: true, message: 'Sesión cerrada', csrfToken });
};

// POST /api/auth/logout-all (protegido)
const logoutAll = async (req, res) => {
  const Model = getModelForRole(req.user.role);
  await revokeSessions(Model, req.user.id);
  tokenService.clearAuthCookies(res);
  const csrfToken = issueCsrfToken(req, res, { rotate: true });
  audit(req, 'auth.logout_all', { targetType: req.user.role, targetId: req.user.id });
  res.status(200).json({ success: true, message: 'Se cerraron todas las sesiones', csrfToken });
};

// GET /api/auth/me (protegido)
const me = async (req, res) => {
  const Model = getModelForRole(req.user.role);
  const account = await Model.findById(req.user.id);
  if (!account) throw new HttpError(404, 'Cuenta no encontrada');
  res.status(200).json({ success: true, role: req.user.role, user: account });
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
  res.status(200).json({ success: true, message: 'Correo verificado. Ya puedes iniciar sesión.' });
};

// POST /api/auth/resend-verification
const resendVerification = async (req, res) => {
  const { email, role } = req.body;
  const Model = getModelForRole(role);
  const account = await Model.findOne({ email });
  if (account && !account.emailVerified) {
    const token = await createEmailToken(account, role, 'verify');
    await mailService.sendVerificationEmail(account.email, account.name || account.companyName, token);
  }
  res.status(202).json(GENERIC_EMAIL_RESPONSE);
};

// POST /api/auth/forgot-password
const forgotPassword = async (req, res) => {
  const { email, role } = req.body;
  const Model = getModelForRole(role);
  const account = await Model.findOne({ email });
  if (account && !BLOCKED_STATUSES.includes(account.status)) {
    const token = await createEmailToken(account, role, 'reset');
    await mailService.sendPasswordResetEmail(account.email, account.name || account.companyName, token);
    audit(req, 'auth.password_reset_requested', { actorId: account._id, actorRole: role });
  }
  res.status(202).json(GENERIC_EMAIL_RESPONSE);
};

// POST /api/auth/reset-password
const resetPassword = async (req, res) => {
  const tokenDoc = await consumeEmailToken(req.body.token, 'reset');
  if (!tokenDoc) throw new HttpError(400, 'El enlace es inválido o ya expiró');

  const Model = getModelForRole(tokenDoc.role);
  const account = await Model.findById(tokenDoc.user).select('+password');
  if (!account) throw new HttpError(400, 'El enlace es inválido o ya expiró');

  await assertPasswordPolicy(req.body.password, {
    email: account.email,
    name: account.name || account.companyName,
  });

  account.password = req.body.password;
  // Restablecer por correo demuestra la titularidad del correo
  account.emailVerified = true;
  account.failedLoginAttempts = 0;
  account.lockUntil = null;
  await account.save();
  await revokeSessions(Model, account._id);
  await mailService.sendPasswordChangedEmail(account.email, account.name || account.companyName);

  audit(req, 'auth.password_reset', {
    actorId: account._id,
    actorRole: tokenDoc.role,
    targetType: tokenDoc.role,
    targetId: account._id,
  });
  res.status(200).json({ success: true, message: 'Contraseña actualizada. Inicia sesión de nuevo.' });
};

// POST /api/auth/change-password (protegido, exige la contraseña actual)
const changePassword = async (req, res) => {
  const Model = getModelForRole(req.user.role);
  const account = await Model.findById(req.user.id).select('+password');
  if (!account) throw new HttpError(404, 'Cuenta no encontrada');

  const valid = await account.comparePassword(req.body.currentPassword);
  if (!valid) {
    audit(req, 'auth.password_change', { result: 'failure', metadata: { reason: 'bad_current_password' } });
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
  account.$locals.skipPasswordChangedAt = false;
  await account.save();
  await revokeSessions(Model, account._id);
  tokenService.clearAuthCookies(res);
  await mailService.sendPasswordChangedEmail(account.email, account.name || account.companyName);

  audit(req, 'auth.password_change', { targetType: req.user.role, targetId: account._id });
  res.status(200).json({ success: true, message: 'Contraseña actualizada. Inicia sesión de nuevo.' });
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
