const { z } = require('./common');

const decisionBody = z.strictObject({
  status: z.enum(['Aceptado', 'Rechazado'], { error: 'Estado inválido. Debe ser Aceptado o Rechazado' }),
});

module.exports = { decisionBody };
