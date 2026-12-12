const { z, text } = require('./common');

const fields = {
  title: text(150, 3),
  description: text(5000, 10),
  requirements: text(3000, 2),
  salary: z.number().min(0).max(1000000000).nullable(),
  location: text(100, 2),
  modality: z.enum(['Presencial', 'Remoto', 'Hibrido']),
  contractType: z.enum(['Tiempo completo', 'Medio tiempo', 'Contrato temporal']),
  salaryCurrency: z.enum(['COP', 'USD', 'EUR']),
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

module.exports = { createBody, updateBody };
