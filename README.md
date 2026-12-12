# Bolsa de Empleo USTA

Plataforma de bolsa de empleo para estudiantes, egresados y empresas.

## Estructura

- `server/`: API REST (Express 5, MongoDB/Mongoose).
- `client/`: frontend (React + Vite).

## Puesta en marcha del backend

```bash
cd server
cp .env.example .env      # completar los secretos (ver comentarios del archivo)
npm install
npm run create-admin      # crea un administrador con MFA (TOTP)
npm run dev
```

La documentación Swagger queda en `http://localhost:3000/api-docs` cuando `ENABLE_API_DOCS=true`
(nunca disponible con `NODE_ENV=production`).

## Autenticación desde el frontend

1. `GET /api/auth/csrf` devuelve un `csrfToken`; enviarlo en el header `X-CSRF-Token` en todo
   `POST`, `PUT`, `PATCH` y `DELETE`.
2. Las peticiones deben hacerse con credenciales (`withCredentials: true` en axios): la sesión
   viaja en cookies `HttpOnly`, nunca en `localStorage`.
3. El login devuelve un nuevo `csrfToken` que reemplaza al anterior.
4. Ante un `401`, llamar una sola vez a `POST /api/auth/refresh` y reintentar la petición.

## Pruebas

```bash
cd server
npm test        # pruebas de regresión de seguridad
npm run audit   # vulnerabilidades en dependencias de producción
```

## Seguridad

Ver [SECURITY.md](SECURITY.md).
