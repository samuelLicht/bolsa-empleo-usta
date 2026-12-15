const h = require('../helpers');

const { Application, JobOffer, AuditLog } = h.models;

beforeAll(h.startDb);
afterAll(h.stopDb);
beforeEach(h.clearDb);

describe('Ofertas de la empresa', () => {
  test('la empresa lista solo sus ofertas, con conteo de postulaciones por estado', async () => {
    const company = await h.createCompany();
    const other = await h.createCompany();
    const offer = await h.createJobOffer(company._id, { title: 'Oferta propia' });
    await h.createJobOffer(company._id, { title: 'Oferta inactiva', status: 'Inactivo' });
    await h.createJobOffer(other._id, { title: 'Oferta ajena' });

    const [s1, s2, s3] = await Promise.all([h.createStudent(), h.createStudent(), h.createStudent()]);
    await Application.create([
      { student: s1._id, jobOffer: offer._id },
      { student: s2._id, jobOffer: offer._id, status: 'Aceptado' },
      { student: s3._id, jobOffer: offer._id, status: 'Retirada' },
    ]);

    const client = await h.loginAs('company', company.email);
    const res = await client.get('/api/job-offers/mine');
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(2);
    expect(res.body.data.map((o) => o.title).sort()).toEqual(['Oferta inactiva', 'Oferta propia']);

    const own = res.body.data.find((o) => o.title === 'Oferta propia');
    expect(own.applicationCounts).toEqual({ Pendiente: 1, Aceptado: 1, Rechazado: 0, Retirada: 1, total: 3 });

    const filtered = await client.get('/api/job-offers/mine?status=Inactivo');
    expect(filtered.body.meta.total).toBe(1);
    expect(filtered.body.data[0].applicationCounts.total).toBe(0);
  });

  test('un estudiante no puede usar el listado de ofertas de empresa', async () => {
    const student = await h.createStudent();
    const client = await h.loginAs('student', student.email);
    expect((await client.get('/api/job-offers/mine')).status).toBe(403);
  });
});

describe('Postulantes de una oferta', () => {
  test('la empresa ve los postulantes de su oferta sin datos de cuenta ni retiradas', async () => {
    const company = await h.createCompany();
    const offer = await h.createJobOffer(company._id);
    const applicant = await h.createStudent({ career: 'Ingeniería de Sistemas', semester: 8, skills: ['Node.js'] });
    const withdrawn = await h.createStudent();
    await Application.create([
      { student: applicant._id, jobOffer: offer._id, coverLetter: 'Me interesa' },
      { student: withdrawn._id, jobOffer: offer._id, status: 'Retirada' },
    ]);

    const client = await h.loginAs('company', company.email);
    const res = await client.get(`/api/job-offers/${offer._id}/applications`);
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(1);

    const [application] = res.body.data;
    expect(application.coverLetter).toBe('Me interesa');
    expect(application.student).toMatchObject({
      name: applicant.name,
      email: applicant.email,
      career: 'Ingeniería de Sistemas',
      semester: 8,
      skills: ['Node.js'],
    });
    ['password', 'tokenVersion', 'failedLoginAttempts', 'lockUntil', 'statusHistory', 'privacyAcceptedAt'].forEach(
      (key) => expect(h.containsKey(res.body, key)).toBe(false)
    );

    // La empresa no puede pedir las retiradas por filtro
    expect((await client.get(`/api/job-offers/${offer._id}/applications?status=Retirada`)).status).toBe(400);
    expect(await AuditLog.exists({ action: 'job_offer.applications_list', result: 'success' })).toBeTruthy();
  });

  test('con el listado la empresa puede decidir la postulación', async () => {
    const company = await h.createCompany();
    const offer = await h.createJobOffer(company._id);
    const student = await h.createStudent();
    await Application.create({ student: student._id, jobOffer: offer._id });

    const client = await h.loginAs('company', company.email);
    const list = await client.get(`/api/job-offers/${offer._id}/applications?status=Pendiente`);
    const applicationId = list.body.data[0]._id;

    const decide = await client.patch(`/api/applications/${applicationId}/status`, { status: 'Aceptado' });
    expect(decide.status).toBe(200);

    const accepted = await client.get(`/api/job-offers/${offer._id}/applications?status=Aceptado`);
    expect(accepted.body.meta.total).toBe(1);
  });

  test('la empresa A no puede ver los postulantes de la oferta de la empresa B', async () => {
    const a = await h.createCompany();
    const b = await h.createCompany();
    const offerB = await h.createJobOffer(b._id);
    const student = await h.createStudent();
    await Application.create({ student: student._id, jobOffer: offerB._id });

    const client = await h.loginAs('company', a.email);
    const res = await client.get(`/api/job-offers/${offerB._id}/applications`);
    expect(res.status).toBe(403);
    expect(h.containsKey(res.body, 'applications')).toBe(false);
    expect(await AuditLog.exists({ action: 'job_offer.applications_list', result: 'denied' })).toBeTruthy();
  });
});

describe('Cierre de ofertas', () => {
  test('cerrar una oferta conserva las postulaciones y el historial del estudiante', async () => {
    const company = await h.createCompany();
    const offer = await h.createJobOffer(company._id);
    const student = await h.createStudent();
    await Application.create({ student: student._id, jobOffer: offer._id });

    const client = await h.loginAs('company', company.email);
    const close = await client.delete(`/api/job-offers/${offer._id}`);
    expect(close.status).toBe(200);
    expect(close.body.data.status).toBe('Cerrada');
    expect(await JobOffer.exists({ _id: offer._id })).toBeTruthy();

    // Una oferta cerrada no se puede editar ni volver a cerrar
    expect((await client.put(`/api/job-offers/${offer._id}`, { status: 'Activo' })).status).toBe(409);
    expect((await client.delete(`/api/job-offers/${offer._id}`)).status).toBe(409);

    // El estudiante sigue viendo la oferta en su historial y ya no la ve en el listado
    const studentClient = await h.loginAs('student', student.email);
    const history = await studentClient.get('/api/applications/mine');
    expect(history.body.data[0].jobOffer).toMatchObject({ title: offer.title, status: 'Cerrada' });
    expect((await studentClient.get('/api/job-offers')).body.meta.total).toBe(0);

    // Nadie puede postularse a una oferta cerrada
    const other = await h.createStudent();
    const otherClient = await h.loginAs('student', other.email);
    expect((await otherClient.post('/api/applications', { jobOfferId: String(offer._id) })).status).toBe(400);
  });

  test('la empresa no puede asignar el estado Cerrada desde la edición', async () => {
    const company = await h.createCompany();
    const offer = await h.createJobOffer(company._id);
    const client = await h.loginAs('company', company.email);
    expect((await client.put(`/api/job-offers/${offer._id}`, { status: 'Cerrada' })).status).toBe(400);
  });
});

describe('Aprobación de empresas', () => {
  test('no se aprueba una empresa sin correo verificado y el listado de pendientes la excluye', async () => {
    const { admin, secret } = await h.createAdmin();
    const adminClient = await h.loginAdmin(admin.email, secret);
    const unverified = await h.createCompany({ status: 'Pendiente', isVerified: false, emailVerified: false });
    const verified = await h.createCompany({ status: 'Pendiente', isVerified: false });

    const pending = await adminClient.get('/api/admin/companies/pending');
    expect(pending.body.data.map((c) => c._id)).toEqual([String(verified._id)]);

    const all = await adminClient.get('/api/admin/companies?status=Pendiente');
    expect(all.body.meta.total).toBe(2);
    const onlyUnverified = await adminClient.get('/api/admin/companies?emailVerified=false');
    expect(onlyUnverified.body.data.map((c) => c._id)).toEqual([String(unverified._id)]);

    const res = await adminClient.put(`/api/admin/companies/${unverified._id}/approve`);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/verificado su correo/);
    expect((await adminClient.put(`/api/admin/companies/${verified._id}/approve`)).status).toBe(200);
  });
});
