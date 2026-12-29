/* Mesa de control de la demo: cada persona anota qué número de caja controló. */
import { h, panel, campo, entrada, tabla, decir } from '../public/js/util.js';

let registros = [], db = null, redibujar = () => {};
const conectar = () => (conectar.p ||= (async () => {
  db = await (window.claude?.use ? window.claude.use('db').catch(() => null) : null);
  db?.collection('controles').onSnapshot((snap) => {
    registros = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.t - a.t); redibujar();
  }, () => decir('No se pudieron traer las cajas controladas.', 'err'));
})());
const cuando = (ms) => new Date(ms).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default async function (raiz) {
  const lista = h('div');
  const nombre = entrada('nombre', 'text', { required: true, autocomplete: 'name' });
  const caja = entrada('caja', 'text', { required: true, inputMode: 'numeric' });
  const boton = h('button', {}, 'Registrar');
  const pintar = () => {
    const quitar = (r) => {
      const b = h('button', { type: 'button', className: 'r', onclick: async () => {
        if (b.textContent === 'Quitar') { b.textContent = 'Tocá de nuevo para quitarla'; return setTimeout(() => (b.textContent = 'Quitar'), 4000); }
        try { if (db) await db.doc('controles/' + r.id).delete(); registros = registros.filter((x) => x.id !== r.id); pintar(); }
        catch { decir('No se pudo quitar.', 'err'); }
      } }, 'Quitar');
      return b;
    };
    lista.replaceChildren(registros.length
      ? tabla(['Nº de caja', 'Controló', 'Fecha', ''], registros.map((r) => [r.caja, r.nombre, cuando(r.t), quitar(r)]))
      : h('p', {}, 'Todavía no se registró ninguna caja.'));
  };
  const form = h('form', { className: 'g', onsubmit: async (e) => {
    e.preventDefault();
    const datos = { nombre: nombre.value.trim(), caja: caja.value.trim(), t: Date.now() };
    if (!datos.nombre || !datos.caja) return decir('Completá tu nombre y el número de caja.', 'av');
    const previa = registros.find((r) => r.caja.toLowerCase() === datos.caja.toLowerCase());
    const id = crypto.randomUUID();
    boton.disabled = true;
    try {
      if (db) await db.doc('controles/' + id).set(datos);
      if (!registros.some((r) => r.id === id)) registros.unshift({ id, ...datos });
      caja.value = ''; pintar();
      decir(previa ? `Caja ${datos.caja} registrada. Ojo: ya la había anotado ${previa.nombre} el ${cuando(previa.t)}.` : `Caja ${datos.caja} registrada.`, previa ? 'av' : 'ok');
    } catch { decir('No se pudo registrar. Probá de nuevo.', 'err'); }
    finally { boton.disabled = false; }
  } }, campo('Nombre', nombre), campo('Nº de caja', caja), boton);
  raiz.append(panel('Registrar caja controlada', form), panel('Cajas controladas', lista));
  redibujar = pintar; pintar();
  await conectar(); pintar();
}
