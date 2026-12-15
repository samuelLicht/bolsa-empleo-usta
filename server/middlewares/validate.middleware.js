const HttpError = require('../utils/httpError');

// Valida params, query y body contra esquemas zod estrictos (rechaza propiedades no permitidas)
const validate = (schemas) => async (req, res, next) => {
  const errors = [];
  req.validated = {};

  for (const key of ['params', 'query', 'body']) {
    if (!schemas[key]) continue;
    const result = await schemas[key].safeParseAsync(req[key] ?? {});
    if (result.success) {
      req.validated[key] = result.data;
    } else {
      result.error.issues.forEach((issue) => {
        errors.push({
          field: [key, ...issue.path].join('.'),
          message: issue.message,
        });
      });
    }
  }

  if (errors.length > 0) {
    return next(new HttpError(400, 'Datos inválidos', errors.slice(0, 20)));
  }

  if (req.validated.body) req.body = req.validated.body;
  return next();
};

module.exports = { validate };
