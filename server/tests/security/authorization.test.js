const { generateSync } = require('otplib');
const h = require('../helpers');

const { Company, JobOffer, Application, Student, AuditLog } = h.models;

beforeAll(h.startDb);
afterAll(h.stopDb);
beforeEach(h.clearDb);

const companyRegisterBody = (overrides = {}) => ({
  companyName: 'Tech USTA',
  nit: h.makeNit(),
  email: `empresa${Date.now()}@techusta.com`,
  password: h.PASSWORD,
  acceptPrivacyPolicy: true,
  ...overrides,
});

describe('Mass assignment', () => {
  test('una empresa no puede autoaprobarse al registrarse', async () => {
    const client = await h.newClient();
    const res = await client.post('/api/companies/register', companyRegisterBody({ isVerified: true, status: 'Aprobada' }));
    expect(res.status).toBe(400);
    expect(await Company.countDocuments()).toBe(0);
  });

  test('el registro válido queda Pendiente y sin verificar', async () => {
    const client = await h.newClient();
    const body = companyRegisterBody();
    const res = await client.post('/api/companies/register', body);
    expect(res.status).toBe(202);
    const company = await Company.findOne({ email: body.email }).lean();
    expect(company.status).toBe('Pendiente');
    expect(company.isVerified).toBe(false);
    expect(company.emailVerified).toBe(false);
  });

  test('NIT con dígito de verificación inválido es rechazado', async () => {
    const client = await h.newClient();
    const res = await client.post('/api/companies/register', companyRegisterBody({ nit: '900123456-0' }));
    expect(res.status).toBe(400);
  });

  test('una empresa no puede cambiar su estado desde el perfil', async () => {
    const company = await h.createCompany({ status: 'Pendiente', isVerified: false });
    const client = await h.loginAs('company', company.email);
    const res = await client.put('/api/companies/profile', { status: 'Aprobada', isVerified: true });
    expect(res.status).toBe(400);
    const stored = await Company.findById(company._id).lean();
    expect(stored.status).toBe('Pendiente');
  });

  test('un estudiante no puede asignarse rol ni estado', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    const res = await client.put('/api/students/profile', { role: 'admin', status: 'Activo', emailVerified: true });
    expect(res.status).toBe(400);
  });

  test('no se puede reasignar una oferta a otra empresa', async () => {
    const owner = await h.createCompany();
    const other = await h.createCompany();
    const offer = await h.createJobOffer(owner._id);
    const client = await h.loginAs('company', owner.email);
    const res = await client.put(`/api/job-offers/${offer._id}`, { company: String(other._id) });
    expect(res.status).toBe(400);
    expect(String((await JobOffer.findById(offer._id)).company)).toBe(String(owner._id));
  });
});

describe('Control de acceso (BOLA / BFLA)', () => {
  test('un estudiante no puede usar rutas de administrador ni de empresa', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    expect((await client.get('/api/admin/companies/pending')).status).toBe(403);
    expect((await client.post('/api/job-offers', {})).status).toBe(403);
    expect(await AuditLog.exists({ action: 'access.forbidden_role' })).toBeTruthy();
  });

  test('la empresa A no puede editar ni borrar ofertas de la empresa B', async () => {
    const a = await h.createCompany();
    const b = await h.createCompany();
    const offerB = await h.createJobOffer(b._id);
    const client = await h.loginAs('company', a.email);

    expect((await client.put(`/api/job-offers/${offerB._id}`, { title: 'Hackeada' })).status).toBe(403);
    expect((await client.delete(`/api/job-offers/${offerB._id}`)).status).toBe(403);
    expect((await JobOffer.findById(offerB._id)).title).toBe('Desarrollador Junior');
  });

  test('la empresa A no puede decidir postulaciones de ofertas de la empresa B', async () => {
    const a = await h.createCompany();
    const b = await h.createCompany();
    const student = await h.createStudent();
    const offerB = await h.createJobOffer(b._id);
    const app = await Application.create({ student: student._id, jobOffer: offerB._id });

    const client = await h.loginAs('company', a.email);
    const res = await client.patch(`/api/applications/${app._id}/status`, { status: 'Aceptado' });
    expect(res.status).toBe(403);
    expect((await Application.findById(app._id)).status).toBe('Pendiente');
  });

  test('una empresa no aprobada no puede publicar ofertas', async () => {
    const pending = await h.createCompany({ status: 'Pendiente', isVerified: false });
    const client = await h.loginAs('company', pending.email);
    const res = await client.post('/api/job-offers', {
      title: 'Oferta',
      description: 'Descripción de la oferta',
      requirements: 'Ninguno',
      location: 'Bogota',
      modality: 'Remoto',
      contractType: 'Tiempo completo',
      salaryCurrency: 'COP',
    });
    expect(res.status).toBe(403);
  });

  test('un estudiante no puede retirar postulaciones ajenas', async () => {
    const company = await h.createCompany();
    const owner = await h.createStudent();
    const intruder = await h.createStudent();
    const offer = await h.createJobOffer(company._id);
    const app = await Application.create({ student: owner._id, jobOffer: offer._id });

    const client = await h.loginAs('student', intruder.email);
    expect((await client.delete(`/api/students/applications/${app._id}`)).status).toBe(404);

    const ownerClient = await h.loginAs('student', owner.email);
    expect((await ownerClient.delete(`/api/students/applications/${app._id}`)).status).toBe(200);
    expect((await Application.findById(app._id)).status).toBe('Retirada');
  });
});

describe('Lógica de negocio', () => {
  test('una decisión sobre una postulación solo se toma una vez', async () => {
    const company = await h.createCompany();
    const student = await h.createStudent();
    const offer = await h.createJobOffer(company._id);
    const app = await Application.create({ student: student._id, jobOffer: offer._id });
    const client = await h.loginAs('company', company.email);

    expect((await client.patch(`/api/applications/${app._id}/status`, { status: 'Aceptado' })).status).toBe(200);
    expect((await client.patch(`/api/applications/${app._id}/status`, { status: 'Rechazado' })).status).toBe(409);
    const stored = await Application.findById(app._id).lean();
    expect(stored.status).toBe('Aceptado');
    expect(stored.statusHistory.at(-1)).toMatchObject({ from: 'Pendiente', to: 'Aceptado' });
  });

  test('un estudiante no puede postularse a ofertas inactivas ni dos veces', async () => {
    const company = await h.createCompany();
    const student = await h.createStudent();
    const active = await h.createJobOffer(company._id);
    const inactive = await h.createJobOffer(company._id, { status: 'Inactivo' });
    const client = await h.loginAs('student', student.email);

    expect((await client.post('/api/students/apply', { jobOfferId: String(inactive._id) })).status).toBe(400);
    expect((await client.post('/api/students/apply', { jobOfferId: String(active._id) })).status).toBe(201);
    expect((await client.post('/api/students/apply', { jobOfferId: String(active._id) })).status).toBe(409);
  });

  test('los listados están paginados con un máximo de resultados', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    expect((await client.get('/api/students/jobs?limit=1000')).status).toBe(400);
    const res = await client.get('/api/students/jobs?limit=5');
    expect(res.status).toBe(200);
    expect(res.body.limit).toBe(5);
  });

  test('el filtro de ubicación escapa expresiones regulares', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    const res = await client.get(`/api/students/jobs?location=${encodeURIComponent('(a+)+$')}`);
    expect(res.status).toBe(200);
  });
});

describe('Validación de entradas', () => {
  test('URLs con javascript: son rechazadas (XSS)', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    const res = await client.put('/api/students/profile', { cvLink: 'javascript:alert(document.cookie)' });
    expect(res.status).toBe(400);
    const ok = await client.put('/api/students/profile', { cvLink: 'https://drive.usta.edu.co/cv.pdf' });
    expect(ok.status).toBe(200);
  });

  test('identificadores inválidos devuelven 400 sin detalles internos', async () => {
    const company = await h.createCompany();
    const client = await h.loginAs('company', company.email);
    const res = await client.put('/api/job-offers/no-es-un-id', { title: 'Nuevo título' });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/CastError|ObjectId|mongoose/i);
  });

  test('los errores 500 no exponen mensajes ni stack', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    const spy = jest.spyOn(Student, 'findById').mockImplementationOnce(() => {
      throw new Error('detalle interno secreto de la base de datos');
    });
    const res = await client.get('/api/students/profile');
    spy.mockRestore();
    // El middleware de auth usa findById primero: cualquiera de los dos debe responder genérico
    expect([500]).toContain(res.status);
    expect(JSON.stringify(res.body)).not.toMatch(/secreto|stack|at /);
    expect(res.body.message).toBe('Error interno del servidor');
  });
});

describe('Administración con MFA', () => {
  test('el login de administrador exige MFA y no acepta el mismo código dos veces', async () => {
    const { admin, secret } = await h.createAdmin();
    const client = await h.newClient();

    const step1 = await client.post('/api/admin/login', { email: admin.email, password: h.PASSWORD });
    expect(step1.status).toBe(200);
    expect(step1.body.mfaRequired).toBe(true);
    expect(step1.headers['set-cookie'].some((c) => c.startsWith('access_token='))).toBe(false);

    // Sin MFA no hay acceso administrativo
    expect((await client.get('/api/admin/companies')).status).toBe(401);

    const code = generateSync({ secret });
    expect((await client.post('/api/admin/login/mfa', { code: '000000' })).status).toBe(401);
    const step2 = await client.post('/api/admin/login/mfa', { code });
    expect(step2.status).toBe(200);
    expect(h.containsKey(step2.body, 'mfaSecret')).toBe(false);

    // Reutilizar el mismo código (replay) falla
    const replay = await h.newClient();
    await replay.post('/api/admin/login', { email: admin.email, password: h.PASSWORD });
    expect((await replay.post('/api/admin/login/mfa', { code })).status).toBe(401);
  });

  test('aprobar, rechazar y suspender respetan transiciones y revocan accesos', async () => {
    const { admin, secret } = await h.createAdmin();
    const adminClient = await h.loginAdmin(admin.email, secret);

    const pending = await h.createCompany({ status: 'Pendiente', isVerified: false });
    const approve = await adminClient.put(`/api/admin/companies/${pending._id}/approve`);
    expect(approve.status).toBe(200);
    const approved = await Company.findById(pending._id).lean();
    expect(approved.status).toBe('Aprobada');
    expect(approved.isVerified).toBe(true);
    expect(String(approved.reviewedBy)).toBe(String(admin._id));

    // Rechazar una empresa ya aprobada no es una transición válida
    expect((await adminClient.put(`/api/admin/companies/${pending._id}/reject`)).status).toBe(409);

    // Suspender revoca la sesión de la empresa y desactiva sus ofertas
    const companyClient = await h.loginAs('company', pending.email);
    const offer = await h.createJobOffer(pending._id);
    const suspend = await adminClient.put(`/api/admin/companies/${pending._id}/suspend`, { reason: 'Oferta fraudulenta' });
    expect(suspend.status).toBe(200);
    expect((await companyClient.get('/api/companies/profile')).status).toBe(401);
    expect((await JobOffer.findById(offer._id)).status).toBe('Inactivo');
    expect(await AuditLog.exists({ action: 'admin.company_suspend' })).toBeTruthy();
  });

  test('una empresa no puede usar los endpoints de aprobación', async () => {
    const company = await h.createCompany({ status: 'Pendiente', isVerified: false });
    const client = await h.loginAs('company', company.email);
    expect((await client.put(`/api/admin/companies/${company._id}/approve`)).status).toBe(403);
  });
});
