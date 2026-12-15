const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const pinoHttp = require('pino-http');
const config = require('./config/env');
const logger = require('./utils/logger');
require('./config/db'); // configuración global de mongoose (sanitizeFilter)

const { errorHandler, notFound } = require('./middlewares/error.middleware');
const { verifyOrigin, csrfProtection } = require('./middlewares/csrf.middleware');
const { globalLimiter } = require('./middlewares/rateLimit.middleware');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', config.TRUST_PROXY);
// Query parser simple: no convierte ?a[b]=c en objetos
app.set('query parser', 'simple');

// Identificador de correlación y logs estructurados
app.use(
  pinoHttp({
    logger,
    genReqId: (req, res) => {
      const incoming = req.headers['x-request-id'];
      const id = typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
    autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/ready' },
    serializers: {
      req: (req) => ({ id: req.id, method: req.method, url: req.url }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  })
);

// Cabeceras de seguridad (API JSON: CSP restrictiva, sin iframes)
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
    strictTransportSecurity: config.isProduction
      ? { maxAge: 63072000, includeSubDomains: true, preload: true }
      : false,
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'no-referrer' },
  })
);
app.use((req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
});

// CORS: solo orígenes permitidos, con credenciales (cookies)
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || config.CORS_ORIGINS.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Request-Id'],
    // Legibles desde el frontend: correlación de errores y aviso de rutas antiguas
    exposedHeaders: ['X-Request-Id', 'Deprecation', 'Link'],
    maxAge: 600,
  })
);

// Límites de tamaño y parseo
app.use(express.json({ limit: '20kb', strict: true }));
app.use(cookieParser());

// Salud del servicio (sin datos internos)
app.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));
// Lista para recibir tráfico solo si la base de datos está conectada (para balanceadores y orquestadores)
app.get('/ready', (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable' });
});
app.get('/', (req, res) => res.json({ message: 'Bolsa de Empleo USTA API' }));
app.get('/favicon.ico', (req, res) => res.status(204).end());

// Documentación Swagger solo fuera de producción y si se habilita explícitamente
// (swagger-jsdoc y swagger-ui-express son dependencias de desarrollo: no se instalan en producción)
const loadDocs = () => {
  try {
    return { swaggerUi: require('swagger-ui-express'), swaggerSpec: require('./config/swagger') };
  } catch {
    logger.warn('ENABLE_API_DOCS=true pero las dependencias de documentación no están instaladas');
    return null;
  }
};
const docs = config.ENABLE_API_DOCS ? loadDocs() : null;
if (docs) {
  const { swaggerUi, swaggerSpec } = docs;
  const docsHelmet = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        frameAncestors: ["'none'"],
      },
    },
  });
  app.use('/api-docs', docsHelmet, swaggerUi.serve, swaggerUi.setup(swaggerSpec));
}

// API: sin caché, límite global, verificación de origen y CSRF
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
});
app.use('/api', globalLimiter, verifyOrigin, csrfProtection);

app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/students', require('./routes/student.routes'));
app.use('/api/companies', require('./routes/company.routes'));
app.use('/api/job-offers', require('./routes/jobOffer.routes'));
app.use('/api/applications', require('./routes/application.routes'));
app.use('/api/admin', require('./routes/admin.routes'));

// Manejo de errores (siempre al final)
app.use(notFound);
app.use(errorHandler);

module.exports = app;
