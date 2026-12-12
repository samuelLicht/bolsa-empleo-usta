const { z, email, loginPassword, newPassword } = require('./common');

const token = z.string({ error: 'Token inválido' }).min(20).max(200);

const loginBody = z.strictObject({ email, password: loginPassword });

const verifyEmailBody = z.strictObject({ token });

const resendVerificationBody = z.strictObject({
  email,
  role: z.enum(['student', 'company']),
});

const forgotPasswordBody = z.strictObject({
  email,
  role: z.enum(['student', 'company']),
});

const resetPasswordBody = z.strictObject({ token, password: newPassword });

const changePasswordBody = z.strictObject({
  currentPassword: loginPassword,
  newPassword,
});

const mfaBody = z.strictObject({
  code: z.string().regex(/^\d{6}$/, 'Código inválido'),
});

module.exports = {
  loginBody,
  verifyEmailBody,
  resendVerificationBody,
  forgotPasswordBody,
  resetPasswordBody,
  changePasswordBody,
  mfaBody,
};
