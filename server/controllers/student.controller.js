const Student = require('../models/Student');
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

const REGISTER_MESSAGE = 'Si los datos son válidos, recibirás un correo para confirmar tu cuenta.';

// POST /api/students/register
const register = async (req, res) => {
  const { name, email, password } = req.body;
  await assertPasswordPolicy(password, { email, name });

  const existing = await Student.findOne({ email });
  if (existing) {
    // Sin revelar que el correo existe: se avisa al titular por correo
    await simulatePasswordHash(password);
    mailService.sendAccountExistsEmail(email);
    audit(req, 'student.register', { result: 'failure', actorRole: 'student', metadata: { reason: 'duplicate' } });
    return accepted(res, REGISTER_MESSAGE);
  }

  let student;
  try {
    student = await Student.create({
      name,
      email,
      password,
      privacyPolicyVersion: PRIVACY_POLICY_VERSION,
      privacyAcceptedAt: new Date(),
    });
  } catch (error) {
    if (error.code === 11000) return accepted(res, REGISTER_MESSAGE);
    throw error;
  }

  const token = await createEmailToken(student, 'student', 'verify');
  mailService.sendVerificationEmail(student.email, student.name, token);
  audit(req, 'student.register', {
    actorId: student._id,
    actorRole: 'student',
    targetType: 'student',
    targetId: student._id,
  });
  return accepted(res, REGISTER_MESSAGE);
};

// POST /api/students/login
const login = async (req, res) => {
  const { email, password } = req.body;
  const student = await loginWithPassword({ Model: Student, role: 'student', email, password, req });
  const csrfToken = await startSession(req, res, student, 'student');
  ok(res, { csrfToken, role: 'student', user: student });
};

// GET /api/students/profile
const getProfile = async (req, res) => {
  const student = await Student.findById(req.user.id);
  if (!student) throw new HttpError(404, 'Estudiante no encontrado');
  ok(res, student);
};

// PUT /api/students/profile (campos validados y en lista blanca por el esquema)
const updateProfile = async (req, res) => {
  const student = await Student.findByIdAndUpdate(req.user.id, req.body, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!student) throw new HttpError(404, 'Estudiante no encontrado');
  audit(req, 'student.profile_update', {
    targetType: 'student',
    targetId: student._id,
    metadata: { fields: Object.keys(req.body) },
  });
  ok(res, student, { message: 'Perfil actualizado correctamente' });
};

module.exports = { register, login, getProfile, updateProfile };
