const express = require('express');
const router = express.Router();
const admin = require('../controllers/admin.controller');
const { protect } = require('../middlewares/auth.middleware');
const { verifyRole } = require('../middlewares/role.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { loginLimiter, loginIpLimiter, tokenLimiter } = require('../middlewares/rateLimit.middleware');
const { loginBody, mfaBody } = require('../validators/auth.schemas');
const { idParams } = require('../validators/common');
const { reasonBody, requiredReasonBody, companiesQuery } = require('../validators/admin.schemas');

const onlyAdmins = [protect, verifyRole('admin')];

/**
 * @swagger
 * tags:
 *   name: Admin
 *   description: Endpoints del módulo de administrador. Los administradores se crean con `npm run create-admin`.
 */

/**
 * @swagger
 * /api/admin/login:
 *   post:
 *     summary: Paso 1 del login de administrador (contraseña)
 *     tags: [Admin]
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
 *         description: Contraseña correcta, se requiere el código MFA
 *       401:
 *         description: Credenciales incorrectas
 */
router.post('/login', loginIpLimiter, loginLimiter, validate({ body: loginBody }), admin.login);

/**
 * @swagger
 * /api/admin/login/mfa:
 *   post:
 *     summary: Paso 2 del login de administrador (código TOTP)
 *     tags: [Admin]
 *     security:
 *       - csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [code]
 *             properties:
 *               code:
 *                 type: string
 *                 example: "123456"
 *     responses:
 *       200:
 *         description: Sesión iniciada (cookies HttpOnly)
 *       401:
 *         description: Código inválido o expirado
 */
router.post('/login/mfa', tokenLimiter, validate({ body: mfaBody }), admin.loginMfa);

/**
 * @swagger
 * /api/admin/companies:
 *   get:
 *     summary: Listar empresas por estado (paginado)
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [Pendiente, Aprobada, Rechazada, Suspendida]
 *       - in: query
 *         name: emailVerified
 *         schema:
 *           type: string
 *           enum: ['true', 'false']
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           maximum: 50
 *     responses:
 *       200:
 *         description: Lista de empresas
 * /api/admin/companies/pending:
 *   get:
 *     summary: Listar empresas pendientes de aprobación (paginado; por defecto solo con correo verificado)
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: emailVerified
 *         schema:
 *           type: string
 *           enum: ['true', 'false']
 *           default: 'true'
 *     responses:
 *       200:
 *         description: Lista de empresas pendientes
 */
router.get('/companies', ...onlyAdmins, validate({ query: companiesQuery }), admin.listCompanies);
router.get('/companies/pending', ...onlyAdmins, validate({ query: companiesQuery }), admin.getPendingCompanies);

/**
 * @swagger
 * /api/admin/companies/{id}/approve:
 *   put:
 *     summary: Aprobar una empresa
 *     tags: [Admin]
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
 *         description: Empresa aprobada
 *       409:
 *         description: Transición de estado no permitida o correo de la empresa sin verificar
 * /api/admin/companies/{id}/reject:
 *   put:
 *     summary: Rechazar una empresa pendiente
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               reason:
 *                 type: string
 *     responses:
 *       200:
 *         description: Empresa rechazada
 * /api/admin/companies/{id}/suspend:
 *   put:
 *     summary: Suspender una empresa (revoca sus sesiones y desactiva sus ofertas)
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [reason]
 *             properties:
 *               reason:
 *                 type: string
 *     responses:
 *       200:
 *         description: Empresa suspendida
 */
router.put('/companies/:id/approve', ...onlyAdmins, validate({ params: idParams, body: reasonBody }), admin.approveCompany);
router.put('/companies/:id/reject', ...onlyAdmins, validate({ params: idParams, body: reasonBody }), admin.rejectCompany);
router.put(
  '/companies/:id/suspend',
  ...onlyAdmins,
  validate({ params: idParams, body: requiredReasonBody }),
  admin.suspendCompany
);

/**
 * @swagger
 * /api/admin/students/{id}/suspend:
 *   put:
 *     summary: Suspender un estudiante (revoca sus sesiones)
 *     tags: [Admin]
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
 *         description: Estudiante suspendido
 * /api/admin/students/{id}/reactivate:
 *   put:
 *     summary: Reactivar un estudiante
 *     tags: [Admin]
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
 *         description: Estudiante reactivado
 */
router.put(
  '/students/:id/suspend',
  ...onlyAdmins,
  validate({ params: idParams, body: requiredReasonBody }),
  admin.suspendStudent
);
router.put('/students/:id/reactivate', ...onlyAdmins, validate({ params: idParams, body: reasonBody }), admin.reactivateStudent);

module.exports = router;
