const { z, text, email, newPassword, optionalUrl, acceptPrivacyPolicy } = require('./common');

const SECTORS = [
  'Tecnología',
  'Salud',
  'Educación',
  'Financiero',
  'Industrial',
  'Comercio',
  'Construcción',
  'Transporte',
  'Agropecuario',
  'Otro',
];
const TYPES = ['Privada', 'Pública', 'Mixta', 'Otro'];
const SIZES = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1001+'];

// NIT colombiano: 9 dígitos, guion y dígito de verificación
const nit = z
  .string({ error: 'El NIT es obligatorio' })
  .trim()
  .regex(/^\d{9}-\d$/, 'NIT inválido (formato 900123456-7)')
  .refine((value) => {
    const [number, dv] = value.split('-');
    const weights = [41, 37, 29, 23, 19, 17, 13, 7, 3];
    const sum = number.split('').reduce((acc, digit, i) => acc + Number(digit) * weights[i], 0);
    const mod = sum % 11;
    const expected = mod > 1 ? 11 - mod : mod;
    return Number(dv) === expected;
  }, 'El dígito de verificación del NIT no es válido');

// Teléfono colombiano: celular (3xxxxxxxxx) o fijo (60x + 7 dígitos), opcional +57
const phone = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^(\+57)?(3\d{9}|60\d{8})$/, 'Teléfono inválido'));

const profileFields = {
  companyName: text(150, 2),
  companyLogo: optionalUrl,
  phone,
  sector: z.enum(SECTORS),
  city: text(100),
  website: optionalUrl,
  companyDescription: text(3000, 0),
  companyType: z.enum(TYPES),
  companySize: z.enum(SIZES),
};

const registerBody = z.strictObject({
  ...Object.fromEntries(Object.entries(profileFields).map(([k, v]) => [k, v.optional()])),
  companyName: profileFields.companyName,
  nit,
  email,
  password: newPassword,
  acceptPrivacyPolicy,
});

const updateProfileBody = z
  .strictObject(profileFields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'Debes enviar al menos un campo');

module.exports = { registerBody, updateProfileBody };
