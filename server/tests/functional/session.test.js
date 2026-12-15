const request = require('supertest');
const crypto = require('crypto');
const h = require('../helpers');
const mailService = require('../../services/mail.service');

const { Student, RefreshToken, AuditLog } = h.models;

beforeAll(h.startDb);
afterAll(h.stopDb);
beforeEach(async () => {
  await h.clearDb();
  mailService.outbox.length = 0;
});

const extractToken = (message) => /token=([^\s&"]+)/.exec(message.text)[1];

// Petición de refresh con un refresh token arbitrario y una sesión CSRF propia
const refreshWith = async (refreshToken) => {
  const csrfRes = await request(h.app).get('/api/auth/csrf');
  const csrfCookies = csrfRes.headers['set-cookie'].map((c) => c.split(';')[0]);
  return request(h.app)
    .post('/api/auth/refresh')
    .set('Origin', h.ORIGIN)
    .set('X-CSRF-Token', csrfRes.body.data.csrfToken)
    .set('Cookie', [...csrfCookies, `refresh_token=${refreshToken}`].join('; '));
};

describe('Restablecer contraseña', () => {
  test('si la contraseña nueva no cumple la política, el mismo enlace sigue sirviendo', async () => {
    const student = await h.createStudent({ name: 'Mariana Torres' });
    const client = await h.newClient();
    await client.post('/api/auth/forgot-password', { email: student.email, role: 'student' });
    const token = extractToken(mailService.outbox.at(-1));

    // Contiene el nombre: la política la rechaza
    const weak = await client.post('/api/auth/reset-password', { token, password: 'mariana-clave-2027' });
    expect(weak.status).toBe(400);
    expect(weak.body.message).toMatch(/nombre/);

    const strong = await client.post('/api/auth/reset-password', { token, password: 'Otra-Clave-Segura-2027' });
    expect(strong.status).toBe(200);
    expect((await client.post('/api/auth/reset-password', { token, password: 'Otra-Clave-Segura-2028' })).status).toBe(
      400
    );
  });
});

describe('Renovación de sesión', () => {
  test('dos renovaciones simultáneas (dos pestañas) no cierran la sesión', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);

    const results = await Promise.all([client.post('/api/auth/refresh'), client.post('/api/auth/refresh')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);

    // La respuesta 409 no borra cookies: la sesión sigue activa y se puede seguir renovando
    const loser = results.find((r) => r.status === 409);
    expect(loser.headers['set-cookie']).toBeUndefined();
    expect((await client.get('/api/students/profile')).status).toBe(200);
    expect((await client.post('/api/auth/refresh')).status).toBe(200);

    expect(await AuditLog.exists({ action: 'auth.refresh_reuse_detected' })).toBeFalsy();
    expect(await RefreshToken.countDocuments({ user: student._id, revokedAt: null })).toBe(1);
  });

  test('muchos usuarios detrás de la misma IP pueden renovar su sesión', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    // Con el límite anterior (60 por IP cada 15 min) esto terminaba en 429
    for (let i = 0; i < 70; i += 1) {
      const res = await client.post('/api/auth/refresh');
      expect(res.status).toBe(200);
    }
  });

  test('el mismo refresh token repetido sí se limita', async () => {
    const token = crypto.randomBytes(32).toString('base64url');
    const statuses = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await refreshWith(token)).status);
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe('Límite por usuario', () => {
  test('las rutas autenticadas se limitan por usuario y no solo por IP', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    const res = await client.get('/api/students/profile');
    expect(res.status).toBe(200);
    expect(res.headers['ratelimit-policy']).toMatch(/"user"/);
  });
});

describe('Cambio de contraseña', () => {
  test('los fallos de la contraseña actual cuentan como intentos y bloquean la cuenta', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    const body = { currentPassword: 'Incorrecta-123456', newPassword: 'Nueva-Clave-Segura-2027' };

    for (let i = 0; i < 5; i += 1) {
      expect((await client.post('/api/auth/change-password', body)).status).toBe(400);
    }
    const locked = await client.post('/api/auth/change-password', { ...body, currentPassword: h.PASSWORD });
    expect(locked.status).toBe(429);
    expect(await AuditLog.exists({ action: 'auth.account_locked' })).toBeTruthy();

    // El bloqueo es el mismo que el del login
    const login = await (await h.newClient()).post('/api/students/login', { email: student.email, password: h.PASSWORD });
    expect(login.status).toBe(401);
  });

  test('un cambio exitoso reinicia el contador de intentos', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    await client.post('/api/auth/change-password', {
      currentPassword: 'Incorrecta-123456',
      newPassword: 'Nueva-Clave-Segura-2027',
    });
    const res = await client.post('/api/auth/change-password', {
      currentPassword: h.PASSWORD,
      newPassword: 'Nueva-Clave-Segura-2027',
    });
    expect(res.status).toBe(200);
    const saved = await Student.findById(student._id).select('+failedLoginAttempts').lean();
    expect(saved.failedLoginAttempts).toBe(0);
  });
});

describe('Estado de estudiantes (admin)', () => {
  test('suspender y reactivar solo aplican desde el estado correcto', async () => {
    const { admin, secret } = await h.createAdmin();
    const adminClient = await h.loginAdmin(admin.email, secret);
    const student = await h.createStudent();
    const studentClient = await h.loginAs('student', student.email);

    expect((await adminClient.put(`/api/admin/students/${student._id}/reactivate`)).status).toBe(409);

    const suspend = await adminClient.put(`/api/admin/students/${student._id}/suspend`, { reason: 'Perfil falso' });
    expect(suspend.status).toBe(200);
    expect(suspend.body.data.status).toBe('Suspendido');
    expect((await studentClient.get('/api/students/profile')).status).toBe(401);

    expect((await adminClient.put(`/api/admin/students/${student._id}/suspend`, { reason: 'Otra vez' })).status).toBe(
      409
    );
    expect((await adminClient.put(`/api/admin/students/${student._id}/reactivate`)).status).toBe(200);
    expect((await Student.findById(student._id).lean()).status).toBe('Activo');
  });
});

describe('Disponibilidad', () => {
  test('/ready responde 200 con la base de datos conectada', async () => {
    const res = await request(h.app).get('/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ready' });
  });
});
