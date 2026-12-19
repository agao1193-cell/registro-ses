/* sw.js — "Service worker": un pequeño programa que el navegador mantiene
   aparte de la página. Guarda una copia de la app la primera vez que se abre
   con señal, y después la sirve desde esa copia aunque no haya internet.
   IMPORTANTE: cada vez que cambies cualquier archivo de la app, sube el número
   de VERSION para que los teléfonos descarguen la nueva copia. */

const VERSION = "ses-campo-v0.4.0";
const ARCHIVOS = [
  "./",
  "index.html",
  "estilos.css",
  "app.js",
  "zip.js",
  "dominios_v0.json",
  "indicadores_v0.json",
  "manifest.webmanifest",
  "iconos/icono-192.png",
  "iconos/icono-512.png",
];

// Al instalarse: guardar todos los archivos de la app
self.addEventListener("install", ev => {
  ev.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)));
  self.skipWaiting();
});

// Al activarse: borrar copias de versiones anteriores
self.addEventListener("activate", ev => {
  ev.waitUntil(
    caches.keys().then(claves => Promise.all(claves.filter(k => k !== VERSION).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

// En cada petición: responder primero con la copia guardada; si no existe, ir a la red
self.addEventListener("fetch", ev => {
  if (ev.request.method !== "GET") return;
  ev.respondWith(
    caches.match(ev.request, { ignoreSearch: true }).then(copia => copia || fetch(ev.request))
  );
});
