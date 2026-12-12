const { z, text, pagination } = require('./common');
const { JOB_OFFER_STATUSES } = require('../models/JobOffer');
const { APPLICATION_STATUSES } = require('../models/Application');

const fields = {
  title: text(150, 3),
  description: text(5000, 10),
  requirements: text(3000, 2),
  salary: z.number().min(0).max(1000000000).nullable(),
  location: text(100, 2),
  modality: z.enum(['Presencial', 'Remoto', 'Hibrido']),
  contractType: z.enum(['Tiempo completo', 'Medio tiempo', 'Contrato temporal']),
  salaryCurrency: z.enum(['COP', 'USD', 'EUR']),
  // `Cerrada` no se asigna por aquí: solo con DELETE (cierre definitivo)
  status: z.enum(['Activo', 'Inactivo']),
};

// `company` nunca se acepta desde el body: se toma del token
const createBody = z.strictObject({
  ...fields,
  salary: fields.salary.optional(),
  status: fields.status.optional(),
});

const updateBody = z
  .strictObject(fields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'Debes enviar al menos un campo');

// GET /api/job-offers (ofertas activas, para estudiantes)
const listQuery = z.strictObject({
  location: text(100).optional(),
  modality: fields.modality.optional(),
  contractType: fields.contractType.optional(),
  salaryCurrency: fields.salaryCurrency.optional(),
  ...pagination,
});

// GET /api/job-offers/mine
const mineQuery = z.strictObject({
  status: z.enum(JOB_OFFER_STATUSES).optional(),
  ...pagination,
});

// GET /api/job-offers/:id/applications
// Las postulaciones retiradas no son visibles para la empresa
const applicationsQuery = z.strictObject({
  status: z.enum(APPLICATION_STATUSES.filter((status) => status !== 'Retirada')).optional(),
  ...pagination,
});

module.exports = { createBody, updateBody, listQuery, mineQuery, applicationsQuery };
