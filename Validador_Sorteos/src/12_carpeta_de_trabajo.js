/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 12 · Carpeta de trabajo
   ──────────────────────────────────────────────────────────────────────────
   Guardar solo en una carpeta del computador (OneDrive): el respaldo .json cada 15 s y los Excel 30 s
   después del último cambio.
   Usa:  guardar() (4) y exportar (11).
   Deja: respaldoCarpeta(), autoExcel().
   ══════════════════════════════════════════════════════════════════════════ */

/* ======================= CARPETA DE TRABAJO (OneDrive) ======================= */
const CARPETA = { h: null, ok: false };
// Al arrancar, recupera la carpeta de trabajo guardada y su permiso (si no hay permiso, lo pide al primer clic).
async function cargarCarpeta() {
  try {
    const r = await DB.get("__carpeta__");
    if (r && r.h) { CARPETA.h = r.h; CARPETA.ok = (await r.h.queryPermission({ mode: "readwrite" })) === "granted"; }
  } catch (e) { CARPETA.ok = false; }
  pintarCarpeta();
  // el navegador solo deja pedir el permiso tras un clic: se pide con el primero que hagas en la página
  if (CARPETA.h && !CARPETA.ok) {
    const f = ev => {
      document.removeEventListener("pointerdown", f, true);
      if (!CARPETA.ok && !(ev.target.closest && ev.target.closest("#bCarpeta"))) pedirPermiso();
    };
    document.addEventListener("pointerdown", f, true);
  }
}
// Pinta el botón de la carpeta: conectada, sin permiso (rojo) o con un archivo ocupado.
function pintarCarpeta() {
  const b = $("#bCarpeta");
  if (!CARPETA.h) { b.classList.add("oculto"); return; }
  b.classList.remove("oculto");
  b.textContent = !CARPETA.ok ? `⚠ Carpeta ${CARPETA.h.name} sin conectar: clic aquí` : CARPETA.ocupado ? `✓ ${CARPETA.h.name} · un archivo ocupado` : `✓ Guardando en ${CARPETA.h.name}`;
  b.classList.toggle("prim", !CARPETA.ok);
  b.classList.toggle("alerta-carpeta", !CARPETA.ok);
  b.title = CARPETA.ok
    ? [CARPETA.ocupado ? `⚠ ${CARPETA.ocupado.nombre} estaba ocupado a las ${CARPETA.ocupado.hora} (abierto en Excel o sincronizando). Se reintenta solo.` : "", CARPETA.ultimoJson, CARPETA.ultimo, "Se guardan solos: el respaldo cada 15 s y los Excel del sorteo y la programación 30 s después del último cambio. Clic para cambiar la carpeta."].filter(Boolean).join("\n")
    : "El navegador pide confirmar el permiso de la carpeta al abrir el archivo. Haz clic (aquí o en cualquier parte) y acepta; si te ofrece \"Permitir en cada visita\", escógelo para no volver a confirmarlo.";
}
// Pide al navegador el permiso de escritura de la carpeta (necesita un clic del usuario).
async function pedirPermiso() {
  try { CARPETA.ok = (await CARPETA.h.requestPermission({ mode: "readwrite" })) === "granted"; } catch (e) { CARPETA.ok = false; }
  pintarCarpeta();
  if (CARPETA.ok) { toast("Carpeta reconectada: se guarda sola otra vez."); if (APP.rec) { respaldoCarpeta(APP.rec, true); autoExcel(APP.rec); } guardarReglas(); }
}
// Deja escoger la carpeta de trabajo (o desconectarla) y empieza a guardar ahí respaldo, Excel y configuración.
async function elegirCarpeta() {
  if (!window.showDirectoryPicker) {
    await dialogo("Carpeta de trabajo", "<p>Este navegador no deja escoger una carpeta. Abre el archivo con Chrome o Edge.</p><p class=\"nota\">Mientras tanto, los Excel se descargan y puedes usar Archivo → Descargar respaldo.</p>", [{ t: "Entendido", prim: true }]);
    return;
  }
  const html = `<p>Escoge una carpeta, por ejemplo una de OneDrive. La herramienta guarda ahí sola, en una carpeta por base:</p>
    <ul style="margin:6px 0 10px 18px;padding:0"><li>los Excel del sorteo y de la programación,</li><li>una copia de seguridad de tu trabajo (archivo <b>RESPALDO_SORTEO…</b>) cada vez que cambias algo.</li></ul>
    <p class="nota">Con esa copia puedes seguir trabajando en otro computador: Archivo → Cargar respaldo. Cada vez que abras la herramienta, haz clic en "Reconectar carpeta" para que siga guardando.</p>
    ${CARPETA.h ? `<p>Carpeta actual: <b>${esc(CARPETA.h.name)}</b></p>` : ""}`;
  const bot = [{ t: "Cancelar" }, ...(CARPETA.h ? [{ t: "Dejar de usar la carpeta" }] : []), { t: "Escoger carpeta", prim: true }];
  const r = await dialogo("Carpeta de trabajo", html, bot);
  if (r <= 0) return;
  if (CARPETA.h && r === 1) { CARPETA.h = null; CARPETA.ok = false; await DB.borrar("__carpeta__").catch(() => {}); pintarCarpeta(); toast("Los Excel se volverán a descargar."); return; }
  try {
    const h = await window.showDirectoryPicker({ id: "sorteos", mode: "readwrite" });
    CARPETA.h = h; CARPETA.ok = true;
    await DB.put({ clave: "__carpeta__", h });
  } catch (e) { if (e.name !== "AbortError") toast("No se pudo usar esa carpeta."); return; }
  pintarCarpeta();
  if (APP.rec) { respaldoCarpeta(APP.rec, true); autoExcel(APP.rec); }
  guardarReglas();
  toast(`Carpeta de trabajo: ${CARPETA.h.name}. Desde ahora se guarda sola.`);
}
// Escribe un archivo en la carpeta de trabajo. Si falla, distingue: sin permiso o carpeta movida -> desconecta;
// archivo ocupado (abierto en Excel, OneDrive) -> sigue conectada, avisa y se reintenta. Devuelve true si escribió.
async function escribirEnCarpeta(sub, nombre, datos) {
  if (!CARPETA.h || !CARPETA.ok) return false;
  let w = null;
  try {
    const dir = sub ? await CARPETA.h.getDirectoryHandle(sub, { create: true }) : CARPETA.h;
    const fh = await dir.getFileHandle(nombre, { create: true });
    w = await fh.createWritable(); await w.write(datos); await w.close();
    if (CARPETA.ocupado && CARPETA.ocupado.nombre === nombre) { CARPETA.ocupado = null; pintarCarpeta(); }
    return true;
  } catch (e) {
    console.error(e);
    if (w) try { await w.abort(); } catch (e2) {}
    // ¿se perdió el permiso o la carpeta, o solo ese archivo está ocupado (abierto en Excel, OneDrive sincronizando)?
    let perm = "denied";
    try { perm = await CARPETA.h.queryPermission({ mode: "readwrite" }); } catch (e2) {}
    if (perm === "granted" && e.name === "NotFoundError") {
      try { for await (const _ of CARPETA.h.keys()) break; } catch (e3) { perm = "perdida"; }
    }
    if (perm !== "granted") {
      CARPETA.ok = false; pintarCarpeta();
      toast(perm === "perdida" ? "La carpeta de trabajo ya no está donde estaba (¿la movieron o borraron?). Escógela de nuevo." : "El navegador quitó el permiso de la carpeta. Haz clic en el botón rojo para reconectarla.");
      return false;
    }
    const hora = new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
    const yaAvisado = CARPETA.ocupado && CARPETA.ocupado.nombre === nombre && Date.now() - CARPETA.ocupado.t < 5 * 60000;
    CARPETA.ocupado = { nombre, hora, t: yaAvisado ? CARPETA.ocupado.t : Date.now() };
    pintarCarpeta();
    if (!yaAvisado) toast(`No pude guardar ${nombre} porque está abierto en Excel (o OneDrive lo está subiendo). Ciérralo y lo intento otra vez en un minuto.`);
    return false;
  }
}
const tResp = {}, ultResp = {}, tExcel = {};
// cada vez que hay cambios, a los 30 s se rehacen en la carpeta el Excel del sorteo del mes y el de la programación
function autoExcel(rec) {
  if (!CARPETA.ok || !rec) return;
  clearTimeout(tExcel[rec.clave]);
  tExcel[rec.clave] = setTimeout(async () => {
    if (APP.rec !== rec || APP.ver) return;
    try {
      const hora = () => new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
      const ok1 = await escribirEnCarpeta(rec.base, `SORTEO_${sufijoUnidad(rec)}_${rec.mes}_PROYECCION.xlsx`, await libroSorteo(diasDelMes(), true));
      let ok2 = true;
      if (rec.prog && personas(unidad(rec)).length) ok2 = await escribirEnCarpeta(rec.base, `PROG_${sufijoUnidad(rec)}_${rec.mes}.xlsx`, await libroProg());
      if (ok1 && ok2) { CARPETA.ultimo = `Excel guardados en ${CARPETA.h.name}/${rec.base} a las ${hora()}`; pintarCarpeta(); }
      else if (CARPETA.ok) setTimeout(() => autoExcel(rec), 30000);   // archivo ocupado: otro intento en ~1 min
    } catch (e) { console.error(e); }
  }, 30000);
}
// Escribe el respaldo JSON de la proyección en la carpeta, como mucho cada 15 s (ya = sin esperar).
function respaldoCarpeta(rec, ya) {
  if (!CARPETA.ok || !rec) return;
  clearTimeout(tResp[rec.clave]);
  const espera = ya ? 0 : Math.max(0, 15000 - (Date.now() - (ultResp[rec.clave] || 0)));
  tResp[rec.clave] = setTimeout(async () => {
    ultResp[rec.clave] = Date.now();
    if (await escribirEnCarpeta(rec.base, `RESPALDO_SORTEO_${sufijoUnidad(rec)}_${rec.mes}.json`, JSON.stringify(rec)))
      { CARPETA.ultimoJson = `Respaldo en ${CARPETA.h.name}/${rec.base} a las ${new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}`; pintarCarpeta(); }
    else if (CARPETA.ok) { ultResp[rec.clave] = Date.now() + 45000; respaldoCarpeta(rec); }   // ocupado: otro intento en ~1 min
  }, espera);
}

