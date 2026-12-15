const Company = require('../models/Company');
const HttpError = require('../utils/httpError');
const { ok, accepted } = require('../utils/respond');
const { PRIVACY_POLICY_VERSION } = require('../config/env');
const mailService = require('../services/mail.service');
const { audit } = require('../services/audit.service');
const {
  assertPasswordPolicy,
  simulatePasswordHash,
  loginWithPassword,
  startSession,
  createEmailToken,
} = require('../services/auth.service');

const REGISTER_MESSAGE =
  'Si los datos son válidos, recibirás un correo para confirmar tu cuenta. Luego un administrador revisará la empresa.';

// POST /api/companies/register
// El esquema solo admite campos de perfil: status, isVerified y similares se rechazan.
const registerCompany = async (req, res) => {
  const { password, acceptPrivacyPolicy: _accepted, ...profile } = req.body;
  await assertPasswordPolicy(password, { email: profile.email, name: profile.companyName });

  const existing = await Company.findOne({ $or: [{ email: profile.email }, { nit: profile.nit }] })
    .select('email')
    .lean();
  if (existing) {
    await simulatePasswordHash(password);
    if (existing.email === profile.email) mailService.sendAccountExistsEmail(profile.email);
    audit(req, 'company.register', { result: 'failure', actorRole: 'company', metadata: { reason: 'duplicate' } });
    return accepted(res, REGISTER_MESSAGE);
  }

  let company;
  try {
    company = await Company.create({
      ...profile,
      password,
      status: 'Pendiente',
      isVerified: false,
      privacyPolicyVersion: PRIVACY_POLICY_VERSION,
      privacyAcceptedAt: new Date(),
    });
  } catch (error) {
    if (error.code === 11000) return accepted(res, REGISTER_MESSAGE);
    throw error;
  }

  const token = await createEmailToken(company, 'company', 'verify');
  mailService.sendVerificationEmail(company.email, company.companyName, token);
  audit(req, 'company.register', {
    actorId: company._id,
    actorRole: 'company',
    targetType: 'company',
    targetId: company._id,
  });
  return accepted(res, REGISTER_MESSAGE);
};

// POST /api/companies/login
const loginCompany = async (req, res) => {
  const { email, password } = req.body;
  const company = await loginWithPassword({ Model: Company, role: 'company', email, password, req });
  const csrfToken = await startSession(req, res, company, 'company');
  ok(res, { csrfToken, role: 'company', user: company });
};

// GET /api/companies/profile
const getCompanyProfile = async (req, res) => {
  const company = await Company.findById(req.user.id);
  if (!company) throw new HttpError(404, 'Empresa no encontrada');
  ok(res, company);
};

// PUT /api/companies/profile (campos en lista blanca por el esquema)
const updateCompanyProfile = async (req, res) => {
  const company = await Company.findByIdAndUpdate(req.user.id, req.body, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!company) throw new HttpError(404, 'Empresa no encontrada');

  audit(req, 'company.profile_update', {
    targetType: 'company',
    targetId: company._id,
    metadata: { fields: Object.keys(req.body) },
  });
  ok(res, company, { message: 'Perfil de empresa actualizado correctamente' });
};

module.exports = {
  registerCompany,
  loginCompany,
  getCompanyProfile,
  updateCompanyProfile,
};
