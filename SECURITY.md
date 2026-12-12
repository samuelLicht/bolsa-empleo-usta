# Política de seguridad

## Reportar una vulnerabilidad

Si encuentras una vulnerabilidad en la Bolsa de Empleo USTA, **no abras un issue público**.
Repórtala de forma privada mediante
[GitHub Security Advisories](../../security/advisories/new) del repositorio, incluyendo:

- Descripción del problema y su impacto.
- Pasos para reproducirlo (endpoint, petición, datos de prueba).
- Versión o commit afectado.

Nos comprometemos a confirmar la recepción en un máximo de 5 días hábiles y a informar el
plan de corrección según la criticidad:

| Criticidad | Tiempo objetivo de corrección |
|------------|-------------------------------|
| Crítica    | 7 días                        |
| Alta       | 30 días                       |
| Media      | 90 días                       |
| Baja       | Próxima versión planificada   |

Solicitamos no acceder, modificar ni divulgar datos de otros usuarios durante las pruebas y
dar un plazo razonable para la corrección antes de cualquier divulgación pública.

## Controles implementados en la API

- Sesiones en cookies `HttpOnly`, `Secure` y `SameSite`, con access token de 15 minutos,
  refresh token rotatorio con detección de reutilización y revocación global (con un periodo de
  gracia de `REFRESH_REUSE_GRACE_SECONDS` para renovaciones simultáneas desde varias pestañas, en el
  que no se emiten tokens nuevos).
  `GET /ready` informa si la base de datos está disponible.
- Protección CSRF (Signed Double Submit Cookie) y verificación de origen.
- Contraseñas con Argon2id, política de longitud mínima de 12 caracteres y lista de contraseñas comunes.
- Bloqueo progresivo por intentos fallidos (login, MFA y cambio de contraseña comparten el contador).
- Rate limiting configurable (`RATE_LIMIT_*`): por IP + correo en el login, por usuario en rutas
  autenticadas y por token en el refresh. Los límites solo por IP son altos porque en el campus muchos
  usuarios comparten la misma IP pública.
- MFA (TOTP) obligatorio para administradores; los administradores solo se crean por CLI.
- Verificación de correo y restricción a dominios institucionales para estudiantes.
- Validación estricta de entradas (lista blanca de campos) y saneamiento de filtros de MongoDB.
- Control de acceso por rol y por propiedad del recurso en cada endpoint.
- Cabeceras de seguridad (CSP, HSTS, nosniff, frame-ancestors, Referrer-Policy, Permissions-Policy).
- Registro de auditoría de eventos de seguridad y administrativos.

## Configuración segura para despliegue

1. Copiar `server/.env.example` a `server/.env` y generar secretos aleatorios y distintos por ambiente.
2. `NODE_ENV=production`, `COOKIE_SECURE=true`, HTTPS obligatorio en el proxy (TLS 1.2+) y `TRUST_PROXY=1`.
3. MongoDB con usuario de mínimo privilegio, conexión TLS y sin exposición a Internet.
4. Crear el primer administrador con `npm run create-admin` desde el servidor.
5. Instalar dependencias de producción con `npm ci --omit=dev`.
