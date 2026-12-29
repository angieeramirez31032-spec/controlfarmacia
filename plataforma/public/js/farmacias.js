import { h, campo, entrada, lista, panel, tabla, api, demorar } from './util.js';
import { importador } from './importador.js';

export default async function (raiz, estado) {
  const f = {
    texto: entrada('texto', 'search', { placeholder: 'CUIT, código o nombre' }), provincia: entrada('provincia', 'search'),
    estado: lista('estado', [['', 'Todos'], ['activa', 'Activa'], ['baja', 'Baja'], ['cambio', 'Cambio']]), bonif: entrada('bonif', 'number', { step: '0.5' }),
  };
  const res = h('div');
  async function buscar() {
    const d = await api('/api/farmacias?' + new URLSearchParams(Object.entries(f).map(([k, el]) => [k, el.value])));
    res.replaceChildren(tabla(['Código', 'Farmacia', 'CUIT', 'Provincia / Localidad', 'Estado', 'Bonif.', 'Fuente'],
      d.filas.map((x) => [x.codigo && `${x.codigo}/${x.sucursal}`, x.nombre, x.cuit, [x.provincia, x.localidad].filter(Boolean).join(' / '), x.estado, x.bonificacion == null ? 'sin dato' : x.bonificacion + ' %', x.fuente])),
      h('p', {}, `${d.total} registros${d.total > 200 ? ' (se muestran 200)' : ''}.`));
  }
  for (const el of Object.values(f)) el.oninput = demorar(buscar);
  raiz.append(panel('Filtros', h('div', { className: 'g' }, campo('Buscar', f.texto), campo('Provincia / localidad', f.provincia), campo('Estado', f.estado), campo('Bonificación %', f.bonif))),
    panel('Farmacias y bonificaciones', res), panel('Importar listado', importador('farmacias', estado, buscar)));
  await buscar();
}
