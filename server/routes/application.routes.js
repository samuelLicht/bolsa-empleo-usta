const express = require('express');
const router = express.Router();
const {
  applyToJob,
  listMyApplications,
  withdrawApplication,
  decideApplication,
} = require('../controllers/application.controller');
const { protect, requireApprovedCompany } = require('../middlewares/auth.middleware');
const { verifyRole } = require('../middlewares/role.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { idParams } = require('../validators/common');
const { decisionBody, applyBody, mineQuery } = require('../validators/application.schemas');

const onlyStudents = [protect, verifyRole('student')];

/**
 * @swagger
 * tags:
 *   name: Applications
 *   description: Postulaciones de estudiantes y decisiones de las empresas
 */

/**
 * @swagger
 * /api/applications:
 *   post:
 *     summary: Postularse a una oferta (estudiante)
 *     tags: [Applications]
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
 *                 maxLength: 3000
 *     responses:
 *       201:
 *         description: Postulación creada
 *       400:
 *         description: La oferta no está disponible
 *       409:
 *         description: Ya aplicaste a esta oferta
 */
router.post('/', ...onlyStudents, validate({ body: applyBody }), applyToJob);

/**
 * @swagger
 * /api/applications/mine:
 *   get:
 *     summary: Mis postulaciones (estudiante, paginado)
 *     tags: [Applications]
 *     security:
 *       - cookieAuth: []
 *     parameters:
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
 *         description: "data: postulaciones con la oferta y la empresa, meta: paginación"
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PaginatedResponse'
 */
router.get('/mine', ...onlyStudents, validate({ query: mineQuery }), listMyApplications);

/**
 * @swagger
 * /api/applications/{id}/withdraw:
 *   patch:
 *     summary: Retirar una postulación propia pendiente (estudiante)
 *     tags: [Applications]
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
 *       404:
 *         description: Postulación no encontrada
 *       409:
 *         description: Solo se pueden retirar postulaciones pendientes
 */
router.patch('/:id/withdraw', ...onlyStudents, validate({ params: idParams }), withdrawApplication);

/**
 * @swagger
 * /api/applications/{id}/status:
 *   patch:
 *     summary: Aceptar o rechazar una postulación (una sola vez, solo la empresa dueña de la oferta)
 *     tags: [Applications]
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
 *             required: [status]
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [Aceptado, Rechazado]
 *     responses:
 *       200:
 *         description: Estado actualizado
 *       403:
 *         description: Sin permisos sobre la postulación
 *       409:
 *         description: La postulación ya fue procesada
 */
router.patch(
  '/:id/status',
  protect,
  verifyRole('company'),
  requireApprovedCompany,
  validate({ params: idParams, body: decisionBody }),
  decideApplication
);

module.exports = router;
