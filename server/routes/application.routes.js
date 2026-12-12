const express = require('express');
const router = express.Router();
const { decideApplication } = require('../controllers/application.controller');
const { protect, requireApprovedCompany } = require('../middlewares/auth.middleware');
const { verifyRole } = require('../middlewares/role.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { idParams } = require('../validators/common');
const { decisionBody } = require('../validators/application.schemas');

/**
 * @swagger
 * tags:
 *   name: Applications
 *   description: Decisiones sobre postulaciones
 */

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
