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
let DIVISIONES = {};           // nombres de divisiones administrativas por país
let INDICADORES = [];          // catálogo de indicadores_v0.json
let INDICADOR = {};            // el mismo catálogo, buscable por id

/* ========================================================================
   1. BASE DE DATOS DEL TELÉFONO (IndexedDB)
   IndexedDB es una pequeña base de datos que cada navegador guarda por sitio.
   Tiene "almacenes" (parecidos a tablas) y cada registro se guarda por su id.
   ======================================================================== */
const ALMACENES = ["entidades", "evidencias", "relaciones", "archivos", "seguimientos", "observaciones"];

function abrirBase() {
  return new Promise((resolver, rechazar) => {
    // La versión 2 agrega los almacenes de trayectorias; los datos anteriores se conservan
    const peticion = indexedDB.open("ses_campo", 2);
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
  DIVISIONES = config.divisiones || {};

  const catalogo = await (await fetch("indicadores_v0.json")).json();
  INDICADORES = catalogo.indicadores;
  INDICADOR = Object.fromEntries(INDICADORES.map(i => [i.id, i]));

  // Listas desplegables: para dominios largos (procedencia)
  document.querySelectorAll("select[data-dominio]").forEach(select => {
    const valores = DOMINIOS[select.dataset.dominio].valores;
    select.innerHTML = `<option value="">— elegir —</option>`;
    for (const [codigo, etiqueta] of Object.entries(valores)) select.add(new Option(etiqueta, codigo));
  });

  // Fichas: botones que se tocan. Son "radio" (una opción) o "checkbox" (varias).
  // La etiqueta "Elemento hídrico (pozo, manantial…)" se parte en título y ejemplos.
  document.querySelectorAll("[data-fichas]").forEach(div => {
    const dominio = div.dataset.fichas;
    const tipo = "multiple" in div.dataset ? "checkbox" : "radio";
    const requerido = "requerido" in div.dataset ? "required" : "";
    div.innerHTML = Object.entries(DOMINIOS[dominio].valores).map(([codigo, texto]) => {
      const [titulo, ejemplos] = texto.split(/ \((.*)\)$/);
      // Si hay un ícono dibujado con id "i-código", se muestra junto al texto
      const icono = document.getElementById(`i-${codigo}`) ? `<svg><use href="#i-${codigo}"/></svg>` : "";
      return `<label class="ficha"><input type="${tipo}" name="${dominio}" value="${codigo}" ${requerido}>` +
             `<span>${icono}${escapar(titulo)}${ejemplos ? `<small>${escapar(ejemplos)}</small>` : ""}</span></label>`;
    }).join("");
  });
}

/* ---- Localidad: país y divisiones administrativas ----
   Cada país nombra distinto sus divisiones (Estado y Municipio en México,
   Región y Comuna en Chile…). Los rótulos cambian según el país elegido. */
function paisPreferido() {
  try { return localStorage.getItem("pais") || "MX"; } catch { return "MX"; }
}
function construirLocalidad() {
  const opciones = Object.entries(DOMINIOS.pais.valores)
    .map(([c, n]) => `<option value="${c}" ${c === paisPreferido() ? "selected" : ""}>${escapar(n)}</option>`).join("");
  document.querySelectorAll(".localidad").forEach(div => {
    div.innerHTML = `
      <details>
        <summary>Localidad <span class="unidad">(país, municipio, código postal)</span></summary>
        <label class="campo">País <select name="pais">${opciones}</select></label>
        <div class="fila">
          <label class="campo"><span class="rot-div1">Estado</span> <input name="division_1"></label>
          <label class="campo"><span class="rot-div2">Municipio</span> <input name="division_2"></label>
        </div>
        <label class="campo">Ciudad, colonia o comunidad <input name="localidad"></label>
        <label class="campo">Código postal <input name="codigo_postal" inputmode="numeric" autocomplete="postal-code"></label>
      </details>`;
    rotularDivisiones(div);
    div.querySelector("[name=pais]").addEventListener("change", () => {
      rotularDivisiones(div);
      try { localStorage.setItem("pais", div.querySelector("[name=pais]").value); } catch {}
    });
  });
}
function rotularDivisiones(div) {
  const [d1, d2] = DIVISIONES[div.querySelector("[name=pais]").value] || ["División 1", "División 2"];
  div.querySelector(".rot-div1").textContent = d1;
  div.querySelector(".rot-div2").textContent = d2;
}
function datosLocalidad(form) {
  const v = n => (form.elements[n]?.value || "").trim();
  return { pais: v("pais"), division_1: v("division_1"), division_2: v("division_2"),
           localidad: v("localidad"), codigo_postal: v("codigo_postal") };
}
// Según la precisión elegida: mostrar u ocultar el GPS y abrir la localidad
document.addEventListener("change", ev => {
  if (ev.target.name !== "precision_ubicacion") return;
  const tarjeta = ev.target.closest(".tarjeta");
  const sinGps = ["por_localidad", "sin_ubicacion"].includes(ev.target.value);
  tarjeta.querySelector(".b-gps").hidden = sinGps;
  tarjeta.querySelector(".coords").hidden = sinGps;
  if (ev.target.value === "por_localidad") tarjeta.querySelector(".localidad details").open = true;
});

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
    if (boton.dataset.pantalla === "p-trayectorias") mostrarSeguimientos();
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
  const p = document.getElementById("estado-red");
  p.textContent = navigator.onLine ? "con señal" : "sin señal · se guarda igual";
  p.classList.toggle("sin-senal", !navigator.onLine);
}
addEventListener("online", actualizarEstadoRed);
addEventListener("offline", actualizarEstadoRed);

/* GPS: cada formulario guarda sus coordenadas en su propio "dataset".
   Si la precisión es "difuminada", redondeamos a 2 decimales (~1 km):
   el dato sirve para la escala de localidad sin exponer el lugar exacto. */
document.querySelectorAll(".b-gps").forEach(boton => {
  boton.addEventListener("click", () => {
    const form = boton.closest("form");
    const salida = boton.closest(".tarjeta").querySelector(".coords");
    if (!navigator.geolocation) return avisar("Este navegador no tiene GPS disponible.");
    salida.textContent = "Buscando señal GPS…";
    navigator.geolocation.getCurrentPosition(
      pos => {
        form.dataset.lon = pos.coords.longitude;
        form.dataset.lat = pos.coords.latitude;
        form.dataset.exactitud = Math.round(pos.coords.accuracy);
        salida.textContent = `✓ ${(+form.dataset.lat).toFixed(5)}, ${(+form.dataset.lon).toFixed(5)} (±${form.dataset.exactitud} m)`;
        salida.classList.add("ok");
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
  if (precision === "por_localidad") {
    const l = datosLocalidad(form);
    if (!l.division_2 && !l.localidad && !l.codigo_postal)
      return { error: "Para ubicar por localidad, escribe al menos el municipio, la localidad o el código postal." };
    return { lon: null, lat: null };
  }
  if (!form.dataset.lon) return { error: "Falta tomar el GPS (o elige «Sin ubicación»)." };
  let lon = +form.dataset.lon, lat = +form.dataset.lat;
  if (precision === "difuminada") { lon = +lon.toFixed(2); lat = +lat.toFixed(2); }
  return { lon, lat, exactitud_m: +form.dataset.exactitud };
}

function limpiarFormulario(form) {
  form.reset();
  delete form.dataset.lon; delete form.dataset.lat; delete form.dataset.exactitud;
  form.querySelectorAll(".coords").forEach(o => { o.textContent = "Sin coordenadas"; o.classList.remove("ok"); o.hidden = false; });
  form.querySelectorAll(".b-gps").forEach(b => (b.hidden = false));
  form.querySelectorAll(".localidad").forEach(rotularDivisiones);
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
    ...datosLocalidad(form),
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

// Con fichas, los cambios se escuchan en el formulario completo ("delegación"):
// un solo oyente revisa qué grupo cambió.
formEvidencia.addEventListener("change", ev => {
  if (ev.target.name === "consentimiento") {
    const valor = ev.target.value;
    restoEvidencia.disabled = valor === "retirado";
    if (valor === "retirado") avisar("Con el consentimiento retirado no se registra la evidencia.");
  }
  if (ev.target.name === "medio") prepararMedio(ev.target.value);
  // Al marcar al menos una amenaza aparecen sus detalles
  if (ev.target.name === "amenaza") {
    document.getElementById("detalle-amenaza").hidden = !amenazasMarcadas().length;
  }
});
const amenazasMarcadas = () => [...formEvidencia.querySelectorAll('input[name="amenaza"]:checked')].map(i => i.value);

// Cada medio abre la herramienta que le corresponde
const zonaArchivo = document.getElementById("zona-archivo");
const zonaAudio = document.getElementById("zona-audio");
const inputArchivo = formEvidencia.elements.archivo;
const MEDIOS = {
  foto:      { texto: "Tomar foto",               acepta: "image/*",                 captura: true },
  video:     { texto: "Grabar video (máx. 60 s)", acepta: "video/*",                 captura: true },
  documento: { texto: "Fotografiar o elegir documento", acepta: "image/*,application/pdf", captura: false },
  croquis:   { texto: "Fotografiar o elegir croquis",   acepta: "image/*",           captura: false },
};
function prepararMedio(medio) {
  descartarAudio();
  inputArchivo.value = "";
  avisoArchivo.textContent = ""; avisoArchivo.classList.remove("error");
  const conf = MEDIOS[medio];
  zonaArchivo.hidden = !conf;
  zonaAudio.hidden = medio !== "audio";
  if (conf) {
    document.getElementById("texto-archivo").textContent = conf.texto;
    inputArchivo.setAttribute("accept", conf.acepta);
    // "capture" abre directo la cámara. NO se usa para audio: en muchos
    // Android abría la cámara de video en lugar de la grabadora.
    if (conf.captura) inputArchivo.setAttribute("capture", "environment");
    else inputArchivo.removeAttribute("capture");
  }
}

// Videos de hasta 60 segundos: revisamos la duración antes de aceptarlo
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
inputArchivo.addEventListener("change", async ev => {
  const archivo = ev.target.files[0];
  avisoArchivo.textContent = ""; avisoArchivo.classList.remove("error");
  if (!archivo) return;
  avisoArchivo.textContent = `✓ ${archivo.name} · ${(archivo.size / 1048576).toFixed(1)} MB`;
  if (archivo.type.startsWith("video/")) {
    const s = await duracionVideo(archivo);
    if (s > VIDEO_MAX_S) {
      avisoArchivo.textContent = `El video dura ${Math.round(s)} s; el máximo es ${VIDEO_MAX_S} s.`;
      avisoArchivo.classList.add("error");
      ev.target.value = "";
    }
  }
});

/* ---- Grabadora de audio ----
   MediaRecorder graba desde el micrófono dentro de la propia app.
   Los trozos de sonido se juntan al detener y se guardan como un archivo. */
const AUDIO_MAX_S = 300;          // 5 minutos: corta solo para no llenar el teléfono
const botonGrabar = document.getElementById("b-grabar");
const tiempoAudio = document.getElementById("tiempo-audio");
const vistaAudio = document.getElementById("vista-audio");
const archivoAudio = document.getElementById("archivo-audio");
let grabadora = null, trozos = [], audioGrabado = null, reloj = null;

botonGrabar.addEventListener("click", async () => {
  if (grabadora?.state === "recording") return grabadora.stop();
  try {
    const microfono = await navigator.mediaDevices.getUserMedia({ audio: true });
    descartarAudio();
    grabadora = new MediaRecorder(microfono);
    trozos = [];
    grabadora.ondataavailable = e => trozos.push(e.data);
    grabadora.onstop = () => {
      microfono.getTracks().forEach(t => t.stop());       // apagar el micrófono
      clearInterval(reloj);
      audioGrabado = new Blob(trozos, { type: grabadora.mimeType || "audio/webm" });
      vistaAudio.src = URL.createObjectURL(audioGrabado);
      vistaAudio.hidden = false;
      botonGrabar.textContent = "● Grabar de nuevo";
      botonGrabar.classList.remove("activa");
      avisoArchivo.textContent = `✓ Audio grabado · ${(audioGrabado.size / 1048576).toFixed(1)} MB`;
    };
    grabadora.start();
    const inicio = Date.now();
    reloj = setInterval(() => {
      const s = Math.floor((Date.now() - inicio) / 1000);
      tiempoAudio.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      if (s >= AUDIO_MAX_S) grabadora.stop();
    }, 250);
    botonGrabar.textContent = "■ Detener";
    botonGrabar.classList.add("activa");
  } catch (err) {
    avisar("No se pudo usar el micrófono: revisa el permiso del navegador.");
  }
});
archivoAudio.addEventListener("change", () => {
  const a = archivoAudio.files[0];
  if (!a) return;
  descartarAudio();
  audioGrabado = a;
  vistaAudio.src = URL.createObjectURL(a); vistaAudio.hidden = false;
  avisoArchivo.textContent = `✓ ${a.name} · ${(a.size / 1048576).toFixed(1)} MB`;
});
function descartarAudio() {
  if (grabadora?.state === "recording") { grabadora.onstop = null; grabadora.stop(); }
  clearInterval(reloj);
  audioGrabado = null;
  vistaAudio.hidden = true; vistaAudio.removeAttribute("src");
  tiempoAudio.textContent = "0:00";
  botonGrabar.textContent = "● Grabar"; botonGrabar.classList.remove("activa");
  archivoAudio.value = "";
}
// Extensión según el formato que entregó el teléfono (Android: webm; iPhone: mp4)
function extensionDe(tipo, nombre) {
  if (nombre && nombre.includes(".")) return nombre.split(".").pop().toLowerCase();
  if (tipo.includes("webm")) return "webm";
  if (tipo.includes("mp4")) return "m4a";
  if (tipo.includes("ogg")) return "ogg";
  return "bin";
}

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

  // Riesgo climático: si hay amenazas marcadas, intensidad y temporalidad son obligatorias
  const amenazas = amenazasMarcadas();
  if (amenazas.length && (!f.intensidad.value || !f.temporalidad.value))
    return avisar("Para la amenaza, indica intensidad y cómo se presenta en el tiempo.");

  const archivo = f.medio.value === "audio" ? audioGrabado : f.archivo.files[0];
  if (["foto", "video", "audio"].includes(f.medio.value) && !archivo)
    return avisar("Falta el archivo: toma la foto, graba el video o el audio.");

  const id = crypto.randomUUID();
  let nombreArchivo = "";
  if (archivo) {
    nombreArchivo = `medios/${id}.${extensionDe(archivo.type || "", archivo.name)}`;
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
    ...datosLocalidad(form),
    amenaza: amenazas.length ? {
      tipos: amenazas,
      intensidad: f.intensidad.value,
      temporalidad: f.temporalidad.value,
      origen: f.origen_amenaza.value || "por_determinar",
      fecha_evento: f.fecha_evento.value,          // AAAA-MM-DD, o vacío si no se sabe
    } : null,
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
  prepararMedio("");
  document.getElementById("detalle-amenaza").hidden = true;
  restoEvidencia.disabled = true;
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
  document.getElementById("frase-relacion").textContent = "";
  avisar("Relación guardada en el teléfono.");
});

// Mientras eliges, la relación se lee como una frase
const formRelacion = document.getElementById("f-relacion");
formRelacion.addEventListener("change", () => {
  const f = formRelacion.elements;
  const nombre = sel => sel.selectedIndex > 0 ? sel.options[sel.selectedIndex].text.split(" (")[0] : "…";
  const vinculo = f.tipo_relacion.value ? etiqueta("tipo_relacion", f.tipo_relacion.value).toLowerCase() : "…";
  document.getElementById("frase-relacion").textContent =
    (f.origen.value || f.destino.value || f.tipo_relacion.value) ? `${nombre(f.origen)} ${vinculo} ${nombre(f.destino)}` : "";
});

// Las listas de entidades (casillas y menús) se rehacen cada vez que cambias de pantalla
async function refrescarListasDeEntidades() {
  const entidades = (await leerTodo("entidades")).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const div = document.getElementById("lista-entidades");
  div.innerHTML = entidades.length
    ? entidades.map(en => `<label class="ficha"><input type="checkbox" name="entidad" value="${en.id}"><span>${escapar(en.nombre)}</span></label>`).join("")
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
  const [entidades, evidencias, relaciones, seguimientos, observaciones] =
    await Promise.all(["entidades", "evidencias", "relaciones", "seguimientos", "observaciones"].map(leerTodo));
  document.getElementById("resumen").innerHTML =
    `<div><b>${entidades.length}</b>entidades</div><div><b>${evidencias.length}</b>evidencias</div><div><b>${relaciones.length}</b>relaciones</div>` +
    `<div><b>${seguimientos.length}</b>seguimientos</div><div><b>${observaciones.length}</b>observaciones</div>`;
  const nombre = Object.fromEntries(entidades.map(e => [e.id, e.nombre]));
  const items = [
    ...entidades.map(e => ["entidades", e.id, `Entidad: ${escapar(e.nombre)} (${etiqueta("tipo_entidad", e.tipo_entidad)})`]),
    ...evidencias.map(e => ["evidencias", e.id, `Evidencia: ${etiqueta("medio", e.medio)} — ${escapar(e.descripcion || "sin descripción")}`]),
    ...relaciones.map(r => ["relaciones", r.id, `Relación: ${escapar(nombre[r.origen] ?? "?")} → ${etiqueta("tipo_relacion", r.tipo_relacion)} → ${escapar(nombre[r.destino] ?? "?")}`]),
  ];
  document.getElementById("lista-registros").innerHTML = items.map(([alm, id, texto]) =>
    `<li><span>${texto}</span><button data-borrar="${alm}" data-id="${id}">Borrar</button></li>`).join("");
}

document.getElementById("lista-registros").addEventListener("click", async ev => {
  const b = ev.target.closest("button[data-borrar]");
  if (!b) return;
  const { borrar: almacen, id } = b.dataset;
  if (almacen === "entidades") {
    // No se borra una entidad a la que algo apunta: quedarían referencias huérfanas
    const [evs, rels, segs] = await Promise.all([leerTodo("evidencias"), leerTodo("relaciones"), leerTodo("seguimientos")]);
    if (evs.some(e => e.entidades.includes(id)) || rels.some(r => r.origen === id || r.destino === id) ||
        segs.some(s => s.cuerpo_origen === id || s.cuerpo_afectado === id))
      return avisar("Esta entidad tiene evidencias, relaciones o seguimientos; bórralos primero.");
  }
  if (!confirm("¿Borrar este registro del teléfono? No se puede deshacer.")) return;
  await borrar(almacen, id);
  if (almacen === "evidencias") await borrar("archivos", id);
  mostrarRegistros();
});

document.getElementById("b-exportar").addEventListener("click", async () => {
  const [entidades, evidencias, relaciones, archivos, seguimientos, observaciones] = await Promise.all(ALMACENES.map(leerTodo));
  if (!entidades.length && !evidencias.length && !relaciones.length && !seguimientos.length)
    return avisar("No hay nada que exportar todavía.");

  const datos = {
    formato: "ses-campo",
    version_formato: 1,
    version_dominios: VERSION_DOMINIOS,
    exportado_en: ahora(),
    exportado_por: capturista(),
    entidades, evidencias, relaciones, seguimientos, observaciones,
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
   6. TRAYECTORIAS
   Un SEGUIMIENTO es un indicador aplicado de un cuerpo de origen a un cuerpo
   afectado (cuerpo A → cuerpo B), con su componente y su eje. Cada
   OBSERVACIÓN es una medición fechada de ese seguimiento. La app no
   interpreta un valor aislado: lee la trayectoria cuando hay datos mínimos.
   ======================================================================== */
const formSeguimiento = document.getElementById("f-seguimiento");
const infoIndicador = document.getElementById("info-indicador");

// Componente sugerido por familia. Es solo una sugerencia: el componente
// depende del cuerpo que se pone al centro, y se puede cambiar.
const COMPONENTE_SUGERIDO = { F1: "exposicion", F2: "sensibilidad", F3: "capacidad_adaptativa",
                              F4: "capacidad_adaptativa", F5: "capacidad_adaptativa" };
const CUERPO = { agua: "agua", bosque: "bosque", especie: "especie", comunidad: "comunidad", institucion: "institución" };

formSeguimiento.addEventListener("change", ev => {
  const f = formSeguimiento.elements;
  if (ev.target.name === "familia") {
    const familia = ev.target.value;
    f.indicador.innerHTML = `<option value="">— elegir indicador —</option>`;
    INDICADORES.filter(i => i.familia === familia).forEach(i =>
      f.indicador.add(new Option(`${i.variable}${i.unidad ? ` (${i.unidad})` : ""} · ${CUERPO[i.cuerpo] || i.cuerpo}`, i.id)));
    infoIndicador.hidden = true;
    const sugerido = formSeguimiento.querySelector(`input[name=componente][value=${COMPONENTE_SUGERIDO[familia]}]`);
    if (sugerido) sugerido.checked = true;
  }
  if (ev.target.name === "indicador") mostrarInfoIndicador(INDICADOR[ev.target.value]);
  // La relación se lee como frase: origen → indicador → afectado
  const nombre = sel => sel.selectedIndex > 0 ? sel.options[sel.selectedIndex].text.split(" (")[0] : "…";
  const ind = INDICADOR[f.indicador.value];
  document.getElementById("frase-seguimiento").textContent = (f.cuerpo_origen.value || f.cuerpo_afectado.value)
    ? `${nombre(f.cuerpo_origen)} → ${ind ? ind.variable.toLowerCase() : "…"} → ${nombre(f.cuerpo_afectado)}` : "";
});

function mostrarInfoIndicador(ind) {
  if (!ind) { infoIndicador.hidden = true; return; }
  const partes = [`<b>${etiqueta("direccion", ind.direccion)}</b>`];
  if (ind.nota) partes.push(escapar(ind.nota));
  if (ind.direccion === "ambigua" && ind.variable_complementaria) {
    const c = INDICADOR[ind.variable_complementaria];
    partes.push(`No se interpreta solo: requiere también el seguimiento de <b>${escapar(c ? c.variable : ind.variable_complementaria)}</b>.`);
  }
  partes.push(ind.umbral == null ? "Sin umbral definido todavía." : `Umbral: ${ind.umbral} ${escapar(ind.unidad)} (${escapar(ind.fuente_umbral || "fuente pendiente")})`);
  infoIndicador.innerHTML = partes.join("<br>");
  infoIndicador.classList.toggle("ambigua", ind.direccion === "ambigua");
  infoIndicador.hidden = false;
}

formSeguimiento.addEventListener("submit", async e => {
  e.preventDefault();
  if (!asegurarCapturista()) return;
  const f = formSeguimiento.elements;
  if (!INDICADOR[f.indicador.value]) return avisar("Elige un indicador.");
  await guardar("seguimientos", {
    id: crypto.randomUUID(),
    indicador: f.indicador.value,
    cuerpo_origen: f.cuerpo_origen.value,
    cuerpo_afectado: f.cuerpo_afectado.value,
    componente: f.componente.value,
    eje: f.eje.value,
    justificacion: f.justificacion.value.trim(),
    creado_por: capturista(),
    creado_en: ahora(),
  });
  formSeguimiento.reset();
  infoIndicador.hidden = true;
  document.getElementById("frase-seguimiento").textContent = "";
  document.getElementById("nuevo-seguimiento").open = false;
  avisar("Seguimiento creado. Ahora agrega observaciones.");
  mostrarSeguimientos();
});

/* ---- Lecturas de trayectoria (las que se pueden hacer en el teléfono) ----
   Tasa de cambio: pendiente por año, con mínimo 3 observaciones numéricas.
   Cruce de umbral: solo si el indicador tiene umbral con fuente.
   Recurrencia: eventos asociados en los últimos 12 meses.
   El tiempo de recuperación y el desfase se calcularán en escritorio. */
const MIN_OBS = 3;
const aNumero = v => { const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) ? n : null; };
const aAnios = fecha => new Date(fecha + "T00:00:00").getTime() / (365.25 * 864e5);

function leerTrayectoria(ind, obs, seguimientos, seg) {
  const lectura = { texto: "", clase: "neutra", detalle: [] };
  const eventos = obs.filter(o => (o.evento || o.evento_texto) &&
    new Date(o.fecha) >= new Date(Date.now() - 365 * 864e5)).length;
  if (eventos) lectura.detalle.push(`${eventos} evento(s) asociado(s) en los últimos 12 meses`);

  if (ind.direccion === "ambigua") {
    const c = INDICADOR[ind.variable_complementaria];
    const tiene = seguimientos.some(s => s.indicador === ind.variable_complementaria && s.cuerpo_afectado === seg.cuerpo_afectado);
    lectura.texto = "Sin lectura: indicador ambiguo";
    lectura.detalle.unshift(tiene ? `Léelo junto con «${c?.variable}» (ya tiene seguimiento).`
                                  : `Falta el seguimiento de «${c?.variable || ind.variable_complementaria}».`);
    return lectura;
  }
  if (ind.tipo_valor === "categoria") {
    const ultimo = obs[obs.length - 1];
    lectura.texto = obs.length ? `Último registro: ${ind.opciones?.[ultimo.valor] || ultimo.valor}` : "Sin observaciones";
    lectura.detalle.unshift("Indicador categórico: se lee como secuencia, no como tendencia.");
    return lectura;
  }
  const num = obs.map(o => ({ t: aAnios(o.fecha), v: aNumero(o.valor) })).filter(p => p.v !== null);
  if (num.length < MIN_OBS) {
    lectura.texto = `Registro: faltan ${MIN_OBS - num.length} observación(es) para leer la tendencia`;
    return lectura;
  }
  // Recta de mejor ajuste (mínimos cuadrados): su pendiente es la tasa de cambio por año
  const n = num.length, mt = num.reduce((s, p) => s + p.t, 0) / n, mv = num.reduce((s, p) => s + p.v, 0) / n;
  const den = num.reduce((s, p) => s + (p.t - mt) ** 2, 0);
  const pendiente = den ? num.reduce((s, p) => s + (p.t - mt) * (p.v - mv), 0) / den : 0;
  const lapso = num[n - 1].t - num[0].t;
  const cambioRelativo = Math.abs(pendiente * lapso) / (Math.abs(mv) || 1);
  const signo = pendiente > 0 ? "+" : "";
  const tasa = `${signo}${pendiente.toFixed(2)} ${ind.unidad ? ind.unidad.replace(/\/año$/, "") : ""} por año`.replace("  ", " ");

  if (cambioRelativo < 0.05) { lectura.texto = `Estable (${tasa})`; }
  else if (ind.direccion === "por_definir") { lectura.texto = `Cambia ${tasa} · dirección por definir`; }
  else {
    const empeora = (pendiente > 0) === (ind.direccion === "mas_es_peor");
    lectura.texto = `${empeora ? "Empeora" : "Mejora"}: ${tasa}`;
    lectura.clase = empeora ? "peor" : "mejor";
  }
  if (ind.umbral != null) {
    const arriba = num.filter(p => ind.direccion === "mas_es_mejor" ? p.v < ind.umbral : p.v > ind.umbral).length;
    lectura.detalle.push(arriba ? `${arriba} de ${n} observaciones del lado crítico del umbral` : "Sin cruces de umbral");
  } else lectura.detalle.push("Sin umbral definido");
  return lectura;
}

// Gráfica pequeña de la trayectoria (SVG dibujado a mano, sin librerías)
function grafica(ind, obs) {
  const W = 320, H = 84, m = 8;
  if (!obs.length) return `<svg class="grafica" viewBox="0 0 ${W} ${H}"><text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="#6e6259">Sin observaciones todavía</text></svg>`;
  const ts = obs.map(o => aAnios(o.fecha));
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  const x = t => t1 === t0 ? W / 2 : m + (t - t0) / (t1 - t0) * (W - 2 * m);
  if (ind.tipo_valor === "categoria") {
    const claves = Object.keys(ind.opciones || {});
    const y = v => m + (claves.indexOf(v) + 0.5) / Math.max(claves.length, 1) * (H - 2 * m);
    return `<svg class="grafica" viewBox="0 0 ${W} ${H}">` +
      obs.map(o => `<circle cx="${x(aAnios(o.fecha))}" cy="${y(o.valor)}" r="5" fill="#6a3a6c"><title>${o.fecha}: ${escapar(ind.opciones?.[o.valor] || o.valor)}</title></circle>`).join("") + `</svg>`;
  }
  const pts = obs.map(o => ({ t: aAnios(o.fecha), v: aNumero(o.valor), o })).filter(p => p.v !== null);
  const vs = pts.map(p => p.v);
  let v0 = Math.min(...vs), v1 = Math.max(...vs);
  if (ind.umbral != null) { v0 = Math.min(v0, ind.umbral); v1 = Math.max(v1, ind.umbral); }
  if (v0 === v1) { v0 -= 1; v1 += 1; }
  const y = v => H - m - (v - v0) / (v1 - v0) * (H - 2 * m);
  const linea = pts.map(p => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const umbral = ind.umbral != null ? `<line x1="0" x2="${W}" y1="${y(ind.umbral)}" y2="${y(ind.umbral)}" stroke="#a3402a" stroke-dasharray="4 4"/>` : "";
  return `<svg class="grafica" viewBox="0 0 ${W} ${H}">${umbral}
    <polyline points="${linea}" fill="none" stroke="#55761a" stroke-width="2.5" stroke-linejoin="round"/>` +
    pts.map(p => `<circle cx="${x(p.t)}" cy="${y(p.v)}" r="${p.o.evento || p.o.evento_texto ? 5.5 : 4}" fill="${p.o.evento || p.o.evento_texto ? "#6a3a6c" : "#55761a"}"><title>${p.o.fecha}: ${escapar(p.o.valor)}</title></circle>`).join("") +
    `<text x="${m}" y="11" font-size="10" fill="#6e6259">${v1}</text><text x="${m}" y="${H - 1}" font-size="10" fill="#6e6259">${v0}</text></svg>`;
}

async function mostrarSeguimientos() {
  const [seguimientos, observaciones, entidades] = await Promise.all(["seguimientos", "observaciones", "entidades"].map(leerTodo));
  const nombre = Object.fromEntries(entidades.map(e => [e.id, e.nombre]));
  const lista = document.getElementById("lista-seguimientos");
  if (!seguimientos.length) {
    lista.innerHTML = `<p class="vacio">Aún no hay seguimientos. ${entidades.length < 1 ? "Primero registra al menos una entidad." : "Crea el primero arriba."}</p>`;
    return;
  }
  seguimientos.sort((a, b) => a.creado_en.localeCompare(b.creado_en));
  lista.innerHTML = seguimientos.map(seg => {
    const ind = INDICADOR[seg.indicador] || { variable: seg.indicador, unidad: "", direccion: "por_definir" };
    const obs = observaciones.filter(o => o.seguimiento_id === seg.id).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const lec = leerTrayectoria(ind, obs, seguimientos, seg);
    const valorLegible = o => ind.tipo_valor === "categoria" ? (ind.opciones?.[o.valor] || o.valor) : `${o.valor} ${ind.unidad || ""}`;
    return `<article class="seguimiento">
      <h2>${escapar(ind.variable)}</h2>
      <p class="relacion">${escapar(nombre[seg.cuerpo_origen] || "?")} → ${escapar(nombre[seg.cuerpo_afectado] || "?")}</p>
      <div class="etiquetas">
        <span class="etiqueta">${escapar(seg.indicador)}</span>
        <span class="etiqueta">${etiqueta("componente", seg.componente)}</span>
        <span class="etiqueta uva">${etiqueta("eje", seg.eje)}</span>
      </div>
      ${grafica(ind, obs)}
      <p class="lectura ${lec.clase}">${escapar(lec.texto)}</p>
      ${lec.detalle.length ? `<p class="detalle-lectura">${lec.detalle.map(escapar).join(" · ")}</p>` : ""}
      <div class="acciones">
        <button class="secundario" data-observar="${seg.id}">+ Observación</button>
        <button class="secundario" data-historial="${seg.id}">Historial (${obs.length})</button>
        <button class="secundario" data-borrar-seg="${seg.id}">Borrar</button>
      </div>
      <ul class="historial" id="hist-${seg.id}" hidden>
        ${obs.slice().reverse().map(o => `<li><span>${o.fecha} · <b>${escapar(valorLegible(o))}</b> · ${etiqueta("tipo_fuente", o.tipo_fuente)}${o.evento ? " · " + etiqueta("amenaza", o.evento) : ""}${o.evento_texto ? " · " + escapar(o.evento_texto) : ""}</span><button data-borrar-obs="${o.id}">Borrar</button></li>`).join("") || `<li class="vacio">Sin observaciones</li>`}
      </ul>
    </article>`;
  }).join("");
}

// Botones dentro de las tarjetas (un solo oyente para toda la lista)
document.getElementById("lista-seguimientos").addEventListener("click", async ev => {
  const b = ev.target.closest("button");
  if (!b) return;
  if (b.dataset.observar) abrirObservacion(b.dataset.observar);
  if (b.dataset.historial) { const h = document.getElementById(`hist-${b.dataset.historial}`); h.hidden = !h.hidden; }
  if (b.dataset.borrarObs) {
    if (!confirm("¿Borrar esta observación del teléfono?")) return;
    await borrar("observaciones", b.dataset.borrarObs);
    mostrarSeguimientos();
  }
  if (b.dataset.borrarSeg) {
    const obs = (await leerTodo("observaciones")).filter(o => o.seguimiento_id === b.dataset.borrarSeg);
    if (obs.length) return avisar("Este seguimiento tiene observaciones; bórralas primero desde el historial.");
    if (!confirm("¿Borrar este seguimiento?")) return;
    await borrar("seguimientos", b.dataset.borrarSeg);
    mostrarSeguimientos();
  }
});

/* ---- Hoja para capturar una observación ---- */
const hoja = document.getElementById("hoja-observacion");
const formObs = document.getElementById("f-observacion");
let seguimientoActual = null;

async function abrirObservacion(idSeguimiento) {
  const seg = (await leerTodo("seguimientos")).find(s => s.id === idSeguimiento);
  const ind = INDICADOR[seg.indicador];
  seguimientoActual = seg;
  formObs.reset();
  document.getElementById("consentimiento-obs").hidden = true;
  document.getElementById("titulo-observacion").textContent = ind.variable;
  document.getElementById("sub-observacion").textContent = `${etiqueta("familia", ind.familia)} · ${etiqueta("direccion", ind.direccion)}`;
  formObs.elements.fecha.value = new Date().toISOString().slice(0, 10);
  // El campo de valor se adapta al indicador: número con unidad, u opciones
  document.getElementById("campo-valor").innerHTML = ind.tipo_valor === "categoria"
    ? `<h3>Valor</h3><div class="fichas">${Object.entries(ind.opciones).map(([c, t]) =>
        `<label class="ficha"><input type="radio" name="valor" value="${c}" required><span>${escapar(t)}</span></label>`).join("")}</div>`
    : `<label class="campo">Valor <span class="unidad">${escapar(ind.unidad || "")}</span>
         <input name="valor" inputmode="decimal" required placeholder="Ej. 2.5"></label>`;
  hoja.showModal();
}
document.getElementById("b-cancelar-obs").addEventListener("click", () => hoja.close());

// Un testimonio exige consentimiento, igual que una evidencia
formObs.addEventListener("change", ev => {
  if (ev.target.name === "tipo_fuente")
    document.getElementById("consentimiento-obs").hidden = ev.target.value !== "testimonial";
});

formObs.addEventListener("submit", async e => {
  e.preventDefault();
  if (!asegurarCapturista()) return;
  const f = formObs.elements;
  const ind = INDICADOR[seguimientoActual.indicador];
  const valor = String(f.valor.value).trim();
  if (ind.tipo_valor !== "categoria" && aNumero(valor) === null) return avisar("El valor debe ser un número.");
  if (f.tipo_fuente.value === "testimonial" && (!f.consentimiento.value || f.consentimiento.value === "retirado"))
    return avisar("Un testimonio necesita consentimiento.");
  await guardar("observaciones", {
    id: crypto.randomUUID(),
    seguimiento_id: seguimientoActual.id,
    fecha: f.fecha.value,
    valor,
    fuente: f.fuente.value.trim(),
    tipo_fuente: f.tipo_fuente.value,
    confianza: f.confianza.value,
    evento: f.amenaza.value || "",
    evento_texto: f.evento_texto.value.trim(),
    nota: f.nota.value.trim(),
    consentimiento: f.tipo_fuente.value === "testimonial" ? f.consentimiento.value : "",
    capturado_por: capturista(),
    capturado_en: ahora(),
  });
  hoja.close();
  avisar("Observación guardada.");
  mostrarSeguimientos();
});

/* ========================================================================
   ARRANQUE
   ======================================================================== */
(async () => {
  actualizarEstadoRed();
  await cargarDominios();
  construirLocalidad();
  await refrescarListasDeEntidades();
  // Pide al navegador que no borre estos datos si el teléfono se queda sin espacio
  if (navigator.storage?.persist) navigator.storage.persist();
  // El "service worker" guarda la app para que abra sin señal
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
})();
