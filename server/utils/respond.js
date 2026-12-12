/**
 * Formato único de las respuestas exitosas de la API:
 *   { success: true, message?: string, data?: any, meta?: { page, limit, total, totalPages } }
 * Los errores siguen saliendo del manejador global: { success: false, message, errors? }.
 */
const send = (res, status, { data, message, meta } = {}) =>
  res.status(status).json({
    success: true,
    ...(message ? { message } : {}),
    ...(data !== undefined ? { data } : {}),
    ...(meta ? { meta } : {}),
  });

// 200 con datos (y mensaje opcional)
const ok = (res, data, { message } = {}) => send(res, 200, { data, message });

// 201 al crear un recurso
const created = (res, data, { message } = {}) => send(res, 201, { data, message });

// 202 para solicitudes con respuesta genérica (registro, correos)
const accepted = (res, message) => send(res, 202, { message });

// 200 solo con mensaje
const done = (res, message) => send(res, 200, { message });

// 200 con una página de resultados
const paginated = (res, items, { page, limit, total }) =>
  send(res, 200, {
    data: items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });

module.exports = { ok, created, accepted, done, paginated };
