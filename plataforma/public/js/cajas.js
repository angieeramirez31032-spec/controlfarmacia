import { h, campo, entrada, lista, panel, api, decir, demorar } from './util.js';
const ESTADOS = ['Pendiente', 'En control', 'Con débitos', 'Cerrada / Enviada'];

export default async function (raiz, estado) {
  const usuarios = await api('/api/usuarios');
  const aviso = h('div'), farm = lista('farmacia_id', [['', 'Buscá arriba']], { required: true });
  const buscar = entrada('buscar', 'search', { placeholder: 'Nombre, CUIT o código', oninput: demorar(async (e) => {
    const { filas } = await api('/api/farmacias?texto=' + encodeURIComponent(e.target.value));
    farm.replaceChildren(...(filas.length ? filas.slice(0, 30).map((f) => h('option', { value: f.id }, `${f.nombre} · ${f.cuit} · ${f.bonificacion ?? '?'} % · ${f.estado}`)) : [h('option', { value: '' }, 'Sin resultados')]));
  }) });
  const boton = h('button', {}, 'Ingresar caja');
  const chequear = demorar(async () => {
    const r = await api(`/api/cajas/chequeo?numero=${encodeURIComponent(form.numero.value)}&lotes=${encodeURIComponent(form.lotes.value)}`);
    boton.disabled = !!r.caja;
    aviso.replaceChildren(...[r.caja && h('div', { className: 'err' }, `BLOQUEADO: la caja ${r.caja.numero} ya fue ingresada el ${r.caja.fecha_ingreso} (${r.caja.auditor}).`),
      ...r.lotes.map((l) => h('div', { className: 'av' }, `Atención: el lote ${l.lote} ya figura en la caja ${l.caja}.`))].filter(Boolean));
  });
  const yo = lista('auditor_id', usuarios.map((u) => [u.id, u.nombre])); yo.value = estado.usuario.id;
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    try { await api('/api/cajas', Object.fromEntries(new FormData(form))); form.reset(); yo.value = estado.usuario.id; aviso.replaceChildren(); await pintar(); decir('Caja ingresada.', 'ok'); }
    catch (x) { decir(x.message, 'err'); }
  } },
    h('div', { className: 'g' },
      campo('N° de caja', entrada('numero', 'text', { required: true, oninput: chequear })),
      campo('N° de lote(s), separados por coma', entrada('lotes', 'text', { required: true, oninput: chequear })),
      campo('Buscar farmacia / CUIT', buscar), campo('Farmacia', farm),
      campo('Cantidad de recetas', entrada('cantidad', 'number', { min: 1, required: true })),
      campo('Fecha de ingreso', entrada('fecha_ingreso', 'date', { required: true, defaultValue: new Date().toLocaleDateString('sv') })),
      campo('Auditor asignado', yo), campo('Carátula', entrada('caratula'))),
    aviso, h('div', { className: 'fila' }, boton));

  const tablero = h('div');
  async function pintar() {
    const cajas = await api('/api/cajas');
    const personas = [...new Set(cajas.map((c) => c.auditor))];
    tablero.className = 'tablero';
    tablero.replaceChildren(...(personas.length ? personas.map((p) => h('div', {}, h('h3', {}, p),
      ESTADOS.flatMap((est) => cajas.filter((c) => c.auditor === p && c.estado === est)).map((c) => h('div', { className: 'tarj' },
        h('b', {}, `Caja ${c.numero} · ${c.estado}`), h('div', {}, c.farmacia), h('div', {}, `Lotes ${c.lotes.join(', ')} · ${c.controladas}/${c.cantidad} recetas · ${c.fecha_ingreso}`),
        c.estado !== 'Cerrada / Enviada' && h('div', { className: 'fila' },
          h('button', { onclick: () => { estado.caja = c.id; location.hash = 'escaner'; } }, 'Escanear'),
          h('button', { onclick: () => { estado.caja = c.id; location.hash = 'mesa'; } }, 'Controlar'),
          h('button', { className: 'y', onclick: async (e) => {
            if (!e.target.dataset.ok) { e.target.dataset.ok = 1; e.target.textContent = 'Confirmar (borra fotos)'; return; }
            await api(`/api/cajas/${c.id}/cerrar`, {}); pintar();
          } }, 'Cerrar / Enviada')))))) : [h('p', {}, 'Todavía no hay cajas.')]));
  }
  raiz.append(panel('Ingreso de caja', form), panel('Tablero por persona', tablero));
  estado.alEvento = (ev) => ev.tipo === 'cajas' && pintar();
  await pintar();
}
