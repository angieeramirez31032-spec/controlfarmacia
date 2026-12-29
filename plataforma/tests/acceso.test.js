/* Registro con correo del organismo, aprobación y envío de planillas, contra el servidor real. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('registro, aprobación y envío de planillas', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'aud-')), PORT = 3900 + Math.floor(Math.random() * 90), BASE = `http://localhost:${PORT}`;
  const srv = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT, DATA_DIR: dir, PUBLIC_URL: BASE, ADMIN_CORREO: 'jefatura@iosfa.gob.ar', MAIL_CONSOLA: '1', SMTP_HOST: '' } });
  let salida = '';
  srv.stdout.on('data', (d) => (salida += d));
  t.after(() => { srv.kill(); rmSync(dir, { recursive: true, force: true }); });
  const esperar = async (re) => { for (let i = 0; i < 100; i++) { const m = salida.match(re); if (m) return m; await new Promise((r) => setTimeout(r, 100)); } throw new Error('sin respuesta: ' + re); };
  await esperar(/Auditoría farmacéutica en/);
  const pedir = async (url, cuerpo, cookie) => {
    const r = await fetch(BASE + url, { method: cuerpo ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }) }, body: cuerpo && JSON.stringify(cuerpo) });
    return { estado: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], datos: await r.clone().json().catch(() => null), bytes: Buffer.from(await r.arrayBuffer()) };
  };
  const clave = 'clave-larga-1';

  assert.equal((await pedir('/api/entrar', { usuario: 'intruso@iosfa.gob.ar', clave })).estado, 403);
  const jefa = (await pedir('/api/entrar', { usuario: 'jefatura@iosfa.gob.ar', clave, nombre: 'Jefatura' })).cookie;
  for (const correo of ['a@gmail.com', 'a@iosfa.gob.ar.otro.com', 'a@b@iosfa.gob.ar'])
    assert.equal((await pedir('/api/registro', { correo, nombre: 'A', clave })).estado, 400, correo);

  assert.equal((await pedir('/api/registro', { correo: 'Auditor@IOSFA.gob.ar', nombre: 'Auditor', clave })).estado, 200);
  const [, token] = await esperar(/confirmar\.html#([\w-]+)/);
  assert.deepEqual((await pedir('/api/solicitudes', null, jefa)).datos, [], 'sin confirmar no aparece');
  assert.equal((await pedir('/api/entrar', { usuario: 'auditor@iosfa.gob.ar', clave })).estado, 401);
  assert.equal((await pedir('/api/confirmar', { token })).estado, 200);
  await esperar(/Para: jefatura@iosfa\.gob\.ar\nSolicitud de acceso: Auditor/);

  const [s] = (await pedir('/api/solicitudes', null, jefa)).datos;
  assert.equal((await pedir(`/api/solicitudes/${s.id}/aprobar`, {}, jefa)).estado, 200);
  const auditor = (await pedir('/api/entrar', { usuario: 'auditor@iosfa.gob.ar', clave })).cookie;
  assert.ok(auditor);
  assert.equal((await pedir('/api/solicitudes', null, auditor)).estado, 403);

  const personas = (await pedir('/api/usuarios', null, auditor)).datos, para_id = personas.find((p) => p.nombre === 'Jefatura').id;
  const archivo = Buffer.from('PK-planilla-de-prueba');
  assert.equal((await pedir('/api/envios', { para_id, nombre: 'x.exe', base64: archivo.toString('base64') }, auditor)).estado, 400);
  assert.equal((await pedir('/api/envios', { para_id, nombre: 'debitos.xlsx', base64: archivo.toString('base64') }, auditor)).estado, 200);
  const [recibida] = (await pedir('/api/envios', null, jefa)).datos.recibidas;
  assert.equal(recibida.persona, 'Auditor');
  assert.deepEqual((await pedir(`/api/envios/${recibida.id}/archivo`, null, jefa)).bytes, archivo);
  assert.ok((await pedir('/api/envios', null, auditor)).datos.enviadas[0].visto);
  assert.equal((await pedir(`/api/envios/${recibida.id}/archivo`)).estado, 401);
});
