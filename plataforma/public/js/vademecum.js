import { h, campo, entrada, lista, panel, tabla, api, demorar } from './util.js';
import { importador } from './importador.js';
import { PLANES } from '/shared/reglas.js';

const requiere = (programa) => Object.values(PLANES).find((p) => p.vad?.test(programa))?.requiere || 'No';

export default async function (raiz, estado) {
  const q = entrada('texto', 'search', { placeholder: 'IFA, marca, presentación o troquel' }), prog = lista('programa', [['', 'Todos']]), res = h('div');
  async function buscar() {
    const d = await api(`/api/vademecum?texto=${encodeURIComponent(q.value)}&programa=${encodeURIComponent(prog.value)}`);
    if (prog.options.length === 1) prog.append(...d.programas.map((p) => h('option', { value: p }, p)));
    res.replaceChildren(tabla(['IFA', 'Marca', 'Presentación', 'Programa', 'Cobertura', 'Requiere', 'Vigente desde'],
      d.filas.map((f) => [f.ifa, f.marca, f.presentacion, f.programa, f.cobertura != null ? f.cobertura + ' %' : '', requiere(f.programa), f.vigente_desde || ''])), h('p', {}, `${d.filas.length} resultados (máximo 100).`));
  }
  q.oninput = demorar(buscar, 150); prog.onchange = buscar;
  raiz.append(panel('Búsqueda', h('div', { className: 'g' }, campo('Texto', q), campo('Programa', prog))), panel('Vademécum', res));
  if (estado.usuario.admin) raiz.append(panel('Actualizar (reemplaza el vademécum completo)', importador('vademecum', estado, buscar)));
  await buscar();
}
