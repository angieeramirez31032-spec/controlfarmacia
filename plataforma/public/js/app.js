import { $, h, campo, entrada, panel, api, decir } from './util.js';
import cajas from './cajas.js';
import * as lectura from './escaner.js';
import mesa from './mesa.js';
import vademecum from './vademecum.js';
import farmacias from './farmacias.js';
import envios from './envios.js';
import usuarios from './usuarios.js';

export const estado = { usuario: null, caja: null, destino: '', alEvento: null };
const VISTAS = { cajas: ['Cajas y lotes', cajas], escaner: ['Escáner', lectura.default], mesa: ['Mesa de control', mesa], vademecum: ['Vademécum', vademecum], farmacias: ['Farmacias', farmacias] };
// La demo suma la pestaña de planillas guardadas.
if (lectura.planillas) VISTAS.planillas = ['Planillas debitadas', lectura.planillas];

async function mostrar() {
  // Envíos y usuarios existen solo con servidor propio (la demo no los tiene).
  if (estado.envios) VISTAS.envios = ['Envíos', envios];
  if (estado.envios && estado.usuario.admin) VISTAS.usuarios = ['Usuarios', usuarios];
  const id = location.hash.slice(1) in VISTAS ? location.hash.slice(1) : 'cajas';
  $('#nav').replaceChildren(...Object.entries(VISTAS).map(([k, [t]]) => h('a', { href: '#' + k, className: k === id ? 'on' : '' }, t)));
  $('#titulo').textContent = VISTAS[id][0];
  $('#miga').replaceChildren(h('a', { href: '#cajas' }, 'Inicio'), ' > ' + VISTAS[id][0]);
  estado.alEvento = null; decir('');
  const raiz = h('div'); $('#vista').replaceChildren(raiz);
  try { await VISTAS[id][1](raiz, estado); } catch (e) { decir(e.message, 'err'); }
}

function registro(dominio) {
  const f = h('form', { className: 'g', onsubmit: async (e) => {
    e.preventDefault();
    try { await api('/api/registro', Object.fromEntries(new FormData(f))); f.reset(); decir('Revisá tu correo y abrí el enlace para enviar la solicitud.', 'ok'); }
    catch (x) { decir(x.message, 'err'); }
  } },
    campo('Nombre y apellido', entrada('nombre', 'text', { required: true, autocomplete: 'name' })),
    campo(`Correo @${dominio}`, entrada('correo', 'email', { required: true, pattern: `.+@${dominio.replaceAll('.', '\\.')}`, autocomplete: 'email' })),
    campo('Clave (8+)', entrada('clave', 'password', { required: true, minLength: 8, autocomplete: 'new-password' })),
    h('button', {}, 'Pedir acceso'));
  return panel('Registrarme', f);
}

function ingreso(primerUso, dominio) {
  const f = h('form', { className: 'g', onsubmit: async (e) => { e.preventDefault(); try { await api('/api/entrar', Object.fromEntries(new FormData(f))); arrancar(); } catch (x) { decir(x.message, 'err'); } } },
    campo(dominio ? `Correo @${dominio}` : 'Usuario', entrada('usuario', 'text', { required: true, autocomplete: 'username' })),
    primerUso && campo('Nombre y apellido', entrada('nombre')),
    campo('Clave (8+)', entrada('clave', 'password', { required: true, autocomplete: 'current-password' })),
    h('button', {}, primerUso ? 'Crear administrador' : 'Entrar'));
  $('#vista').replaceChildren(panel(primerUso ? 'Primer uso: crear administrador' : 'Ingresar', f));
}

async function arrancar() {
  const yo = await api('/api/yo');
  if (!yo.usuario) { ingreso(yo.primerUso, yo.dominio); if (yo.registro && !yo.primerUso) $('#vista').append(registro(yo.dominio)); return; }
  estado.envios = yo.envios;
  estado.usuario = yo.usuario; estado.destino = yo.planillaDestino; $('#quien').textContent = yo.usuario.nombre; decir('');
  new EventSource('/api/eventos').onmessage = (e) => estado.alEvento?.(JSON.parse(e.data));
  onhashchange = mostrar; mostrar();
}
arrancar();
