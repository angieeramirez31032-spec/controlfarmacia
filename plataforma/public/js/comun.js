import { h, lista, api } from './util.js';
/** Selector de la caja activa, compartido por Escáner y Mesa. */
export async function selectorCaja(estado, alCambiar) {
  const cajas = (await api('/api/cajas')).filter((c) => c.estado !== 'Cerrada / Enviada');
  if (!cajas.some((c) => c.id === estado.caja)) estado.caja = cajas[0]?.id ?? null;
  const sel = lista('caja', cajas.map((c) => [c.id, `Caja ${c.numero} · ${c.farmacia} · lotes ${c.lotes.join(', ')}`]));
  sel.value = estado.caja ?? '';
  sel.onchange = () => { estado.caja = Number(sel.value); alCambiar(); };
  return { sel, cajas, actual: () => cajas.find((c) => c.id === estado.caja), vacio: h('p', {}, 'Primero ingresá una caja.') };
}
