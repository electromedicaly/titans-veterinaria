-- Base de datos D1 del Manual TITANS Veterinaria: registro de accesos y estadísticas.
-- Se aplica una sola vez con: npx wrangler d1 execute titans-veterinaria-acceso --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS usuarios (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  nombre_n TEXT NOT NULL,          -- nombre normalizado (minúsculas, sin tildes) para detectar coincidencias
  email TEXT NOT NULL,
  otros_emails TEXT DEFAULT '',    -- correos distintos con los que la misma persona ha confirmado «soy yo»
  ciudad TEXT DEFAULT '',
  perfil TEXT DEFAULT '',
  origen TEXT DEFAULT '',          -- por dónde llegó la primera vez (?o=whatsapp, ?o=qr…)
  privacidad INTEGER DEFAULT 0,    -- fecha (ms) en que aceptó el aviso de privacidad
  alta INTEGER NOT NULL,
  ultima INTEGER NOT NULL,
  entradas INTEGER DEFAULT 0,
  segundos INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS usuarios_email ON usuarios(email);
CREATE INDEX IF NOT EXISTS usuarios_nombre ON usuarios(nombre_n);

CREATE TABLE IF NOT EXISTS sesiones (
  id TEXT PRIMARY KEY,
  usuario TEXT NOT NULL,
  inicio INTEGER NOT NULL,
  ultimo INTEGER NOT NULL,
  segundos INTEGER DEFAULT 0,      -- tiempo activo real
  dispositivo TEXT DEFAULT '',     -- móvil / tableta / ordenador
  idioma TEXT DEFAULT '',
  origen TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS sesiones_usuario ON sesiones(usuario);
CREATE INDEX IF NOT EXISTS sesiones_inicio ON sesiones(inicio);

CREATE TABLE IF NOT EXISTS eventos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sesion TEXT NOT NULL,
  usuario TEXT NOT NULL,
  ts INTEGER NOT NULL,
  tipo TEXT NOT NULL,              -- seccion, protocolo, aplicacion, video, visor3d, idioma
  valor TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS eventos_tipo ON eventos(tipo, valor);
CREATE INDEX IF NOT EXISTS eventos_usuario ON eventos(usuario);
CREATE INDEX IF NOT EXISTS eventos_sesion ON eventos(sesion);
CREATE INDEX IF NOT EXISTS eventos_ts ON eventos(ts);

CREATE TABLE IF NOT EXISTS config (
  clave TEXT PRIMARY KEY,
  valor TEXT                       -- clave interna de firma de cookies (se genera sola)
);
