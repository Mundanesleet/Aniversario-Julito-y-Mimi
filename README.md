# Bodas de Diamante · Julio & Nohemí Rojas

Invitación digital con confirmación de asistencia y panel privado.
Proyecto independiente: repositorio, base de datos y credenciales propios.

## Ver en local

```bash
npm install
npm run dev
```

- Invitación: http://localhost:3000
- Panel: http://localhost:3000/admin (la contraseña está en `.env.local`, variable `ADMIN_PASSWORD`)

Sin `DATABASE_URL`, los datos se guardan en la carpeta `.data/` (PostgreSQL embebido, solo para pruebas).

## Comprobaciones

```bash
npm test
npm run typecheck
npm run build
```

## Publicación (pendiente de aprobación)

1. Crear un repositorio **privado** en GitHub (contiene fotografías familiares).
2. Crear una base de datos **nueva** en Neon.
3. En Vercel, definir `DATABASE_URL`, `ADMIN_PASSWORD`, `SESSION_SECRET` y `SITE_URL` (ver `.env.example`). Usar una contraseña y un secreto distintos de los locales.

Las tablas se crean solas en la primera visita.

## Dónde está cada cosa

| Carpeta | Contenido |
| --- | --- |
| `src/assets/fotos` | Fotografías originales, sin modificar |
| `src/components` | Secciones de la invitación, animaciones y confirmación |
| `src/app/admin` | Panel administrativo |
| `src/lib` | Base de datos, validaciones, sesión y CSV |
