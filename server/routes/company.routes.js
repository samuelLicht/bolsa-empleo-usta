const express = require('express');
const router = express.Router();
const company = require('../controllers/company.controller');
const { protect } = require('../middlewares/auth.middleware');
const { verifyRole } = require('../middlewares/role.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { loginLimiter, loginIpLimiter, registerLimiter } = require('../middlewares/rateLimit.middleware');
const { loginBody } = require('../validators/auth.schemas');
const schemas = require('../validators/company.schemas');

/**
 * @swagger
 * tags:
 *   name: Companies
 *   description: Endpoints para empresas
 */

/**
 * @swagger
 * /api/companies/register:
 *   post:
 *     summary: Registrar empresa (queda Pendiente hasta verificar el correo y la aprobación del administrador)
 *     tags: [Companies]
 *     security:
 *       - csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CompanyRegister'
 *     responses:
 *       202:
 *         description: Solicitud recibida (respuesta genérica)
 *       400:
 *         description: Datos inválidos
 */
router.post('/register', registerLimiter, validate({ body: schemas.registerBody }), company.registerCompany);

/**
 * @swagger
 * /api/companies/login:
 *   post:
 *     summary: Iniciar sesión de empresa (la sesión se entrega en cookies HttpOnly)
 *     tags: [Companies]
 *     security:
 *       - csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CompanyLogin'
 *     responses:
 *       200:
 *         description: Login exitoso
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CompanyAuthResponse'
 *       401:
 *         description: Credenciales incorrectas
 *       403:
 *         description: Correo sin verificar, empresa rechazada o suspendida
 */
router.post('/login', loginIpLimiter, loginLimiter, validate({ body: loginBody }), company.loginCompany);

/**
 * @swagger
 * /api/companies/profile:
 *   get:
 *     summary: Obtener perfil de la empresa autenticada
 *     tags: [Companies]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Perfil de la empresa
 *   put:
 *     summary: Actualizar perfil de la empresa autenticada
 *     tags: [Companies]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CompanyUpdateProfile'
 *     responses:
 *       200:
 *         description: Perfil actualizado
 *       400:
 *         description: Datos inválidos
 */
router.get('/profile', protect, verifyRole('company'), company.getCompanyProfile);
router.put(
  '/profile',
  protect,
  verifyRole('company'),
  validate({ body: schemas.updateProfileBody }),
  company.updateCompanyProfile
);

module.exports = router;
