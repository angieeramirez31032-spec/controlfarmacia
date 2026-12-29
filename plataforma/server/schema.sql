PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA secure_delete = ON;

CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY, usuario TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL,
  clave TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sesiones (
  token TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL REFERENCES usuarios(id), vence INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS farmacias (
  id INTEGER PRIMARY KEY, codigo TEXT DEFAULT '', sucursal TEXT DEFAULT '', cuit TEXT DEFAULT '',
  nombre TEXT NOT NULL, razon_social TEXT DEFAULT '', provincia TEXT DEFAULT '', localidad TEXT DEFAULT '',
  grupo TEXT DEFAULT '', estado TEXT NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa','baja','cambio')),
  bonificacion REAL, vigente_desde TEXT, fuente TEXT, clave TEXT NOT NULL UNIQUE, extra TEXT NOT NULL DEFAULT '{}');

CREATE TABLE IF NOT EXISTS vademecum (
  id INTEGER PRIMARY KEY, troquel TEXT DEFAULT '', ifa TEXT NOT NULL, marca TEXT DEFAULT '',
  presentacion TEXT DEFAULT '', laboratorio TEXT DEFAULT '', programa TEXT NOT NULL,
  cobertura REAL, vigente_desde TEXT, busqueda TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_vad_troquel ON vademecum(troquel);

CREATE TABLE IF NOT EXISTS cajas (
  id INTEGER PRIMARY KEY, numero TEXT NOT NULL, numero_norm TEXT NOT NULL UNIQUE,
  farmacia_id INTEGER NOT NULL REFERENCES farmacias(id), cantidad INTEGER NOT NULL CHECK (cantidad > 0),
  fecha_ingreso TEXT NOT NULL, auditor_id INTEGER NOT NULL REFERENCES usuarios(id), caratula TEXT DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'Pendiente' CHECK (estado IN ('Pendiente','En control','Con débitos','Cerrada / Enviada')));
CREATE TABLE IF NOT EXISTS lotes (
  id INTEGER PRIMARY KEY, caja_id INTEGER NOT NULL REFERENCES cajas(id) ON DELETE CASCADE,
  numero TEXT NOT NULL, numero_norm TEXT NOT NULL, UNIQUE (caja_id, numero_norm));
CREATE INDEX IF NOT EXISTS ix_lote ON lotes(numero_norm);

CREATE TABLE IF NOT EXISTS recetas (
  id INTEGER PRIMARY KEY, caja_id INTEGER NOT NULL REFERENCES cajas(id), lote TEXT DEFAULT '',
  datos TEXT NOT NULL,        -- JSON confirmado por una persona
  extraccion TEXT,            -- JSON propuesto por la máquina {campo:{valor,confianza}}
  estado TEXT NOT NULL CHECK (estado IN ('Aprobada','Debitada')),
  confirmado_por INTEGER NOT NULL REFERENCES usuarios(id), confirmado_en TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS debitos (
  id INTEGER PRIMARY KEY, receta_id INTEGER NOT NULL UNIQUE REFERENCES recetas(id) ON DELETE CASCADE,
  caja_id INTEGER NOT NULL REFERENCES cajas(id), dni TEXT NOT NULL, fecha_dispensa TEXT NOT NULL,
  descripcion TEXT NOT NULL, importe100 REAL NOT NULL, a_cargo REAL NOT NULL, plan TEXT);

-- Token del QR: solo permite subir fotos a una caja, y vence.
CREATE TABLE IF NOT EXISTS capturas (
  token TEXT PRIMARY KEY, caja_id INTEGER NOT NULL REFERENCES cajas(id), usuario_id INTEGER NOT NULL, vence INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS imagenes (
  id TEXT PRIMARY KEY, caja_id INTEGER NOT NULL REFERENCES cajas(id), receta_id INTEGER,
  tipo TEXT NOT NULL CHECK (tipo IN ('receta','ticket','orden')), mime TEXT NOT NULL,
  contenido BLOB NOT NULL, subida INTEGER NOT NULL, vence INTEGER NOT NULL);

-- Registro: queda pendiente hasta confirmar el correo y que el administrador lo apruebe.
CREATE TABLE IF NOT EXISTS solicitudes (
  id INTEGER PRIMARY KEY, correo TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL, clave TEXT NOT NULL,
  token TEXT NOT NULL, vence INTEGER NOT NULL, confirmado INTEGER NOT NULL DEFAULT 0);
-- Planillas que un usuario le manda a otro. No vencen: quedan guardadas para quien las recibe.
CREATE TABLE IF NOT EXISTS envios (
  id INTEGER PRIMARY KEY, de_id INTEGER NOT NULL REFERENCES usuarios(id), para_id INTEGER NOT NULL REFERENCES usuarios(id),
  nombre TEXT NOT NULL, nota TEXT NOT NULL DEFAULT '', contenido BLOB NOT NULL, enviado INTEGER NOT NULL, visto INTEGER);
