const mongoose = require('mongoose');

const APPLICATION_STATUSES = ['Pendiente', 'Aceptado', 'Rechazado', 'Retirada'];

const statusChangeSchema = new mongoose.Schema(
  {
    from: { type: String, enum: APPLICATION_STATUSES },
    to: { type: String, enum: APPLICATION_STATUSES, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, required: true },
    changedByRole: { type: String, enum: ['student', 'company', 'admin'], required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const applicationSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
    },
    jobOffer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'JobOffer',
      required: true,
    },
    status: {
      type: String,
      enum: APPLICATION_STATUSES,
      default: 'Pendiente',
    },
    coverLetter: {
      type: String,
      trim: true,
      maxlength: 3000,
    },
    // Historial de cambios de estado (trazabilidad del proceso de selección)
    statusHistory: { type: [statusChangeSchema], default: [] },
  },
  { timestamps: true }
);

// Un estudiante no puede aplicar dos veces a la misma oferta
applicationSchema.index({ student: 1, jobOffer: 1 }, { unique: true });
applicationSchema.index({ student: 1, createdAt: -1 });
// Listado de postulantes por oferta (vista de la empresa) y conteos por estado
applicationSchema.index({ jobOffer: 1, status: 1, createdAt: -1 });

applicationSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('Application', applicationSchema);
module.exports.APPLICATION_STATUSES = APPLICATION_STATUSES;
