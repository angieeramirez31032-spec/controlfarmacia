import nodemailer from 'nodemailer';

const { SMTP_HOST, SMTP_PORT = 587, SMTP_USER, SMTP_PASS, SMTP_FROM, MAIL_CONSOLA } = process.env;
const transporte = SMTP_HOST ? nodemailer.createTransport({ host: SMTP_HOST, port: Number(SMTP_PORT), secure: Number(SMTP_PORT) === 465,
  requireTLS: Number(SMTP_PORT) !== 465, auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined }) : null;
export const hayCorreo = Boolean(transporte) || MAIL_CONSOLA === '1';

/* Los avisos no llevan adjuntos ni datos de recetas: solo el enlace para entrar. */
export async function enviar(para, asunto, texto) {
  if (transporte) return void await transporte.sendMail({ from: SMTP_FROM || SMTP_USER, to: para, subject: asunto, text: texto });
  if (MAIL_CONSOLA === '1') return void console.log(`\n[correo de prueba] Para: ${para}\n${asunto}\n${texto}\n`);
  throw new Error('No hay servidor de correo configurado.');
}
