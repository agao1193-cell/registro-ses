# Registro SES · prototipo 0

Aplicación web para registrar evidencia sobre sistemas socioecológicos en campo, **sin conexión a internet**, desde el celular. Está pensada para leer la vulnerabilidad (exposición, sensibilidad y capacidad adaptativa) desde metodologías mixtas.

- La captura se hace en el teléfono y la base de datos vive en la computadora (GeoPackage + QGIS).
- Primero se registra el consentimiento; sin él, la evidencia no se guarda.
- Las listas de valores (dominios) se definen en `dominios_v0.json`.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html` | Estructura de las pantallas |
| `estilos.css` | Apariencia (letra grande, uso con una mano) |
| `app.js` | Lógica: guardar en el teléfono, GPS, medios, exportación |
| `zip.js` | Arma el archivo .zip de exportación sin depender de internet |
| `sw.js` | Guarda la app en el teléfono para que abra sin señal |
| `manifest.webmanifest` | Permite instalarla como app |
| `dominios_v0.json` | Vocabularios controlados (versión 0.1) |

## Flujo

1. En campo: capturar entidades, evidencias y relaciones (sin señal).
2. **Registros → Exportar todo (.zip)**.
3. En la computadora: `python importar.py ses_campo_AAAAMMDD_HHMM.zip`. El importador valida contra los dominios y rechaza lo que no cumpla.
4. Analizar en QGIS.

## Al cambiar cualquier archivo

Sube el número de `VERSION` en `sw.js`; si no, los teléfonos seguirán usando la copia anterior.

## Datos

Este repositorio contiene **solo código**. Las bases de datos, los medios y las exportaciones de campo **nunca** se suben aquí.

## Licencia

AGPL-3.0. Puedes usar, estudiar, modificar y compartir esta app; si la modificas y la distribuyes u ofreces como servicio, tus cambios deben quedar bajo la misma licencia.
