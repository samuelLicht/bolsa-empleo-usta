// Error HTTP controlado: su mensaje sí se puede mostrar al cliente
class HttpError extends Error {
  constructor(statusCode, message, details) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.expose = true;
    if (details) this.details = details;
  }
}

module.exports = HttpError;
