/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 33 · Operación de la base (el escáner)
   ──────────────────────────────────────────────────────────────────────────
   La base edita una COPIA del libro del sorteo y otra de la programación en una carpeta compartida de
   OneDrive. ShiftLink las enlaza (el link, para abrirlas en línea, y el mismo archivo en el PC, que OneDrive
   mantiene al día) y las lee como un escáner:
   - Solo lee: nunca escribe en esas copias.
   - Cada minuto mira si el archivo cambió (fecha de modificación) y, si cambió, lo vuelve a leer.
   - Copia tal cual el texto de cada celda (nombres, horarios, códigos), sin colores.
   - Del sorteo solo lee las hojas con nombre de número (1, 01, 11…).
   - Lo que no entiende queda marcado "Revisar" (cuadrito amarillo): horario mal escrito, nombre que no está
     en el personal, vuelo que no está en el manning, texto desconocido, vuelo fuera del turno.
   Lo leído queda en rec.operacion.{sorteo,prog}; los archivos enlazados (FileSystemFileHandle) en la base
   local con la clave "__copia__<clave>|<tipo>".
   Usa:  leerLibro (5), núcleo (1), personas (14), guardar (4).
   Deja: OPER, opRec, leerCopia, interpretarDia, opProgPersonas, htmlBarraOper, bindBarraOper,
         renderDiaOperacion, renderProgOperacion, abrirCopias.
   ══════════════════════════════════════════════════════════════════════════ */

const OPER = { h: {}, link: {}, cargado: null, sinPermiso: {}, leyendo: {} };
const TIPOS_COPIA = { sorteo: "Sorteo", prog: "Programación" };
const opRec = () => (APP.rec.operacion ||= {});
const claveCopia = tipo => `__copia__${APP.rec.clave}|${tipo}`;
let cacheOper = {};

// Recupera los archivos enlazados del mes abierto (una vez por mes abierto).
async function cargarCopias() {
  if (!APP.rec || OPER.cargado === APP.rec.clave) return;
  OPER.cargado = APP.rec.clave; OPER.h = {}; OPER.sinPermiso = {};
  for (const t of Object.keys(TIPOS_COPIA)) {
    try { const r = await DB.get(claveCopia(t)); OPER.h[t] = (r && r.h) || null; } catch (e) { OPER.h[t] = null; }
  }
}
// Guarda solo lo leído (sin reescribir los Excel de la proyección).
async function guardarOper() {
  try { await DB.put(APP.rec); respaldoCarpeta(APP.rec); } catch (e) { console.error(e); }
}
const horaOp = iso => iso ? new Date(iso).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) : "";
const textoOp = v => (v instanceof Date ? SC.hhmm(SC.aMinutos(v)) : SC.norm(SC.valorCelda(v)));

/* ---------------- lectores (tal cual) ---------------- */
// Libro del sorteo: hojas con nombre de número; columnas CONCECUTIVO · NOMBRE · HORARIOS · 96 franjas.
function leerSorteoOperacion(wb) {
  const dias = {}, mes = diasDelMes();
  for (const ws of wb.worksheets) {
    const nombre = String(ws.name).trim();
    if (!/^\d{1,2}$/.test(nombre)) continue;
    const d = nombre.padStart(2, "0");
    if (!mes.includes(d)) continue;
    let hc = null;
    ws.getRow(1).eachCell((c, i) => { if (SC.up(SC.valorCelda(c.value)) === "HORARIOS") hc = i; });
    if (!hc) continue;
    const filas = [];
    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r), tx = c => textoOp(row.getCell(c).value);
      // el bloque "RESUMEN DEL DÍA" del final de la hoja no son filas de personas
      if (/^RESUMEN DEL D[IÍ]A/.test(SC.up(tx(1)))) break;
      // celdas combinadas que vienen de las columnas del manning (A:F) tampoco
      const c0 = row.getCell(hc - 2); if (c0.isMerged && c0.master && c0.master.col < hc - 2) continue;
      const consec = tx(hc - 2), nombreP = tx(hc - 1), horario = tx(hc), celdas = {};
      for (let s = 0; s < SC.NF; s++) { const t = tx(hc + 1 + s); if (t) celdas[s] = t; }
      if (!consec && !nombreP && !horario && !Object.keys(celdas).length) continue;
      filas.push({ r, consec, nombre: nombreP, horario, celdas });
    }
    dias[d] = filas;
  }
  return Object.keys(dias).length ? { dias } : null;
}
// Libro de la programación: la hoja con "APELLIDOS Y NOMBRE" en la fila 2 y las fechas en la fila 1.
const FIN_PROG = ["TURNOS DISPONIBLES", "DESCANSOS DEL DÍA", "PERSONAS CON TURNO", "CON NOVEDAD", "TURNOS DEL SORTEO SIN PERSONA"];
function leerProgOperacion(wb) {
  for (const ws of wb.worksheets) {
    const enc = {};
    ws.getRow(2).eachCell((c, i) => { enc[SC.up(SC.valorCelda(c.value))] = i; });
    const cNom = enc["APELLIDOS Y NOMBRE"]; if (!cNom) continue;
    const cols = {};
    ws.getRow(1).eachCell((c, i) => {
      const v = c.value; let iso = null;
      if (v instanceof Date) iso = v.toISOString().slice(0, 10);
      else { const m = String(SC.valorCelda(v) || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
      if (iso) cols[i] = iso;
    });
    if (!Object.keys(cols).length) continue;
    const filas = [];
    for (let r = 3; r <= ws.rowCount; r++) {
      const row = ws.getRow(r), tx = c => textoOp(row.getCell(c).value);
      const nombre = tx(cNom);
      if (FIN_PROG.includes(SC.up(nombre))) break;
      const celdas = {};
      for (const [c, iso] of Object.entries(cols)) { const t = tx(+c); if (t) celdas[iso] = t; }
      if (!nombre && !Object.keys(celdas).length) continue;
      filas.push({ r, codigo: enc["CODIGO EMPRESARIAL"] ? tx(enc["CODIGO EMPRESARIAL"]) : "", cedula: enc["CEDULA"] ? tx(enc["CEDULA"]) : "", nombre, celdas });
    }
    return { hoja: ws.name, cols: Object.values(cols).sort(), filas };
  }
  return null;
}

/* ---------------- leer una copia ---------------- */
// Lee la copia enlazada si cambió (o siempre, con forzar). silencioso: sin pedir permiso ni avisar.
async function leerCopia(tipo, forzar, silencioso) {
  await cargarCopias();
  const h = OPER.h[tipo]; if (!h || OPER.leyendo[tipo]) return false;
  OPER.leyendo[tipo] = true;
  try {
    let perm = "granted";
    try { perm = await h.queryPermission({ mode: "read" }); } catch (e) {}
    if (perm !== "granted") {
      if (silencioso) { OPER.sinPermiso[tipo] = true; return false; }
      try { perm = await h.requestPermission({ mode: "read" }); } catch (e) { perm = "denied"; }
      if (perm !== "granted") { toast("Sin permiso para leer la copia de la base."); return false; }
    }
    OPER.sinPermiso[tipo] = false;
    const file = await h.getFile();
    const o = (opRec()[tipo] ||= {});
    if (!forzar && o.mod === file.lastModified && o.leido) return false;
    const datos = tipo === "sorteo" ? leerSorteoOperacion(await leerLibro(file)) : leerProgOperacion(await leerLibro(file));
    if (!datos) { if (!silencioso) toast(tipo === "sorteo" ? "La copia no tiene hojas de día (1, 2…) con la columna HORARIOS." : "La copia no tiene la hoja de la programación (APELLIDOS Y NOMBRE y fechas)."); return false; }
    const antes = tipo === "sorteo" ? diasConCambios() : null;
    if (tipo === "sorteo") o.dias = datos.dias; else { o.hoja = datos.hoja; o.cols = datos.cols; o.filas = datos.filas; }
    Object.assign(o, { archivo: file.name, mod: file.lastModified, leido: new Date().toISOString() });
    cacheOper = {};
    // la copia perdió los cambios de la base (se reemplazó por el libro proyectado): avisar
    if (antes && antes.length >= 2 && !diasConCambios().length) o.alertaReemplazo = { fecha: o.leido, dias: antes };
    else if (tipo === "sorteo") delete o.alertaReemplazo;
    await guardarOper();
    if (!silencioso) toast(`${TIPOS_COPIA[tipo]} de la operación leído a las ${horaOp(o.leido)}.`);
    if (["PROG", "RES"].includes(APP.dia) || /^\d+$/.test(APP.dia || "")) render();
    return true;
  } catch (e) {
    console.error(e);
    if (!silencioso) toast(`No se pudo leer la copia: ${e.message}`);
    return false;
  } finally { OPER.leyendo[tipo] = false; }
}
// Revisa cada minuto (con la página a la vista) si alguna copia cambió.
setInterval(() => {
  if (!APP.rec || APP.ver || document.hidden) return;
  for (const t of Object.keys(TIPOS_COPIA)) leerCopia(t, false, true);
}, 60000);

/* ---------------- interpretar ---------------- */
const ETIQUETAS_OP = /^(PER|PERC|CARGA|RELEVO|TERNA|DESCANSO|ALMUERZO|BREAK)\b/;
// Nombre normalizado: mayúsculas, sin tildes (la Ñ se conserva), sin el estado entre paréntesis ni signos.
const normNombre = s => SC.up(s || "").replace(/\([^)]*\)\s*$/, "").replace(/Ñ/g, "\u0001").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/\u0001/g, "Ñ").replace(/[^A-ZÑ ]/g, " ").replace(/\s+/g, " ").trim();
// Distancia de edición (para "JENNIFER" ≈ "JENIFER").
function distEdicion(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// Una palabra escrita corresponde a una del nombre completo: igual, una letra de diferencia (palabras de 5+ letras) o una inicial.
const palabraIgual = (w, x) => w === x || (w.length >= 5 && x.length >= 5 && distEdicion(w, x) <= 1) || (w.length === 1 && x.startsWith(w));
// ¿Todas las palabras escritas están en el nombre completo (cada una en una palabra distinta)?
function contenidoEn(ws, xs) {
  const usadas = new Set();
  return ws.every(w => { const i = xs.findIndex((x, k) => !usadas.has(k) && palabraIgual(w, x)); if (i < 0) return false; usadas.add(i); return true; });
}
// Lo que decidió la persona sobre un nombre escrito corto: { "<NOMBRE ESCRITO>": id de la persona | "-" (no es nadie) }.
const aliasBase = () => ((APP.reglas.aliasNombres ||= {})[SC.up(unidad())] ||= {});
function decidirNombre(escrito, pid) {
  const k = normNombre(escrito); if (!k) return;
  aliasBase()[k] = pid || "-";
  guardarReglas(); cacheOper = {}; render();
  toast(pid ? `Listo: "${escrito}" es ${(personas().find(p => p.id === pid) || {}).nombre || ""}. Se recuerda para los demás días.` : `Listo: no se vuelve a preguntar por "${escrito}".`);
}
// Busca a la persona por el nombre escrito en la copia:
// 1) lo que ya decidiste (Aceptar / Rechazar); 2) igual; 3) nombre corto: todas sus palabras (2 o más) están en el
//    nombre de UNA sola persona, aceptando una letra de diferencia o una inicial → se toma solo (auto);
// 4) parecido (2+ palabras en común, o una sola palabra que solo está en una persona) → sugerencia para Aceptar / Rechazar.
function buscarPersonaOp(nombre) {
  const n = normNombre(nombre); if (!n || n === "SIN ASIGNAR") return { vacio: true };
  const ps = personas(); if (!ps.length) return { sinPersonal: true };
  const dec = aliasBase()[n];
  if (dec === "-") return { noEsta: true, rechazada: true };
  if (dec) { const p = ps.find(x => x.id === dec); if (p) return { p, alias: true }; }
  const ws = n.split(" "), lista = ps.map(p => ({ p, xs: normNombre(p.nombre).split(" ").filter(Boolean) })).filter(x => x.xs.length);
  const exacto = lista.find(x => x.xs.join(" ") === n || (x.xs.length === ws.length && contenidoEn(ws, x.xs) && ws.every(w => x.xs.includes(w))));
  if (exacto) return { p: exacto.p };
  const cont = lista.filter(x => contenidoEn(ws, x.xs));
  if (ws.length >= 2 && cont.length === 1) return { p: cont[0].p, auto: true };
  if (ws.length === 1 && cont.length === 1) return { sugerida: cont[0].p };
  if (cont.length > 1) return { sugerida: cont[0].p, varias: cont.length };
  let mejor = null, max = 0;
  for (const x of lista) { const c = ws.filter(w => x.xs.some(y => palabraIgual(w, y))).length; if (c > max) { max = c; mejor = x.p; } }
  return max >= 2 ? { sugerida: mejor } : { noEsta: true };
}
// Un día de la copia, interpretado: piezas por fila, conteo por vuelo y cuadrito, y lo que hay que revisar.
// La lectura guardada vale mientras no cambie la copia, el personal, los nombres decididos, las novedades o los tránsitos.
function firmaOper() {
  const o = APP.rec.operacion || {};
  return [o.sorteo && o.sorteo.leido, o.prog && o.prog.leido, personas().length, JSON.stringify(aliasBase()).length, (APP.rec.novedades || []).length, Object.keys(APP.rec.transitos || {}).length, APP.rec.mes].join("|");
}
function cacheVigente() { const f = firmaOper(); if (cacheOper.__firma !== f) cacheOper = { __firma: f }; }
function interpretarDia(d) {
  cacheVigente();
  const k = "d" + d; if (cacheOper[k]) return cacheOper[k];
  const op = opRec().sorteo, filasOp = op && op.dias && op.dias[d];
  if (!filasOp) return null;
  const vs = vuelosDia(d).filter(v => !v.cancelado && !v.excluido);
  const porNum = {}; vs.forEach(v => { if (v.num !== null) (porNum[v.num] ||= []).push(v); });
  const conteo = {}; vs.forEach(v => { conteo[v.id] = new Array(SC.NF).fill(0); });
  const revisar = [], filas = [];
  filasOp.forEach((f, i) => {
    const ant = SC.up(f.consec) === "ANTERIOR";
    const h = SC.leerHorario(f.horario, ant, cfg());
    const rev = [];
    const horTxt = SC.up(f.horario);
    if (f.horario && !h.valido && !h.estado) rev.push(`El horario "${f.horario}" no se entiende.`);
    else if (h.valido && !ant && !/\d\s*A\s*\d/.test(horTxt)) rev.push(`El horario "${f.horario}" no tiene la A entre las horas.`);
    const per = ant ? { vacio: true } : buscarPersonaOp(f.nombre);
    if (per.sugerida) rev.push({ txt: `"${f.nombre}" no está así en el personal. ¿Es ${per.sugerida.nombre}?${per.varias ? ` (hay ${per.varias} parecidas)` : ""}`, escrito: f.nombre, pid: per.sugerida.id });
    else if (per.noEsta && !per.rechazada) rev.push({ txt: `"${f.nombre}" no está en el personal de ${nombreUnidad(APP.rec.clave)}.`, escrito: f.nombre, ignorar: true });
    const piezas = [], fueraV = new Set(), raros = new Set(), noManning = new Set();
    for (const [sk, txt] of Object.entries(f.celdas)) {
      const s = +sk;
      for (const parte of txt.split("//").map(x => x.trim()).filter(Boolean)) {
        const U = SC.up(parte), ojt = /^OJT\b/.test(U), resto = ojt ? U.replace(/^OJT\s*/, "") : U;
        if (!ojt && ETIQUETAS_OP.test(resto) && !SC.numerosCelda(resto).length) { piezas.push({ s, txt: parte, tipo: "etiqueta" }); continue; }
        const nums = SC.numerosCelda(resto);
        if (!nums.length) { if (!ETIQUETAS_OP.test(resto)) raros.add(parte); piezas.push({ s, txt: parte, tipo: "raro" }); continue; }
        for (const n of nums) {
          const v = (porNum[n] || [])[0];
          if (!v) { noManning.add(String(n)); piezas.push({ s, txt: parte, tipo: "nomanning" }); continue; }
          piezas.push({ s, txt: parte, tipo: ojt ? "ojt" : "vuelo", fid: v.id });
          if (!ojt) conteo[v.id][s]++;
          if (h.valido && !ant && !SC.enTurno(h, s)) fueraV.add(v.codigo);
        }
      }
    }
    noManning.forEach(n => rev.push(`El vuelo "${n}" no está en el manning del día ${+d}.`));
    raros.forEach(t => rev.push(`"${t}" no se reconoce como vuelo ni como función.`));
    fueraV.forEach(c => rev.push(`Tiene el ${c} fuera de su horario (${f.horario}).`));
    const nombreFila = ant ? "Fila del día anterior" : (f.nombre ? `Fila ${f.consec || i + 1} (${f.nombre})` : `Fila ${f.consec || i + 1}`);
    rev.forEach(t => revisar.push(typeof t === "string" ? { fila: i, quien: nombreFila, txt: t } : Object.assign({ fila: i, quien: nombreFila }, t)));
    filas.push(Object.assign({}, f, { ant, h, per, piezas, rev: rev.map(t => (typeof t === "string" ? t : t.txt)) }));
  });
  // novedades y tránsitos que la copia de la base todavía no tiene: el vuelo aparece fuera de su ventana actual
  const desfase = [];
  for (const v of vs) {
    const tr = transitoDe(d, v);
    if (!v.cambio && !tr) continue;
    const ventana = new Set(); SC.piezas(v).forEach(p => p.slots.forEach(s => ventana.add(s)));
    const filasMal = new Set();
    filas.forEach((f, i) => f.piezas.forEach(p => { if (p.fid === v.id && !ventana.has(p.s)) filasMal.add(f.consec || String(i + 1)); }));
    if (filasMal.size) desfase.push({ v, que: v.cambio ? `${v.cambio.tipo === "ATRASO" ? "se atrasó" : "se adelantó"} ${v.cambio.min} min` : `tiene tránsito largo (${durTxt(tr.min)})`, filas: [...filasMal] });
  }
  return (cacheOper[k] = { filas, conteo, revisar, desfase });
}
// Días cuya copia es distinta a la proyección (para detectar que la copia se reemplazó).
function diasConCambios() {
  const op = opRec().sorteo; if (!op || !op.dias) return [];
  return Object.keys(op.dias).filter(d => {
    const fp = diaDe(d, APP.rec.dias).filas.filter(f => f.horario).map(f => SC.up(f.horario)).sort().join("|");
    const fo = op.dias[d].filter(f => f.horario && SC.up(f.consec) !== "ANTERIOR").map(f => SC.up(f.horario)).sort().join("|");
    return fp !== fo;
  });
}
// Programación de la operación: filas con su persona y lo que hay que revisar en cada celda.
function opProgPersonas() {
  cacheVigente();
  if (cacheOper.prog) return cacheOper.prog;
  const op = opRec().prog; if (!op || !op.filas) return null;
  const ps = personas(), P = palabrasProg();
  const filas = op.filas.map(f => {
    let per = null;
    if (f.cedula) per = ps.find(p => String(p.cedula || "").trim() === String(f.cedula).trim()) || null;
    if (!per && f.codigo) per = ps.find(p => String(p.codigo || "").trim() === String(f.codigo).trim()) || null;
    const b = per ? { p: per } : buscarPersonaOp(f.nombre);
    const celdas = {};
    for (const [iso, t] of Object.entries(f.celdas)) {
      const U = SC.up(t);
      let tipo = "texto", rev = "";
      if (U === "D") tipo = "D";
      else if (P.novedad.some(a => U.startsWith(SC.up(a)))) tipo = "ausencia";
      else if (leerCurso(t)) tipo = "curso";
      else {
        const ti = tiempos(t);
        if (ti) { tipo = "turno"; if (!/\d\s*A\s*\d/.test(U)) rev = `"${t}" no tiene la A entre las horas.`; }
        else rev = `"${t}" no se entiende.`;
      }
      celdas[iso] = { t, tipo, rev, ti: tipo === "turno" ? tiempos(t) : null };
    }
    const rev = b.sugerida ? `"${f.nombre}" no está así en el personal. ¿Es ${b.sugerida.nombre}?` : b.noEsta && !b.rechazada ? `"${f.nombre}" no está en el personal.` : "";
    return Object.assign({}, f, { p: b.p || null, auto: !!(b.auto || b.alias), sugerida: b.sugerida || null, rev, celdas });
  });
  return (cacheOper.prog = { filas, cols: op.cols || [] });
}

/* ---------------- barra de capas y ventana de copias ---------------- */
const REV_HTML = `<span class="op-rev" title="Revisar">!</span>`;
// Proyección | Operación | Comparar, la hora de la última lectura y el botón de las copias.
function htmlBarraOper(tipo) {
  if (!APP.rec || APP.ver) return htmlCongelar();
  const capa = (tipo === "prog" ? APP.capaProg : APP.capa) || "proy";
  const o = opRec()[tipo === "prog" ? "prog" : "sorteo"];
  const b = (k, t) => `<button data-capa="${k}" data-capat="${tipo}" class="${capa === k ? "act" : ""}">${t}</button>`;
  const estado = o && o.leido ? `Copia de la base leída a las <b>${horaOp(o.leido)}</b>` : `<span class="sub">Sin copia de la base enlazada</span>`;
  const rep = tipo !== "prog" && o && o.alertaReemplazo ? `<div class="aviso-tr"><b>La copia de la base perdió sus cambios</b> (se leyó a las ${horaOp(o.alertaReemplazo.fecha)} igual a la proyección en todos los días). ¿Se reemplazó el archivo? Revisa la carpeta compartida.</div>` : "";
  return `<div class="op-barra"><span class="op-capas">${b("proy", "Proyección")}${b("oper", "Operación")}${b("comp", "Comparar")}</span>
    <span>${estado}</span><span style="flex:1"></span>
    ${o && o.link ? `<a class="btn claro" href="${esc(o.link)}" target="_blank" rel="noopener">Abrir en Excel en línea</a>` : ""}
    <button class="btn claro" data-copias="1">Copias de la operación</button></div>${rep}${htmlCongelar()}`;
}
function bindBarraOper() {
  document.querySelectorAll("[data-capa]").forEach(b => b.onclick = () => {
    if (b.dataset.capat === "prog") APP.capaProg = b.dataset.capa; else APP.capa = b.dataset.capa;
    if (b.dataset.capa !== "proy") cargarCopias().then(() => { for (const t of Object.keys(TIPOS_COPIA)) leerCopia(t, false, true); });
    render();
  });
  document.querySelectorAll("[data-copias]").forEach(b => b.onclick = abrirCopias);
  bindCongelar();
}
// Ventana para enlazar las dos copias: link de OneDrive y el mismo archivo en el PC.
async function abrirCopias() {
  if (!APP.rec) return;
  await cargarCopias();
  const card = t => {
    const o = opRec()[t] || {}, h = OPER.h[t];
    return `<div class="op-card"><b>${TIPOS_COPIA[t]}</b>
      <label class="fila-f" style="flex-direction:column;align-items:stretch">Link de OneDrive (para abrirla en línea)
        <input type="url" data-oplink="${t}" value="${esc(o.link || "")}" placeholder="Pega aquí el link de la copia que edita la base"></label>
      <div class="sub">El mismo archivo en tu PC (para leerlo): <b>${h ? esc(h.name) : "sin elegir"}</b></div>
      <div>${OPER.sinPermiso[t] ? `<span class="malo">Hay que permitir la lectura (clic en Leer ahora).</span><br>` : ""}${o.leido ? `Leída a las ${horaOp(o.leido)} · ${esc(o.archivo || "")}` : "Todavía no se ha leído."}</div>
      <div class="gen-bot"><button class="btn claro" data-opelegir="${t}">${h ? "Cambiar archivo" : "Elegir archivo"}</button>
        <button class="btn claro" data-opleer="${t}" ${h ? "" : "disabled"}>Leer ahora</button>
        ${h ? `<button class="btn claro" data-opquitar="${t}">Quitar enlace</button>` : ""}</div></div>`;
  };
  const p = dialogo(`Copias de la operación · ${esc(nombreUnidad(APP.rec.clave))} · ${esc(nombreMes(APP.rec.mes))}`,
    `<p class="nota">Las copias que la base edita en la carpeta compartida. ShiftLink solo las lee (nunca escribe en ellas) y cada minuto mira si cambiaron. La carpeta compartida tiene que estar sincronizada en tu PC con OneDrive.</p>
     <div class="op-cards">${card("sorteo")}${card("prog")}</div>`, [{ t: "Cerrar", prim: true }]);
  const cuerpo = $("#dlgCuerpo");
  cuerpo.querySelectorAll("[data-oplink]").forEach(i => i.onchange = () => { opRec()[i.dataset.oplink] ||= {}; opRec()[i.dataset.oplink].link = i.value.trim(); guardarOper(); });
  cuerpo.querySelectorAll("[data-opelegir]").forEach(b => b.onclick = async () => {
    const t = b.dataset.opelegir;
    if (!window.showOpenFilePicker) { toast("Este navegador no deja enlazar archivos: usa Edge o Chrome."); return; }
    let h;
    try { [h] = await window.showOpenFilePicker({ id: "copiaBase", types: [{ description: "Excel", accept: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx", ".xlsm"] } }] }); } catch (e) { return; }
    OPER.h[t] = h; await DB.put({ clave: claveCopia(t), h });
    opRec()[t] ||= {}; delete opRec()[t].mod;
    await leerCopia(t, true, false);
    $("#dlgPie button").click(); abrirCopias();
  });
  cuerpo.querySelectorAll("[data-opleer]").forEach(b => b.onclick = async () => { await leerCopia(b.dataset.opleer, true, false); $("#dlgPie button").click(); abrirCopias(); });
  cuerpo.querySelectorAll("[data-opquitar]").forEach(b => b.onclick = async () => {
    const t = b.dataset.opquitar; OPER.h[t] = null; await DB.borrar(claveCopia(t)).catch(() => {});
    $("#dlgPie button").click(); abrirCopias();
  });
  await p; render();
}

/* ---------------- pantallas ---------------- */
// Tablero de la operación con el mismo diseño del sorteo (eje de horas, filas, cuadritos de colores), solo para ver.
function htmlTableroOperacion(d, I) {
  const porId = Object.fromEntries(vuelosDia(d).map(x => [x.id, x]));
  const conNombres = I.filas.some(f => !f.ant && f.nombre);     // la copia trae la columna NOMBRE con algo
  let eje = `<div class="eje"><div class="izq"><span style="width:34px">#</span>${conNombres ? `<span style="width:236px">Persona</span>` : ""}<span style="width:72px">Consec.</span><span style="width:44px">Est.</span><span>Horario</span></div>`;
  for (let s = 0; s < SC.NF; s++) eje += `<div class="h num">${SC.hhmm(s * 15)}</div>`;
  eje += `</div>`;
  let filas = "";
  I.filas.forEach((f, r) => {
    const porS = {};
    f.piezas.forEach(p => (porS[p.s] ||= []).push(p));
    let celdas = "", prev = null;
    for (let s = 0; s < SC.NF; s++) {
      const ps = porS[s] || [], txt = f.celdas[s] || "", cls = ["c"];
      let estilo = "", datos = "";
      if (f.h.valido && SC.enTurno(f.h, s)) cls.push("t");
      const pv = ps.find(p => p.tipo === "vuelo");
      if (pv) {
        const fl = porId[pv.fid]; cls.push("b"); estilo = `background:${colorProyecto(fl.proyecto)}`; datos = ` data-fid="${esc(pv.fid)}"`;
        if (APP.marcado === pv.fid) cls.push("marcada");
      } else if (ps.some(p => p.tipo === "ojt")) cls.push("x", "op-ojt");
      else if (ps.some(p => p.tipo === "etiqueta")) cls.push("fj");
      else if (txt) cls.push("x");
      if (ps.some(p => p.tipo === "nomanning" || p.tipo === "raro") || (pv && !f.ant && f.h.valido && !SC.enTurno(f.h, s))) cls.push("err");
      const etiqueta = txt && txt !== prev ? `<span>${esc(txt)}</span>` : "";
      prev = txt;
      celdas += `<div class="${cls.join(" ")}" data-s="${s}"${datos}${estilo ? ` style="${estilo}"` : ""}${txt ? ` title="${esc(txt)}"` : ""}>${etiqueta}</div>`;
    }
    const nom = f.ant ? "" : f.nombre || "";
    const sinA = SC.up(nom) === "SIN ASIGNAR" || (conNombres && !f.ant && !nom && f.horario);
    const revNom = f.per && (f.per.sugerida || f.per.noEsta), revHor = f.rev.some(t => t.startsWith("El horario"));
    filas += `<div class="fila ${f.ant ? "anterior" : ""} ${f.rev.length ? "op-con-rev" : ""}" data-r="${r}" data-opfila="${r}"><div class="izq">
      <span class="n num">${r + 1}</span>
      ${conNombres ? `<span class="quien ${sinA ? "sin-asig" : ""}" title="${esc((nom || (f.ant ? "Turno del día anterior" : "Sin nombre en la copia")) + (f.per && f.per.p && SC.up(f.per.p.nombre) !== SC.up(nom) ? `\nSe tomó como ${f.per.p.nombre}` : ""))}">${revNom ? REV_HTML : ""}${esc(sinA && !nom ? "SIN ASIGNAR" : nom)}</span>` : ""}
      <select disabled title="Consecutivo (tal cual)"><option>${esc(f.consec || "")}</option></select>
      <input class="est" value="" disabled title="Estado">
      <input class="hor ${revHor ? "kerr" : sinA ? "sin-asig" : ""}" value="${esc(f.horario || "")}" disabled title="${esc(f.horario || "")}">${revHor ? REV_HTML : ""}</div>
      <div style="display:flex">${celdas}</div></div>`;
  });
  return `<div class="cab-t">${eje}</div>${filas}`;
}
// Vuelos del día contra lo que cubrió la operación (misma tabla que en la proyección).
function htmlVuelosOperacion(d, I) {
  const filas = vuelosDia(d).filter(x => !x.excluido).sort((a, b) => (a.etd ?? 0) - (b.etd ?? 0)).map(x => {
    if (x.cancelado) return `<tr class="vuelo v-cancelado" data-fid="${esc(x.id)}"><td class="marca num">${esc(x.codigo)}</td><td>${esc(x.proyecto)}</td><td class="num">${esc(x.etdTxt)}</td><td>${esc(x.destino)}</td><td class="marca num">—</td><td class="marca">CANCELADO</td></tr>`;
    const need = x.need || [], op = I.conteo[x.id] || [], req = Math.max(0, ...need);
    const menos = []; let a = null;
    for (let s = 0; s <= SC.NF; s++) { const f = s < SC.NF && (op[s] || 0) < (need[s] || 0); if (f && a === null) a = s; if (!f && a !== null) { menos.push([a, s - 1]); a = null; } }
    const cob = need.reduce((m, n, s) => (n ? Math.min(m, Math.min(op[s] || 0, n)) : m), req);
    const ok = !menos.length;
    const est = ok ? "✓ OK" : `✖ Faltan posiciones de ${menos.map(([i, j]) => `${SC.hhmm(i * 15)} a ${SC.hhmm(((j + 1) * 15) % 1440)}`).join(", ")}`;
    return `<tr class="vuelo ${ok ? "" : "mal"}" data-fid="${esc(x.id)}"><td class="marca num">${esc(x.codigo)}${x.cambio ? ` <span class="tag-nov ${x.cambio.tipo === "ATRASO" ? "atraso" : "adelanto"}">${x.cambio.tipo} ${x.cambio.min}′</span>` : ""}</td><td>${esc(x.proyecto)}</td><td class="num">${esc(x.etdTxt)}</td><td>${esc(x.destino)}</td><td class="marca num">${req ? `${cob}/${req}` : "—"}</td><td class="marca ${ok ? "est-ok" : ""}">${esc(est)}</td></tr>`;
  }).join("");
  return `<div class="arriba solo"><div class="panel"><h3>Vuelos del manning <span>lo que cubrió la operación (sin OJT) · clic en un vuelo para verlo en el sorteo</span></h3>
    <div class="desliza v-dia"><table class="t-vdia"><thead><tr><th>Vuelo</th><th>Proyecto</th><th>ETD</th><th>Destino</th><th>Posiciones</th><th>Validación del vuelo</th></tr></thead><tbody id="tVuelosOp">${filas}</tbody></table></div></div></div>`;
}
// Burbuja de novedades de la operación: lo que hay que revisar y las novedades que la base aún no aplica.
function htmlBurbujaOper(I) {
  const n = I.revisar.length + I.desfase.length;
  return `<div class="burbujas"><button class="burbuja-res ${n ? "" : "ok"}" id="bOpNov" title="Lo que el escáner no entiende y las novedades que la base aún no aplica">${n ? `Novedades de la operación · ${n}` : "Operación · todo claro"}</button></div>`;
}
function htmlPanelOper(I) {
  const rev = I.revisar.map(x => `<div class="pr-item" data-opir="${x.fila}">${REV_HTML}<b>${esc(x.quien)}</b><span>${esc(x.txt)}</span>${x.pid ? botonesNombre(x.escrito, x.pid) : x.ignorar ? botonIgnorar(x.escrito) : ""}</div>`).join("") || `<div class="pr-vacio">Nada para revisar: todo lo de la copia se entiende.</div>`;
  const des = I.desfase.map(x => `<div class="pr-item" data-opfid="${esc(x.v.id)}"><b>${esc(x.v.codigo)}</b><span>${esc(x.que)}: en la copia sigue con el horario anterior en ${x.filas.length === 1 ? "la fila" : "las filas"} ${esc(x.filas.join(", "))}</span></div>`).join("") || `<div class="pr-vacio">La copia ya tiene todas las novedades y tránsitos de este día.</div>`;
  return `<div class="panel-res" id="panelOper"><div class="pg-cab"><b>Novedades de la operación</b><button class="btn claro" id="bOpNovX" title="Cerrar">×</button></div>
    <div class="pr-cuerpo">
      <h4>Para revisar <small>${I.revisar.length} · lo que el escáner copió pero no entiende</small></h4>${rev}
      <h4>Novedades y tránsitos que la base aún no aplica <small>${I.desfase.length} · en Proyección la app mueve los vuelos; aquí solo avisa</small></h4>${des}
      <p class="sub" style="margin:12px 0 0">Clic en una línea para ir a esa fila del sorteo.</p>
    </div></div>`;
}
// Aceptar / Rechazar una sugerencia de nombre (se recuerda por base para todos los días y meses).
const botonesNombre = (escrito, pid) => `<span class="op-sino"><button class="btn claro mini" data-nomsi="${esc(escrito)}" data-pid="${esc(pid)}">Sí, es</button><button class="btn claro mini" data-nomno="${esc(escrito)}">No</button></span>`;
const botonIgnorar = escrito => `<span class="op-sino"><button class="btn claro mini" data-nomno="${esc(escrito)}" title="Por ejemplo, personal de apoyo que no está en la lista. No se vuelve a preguntar.">No preguntar más</button></span>`;
function bindBotonesNombre(raiz) {
  raiz.querySelectorAll("[data-nomsi]").forEach(b => b.onclick = e => { e.stopPropagation(); decidirNombre(b.dataset.nomsi, b.dataset.pid); });
  raiz.querySelectorAll("[data-nomno]").forEach(b => b.onclick = e => { e.stopPropagation(); decidirNombre(b.dataset.nomno, null); });
}
function irAFilaOper(r) {
  const f = document.querySelector(`#tablero .fila[data-opfila="${r}"]`);
  if (f) { f.scrollIntoView({ block: "center", behavior: "smooth" }); f.classList.remove("destello"); void f.offsetWidth; f.classList.add("destello"); }
}
function renderDiaOperacion(main, d, titulo) {
  const I = interpretarDia(d);
  const cab = `${avisoHist()}<div class="cab-dia"><h2>${esc(titulo)}</h2><span class="sub">Operación: espejo de la copia que edita la base (solo lectura)</span></div>${htmlBarraOper("dia")}`;
  if (!I) {
    main.innerHTML = `${cab}<div class="panel" style="padding:16px"><p>${opRec().sorteo && opRec().sorteo.leido ? `La copia de la base no tiene la hoja del día ${+d}.` : "Todavía no hay una copia de la base enlazada."}</p><button class="btn prim" data-copias="1">Copias de la operación</button></div>`;
    bindBarraOper(); return;
  }
  main.innerHTML = `${cab}
  ${htmlVuelosOperacion(d, I)}
  <div class="tablero-cab"><h3>Sorteo de la operación</h3><span class="ayuda">Tal cual está en la copia de la base. Se cambia en el Excel (botón "Abrir en Excel en línea"). ${REV_HTML} = Revisar · borde punteado = OJT (acompaña, no cuenta).</span></div>
  <div class="tablero ${I.filas.some(f => !f.ant && f.nombre) ? "con-nombres" : ""}" id="tablero">${htmlTableroOperacion(d, I)}</div>
  ${htmlBurbujaOper(I)}${APP.verOpNov ? htmlPanelOper(I) : ""}`;
  bindBarraOper();
  $("#bOpNov").onclick = () => { APP.verOpNov = !APP.verOpNov; render(); };
  const x = $("#bOpNovX"); if (x) x.onclick = () => { APP.verOpNov = false; render(); };
  main.querySelectorAll("[data-opir]").forEach(e => e.onclick = () => irAFilaOper(e.dataset.opir));
  bindBotonesNombre(main);
  main.querySelectorAll("[data-opfid]").forEach(e => e.onclick = () => { APP.marcado = e.dataset.opfid; render(); setTimeout(() => irAPieza(e.dataset.opfid), 40); });
  $("#tVuelosOp").onclick = e => { const tr = e.target.closest("tr[data-fid]"); if (!tr) return; APP.marcado = APP.marcado === tr.dataset.fid ? null : tr.dataset.fid; render(); if (APP.marcado) setTimeout(() => irAPieza(APP.marcado), 40); };
}
// Programación de la operación con el mismo diseño de la programación (tabla de personas por día), solo para ver.
// modo "oper": la copia tal cual · modo "comp": cada celda distinta muestra la proyección tachada y la operación.
function htmlGridProgOper(X, modo) {
  const cols = X.cols.filter(enMes), fmt = iso => `${+iso.slice(8)}/${+iso.slice(5, 7)}`;
  const cab = cols.map(iso => `<th class="pd" data-iso="${iso}"><span class="dd">${DSEM_L[dowISO(iso)].slice(0, 3)}</span><b>${fmt(iso)}</b></th>`).join("");
  const cuenta = Object.fromEntries(cols.map(iso => [iso, { turno: 0, D: 0, nov: 0 }]));
  const filas = X.filas.map((f, i) => {
    const tds = cols.map(iso => {
      const c = f.celdas[iso];
      const inf = modo === "comp" && f.p ? infoCelda(f.p.id, iso) : null, tp = inf ? (inf.texto || "") : "";
      const cambia = modo === "comp" && f.p && SC.up(tp) !== SC.up(c ? c.t : "");
      if (c) { if (c.tipo === "turno" || c.tipo === "curso") cuenta[iso].turno++; else if (c.tipo === "D") cuenta[iso].D++; else if (c.tipo === "ausencia") cuenta[iso].nov++; }
      const cls = ["pc", c ? ({ turno: "turno tv", D: "D", ausencia: "novedad", curso: "curso", texto: "warn" }[c.tipo] || "") : "vacio", c && c.rev ? "warn" : "", cambia ? "op-cambia" : ""].join(" ");
      const tit = [c ? c.t : "", c && c.rev ? "Revisar: " + c.rev : "", cambia ? `Proyección: ${tp || "vacío"}` : ""].filter(Boolean).join("\n");
      const txt = c ? (c.tipo === "turno" ? corto(c.t) : c.t) : "";
      const contenido = cambia ? `<s class="op-proy">${esc(tp ? (inf && (inf.tipo === "turno" || inf.tipo === "manual") ? corto(tp) : tp) : "—")}</s>${esc(txt || "—")}` : esc(txt);
      return `<td class="${cls}" data-iso="${iso}" title="${esc(tit)}">${c && c.rev ? REV_HTML : ""}${contenido}</td>`;
    }).join("");
    const p = f.p, sub = p ? [p.posicion, p.grupo].filter(Boolean).join(" · ") : f.sugerida ? `¿${f.sugerida.nombre}?` : "no está en el personal";
    return `<tr><td class="pn num">${i + 1}</td><td class="pnom"${p ? estiloColorP(p) : ""}>${f.rev ? REV_HTML : ""}${esc(f.nombre || "(sin nombre)")}<small>${esc(sub)}</small></td>
      <td class="ptipo">${p ? esc(tiposDe(p).join(", ")) : ""}</td><td class="pcur">${p ? esc(cursosDe(p).join(", ")) : ""}</td>${tds}</tr>`;
  }).join("");
  const fila = (t, k) => `<tr class="cont-p"><td class="pn"></td><td class="pnom" colspan="3">${t}</td>${cols.map(iso => `<td class="num">${cuenta[iso][k]}</td>`).join("")}</tr>`;
  return `<div class="grid-p" id="gridP"><table class="prog"><thead><tr><th class="pn">#</th><th class="pnom">Persona (tal cual)</th><th class="ptipo">Grupo de personal</th><th class="pcur">Cursos</th>${cab}</tr></thead>
    <tbody>${filas}</tbody>
    <tbody class="conts">${fila("Personas con turno", "turno")}${fila("Descansando (D)", "D")}${fila("Con novedad", "nov")}</tbody></table></div>`;
}
const LEYENDA_OPER = `<div class="leyenda-p"><span class="pc turno tv">Turno</span><span class="pc D">D Descanso</span><span class="pc curso">Curso</span><span class="pc novedad">Ausencia (AUS, INC, VAC…)</span><span class="pc warn">${REV_HTML}Revisar</span></div>`;
function renderProgOperacion(main) {
  const X = opProgPersonas();
  const cab = `${avisoHist()}<div class="cab-dia"><h2>Programación de ${esc(nombreMes(APP.rec.mes))}</h2><span class="sub">Operación: espejo de la copia que edita la base (solo lectura)${X ? ` · hoja ${esc(opRec().prog.hoja || "")} · ${X.filas.length} personas` : ""}</span></div>${htmlBarraOper("prog")}`;
  if (!X) { main.innerHTML = `${cab}<div class="panel" style="padding:16px"><p>Todavía no hay una copia de la programación de la base enlazada.</p><button class="btn prim" data-copias="1">Copias de la operación</button></div>`; bindBarraOper(); return; }
  main.innerHTML = `${cab}${LEYENDA_OPER}${htmlGridProgOper(X, "oper")}${htmlBurbujaProgOper(X)}`;
  bindBarraOper(); bindBurbujaProgOper(main);
}
// Burbuja de la programación de la operación: nombres por confirmar (Sí / No) y celdas que no se entienden.
function revisarProg(X) {
  const out = [];
  X.filas.forEach((f, i) => {
    if (f.rev) out.push({ fila: i, quien: f.nombre, txt: f.rev, escrito: f.nombre, pid: f.sugerida ? f.sugerida.id : "", ignorar: !f.sugerida && !f.p });
    for (const [iso, c] of Object.entries(f.celdas)) if (c.rev && enMes(iso)) out.push({ fila: i, quien: `${f.nombre} · ${+iso.slice(8)}/${+iso.slice(5, 7)}`, txt: c.rev, iso });
  });
  return out;
}
function htmlBurbujaProgOper(X) {
  const R = revisarProg(X), n = R.length;
  const items = R.map(x => `<div class="pr-item" data-opirp="${x.fila}"${x.iso ? ` data-iso="${x.iso}"` : ""}>${REV_HTML}<b>${esc(x.quien)}</b><span>${esc(x.txt)}</span>${x.pid ? botonesNombre(x.escrito, x.pid) : x.ignorar ? botonIgnorar(x.escrito) : ""}</div>`).join("") || `<div class="pr-vacio">Nada para revisar: todo lo de la copia se entiende.</div>`;
  return `<div class="burbujas"><button class="burbuja-res ${n ? "" : "ok"}" id="bOpNovP">${n ? `Novedades de la operación · ${n}` : "Operación · todo claro"}</button></div>
    ${APP.verOpNov ? `<div class="panel-res" id="panelOperP"><div class="pg-cab"><b>Novedades de la operación · programación</b><button class="btn claro" id="bOpNovPX" title="Cerrar">×</button></div>
      <div class="pr-cuerpo"><h4>Para revisar <small>${n} · nombres por confirmar y celdas que no se entienden</small></h4>${items}
      <p class="sub" style="margin:12px 0 0">"Sí, es" y "No" se recuerdan para los demás días y meses de la base. Clic en una línea para ir a esa persona.</p></div></div>` : ""}`;
}
function bindBurbujaProgOper(main) {
  const b = $("#bOpNovP"); if (b) b.onclick = () => { APP.verOpNov = !APP.verOpNov; render(); };
  const x = $("#bOpNovPX"); if (x) x.onclick = () => { APP.verOpNov = false; render(); };
  bindBotonesNombre(main);
  main.querySelectorAll("[data-opirp]").forEach(e => e.onclick = () => {
    const tr = document.querySelectorAll("#gridP tbody:first-of-type tr")[+e.dataset.opirp]; if (!tr) return;
    const c = e.dataset.iso ? tr.querySelector(`td[data-iso="${e.dataset.iso}"]`) : tr;
    (c || tr).scrollIntoView({ block: "center", inline: "center", behavior: "smooth" }); (c || tr).classList.remove("destello"); void (c || tr).offsetWidth; (c || tr).classList.add("destello");
  });
}
