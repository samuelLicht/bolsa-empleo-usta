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
        url: `http://localhost:${process.env.PORT || 3000}`,
        description: 'Servidor local',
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
    },
  },
  apis: [
    path.join(__dirname, '../routes/*.js').replace(/\\/g, '/'),
    path.join(__dirname, '../models/*.js').replace(/\\/g, '/'),
  ],
};

module.exports = swaggerJsdoc(swaggerOptions);
