# TITANS Veterinaria · manual interactivo con acceso por clave

Manual web de RAMASON TITANS VET (fisioterapia y rehabilitación veterinaria) publicado en https://titans-veterinaria.electromedicaly.com.

- `public/index.html`: portada pública con vídeo, clave (`ramason`) y registro.
- `public/app/`: el manual completo (solo accesible tras la clave) y `seguimiento.js` (medición de uso).
- `worker.js` + `schema.sql` + `wrangler.toml`: servidor en Cloudflare Workers con base de datos D1 y panel en `/panel`.
- Publicación: GitHub Actions (`.github/workflows/publicar.yml`) o `PUBLICAR.bat` desde el ordenador.

Detalles y tareas pendientes en `LEEME.md`.
