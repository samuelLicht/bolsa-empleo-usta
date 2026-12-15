const { audit } = require('../services/audit.service');

// Verificar rol del usuario autenticado (denegar por defecto)
const verifyRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'No autenticado' });
    }

    if (!roles.includes(req.user.role)) {
      audit(req, 'access.forbidden_role', {
        result: 'denied',
        metadata: { path: req.originalUrl.slice(0, 200), method: req.method, required: roles },
      });
      return res.status(403).json({
        success: false,
        message: 'Acceso denegado. No tienes permisos para esta acción',
      });
    }

    return next();
  };
};

module.exports = { verifyRole };
