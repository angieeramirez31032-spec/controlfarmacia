/* Solicitudes de acceso: solo el administrador. */
import { h, panel, tabla, api, decir } from './util.js';

export default async function (raiz) {
  const caja = h('div');
  const resolver = (s, que) => async () => {
    try {
      const r = await api(`/api/solicitudes/${s.id}/${que}`, {});
      await pintar();
      decir(`${s.nombre}: ${que === 'aprobar' ? 'aprobada' : 'rechazada'}.${r.avisado ? '' : ' No salió el aviso por correo.'}`, 'ok');
    } catch (e) { decir(e.message, 'err'); }
  };
  const pintar = async () => {
    const filas = await api('/api/solicitudes');
    caja.replaceChildren(filas.length
      ? tabla(['Nombre', 'Correo', ''], filas.map((s) => [s.nombre, s.correo,
        h('span', {}, h('button', { onclick: resolver(s, 'aprobar') }, 'Aprobar'), ' ', h('button', { className: 'r', onclick: resolver(s, 'rechazar') }, 'Rechazar'))]))
      : h('p', {}, 'No hay solicitudes pendientes.'));
  };
  raiz.append(panel('Solicitudes de acceso', caja));
  await pintar();
}
