const express = require('express');
const router = express.Router();
const student = require('../controllers/student.controller');
const { protect } = require('../middlewares/auth.middleware');
const { verifyRole } = require('../middlewares/role.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { loginLimiter, loginIpLimiter, registerLimiter } = require('../middlewares/rateLimit.middleware');
const { loginBody } = require('../validators/auth.schemas');
const { idParams } = require('../validators/common');
const { deprecated } = require('../middlewares/deprecation.middleware');
const { listActiveJobOffers } = require('../controllers/jobOffer.controller');
const { applyToJob, listMyApplications, withdrawApplication } = require('../controllers/application.controller');
const schemas = require('../validators/student.schemas');
const jobOfferSchemas = require('../validators/jobOffer.schemas');
const applicationSchemas = require('../validators/application.schemas');

const onlyStudents = [protect, verifyRole('student')];

/**
 * @swagger
 * tags:
 *   name: Students
 *   description: Endpoints del módulo de estudiantes
 */

/**
 * @swagger
 * /api/students/register:
 *   post:
 *     summary: Registrar estudiante (solo correo institucional; requiere verificar el correo)
 *     tags: [Students]
 *     security:
 *       - csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, email, password, acceptPrivacyPolicy]
 *             properties:
 *               name:
 *                 type: string
 *                 example: Juan Perez
 *               email:
 *                 type: string
 *                 example: juan.perez@usta.edu.co
 *               password:
 *                 type: string
 *                 minLength: 12
 *               acceptPrivacyPolicy:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       202:
 *         description: Solicitud recibida (respuesta genérica)
 *       400:
 *         description: Datos inválidos
 */
router.post('/register', registerLimiter, validate({ body: schemas.registerBody }), student.register);

/**
 * @swagger
 * /api/students/login:
 *   post:
 *     summary: Iniciar sesión como estudiante (la sesión se entrega en cookies HttpOnly)
 *     tags: [Students]
 *     security:
 *       - csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       200:
 *         description: "Login correcto: data contiene csrfToken, role y user (perfil)"
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AuthSession'
 *       401:
 *         description: Credenciales incorrectas
 *       403:
 *         description: Correo sin verificar o cuenta suspendida
 */
router.post('/login', loginIpLimiter, loginLimiter, validate({ body: loginBody }), student.login);

/**
 * @swagger
 * /api/students/profile:
 *   get:
 *     summary: Obtener perfil del estudiante autenticado
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Perfil del estudiante
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   $ref: '#/components/schemas/Student'
 *   put:
 *     summary: Actualizar perfil del estudiante autenticado
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/StudentUpdateProfile'
 *     responses:
 *       200:
 *         description: Perfil actualizado
 *       400:
 *         description: Datos inválidos
 */
router.get('/profile', ...onlyStudents, student.getProfile);
router.put('/profile', ...onlyStudents, validate({ body: schemas.updateProfileBody }), student.updateProfile);

/**
 * @swagger
 * /api/students/jobs:
 *   get:
 *     deprecated: true
 *     summary: "Alias de GET /api/job-offers (usar la ruta nueva)"
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Igual que GET /api/job-offers
 * /api/students/apply:
 *   post:
 *     deprecated: true
 *     summary: "Alias de POST /api/applications (usar la ruta nueva)"
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     responses:
 *       201:
 *         description: Igual que POST /api/applications
 * /api/students/history:
 *   get:
 *     deprecated: true
 *     summary: "Alias de GET /api/applications/mine (usar la ruta nueva)"
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Igual que GET /api/applications/mine
 * /api/students/applications/{id}:
 *   delete:
 *     deprecated: true
 *     summary: "Alias de PATCH /api/applications/{id}/withdraw (usar la ruta nueva)"
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Igual que PATCH /api/applications/{id}/withdraw
 */
// Rutas antiguas: siguen funcionando como alias y responden con las cabeceras Deprecation y Link
router.get(
  '/jobs',
  deprecated('/api/job-offers'),
  ...onlyStudents,
  validate({ query: jobOfferSchemas.listQuery }),
  listActiveJobOffers
);
router.post(
  '/apply',
  deprecated('/api/applications'),
  ...onlyStudents,
  validate({ body: applicationSchemas.applyBody }),
  applyToJob
);
router.get(
  '/history',
  deprecated('/api/applications/mine'),
  ...onlyStudents,
  validate({ query: applicationSchemas.mineQuery }),
  listMyApplications
);
router.delete(
  '/applications/:id',
  deprecated((req) => `/api/applications/${encodeURIComponent(req.params.id)}/withdraw`),
  ...onlyStudents,
  validate({ params: idParams }),
  withdrawApplication
);

module.exports = router;
