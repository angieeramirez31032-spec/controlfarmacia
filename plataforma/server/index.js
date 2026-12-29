import express from 'express';
import QRCode from 'qrcode';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { q, transaccion } from './db.js';
import { importarFarmacias, importarVademecum } from './importar.js';
import { planillaDebitos } from './excel.js';
import { enviar, hayCorreo } from './correo.js';
import { evaluar } from '../shared/reglas.js';
import { normalizarNumero, soloDigitos, sinAcentos } from '../shared/norm.js';

const PORT = Number(process.env.PORT || 3000);
const HORAS_IMAGEN = Number(process.env.HORAS_IMAGEN || 24);
const MIN_QR = 30;
const ip = Object.values(networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && !i.internal)?.address || 'localhost';
const BASE = process.env.PUBLIC_URL || `http://${ip}:${PORT}`;

// Solo se admiten correos del organismo; el administrador es quien aprueba las solicitudes.
const DOMINIO = (process.env.DOMINIO_CORREO || 'iosfa.gob.ar').toLowerCase();
const ADMIN = (process.env.ADMIN_CORREO || '').trim().toLowerCase();
const correoValido = (c) => /^[a-z0-9._%+-]+$/.test(c.split('@')[0]) && c.split('@').length === 2 && c.split('@')[1] === DOMINIO;
const normal = (c) => String(c || '').trim().toLowerCase();

const app = express();
app.use((req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
  next();
});
app.use(express.json({ limit: '15mb' }));
app.use(express.static(new URL('../public', import.meta.url).pathname));
app.use('/shared', express.static(new URL('../shared', import.meta.url).pathname));

const falla = (status, msg) => Object.assign(new Error(msg), { status });
const token = () => randomBytes(24).toString('base64url');
const hash = (clave, sal = randomBytes(16).toString('hex')) => sal + ':' + scryptSync(clave, sal, 32).toString('hex');
const coincide = (clave, guardado) => timingSafeEqual(Buffer.from(hash(clave, guardado.split(':')[0])), Buffer.from(guardado));

/* ---------- tiempo real ---------- */
const clientes = new Set();
const avisar = (tipo, datos = {}) => clientes.forEach((r) => r.write(`data: ${JSON.stringify({ tipo, ...datos })}\n\n`));

/* ---------- adjuntos (celular y PC) ---------- */
function guardarAdjunto(cajaId, { imagen = '', tipo }) {
  const m = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,(.+)$/.exec(imagen);
  if (!m || !['receta', 'ticket', 'orden'].includes(tipo)) throw falla(400, 'Archivo o tipo inválido (solo fotos o PDF).');
  const contenido = Buffer.from(m[2], 'base64');
  if (m[1] === 'application/pdf' && contenido.subarray(0, 5).toString() !== '%PDF-') throw falla(400, 'El archivo no es un PDF.');
  q('INSERT INTO imagenes(id,caja_id,tipo,mime,contenido,subida,vence) VALUES(?,?,?,?,?,?,?)')
    .run(token(), cajaId, tipo, m[1], contenido, Date.now(), Date.now() + HORAS_IMAGEN * 36e5);
  avisar('imagen', { caja: cajaId });
}

/* ---------- celular (solo token del QR) ---------- */
const captura = (t) => {
  const c = q('SELECT c.*, k.numero, k.estado FROM capturas c JOIN cajas k ON k.id=c.caja_id WHERE token=?').get(t);
  if (!c || c.vence < Date.now() || c.estado === 'Cerrada / Enviada') throw falla(410, 'El código venció. Generá uno nuevo en la PC.');
  return c;
};
app.get('/api/captura/:t', (req, res) => res.json({ caja: captura(req.params.t).numero }));
app.post('/api/captura/:t', (req, res) => {
  guardarAdjunto(captura(req.params.t).caja_id, req.body);
  res.json({ ok: true });
});

/* ---------- acceso ---------- */
const sesion = (req) => {
  const t = /(?:^|; )s=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
  return t && q('SELECT u.id,u.nombre,u.admin FROM sesiones s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token=? AND s.vence>?').get(t, Date.now());
};
app.get('/api/yo', (req, res) => res.json({ usuario: sesion(req) || null, primerUso: !q('SELECT 1 FROM usuarios LIMIT 1').get(), planillaDestino: process.env.MAIL_ENCARGADA || '', envios: true, dominio: DOMINIO, registro: hayCorreo && Boolean(ADMIN) }));
const intentos = new Map();
app.post('/api/entrar', (req, res) => {
  const { clave = '', nombre = '' } = req.body, usuario = normal(req.body.usuario);
  const k = req.ip + usuario, i = intentos.get(k) || { n: 0, hasta: 0 };
  if (i.hasta > Date.now()) throw falla(429, 'Demasiados intentos. Esperá un minuto.');
  if (!q('SELECT 1 FROM usuarios LIMIT 1').get()) {
    if (!correoValido(usuario) || clave.length < 8) throw falla(400, `Usá tu correo @${DOMINIO} y una clave de 8+ caracteres.`);
    if (ADMIN && usuario !== ADMIN) throw falla(403, 'El primer ingreso es del administrador configurado.');
    q('INSERT INTO usuarios(usuario,nombre,clave,admin) VALUES(?,?,?,1)').run(usuario, nombre || usuario, hash(clave));
  }
  const u = q('SELECT * FROM usuarios WHERE usuario=?').get(usuario);
  if (!u || !coincide(clave, u.clave)) {
    i.n++; if (i.n >= 5) { i.n = 0; i.hasta = Date.now() + 60000; } intentos.set(k, i);
    throw falla(401, 'Usuario o clave incorrectos.');
  }
  const t = token();
  q('INSERT INTO sesiones VALUES(?,?,?)').run(t, u.id, Date.now() + 10 * 36e5);
  res.cookie('s', t, { httpOnly: true, sameSite: 'strict', secure: BASE.startsWith('https'), maxAge: 10 * 36e5 }).json({ ok: true });
});
/* ---------- registro (sin sesión) ---------- */
const pedidos = new Map();
const freno = (req) => {
  const p = pedidos.get(req.ip), v = p && p.hasta > Date.now() ? p : { n: 0, hasta: Date.now() + 36e5 };
  if (++v.n > 8) throw falla(429, 'Demasiados pedidos. Probá más tarde.');
  pedidos.set(req.ip, v);
};
app.post('/api/registro', async (req, res) => {
  if (!hayCorreo || !ADMIN) throw falla(503, 'El registro no está configurado.');
  freno(req);
  const correo = normal(req.body.correo), nombre = String(req.body.nombre || '').trim().slice(0, 80), clave = String(req.body.clave || '');
  if (!correoValido(correo)) throw falla(400, `Solo se aceptan correos @${DOMINIO}.`);
  if (!nombre || clave.length < 8) throw falla(400, 'Completá tu nombre y una clave de 8+ caracteres.');
  // La respuesta es la misma exista o no la cuenta, para no revelar quién está registrado.
  if (!q('SELECT 1 FROM usuarios WHERE usuario=?').get(correo)) {
    const t = token();
    q(`INSERT INTO solicitudes(correo,nombre,clave,token,vence) VALUES(?,?,?,?,?)
       ON CONFLICT(correo) DO UPDATE SET nombre=excluded.nombre, clave=excluded.clave, token=excluded.token, vence=excluded.vence, confirmado=0`)
      .run(correo, nombre, hash(clave), t, Date.now() + 48 * 36e5);
    await enviar(correo, 'Confirmá tu correo - Auditoría Farmacéutica',
      `Para pedir el acceso, abrí este enlace (vence en 48 horas):\n${BASE}/confirmar.html#${t}\n\nSi no fuiste vos, ignorá este mensaje.`);
  }
  res.json({ ok: true });
});
app.post('/api/confirmar', async (req, res) => {
  const s = q('SELECT * FROM solicitudes WHERE token=? AND vence>?').get(String(req.body.token || ''), Date.now());
  if (!s) throw falla(410, 'El enlace venció o no es válido. Registrate de nuevo.');
  if (!s.confirmado) {
    await enviar(ADMIN, `Solicitud de acceso: ${s.nombre.replace(/[\r\n]/g, ' ')}`,
      `${s.nombre} (${s.correo}) pide acceso.\n\nEntrá con tu usuario y aprobala o rechazala en:\n${BASE}/#usuarios`);
    q('UPDATE solicitudes SET confirmado=1, vence=? WHERE id=?').run(Date.now() + 30 * 864e5, s.id);
  }
  res.json({ ok: true });
});

app.use('/api', (req, res, next) => { req.usuario = sesion(req); if (!req.usuario) throw falla(401, 'Iniciá sesión.'); next(); });
const soloAdmin = (req) => { if (!req.usuario.admin) throw falla(403, 'Solo administradores.'); };

app.get('/api/eventos', (req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' });
  res.write('\n'); clientes.add(res); req.on('close', () => clientes.delete(res));
});
app.get('/api/usuarios', (req, res) => res.json(q('SELECT id,nombre FROM usuarios ORDER BY nombre').all()));
app.post('/api/usuarios', (req, res) => {
  soloAdmin(req);
  const { usuario = '', nombre = '', clave = '' } = req.body;
  if (!correoValido(normal(usuario)) || clave.length < 8) throw falla(400, `Correo @${DOMINIO} y clave de 8+ caracteres.`);
  q('INSERT INTO usuarios(usuario,nombre,clave) VALUES(?,?,?)').run(normal(usuario), nombre || usuario, hash(clave));
  res.json({ ok: true });
});

/* ---------- solicitudes de acceso (solo administrador) ---------- */
app.get('/api/solicitudes', (req, res) => { soloAdmin(req); res.json(q('SELECT id,correo,nombre FROM solicitudes WHERE confirmado=1 AND vence>? ORDER BY id').all(Date.now())); });
app.post('/api/solicitudes/:id/:que', async (req, res) => {
  soloAdmin(req);
  const s = q('SELECT * FROM solicitudes WHERE id=? AND confirmado=1').get(req.params.id), aprobar = req.params.que === 'aprobar';
  if (!s || !['aprobar', 'rechazar'].includes(req.params.que)) throw falla(404, 'No existe la solicitud.');
  transaccion(() => {
    if (aprobar) q('INSERT INTO usuarios(usuario,nombre,clave) VALUES(?,?,?)').run(s.correo, s.nombre, s.clave);
    q('DELETE FROM solicitudes WHERE id=?').run(s.id);
  });
  // La decisión ya quedó guardada aunque el aviso falle.
  let avisado = true;
  await enviar(s.correo, 'Tu solicitud de acceso - Auditoría Farmacéutica',
    aprobar ? `Ya podés entrar con tu correo y tu clave:\n${BASE}` : 'Tu solicitud de acceso no fue aprobada.').catch(() => { avisado = false; });
  res.json({ ok: true, avisado });
});

/* ---------- envío de planillas ---------- */
app.post('/api/envios', async (req, res) => {
  const { para_id, nombre = '', base64 = '', nota = '' } = req.body;
  const para = q('SELECT id,usuario FROM usuarios WHERE id=?').get(Number(para_id) || 0);
  const contenido = Buffer.from(String(base64), 'base64');
  if (!para || para.id === req.usuario.id) throw falla(400, 'Elegí a quién enviarla.');
  if (!/\.xlsx$/i.test(nombre) || contenido.subarray(0, 2).toString() !== 'PK' || contenido.length > 5e6) throw falla(400, 'Adjuntá la planilla en .xlsx (hasta 5 MB).');
  q('INSERT INTO envios(de_id,para_id,nombre,nota,contenido,enviado) VALUES(?,?,?,?,?,?)')
    .run(req.usuario.id, para.id, String(nombre).replace(/[^\p{L}\p{N} ._-]+/gu, '_').slice(0, 120), String(nota).slice(0, 500), contenido, Date.now());
  avisar('envio');
  let avisado = hayCorreo;
  if (hayCorreo) await enviar(para.usuario, 'Recibiste una planilla de débitos',
    `${req.usuario.nombre} te envió una planilla.\nEntrá para descargarla:\n${BASE}/#envios`).catch(() => { avisado = false; });
  res.json({ ok: true, avisado });
});
app.get('/api/envios', (req, res) => {
  const ver = (mia, otro) => q(`SELECT e.id,e.nombre,e.nota,e.enviado,e.visto,u.nombre persona FROM envios e JOIN usuarios u ON u.id=e.${otro} WHERE e.${mia}=? ORDER BY e.id DESC`).all(req.usuario.id);
  res.json({ recibidas: ver('para_id', 'de_id'), enviadas: ver('de_id', 'para_id') });
});
app.get('/api/envios/:id/archivo', (req, res) => {
  const e = q('SELECT * FROM envios WHERE id=? AND (de_id=? OR para_id=?)').get(req.params.id, req.usuario.id, req.usuario.id);
  if (!e) throw falla(404, 'No existe la planilla.');
  if (e.para_id === req.usuario.id && !e.visto) q('UPDATE envios SET visto=? WHERE id=?').run(Date.now(), e.id);
  res.attachment(e.nombre).send(Buffer.from(e.contenido));
});

/* ---------- farmacias y vademécum ---------- */
app.get('/api/farmacias', (req, res) => {
  const { texto = '', estado = '', provincia = '', bonif = '' } = req.query;
  const t = sinAcentos(texto).trim(), d = soloDigitos(texto);
  const lista = q('SELECT * FROM farmacias ORDER BY nombre').all().filter((f) =>
    (!estado || f.estado === estado) && (!bonif || f.bonificacion === Number(bonif)) &&
    (!provincia || sinAcentos(f.provincia + ' ' + f.localidad).includes(sinAcentos(provincia))) &&
    (!t || sinAcentos(`${f.nombre} ${f.razon_social} ${f.codigo}`).includes(t) || (d.length > 3 && f.cuit.includes(d))));
  res.json({ total: lista.length, filas: lista.slice(0, 200) });
});
app.get('/api/vademecum', (req, res) => {
  const palabras = sinAcentos(req.query.texto || '').split(/\s+/).filter(Boolean), prog = String(req.query.programa || '');
  const filtros = palabras.map(() => 'busqueda LIKE ?'), args = palabras.map((p) => `%${p}%`);
  if (prog) { filtros.push('programa = ?'); args.push(prog); }
  const filas = q(`SELECT * FROM vademecum ${filtros.length ? 'WHERE ' + filtros.join(' AND ') : ''} ORDER BY marca LIMIT 100`).all(...args);
  res.json({ filas, programas: q('SELECT DISTINCT programa FROM vademecum ORDER BY 1').all().map((r) => r.programa) });
});
app.post('/api/importar/:que', async (req, res) => {
  soloAdmin(req);
  const { nombre = '', base64 = '', vigencia } = req.body, buf = Buffer.from(base64, 'base64');
  const n = req.params.que === 'farmacias' ? await importarFarmacias(nombre, buf)
    : req.params.que === 'vademecum' ? await importarVademecum(nombre, buf, vigencia) : null;
  if (n === null) throw falla(404, 'No existe ese importador.');
  res.json({ importados: n });
});

/* ---------- cajas y lotes ---------- */
const cajaPorId = (id) => {
  const c = q(`SELECT c.*, f.nombre farmacia, f.cuit, f.provincia, f.localidad, f.grupo, f.bonificacion, u.nombre auditor,
    (SELECT COUNT(*) FROM recetas r WHERE r.caja_id=c.id) controladas
    FROM cajas c JOIN farmacias f ON f.id=c.farmacia_id JOIN usuarios u ON u.id=c.auditor_id WHERE c.id=?`).get(id);
  if (!c) throw falla(404, 'No existe la caja.');
  c.lotes = q('SELECT numero FROM lotes WHERE caja_id=?').all(c.id).map((l) => l.numero);
  return c;
};
const chequeo = (numero, lotes) => {
  const caja = numero ? q('SELECT c.numero, u.nombre auditor, c.fecha_ingreso FROM cajas c JOIN usuarios u ON u.id=c.auditor_id WHERE numero_norm=?').get(normalizarNumero(numero)) : null;
  const repetidos = lotes.flatMap((l) => q('SELECT l.numero lote, c.numero caja FROM lotes l JOIN cajas c ON c.id=l.caja_id WHERE l.numero_norm=?').all(normalizarNumero(l)));
  return { caja: caja || null, lotes: repetidos };
};
const separar = (s) => String(s || '').split(/[,;]+/).map((x) => x.trim()).filter(Boolean);
app.get('/api/cajas/chequeo', (req, res) => res.json(chequeo(req.query.numero, separar(req.query.lotes))));
app.get('/api/cajas', (req, res) => res.json(q('SELECT id FROM cajas ORDER BY id DESC').all().map((c) => cajaPorId(c.id))));
app.post('/api/cajas', (req, res) => {
  const b = req.body, lotes = separar(b.lotes), norm = normalizarNumero(b.numero);
  if (!norm || !lotes.length || !b.farmacia_id || !(Number(b.cantidad) > 0) || !b.fecha_ingreso) throw falla(400, 'Completá caja, lote, farmacia, cantidad y fecha.');
  const id = transaccion(() => {
    if (chequeo(b.numero, []).caja) throw falla(409, 'Ese número de caja ya existe.');
    const r = q('INSERT INTO cajas(numero,numero_norm,farmacia_id,cantidad,fecha_ingreso,auditor_id,caratula) VALUES(?,?,?,?,?,?,?)')
      .run(String(b.numero).trim(), norm, b.farmacia_id, Number(b.cantidad), b.fecha_ingreso, b.auditor_id || req.usuario.id, b.caratula || '');
    for (const l of new Map(lotes.map((l) => [normalizarNumero(l), l])))
      q('INSERT INTO lotes(caja_id,numero_norm,numero) VALUES(?,?,?)').run(r.lastInsertRowid, ...l);
    return Number(r.lastInsertRowid);
  });
  avisar('cajas'); res.json(cajaPorId(id));
});
app.post('/api/cajas/:id/cerrar', (req, res) => {
  const c = cajaPorId(req.params.id);
  transaccion(() => {
    q("UPDATE cajas SET estado='Cerrada / Enviada' WHERE id=?").run(c.id);
    q('DELETE FROM imagenes WHERE caja_id=?').run(c.id);   // limpieza al cerrar
    q('DELETE FROM capturas WHERE caja_id=?').run(c.id);
  });
  avisar('cajas'); res.json({ ok: true });
});

/* ---------- captura y mesa de control ---------- */
app.post('/api/cajas/:id/qr', async (req, res) => {
  const c = cajaPorId(req.params.id);
  if (c.estado === 'Cerrada / Enviada') throw falla(409, 'La caja está cerrada.');
  const t = token();
  q('INSERT INTO capturas VALUES(?,?,?,?)').run(t, c.id, req.usuario.id, Date.now() + MIN_QR * 60000);
  const url = `${BASE}/captura.html#${t}`;   // el token va en el fragmento: no queda en logs
  res.json({ url, minutos: MIN_QR, qr: await QRCode.toDataURL(url, { width: 260 }) });
});
app.post('/api/cajas/:id/imagenes', (req, res) => {
  const c = cajaPorId(req.params.id);
  if (c.estado === 'Cerrada / Enviada') throw falla(409, 'La caja está cerrada.');
  guardarAdjunto(c.id, req.body); res.json({ ok: true });
});
app.get('/api/cajas/:id/imagenes', (req, res) => res.json(q('SELECT id,tipo,mime,receta_id,vence FROM imagenes WHERE caja_id=? AND vence>? ORDER BY subida').all(req.params.id, Date.now())));
app.get('/api/imagenes/:id', (req, res) => {
  const i = q('SELECT mime,contenido FROM imagenes WHERE id=? AND vence>?').get(req.params.id, Date.now());
  if (!i) throw falla(404, 'La imagen venció.');
  res.type(i.mime).send(Buffer.from(i.contenido));
});
app.delete('/api/imagenes/:id', (req, res) => { q('DELETE FROM imagenes WHERE id=?').run(req.params.id); res.json({ ok: true }); });

app.get('/api/cajas/:id/recetas', (req, res) => res.json({
  recetas: q('SELECT r.*, u.nombre confirmo FROM recetas r JOIN usuarios u ON u.id=r.confirmado_por WHERE caja_id=? ORDER BY r.id DESC').all(req.params.id)
    .map((r) => ({ ...r, datos: JSON.parse(r.datos) })),
  debitos: q('SELECT * FROM debitos WHERE caja_id=? ORDER BY id').all(req.params.id),
}));
app.post('/api/cajas/:id/recetas', (req, res) => {
  const c = cajaPorId(req.params.id), { datos, estado, motivo = '', imagenes = [], extraccion = null, confirmados = [] } = req.body;
  if (c.estado === 'Cerrada / Enviada') throw falla(409, 'La caja está cerrada.');
  if (!datos || !['Aprobada', 'Debitada'].includes(estado)) throw falla(400, 'Faltan datos.');
  const dudosos = Object.entries(extraccion || {}).filter(([k, v]) => v.confianza < 0.85 && !confirmados.includes(k));
  if (dudosos.length) throw falla(422, 'Falta confirmar a mano: ' + dudosos.map(([k]) => k).join(', '));
  // Los programas salen de la base, no del navegador.
  for (const x of datos.renglones || []) x.programas = x.troquel
    ? q('SELECT DISTINCT programa FROM vademecum WHERE troquel=?').all(String(x.troquel)).map((p) => p.programa) : [];
  const ev = evaluar(datos);
  if (estado === 'Aprobada' && (ev.errores.length || ev.avisos.length)) throw falla(422, 'No se puede aprobar con débitos o pendientes.');
  const descripcion = [...ev.errores.map((e) => e.texto), motivo.trim()].filter(Boolean).join(' ');
  if (estado === 'Debitada' && (!descripcion || !datos.dni || !datos.fechaDispensa || !(ev.total > 0))) throw falla(422, 'Para debitar faltan motivo, DNI, fecha de dispensa o importe.');
  transaccion(() => {
    const r = q('INSERT INTO recetas(caja_id,lote,datos,extraccion,estado,confirmado_por,confirmado_en) VALUES(?,?,?,?,?,?,?)')
      .run(c.id, datos.lote || '', JSON.stringify(datos), extraccion && JSON.stringify(extraccion), estado, req.usuario.id, new Date().toISOString());
    if (estado === 'Debitada') q('INSERT INTO debitos(receta_id,caja_id,dni,fecha_dispensa,descripcion,importe100,a_cargo,plan) VALUES(?,?,?,?,?,?,?,?)')
      .run(r.lastInsertRowid, c.id, soloDigitos(datos.dni), datos.fechaDispensa, descripcion, ev.total, ev.cargo, datos.plan || '');
    for (const i of imagenes) q('UPDATE imagenes SET receta_id=? WHERE id=? AND caja_id=?').run(r.lastInsertRowid, i, c.id);
    const hay = q('SELECT 1 FROM debitos WHERE caja_id=?').get(c.id);
    q('UPDATE cajas SET estado=? WHERE id=?').run(hay ? 'Con débitos' : 'En control', c.id);
  });
  avisar('cajas'); res.json({ ok: true });
});
app.delete('/api/recetas/:id', (req, res) => {
  const r = q('SELECT r.caja_id, c.estado FROM recetas r JOIN cajas c ON c.id=r.caja_id WHERE r.id=?').get(req.params.id);
  if (!r || r.estado === 'Cerrada / Enviada') throw falla(409, 'No se puede borrar.');
  q('DELETE FROM recetas WHERE id=?').run(req.params.id);
  const hay = q('SELECT 1 FROM debitos WHERE caja_id=?').get(r.caja_id);
  q('UPDATE cajas SET estado=? WHERE id=?').run(hay ? 'Con débitos' : 'En control', r.caja_id);
  avisar('cajas'); res.json({ ok: true });
});

/* ---------- planilla y borrador de correo ---------- */
async function armar(req) {
  const caja = cajaPorId(req.params.id);
  const debitos = q('SELECT * FROM debitos WHERE caja_id=? ORDER BY id').all(caja.id);
  if (!debitos.length) throw falla(409, 'La caja no tiene débitos.');
  if (caja.bonificacion === null) throw falla(409, 'La farmacia no tiene bonificación cargada.');
  const x = await planillaDebitos({ caja, lotes: caja.lotes, debitos, controlo: req.usuario.nombre });
  const nombre = `debitos_caja_${caja.numero_norm}.xlsx`.replace(/[^\w.-]/g, '_');
  const plata = (n) => n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
  const asunto = `Débitos OSFA - Caja ${caja.numero} - ${caja.farmacia}`;
  const cuerpo = `Hola Silvana:\r\n\r\nTe envío la planilla de débitos.\r\nFarmacia: ${caja.farmacia} (CUIT ${caja.cuit})\r\nCaja: ${caja.numero} - Lote(s): ${caja.lotes.join(', ')}\r\nRecetas debitadas: ${debitos.length} de ${caja.cantidad}\r\nImporte 100 %: ${plata(x.totales.total100)}\r\nBonificación: ${plata(x.totales.bonificacion)}\r\nA debitar: ${plata(x.totales.aDebitar)}\r\n\r\nSaludos,\r\n${req.usuario.nombre}\r\n`;
  return { ...x, nombre, asunto, cuerpo };
}
app.get('/api/cajas/:id/planilla', async (req, res) => { const x = await armar(req); res.attachment(x.nombre).send(x.buffer); });
app.get('/api/cajas/:id/resumen', async (req, res) => { const x = await armar(req); res.json({ asunto: x.asunto, cuerpo: x.cuerpo }); });
app.get('/api/cajas/:id/borrador', async (req, res) => {
  const x = await armar(req), sep = 'sep' + token();
  const b64 = (b) => b.toString('base64').replace(/.{76}/g, '$&\r\n');
  const eml = [`To: ${(process.env.MAIL_ENCARGADA || '').replace(/[\r\n]/g, '')}`, `Subject: =?UTF-8?B?${Buffer.from(x.asunto).toString('base64')}?=`,
    'X-Unsent: 1', 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${sep}"`, '', `--${sep}`,
    'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(Buffer.from(x.cuerpo)), `--${sep}`,
    `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet; name="${x.nombre}"`, 'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${x.nombre}"`, '', b64(x.buffer), `--${sep}--`, ''].join('\r\n');
  res.attachment(x.nombre.replace('.xlsx', '.eml')).send(eml);
});

app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err.message);       // sin cuerpos de pedido: traen datos de salud
  res.status(status).json({ error: status === 500 ? 'Error interno.' : err.message });
});

const limpiar = () => { const t = Date.now(); for (const tabla of ['imagenes', 'capturas', 'sesiones', 'solicitudes']) q(`DELETE FROM ${tabla} WHERE vence<?`).run(t); };
limpiar(); setInterval(limpiar, 60000).unref();
app.listen(PORT, () => console.log(`Auditoría farmacéutica en ${BASE}`));
