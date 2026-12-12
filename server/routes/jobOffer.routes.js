const express = require('express');
const router = express.Router();
const { createJobOffer, updateJobOffer, deleteJobOffer } = require('../controllers/jobOffer.controller');
const { protect, requireApprovedCompany } = require('../middlewares/auth.middleware');
const { verifyRole } = require('../middlewares/role.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { idParams } = require('../validators/common');
const schemas = require('../validators/jobOffer.schemas');

const approvedCompany = [protect, verifyRole('company'), requireApprovedCompany];

/**
 * @swagger
 * tags:
 *   name: JobOffers
 *   description: Gestión de ofertas laborales (solo empresas aprobadas)
 */

/**
 * @swagger
 * /api/job-offers:
 *   post:
 *     summary: Crear una oferta laboral
 *     tags: [JobOffers]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/JobOfferCreate'
 *     responses:
 *       201:
 *         description: Oferta creada
 *       400:
 *         description: Datos inválidos
 *       403:
 *         description: Empresa no aprobada o sin permisos
 */
router.post('/', ...approvedCompany, validate({ body: schemas.createBody }), createJobOffer);

/**
 * @swagger
 * /api/job-offers/{id}:
 *   put:
 *     summary: Actualizar una oferta propia
 *     tags: [JobOffers]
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
 *             $ref: '#/components/schemas/JobOfferUpdate'
 *     responses:
 *       200:
 *         description: Oferta actualizada
 *       403:
 *         description: La oferta no pertenece a la empresa
 *       404:
 *         description: Oferta no encontrada
 *   delete:
 *     summary: Eliminar una oferta propia
 *     tags: [JobOffers]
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
 *         description: Oferta eliminada
 *       403:
 *         description: La oferta no pertenece a la empresa
 *       404:
 *         description: Oferta no encontrada
 */
router.put('/:id', ...approvedCompany, validate({ params: idParams, body: schemas.updateBody }), updateJobOffer);
router.delete('/:id', ...approvedCompany, validate({ params: idParams }), deleteJobOffer);

module.exports = router;
