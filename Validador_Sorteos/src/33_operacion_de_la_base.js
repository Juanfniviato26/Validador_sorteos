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
const normNombre = s => SC.up(s || "").replace(/\([^)]*\)\s*$/, "").replace(/[^A-ZÑ ]/g, " ").replace(/\s+/g, " ").trim();
// Busca a la persona por nombre: igual, mismas palabras, o parecida (2 palabras o más en común → sugerencia).
function buscarPersonaOp(nombre) {
  const n = normNombre(nombre); if (!n || n === "SIN ASIGNAR") return { vacio: true };
  const ps = personas(); if (!ps.length) return { sinPersonal: true };
  const w = new Set(n.split(" "));
  let mejor = null, comunMax = 0;
  for (const p of ps) {
    const pn = normNombre(p.nombre); if (!pn) continue;
    if (pn === n) return { p };
    const pw = pn.split(" "), comun = pw.filter(x => w.has(x)).length;
    if (comun === w.size && comun === pw.length) return { p };
    if (comun > comunMax) { comunMax = comun; mejor = p; }
  }
  return comunMax >= 2 ? { sugerida: mejor } : { noEsta: true };
}
// Un día de la copia, interpretado: piezas por fila, conteo por vuelo y cuadrito, y lo que hay que revisar.
function interpretarDia(d) {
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
    if (per.sugerida) rev.push(`"${f.nombre}" no está así en el personal. ¿Es ${per.sugerida.nombre}?`);
    else if (per.noEsta) rev.push(`"${f.nombre}" no está en el personal de ${nombreUnidad(APP.rec.clave)}.`);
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
    rev.forEach(t => revisar.push({ fila: i, quien: nombreFila, txt: t }));
    filas.push(Object.assign({}, f, { ant, h, per, piezas, rev }));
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
    const rev = b.sugerida ? `"${f.nombre}" no está así en el personal. ¿Es ${b.sugerida.nombre}?` : b.noEsta ? `"${f.nombre}" no está en el personal.` : "";
    return Object.assign({}, f, { p: b.p || null, sugerida: b.sugerida || null, rev, celdas });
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
const ANCHO_OP = 9;   // px por cuadrito en la vista de operación
// Barras de una fila: celdas seguidas con el mismo texto forman una barra.
function barrasFila(f) {
  const out = []; let cur = null;
  for (let s = 0; s < SC.NF; s++) {
    const t = f.celdas[s] || "";
    if (cur && cur.t === t && t) { cur.b = s; continue; }
    if (cur) out.push(cur);
    cur = t ? { a: s, b: s, t } : null;
  }
  if (cur) out.push(cur);
  return out;
}
function claseBarra(f, bar) {
  const ps = f.piezas.filter(p => p.s >= bar.a && p.s <= bar.b);
  if (ps.some(p => p.tipo === "nomanning" || p.tipo === "raro")) return "rev";
  if (ps.some(p => p.tipo === "ojt")) return "ojt";
  if (ps.some(p => p.tipo === "vuelo")) { const v = vuelosDia(APP.dia).find(x => x.id === ps.find(p => p.fid).fid); return v ? "v" : ""; }
  return "et";
}
function renderDiaOperacion(main, d, titulo) {
  const I = interpretarDia(d);
  const cab = `${avisoHist()}<div class="cab-dia"><h2>${esc(titulo)}</h2><span class="sub">Operación: espejo de la copia que edita la base (solo lectura)</span></div>${htmlBarraOper("dia")}`;
  if (!I) {
    main.innerHTML = `${cab}<div class="panel" style="padding:16px"><p>${opRec().sorteo && opRec().sorteo.leido ? `La copia de la base no tiene la hoja del día ${+d}.` : "Todavía no hay una copia de la base enlazada."}</p><button class="btn prim" data-copias="1">Copias de la operación</button></div>`;
    bindBarraOper(); return;
  }
  const horas = Array.from({ length: 24 }, (_, h) => `<span style="width:${ANCHO_OP * 4}px">${String(h).padStart(2, "0")}</span>`).join("");
  const filas = I.filas.map((f, i) => {
    const bars = barrasFila(f).map(bar => {
      const cl = claseBarra(f, bar), v = (f.piezas.find(p => p.s >= bar.a && p.s <= bar.b && p.fid) || {}).fid;
      const fl = v ? vuelosDia(d).find(x => x.id === v) : null;
      const st = cl === "v" && fl ? `background:${colorProyecto(fl.proyecto)};color:#fff` : "";
      return `<span class="op-bar ${cl}" style="left:${bar.a * ANCHO_OP}px;width:${(bar.b - bar.a + 1) * ANCHO_OP - 2}px;${st}" title="${esc(bar.t)} · ${SC.hhmm(bar.a * 15)} a ${SC.hhmm((bar.b + 1) * 15)}">${cl === "rev" ? REV_HTML : ""}${esc(bar.t)}</span>`;
    }).join("");
    const nom = f.ant ? `<i class="sub">(día anterior)</i>` : !f.nombre ? `<i class="sub">sin nombre</i>` : SC.up(f.nombre) === "SIN ASIGNAR" ? `<span class="malo">SIN ASIGNAR</span>` : esc(f.nombre);
    const revNom = f.per && (f.per.sugerida || f.per.noEsta) ? REV_HTML : "";
    const revHor = f.rev.some(t => t.startsWith("El horario")) ? REV_HTML : "";
    return `<div class="op-fila ${SC.up(f.nombre) === "SIN ASIGNAR" ? "vacia" : ""}"><span class="op-n">${esc(f.consec || "")}</span><span class="op-nom">${revNom}${nom}</span><span class="op-hor">${revHor}${esc(f.horario || "—")}</span><div class="op-t">${bars}</div></div>`;
  }).join("");
  const rev = I.revisar.length ? I.revisar.map(x => `<li>${REV_HTML}<span><b>${esc(x.quien)}.</b> ${esc(x.txt)}</span></li>`).join("") : `<li class="sin">Nada para revisar: todo lo de la copia se entiende.</li>`;
  const des = I.desfase.length ? I.desfase.map(x => `<li><b>${esc(x.v.codigo)}</b> ${esc(x.que)}: en la copia de la base sigue con el horario anterior en ${x.filas.length === 1 ? "la fila" : "las filas"} ${esc(x.filas.join(", "))}.</li>`).join("") : `<li class="sin">La copia de la base ya tiene todas las novedades y tránsitos de este día.</li>`;
  main.innerHTML = `${cab}
  <div class="op-paneles">
    <div class="panel"><h3>Para revisar <span>${I.revisar.length} · lo que el escáner copió pero no entiende</span></h3><ul class="op-lista">${rev}</ul></div>
    <div class="panel"><h3>Novedades y tránsitos que la base aún no aplica <span>en Proyección la app mueve los vuelos; aquí solo avisa</span></h3><ul class="op-lista">${des}</ul></div>
  </div>
  <div class="panel op-grid"><div class="op-fila op-enc"><span class="op-n">Fila</span><span class="op-nom">Nombre (tal cual)</span><span class="op-hor">Horario (tal cual)</span><div class="op-t op-horas">${horas}</div></div>${filas}
    <p class="nota" style="margin:8px 12px">Borde punteado = OJT (acompaña, no cuenta como posición). ${REV_HTML} = Revisar.</p></div>`;
  bindBarraOper();
}
// Programación de la operación: la copia de la base, tal cual, con Revisar y las ausencias en rojo.
function renderProgOperacion(main) {
  const X = opProgPersonas();
  const cab = `${avisoHist()}<div class="cab-dia"><h2>Programación de ${esc(nombreMes(APP.rec.mes))}</h2><span class="sub">Operación: espejo de la copia que edita la base (solo lectura)</span></div>${htmlBarraOper("prog")}`;
  if (!X) { main.innerHTML = `${cab}<div class="panel" style="padding:16px"><p>Todavía no hay una copia de la programación de la base enlazada.</p><button class="btn prim" data-copias="1">Copias de la operación</button></div>`; bindBarraOper(); return; }
  const cols = X.cols.filter(enMes);
  const th = cols.map(iso => `<th>${DSEM_L[dowISO(iso)].slice(0, 3).toLowerCase()} ${+iso.slice(8)}</th>`).join("");
  const n = { rev: 0, aus: 0 };
  const filas = X.filas.map(f => `<tr><th scope="row">${f.rev ? REV_HTML : ""}${esc(f.nombre || "—")}${f.p ? "" : `<small class="sub"> · ${f.sugerida ? "¿" + esc(f.sugerida.nombre) + "?" : "no está en el personal"}</small>`}</th>${cols.map(iso => {
    const c = f.celdas[iso]; if (!c) return "<td></td>";
    if (c.rev) n.rev++; if (c.tipo === "ausencia") n.aus++;
    return `<td class="op-c ${c.tipo}" title="${esc(c.rev || c.t)}">${c.rev ? REV_HTML : ""}${esc(c.t)}</td>`;
  }).join("")}</tr>`).join("");
  main.innerHTML = `${cab}
  <div class="panel"><h3>Copia de la base · hoja ${esc(opRec().prog.hoja || "")} <span>${X.filas.length} personas · ${n.aus} ausencias · ${n.rev} celdas para revisar</span></h3>
    <div class="desliza" style="max-height:none"><table class="t-opprog"><thead><tr><th>Persona</th>${th}</tr></thead><tbody>${filas}</tbody></table></div></div>`;
  bindBarraOper();
}
