const mongoose = require('mongoose');
const { STUDENT_STATUSES } = require('../constants/enums');
const accountSecurity = require('./plugins/accountSecurity');

/**
 * @swagger
 * components:
 *   schemas:
 *     Student:
 *       type: object
 *       properties:
 *         _id:
 *           type: string
 *           example: 65f1a7c6e4b0a2f3c4d5e6f7
 *         name:
 *           type: string
 *           example: Juan Perez
 *         email:
 *           type: string
 *           format: email
 *           example: juan.perez@usta.edu.co
 *         birthDate:
 *           type: string
 *           format: date
 *           nullable: true
 *           example: 2000-05-20
 *         photo:
 *           type: string
 *           nullable: true
 *           example: https://usta.edu.co/foto.png
 *         career:
 *           type: string
 *           example: Ingeniería de Sistemas
 *         semester:
 *           type: number
 *           minimum: 1
 *           maximum: 10
 *           example: 7
 *         skills:
 *           type: array
 *           items:
 *             type: string
 *           example: [JavaScript, Node.js, MongoDB]
 *         description:
 *           type: string
 *           example: Estudiante interesado en desarrollo backend
 *         cvLink:
 *           type: string
 *           nullable: true
 *           example: https://usta.edu.co/cv.pdf
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedAt:
 *           type: string
 *           format: date-time
 *     StudentUpdateProfile:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *           example: Juan Perez
 *         birthDate:
 *           type: string
 *           format: date
 *           example: 2000-05-20
 *         photo:
 *           type: string
 *           nullable: true
 *           example: https://usta.edu.co/nueva-foto.png
 *         career:
 *           type: string
 *           example: Ingeniería de Sistemas
 *         semester:
 *           type: number
 *           minimum: 1
 *           maximum: 10
 *           example: 8
 *         skills:
 *           type: array
 *           items:
 *             type: string
 *           example: [JavaScript, Node.js, MongoDB]
 *         description:
 *           type: string
 *           example: Estudiante interesado en desarrollo backend
 *         cvLink:
 *           type: string
 *           nullable: true
 *           example: https://usta.edu.co/cv.pdf
 */
const studentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'El nombre es obligatorio'],
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: [true, 'El email es obligatorio'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    birthDate: { type: Date },
    photo: { type: String, default: null, maxlength: 2048 },
    career: { type: String, trim: true, maxlength: 120 },
    semester: { type: Number, min: 1, max: 10 },
    skills: { type: [String], default: [] },
    description: { type: String, trim: true, maxlength: 2000 },
    cvLink: { type: String, default: null, maxlength: 2048 },
    // Solo un administrador puede cambiar el estado de la cuenta
    status: { type: String, enum: STUDENT_STATUSES, default: 'Activo' },
    // Evidencia de autorización de tratamiento de datos (Ley 1581 de 2012)
    privacyPolicyVersion: { type: String },
    privacyAcceptedAt: { type: Date },
  },
  { timestamps: true }
);

// Contraseña (Argon2id), verificación de correo, bloqueo por intentos y revocación de sesiones
studentSchema.plugin(accountSecurity);

module.exports = mongoose.model('Student', studentSchema);
