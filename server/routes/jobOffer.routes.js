const express = require('express');
const router = express.Router();
const {
  listActiveJobOffers,
  createJobOffer,
  listMyJobOffers,
  listJobOfferApplications,
  updateJobOffer,
  closeJobOffer,
} = require('../controllers/jobOffer.controller');
const { protect, requireApprovedCompany } = require('../middlewares/auth.middleware');
const { verifyRole } = require('../middlewares/role.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { idParams } = require('../validators/common');
const schemas = require('../validators/jobOffer.schemas');

const onlyStudents = [protect, verifyRole('student')];
const onlyCompanies = [protect, verifyRole('company')];
const approvedCompany = [...onlyCompanies, requireApprovedCompany];

/**
 * @swagger
 * tags:
 *   name: JobOffers
 *   description: Ofertas laborales. Los estudiantes las consultan; las empresas aprobadas las gestionan.
 */

/**
 * @swagger
 * /api/job-offers:
 *   get:
 *     summary: Listar ofertas activas (estudiantes; paginado y con filtros)
 *     tags: [JobOffers]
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
 *         description: "data: ofertas activas (con la empresa), meta: paginación"
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PaginatedResponse'
 */
router.get('/', ...onlyStudents, validate({ query: schemas.listQuery }), listActiveJobOffers);

/**
 * @swagger
 * /api/job-offers/mine:
 *   get:
 *     summary: Listar las ofertas de la empresa autenticada (paginado, con conteo de postulaciones por estado)
 *     tags: [JobOffers]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [Activo, Inactivo, Cerrada]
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
 *         description: Ofertas de la empresa. Cada una incluye applicationCounts (Pendiente, Aceptado, Rechazado, Retirada, total).
 */
router.get('/mine', ...onlyCompanies, validate({ query: schemas.mineQuery }), listMyJobOffers);

/**
 * @swagger
 * /api/job-offers/{id}/applications:
 *   get:
 *     summary: Listar los postulantes de una oferta propia (paginado; no incluye postulaciones retiradas)
 *     tags: [JobOffers]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [Pendiente, Aceptado, Rechazado]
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
 *         description: Postulaciones con el perfil del estudiante (nombre, correo, carrera, semestre, habilidades, hoja de vida)
 *       403:
 *         description: La oferta no pertenece a la empresa
 *       404:
 *         description: Oferta no encontrada
 */
router.get(
  '/:id/applications',
  ...onlyCompanies,
  validate({ params: idParams, query: schemas.applicationsQuery }),
  listJobOfferApplications
);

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
 *       409:
 *         description: La oferta está cerrada
 *   delete:
 *     summary: Cerrar definitivamente una oferta propia (no se borra; sus postulaciones se conservan)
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
 *         description: Oferta cerrada
 *       403:
 *         description: La oferta no pertenece a la empresa
 *       404:
 *         description: Oferta no encontrada
 *       409:
 *         description: La oferta ya está cerrada
 */
router.put('/:id', ...approvedCompany, validate({ params: idParams, body: schemas.updateBody }), updateJobOffer);
router.delete('/:id', ...approvedCompany, validate({ params: idParams }), closeJobOffer);

module.exports = router;
