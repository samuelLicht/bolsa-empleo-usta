const { ACCESS_COOKIE, verifyAccessToken } = require('../services/token.service');
const { getModelForRole } = require('../utils/roles');

const unauthorized = (res, message = 'No autenticado') =>
  res.status(401).json({ success: false, message });

// Estados de cuenta que impiden cualquier acceso
const BLOCKED_STATUSES = ['Suspendido', 'Suspendida', 'Rechazada'];

/**
 * Verifica el JWT de la cookie HttpOnly y confirma en la base de datos que la cuenta
 * sigue existiendo, activa, verificada y que el token no fue revocado (tokenVersion).
 */
const verifyToken = async (req, res, next) => {
  const token = req.cookies?.[ACCESS_COOKIE];
  if (!token || typeof token !== 'string') return unauthorized(res);

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    return unauthorized(res, 'Sesión inválida o expirada');
  }

  const Model = getModelForRole(payload.role);
  if (!Model || !payload.sub) return unauthorized(res, 'Sesión inválida o expirada');

  const account = await Model.findById(payload.sub)
    .select('+tokenVersion status emailVerified mfaEnabled')
    .lean();

  if (!account || account.tokenVersion !== payload.tv) {
    return unauthorized(res, 'Sesión inválida o expirada');
  }
  if (BLOCKED_STATUSES.includes(account.status) || !account.emailVerified) {
    return unauthorized(res, 'La cuenta no está habilitada');
  }

  req.user = { id: String(account._id), role: payload.role, status: account.status };
  return next();
};

// Solo empresas aprobadas por un administrador
const requireApprovedCompany = (req, res, next) => {
  if (req.user?.role !== 'company' || req.user.status !== 'Aprobada') {
    return res.status(403).json({
      success: false,
      message: 'La empresa debe estar aprobada por un administrador para realizar esta acción',
    });
  }
  return next();
};

module.exports = { verifyToken, protect: verifyToken, requireApprovedCompany };
