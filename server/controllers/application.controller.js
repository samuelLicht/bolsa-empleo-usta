const Application = require('../models/Application');
const Company = require('../models/Company');
const JobOffer = require('../models/JobOffer');
const HttpError = require('../utils/httpError');
const { ok, created, paginated } = require('../utils/respond');
const { audit } = require('../services/audit.service');

// POST /api/applications (estudiante)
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
  created(res, application, { message: 'Postulación enviada correctamente' });
};

// GET /api/applications/mine (estudiante, paginado)
const listMyApplications = async (req, res) => {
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

  paginated(res, applications, { page, limit, total });
};

// PATCH /api/applications/:id/withdraw (estudiante: solo si es propia y está pendiente)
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
    { returnDocument: 'after' }
  ).select('-statusHistory');

  if (!application) {
    const exists = await Application.exists({ _id: id, student: req.user.id });
    if (!exists) throw new HttpError(404, 'Postulación no encontrada');
    throw new HttpError(409, 'Solo puedes retirar postulaciones pendientes');
  }

  audit(req, 'application.withdraw', { targetType: 'application', targetId: application._id });
  ok(res, application, { message: 'Postulación retirada' });
};

// PATCH /api/applications/:id/status
// Solo la empresa dueña de la oferta decide, y solo una vez (Pendiente -> Aceptado | Rechazado)
const decideApplication = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  const application = await Application.findById(id)
    .select('status jobOffer')
    .populate('jobOffer', 'company');
  if (!application) throw new HttpError(404, 'Aplicación no encontrada');
  if (!application.jobOffer) throw new HttpError(404, 'La oferta asociada a esta aplicación no existe');

  if (String(application.jobOffer.company) !== req.user.id) {
    audit(req, 'application.decide', { result: 'denied', targetType: 'application', targetId: id });
    throw new HttpError(403, 'No tienes permisos para modificar esta aplicación');
  }

  // Actualización atómica condicionada al estado: evita decisiones dobles y condiciones de carrera
  const updated = await Application.findOneAndUpdate(
    { _id: id, status: 'Pendiente' },
    {
      status,
      $push: {
        statusHistory: { from: 'Pendiente', to: status, changedBy: req.user.id, changedByRole: 'company' },
      },
    },
    { returnDocument: 'after' }
  ).select('-statusHistory');

  if (!updated) {
    throw new HttpError(409, `La aplicación ya fue procesada (estado actual: ${application.status})`);
  }

  audit(req, 'application.decide', {
    targetType: 'application',
    targetId: id,
    metadata: { from: 'Pendiente', to: status },
  });
  ok(res, updated, { message: `Aplicación ${status.toLowerCase()} correctamente` });
};

module.exports = { applyToJob, listMyApplications, withdrawApplication, decideApplication };
