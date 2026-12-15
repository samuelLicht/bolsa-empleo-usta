const mongoose = require('mongoose');
const { verifySync } = require('otplib');
const Admin = require('../models/Admin');
const Company = require('../models/Company');
const Student = require('../models/Student');
const JobOffer = require('../models/JobOffer');
const HttpError = require('../utils/httpError');
const { ok, paginated } = require('../utils/respond');
const config = require('../config/env');
const { decrypt } = require('../utils/crypto');
const tokenService = require('../services/token.service');
const mailService = require('../services/mail.service');
const { audit } = require('../services/audit.service');
const { loginWithPassword, startSession, revokeSessions } = require('../services/auth.service');

const MFA_COOKIE = 'mfa_pending';
const MFA_COOKIE_PATH = '/api/admin/login';

const mfaCookieOptions = {
  httpOnly: true,
  secure: config.COOKIE_SECURE,
  sameSite: config.COOKIE_SAMESITE,
  domain: config.COOKIE_DOMAIN,
  path: MFA_COOKIE_PATH,
};

// POST /api/admin/login (paso 1: contraseña). La sesión solo se crea tras el MFA.
const login = async (req, res) => {
  const { email, password } = req.body;
  const admin = await loginWithPassword({ Model: Admin, role: 'admin', email, password, req });

  if (!admin.mfaEnabled) {
    audit(req, 'admin.login', { result: 'denied', actorId: admin._id, metadata: { reason: 'mfa_not_configured' } });
    throw new HttpError(403, 'La cuenta de administrador no tiene MFA configurado');
  }

  const mfaToken = tokenService.signMfaToken({ id: admin._id, tokenVersion: admin.tokenVersion });
  res.cookie(MFA_COOKIE, mfaToken, { ...mfaCookieOptions, maxAge: 5 * 60 * 1000 });
  ok(res, { mfaRequired: true }, { message: 'Ingresa el código de tu aplicación autenticadora' });
};

// POST /api/admin/login/mfa (paso 2: código TOTP)
const loginMfa = async (req, res) => {
  const invalid = () => new HttpError(401, 'Código inválido o sesión de verificación expirada');

  let payload;
  try {
    payload = tokenService.verifyMfaToken(req.cookies?.[MFA_COOKIE]);
  } catch {
    throw invalid();
  }

  const admin = await Admin.findById(payload.sub).select(
    '+mfaSecret +mfaLastUsedStep +tokenVersion +failedLoginAttempts +lockUntil'
  );
  if (!admin || admin.tokenVersion !== payload.tv || admin.status !== 'Activo' || !admin.mfaSecret) {
    throw invalid();
  }
  if (admin.isLocked()) throw invalid();

  const result = verifySync({ secret: decrypt(admin.mfaSecret), token: req.body.code, epochTolerance: 30 });

  // Impide reutilizar un código ya usado (replay) con una actualización condicionada
  const accepted =
    result.valid &&
    (await Admin.findOneAndUpdate(
      {
        _id: admin._id,
        $or: [
          { mfaLastUsedStep: mongoose.trusted({ $exists: false }) },
          { mfaLastUsedStep: mongoose.trusted({ $lt: result.timeStep }) },
        ],
      },
      { mfaLastUsedStep: result.timeStep }
    ));

  if (!accepted) {
    const { locked } = await admin.registerFailedLogin();
    audit(req, locked ? 'auth.account_locked' : 'admin.login_mfa', {
      result: 'failure',
      actorId: admin._id,
      actorRole: 'admin',
    });
    throw invalid();
  }

  await admin.registerSuccessfulLogin();
  res.clearCookie(MFA_COOKIE, mfaCookieOptions);
  const csrfToken = await startSession(req, res, admin, 'admin');
  ok(res, { csrfToken, role: 'admin', user: admin });
};

// GET /api/admin/companies?status=Pendiente&emailVerified=true&page=1&limit=20
const listCompanies = async (req, res) => {
  const { status, emailVerified, page, limit } = req.validated.query;
  const filter = {
    ...(status ? { status } : {}),
    ...(emailVerified !== undefined ? { emailVerified } : {}),
  };

  const [companies, total] = await Promise.all([
    Company.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Company.countDocuments(filter),
  ]);
  audit(req, 'admin.companies_list', { metadata: { status, emailVerified, page, limit } });
  paginated(res, companies, { page, limit, total });
};

// GET /api/admin/companies/pending (compatibilidad con la ruta anterior)
// Por defecto solo las que ya verificaron el correo: son las únicas que se pueden aprobar
const getPendingCompanies = (req, res) => {
  const { emailVerified = true } = req.validated.query;
  req.validated.query = { ...req.validated.query, status: 'Pendiente', emailVerified };
  return listCompanies(req, res);
};

/**
 * Cambia el estado de una empresa solo desde estados permitidos (transición atómica).
 * Al rechazar o suspender se revocan sus sesiones y se desactivan sus ofertas.
 */
const changeCompanyStatus = ({ to, from, action }) => async (req, res) => {
  const { id } = req.params;
  const reason = req.body?.reason || null;

  // Solo se aprueban empresas que demostraron la titularidad del correo
  const requireVerifiedEmail = to === 'Aprobada';

  const company = await Company.findOneAndUpdate(
    { _id: id, status: mongoose.trusted({ $in: from }), ...(requireVerifiedEmail ? { emailVerified: true } : {}) },
    {
      status: to,
      isVerified: to === 'Aprobada',
      reviewedBy: req.user.id,
      reviewedAt: new Date(),
      rejectionReason: to === 'Aprobada' ? null : reason,
    },
    { returnDocument: 'after' }
  );

  if (!company) {
    const current = await Company.findById(id).select('status emailVerified').lean();
    if (!current) throw new HttpError(404, 'Empresa no encontrada');
    if (requireVerifiedEmail && !current.emailVerified && from.includes(current.status)) {
      audit(req, action, {
        result: 'failure',
        targetType: 'company',
        targetId: id,
        metadata: { reason: 'email_not_verified', to },
      });
      throw new HttpError(409, 'La empresa aún no ha verificado su correo');
    }
    audit(req, action, {
      result: 'failure',
      targetType: 'company',
      targetId: id,
      metadata: { reason: 'invalid_transition', from: current.status, to },
    });
    throw new HttpError(409, `No se puede pasar de ${current.status} a ${to}`);
  }

  if (to !== 'Aprobada') {
    await revokeSessions(Company, company._id);
    await JobOffer.updateMany({ company: company._id, status: 'Activo' }, { status: 'Inactivo' });
  }

  mailService.sendCompanyStatusEmail(company.email, company.companyName, to, reason);
  audit(req, action, { targetType: 'company', targetId: company._id, metadata: { to, reason } });
  ok(res, company);
};

const approveCompany = changeCompanyStatus({
  to: 'Aprobada',
  from: ['Pendiente', 'Rechazada', 'Suspendida'],
  action: 'admin.company_approve',
});

const rejectCompany = changeCompanyStatus({
  to: 'Rechazada',
  from: ['Pendiente'],
  action: 'admin.company_reject',
});

const suspendCompany = changeCompanyStatus({
  to: 'Suspendida',
  from: ['Pendiente', 'Aprobada'],
  action: 'admin.company_suspend',
});

// PUT /api/admin/students/:id/suspend y /reactivate (transición atómica desde el estado permitido)
const setStudentStatus = ({ to, from, action }) => async (req, res) => {
  const { id } = req.params;
  const reason = req.body?.reason;

  const student = await Student.findOneAndUpdate({ _id: id, status: from }, { status: to }, { returnDocument: 'after' });

  if (!student) {
    const current = await Student.findById(id).select('status').lean();
    if (!current) throw new HttpError(404, 'Estudiante no encontrado');
    audit(req, action, {
      result: 'failure',
      targetType: 'student',
      targetId: id,
      metadata: { reason: 'invalid_transition', from: current.status, to },
    });
    throw new HttpError(409, `No se puede pasar de ${current.status} a ${to}`);
  }

  if (to === 'Suspendido') await revokeSessions(Student, student._id);
  audit(req, action, { targetType: 'student', targetId: student._id, metadata: { to, reason } });
  ok(res, student);
};

const suspendStudent = setStudentStatus({ to: 'Suspendido', from: 'Activo', action: 'admin.student_suspend' });
const reactivateStudent = setStudentStatus({ to: 'Activo', from: 'Suspendido', action: 'admin.student_reactivate' });

module.exports = {
  login,
  loginMfa,
  listCompanies,
  getPendingCompanies,
  approveCompany,
  rejectCompany,
  suspendCompany,
  suspendStudent,
  reactivateStudent,
};
