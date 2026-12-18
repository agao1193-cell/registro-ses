/* zip.js — Arma un archivo .zip sin compresión, sin depender de internet.
   Un .zip es una lista de archivos, cada uno con un encabezado, más un índice
   al final. No comprimimos porque fotos, audio y video ya vienen comprimidos. */

const ZIP = (() => {
  // Tabla para calcular el CRC-32, la "huella" que el .zip usa para verificar cada archivo
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    tabla[n] = c >>> 0;
  }
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = tabla[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  /* archivos: lista de { nombre: "medios/abc.jpg", datos: Uint8Array } */
  function crear(archivos) {
    const codificador = new TextEncoder();
    const partes = [];
    const indice = [];
    let posicion = 0;

    for (const a of archivos) {
      const nombre = codificador.encode(a.nombre);
      const crc = crc32(a.datos);
      const tam = a.datos.length;

      const encabezado = new DataView(new ArrayBuffer(30));
      encabezado.setUint32(0, 0x04034b50, true);   // firma "archivo local"
      encabezado.setUint16(4, 20, true);           // versión necesaria
      encabezado.setUint16(6, 0x0800, true);       // nombres en UTF-8 (acentos)
      encabezado.setUint16(8, 0, true);            // sin compresión
      encabezado.setUint32(14, crc, true);
      encabezado.setUint32(18, tam, true);
      encabezado.setUint32(22, tam, true);
      encabezado.setUint16(26, nombre.length, true);
      partes.push(new Uint8Array(encabezado.buffer), nombre, a.datos);

      const central = new DataView(new ArrayBuffer(46));
      central.setUint32(0, 0x02014b50, true);      // firma "índice central"
      central.setUint16(4, 20, true);
      central.setUint16(6, 20, true);
      central.setUint16(8, 0x0800, true);
      central.setUint32(16, crc, true);
      central.setUint32(20, tam, true);
      central.setUint32(24, tam, true);
      central.setUint16(28, nombre.length, true);
      central.setUint32(42, posicion, true);       // dónde empieza este archivo
      indice.push(new Uint8Array(central.buffer), nombre);

      posicion += 30 + nombre.length + tam;
    }

    const tamIndice = indice.reduce((s, p) => s + p.length, 0);
    const fin = new DataView(new ArrayBuffer(22));
    fin.setUint32(0, 0x06054b50, true);            // firma "fin del índice"
    fin.setUint16(8, archivos.length, true);
    fin.setUint16(10, archivos.length, true);
    fin.setUint32(12, tamIndice, true);
    fin.setUint32(16, posicion, true);

    return new Blob([...partes, ...indice, new Uint8Array(fin.buffer)], { type: "application/zip" });
  }

  return { crear };
})();
