// Motor de reglas determinista. Se usa igual en el navegador (aviso) y en el servidor (decisión).
// Fuentes: Circular 05/2025, Instructivo IF-2025-86332228, Normas 2020 v5 en lo no modificado.
export const PLANES = {
  'Ambulatorio': { pct: 40, vad: /^AMBULATORIO/ },
  'Vacunas': { pct: 40, vad: /^VACUNAS/ },
  'Crónicos': { pct: 70, vad: /^CRONICOS/, requiere: 'Enrolamiento' },
  'PMI': { pct: 100, vad: /^PMI/, requiere: 'Enrolamiento' },
  'Diabetes': { pct: 100, vad: /^DIABETES/, requiere: 'Enrolamiento' },
  'Procreación Responsable': { pct: 100, vad: /^CONTRACEPTIVOS/, requiere: 'Enrolamiento' },
  'Oncológico': { pct: 100, vad: /^ONCOL/, requiere: 'Enrolamiento' },
  'Res. 3159/2019': { pct: 100, vad: /^RESOLUCI/, requiere: 'Enrolamiento' },
  'IVE': { pct: 100, vad: /^IVE/ },
  'Discapacidad': { pct: 100, requiere: 'Autorización (voucher)' },
  'CAE': { pct: 100, requiere: 'Autorización (voucher)' },
};

export const REQUISITOS = {
  afiliacion: 'Afiliación validada', obraSocial: 'Figura la obra social', generico: 'Prescripción por genérico',
  firmaMedico: 'Firma (y sello) del profesional', sinEnmiendas: 'Sin enmiendas o salvadas',
  firmaAfiliado: 'Firma, aclaración y DNI de quien retira', comprobante: 'Ticket fiscal / remito / OPF',
  troqueles: 'Troqueles (o medicamento trazado)', firmaFarmacia: 'Firma y sello del farmacéutico',
};

const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const redondear = (n) => Math.round(n * 100) / 100;

/** Posición (1 = envase más chico) que corresponde entregar. null = la norma no lo define. */
export function tamanoEsperado(cantidad, indicacion, unidadesIndicadas) {
  if (unidadesIndicadas) return null;           // manda la cantidad de unidades escrita
  if (indicacion !== 'grande') return 1;        // sin tamaño o "chico": el menor
  if (cantidad === 2 || cantidad === 3) return 2;
  if (cantidad > 4) return 2;                   // "el siguiente al más pequeño"
  return cantidad === 1 ? 1 : null;             // con 4 exactas la circular no dice nada
}

export function evaluar(r) {
  const errores = [], avisos = [];
  const E = (codigo, texto) => errores.push({ codigo, texto });
  const A = (codigo, texto) => avisos.push({ codigo, texto });
  const plan = PLANES[r.plan];
  if (!plan) A('PLAN', 'Elegí el plan.');
  if (!['manual', 'electronica'].includes(r.tipo)) A('TIPO', 'Indicá si la receta es manual o electrónica.');
  if (!r.fechaEmision || !r.fechaDispensa) A('FECHAS', 'Faltan fecha de emisión o de dispensa.');
  else {
    const d = dias(r.fechaEmision, r.fechaDispensa);
    if (Number.isNaN(d)) A('FECHAS', 'Fecha inválida.');
    else if (d < 0) E('VIGENCIA', 'Dispensada antes del inicio de vigencia.');
    else if (d > 30) E('VIGENCIA', `Receta vencida: ${d} días (máximo 30).`);
  }
  if (r.tipo === 'manual' && r.fechaDispensa >= '2027-01-01')
    E('MANUAL', 'Receta manual desde el 01/01/2027: solo contingencia documentada.');
  if (!r.nombre) A('NOMBRE', 'Falta apellido y nombre.');
  if (!/^\d{6,9}$/.test(String(r.dni ?? '').replace(/\./g, ''))) A('DNI', 'Falta o es inválido el DNI.');
  if (r.dniSalvado && r.tipo === 'electronica') E('DNI_SALVADO', 'El DNI no puede salvarse en receta electrónica.');

  const rens = r.renglones ?? [];
  if (!rens.length) A('RENGLONES', 'Cargá al menos un renglón.');
  if (rens.length > 2) E('RENGLONES', 'Más de 2 renglones.');
  let total = 0, cargo = 0, requiereTP = false;
  rens.forEach((x, i) => {
    const n = `Renglón ${i + 1}: `, env = Number(x.envases), rec = Number(x.recetados || 1), pvp = Number(x.pvp);
    if (!x.producto) A('PRODUCTO', n + 'falta el producto.');
    if (!(env > 0) || !(pvp > 0)) A('IMPORTE', n + 'faltan envases o PVP.');
    if (env > 2) E('ENVASES', n + 'más de 2 envases.');
    if (env > rec) E('ENVASES', n + 'se dispensó más de lo recetado.');
    if (env > 1 || x.tamano === 'grande') requiereTP = true;
    if (x.atbInyectable && Number(x.monodosis) > 6) E('ATB', n + 'más de 6 monodosis de antibiótico inyectable.');
    if (x.hospitalario) E('HOSPITALARIO', n + 'envase hospitalario.');
    if (x.presentaciones && x.posicion) {
      const esp = tamanoEsperado(Number(x.presentaciones), x.tamano, x.unidadesIndicadas);
      if (esp === null && !x.unidadesIndicadas) A('TAMANO', n + 'la norma no define el tamaño con 4 presentaciones: revisar.');
      else if (esp !== null && Number(x.posicion) > esp) E('TAMANO', n + 'se entregó un envase mayor al que corresponde.');
    }
    let pct = plan?.pct ?? 0;
    if (x.ventaLibre) { E('VENTA_LIBRE', n + 'venta libre, sin cobertura.'); pct = 0; }
    else if (plan?.vad) {
      const programas = x.programas ?? [];
      if (!programas.length) A('VADEMECUM', n + 'vinculá el producto con el vademécum (si no figura, debitá).');
      else if (!programas.some((p) => plan.vad.test(p))) {
        if (programas.some((p) => /^AMBULATORIO/.test(p))) { pct = 40; A('COBERTURA', n + `fuera del plan ${r.plan}: se calcula como ambulatorio 40 %. Confirmalo.`); }
        else { pct = 0; E('COBERTURA', n + `no figura en el vademécum del plan ${r.plan}.`); }
      }
    }
    if (x.leche && !r.autorizacion) E('LECHE', n + 'leche medicamentosa sin indicación médica y autorización.');
    const importe = (env || 0) * (pvp || 0);
    total += importe; cargo += importe * pct / 100;
  });
  // Las alertas de cobertura son de revisión: se resuelven marcando coberturaConfirmada.
  if (r.coberturaConfirmada) for (let i = avisos.length - 1; i >= 0; i--) if (['COBERTURA', 'TAMANO'].includes(avisos[i].codigo)) avisos.splice(i, 1);

  if (requiereTP) {
    if (r.leyendaTP === 'no') E('TP', 'Falta la leyenda «Tratamiento prolongado».');
    else if (r.leyendaTP !== 'si') A('TP', 'Verificá la leyenda «Tratamiento prolongado».');
  }
  if (plan?.requiere) {
    if (r.autorizacion === false) E('AUTORIZACION', `Sin ${plan.requiere.toLowerCase()} vigente.`);
    else if (r.autorizacion !== true) A('AUTORIZACION', `Verificar ${plan.requiere.toLowerCase()}.`);
  }
  for (const [k, texto] of Object.entries(REQUISITOS)) {
    const v = r.requisitos?.[k];
    if (v === 'no') E('REQUISITO', 'No cumple: ' + texto + '.');
    else if (v !== 'si' && v !== 'na') A('REQUISITO', 'Verificar: ' + texto + '.');
  }
  return { errores, avisos, total: redondear(total), cargo: redondear(cargo) };
}

/** Misma cuenta que la planilla: A debitar = A cargo - (Importe 100 % × bonificación). */
export function liquidarDebitos(filas, bonifPct) {
  const total100 = redondear(filas.reduce((t, f) => t + Number(f.importe100), 0));
  const cargo = redondear(filas.reduce((t, f) => t + Number(f.aCargo), 0));
  const bonificacion = redondear(total100 * bonifPct / 100);
  return { total100, cargo, bonificacion, aDebitar: redondear(cargo - bonificacion) };
}
