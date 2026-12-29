import { $, h, campo, entrada, panel, api, decir } from './util.js';
import cajas from './cajas.js';
import * as lectura from './escaner.js';
import mesa from './mesa.js';
import vademecum from './vademecum.js';
import farmacias from './farmacias.js';

export const estado = { usuario: null, caja: null, destino: '', alEvento: null };
const VISTAS = { cajas: ['Cajas y lotes', cajas], escaner: ['Escáner', lectura.default], mesa: ['Mesa de control', mesa], vademecum: ['Vademécum', vademecum], farmacias: ['Farmacias', farmacias] };
// La demo suma las pestañas de Alfa Beta y de planillas guardadas.
if (lectura.alfabeta) VISTAS.alfabeta = ['Alfa Beta', lectura.alfabeta];
if (lectura.planillas) VISTAS.planillas = ['Planillas debitadas', lectura.planillas];

async function mostrar() {
  const id = location.hash.slice(1) in VISTAS ? location.hash.slice(1) : 'cajas';
  $('#nav').replaceChildren(...Object.entries(VISTAS).map(([k, [t]]) => h('a', { href: '#' + k, className: k === id ? 'on' : '' }, t)));
  $('#titulo').textContent = VISTAS[id][0];
  $('#miga').replaceChildren(h('a', { href: '#cajas' }, 'Inicio'), ' > ' + VISTAS[id][0]);
  estado.alEvento = null; decir('');
  const raiz = h('div'); $('#vista').replaceChildren(raiz);
  try { await VISTAS[id][1](raiz, estado); } catch (e) { decir(e.message, 'err'); }
}

function ingreso(primerUso) {
  const f = h('form', { className: 'g', onsubmit: async (e) => { e.preventDefault(); try { await api('/api/entrar', Object.fromEntries(new FormData(f))); arrancar(); } catch (x) { decir(x.message, 'err'); } } },
    campo('Usuario', entrada('usuario', 'text', { required: true, autocomplete: 'username' })),
    primerUso && campo('Nombre y apellido', entrada('nombre')),
    campo('Clave (8+)', entrada('clave', 'password', { required: true, autocomplete: 'current-password' })),
    h('button', {}, primerUso ? 'Crear administrador' : 'Entrar'));
  $('#vista').replaceChildren(panel(primerUso ? 'Primer uso: crear administrador' : 'Ingresar', f));
}

async function arrancar() {
  const yo = await api('/api/yo');
  if (!yo.usuario) return ingreso(yo.primerUso);
  estado.usuario = yo.usuario; estado.destino = yo.planillaDestino; $('#quien').textContent = yo.usuario.nombre; decir('');
  new EventSource('/api/eventos').onmessage = (e) => estado.alEvento?.(JSON.parse(e.data));
  onhashchange = mostrar; mostrar();
}
arrancar();
