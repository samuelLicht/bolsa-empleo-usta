const crypto = require('crypto');
const { DATA_ENCRYPTION_KEY } = require('../config/env');

const KEY = Buffer.from(DATA_ENCRYPTION_KEY, 'hex');
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

// Token aleatorio criptográficamente seguro (para refresh, verificación de correo y reset)
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

// Hash SHA-256: los tokens se guardan hasheados, nunca en claro
const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

// Cifrado autenticado AES-256-GCM. Formato: iv.authTag.ciphertext (base64url)
const encrypt = (plainText) => {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, KEY, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv, authTag, encrypted].map((part) => part.toString('base64url')).join('.');
};

const decrypt = (payload) => {
  const [iv, authTag, encrypted] = String(payload)
    .split('.')
    .map((part) => Buffer.from(part, 'base64url'));
  const decipher = crypto.createDecipheriv(ALGORITHM, KEY, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
};

module.exports = { randomToken, sha256, encrypt, decrypt };
