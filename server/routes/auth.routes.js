const express = require('express');
const router = express.Router();
const auth = require('../controllers/auth.controller');
const { protect } = require('../middlewares/auth.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { emailActionLimiter, tokenLimiter, refreshLimiter } = require('../middlewares/rateLimit.middleware');
const schemas = require('../validators/auth.schemas');

/**
 * @swagger
 * tags:
 *   name: Auth
 *   description: Sesión, CSRF, verificación de correo y recuperación de contraseña
 */

/**
 * @swagger
 * /api/auth/csrf:
 *   get:
 *     summary: Obtener un token CSRF (enviarlo en el header X-CSRF-Token en POST/PUT/PATCH/DELETE)
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: Token CSRF
 */
router.get('/csrf', auth.getCsrfToken);

/**
 * @swagger
 * /api/auth/refresh:
 *   post:
 *     summary: Rotar el refresh token y emitir un nuevo access token (cookies)
 *     tags: [Auth]
 *     security:
 *       - csrfToken: []
 *     responses:
 *       200:
 *         description: Sesión renovada
 *       401:
 *         description: Sesión inválida o expirada
 */
router.post('/refresh', refreshLimiter, auth.refresh);

/**
 * @swagger
 * /api/auth/logout:
 *   post:
 *     summary: Cerrar la sesión actual
 *     tags: [Auth]
 *     security:
 *       - csrfToken: []
 *     responses:
 *       200:
 *         description: Sesión cerrada
 */
router.post('/logout', auth.logout);

/**
 * @swagger
 * /api/auth/logout-all:
 *   post:
 *     summary: Cerrar sesión en todos los dispositivos
 *     tags: [Auth]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     responses:
 *       200:
 *         description: Todas las sesiones cerradas
 */
router.post('/logout-all', protect, auth.logoutAll);

/**
 * @swagger
 * /api/auth/me:
 *   get:
 *     summary: Obtener la cuenta autenticada
 *     tags: [Auth]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Cuenta autenticada
 *       401:
 *         description: No autenticado
 */
router.get('/me', protect, auth.me);

/**
 * @swagger
 * /api/auth/verify-email:
 *   post:
 *     summary: Confirmar el correo con el token recibido
 *     tags: [Auth]
 *     security:
 *       - csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [token]
 *             properties:
 *               token:
 *                 type: string
 *     responses:
 *       200:
 *         description: Correo verificado
 *       400:
 *         description: Enlace inválido o expirado
 */
router.post('/verify-email', tokenLimiter, validate({ body: schemas.verifyEmailBody }), auth.verifyEmail);

/**
 * @swagger
 * /api/auth/resend-verification:
 *   post:
 *     summary: Reenviar el correo de verificación (respuesta siempre genérica)
 *     tags: [Auth]
 *     security:
 *       - csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, role]
 *             properties:
 *               email:
 *                 type: string
 *               role:
 *                 type: string
 *                 enum: [student, company]
 *     responses:
 *       202:
 *         description: Solicitud recibida
 */
router.post(
  '/resend-verification',
  emailActionLimiter,
  validate({ body: schemas.resendVerificationBody }),
  auth.resendVerification
);

/**
 * @swagger
 * /api/auth/forgot-password:
 *   post:
 *     summary: Solicitar recuperación de contraseña (respuesta siempre genérica)
 *     tags: [Auth]
 *     security:
 *       - csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, role]
 *             properties:
 *               email:
 *                 type: string
 *               role:
 *                 type: string
 *                 enum: [student, company]
 *     responses:
 *       202:
 *         description: Solicitud recibida
 */
router.post('/forgot-password', emailActionLimiter, validate({ body: schemas.forgotPasswordBody }), auth.forgotPassword);

/**
 * @swagger
 * /api/auth/reset-password:
 *   post:
 *     summary: Restablecer la contraseña con un token de un solo uso
 *     tags: [Auth]
 *     security:
 *       - csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [token, password]
 *             properties:
 *               token:
 *                 type: string
 *               password:
 *                 type: string
 *                 minLength: 12
 *     responses:
 *       200:
 *         description: Contraseña actualizada
 *       400:
 *         description: Enlace inválido o contraseña no permitida
 */
router.post('/reset-password', tokenLimiter, validate({ body: schemas.resetPasswordBody }), auth.resetPassword);

/**
 * @swagger
 * /api/auth/change-password:
 *   post:
 *     summary: Cambiar la contraseña (exige la actual y cierra todas las sesiones)
 *     tags: [Auth]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [currentPassword, newPassword]
 *             properties:
 *               currentPassword:
 *                 type: string
 *               newPassword:
 *                 type: string
 *                 minLength: 12
 *     responses:
 *       200:
 *         description: Contraseña actualizada
 */
router.post(
  '/change-password',
  tokenLimiter,
  protect,
  validate({ body: schemas.changePasswordBody }),
  auth.changePassword
);

module.exports = router;
