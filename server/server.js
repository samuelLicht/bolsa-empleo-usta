let config;
try {
  config = require('./config/env');
} catch (error) {
  if (error.isConfigError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}

const mongoose = require('mongoose');
const logger = require('./utils/logger');
const connectDB = require('./config/db');
const app = require('./app');

const start = async () => {
  try {
    await connectDB(config.MONGODB_URI);
  } catch (error) {
    logger.fatal({ err: error.message }, 'Error al conectar a MongoDB');
    process.exit(1);
  }

  const server = app.listen(config.PORT, () => {
    logger.info(`Servidor corriendo en http://localhost:${config.PORT}`);
  });

  // Tiempos máximos para mitigar conexiones lentas (Slowloris) y peticiones colgadas
  server.requestTimeout = 30 * 1000;
  server.headersTimeout = 20 * 1000;
  server.keepAliveTimeout = 5 * 1000;

  const shutdown = (signal) => {
    logger.info({ signal }, 'Cerrando servidor');
    server.close(async () => {
      await mongoose.connection.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
};

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Promesa rechazada sin manejar');
});
process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'Excepción no controlada');
  process.exit(1);
});

start();
