import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

process.env.DATA_DIR = mkdtempSync(tmpdir() + '/aud-');
const { importarFarmacias } = await import('../server/importar.js');
const { q } = await import('../server/db.js');

test('el código postal no se toma como código de farmacia', async () => {
  const filas = [1, 2].map((n) => ({ 'Razón social': 'FARMACIA ' + n, 'Código postal': '1000', CUIT: '3000000000' + n, 'Bonificación': '0.18' }));
  await importarFarmacias('a.json', Buffer.from(JSON.stringify(filas)));
  const r = q('SELECT codigo, bonificacion FROM farmacias').all();
  assert.deepEqual([r.length, r[0].codigo, r[0].bonificacion], [2, '', 18]);
});
