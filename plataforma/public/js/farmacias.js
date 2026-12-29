import { h, campo, entrada, lista, panel, tabla, api, demorar } from './util.js';
import { importador } from './importador.js';

export default async function (raiz, estado) {
  const f = {
    texto: entrada('texto', 'search', { placeholder: 'CUIT o nombre' }), provincia: entrada('provincia', 'search'),
    estado: lista('estado', [['', 'Todos'], ['activa', 'Activa'], ['baja', 'Baja'], ['cambio', 'Cambio']]), bonif: entrada('bonif', 'number', { step: '0.5' }),
  };
  const res = h('div');
  async function buscar() {
    const d = await api('/api/farmacias?' + new URLSearchParams(Object.entries(f).map(([k, el]) => [k, el.value])));
    // Después de las columnas principales van las demás de la planilla importada.
    const extras = d.filas.map((x) => JSON.parse(x.extra || '{}')), otras = [...new Set(extras.flatMap(Object.keys))];
    res.replaceChildren(tabla(['Farmacia', 'CUIT', 'Provincia / Localidad', 'Estado', 'Bonif.', ...otras],
      d.filas.map((x, i) => [x.nombre, x.cuit, [x.provincia, x.localidad].filter(Boolean).join(' / '), x.estado, x.bonificacion == null ? 'sin dato' : x.bonificacion + ' %', ...otras.map((k) => extras[i][k] ?? '')])),
      h('p', {}, `${d.total} registros${d.total > 200 ? ' (se muestran 200)' : ''}.`));
  }
  for (const el of Object.values(f)) el.oninput = demorar(buscar);
  raiz.append(panel('Filtros', h('div', { className: 'g' }, campo('Buscar', f.texto), campo('Provincia / localidad', f.provincia), campo('Estado', f.estado), campo('Bonificación %', f.bonif))),
    panel('Farmacias y bonificaciones', res));
  if (estado.usuario.admin) raiz.append(panel('Importar listado', importador('farmacias', estado, buscar)));
  await buscar();
}
