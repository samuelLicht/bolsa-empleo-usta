const path = require('path');
const dotenv = require('dotenv');

// Cargar variables de entorno desde server/.env sin depender del directorio de trabajo
dotenv.config({ path: path.join(__dirname, '../.env'), quiet: true });

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProduction = NODE_ENV === 'production';
const isTest = NODE_ENV === 'test';

const list = (value, fallback = '') =>
  (value || fallback)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const bool = (value, fallback = false) => {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes'].includes(String(value).toLowerCase());
};

const int = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const config = {
  NODE_ENV,
  isProduction,
  isTest,
  PORT: int(process.env.PORT, 3000),
  MONGODB_URI: process.env.MONGODB_URI,

  // JWT de acceso
  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET,
  JWT_ISSUER: process.env.JWT_ISSUER || 'bolsa-empleo-usta-api',
  JWT_AUDIENCE: process.env.JWT_AUDIENCE || 'bolsa-empleo-usta-client',
  ACCESS_TOKEN_TTL: process.env.ACCESS_TOKEN_TTL || '15m',
  REFRESH_TOKEN_TTL_DAYS: int(process.env.REFRESH_TOKEN_TTL_DAYS, 7),
  MAX_SESSION_DAYS: int(process.env.MAX_SESSION_DAYS, 30),
  // Ventana en la que reusar un refresh token recién rotado se trata como carrera entre pestañas, no como robo
  REFRESH_REUSE_GRACE_SECONDS: int(process.env.REFRESH_REUSE_GRACE_SECONDS, 10),

  // CSRF y cifrado de datos sensibles
  CSRF_SECRET: process.env.CSRF_SECRET,
  DATA_ENCRYPTION_KEY: process.env.DATA_ENCRYPTION_KEY,

  // Cookies
  COOKIE_SAMESITE: (process.env.COOKIE_SAMESITE || 'strict').toLowerCase(),
  COOKIE_DOMAIN: process.env.COOKIE_DOMAIN || undefined,
  COOKIE_SECURE: bool(process.env.COOKIE_SECURE, isProduction),

  // HTTP
  CORS_ORIGINS: list(process.env.CORS_ORIGINS, 'http://localhost:5173'),
  TRUST_PROXY: int(process.env.TRUST_PROXY, 0),
  ENABLE_API_DOCS: bool(process.env.ENABLE_API_DOCS, false) && !isProduction,
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',

  // Límites de tasa (ventana de 15 minutos salvo que se indique otra). Pensados para una red de campus
  // donde muchos usuarios comparten la misma IP pública: lo autenticado se limita por usuario.
  RATE_LIMITS: Object.freeze({
    GLOBAL_IP: int(process.env.RATE_LIMIT_GLOBAL_IP, 3000),
    USER: int(process.env.RATE_LIMIT_USER, 1000),
    LOGIN: int(process.env.RATE_LIMIT_LOGIN, 10), // por IP + correo
    LOGIN_IP: int(process.env.RATE_LIMIT_LOGIN_IP, 300),
    REGISTER: int(process.env.RATE_LIMIT_REGISTER, 100), // por hora
    EMAIL_ACTION: int(process.env.RATE_LIMIT_EMAIL_ACTION, 5), // por hora, por IP + correo
    TOKEN: int(process.env.RATE_LIMIT_TOKEN, 300),
    MFA: int(process.env.RATE_LIMIT_MFA, 30),
    REFRESH: int(process.env.RATE_LIMIT_REFRESH, 10), // por refresh token
  }),

  // Registro
  STUDENT_EMAIL_DOMAINS: list(process.env.STUDENT_EMAIL_DOMAINS, 'usta.edu.co').map((d) =>
    d.toLowerCase()
  ),
  PRIVACY_POLICY_VERSION: process.env.PRIVACY_POLICY_VERSION || '1.0',
  PWNED_CHECK: bool(process.env.PWNED_CHECK, false),

  // Correo
  SMTP_HOST: process.env.SMTP_HOST,
  SMTP_PORT: int(process.env.SMTP_PORT, 587),
  SMTP_SECURE: bool(process.env.SMTP_SECURE, false),
  SMTP_USER: process.env.SMTP_USER,
  SMTP_PASS: process.env.SMTP_PASS,
  MAIL_FROM: process.env.MAIL_FROM || 'Bolsa de Empleo USTA <no-reply@usta.edu.co>',

  // Auditoría y logs
  AUDIT_RETENTION_DAYS: int(process.env.AUDIT_RETENTION_DAYS, 365),
  LOG_LEVEL: process.env.LOG_LEVEL || (isTest ? 'silent' : 'info'),
};

// Validación de configuración al arrancar: si falta algo crítico el proceso no inicia
const validateConfig = () => {
  const errors = [];

  if (!config.MONGODB_URI && !isTest) errors.push('MONGODB_URI es obligatorio');

  if (!config.JWT_ACCESS_SECRET || Buffer.byteLength(config.JWT_ACCESS_SECRET) < 32) {
    errors.push('JWT_ACCESS_SECRET es obligatorio y debe tener al menos 32 caracteres');
  }
  if (!config.CSRF_SECRET || Buffer.byteLength(config.CSRF_SECRET) < 32) {
    errors.push('CSRF_SECRET es obligatorio y debe tener al menos 32 caracteres');
  }
  if (!/^[0-9a-fA-F]{64}$/.test(config.DATA_ENCRYPTION_KEY || '')) {
    errors.push('DATA_ENCRYPTION_KEY es obligatorio (64 caracteres hexadecimales = 32 bytes)');
  }
  if (config.JWT_ACCESS_SECRET && config.JWT_ACCESS_SECRET === config.CSRF_SECRET) {
    errors.push('JWT_ACCESS_SECRET y CSRF_SECRET deben ser distintos');
  }
  if (!['strict', 'lax', 'none'].includes(config.COOKIE_SAMESITE)) {
    errors.push('COOKIE_SAMESITE debe ser strict, lax o none');
  }
  if (config.COOKIE_SAMESITE === 'none' && !config.COOKIE_SECURE) {
    errors.push('COOKIE_SAMESITE=none requiere COOKIE_SECURE=true');
  }
  if (isProduction) {
    if (!config.COOKIE_SECURE) errors.push('En producción COOKIE_SECURE debe ser true');
    if (!config.SMTP_HOST) errors.push('En producción SMTP_HOST es obligatorio');
    if (config.CORS_ORIGINS.some((origin) => origin === '*')) {
      errors.push('CORS_ORIGINS no puede contener * en producción');
    }
  }

  if (errors.length > 0) {
    const error = new Error(`Configuración inválida:\n - ${errors.join('\n - ')}`);
    error.isConfigError = true;
    throw error;
  }
};

validateConfig();

module.exports = Object.freeze(config);
