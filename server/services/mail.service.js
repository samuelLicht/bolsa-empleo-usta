const nodemailer = require('nodemailer');
const config = require('../config/env');
const logger = require('../utils/logger');

// En desarrollo y pruebas no se envían correos reales si no hay SMTP configurado
const useFakeTransport = !config.SMTP_HOST;

const transporter = useFakeTransport
  ? nodemailer.createTransport({ jsonTransport: true })
  : nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_SECURE,
      requireTLS: !config.SMTP_SECURE,
      auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASS } : undefined,
      tls: { minVersion: 'TLSv1.2' },
    });

// Bandeja en memoria, solo para pruebas automatizadas
const outbox = [];

const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );

const layout = (title, body) => `<!doctype html>
<html lang="es"><body style="font-family:Arial,sans-serif;color:#222">
<h2>${escapeHtml(title)}</h2>
${body}
<p style="color:#777;font-size:12px">Bolsa de Empleo USTA. Si no reconoces esta solicitud, ignora este mensaje.
Nunca te pediremos tu contraseña ni pagos por correo.</p>
</body></html>`;

/**
 * Envía el correo en segundo plano: quien llama no espera al servidor SMTP.
 * Así la respuesta HTTP tarda lo mismo exista o no la cuenta (evita enumeración por tiempo)
 * y un SMTP lento no bloquea las peticiones. Los fallos quedan en el log.
 */
const send = ({ to, subject, text, html }) => {
  const message = { from: config.MAIL_FROM, to, subject, text, html };
  // En pruebas el mensaje queda en la bandeja antes de responder (síncrono)
  if (config.isTest) outbox.push(message);
  transporter
    .sendMail(message)
    .then(() => {
      if (useFakeTransport && !config.isProduction && !config.isTest) {
        // Solo en desarrollo local: permite usar los enlaces sin servidor SMTP
        logger.info({ to, subject, text }, 'Correo simulado (sin SMTP configurado)');
      }
    })
    .catch((error) => {
      logger.error({ err: error.message, subject }, 'Error enviando correo');
    });
};

const link = (path, token) => `${config.FRONTEND_URL}${path}?token=${encodeURIComponent(token)}`;

const sendVerificationEmail = (to, name, token) => {
  const url = link('/verificar-correo', token);
  return send({
    to,
    subject: 'Confirma tu correo - Bolsa de Empleo USTA',
    text: `Hola ${name}, confirma tu correo en: ${url} (el enlace vence en 24 horas).`,
    html: layout(
      'Confirma tu correo',
      `<p>Hola ${escapeHtml(name)},</p><p>Confirma tu correo para activar tu cuenta:</p>
<p><a href="${escapeHtml(url)}">Confirmar correo</a></p><p>El enlace vence en 24 horas.</p>`
    ),
  });
};

const sendPasswordResetEmail = (to, name, token) => {
  const url = link('/restablecer-contrasena', token);
  return send({
    to,
    subject: 'Restablece tu contraseña - Bolsa de Empleo USTA',
    text: `Hola ${name}, restablece tu contraseña en: ${url} (el enlace vence en 30 minutos).`,
    html: layout(
      'Restablecer contraseña',
      `<p>Hola ${escapeHtml(name)},</p><p>Recibimos una solicitud para restablecer tu contraseña:</p>
<p><a href="${escapeHtml(url)}">Restablecer contraseña</a></p><p>El enlace vence en 30 minutos y solo se puede usar una vez.</p>`
    ),
  });
};

const sendAccountExistsEmail = (to) =>
  send({
    to,
    subject: 'Intento de registro - Bolsa de Empleo USTA',
    text: 'Alguien intentó registrarse con tu correo, pero ya tienes una cuenta. Si fuiste tú, inicia sesión o recupera tu contraseña.',
    html: layout(
      'Ya tienes una cuenta',
      '<p>Alguien intentó registrarse con tu correo, pero ya tienes una cuenta. Si fuiste tú, inicia sesión o recupera tu contraseña.</p>'
    ),
  });

const sendPasswordChangedEmail = (to, name) =>
  send({
    to,
    subject: 'Tu contraseña fue cambiada - Bolsa de Empleo USTA',
    text: `Hola ${name}, la contraseña de tu cuenta fue cambiada y se cerraron todas tus sesiones. Si no fuiste tú, contacta al administrador de inmediato.`,
    html: layout(
      'Contraseña cambiada',
      `<p>Hola ${escapeHtml(name)},</p><p>La contraseña de tu cuenta fue cambiada y se cerraron todas tus sesiones.</p>
<p>Si no fuiste tú, contacta al administrador de inmediato.</p>`
    ),
  });

const sendCompanyStatusEmail = (to, companyName, status, reason) =>
  send({
    to,
    subject: `Estado de tu empresa: ${status} - Bolsa de Empleo USTA`,
    text: `La empresa ${companyName} ahora está en estado ${status}.${reason ? ` Motivo: ${reason}` : ''}`,
    html: layout(
      'Actualización del estado de tu empresa',
      `<p>La empresa <strong>${escapeHtml(companyName)}</strong> ahora está en estado <strong>${escapeHtml(status)}</strong>.</p>
${reason ? `<p>Motivo: ${escapeHtml(reason)}</p>` : ''}`
    ),
  });

module.exports = {
  outbox,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendAccountExistsEmail,
  sendPasswordChangedEmail,
  sendCompanyStatusEmail,
};
