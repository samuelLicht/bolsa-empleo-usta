const { z, text, objectId, pagination } = require('./common');
const { APPLICATION_DECISIONS } = require('../constants/enums');

const decisionBody = z.strictObject({
  status: z.enum(APPLICATION_DECISIONS, { error: 'Estado inválido. Debe ser Aceptado o Rechazado' }),
});

// POST /api/applications
const applyBody = z.strictObject({
  jobOfferId: objectId,
  coverLetter: text(3000, 0).optional(),
});

// GET /api/applications/mine
const mineQuery = z.strictObject({ ...pagination });

module.exports = { decisionBody, applyBody, mineQuery };
