const { z, text, pagination } = require('./common');
const { COMPANY_STATUSES } = require('../constants/enums');

const reasonBody = z.strictObject({ reason: text(500, 3).optional() });
const requiredReasonBody = z.strictObject({ reason: text(500, 3) });

const companiesQuery = z.strictObject({
  status: z.enum(COMPANY_STATUSES).optional(),
  emailVerified: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  ...pagination,
});

module.exports = { reasonBody, requiredReasonBody, companiesQuery };
