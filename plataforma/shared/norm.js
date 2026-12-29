// "  CJ- 00123 " y "cj-123" son la misma caja.
export const normalizarNumero = (s) =>
  String(s ?? '').toUpperCase().replace(/\s+/g, '').replace(/\d+/g, (d) => d.replace(/^0+(?=\d)/, ''));
export const soloDigitos = (s) => String(s ?? '').replace(/\D/g, '');
export const sinAcentos = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
