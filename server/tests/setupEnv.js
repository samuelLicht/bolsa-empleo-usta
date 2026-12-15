// Variables de entorno para las pruebas (valores ficticios, no son secretos reales)
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789-abcdefghijklmnop';
process.env.CSRF_SECRET = 'test-csrf-secret-0123456789-abcdefghijklmnopqrs';
process.env.DATA_ENCRYPTION_KEY = '11'.repeat(32);
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.STUDENT_EMAIL_DOMAINS = 'usta.edu.co';
process.env.LOG_LEVEL = 'silent';
process.env.SMTP_HOST = '';
