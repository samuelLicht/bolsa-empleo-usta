const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { generateSecret, generateSync } = require('otplib');

const app = require('../app');
const Student = require('../models/Student');
const Company = require('../models/Company');
const Admin = require('../models/Admin');
const JobOffer = require('../models/JobOffer');
const Application = require('../models/Application');
const RefreshToken = require('../models/RefreshToken');
const EmailToken = require('../models/EmailToken');
const AuditLog = require('../models/AuditLog');
const { encrypt } = require('../utils/crypto');

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'Clave-Segura-De-Prueba-2026';

let mongo;

const startDb = async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all(
    [Student, Company, Admin, JobOffer, Application, RefreshToken, EmailToken, AuditLog].map((m) => m.init())
  );
};

const stopDb = async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
};

const clearDb = async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
};

let counter = 0;
const unique = () => `${Date.now().toString(36)}${(counter += 1)}`;

// NIT válido con dígito de verificación calculado
const makeNit = () => {
  const number = String(900000000 + Math.floor(Math.random() * 99999999)).slice(0, 9);
  const weights = [41, 37, 29, 23, 19, 17, 13, 7, 3];
  const sum = number.split('').reduce((acc, d, i) => acc + Number(d) * weights[i], 0);
  const mod = sum % 11;
  return `${number}-${mod > 1 ? 11 - mod : mod}`;
};

const createStudent = (overrides = {}) =>
  Student.create({
    name: 'Estudiante Prueba',
    email: `est${unique()}@usta.edu.co`,
    password: PASSWORD,
    emailVerified: true,
    ...overrides,
  });

const createCompany = (overrides = {}) =>
  Company.create({
    companyName: `Empresa ${unique()}`,
    nit: makeNit(),
    email: `empresa${unique()}@empresa.com`,
    password: PASSWORD,
    emailVerified: true,
    status: 'Aprobada',
    isVerified: true,
    ...overrides,
  });

const createAdmin = async (overrides = {}) => {
  const secret = generateSecret();
  const admin = await Admin.create({
    name: 'Admin Prueba',
    email: `admin${unique()}@usta.edu.co`,
    password: PASSWORD,
    emailVerified: true,
    mfaEnabled: true,
    mfaSecret: encrypt(secret),
    ...overrides,
  });
  return { admin, secret };
};

const createJobOffer = (companyId, overrides = {}) =>
  JobOffer.create({
    title: 'Desarrollador Junior',
    description: 'Desarrollo de aplicaciones web internas',
    requirements: 'JavaScript',
    location: 'Bogota',
    modality: 'Remoto',
    contractType: 'Tiempo completo',
    salaryCurrency: 'COP',
    company: companyId,
    ...overrides,
  });

/**
 * Cliente HTTP con cookies y token CSRF. Expone helpers que envían el header automáticamente.
 */
const newClient = async () => {
  const agent = request.agent(app);
  const res = await agent.get('/api/auth/csrf').set('Origin', ORIGIN);
  const client = { agent, csrf: res.body.data.csrfToken };
  const withCsrf = (method) => (url, body) => {
    const req = agent[method](url).set('Origin', ORIGIN).set('X-CSRF-Token', client.csrf || '');
    return body === undefined ? req : req.send(body);
  };
  client.get = (url) => agent.get(url).set('Origin', ORIGIN);
  client.post = withCsrf('post');
  client.put = withCsrf('put');
  client.patch = withCsrf('patch');
  client.delete = withCsrf('delete');
  return client;
};

const loginAs = async (role, email, password = PASSWORD) => {
  const client = await newClient();
  const path = { student: '/api/students/login', company: '/api/companies/login' }[role];
  const res = await client.post(path, { email, password });
  if (res.status !== 200) throw new Error(`Login ${role} falló: ${res.status} ${JSON.stringify(res.body)}`);
  client.csrf = res.body.data.csrfToken;
  client.loginResponse = res;
  return client;
};

const loginAdmin = async (email, secret, password = PASSWORD) => {
  const client = await newClient();
  const step1 = await client.post('/api/admin/login', { email, password });
  if (step1.status !== 200) throw new Error(`Login admin falló: ${step1.status}`);
  const step2 = await client.post('/api/admin/login/mfa', { code: generateSync({ secret }) });
  if (step2.status !== 200) throw new Error(`MFA admin falló: ${step2.status} ${JSON.stringify(step2.body)}`);
  client.csrf = step2.body.data.csrfToken;
  return client;
};

// Busca recursivamente un campo en un objeto JSON
const containsKey = (value, key) => {
  if (Array.isArray(value)) return value.some((v) => containsKey(v, key));
  if (value && typeof value === 'object') {
    return Object.entries(value).some(([k, v]) => k === key || containsKey(v, key));
  }
  return false;
};

module.exports = {
  app,
  ORIGIN,
  PASSWORD,
  startDb,
  stopDb,
  clearDb,
  makeNit,
  createStudent,
  createCompany,
  createAdmin,
  createJobOffer,
  newClient,
  loginAs,
  loginAdmin,
  containsKey,
  models: { Student, Company, Admin, JobOffer, Application, RefreshToken, EmailToken, AuditLog },
};
