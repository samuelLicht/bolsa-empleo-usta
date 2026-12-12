const request = require('supertest');
const h = require('../helpers');
const mailService = require('../../services/mail.service');
const { sha256 } = require('../../utils/crypto');

const { Student, Company, RefreshToken, AuditLog } = h.models;

beforeAll(h.startDb);
afterAll(h.stopDb);
beforeEach(async () => {
  await h.clearDb();
  mailService.outbox.length = 0;
});

const extractToken = (message) => /token=([^\s&"]+)/.exec(message.text)[1];

describe('Registro de estudiantes', () => {
  test('rechaza correos fuera del dominio institucional', async () => {
    const client = await h.newClient();
    const res = await client.post('/api/students/register', {
      name: 'Ana',
      email: 'ana@gmail.com',
      password: h.PASSWORD,
      acceptPrivacyPolicy: true,
    });
    expect(res.status).toBe(400);
  });

  test('exige aceptar la política de datos y una contraseña robusta', async () => {
    const client = await h.newClient();
    const noPolicy = await client.post('/api/students/register', {
      name: 'Ana',
      email: 'ana@usta.edu.co',
      password: h.PASSWORD,
    });
    expect(noPolicy.status).toBe(400);

    const weak = await client.post('/api/students/register', {
      name: 'Ana',
      email: 'ana@usta.edu.co',
      password: '123456',
      acceptPrivacyPolicy: true,
    });
    expect(weak.status).toBe(400);

    const common = await client.post('/api/students/register', {
      name: 'Ana',
      email: 'ana@usta.edu.co',
      password: 'password1234',
      acceptPrivacyPolicy: true,
    });
    expect(common.status).toBe(400);
  });

  test('no permite enumerar correos: misma respuesta si ya existe', async () => {
    await h.createStudent({ email: 'existe@usta.edu.co' });
    const client = await h.newClient();
    const body = { name: 'Ana', email: 'existe@usta.edu.co', password: h.PASSWORD, acceptPrivacyPolicy: true };
    const dup = await client.post('/api/students/register', body);
    const fresh = await client.post('/api/students/register', { ...body, email: 'nuevo@usta.edu.co' });
    expect(dup.status).toBe(202);
    expect(fresh.status).toBe(202);
    expect(dup.body).toEqual(fresh.body);
  });

  test('flujo de verificación de correo con token de un solo uso', async () => {
    const client = await h.newClient();
    await client.post('/api/students/register', {
      name: 'Ana Gomez',
      email: 'ana.gomez@usta.edu.co',
      password: h.PASSWORD,
      acceptPrivacyPolicy: true,
    });

    // Sin verificar no puede iniciar sesión
    const before = await client.post('/api/students/login', { email: 'ana.gomez@usta.edu.co', password: h.PASSWORD });
    expect(before.status).toBe(403);

    const student = await Student.findOne({ email: 'ana.gomez@usta.edu.co' });
    expect(student.privacyPolicyVersion).toBeDefined();
    expect(student.privacyAcceptedAt).toBeInstanceOf(Date);

    const token = extractToken(mailService.outbox.at(-1));
    const verify = await client.post('/api/auth/verify-email', { token });
    expect(verify.status).toBe(200);

    const reuse = await client.post('/api/auth/verify-email', { token });
    expect(reuse.status).toBe(400);

    const after = await client.post('/api/students/login', { email: 'ana.gomez@usta.edu.co', password: h.PASSWORD });
    expect(after.status).toBe(200);
  });

  test('la contraseña se guarda con Argon2id', async () => {
    const student = await h.createStudent();
    const stored = await Student.findById(student._id).select('+password').lean();
    expect(stored.password).toMatch(/^\$argon2id\$/);
  });
});

describe('Login', () => {
  test('el endpoint público de registro de administradores ya no existe', async () => {
    const client = await h.newClient();
    const res = await client.post('/api/admin/register', { name: 'x', email: 'x@x.com', password: h.PASSWORD });
    expect(res.status).toBe(404);
  });

  test('inyección NoSQL en el login es rechazada', async () => {
    await h.createStudent();
    const client = await h.newClient();
    const res = await client.post('/api/students/login', { email: { $ne: null }, password: { $ne: null } });
    expect(res.status).toBe(400);
    expect(res.headers['set-cookie']?.some((c) => c.startsWith('access_token='))).toBeFalsy();
  });

  test('mensajes genéricos: usuario inexistente y contraseña incorrecta responden igual', async () => {
    const student = await h.createStudent();
    const client = await h.newClient();
    const unknown = await client.post('/api/students/login', { email: 'nadie@usta.edu.co', password: h.PASSWORD });
    const wrong = await client.post('/api/students/login', { email: student.email, password: 'Otra-Clave-Mala-123' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  test('el login entrega cookies HttpOnly y nunca el hash de la contraseña', async () => {
    const company = await h.createCompany();
    const client = await h.loginAs('company', company.email);
    const res = client.loginResponse;
    const cookies = res.headers['set-cookie'].join(';');
    expect(cookies).toMatch(/access_token=[^;]+;.*HttpOnly/i);
    expect(cookies).toMatch(/SameSite=Strict/i);
    expect(res.body.token).toBeUndefined();
    expect(h.containsKey(res.body, 'password')).toBe(false);
    expect(JSON.stringify(res.body)).not.toMatch(/\$argon2|\$2[aby]\$/);

    const profile = await client.get('/api/companies/profile');
    expect(profile.status).toBe(200);
    expect(h.containsKey(profile.body, 'password')).toBe(false);
  });

  test('bloqueo progresivo tras intentos fallidos', async () => {
    const student = await h.createStudent();
    const client = await h.newClient();
    for (let i = 0; i < 5; i += 1) {
      await client.post('/api/students/login', { email: student.email, password: 'Clave-Incorrecta-123' });
    }
    // Con la cuenta bloqueada, incluso la contraseña correcta es rechazada
    const res = await client.post('/api/students/login', { email: student.email, password: h.PASSWORD });
    expect(res.status).toBe(401);
    const locked = await Student.findById(student._id).select('+lockUntil').lean();
    expect(locked.lockUntil.getTime()).toBeGreaterThan(Date.now());
    expect(await AuditLog.exists({ action: 'auth.account_locked' })).toBeTruthy();
  });

  test('rate limiting en el login (429)', async () => {
    const client = await h.newClient();
    const statuses = [];
    for (let i = 0; i < 12; i += 1) {
      const res = await client.post('/api/students/login', { email: 'spray@usta.edu.co', password: 'Clave-Incorrecta-123' });
      statuses.push(res.status);
    }
    expect(statuses).toContain(429);
  });

  test('una cuenta suspendida no puede iniciar sesión', async () => {
    const company = await h.createCompany({ status: 'Suspendida' });
    const client = await h.newClient();
    const res = await client.post('/api/companies/login', { email: company.email, password: h.PASSWORD });
    expect(res.status).toBe(403);
  });
});

describe('CSRF y origen', () => {
  test('una petición que cambia estado sin token CSRF es rechazada', async () => {
    const res = await request(h.app)
      .post('/api/students/login')
      .send({ email: 'a@usta.edu.co', password: h.PASSWORD });
    expect(res.status).toBe(403);
  });

  test('un token CSRF de otra sesión no sirve', async () => {
    const a = await h.newClient();
    const b = await h.newClient();
    a.csrf = b.csrf;
    const res = await a.post('/api/students/login', { email: 'a@usta.edu.co', password: h.PASSWORD });
    expect(res.status).toBe(403);
  });

  test('orígenes no permitidos son rechazados', async () => {
    const client = await h.newClient();
    const res = await client.agent
      .post('/api/students/login')
      .set('Origin', 'https://sitio-malicioso.com')
      .set('X-CSRF-Token', client.csrf)
      .send({ email: 'a@usta.edu.co', password: h.PASSWORD });
    expect(res.status).toBe(403);
  });
});

describe('Sesiones y tokens', () => {
  test('sin cookie de sesión no hay acceso; un JWT manipulado es rechazado', async () => {
    const client = await h.newClient();
    expect((await client.get('/api/students/profile')).status).toBe(401);

    const forged = await client.agent
      .get('/api/students/profile')
      .set('Cookie', 'access_token=eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIiwicm9sZSI6ImFkbWluIn0.');
    expect(forged.status).toBe(401);
  });

  test('rotación de refresh token y detección de reutilización', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    const original = client.loginResponse.headers['set-cookie']
      .find((c) => c.startsWith('refresh_token='))
      .split(';')[0]
      .split('=')[1];

    const first = await client.post('/api/auth/refresh');
    expect(first.status).toBe(200);

    // Pasado el periodo de gracia (REFRESH_REUSE_GRACE_SECONDS) la reutilización ya no es una carrera entre pestañas
    await RefreshToken.updateOne({ tokenHash: sha256(original) }, { revokedAt: new Date(Date.now() - 60 * 1000) });

    // Un atacante reutiliza el refresh token original (con su propia sesión CSRF)
    const csrfRes = await request(h.app).get('/api/auth/csrf');
    const csrfCookies = csrfRes.headers['set-cookie'].map((c) => c.split(';')[0]);
    const reuse = await request(h.app)
      .post('/api/auth/refresh')
      .set('Origin', h.ORIGIN)
      .set('X-CSRF-Token', csrfRes.body.data.csrfToken)
      .set('Cookie', [...csrfCookies, `refresh_token=${original}`].join('; '));
    expect(reuse.status).toBe(401);

    // Toda la familia queda revocada y la sesión legítima también se invalida
    expect(await RefreshToken.countDocuments({ user: student._id, revokedAt: null })).toBe(0);
    expect((await client.get('/api/students/profile')).status).toBe(401);
    expect(await AuditLog.exists({ action: 'auth.refresh_reuse_detected' })).toBeTruthy();
  });

  test('logout revoca el refresh token', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    const logout = await client.post('/api/auth/logout');
    expect(logout.status).toBe(200);
    client.csrf = logout.body.data.csrfToken;
    expect((await client.post('/api/auth/refresh')).status).toBe(401);
  });

  test('una empresa suspendida con un token anterior pierde el acceso', async () => {
    const company = await h.createCompany();
    const client = await h.loginAs('company', company.email);
    expect((await client.get('/api/companies/profile')).status).toBe(200);

    await Company.updateOne({ _id: company._id }, { status: 'Suspendida' });
    expect((await client.get('/api/companies/profile')).status).toBe(401);
  });

  test('logout-all invalida todas las sesiones activas', async () => {
    const student = await h.createStudent();
    const deviceA = await h.loginAs('student', student.email);
    const deviceB = await h.loginAs('student', student.email);
    expect((await deviceA.post('/api/auth/logout-all')).status).toBe(200);
    expect((await deviceB.get('/api/students/profile')).status).toBe(401);
  });

  test('cambio de contraseña exige la actual y revoca sesiones', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    const other = await h.loginAs('student', student.email);

    const bad = await client.post('/api/auth/change-password', {
      currentPassword: 'Incorrecta-123456',
      newPassword: 'Nueva-Clave-Segura-2027',
    });
    expect(bad.status).toBe(400);

    const ok = await client.post('/api/auth/change-password', {
      currentPassword: h.PASSWORD,
      newPassword: 'Nueva-Clave-Segura-2027',
    });
    expect(ok.status).toBe(200);
    expect((await other.get('/api/students/profile')).status).toBe(401);
    expect(mailService.outbox.at(-1).subject).toMatch(/contraseña fue cambiada/i);
  });

  test('recuperación de contraseña: respuesta genérica y token de un solo uso', async () => {
    const student = await h.createStudent();
    const client = await h.newClient();

    const unknown = await client.post('/api/auth/forgot-password', { email: 'nadie@usta.edu.co', role: 'student' });
    const known = await client.post('/api/auth/forgot-password', { email: student.email, role: 'student' });
    expect(unknown.status).toBe(202);
    expect(known.status).toBe(202);
    expect(unknown.body).toEqual(known.body);

    const token = extractToken(mailService.outbox.at(-1));
    const reset = await client.post('/api/auth/reset-password', { token, password: 'Otra-Clave-Segura-2027' });
    expect(reset.status).toBe(200);
    const again = await client.post('/api/auth/reset-password', { token, password: 'Otra-Clave-Segura-2028' });
    expect(again.status).toBe(400);

    const login = await client.post('/api/students/login', { email: student.email, password: 'Otra-Clave-Segura-2027' });
    expect(login.status).toBe(200);
  });

  test('migra hashes bcrypt antiguos a Argon2id al iniciar sesión', async () => {
    const bcrypt = require('bcryptjs');
    const student = await h.createStudent();
    await Student.collection.updateOne({ _id: student._id }, { $set: { password: await bcrypt.hash(h.PASSWORD, 10) } });

    await h.loginAs('student', student.email);
    const stored = await Student.findById(student._id).select('+password +passwordChangedAt').lean();
    expect(stored.password).toMatch(/^\$argon2id\$/);
    expect(stored.passwordChangedAt).toBeUndefined();
  });
});
