const { z, text, pagination } = require('./common');

const reasonBody = z.strictObject({ reason: text(500, 3).optional() });
const requiredReasonBody = z.strictObject({ reason: text(500, 3) });

const companiesQuery = z.strictObject({
  status: z.enum(['Pendiente', 'Aprobada', 'Rechazada', 'Suspendida']).optional(),
  emailVerified: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  ...pagination,
});

module.exports = { reasonBody, requiredReasonBody, companiesQuery };
