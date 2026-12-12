const swaggerJsdoc = require('swagger-jsdoc');
const path = require('path');

const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Bolsa de Empleo USTA API',
      version: '1.0.0',
      description: 'Documentación de endpoints. Solo disponible fuera de producción (ENABLE_API_DOCS=true).',
    },
    servers: [
      {
        url: process.env.API_PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`,
        description: process.env.API_PUBLIC_URL ? 'Servidor configurado' : 'Servidor local',
      },
    ],
    components: {
      securitySchemes: {
        // La sesión viaja en una cookie HttpOnly emitida por los endpoints de login
        cookieAuth: {
          type: 'apiKey',
          in: 'cookie',
          name: 'access_token',
        },
        // Token obtenido en GET /api/auth/csrf, obligatorio en POST/PUT/PATCH/DELETE
        csrfToken: {
          type: 'apiKey',
          in: 'header',
          name: 'X-CSRF-Token',
        },
      },
      // Formato común de las respuestas
      schemas: {
        SuccessResponse: {
          type: 'object',
          description: 'Respuesta exitosa: data contiene el recurso y message es opcional',
          properties: {
            success: { type: 'boolean', example: true },
            message: { type: 'string' },
            data: {},
          },
        },
        PaginationMeta: {
          type: 'object',
          properties: {
            page: { type: 'integer', example: 1 },
            limit: { type: 'integer', example: 20 },
            total: { type: 'integer', example: 42 },
            totalPages: { type: 'integer', example: 3 },
          },
        },
        PaginatedResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            data: { type: 'array', items: {} },
            meta: { $ref: '#/components/schemas/PaginationMeta' },
          },
        },
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string' },
            errors: {
              type: 'array',
              items: {
                type: 'object',
                properties: { field: { type: 'string' }, message: { type: 'string' } },
              },
            },
          },
        },
        AuthSession: {
          type: 'object',
          description: 'Respuesta de login y de GET /api/auth/me (csrfToken solo en el login)',
          properties: {
            success: { type: 'boolean', example: true },
            data: {
              type: 'object',
              properties: {
                csrfToken: { type: 'string' },
                role: { type: 'string', enum: ['student', 'company', 'admin'] },
                user: { type: 'object' },
              },
            },
          },
        },
      },
    },
  },
  apis: [
    path.join(__dirname, '../routes/*.js').replace(/\\/g, '/'),
    path.join(__dirname, '../models/*.js').replace(/\\/g, '/'),
  ],
};

module.exports = swaggerJsdoc(swaggerOptions);
