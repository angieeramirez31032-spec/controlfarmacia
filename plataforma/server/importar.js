// Importadores CSV / XLSX / JSON. Aceptan los encabezados de las planillas actuales.
import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import { q, transaccion, guardarProducto } from './db.js';
import { sinAcentos, soloDigitos } from '../shared/norm.js';

const celda = (v) => v && typeof v === 'object' && !(v instanceof Date) ? (v.result ?? v.text ?? v.richText?.map((t) => t.text).join('') ?? '') : (v ?? '');

async function hojas(nombre, buf) {
  if (/\.json$/i.test(nombre)) {
    const filas = JSON.parse(buf.toString('utf8'));
    if (!Array.isArray(filas) || !filas.length) throw new Error('El JSON debe ser una lista de objetos.');
    const cab = Object.keys(filas[0]);
    return [[cab, ...filas.map((f) => cab.map((c) => f[c]))]];
  }
  const wb = new ExcelJS.Workbook();
  if (/\.csv$/i.test(nombre)) {
    const sep = buf.toString('utf8', 0, 500).split('\n')[0].includes(';') ? ';' : ',';
    await wb.csv.read(Readable.from(buf), { parserOptions: { delimiter: sep }, map: (v) => v });
  } else if (/\.xlsx$/i.test(nombre)) await wb.xlsx.load(buf);
  else throw new Error('Formato no admitido. Los .xls antiguos hay que guardarlos como .xlsx.');
  return wb.worksheets.map((ws) => { const out = []; ws.eachRow((r) => out.push(r.values.slice(1).map(celda))); return out; });
}

/** Busca la fila de encabezados y devuelve registros por nombre lógico de columna. */
function registros(filas, columnas, obligatoria) {
  for (let i = 0; i < Math.min(filas.length, 10); i++) {
    const cab = Array.from(filas[i], (c) => sinAcentos(c).trim());
    const idx = {};
    for (const [campo, alias] of Object.entries(columnas)) {
      let j = -1;
      for (const a of alias) { j = cab.findIndex((c) => c && (a.endsWith('$') ? c === a.slice(0, -1) : c.startsWith(a))); if (j >= 0) break; }
      idx[campo] = j;
    }
    if (idx[obligatoria] >= 0)
      return filas.slice(i + 1).map((f) => ({ fila: f, idx, cab: filas[i], ...Object.fromEntries(Object.entries(idx).map(([k, j]) => [k, j < 0 ? '' : f[j] ?? ''])) }));
  }
  return [];
}

const porcentaje = (v) => {
  let n = typeof v === 'number' ? v : Number(String(v).trim().replace('%', '').replace(',', '.'));
  if (!String(v).trim() || !Number.isFinite(n)) return null;
  if (n > 0 && n < 1) n *= 100;
  return n >= 0 && n <= 60 ? Math.round(n * 100) / 100 : null;
};

export async function importarFarmacias(nombre, buf, hoy = new Date()) {
  const cols = {
    codigo: ['codigo$', 'codigo fcia', 'codigo farmacia'], sucursal: ['sucursal'], cuit: ['cuit farmacia', 'cuit'], nombre: ['nombre fantasia', 'nombre'],
    razon: ['razon social'], provincia: ['provincia'], localidad: ['localidad'], grupo: ['tipo de prestador'],
    bonif: ['bonificacion', 'bonif'], estado: ['estado'],
  };
  let n = 0;
  const lista = await hojas(nombre, buf);
  transaccion(() => {
    for (const filas of lista) for (const r of registros(filas, cols, 'cuit')) {
      const nom = String(r.nombre || r.razon).trim();
      if (!nom) continue;
      // Listado con historial: las columnas siguientes a BONIF son pares (porcentaje, fecha).
      let bon = porcentaje(r.bonif), desde = null;
      for (let j = r.idx.bonif + 1; r.idx.bonif >= 0 && j < r.fila.length - 1; j++) {
        const p = porcentaje(r.fila[j] ?? ''), f = r.fila[j + 1];
        if (p !== null && f instanceof Date && f <= hoy && (!desde || f.toISOString() > desde)) { bon = p; desde = f.toISOString().slice(0, 10); }
      }
      const cuit = soloDigitos(r.cuit), codigo = String(r.codigo).trim(), sucursal = String(r.sucursal).trim();
      const texto = sinAcentos(`${r.estado} ${nom} ${r.razon}`);
      const estado = /\bbaja\b/.test(texto) ? 'baja' : /\bcambio\b/.test(texto) ? 'cambio' : 'activa';
      // Resto de las columnas de la planilla, con su encabezado original.
      const usadas = new Set(['codigo', 'sucursal', 'cuit', 'nombre', 'provincia', 'localidad', 'estado', 'bonif'].map((k) => r.idx[k]));
      const extra = {};
      Array.from(r.cab, (c, j) => {
        const titulo = String(c ?? '').replace(/\s+/g, ' ').trim(), v = r.fila[j];
        const texto = v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '').trim();
        if (titulo && texto && !usadas.has(j)) extra[titulo] = texto;
      });
      const clave = codigo ? `${codigo}-${sucursal}` : `${cuit}|${sinAcentos(nom)}|${sinAcentos(r.localidad)}`;
      q(`INSERT INTO farmacias(codigo,sucursal,cuit,nombre,razon_social,provincia,localidad,grupo,estado,bonificacion,vigente_desde,fuente,clave,extra)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(clave) DO UPDATE SET nombre=excluded.nombre, cuit=excluded.cuit, estado=excluded.estado,
         bonificacion=COALESCE(excluded.bonificacion,bonificacion), vigente_desde=excluded.vigente_desde, fuente=excluded.fuente, extra=json_patch(extra, excluded.extra)`)
        .run(codigo, sucursal, cuit, nom, String(r.razon).trim(), String(r.provincia).trim(), String(r.localidad).trim(), String(r.grupo).trim(), estado, bon, desde, nombre, clave, JSON.stringify(extra));
      n++;
    }
  });
  unificar();
  return n;
}

/** Junta la fila con código y la fila sin código cuando el CUIT identifica a una sola de cada una (no toca cadenas con sucursales). */
function unificar() {
  const pares = q(`SELECT MAX(CASE WHEN codigo<>'' THEN id END) con, MAX(CASE WHEN codigo='' THEN id END) sin FROM farmacias
    WHERE length(cuit)=11 GROUP BY cuit HAVING SUM(codigo<>'')=1 AND SUM(codigo='')=1`).all();
  transaccion(() => {
    for (const { con, sin } of pares) {
      if (q('SELECT 1 FROM cajas WHERE farmacia_id=?').get(sin)) continue;
      q(`UPDATE farmacias SET provincia=COALESCE(NULLIF(farmacias.provincia,''),o.provincia), localidad=COALESCE(NULLIF(farmacias.localidad,''),o.localidad),
         grupo=COALESCE(NULLIF(farmacias.grupo,''),o.grupo), extra=json_patch(o.extra, farmacias.extra) FROM (SELECT * FROM farmacias WHERE id=?) o WHERE farmacias.id=?`).run(sin, con);
      q('DELETE FROM farmacias WHERE id=?').run(sin);
    }
  });
}

export async function importarVademecum(nombre, buf, desde) {
  const cols = {
    troquel: ['troquel'], ifa: ['monodroga', 'ifa', 'generico', 'principio'], marca: ['marca', 'nombre'], presentacion: ['presentacion'],
    laboratorio: ['laboratorio'], programa: ['programa', 'vademecum'], cobertura: ['fcias.convenidas', 'fcias. convenidas', 'cobertura'],
  };
  const nuevos = (await hojas(nombre, buf)).flatMap((f) => registros(f, cols, 'ifa')).filter((r) => r.ifa && r.programa);
  if (!nuevos.length) throw new Error('No encontré columnas de IFA/monodroga y programa.');
  transaccion(() => {
    q('DELETE FROM vademecum').run();   // una importación reemplaza la vigencia completa
    for (const r of nuevos) guardarProducto({ ...r, troquel: String(r.troquel), ifa: String(r.ifa), programa: String(r.programa).toUpperCase(),
      cobertura: parseFloat(String(r.cobertura).replace(',', '.')) || null, desde });
  });
  return nuevos.length;
}
