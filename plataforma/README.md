# Plataforma de auditoría farmacéutica y facturación (prototipo)

Herramienta de apoyo. No es un sistema oficial de IOSFA / OSFA.

## Stack
Node 22 (incluye SQLite), Express, ExcelJS, qrcode y JavaScript sin compilación. Un solo proceso y un archivo de base de datos.
Se eligió en lugar de Next.js porque no requiere build ni un servicio de base aparte. Si crece a varias delegaciones: PostgreSQL.

## Carpetas
    server/   index.js (API y tiempo real), db.js, schema.sql, importar.js, excel.js
    shared/   reglas.js (motor determinista, navegador y servidor), norm.js
    public/   index.html, captura.html (celular), js/ (una vista por pestaña)
    tests/    pruebas del motor
    docs/     esquema de datos
    data/     base, plantilla y archivos locales (nunca se suben al repositorio)

## Arrancar
```bash
npm install
```
```bash
npm start
```
El primer ingreso crea el administrador. Todos usan la misma dirección del servidor, así comparten cajas.
El celular tiene que llegar a esa dirección (misma red o un servidor interno con HTTPS).

| Variable | Uso |
|---|---|
| `PUBLIC_URL` | Dirección que lleva el QR |
| `MAIL_ENCARGADA` | Destinataria del borrador |
| `HORAS_IMAGEN` | Vida de las fotos (24) |
| `DATA_DIR`, `PORT` | Ubicación de datos y puerto |

`data/plantilla-debitos.xlsx`: copiá ahí la `PLANILLA DEBITOS-OSFA.xlsx` original para conservar su formato.
El vademécum se carga solo la primera vez desde `../vademecum/`. Las farmacias se importan desde su pestaña (`.xls` hay que guardarlo como `.xlsx`).

## Privacidad
- Usar solo en un servidor autorizado por el organismo, con HTTPS y disco cifrado. Sin eso, no cargar datos reales.
- Fotos: vencen solas y se borran al cerrar la caja. El QR dura 30 minutos y solo permite subir.
- DNI y datos de recetas quedan en la base: falta definir plazo de conservación y registro de accesos.

## Pendiente
- Lectura automática de fotos (hoy hay un ejemplo ficticio). Enviar recetas a un servicio externo de IA requiere autorización.
- Edición de usuarios, cambio de clave, edición de cajas, historial de cambios, copias de seguridad.
- Confirmar con la encargada: tamaño con 4 presentaciones exactas y cobertura de un producto fuera del plan.
