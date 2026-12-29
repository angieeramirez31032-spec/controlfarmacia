import { h, api, decir, archivoBase64, entrada, campo } from './util.js';
export function importador(que, estado, alTerminar) {
  if (!estado.usuario.admin) return h('p', {}, 'La importación la hace un administrador.');
  const archivo = entrada('archivo', 'file', { accept: '.csv,.xlsx,.json' });
  const vigencia = que === 'vademecum' && entrada('vigencia', 'date', { defaultValue: new Date().toLocaleDateString('sv') });
  return h('div', { className: 'g' }, campo('Archivo (.csv, .xlsx, .json)', archivo), vigencia && campo('Vigente desde', vigencia),
    h('button', { onclick: async () => {
      const f = archivo.files[0]; if (!f) return decir('Elegí un archivo.');
      try { const r = await api('/api/importar/' + que, { nombre: f.name, base64: await archivoBase64(f), vigencia: vigencia?.value }); await alTerminar(); decir(`Importados: ${r.importados}.`, 'ok'); }
      catch (e) { decir(e.message, 'err'); }
    } }, 'Importar'));
}
