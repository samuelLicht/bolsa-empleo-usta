/**
 * Crea un administrador con MFA (TOTP) obligatorio.
 * Uso: npm run create-admin
 * Solo debe ejecutarse con acceso directo al servidor y a la base de datos.
 */
const readline = require('readline');
const { Writable } = require('stream');
const mongoose = require('mongoose');
const { generateSecret, generateURI } = require('otplib');
const config = require('../config/env');
const connectDB = require('../config/db');
const Admin = require('../models/Admin');
const { encrypt } = require('../utils/crypto');
const { checkPasswordPolicy } = require('../utils/password');
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Salida silenciable para no mostrar la contraseña en pantalla
let muted = false;
const output = new Writable({
  write(chunk, encoding, callback) {
    if (!muted) process.stdout.write(chunk, encoding);
    callback();
  },
});
const rl = readline.createInterface({ input: process.stdin, output, terminal: true });

const ask = (question, { hidden = false } = {}) =>
  new Promise((resolve) => {
    process.stdout.write(question);
    muted = hidden;
    rl.question('', (answer) => {
      muted = false;
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });

const main = async () => {
  await connectDB(config.MONGODB_URI);

  const name = await ask('Nombre del administrador: ');
  if (name.length < 2) throw new Error('Nombre inválido');

  const email = (await ask('Correo: ')).toLowerCase();
  if (!emailRegex.test(email)) throw new Error('Correo inválido');
  if (await Admin.exists({ email })) throw new Error('Ya existe un administrador con ese correo');

  const password = await ask('Contraseña (mínimo 12 caracteres): ', { hidden: true });
  const policyError = await checkPasswordPolicy(password, { email, name });
  if (policyError) throw new Error(policyError);
  const confirm = await ask('Confirmar contraseña: ', { hidden: true });
  if (password !== confirm) throw new Error('Las contraseñas no coinciden');

  const secret = generateSecret();
  await Admin.create({
    name,
    email,
    password,
    emailVerified: true,
    mfaEnabled: true,
    mfaSecret: encrypt(secret),
  });

  const uri = generateURI({ issuer: 'Bolsa de Empleo USTA', label: email, secret });
  console.log('\nAdministrador creado.');
  console.log('Registra esta URI en tu aplicación autenticadora (Google Authenticator, Authy, etc.):');
  console.log(uri);
  console.log('O ingresa la clave manualmente:', secret);
  console.log('Guárdala en un lugar seguro: no se volverá a mostrar.\n');
};

main()
  .catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    rl.close();
    await mongoose.connection.close().catch(() => {});
  });
