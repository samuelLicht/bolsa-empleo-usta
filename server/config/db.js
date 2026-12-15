const mongoose = require('mongoose');
const logger = require('../utils/logger');

// Rechaza operadores de consulta ($ne, $gt, $where...) que lleguen dentro de valores del usuario
mongoose.set('sanitizeFilter', true);
mongoose.set('strictQuery', true);

// Conexión a MongoDB
const connectDB = async (uri) => {
  const conn = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 20,
  });
  logger.info({ host: conn.connection.host }, 'MongoDB conectado');
  return conn;
};

module.exports = connectDB;
