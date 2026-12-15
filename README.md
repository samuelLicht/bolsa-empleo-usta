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

## Formato de las respuestas

- Éxito: `{ "success": true, "message"?: string, "data"?: ..., "meta"?: {...} }`.
- Listados paginados (`?page=1&limit=20`, máximo 50): `data` es un arreglo y
  `meta = { page, limit, total, totalPages }`.
- Error: `{ "success": false, "message": string, "errors"?: [{ field, message }] }`.

## Rutas principales

| Quién | Ruta |
| --- | --- |
| Estudiante | `GET /api/job-offers`, `POST /api/applications`, `GET /api/applications/mine`, `PATCH /api/applications/:id/withdraw` |
| Empresa | `GET /api/job-offers/mine`, `POST/PUT/DELETE /api/job-offers[/:id]`, `GET /api/job-offers/:id/applications`, `PATCH /api/applications/:id/status` |
| Admin | `/api/admin/...` (login en dos pasos con TOTP) |

Las rutas antiguas `/api/students/jobs`, `/apply`, `/history` y `DELETE /api/students/applications/:id`
siguen funcionando como alias y responden con las cabeceras `Deprecation` y `Link` (ruta nueva).
`DELETE /api/job-offers/:id` cierra la oferta (estado `Cerrada`) sin borrar sus postulaciones.

## Autenticación desde el frontend

1. `GET /api/auth/csrf` devuelve `data.csrfToken`; enviarlo en el header `X-CSRF-Token` en todo
   `POST`, `PUT`, `PATCH` y `DELETE`.
2. Las peticiones deben hacerse con credenciales (`withCredentials: true` en axios): la sesión
   viaja en cookies `HttpOnly`, nunca en `localStorage`.
3. El login devuelve `data = { csrfToken, role, user }`; el nuevo `csrfToken` reemplaza al anterior.
   `GET /api/auth/me` devuelve `data = { role, user }` para restaurar la sesión al recargar.
4. Ante un `401`, llamar una sola vez a `POST /api/auth/refresh` y reintentar la petición.
   Si el refresh responde `409`, otra pestaña acaba de renovar la sesión: las cookies nuevas ya están
   en el navegador, así que basta con reintentar la petición original (no cerrar sesión).
   Un `401` del refresh sí significa que la sesión terminó.

## Pruebas

```bash
cd server
npm test        # pruebas de regresión de seguridad
npm run audit   # vulnerabilidades en dependencias de producción
```

## Seguridad

Ver [SECURITY.md](SECURITY.md).
