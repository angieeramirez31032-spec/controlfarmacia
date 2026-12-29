export const $ = (s, r = document) => r.querySelector(s);
/** Crea elementos; el texto siempre entra como texto, nunca como HTML. */
export function h(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e[k] = v;
    else if (v === false || v == null) continue;
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...hijos.flat().filter((x) => x != null && x !== false));
  return e;
}
export const campo = (etq, el) => h('div', {}, h('label', {}, etq, el));
export const entrada = (name, type = 'text', extra = {}) => h('input', { name, type, ...extra });
export const lista = (name, pares, extra = {}) => h('select', { name, ...extra }, pares.map(([v, t]) => h('option', { value: v }, t)));
export const panel = (titulo, ...hijos) => h('section', {}, h('h2', {}, titulo), h('div', {}, hijos));
export const tabla = (cabeza, filas) => h('div', { className: 'scroll' }, h('table', {},
  h('thead', {}, h('tr', {}, cabeza.map((c) => h('th', {}, c)))),
  h('tbody', {}, filas.map((f) => h('tr', {}, f.map((c) => h('td', {}, c)))))));
export const plata = (n) => (n || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
export const demorar = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export function decir(texto, clase = 'av') { const m = $('#msg'); m.hidden = !texto; m.className = clase; m.textContent = texto || ''; if (texto) m.scrollIntoView({ block: 'nearest' }); }
export async function api(url, cuerpo, metodo) {
  const r = await fetch(url, cuerpo || metodo ? { method: metodo || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) } : {});
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'No se pudo completar.');
  return d;
}
export const archivoBase64 = (f) => new Promise((ok, no) => { const l = new FileReader(); l.onload = () => ok(l.result.split(',')[1]); l.onerror = no; l.readAsDataURL(f); });
