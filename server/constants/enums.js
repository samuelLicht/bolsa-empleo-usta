/**
 * Valores fijos del dominio: única fuente para modelos, validadores y servicios.
 * Si cambias uno aquí, revisa también la documentación Swagger (JSDoc en models/ y routes/).
 */

// Cuentas
const ROLES = ['student', 'company', 'admin'];
const STUDENT_STATUSES = ['Activo', 'Suspendido'];
const ADMIN_STATUSES = ['Activo', 'Suspendido'];
const COMPANY_STATUSES = ['Pendiente', 'Aprobada', 'Rechazada', 'Suspendida'];
// Estados de cuenta que impiden iniciar sesión o usar una sesión existente
const BLOCKED_STATUSES = ['Suspendido', 'Suspendida', 'Rechazada'];

// Empresas
const COMPANY_SECTORS = [
  'Tecnología',
  'Salud',
  'Educación',
  'Financiero',
  'Industrial',
  'Comercio',
  'Construcción',
  'Transporte',
  'Agropecuario',
  'Otro',
];
const COMPANY_TYPES = ['Privada', 'Pública', 'Mixta', 'Otro'];
const COMPANY_SIZES = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1001+'];

// Ofertas
const JOB_MODALITIES = ['Presencial', 'Remoto', 'Hibrido'];
const CONTRACT_TYPES = ['Tiempo completo', 'Medio tiempo', 'Contrato temporal'];
const CURRENCIES = ['COP', 'USD', 'EUR'];
// Cerrada es definitiva: reemplaza al borrado para conservar las postulaciones
const JOB_OFFER_STATUSES = ['Activo', 'Inactivo', 'Cerrada'];

// Postulaciones
const APPLICATION_STATUSES = ['Pendiente', 'Aceptado', 'Rechazado', 'Retirada'];
const APPLICATION_DECISIONS = ['Aceptado', 'Rechazado'];

// Tokens por correo y auditoría
const EMAIL_TOKEN_TYPES = ['verify', 'reset'];
const AUDIT_RESULTS = ['success', 'failure', 'denied'];

module.exports = {
  ROLES,
  STUDENT_STATUSES,
  ADMIN_STATUSES,
  COMPANY_STATUSES,
  BLOCKED_STATUSES,
  COMPANY_SECTORS,
  COMPANY_TYPES,
  COMPANY_SIZES,
  JOB_MODALITIES,
  CONTRACT_TYPES,
  CURRENCIES,
  JOB_OFFER_STATUSES,
  APPLICATION_STATUSES,
  APPLICATION_DECISIONS,
  EMAIL_TOKEN_TYPES,
  AUDIT_RESULTS,
};
