const crypto = require('crypto');
const argon2 = require('argon2');
const bcrypt = require('bcryptjs');
const { PWNED_CHECK } = require('../config/env');
const logger = require('./logger');
const COMMON_PASSWORDS = require('./commonPasswords');

// Parámetros mínimos recomendados por OWASP para Argon2id
const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_MAX_LENGTH = 128;

const hashPassword = (plain) => argon2.hash(plain, ARGON2_OPTIONS);

const isLegacyBcrypt = (hash) => /^\$2[aby]\$/.test(hash || '');

// Verifica la contraseña. Soporta hashes bcrypt antiguos para migrarlos a Argon2id.
const verifyPassword = async (hash, plain) => {
  if (typeof hash !== 'string' || typeof plain !== 'string') {
    return { valid: false, needsRehash: false };
  }
  if (isLegacyBcrypt(hash)) {
    const valid = await bcrypt.compare(plain, hash);
    return { valid, needsRehash: valid };
  }
  try {
    const valid = await argon2.verify(hash, plain);
    return { valid, needsRehash: valid && argon2.needsRehash(hash, ARGON2_OPTIONS) };
  } catch {
    return { valid: false, needsRehash: false };
  }
};

// Hash ficticio para igualar tiempos cuando el usuario no existe (evita enumeración por tiempo)
let dummyHashPromise;
const verifyDummy = async (plain) => {
  dummyHashPromise ||= hashPassword(crypto.randomBytes(16).toString('hex'));
  await verifyPassword(await dummyHashPromise, typeof plain === 'string' ? plain : '');
  return { valid: false, needsRehash: false };
};

// Consulta opcional a Have I Been Pwned con k-anonimato (solo se envían 5 caracteres del SHA-1)
const isPwned = async (plain) => {
  if (!PWNED_CHECK) return false;
  const sha1 = crypto.createHash('sha1').update(plain).digest('hex').toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  try {
    const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true' },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return false;
    const body = await response.text();
    return body.split('\n').some((line) => {
      const [hashSuffix, count] = line.trim().split(':');
      return hashSuffix === suffix && Number(count) > 0;
    });
  } catch (error) {
    logger.warn({ err: error.message }, 'No se pudo consultar el servicio de contraseñas comprometidas');
    return false;
  }
};

// Política de contraseñas. Devuelve un mensaje de error o null si es válida.
const checkPasswordPolicy = async (password, { email, name } = {}) => {
  if (typeof password !== 'string') return 'La contraseña es obligatoria';
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `La contraseña debe tener mínimo ${PASSWORD_MIN_LENGTH} caracteres`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `La contraseña debe tener máximo ${PASSWORD_MAX_LENGTH} caracteres`;
  }

  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) return 'La contraseña es demasiado común';
  if (/^(.)\1+$/.test(password)) return 'La contraseña no puede ser un solo carácter repetido';

  const emailLocal = typeof email === 'string' ? email.split('@')[0].toLowerCase() : '';
  if (emailLocal.length >= 4 && lower.includes(emailLocal)) {
    return 'La contraseña no puede contener tu correo';
  }
  const firstName = typeof name === 'string' ? name.trim().split(/\s+/)[0].toLowerCase() : '';
  if (firstName.length >= 4 && lower.includes(firstName)) {
    return 'La contraseña no puede contener tu nombre';
  }

  if (await isPwned(password)) {
    return 'Esta contraseña aparece en filtraciones conocidas, elige otra';
  }
  return null;
};

module.exports = {
  hashPassword,
  verifyPassword,
  verifyDummy,
  checkPasswordPolicy,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
};
