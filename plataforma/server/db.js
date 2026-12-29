import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { sinAcentos } from '../shared/norm.js';

const raiz = new URL('../', import.meta.url);
const dir = process.env.DATA_DIR || new URL('data/', raiz).pathname;
mkdirSync(dir, { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(dir + '/auditoria.db');
db.exec(readFileSync(new URL('server/schema.sql', raiz), 'utf8'));
// Bases creadas antes de sumar las columnas extra de farmacias.
try { db.exec("ALTER TABLE farmacias ADD COLUMN extra TEXT NOT NULL DEFAULT '{}'"); } catch { /* ya existe */ }

export const q = (sql) => db.prepare(sql);
export function transaccion(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export function guardarProducto(p) {
  q(`INSERT INTO vademecum(troquel,ifa,marca,presentacion,laboratorio,programa,cobertura,vigente_desde,busqueda) VALUES(?,?,?,?,?,?,?,?,?)`)
    .run(p.troquel || '', p.ifa, p.marca || '', p.presentacion || '', p.laboratorio || '', p.programa, p.cobertura ?? null, p.desde || null,
      sinAcentos([p.troquel, p.ifa, p.marca, p.presentacion, p.programa].join(' ')));
}

// Carga inicial desde ../vademecum (tabla pública del portal de prestadores).
const semilla = new URL('../vademecum/', raiz);
if (!q('SELECT 1 FROM vademecum LIMIT 1').get() && existsSync(semilla)) {
  transaccion(() => {
    for (const f of readdirSync(semilla).filter((n) => n.endsWith('.json')).sort()) {
      const d = JSON.parse(readFileSync(new URL(f, semilla), 'utf8'));
      for (const [troquel, ifa, marca, presentacion, laboratorio, v, cob] of JSON.parse(d.items[0]))
        guardarProducto({ troquel, ifa, marca, presentacion, laboratorio, programa: d.v[v], cobertura: Number(cob), desde: d.f.split('/').reverse().join('-') });
    }
  });
}
