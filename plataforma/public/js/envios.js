/* Enviar planillas a otra persona y ver las recibidas. */
import { h, panel, campo, entrada, lista, tabla, api, decir, archivoBase64 } from './util.js';

const cuando = (ms) => new Date(ms).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const bajar = (p) => h('a', { className: 'btn', href: `/api/envios/${p.id}/archivo`, download: p.nombre }, 'Descargar');

export default async function (raiz, estado) {
  const personas = (await api('/api/usuarios')).filter((u) => u.id !== estado.usuario.id);
  const para = lista('para_id', [['', 'Elegí…'], ...personas.map((u) => [u.id, u.nombre])], { required: true });
  const archivo = entrada('archivo', 'file', { required: true, accept: '.xlsx' });
  const nota = entrada('nota', 'text', { maxLength: 500 });
  const boton = h('button', {}, 'Enviar planilla');
  const listas = h('div');
  const pintar = async () => {
    const { recibidas, enviadas } = await api('/api/envios');
    const armar = (titulo, filas, quien, estadoDe) => panel(titulo, filas.length
      ? tabla(['Planilla', quien, 'Fecha', 'Nota', 'Estado', ''], filas.map((p) => [p.nombre, p.persona, cuando(p.enviado), p.nota, estadoDe(p), bajar(p)]))
      : h('p', {}, 'Todavía no hay ninguna.'));
    listas.replaceChildren(
      armar('Planillas recibidas', recibidas, 'De', (p) => (p.visto ? 'Descargada' : 'Nueva')),
      armar('Planillas enviadas', enviadas, 'Para', (p) => (p.visto ? 'La descargó' : 'Sin abrir')));
  };
  const form = h('form', { className: 'g', onsubmit: async (e) => {
    e.preventDefault();
    const f = archivo.files[0];
    if (!f) return;
    boton.disabled = true;
    try {
      const r = await api('/api/envios', { para_id: para.value, nombre: f.name, base64: await archivoBase64(f), nota: nota.value });
      form.reset(); await pintar();
      decir(r.avisado ? 'Planilla enviada. Se le avisó por correo.' : 'Planilla enviada, pero no salió el aviso por correo.', r.avisado ? 'ok' : 'av');
    } catch (x) { decir(x.message, 'err'); }
    finally { boton.disabled = false; }
  } }, campo('Para', para), campo('Planilla (.xlsx)', archivo), campo('Nota (opcional)', nota), boton);
  raiz.append(panel('Enviar planilla', personas.length ? form : h('p', {}, 'Todavía no hay otra persona con acceso.')), listas);
  estado.alEvento = (ev) => ev.tipo === 'envio' && pintar();
  await pintar();
}
