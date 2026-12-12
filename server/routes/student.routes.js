const express = require('express');
const router = express.Router();
const student = require('../controllers/student.controller');
const { protect } = require('../middlewares/auth.middleware');
const { verifyRole } = require('../middlewares/role.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { loginLimiter, loginIpLimiter, registerLimiter } = require('../middlewares/rateLimit.middleware');
const { loginBody } = require('../validators/auth.schemas');
const { idParams } = require('../validators/common');
const schemas = require('../validators/student.schemas');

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
 *         description: Login correcto, devuelve el perfil y un nuevo token CSRF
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
 *                 student:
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
 *     summary: Listar ofertas activas (paginado)
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: location
 *         schema:
 *           type: string
 *       - in: query
 *         name: modality
 *         schema:
 *           type: string
 *           enum: [Presencial, Remoto, Hibrido]
 *       - in: query
 *         name: contractType
 *         schema:
 *           type: string
 *           enum: [Tiempo completo, Medio tiempo, Contrato temporal]
 *       - in: query
 *         name: salaryCurrency
 *         schema:
 *           type: string
 *           enum: [COP, USD, EUR]
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 20
 *           maximum: 50
 *     responses:
 *       200:
 *         description: Ofertas disponibles
 */
router.get('/jobs', ...onlyStudents, validate({ query: schemas.jobsQuery }), student.getJobs);

/**
 * @swagger
 * /api/students/apply:
 *   post:
 *     summary: Aplicar a una oferta
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [jobOfferId]
 *             properties:
 *               jobOfferId:
 *                 type: string
 *               coverLetter:
 *                 type: string
 *     responses:
 *       201:
 *         description: Aplicación creada
 *       400:
 *         description: Oferta no disponible
 *       409:
 *         description: Ya aplicaste a esta oferta
 */
router.post('/apply', ...onlyStudents, validate({ body: schemas.applyBody }), student.applyToJob);

/**
 * @swagger
 * /api/students/history:
 *   get:
 *     summary: Historial de aplicaciones del estudiante (paginado)
 *     tags: [Students]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Historial de aplicaciones
 */
router.get('/history', ...onlyStudents, validate({ query: schemas.paginationQuery }), student.getApplicationHistory);

/**
 * @swagger
 * /api/students/applications/{id}:
 *   delete:
 *     summary: Retirar una postulación propia pendiente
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
 *         description: Postulación retirada
 *       409:
 *         description: Solo se pueden retirar postulaciones pendientes
 */
router.delete('/applications/:id', ...onlyStudents, validate({ params: idParams }), student.withdrawApplication);

module.exports = router;
