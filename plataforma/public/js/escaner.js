import { h, panel, api } from './util.js';
import { selectorCaja } from './comun.js';

export default async function (raiz, estado) {
  const qr = h('div'), bandeja = h('div', { className: 'g' });
  const c = await selectorCaja(estado, () => { qr.replaceChildren(); pintar(); });
  if (!c.actual()) return raiz.append(c.vacio);
  async function pintar() {
    const imgs = await api(`/api/cajas/${estado.caja}/imagenes`);
    bandeja.replaceChildren(...(imgs.length ? imgs.map((i) => h('figure', {},
      h('img', { src: '/api/imagenes/' + i.id, style: 'max-width:100%' }),
      h('figcaption', {}, `${i.tipo}${i.receta_id ? ' · receta asignada' : ''} · se borra ${new Date(i.vence).toLocaleString('es-AR')} `),
      h('button', { className: 'r', onclick: async () => { await api('/api/imagenes/' + i.id, null, 'DELETE'); pintar(); } }, 'Borrar'))) : [h('p', {}, 'Bandeja vacía.')]));
  }
  const generar = h('button', { onclick: async () => {
    const r = await api(`/api/cajas/${estado.caja}/qr`, {});
    qr.replaceChildren(h('img', { src: r.qr, alt: 'Código QR de captura' }), h('p', {}, `Escanealo con el celular. Vence en ${r.minutos} minutos.`), h('p', {}, h('a', { href: r.url, target: '_blank' }, r.url)));
  } }, 'Generar QR para el celular');
  raiz.append(panel('Sesión de captura', c.sel, h('div', { className: 'fila' }, generar), qr), panel('Bandeja de la PC', bandeja));
  estado.alEvento = (ev) => ev.tipo === 'imagen' && ev.caja === estado.caja && pintar();
  await pintar();
}
