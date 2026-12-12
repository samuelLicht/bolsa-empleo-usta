// Relación entre el rol del token y su modelo. Require diferido para evitar ciclos.
const { ROLES } = require('../constants/enums');

const getModelForRole = (role) => {
  switch (role) {
    case 'student':
      return require('../models/Student');
    case 'company':
      return require('../models/Company');
    case 'admin':
      return require('../models/Admin');
    default:
      return null;
  }
};

module.exports = { ROLES, getModelForRole };
