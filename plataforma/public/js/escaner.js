import { h, panel, api, campo, lista, decir } from './util.js';
import { ACEPTA, prepararArchivo } from './subir.js';
import { selectorCaja } from './comun.js';

/** Foto en miniatura, o enlace si es PDF. */
export const vista = (i, extra = {}) => i.mime === 'application/pdf'
  ? h('a', { href: '/api/imagenes/' + i.id, target: '_blank', className: 'pdf' }, 'Abrir PDF')
  : h('img', { src: '/api/imagenes/' + i.id, style: 'max-width:100%', alt: i.tipo, ...extra });

export default async function (raiz, estado) {
  const qr = h('div'), bandeja = h('div', { className: 'g' });
  const c = await selectorCaja(estado, () => { qr.replaceChildren(); pintar(); });
  if (!c.actual()) return raiz.append(c.vacio);
  async function pintar() {
    const imgs = await api(`/api/cajas/${estado.caja}/imagenes`);
    bandeja.replaceChildren(...(imgs.length ? imgs.map((i) => h('figure', {},
      vista(i),
      h('figcaption', {}, `${i.tipo}${i.receta_id ? ' · receta asignada' : ''} · se borra ${new Date(i.vence).toLocaleString('es-AR')} `),
      h('button', { className: 'r', onclick: async () => { await api('/api/imagenes/' + i.id, null, 'DELETE'); pintar(); } }, 'Borrar'))) : [h('p', {}, 'Bandeja vacía.')]));
  }
  const tipo = lista('tipoAdjunto', [['receta', 'Receta'], ['ticket', 'Ticket / remito'], ['orden', 'Orden / autorización']]);
  const elegir = h('input', { id: 'adjuntar', type: 'file', multiple: true, accept: ACEPTA, onchange: async () => {
    const archivos = [...elegir.files], fallidos = [];
    for (const [n, f] of archivos.entries()) {
      decir(`Adjuntando ${n + 1} de ${archivos.length}…`);
      try { await api(`/api/cajas/${estado.caja}/imagenes`, { tipo: tipo.value, imagen: await prepararArchivo(f) }); }
      catch (e) { fallidos.push(e.message); }
    }
    elegir.value = ''; await pintar();
    decir(fallidos.length ? fallidos.join(' ') : `Adjuntados: ${archivos.length}.`, fallidos.length ? 'err' : 'ok');
  } });
  const generar = h('button', { onclick: async () => {
    const r = await api(`/api/cajas/${estado.caja}/qr`, {});
    qr.replaceChildren(h('img', { src: r.qr, alt: 'Código QR de captura' }), h('p', {}, `Escanealo con el celular. Vence en ${r.minutos} minutos.`), h('p', {}, h('a', { href: r.url, target: '_blank' }, r.url)));
  } }, 'Generar QR para el celular');
  raiz.append(panel('Caja activa', c.sel),
    panel('Adjuntar fotos o archivos desde este equipo', h('div', { className: 'g' }, campo('Qué es', tipo), campo('Fotos o PDF (podés elegir varios)', elegir))),
    panel('Escanear con el celular', generar, qr), panel('Bandeja de la PC', bandeja));
  estado.alEvento = (ev) => ev.tipo === 'imagen' && ev.caja === estado.caja && pintar();
  await pintar();
}
