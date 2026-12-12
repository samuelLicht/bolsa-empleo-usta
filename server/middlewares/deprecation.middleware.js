// Fecha en que las rutas antiguas pasaron a ser alias (cabecera Deprecation, RFC 9745)
const DEPRECATED_AT = Math.floor(Date.UTC(2026, 11, 11) / 1000);

/**
 * Marca una ruta antigua que sigue funcionando como alias de la nueva.
 * `successor` es la ruta nueva, o una función (req) => ruta cuando depende de parámetros.
 */
const deprecated = (successor) => (req, res, next) => {
  const target = typeof successor === 'function' ? successor(req) : successor;
  res.setHeader('Deprecation', `@${DEPRECATED_AT}`);
  res.setHeader('Link', `<${target}>; rel="successor-version"`);
  next();
};

module.exports = { deprecated };
