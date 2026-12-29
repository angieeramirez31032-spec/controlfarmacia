# Esquema de datos

El SQL completo está en `server/schema.sql`. Ejemplos JSON (ficticios):

```json
{
  "caja": { "numero": "CJ-00123", "numero_norm": "CJ-123", "lotes": ["4501"], "farmacia_id": 12, "cantidad": 150,
            "fecha_ingreso": "2026-12-29", "auditor_id": 2, "caratula": "3202", "estado": "Pendiente" },
  "farmacia": { "codigo": "940000", "sucursal": "0", "cuit": "30000000000", "nombre": "FARMACIA EJEMPLO", "provincia": "BUENOS AIRES",
                "localidad": "LA PLATA", "grupo": "COLEGIO", "estado": "activa", "bonificacion": 18, "vigente_desde": "2026-01-01" },
  "vademecum": { "troquel": "0000000", "ifa": "ejemplo", "marca": "EJEMPLO", "presentacion": "500 mg x 30", "programa": "AMBULATORIO UNIFICADO",
                 "cobertura": 40, "vigente_desde": "2026-10-27" },
  "debito": { "receta_id": 9, "caja_id": 3, "dni": "11111111", "fecha_dispensa": "2026-12-28",
              "descripcion": "Receta vencida: 38 días (máximo 30).", "importe100": 10000, "a_cargo": 4000, "plan": "Ambulatorio" }
}
```
