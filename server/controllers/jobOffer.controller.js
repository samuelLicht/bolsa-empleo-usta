const mongoose = require('mongoose');
const JobOffer = require('../models/JobOffer');
const Application = require('../models/Application');
const HttpError = require('../utils/httpError');
const { ok, created, paginated } = require('../utils/respond');
const { audit } = require('../services/audit.service');

const { APPLICATION_STATUSES } = Application;

// Datos del perfil del estudiante que ve la empresa al revisar postulantes (nunca datos de cuenta)
const APPLICANT_FIELDS = 'name email career semester skills description cvLink photo';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/job-offers (ofertas activas para estudiantes, paginado y con filtros)
const listActiveJobOffers = async (req, res) => {
  const { location, modality, contractType, salaryCurrency, page, limit } = req.validated.query;

  const filter = { status: 'Activo' };
  if (location) filter.location = mongoose.trusted({ $regex: escapeRegex(location), $options: 'i' });
  if (modality) filter.modality = modality;
  if (contractType) filter.contractType = contractType;
  if (salaryCurrency) filter.salaryCurrency = salaryCurrency;

  const [jobOffers, total] = await Promise.all([
    JobOffer.find(filter)
      .populate('company', 'companyName companyLogo city sector')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    JobOffer.countDocuments(filter),
  ]);

  paginated(res, jobOffers, { page, limit, total });
};

// POST /api/job-offers (solo empresas aprobadas; la empresa se toma del token)
const createJobOffer = async (req, res) => {
  const jobOffer = await JobOffer.create({ ...req.body, company: req.user.id });
  audit(req, 'job_offer.create', { targetType: 'job_offer', targetId: jobOffer._id });
  created(res, jobOffer, { message: 'Oferta de trabajo creada correctamente' });
};

// Verifica la propiedad de la oferta y registra el intento si es ajena
const assertOwnership = async (req, id, action) => {
  const jobOffer = await JobOffer.findById(id).select('company status').lean();
  if (!jobOffer) throw new HttpError(404, 'Oferta no encontrada');
  if (String(jobOffer.company) !== req.user.id) {
    audit(req, action, { result: 'denied', targetType: 'job_offer', targetId: id });
    throw new HttpError(403, 'No tienes permisos sobre esta oferta');
  }
  return jobOffer;
};

// Conteo de postulaciones por estado para un grupo de ofertas: { [offerId]: { Pendiente: n, ..., total } }
const countApplicationsByOffer = async (offerIds) => {
  const emptyCounts = () => ({ ...Object.fromEntries(APPLICATION_STATUSES.map((s) => [s, 0])), total: 0 });
  const result = Object.fromEntries(offerIds.map((id) => [String(id), emptyCounts()]));
  if (offerIds.length === 0) return result;

  const rows = await Application.aggregate([
    { $match: { jobOffer: { $in: offerIds } } },
    { $group: { _id: { jobOffer: '$jobOffer', status: '$status' }, count: { $sum: 1 } } },
  ]);
  rows.forEach(({ _id, count }) => {
    const counts = result[String(_id.jobOffer)];
    counts[_id.status] = count;
    counts.total += count;
  });
  return result;
};

// GET /api/job-offers/mine (ofertas de la empresa autenticada, con conteo de postulaciones)
const listMyJobOffers = async (req, res) => {
  const { status, page, limit } = req.validated.query;
  const filter = { company: req.user.id, ...(status ? { status } : {}) };

  const [offers, total] = await Promise.all([
    JobOffer.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    JobOffer.countDocuments(filter),
  ]);

  const counts = await countApplicationsByOffer(offers.map((offer) => offer._id));
  const jobOffers = offers.map((offer) => ({
    ...offer.toJSON(),
    applicationCounts: counts[String(offer._id)],
  }));

  paginated(res, jobOffers, { page, limit, total });
};

// GET /api/job-offers/:id/applications (solo la empresa dueña; las retiradas no se muestran)
const listJobOfferApplications = async (req, res) => {
  const { id } = req.params;
  await assertOwnership(req, id, 'job_offer.applications_list');

  const { status, page, limit } = req.validated.query;
  const filter = { jobOffer: id, status: status || mongoose.trusted({ $ne: 'Retirada' }) };

  const [applications, total] = await Promise.all([
    Application.find(filter)
      .select('-statusHistory')
      .populate('student', APPLICANT_FIELDS)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Application.countDocuments(filter),
  ]);

  // Acceso a datos personales de postulantes: queda en la auditoría
  audit(req, 'job_offer.applications_list', {
    targetType: 'job_offer',
    targetId: id,
    metadata: { status, page, limit },
  });
  paginated(res, applications, { page, limit, total });
};

// PUT /api/job-offers/:id (campos en lista blanca: `company` nunca se puede cambiar)
const updateJobOffer = async (req, res) => {
  const { id } = req.params;
  const current = await assertOwnership(req, id, 'job_offer.update');
  if (current.status === 'Cerrada') throw new HttpError(409, 'La oferta está cerrada y no se puede modificar');

  const jobOffer = await JobOffer.findOneAndUpdate(
    { _id: id, company: req.user.id, status: mongoose.trusted({ $ne: 'Cerrada' }) },
    req.body,
    { returnDocument: 'after', runValidators: true }
  );
  if (!jobOffer) throw new HttpError(409, 'La oferta está cerrada y no se puede modificar');

  audit(req, 'job_offer.update', {
    targetType: 'job_offer',
    targetId: id,
    metadata: { fields: Object.keys(req.body) },
  });
  ok(res, jobOffer, { message: 'Oferta actualizada correctamente' });
};

// DELETE /api/job-offers/:id
// Cierre definitivo (no borrado): las postulaciones y el historial del estudiante se conservan.
const closeJobOffer = async (req, res) => {
  const { id } = req.params;
  await assertOwnership(req, id, 'job_offer.close');

  const jobOffer = await JobOffer.findOneAndUpdate(
    { _id: id, company: req.user.id, status: mongoose.trusted({ $ne: 'Cerrada' }) },
    { status: 'Cerrada' },
    { returnDocument: 'after' }
  );
  if (!jobOffer) throw new HttpError(409, 'La oferta ya está cerrada');

  audit(req, 'job_offer.close', { targetType: 'job_offer', targetId: id });
  ok(res, jobOffer, { message: 'Oferta cerrada correctamente. Sus postulaciones se conservan.' });
};

module.exports = {
  listActiveJobOffers,
  createJobOffer,
  listMyJobOffers,
  listJobOfferApplications,
  updateJobOffer,
  closeJobOffer,
};
