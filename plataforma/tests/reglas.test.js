import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluar, liquidarDebitos, tamanoEsperado, REQUISITOS } from '../shared/reglas.js';
import { normalizarNumero } from '../shared/norm.js';

const base = () => ({ tipo: 'electronica', plan: 'Ambulatorio', fechaEmision: '2026-12-01', fechaDispensa: '2026-12-31', nombre: 'PRUEBA', dni: '11111111',
  requisitos: Object.fromEntries(Object.keys(REQUISITOS).map((k) => [k, 'si'])),
  renglones: [{ producto: 'X', envases: 1, recetados: 1, pvp: 1000, programas: ['AMBULATORIO UNIFICADO'] }] });
const codigos = (r) => evaluar(r).errores.map((e) => e.codigo);

test('receta correcta al día 30', () => { const e = evaluar(base()); assert.deepEqual([e.errores, e.avisos, e.cargo], [[], [], 400]); });
test('vence al día 31', () => assert.deepEqual(codigos({ ...base(), fechaDispensa: '2027-01-01' }), ['VIGENCIA']));
test('manual desde 2027', () => assert.ok(codigos({ ...base(), tipo: 'manual', fechaEmision: '2026-12-20', fechaDispensa: '2027-01-02' }).includes('MANUAL')));
test('topes de renglones y envases', () => {
  const r = base(); r.renglones = [1, 2, 3].map(() => ({ ...r.renglones[0], envases: 3, recetados: 3 })); r.leyendaTP = 'si';
  assert.ok(codigos(r).includes('RENGLONES') && codigos(r).includes('ENVASES'));
});
test('tratamiento prolongado', () => { const r = base(); Object.assign(r.renglones[0], { envases: 2, recetados: 2 }); r.leyendaTP = 'no'; assert.deepEqual(codigos(r), ['TP']); });
test('antibiótico inyectable', () => { const r = base(); Object.assign(r.renglones[0], { atbInyectable: true, monodosis: 7 }); assert.deepEqual(codigos(r), ['ATB']); });
test('DNI salvado en electrónica', () => assert.deepEqual(codigos({ ...base(), dniSalvado: true }), ['DNI_SALVADO']));
test('venta libre no suma a cargo', () => { const r = base(); r.renglones[0].ventaLibre = true; assert.equal(evaluar(r).cargo, 0); });
test('escala de tamaños', () => assert.deepEqual([2, 3, 4, 5].map((n) => tamanoEsperado(n, 'grande')), [2, 2, null, 2]));
test('planilla', () => assert.equal(liquidarDebitos([{ importe100: 10000, aCargo: 4000 }], 20).aDebitar, 2000));
test('normaliza cajas', () => assert.equal(normalizarNumero('  cj - 00123 '), normalizarNumero('CJ-123')));
