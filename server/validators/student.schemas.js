const { STUDENT_EMAIL_DOMAINS } = require('../config/env');
const { z, text, email, newPassword, optionalUrl, acceptPrivacyPolicy, pagination, objectId } = require('./common');

const institutionalEmail = email.refine((value) => {
  const domain = value.split('@')[1];
  return STUDENT_EMAIL_DOMAINS.includes(domain);
}, `Debes usar tu correo institucional (${STUDENT_EMAIL_DOMAINS.join(', ')})`);

const registerBody = z.strictObject({
  name: text(100, 2),
  email: institutionalEmail,
  password: newPassword,
  acceptPrivacyPolicy,
});

const currentYear = new Date().getFullYear();

const birthDate = z.iso
  .date('Fecha inválida (AAAA-MM-DD)')
  .transform((value) => new Date(`${value}T00:00:00.000Z`))
  .refine((date) => {
    const year = date.getUTCFullYear();
    return year >= currentYear - 100 && year <= currentYear - 14;
  }, 'Fecha de nacimiento fuera de rango');

const updateProfileBody = z
  .strictObject({
    name: text(100, 2),
    birthDate: z.union([birthDate, z.null()]),
    photo: optionalUrl,
    career: text(120),
    semester: z.number().int().min(1).max(10),
    skills: z.array(text(50)).max(30, 'Máximo 30 habilidades'),
    description: text(2000, 0),
    cvLink: optionalUrl,
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'Debes enviar al menos un campo');

const jobsQuery = z.strictObject({
  location: text(100).optional(),
  modality: z.enum(['Presencial', 'Remoto', 'Hibrido']).optional(),
  contractType: z.enum(['Tiempo completo', 'Medio tiempo', 'Contrato temporal']).optional(),
  salaryCurrency: z.enum(['COP', 'USD', 'EUR']).optional(),
  ...pagination,
});

const paginationQuery = z.strictObject({ ...pagination });

const applyBody = z.strictObject({
  jobOfferId: objectId,
  coverLetter: text(3000, 0).optional(),
});

module.exports = { registerBody, updateProfileBody, jobsQuery, paginationQuery, applyBody };
