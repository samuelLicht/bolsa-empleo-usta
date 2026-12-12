const Application = require('../models/Application');
const HttpError = require('../utils/httpError');
const { audit } = require('../services/audit.service');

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
    { new: true }
  ).select('-statusHistory');

  if (!updated) {
    throw new HttpError(409, `La aplicación ya fue procesada (estado actual: ${application.status})`);
  }

  audit(req, 'application.decide', {
    targetType: 'application',
    targetId: id,
    metadata: { from: 'Pendiente', to: status },
  });
  res.status(200).json({
    success: true,
    message: `Aplicación ${status.toLowerCase()} correctamente`,
    application: updated,
  });
};

module.exports = { decideApplication };
