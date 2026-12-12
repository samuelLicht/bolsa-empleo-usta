const mongoose = require('mongoose');
const Student = require('../models/Student');
const Company = require('../models/Company');
const JobOffer = require('../models/JobOffer');
const Application = require('../models/Application');
const HttpError = require('../utils/httpError');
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

const REGISTER_RESPONSE = {
  success: true,
  message: 'Si los datos son válidos, recibirás un correo para confirmar tu cuenta.',
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// POST /api/students/register
const register = async (req, res) => {
  const { name, email, password } = req.body;
  await assertPasswordPolicy(password, { email, name });

  const existing = await Student.findOne({ email });
  if (existing) {
    // Sin revelar que el correo existe: se avisa al titular por correo
    await simulatePasswordHash(password);
    await mailService.sendAccountExistsEmail(email);
    audit(req, 'student.register', { result: 'failure', actorRole: 'student', metadata: { reason: 'duplicate' } });
    return res.status(202).json(REGISTER_RESPONSE);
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
    if (error.code === 11000) return res.status(202).json(REGISTER_RESPONSE);
    throw error;
  }

  const token = await createEmailToken(student, 'student', 'verify');
  await mailService.sendVerificationEmail(student.email, student.name, token);
  audit(req, 'student.register', {
    actorId: student._id,
    actorRole: 'student',
    targetType: 'student',
    targetId: student._id,
  });
  return res.status(202).json(REGISTER_RESPONSE);
};

// POST /api/students/login
const login = async (req, res) => {
  const { email, password } = req.body;
  const student = await loginWithPassword({ Model: Student, role: 'student', email, password, req });
  const csrfToken = await startSession(req, res, student, 'student');
  res.status(200).json({ success: true, csrfToken, student });
};

// GET /api/students/profile
const getProfile = async (req, res) => {
  const student = await Student.findById(req.user.id);
  if (!student) throw new HttpError(404, 'Estudiante no encontrado');
  res.status(200).json({ success: true, student });
};

// PUT /api/students/profile (campos validados y en lista blanca por el esquema)
const updateProfile = async (req, res) => {
  const student = await Student.findByIdAndUpdate(req.user.id, req.body, {
    new: true,
    runValidators: true,
  });
  if (!student) throw new HttpError(404, 'Estudiante no encontrado');
  audit(req, 'student.profile_update', {
    targetType: 'student',
    targetId: student._id,
    metadata: { fields: Object.keys(req.body) },
  });
  res.status(200).json({ success: true, student });
};

// GET /api/students/jobs (paginado)
const getJobs = async (req, res) => {
  const { location, modality, contractType, salaryCurrency, page, limit } = req.validated.query;

  const filter = { status: 'Activo' };
  if (location) filter.location = mongoose.trusted({ $regex: escapeRegex(location), $options: 'i' });
  if (modality) filter.modality = modality;
  if (contractType) filter.contractType = contractType;
  if (salaryCurrency) filter.salaryCurrency = salaryCurrency;

  const [jobs, total] = await Promise.all([
    JobOffer.find(filter)
      .populate('company', 'companyName companyLogo city sector')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    JobOffer.countDocuments(filter),
  ]);

  res.status(200).json({ success: true, total, page, limit, jobs });
};

// POST /api/students/apply
const applyToJob = async (req, res) => {
  const { jobOfferId, coverLetter } = req.body;

  const jobOffer = await JobOffer.findById(jobOfferId).select('status company');
  if (!jobOffer) throw new HttpError(404, 'Oferta no encontrada');

  const company = await Company.findById(jobOffer.company).select('status').lean();
  if (jobOffer.status !== 'Activo' || company?.status !== 'Aprobada') {
    throw new HttpError(400, 'La oferta no está disponible');
  }

  let application;
  try {
    application = await Application.create({
      student: req.user.id,
      jobOffer: jobOfferId,
      coverLetter,
      statusHistory: [{ to: 'Pendiente', changedBy: req.user.id, changedByRole: 'student' }],
    });
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, 'Ya aplicaste a esta oferta');
    throw error;
  }

  audit(req, 'application.create', { targetType: 'application', targetId: application._id });
  res.status(201).json({ success: true, application });
};

// GET /api/students/history (paginado)
const getApplicationHistory = async (req, res) => {
  const { page, limit } = req.validated.query;
  const filter = { student: req.user.id };

  const [applications, total] = await Promise.all([
    Application.find(filter)
      .select('-statusHistory')
      .populate({
        path: 'jobOffer',
        select: 'title location modality contractType salary salaryCurrency status',
        populate: { path: 'company', select: 'companyName companyLogo city' },
      })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Application.countDocuments(filter),
  ]);

  res.status(200).json({ success: true, total, page, limit, applications });
};

// DELETE /api/students/applications/:id (retiro, solo si es propia y está pendiente)
const withdrawApplication = async (req, res) => {
  const { id } = req.params;
  const application = await Application.findOneAndUpdate(
    { _id: id, student: req.user.id, status: 'Pendiente' },
    {
      status: 'Retirada',
      $push: {
        statusHistory: { from: 'Pendiente', to: 'Retirada', changedBy: req.user.id, changedByRole: 'student' },
      },
    },
    { new: true }
  ).select('-statusHistory');

  if (!application) {
    const exists = await Application.exists({ _id: id, student: req.user.id });
    if (!exists) throw new HttpError(404, 'Postulación no encontrada');
    throw new HttpError(409, 'Solo puedes retirar postulaciones pendientes');
  }

  audit(req, 'application.withdraw', { targetType: 'application', targetId: application._id });
  res.status(200).json({ success: true, message: 'Postulación retirada', application });
};

module.exports = {
  register,
  login,
  getProfile,
  updateProfile,
  getJobs,
  applyToJob,
  getApplicationHistory,
  withdrawApplication,
};
