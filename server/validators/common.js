const mongoose = require('mongoose');
const { z } = require('zod');
const { PASSWORD_MAX_LENGTH } = require('../utils/password');

// Elimina caracteres de control (excepto saltos de línea y tabulación) y espacios extremos
const stripControl = (value) => value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim();

const text = (max, min = 1) =>
  z
    .string({ error: 'Debe ser texto' })
    .transform(stripControl)
    .pipe(z.string().min(min, `Debe tener mínimo ${min} caracteres`).max(max, `Máximo ${max} caracteres`));

const objectId = z
  .string({ error: 'Identificador inválido' })
  .refine((value) => mongoose.isValidObjectId(value) && /^[0-9a-fA-F]{24}$/.test(value), 'Identificador inválido');

const idParams = z.strictObject({ id: objectId });

const email = z
  .string({ error: 'El correo es obligatorio' })
  .trim()
  .toLowerCase()
  .max(254, 'Correo demasiado largo')
  .pipe(z.email('Correo inválido'));

// Para login: solo exige un string acotado (no revela reglas)
const loginPassword = z.string({ error: 'La contraseña es obligatoria' }).min(1).max(PASSWORD_MAX_LENGTH);

// La política completa (comunes, correo, filtraciones) se valida en el controlador
const newPassword = z
  .string({ error: 'La contraseña es obligatoria' })
  .min(12, 'La contraseña debe tener mínimo 12 caracteres')
  .max(PASSWORD_MAX_LENGTH, `La contraseña debe tener máximo ${PASSWORD_MAX_LENGTH} caracteres`);

// Solo URLs http/https con dominio válido: bloquea javascript:, data:, file:, etc.
const httpUrl = z
  .string()
  .trim()
  .max(2048, 'URL demasiado larga')
  .pipe(z.url({ protocol: /^https?$/, hostname: z.regexes.domain, error: 'URL inválida (solo http o https)' }));

const optionalUrl = z.union([httpUrl, z.null(), z.literal('').transform(() => null)]);

const acceptPrivacyPolicy = z.literal(true, {
  error: 'Debes aceptar la política de tratamiento de datos personales',
});

const pagination = {
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
};

module.exports = {
  z,
  text,
  objectId,
  idParams,
  email,
  loginPassword,
  newPassword,
  httpUrl,
  optionalUrl,
  acceptPrivacyPolicy,
  pagination,
};
