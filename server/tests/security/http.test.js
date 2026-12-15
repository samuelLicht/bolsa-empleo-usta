const request = require('supertest');
const h = require('../helpers');

beforeAll(h.startDb);
afterAll(h.stopDb);

describe('Cabeceras HTTP de seguridad', () => {
  test('incluye cabeceras de seguridad y oculta la tecnología del servidor', async () => {
    const res = await request(h.app).get('/');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['content-security-policy']).toMatch(/frame-ancestors 'none'/);
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['permissions-policy']).toMatch(/camera=\(\)/);
    expect(res.headers['x-request-id']).toBeDefined();
  });

  test('las respuestas de la API no se guardan en caché', async () => {
    const res = await request(h.app).get('/api/auth/csrf');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  test('CORS solo permite orígenes de la lista', async () => {
    const allowed = await request(h.app).get('/api/auth/csrf').set('Origin', h.ORIGIN);
    expect(allowed.headers['access-control-allow-origin']).toBe(h.ORIGIN);
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const denied = await request(h.app).get('/api/auth/csrf').set('Origin', 'https://evil.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('Swagger no está expuesto si no se habilita', async () => {
    expect((await request(h.app).get('/api-docs/')).status).toBe(404);
  });

  test('las rutas inexistentes no reflejan la URL solicitada', async () => {
    const res = await request(h.app).get('/api/<script>alert(1)</script>');
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toMatch(/script/);
  });

  test('cuerpos demasiado grandes son rechazados', async () => {
    const client = await h.newClient();
    const res = await client.post('/api/students/login', { email: 'a@usta.edu.co', password: 'x'.repeat(30000) });
    expect(res.status).toBe(413);
  });

  test('JSON mal formado devuelve 400 sin detalles', async () => {
    const client = await h.newClient();
    const res = await client.agent
      .post('/api/students/login')
      .set('Origin', h.ORIGIN)
      .set('X-CSRF-Token', client.csrf)
      .set('Content-Type', 'application/json')
      .send('{"email": ');
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/SyntaxError|Unexpected/);
  });
});
