const JobOffer = require('../models/JobOffer');
const HttpError = require('../utils/httpError');
const { audit } = require('../services/audit.service');

// POST /api/job-offers (solo empresas aprobadas; la empresa se toma del token)
const createJobOffer = async (req, res) => {
  const jobOffer = await JobOffer.create({ ...req.body, company: req.user.id });
  audit(req, 'job_offer.create', { targetType: 'job_offer', targetId: jobOffer._id });
  res.status(201).json({
    success: true,
    message: 'Oferta de trabajo creada correctamente',
    jobOffer,
  });
};

// Verifica la propiedad de la oferta y registra el intento si es ajena
const assertOwnership = async (req, id, action) => {
  const jobOffer = await JobOffer.findById(id).select('company').lean();
  if (!jobOffer) throw new HttpError(404, 'Oferta no encontrada');
  if (String(jobOffer.company) !== req.user.id) {
    audit(req, action, { result: 'denied', targetType: 'job_offer', targetId: id });
    throw new HttpError(403, 'No tienes permisos sobre esta oferta');
  }
};

// PUT /api/job-offers/:id (campos en lista blanca: `company` nunca se puede cambiar)
const updateJobOffer = async (req, res) => {
  const { id } = req.params;
  await assertOwnership(req, id, 'job_offer.update');

  const jobOffer = await JobOffer.findOneAndUpdate({ _id: id, company: req.user.id }, req.body, {
    new: true,
    runValidators: true,
  });
  if (!jobOffer) throw new HttpError(404, 'Oferta no encontrada');

  audit(req, 'job_offer.update', {
    targetType: 'job_offer',
    targetId: id,
    metadata: { fields: Object.keys(req.body) },
  });
  res.status(200).json({
    success: true,
    message: 'Oferta actualizada correctamente',
    jobOffer,
  });
};

// DELETE /api/job-offers/:id
const deleteJobOffer = async (req, res) => {
  const { id } = req.params;
  await assertOwnership(req, id, 'job_offer.delete');

  await JobOffer.deleteOne({ _id: id, company: req.user.id });
  audit(req, 'job_offer.delete', { targetType: 'job_offer', targetId: id });
  res.status(200).json({ success: true, message: 'Oferta eliminada correctamente' });
};

module.exports = { createJobOffer, updateJobOffer, deleteJobOffer };
