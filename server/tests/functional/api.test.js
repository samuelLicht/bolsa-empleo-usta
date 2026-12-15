const h = require('../helpers');

const { Application } = h.models;

beforeAll(h.startDb);
afterAll(h.stopDb);
beforeEach(h.clearDb);

describe('Formato de respuesta', () => {
  test('login y /me devuelven { success, data: { role, user } } con el mismo usuario', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);

    const login = client.loginResponse.body;
    expect(login.success).toBe(true);
    expect(Object.keys(login.data).sort()).toEqual(['csrfToken', 'role', 'user']);
    expect(login.data.role).toBe('student');

    const me = await client.get('/api/auth/me');
    expect(me.body).toEqual({ success: true, data: { role: 'student', user: login.data.user } });
  });

  test('los listados devuelven data como arreglo y meta con totalPages', async () => {
    const company = await h.createCompany();
    await Promise.all([1, 2, 3].map(() => h.createJobOffer(company._id)));
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);

    const res = await client.get('/api/job-offers?limit=2&page=2');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });
  });

  test('las respuestas genéricas (202) solo llevan mensaje', async () => {
    const client = await h.newClient();
    const res = await client.post('/api/auth/forgot-password', { email: 'nadie@usta.edu.co', role: 'student' });
    expect(res.status).toBe(202);
    expect(Object.keys(res.body).sort()).toEqual(['message', 'success']);
  });

  test('los errores mantienen { success: false, message }', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    const res = await client.get('/api/job-offers?limit=999');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.data).toBeUndefined();
    expect(Array.isArray(res.body.errors)).toBe(true);
  });
});

describe('Rutas antiguas como alias', () => {
  test('las rutas de /api/students siguen funcionando y anuncian la ruta nueva', async () => {
    const company = await h.createCompany();
    const offer = await h.createJobOffer(company._id);
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);

    const jobs = await client.get('/api/students/jobs');
    expect(jobs.status).toBe(200);
    expect(jobs.body.meta.total).toBe(1);
    expect(jobs.headers.deprecation).toMatch(/^@\d+$/);
    expect(jobs.headers.link).toBe('</api/job-offers>; rel="successor-version"');

    const apply = await client.post('/api/students/apply', { jobOfferId: String(offer._id) });
    expect(apply.status).toBe(201);
    expect(apply.headers.link).toBe('</api/applications>; rel="successor-version"');

    const history = await client.get('/api/students/history');
    expect(history.body.data).toHaveLength(1);
    expect(history.headers.link).toBe('</api/applications/mine>; rel="successor-version"');

    const id = apply.body.data._id;
    const withdraw = await client.delete(`/api/students/applications/${id}`);
    expect(withdraw.status).toBe(200);
    expect(withdraw.headers.link).toBe(`</api/applications/${id}/withdraw>; rel="successor-version"`);
    expect((await Application.findById(id)).status).toBe('Retirada');
  });

  test('las rutas nuevas no llevan cabeceras de deprecación', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    const res = await client.get('/api/job-offers');
    expect(res.headers.deprecation).toBeUndefined();
    expect(res.headers.link).toBeUndefined();
  });

  test('una empresa no puede usar las rutas de estudiante (nuevas ni antiguas)', async () => {
    const company = await h.createCompany();
    const client = await h.loginAs('company', company.email);
    expect((await client.get('/api/job-offers')).status).toBe(403);
    expect((await client.get('/api/applications/mine')).status).toBe(403);
    expect((await client.get('/api/students/jobs')).status).toBe(403);
  });
});
