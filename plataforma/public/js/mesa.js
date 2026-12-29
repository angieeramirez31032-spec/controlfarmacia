import { h, campo, entrada, lista, panel, tabla, api, decir, plata, demorar } from './util.js';
import { selectorCaja } from './comun.js';
import { vista } from './escaner.js';
import { evaluar, PLANES, REQUISITOS, liquidarDebitos } from '/shared/reglas.js';

const SINO = [['', 'Sin verificar'], ['si', 'Sí'], ['no', 'No'], ['na', 'No aplica']];
// Ejemplo ficticio para probar la revisión por confianza. El lector real se conecta acá (ver README).
const EJEMPLO = { tipo: ['manual', 0.97], fechaEmision: ['2026-11-20', 0.62], fechaDispensa: ['2026-12-28', 0.99], nombre: ['PRUEBA, PERSONA', 0.55], dni: ['11111111', 0.7] };

export default async function (raiz, estado) {
  const c = await selectorCaja(estado, () => { location.hash = 'mesa'; dispatchEvent(new HashChangeEvent('hashchange')); });
  const caja = c.actual();
  if (!caja) return raiz.append(c.vacio);
  let extraccion = null; const confirmados = new Set(), marcadas = new Set();

  /* fotos */
  const fotos = h('div', { className: 'fotos' });
  async function pintarFotos() {
    const imgs = (await api(`/api/cajas/${caja.id}/imagenes`)).filter((i) => !i.receta_id);
    fotos.replaceChildren(...(imgs.length ? imgs.map((i) => h('div', {},
      h('label', {}, h('input', { type: 'checkbox', checked: marcadas.has(i.id), onchange: (e) => e.target.checked ? marcadas.add(i.id) : marcadas.delete(i.id) }), ` Es de esta receta (${i.tipo})`),
      vista(i, { onclick: (e) => e.target.classList.toggle('zoom') }))) : [h('p', {}, 'Sin adjuntos. Cargalos desde Escáner.')]));
  }

  /* campos */
  const controles = {
    tipo: ['Tipo de receta', lista('tipo', [['', '—'], ['manual', 'Manual'], ['electronica', 'Electrónica']])],
    plan: ['Plan', lista('plan', Object.entries(PLANES).map(([p, v]) => [p, `${p} · ${v.pct} %`]))],
    fechaEmision: ['Fecha emisión / vigencia', entrada('fechaEmision', 'date')], fechaDispensa: ['Fecha de dispensa', entrada('fechaDispensa', 'date')],
    nombre: ['Apellido y nombre', entrada('nombre')], dni: ['DNI', entrada('dni')], lote: ['Lote', lista('lote', caja.lotes.map((l) => [l, l]))],
    dniSalvado: ['DNI salvado por farmacéutico', lista('dniSalvado', [['', 'No'], ['si', 'Sí']])],
    leyendaTP: ['Leyenda «Tratamiento prolongado»', lista('leyendaTP', SINO.slice(0, 3))],
    autorizacion: ['Enrolamiento / autorización vigente', lista('autorizacion', SINO.slice(0, 3))],
  };
  const cajitas = {};
  const conf = h('div', { className: 'g' }, Object.entries(controles).map(([k, [etq, el]]) => (cajitas[k] = campo(etq, el))));
  const reqs = Object.fromEntries(Object.entries(REQUISITOS).map(([k, t]) => [k, lista('req_' + k, SINO)]));
  const cobertura = h('input', { type: 'checkbox', name: 'coberturaConfirmada' });
  const renglones = h('div'), filas = [];

  function renglon() {
    const f = {
      producto: entrada('producto'), recetados: entrada('recetados', 'number', { defaultValue: 1 }), envases: entrada('envases', 'number', { defaultValue: 1 }),
      pvp: entrada('pvp', 'number', { step: '0.01' }), tamano: lista('tamano', [['', 'No indica'], ['grande', 'Grande'], ['chico', 'Chico']]),
      presentaciones: entrada('presentaciones', 'number'), posicion: entrada('posicion', 'number'), unidadesIndicadas: lista('u', [['', 'No'], ['si', 'Sí']]),
      atbInyectable: lista('atb', [['', 'No'], ['si', 'Sí']]), monodosis: entrada('monodosis', 'number'),
      leche: lista('leche', [['', 'No'], ['si', 'Sí']]), ventaLibre: lista('vl', [['', 'No'], ['si', 'Sí']]), hospitalario: lista('hosp', [['', 'No'], ['si', 'Sí']]),
    };
    const r = { f, troquel: '', programas: [] }, res = lista('vad', [['', 'Buscá por troquel, marca o droga']]), hallados = [];
    const busca = entrada('b', 'search', { oninput: demorar(async (e) => {
      if (e.target.value.length < 3) return;
      const d = await api('/api/vademecum?texto=' + encodeURIComponent(e.target.value));
      hallados.length = 0; hallados.push(...d.filas);
      res.replaceChildren(h('option', { value: '' }, `Elegí (${d.filas.length})`), ...d.filas.map((p, i) => h('option', { value: i }, `${p.marca} (${p.ifa}) ${p.presentacion} · ${p.programa}`)));
    }) });
    res.onchange = () => {
      const p = hallados[res.value]; r.troquel = p?.troquel || '';
      r.programas = p ? [...new Set(hallados.filter((x) => x.troquel === p.troquel).map((x) => x.programa))] : [];
      if (p) f.producto.value = `${p.marca} (${p.ifa}) ${p.presentacion}`;
      calcular();
    };
    const ET = { producto: 'Producto', recetados: 'Envases recetados', envases: 'Envases dispensados', pvp: 'PVP unitario $', tamano: 'Tamaño indicado', presentaciones: 'Cant. de presentaciones', posicion: 'Entregada (1 = menor)', unidadesIndicadas: '¿Indica unidades?', atbInyectable: 'ATB inyectable', monodosis: 'Monodosis', leche: 'Leche medicamentosa', ventaLibre: 'Venta libre', hospitalario: 'Envase hospitalario' };
    const div = h('div', { className: 'ren' }, h('div', { className: 'g' }, campo('Vademécum', busca), campo('Resultado', res), Object.entries(f).map(([k, el]) => campo(ET[k], el))),
      h('button', { type: 'button', className: 'r', onclick: () => { filas.splice(filas.indexOf(r), 1); div.remove(); calcular(); } }, 'Quitar renglón'));
    filas.push(r); renglones.append(div);
  }

  const leer = () => {
    const d = Object.fromEntries(Object.entries(controles).map(([k, [, el]]) => [k, el.value]));
    d.dniSalvado = d.dniSalvado === 'si'; d.autorizacion = d.autorizacion === 'si' ? true : d.autorizacion === 'no' ? false : null;
    d.coberturaConfirmada = cobertura.checked;
    d.requisitos = Object.fromEntries(Object.entries(reqs).map(([k, el]) => [k, el.value]));
    d.renglones = filas.map((r) => {
      const x = Object.fromEntries(Object.entries(r.f).map(([k, el]) => [k, el.value]));
      for (const k of ['unidadesIndicadas', 'atbInyectable', 'leche', 'ventaLibre', 'hospitalario']) x[k] = x[k] === 'si';
      return { ...x, troquel: r.troquel, programas: r.programas };
    });
    return d;
  };
  const salida = h('div'), motivo = h('textarea', { placeholder: 'Observaciones (se suman a la descripción del error)' });
  const aprobar = h('button', { type: 'button', onclick: () => guardar('Aprobada') }, 'Aprobar');
  function calcular() {
    const ev = evaluar(leer());
    const sinConfirmar = Object.entries(extraccion || {}).filter(([k, v]) => v.confianza < 0.85 && !confirmados.has(k));
    aprobar.disabled = !!(ev.errores.length || ev.avisos.length || sinConfirmar.length);
    salida.replaceChildren(...ev.errores.map((e) => h('div', { className: 'err' }, 'DÉBITO · ' + e.texto)),
      ...sinConfirmar.map(([k]) => h('div', { className: 'av' }, 'CONFIRMAR A MANO · ' + controles[k][0])),
      ...ev.avisos.map((a) => h('div', { className: 'av' }, 'REVISAR · ' + a.texto)),
      !ev.errores.length && !ev.avisos.length && !sinConfirmar.length && h('div', { className: 'ok' }, 'Sin observaciones.') || '',
      h('p', {}, h('b', {}, `Importe 100 %: ${plata(ev.total)} · A cargo: ${plata(ev.cargo)}`)));
  }
  async function guardar(est) {
    try {
      await api(`/api/cajas/${caja.id}/recetas`, { datos: leer(), estado: est, motivo: motivo.value, imagenes: [...marcadas], extraccion, confirmados: [...confirmados] });
      dispatchEvent(new HashChangeEvent('hashchange'));
    } catch (e) { decir(e.message, 'err'); }
  }
  const demo = h('button', { type: 'button', className: 'y', onclick: () => {
    extraccion = {}; confirmados.clear();
    for (const [k, [valor, confianza]] of Object.entries(EJEMPLO)) {
      extraccion[k] = { valor, confianza }; controles[k][1].value = valor;
      const caj = cajitas[k], baja = confianza < 0.85; caj.classList.toggle('baja', baja);
      caj.querySelector('.conf')?.parentNode.remove();
      caj.append(h('div', {}, h('span', { className: 'conf' }, `Confianza ${Math.round(confianza * 100)} % `),
        baja && h('button', { type: 'button', onclick: (e) => { confirmados.add(k); caj.classList.remove('baja'); e.target.textContent = 'Confirmado'; calcular(); } }, 'Confirmar')));
    }
    calcular();
  } }, 'Cargar ejemplo de extracción (ficticio)');

  const form = h('form', { oninput: calcular, onsubmit: (e) => e.preventDefault() }, demo, conf, h('h3', {}, 'Renglones'), renglones,
    h('button', { type: 'button', onclick: () => { renglon(); calcular(); } }, '+ Renglón'),
    h('h3', {}, 'Requisitos (confirmación humana)'), h('div', { className: 'g' }, Object.entries(reqs).map(([k, el]) => campo(REQUISITOS[k], el))),
    h('label', {}, cobertura, ' Revisé las advertencias de cobertura y tamaño'), salida, motivo,
    h('div', { className: 'fila' }, aprobar, h('button', { type: 'button', className: 'r', onclick: () => guardar('Debitada') }, 'Debitar')));

  /* bandeja */
  const { recetas, debitos } = await api(`/api/cajas/${caja.id}/recetas`);
  const t = liquidarDebitos(debitos.map((d) => ({ importe100: d.importe100, aCargo: d.a_cargo })), caja.bonificacion ?? 0);
  const correo = h('div');
  const bandeja = panel('Bandeja de débitos',
    tabla(['N° DNI', 'Fecha dispen.', 'Descripción de error', 'Importe 100 %', 'A cargo OSFA'], debitos.map((d) => [d.dni, d.fecha_dispensa, d.descripcion, plata(d.importe100), plata(d.a_cargo)])),
    h('p', {}, `Bonificación ${caja.bonificacion ?? 'sin cargar'} %: ${plata(t.bonificacion)} · A debitar: ${plata(t.aDebitar)} · Recetas debitadas: ${debitos.length}`),
    debitos.length > 0 && h('div', { className: 'fila' },
      h('a', { className: 'btn', href: `/api/cajas/${caja.id}/planilla` }, 'Descargar .xlsx'),
      h('a', { className: 'btn', href: `/api/cajas/${caja.id}/borrador` }, 'Borrador de correo con adjunto (.eml)'),
      h('button', { type: 'button', onclick: async () => { const r = await api(`/api/cajas/${caja.id}/resumen`); correo.replaceChildren(h('textarea', { rows: 12, value: `Para: ${estado.destino}\nAsunto: ${r.asunto}\n\n${r.cuerpo}` })); } }, 'Ver texto del correo')),
    correo);
  const hechas = panel(`Recetas controladas (${recetas.length}/${caja.cantidad})`, tabla(['DNI', 'Dispensa', 'Estado', 'Confirmó', ''],
    recetas.map((r) => [r.datos.dni, r.datos.fechaDispensa, r.estado, r.confirmo, h('button', { className: 'r', onclick: async (e) => {
      if (!e.target.dataset.ok) { e.target.dataset.ok = 1; e.target.textContent = 'Confirmar'; return; }
      await api('/api/recetas/' + r.id, null, 'DELETE'); dispatchEvent(new HashChangeEvent('hashchange'));
    } }, 'Eliminar')])));

  raiz.append(panel('Caja activa', c.sel), h('div', { className: 'mesa' }, panel('Fotos', fotos), panel('Datos y reglas', form)), bandeja, hechas);
  renglon(); calcular();
  estado.alEvento = (ev) => ev.tipo === 'imagen' && ev.caja === caja.id && pintarFotos();
  await pintarFotos();
}
