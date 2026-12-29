import { $, api, decir } from './util.js';
import { prepararArchivo } from './subir.js';
const t = location.hash.slice(1), lienzo = $('#lienzo'), g = lienzo.getContext('2d');
let img = null, corte = null, desde = null;

api('/api/captura/' + t).then((r) => ($('#quien').textContent = 'Caja ' + r.caja)).catch((e) => decir(e.message, 'err'));

function dibujar() {
  g.drawImage(img, 0, 0, lienzo.width, lienzo.height);
  if (corte) { g.strokeStyle = '#c62828'; g.lineWidth = 6; g.strokeRect(...corte); }
}
$('#foto').onchange = async (e) => {
  if (!e.target.files[0]) return;
  img = await createImageBitmap(e.target.files[0], { imageOrientation: 'from-image' });
  const k = Math.min(1, 2000 / Math.max(img.width, img.height));   // achica y de paso quita metadatos
  lienzo.width = img.width * k; lienzo.height = img.height * k; corte = null; dibujar(); $('#enviar').disabled = false;
};
const punto = (e) => { const r = lienzo.getBoundingClientRect(); return [(e.clientX - r.left) * lienzo.width / r.width, (e.clientY - r.top) * lienzo.height / r.height]; };
lienzo.onpointerdown = (e) => { if (img) { desde = punto(e); lienzo.setPointerCapture(e.pointerId); } };
lienzo.onpointermove = (e) => { if (!desde) return; const [x, y] = punto(e); corte = [Math.min(x, desde[0]), Math.min(y, desde[1]), Math.abs(x - desde[0]), Math.abs(y - desde[1])]; dibujar(); };
lienzo.onpointerup = () => { desde = null; if (corte && (corte[2] < 40 || corte[3] < 40)) { corte = null; dibujar(); } };
$('#sin').onclick = () => { corte = null; if (img) dibujar(); };
$('#enviar').onclick = async () => {
  const [x, y, w, alto] = corte || [0, 0, lienzo.width, lienzo.height];
  const out = document.createElement('canvas'); out.width = w; out.height = alto;
  const marco = corte; corte = null; dibujar();                     // sin el recuadro rojo
  out.getContext('2d').drawImage(lienzo, x, y, w, alto, 0, 0, w, alto);
  $('#enviar').disabled = true;
  try {
    await api('/api/captura/' + t, { tipo: $('#tipo').value, imagen: out.toDataURL('image/jpeg', 0.85) });
    decir('Enviada a la PC.', 'ok'); img = null; lienzo.width = 0; $('#foto').value = '';
  } catch (e) { corte = marco; dibujar(); $('#enviar').disabled = false; decir(e.message, 'err'); }
};

// Adjuntar desde la galería o los archivos del celular (sin recorte).
$('#archivos').onchange = async (e) => {
  const lista = [...e.target.files], fallidos = [];
  for (const [n, f] of lista.entries()) {
    decir(`Enviando ${n + 1} de ${lista.length}…`, 'av');
    try { await api('/api/captura/' + t, { tipo: $('#tipo').value, imagen: await prepararArchivo(f) }); }
    catch (x) { fallidos.push(x.message); }
  }
  e.target.value = '';
  decir(fallidos.length ? fallidos.join(' ') : `Enviados a la PC: ${lista.length}.`, fallidos.length ? 'err' : 'ok');
};
