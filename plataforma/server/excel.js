// Planilla de débitos. Si existe data/plantilla-debitos.xlsx (la original) la completa;
// si no, genera una hoja con las mismas celdas.
import ExcelJS from 'exceljs';
import { existsSync } from 'node:fs';
import { liquidarDebitos } from '../shared/reglas.js';

const PLANTILLA = (process.env.DATA_DIR || new URL('../data', import.meta.url).pathname) + '/plantilla-debitos.xlsx';
const texto = (s) => String(s ?? '');   // siempre como texto: nunca como fórmula

export async function planillaDebitos({ caja, lotes, debitos, controlo }) {
  const wb = new ExcelJS.Workbook();
  let ws;
  if (existsSync(PLANTILLA)) { await wb.xlsx.readFile(PLANTILLA); ws = wb.worksheets[0]; }
  else {
    ws = wb.addWorksheet('Hoja1');
    const poner = { C1: 'PLANILLA DE DÉBITOS', C2: 'OSFA', A3: 'PROVINCIA/LOCALIDAD', A4: 'COLEGIO/GRUPO', A5: 'CUIT', A6: 'FARMACIA',
      A7: 'CARATULA CIERRE', A8: 'Nº DE LOTE', A9: 'BONIFICACION', A10: 'PLAN', C10: 'CANTIDAD RECETAS', A12: 'Nº DNI', B12: 'FECHA DISPEN.',
      C12: 'DESCRIPCION DE ERROR', D12: 'IMPORTE 100%', E12: 'A CARGO OSFA', C24: 'TOTAL:', D26: 'BONIFICACION', D27: 'A DEBITAR',
      A29: 'OBSERVACIONES', D29: 'CANT.RECETAS DEBITADAS', A32: 'CONTROLADO POR:', A33: 'FECHA' };
    for (const [c, v] of Object.entries(poner)) { ws.getCell(c).value = v; ws.getCell(c).font = { bold: true }; }
    [22, 16, 70, 18, 18].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  }
  const BASE = 11;                                   // filas 13..23 de la plantilla
  const extra = Math.max(0, debitos.length - BASE);
  for (let i = 0; i < extra; i++) ws.insertRow(23, [], 'i');
  const fin = 23 + extra, fTot = 24 + extra, fBon = 26 + extra, fDeb = 27 + extra;

  ws.getCell('B3').value = texto([caja.provincia, caja.localidad].filter(Boolean).join(' / '));
  ws.getCell('B4').value = texto(caja.grupo);
  ws.getCell('B5').value = texto(caja.cuit);
  ws.getCell('B6').value = texto(caja.farmacia);
  ws.getCell('B7').value = texto(caja.caratula);
  ws.getCell('B8').value = texto(lotes.join(', '));
  ws.getCell('B9').value = (caja.bonificacion ?? 0) / 100; ws.getCell('B9').numFmt = '0.00%';
  ws.getCell('B10').value = texto([...new Set(debitos.map((d) => d.plan))].join(', '));
  ws.getCell('D10').value = caja.cantidad;
  debitos.forEach((d, i) => {
    const f = ws.getRow(13 + i);
    f.getCell(1).value = texto(d.dni);
    f.getCell(2).value = new Date(d.fecha_dispensa); f.getCell(2).numFmt = 'dd/mm/yyyy';
    f.getCell(3).value = texto(d.descripcion); f.getCell(3).alignment = { wrapText: true, vertical: 'top' };
    f.getCell(4).value = d.importe100; f.getCell(5).value = d.a_cargo;
    f.getCell(4).numFmt = f.getCell(5).numFmt = '"$" #,##0.00';
  });
  const t = liquidarDebitos(debitos.map((d) => ({ importe100: d.importe100, aCargo: d.a_cargo })), caja.bonificacion ?? 0);
  ws.getCell(`D${fTot}`).value = { formula: `SUM(D13:D${fin})`, result: t.total100 };
  ws.getCell(`E${fTot}`).value = { formula: `SUM(E13:E${fin})`, result: t.cargo };
  ws.getCell(`E${fBon}`).value = { formula: `D${fTot}*B9`, result: t.bonificacion };
  ws.getCell(`E${fDeb}`).value = { formula: `E${fTot}-E${fBon}`, result: t.aDebitar };
  ws.getCell(`E${29 + extra}`).value = debitos.length;
  ws.getCell(`B${32 + extra}`).value = texto(controlo);
  ws.getCell(`B${33 + extra}`).value = new Date().toLocaleDateString('es-AR');
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), totales: t };
}
