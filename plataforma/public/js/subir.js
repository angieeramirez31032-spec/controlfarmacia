// Prepara un archivo para enviarlo: las fotos se achican (y pierden los metadatos); los PDF van como están.
export const ACEPTA = 'image/*,application/pdf';
export async function prepararArchivo(f) {
  if (f.type === 'application/pdf') {
    if (f.size > 8 * 1024 * 1024) throw new Error(`${f.name}: el PDF supera los 8 MB.`);
    return new Promise((ok, no) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = no; l.readAsDataURL(f); });
  }
  let img;
  try { img = await createImageBitmap(f, { imageOrientation: 'from-image' }); }
  catch { throw new Error(`${f.name}: solo se pueden adjuntar fotos o PDF.`); }
  const k = Math.min(1, 2000 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = img.width * k; c.height = img.height * k;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}
