const mongoose = require('mongoose');
const accountSecurity = require('./plugins/accountSecurity');

/**
 * @swagger
 * components:
 *   schemas:
 *     Company:
 *       type: object
 *       properties:
 *         _id:
 *           type: string
 *           example: 65f1a7c6e4b0a2f3c4d5e6f7
 *         companyName:
 *           type: string
 *           example: Tech USTA
 *         companyLogo:
 *           type: string
 *           nullable: true
 *           example: https://techusta.com/logo.png
 *         nit:
 *           type: string
 *           example: 900123456-7
 *         email:
 *           type: string
 *           format: email
 *           example: contacto@techusta.com
 *         phone:
 *           type: string
 *           example: "3001234567"
 *         sector:
 *           type: string
 *           example: Tecnología
 *         city:
 *           type: string
 *           example: Bogota
 *         website:
 *           type: string
 *           example: https://techusta.com
 *         companyDescription:
 *           type: string
 *           example: Empresa de desarrollo de software
 *         companyType:
 *           type: string
 *           example: Privada
 *         companySize:
 *           type: string
 *           example: 11-50
 *         isVerified:
 *           type: boolean
 *           example: false
 *         status:
 *           type: string
 *           enum: [Pendiente, Aprobada, Rechazada, Suspendida]
 *           example: Pendiente
 *         emailVerified:
 *           type: boolean
 *           example: true
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedAt:
 *           type: string
 *           format: date-time
 *     CompanyRegister:
 *       type: object
 *       required:
 *         - companyName
 *         - nit
 *         - email
 *         - password
 *       properties:
 *         companyName:
 *           type: string
 *           example: Tech USTA
 *         companyLogo:
 *           type: string
 *           nullable: true
 *           example: https://techusta.com/logo.png
 *         nit:
 *           type: string
 *           example: 900123456-7
 *         email:
 *           type: string
 *           format: email
 *           example: contacto@techusta.com
 *         password:
 *           type: string
 *           minLength: 12
 *           example: Cambia-Esta-Clave-2026
 *         phone:
 *           type: string
 *           example: "3001234567"
 *         sector:
 *           type: string
 *           enum:
 *             - Tecnología
 *             - Salud
 *             - Educación
 *             - Financiero
 *             - Industrial
 *             - Comercio
 *             - Construcción
 *             - Transporte
 *             - Agropecuario
 *             - Otro
 *           example: Tecnología
 *         city:
 *           type: string
 *           example: Bogota
 *         website:
 *           type: string
 *           example: https://techusta.com
 *         companyDescription:
 *           type: string
 *           example: Empresa de desarrollo de software
 *         companyType:
 *           type: string
 *           enum:
 *             - Privada
 *             - Pública
 *             - Mixta
 *             - Otro
 *           example: Privada
 *         companySize:
 *           type: string
 *           enum:
 *             - 1-10
 *             - 11-50
 *             - 51-200
 *             - 201-500
 *             - 501-1000
 *             - 1001+
 *           example: 11-50
 *         acceptPrivacyPolicy:
 *           type: boolean
 *           example: true
 *     CompanyLogin:
 *       type: object
 *       required:
 *         - email
 *         - password
 *       properties:
 *         email:
 *           type: string
 *           format: email
 *           example: contacto@techusta.com
 *         password:
 *           type: string
 *           example: Cambia-Esta-Clave-2026
 *     CompanyUpdateProfile:
 *       type: object
 *       properties:
 *         companyName:
 *           type: string
 *           example: Tech USTA Actualizada
 *         companyLogo:
 *           type: string
 *           nullable: true
 *           example: https://techusta.com/nuevo-logo.png
 *         phone:
 *           type: string
 *           example: "3019876543"
 *         sector:
 *           type: string
 *           enum:
 *             - Tecnología
 *             - Salud
 *             - Educación
 *             - Financiero
 *             - Industrial
 *             - Comercio
 *             - Construcción
 *             - Transporte
 *             - Agropecuario
 *             - Otro
 *           example: Tecnología
 *         city:
 *           type: string
 *           example: Bogota
 *         website:
 *           type: string
 *           example: https://techusta.com
 *         companyDescription:
 *           type: string
 *           example: Empresa especializada en desarrollo de software y consultoria TI
 *         companyType:
 *           type: string
 *           enum:
 *             - Privada
 *             - Pública
 *             - Mixta
 *             - Otro
 *           example: Privada
 *         companySize:
 *           type: string
 *           enum:
 *             - 1-10
 *             - 11-50
 *             - 51-200
 *             - 201-500
 *             - 501-1000
 *             - 1001+
 *           example: 11-50
 *     CompanyAuthResponse:
 *       type: object
 *       description: El token de acceso se entrega en cookies HttpOnly, no en el cuerpo.
 *       properties:
 *         success:
 *           type: boolean
 *         data:
 *           type: object
 *           properties:
 *             csrfToken:
 *               type: string
 *             role:
 *               type: string
 *               example: company
 *             user:
 *               $ref: '#/components/schemas/Company'
 */
const companySchema = new mongoose.Schema(
  {
    companyName: {
      type: String,
      required: [true, 'El nombre de la empresa es obligatorio'],
      trim: true,
      maxlength: 150,
    },
    companyLogo: { type: String, default: null, maxlength: 2048 },
    nit: {
      type: String,
      required: [true, 'El NIT es obligatorio'],
      unique: true,
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'El email es obligatorio'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    phone: { type: String, trim: true },
    sector: {
      type: String,
      enum: [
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
      ],
    },
    city: { type: String, trim: true, maxlength: 100 },
    website: { type: String, trim: true, maxlength: 2048 },
    companyDescription: { type: String, trim: true, maxlength: 3000 },
    companyType: { type: String, enum: ['Privada', 'Pública', 'Mixta', 'Otro'] },
    companySize: {
      type: String,
      enum: ['1-10', '11-50', '51-200', '201-500', '501-1000', '1001+'],
    },
    // Estado y verificación: solo los modifica un administrador, nunca el body de la empresa
    status: {
      type: String,
      enum: ['Pendiente', 'Aprobada', 'Rechazada', 'Suspendida'],
      default: 'Pendiente',
    },
    isVerified: { type: Boolean, default: false },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    reviewedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: null },
    // Evidencia de autorización de tratamiento de datos (Ley 1581 de 2012)
    privacyPolicyVersion: { type: String },
    privacyAcceptedAt: { type: Date },
  },
  { timestamps: true }
);

companySchema.index({ status: 1, createdAt: -1 });

// Contraseña (Argon2id), verificación de correo, bloqueo por intentos y revocación de sesiones
companySchema.plugin(accountSecurity);

module.exports = mongoose.model('Company', companySchema);
