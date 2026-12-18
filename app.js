/* app.js — Lógica del formulario de campo (prototipo 0).
   Todo se guarda en el propio teléfono (IndexedDB) y funciona sin señal.
   Organización del archivo:
     1. Base de datos del teléfono
     2. Dominios: llenar listas desde dominios_v0.json
     3. Navegación, GPS y avisos
     4. Formularios: entidad, evidencia, relación
     5. Registros y exportación                                            */

"use strict";

let DOMINIOS = null;           // se llena al cargar dominios_v0.json
let VERSION_DOMINIOS = "";

/* ========================================================================
   1. BASE DE DATOS DEL TELÉFONO (IndexedDB)
   IndexedDB es una pequeña base de datos que cada navegador guarda por sitio.
   Tiene "almacenes" (parecidos a tablas) y cada registro se guarda por su id.
   ======================================================================== */
const ALMACENES = ["entidades", "evidencias", "relaciones", "archivos"];

function abrirBase() {
  return new Promise((resolver, rechazar) => {
    const peticion = indexedDB.open("ses_campo", 1);
    peticion.onupgradeneeded = () => {
      const db = peticion.result;
      for (const nombre of ALMACENES) {
        if (!db.objectStoreNames.contains(nombre)) db.createObjectStore(nombre, { keyPath: "id" });
      }
    };
    peticion.onsuccess = () => resolver(peticion.result);
    peticion.onerror = () => rechazar(peticion.error);
  });
}

// Funciones pequeñas para guardar, leer todo y borrar
async function guardar(almacen, registro) {
  const db = await abrirBase();
  return new Promise((ok, mal) => {
    const tx = db.transaction(almacen, "readwrite");
    tx.objectStore(almacen).put(registro);
    tx.oncomplete = () => ok();
    tx.onerror = () => mal(tx.error);
  });
}
async function leerTodo(almacen) {
  const db = await abrirBase();
  return new Promise((ok, mal) => {
    const p = db.transaction(almacen).objectStore(almacen).getAll();
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error);
  });
}
async function borrar(almacen, id) {
  const db = await abrirBase();
  return new Promise((ok, mal) => {
    const tx = db.transaction(almacen, "readwrite");
    tx.objectStore(almacen).delete(id);
    tx.oncomplete = () => ok();
    tx.onerror = () => mal(tx.error);
  });
}

/* ========================================================================
   2. DOMINIOS
   Las listas no están escritas en el HTML: se construyen a partir de
   dominios_v0.json. Si cambias el archivo, cambian los formularios.
   ======================================================================== */
async function cargarDominios() {
  const respuesta = await fetch("dominios_v0.json");
  const config = await respuesta.json();
  DOMINIOS = config.dominios;
  VERSION_DOMINIOS = config.version;

  document.querySelectorAll("select[data-dominio]").forEach(select => {
    const valores = DOMINIOS[select.dataset.dominio].valores;
    // Primera opción vacía: obliga a elegir de forma consciente
    select.innerHTML = `<option value="">— elegir —</option>`;
    for (const [codigo, etiqueta] of Object.entries(valores)) {
      select.add(new Option(etiqueta, codigo));
    }
  });

  document.querySelectorAll("[data-casillas]").forEach(div => {
    const valores = DOMINIOS[div.dataset.casillas].valores;
    div.innerHTML = Object.entries(valores).map(([codigo, etiqueta]) =>
      `<label><input type="checkbox" name="${div.dataset.casillas}" value="${codigo}"> ${etiqueta}</label>`
    ).join("");
  });
}

// Etiqueta legible de un código (para mostrar en la lista de registros)
const etiqueta = (dominio, codigo) => DOMINIOS?.[dominio]?.valores?.[codigo] ?? codigo;

/* ========================================================================
   3. NAVEGACIÓN, GPS Y AVISOS
   ======================================================================== */
document.querySelectorAll("nav button").forEach(boton => {
  boton.addEventListener("click", () => {
    document.querySelectorAll("nav button, .pantalla").forEach(e => e.classList.remove("activa"));
    boton.classList.add("activa");
    document.getElementById(boton.dataset.pantalla).classList.add("activa");
    refrescarListasDeEntidades();
    if (boton.dataset.pantalla === "p-registros") mostrarRegistros();
  });
});

function avisar(texto) {
  const caja = document.getElementById("mensaje");
  caja.textContent = texto;
  caja.style.display = "block";
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => (caja.style.display = "none"), 3500);
}

function actualizarEstadoRed() {
  document.getElementById("estado-red").textContent = navigator.onLine ? "● con señal" : "○ sin señal (todo se guarda igual)";
}
addEventListener("online", actualizarEstadoRed);
addEventListener("offline", actualizarEstadoRed);

/* GPS: cada formulario guarda sus coordenadas en su propio "dataset".
   Si la precisión es "difuminada", redondeamos a 2 decimales (~1 km):
   el dato sirve para la escala de localidad sin exponer el lugar exacto. */
document.querySelectorAll(".b-gps").forEach(boton => {
  boton.addEventListener("click", () => {
    const form = boton.closest("form");
    const salida = boton.parentElement.querySelector(".coords");
    if (!navigator.geolocation) return avisar("Este navegador no tiene GPS disponible.");
    salida.textContent = "Buscando señal GPS…";
    navigator.geolocation.getCurrentPosition(
      pos => {
        form.dataset.lon = pos.coords.longitude;
        form.dataset.lat = pos.coords.latitude;
        form.dataset.exactitud = Math.round(pos.coords.accuracy);
        salida.textContent = `${(+form.dataset.lat).toFixed(5)}, ${(+form.dataset.lon).toFixed(5)} (±${form.dataset.exactitud} m)`;
      },
      err => { salida.textContent = "No se obtuvo GPS: " + err.message; },
      { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 }
    );
  });
});

// Devuelve {lon, lat} según la precisión elegida, o un error en texto
function coordenadasDe(form) {
  const precision = form.elements.precision_ubicacion.value;
  if (precision === "sin_ubicacion") return { lon: null, lat: null };
  if (!form.dataset.lon) return { error: "Falta tomar el GPS (o elige «Sin ubicación»)." };
  let lon = +form.dataset.lon, lat = +form.dataset.lat;
  if (precision === "difuminada") { lon = +lon.toFixed(2); lat = +lat.toFixed(2); }
  return { lon, lat, exactitud_m: +form.dataset.exactitud };
}

function limpiarFormulario(form) {
  form.reset();
  delete form.dataset.lon; delete form.dataset.lat; delete form.dataset.exactitud;
  form.querySelectorAll(".coords").forEach(o => (o.textContent = "Sin coordenadas"));
}

function capturista() {
  try { return localStorage.getItem("capturista") || ""; } catch { return ""; }
}
// Cada registro dice quién lo capturó: si aún no hay nombre, se pide una sola vez
function asegurarCapturista() {
  if (capturista()) return true;
  const nombre = (prompt("¿Quién captura? (tu nombre o clave)") || "").trim();
  if (!nombre) { avisar("Escribe quién captura para poder guardar."); return false; }
  try { localStorage.setItem("capturista", nombre); } catch {}
  campoCapturista.value = nombre;
  return true;
}
const ahora = () => new Date().toISOString();

/* ========================================================================
   4. FORMULARIOS
   ======================================================================== */

// ---- 4a. ENTIDAD -------------------------------------------------------
document.getElementById("f-entidad").addEventListener("submit", async e => {
  e.preventDefault();
  if (!asegurarCapturista()) return;
  const form = e.target;
  const c = coordenadasDe(form);
  if (c.error) return avisar(c.error);
  const f = form.elements;
  await guardar("entidades", {
    id: crypto.randomUUID(),          // identificador único, generado sin conexión
    nombre: f.nombre.value.trim(),
    tipo_entidad: f.tipo_entidad.value,
    observaciones: f.observaciones.value.trim(),
    precision_ubicacion: f.precision_ubicacion.value,
    ...c,
    creado_por: capturista(),
    creado_en: ahora(),
    version_dominios: VERSION_DOMINIOS,
  });
  limpiarFormulario(form);
  avisar("Entidad guardada en el teléfono.");
});

// ---- 4b. EVIDENCIA -----------------------------------------------------
const formEvidencia = document.getElementById("f-evidencia");
const restoEvidencia = document.getElementById("resto-evidencia");
const avisoArchivo = document.getElementById("aviso-archivo");

// El consentimiento abre (o mantiene cerrado) el resto del formulario
formEvidencia.elements.consentimiento.addEventListener("change", ev => {
  const valor = ev.target.value;
  restoEvidencia.disabled = !valor || valor === "retirado";
  if (valor === "retirado") avisar("Con el consentimiento retirado no se registra la evidencia.");
});

// El medio elegido decide qué archivos acepta el teléfono (y abre cámara o grabadora)
const ACEPTA = {
  foto: "image/*", video: "video/*", audio: "audio/*",
  documento: "image/*,application/pdf", croquis: "image/*",
};
formEvidencia.elements.medio.addEventListener("change", ev => {
  const input = formEvidencia.elements.archivo;
  const tipo = ACEPTA[ev.target.value];
  if (tipo) input.setAttribute("accept", tipo); else input.removeAttribute("accept");
  if (["foto", "video", "audio"].includes(ev.target.value)) input.setAttribute("capture", "environment");
  else input.removeAttribute("capture");
});

// Videos de hasta 60 segundos: revisamos la duración antes de guardar
const VIDEO_MAX_S = 60;
function duracionVideo(archivo) {
  return new Promise(ok => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => { URL.revokeObjectURL(v.src); ok(v.duration); };
    v.onerror = () => ok(0);
    v.src = URL.createObjectURL(archivo);
  });
}
formEvidencia.elements.archivo.addEventListener("change", async ev => {
  const archivo = ev.target.files[0];
  avisoArchivo.textContent = ""; avisoArchivo.classList.remove("error");
  if (!archivo) return;
  const mb = (archivo.size / 1048576).toFixed(1);
  avisoArchivo.textContent = `${archivo.name} · ${mb} MB`;
  if (archivo.type.startsWith("video/")) {
    const s = await duracionVideo(archivo);
    if (s > VIDEO_MAX_S) {
      avisoArchivo.textContent = `El video dura ${Math.round(s)} s; el máximo es ${VIDEO_MAX_S} s.`;
      avisoArchivo.classList.add("error");
      ev.target.value = "";
    }
  }
});

formEvidencia.addEventListener("submit", async e => {
  e.preventDefault();
  if (!asegurarCapturista()) return;
  const form = e.target, f = form.elements;
  const c = coordenadasDe(form);
  if (c.error) return avisar(c.error);

  // Lectura preliminar: o se llenan componente, eje y sentido juntos, o ninguno
  const partes = [f.componente.value, f.eje.value, f.sentido.value];
  const llenas = partes.filter(Boolean).length;
  if (llenas > 0 && llenas < 3) return avisar("La lectura necesita componente, eje y sentido (o deja los tres vacíos).");
  if (llenas === 3 && !f.rol_autor.value) return avisar("Indica el rol de quien hace la lectura.");

  const id = crypto.randomUUID();
  const archivo = f.archivo.files[0];
  let nombreArchivo = "";
  if (archivo) {
    const extension = (archivo.name.split(".").pop() || "bin").toLowerCase();
    nombreArchivo = `medios/${id}.${extension}`;
    await guardar("archivos", { id, nombre: nombreArchivo, tipo: archivo.type, datos: archivo });
  }

  const marcadas = nombre => [...form.querySelectorAll(`input[name="${nombre}"]:checked`)].map(i => i.value);

  await guardar("evidencias", {
    id,
    consentimiento: f.consentimiento.value,
    acceso: f.acceso.value,
    medio: f.medio.value,
    archivo: nombreArchivo,
    descripcion: f.descripcion.value.trim(),
    procedencia: f.procedencia.value,
    entidades: marcadas("entidad"),     // en el teléfono van como lista;
    escalas: marcadas("escala"),        // al importar se separan en sus tablas
    precision_ubicacion: f.precision_ubicacion.value,
    ...c,
    lectura: llenas === 3 ? {
      id: crypto.randomUUID(),
      componente: f.componente.value, eje: f.eje.value, sentido: f.sentido.value,
      codigos_emergentes: f.codigos_emergentes.value.trim(),
      autor: capturista(), rol_autor: f.rol_autor.value,
      momento: "campo_preliminar", creado_en: ahora(),
    } : null,
    capturado_por: capturista(),
    capturado_en: ahora(),
    version_dominios: VERSION_DOMINIOS,
  });
  limpiarFormulario(form);
  restoEvidencia.disabled = true;
  avisoArchivo.textContent = "";
  avisar("Evidencia guardada en el teléfono.");
});

// ---- 4c. RELACIÓN ------------------------------------------------------
document.getElementById("f-relacion").addEventListener("submit", async e => {
  e.preventDefault();
  if (!asegurarCapturista()) return;
  const f = e.target.elements;
  if (f.origen.value === f.destino.value) return avisar("Origen y destino deben ser entidades distintas.");
  await guardar("relaciones", {
    id: crypto.randomUUID(),
    origen: f.origen.value,
    destino: f.destino.value,
    tipo_relacion: f.tipo_relacion.value,
    procedencia: f.procedencia.value,
    observaciones: f.observaciones.value.trim(),
    creado_por: capturista(),
    creado_en: ahora(),
  });
  e.target.reset();
  avisar("Relación guardada en el teléfono.");
});

// Las listas de entidades (casillas y menús) se rehacen cada vez que cambias de pantalla
async function refrescarListasDeEntidades() {
  const entidades = (await leerTodo("entidades")).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const div = document.getElementById("lista-entidades");
  div.innerHTML = entidades.length
    ? entidades.map(en => `<label><input type="checkbox" name="entidad" value="${en.id}"> ${escapar(en.nombre)}</label>`).join("")
    : "<em>Aún no hay entidades.</em>";
  document.querySelectorAll("select[data-entidades]").forEach(sel => {
    sel.innerHTML = `<option value="">— elegir —</option>`;
    entidades.forEach(en => sel.add(new Option(`${en.nombre} (${etiqueta("tipo_entidad", en.tipo_entidad)})`, en.id)));
  });
}

// Evita que un texto escrito por alguien se interprete como HTML
function escapar(t) {
  return String(t).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

/* ========================================================================
   5. REGISTROS Y EXPORTACIÓN
   ======================================================================== */
const campoCapturista = document.getElementById("capturista");
campoCapturista.value = capturista();
campoCapturista.addEventListener("change", () => {
  try { localStorage.setItem("capturista", campoCapturista.value.trim()); } catch {}
});

async function mostrarRegistros() {
  const [entidades, evidencias, relaciones] = await Promise.all(["entidades", "evidencias", "relaciones"].map(leerTodo));
  document.getElementById("resumen").textContent =
    `${entidades.length} entidades · ${evidencias.length} evidencias · ${relaciones.length} relaciones`;
  const nombre = Object.fromEntries(entidades.map(e => [e.id, e.nombre]));
  const items = [
    ...entidades.map(e => ["entidades", e.id, `Entidad: ${escapar(e.nombre)} (${etiqueta("tipo_entidad", e.tipo_entidad)})`]),
    ...evidencias.map(e => ["evidencias", e.id, `Evidencia: ${etiqueta("medio", e.medio)} — ${escapar(e.descripcion || "sin descripción")}`]),
    ...relaciones.map(r => ["relaciones", r.id, `Relación: ${escapar(nombre[r.origen] ?? "?")} → ${etiqueta("tipo_relacion", r.tipo_relacion)} → ${escapar(nombre[r.destino] ?? "?")}`]),
  ];
  document.getElementById("lista-registros").innerHTML = items.map(([alm, id, texto]) =>
    `<li>${texto}<button data-borrar="${alm}" data-id="${id}">borrar</button></li>`).join("");
}

document.getElementById("lista-registros").addEventListener("click", async ev => {
  const b = ev.target.closest("button[data-borrar]");
  if (!b) return;
  const { borrar: almacen, id } = b.dataset;
  if (almacen === "entidades") {
    // No se borra una entidad a la que algo apunta: quedarían referencias huérfanas
    const [evs, rels] = await Promise.all([leerTodo("evidencias"), leerTodo("relaciones")]);
    if (evs.some(e => e.entidades.includes(id)) || rels.some(r => r.origen === id || r.destino === id))
      return avisar("Esta entidad tiene evidencias o relaciones; bórralas primero.");
  }
  if (!confirm("¿Borrar este registro del teléfono? No se puede deshacer.")) return;
  await borrar(almacen, id);
  if (almacen === "evidencias") await borrar("archivos", id);
  mostrarRegistros();
});

document.getElementById("b-exportar").addEventListener("click", async () => {
  const [entidades, evidencias, relaciones, archivos] = await Promise.all(ALMACENES.map(leerTodo));
  if (!entidades.length && !evidencias.length && !relaciones.length) return avisar("No hay nada que exportar todavía.");

  const datos = {
    formato: "ses-campo",
    version_formato: 1,
    version_dominios: VERSION_DOMINIOS,
    exportado_en: ahora(),
    exportado_por: capturista(),
    entidades, evidencias, relaciones,
  };
  const codificador = new TextEncoder();
  const contenido = [{ nombre: "datos.json", datos: codificador.encode(JSON.stringify(datos, null, 2)) }];
  for (const a of archivos) {
    contenido.push({ nombre: a.nombre, datos: new Uint8Array(await a.datos.arrayBuffer()) });
  }
  const zip = ZIP.crear(contenido);

  // Nombre del archivo con la fecha y hora locales del teléfono
  const d = new Date(), dos = n => String(n).padStart(2, "0");
  const sello = `${d.getFullYear()}${dos(d.getMonth() + 1)}${dos(d.getDate())}_${dos(d.getHours())}${dos(d.getMinutes())}`;
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(zip);
  enlace.download = `ses_campo_${sello}.zip`;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 10000);
  avisar("Exportación lista. Revisa tus descargas.");
});

/* ========================================================================
   ARRANQUE
   ======================================================================== */
(async () => {
  actualizarEstadoRed();
  await cargarDominios();
  await refrescarListasDeEntidades();
  // Pide al navegador que no borre estos datos si el teléfono se queda sin espacio
  if (navigator.storage?.persist) navigator.storage.persist();
  // El "service worker" guarda la app para que abra sin señal
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
})();
