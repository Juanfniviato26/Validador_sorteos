/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 15 · Generar manning
   ──────────────────────────────────────────────────────────────────────────
   Crear los libros de manning desde un consolidado de vuelos, con las mismas reglas de la herramienta.
   Usa:  aplicarReglas del núcleo.
   Deja: La pestaña Generar manning.
   ══════════════════════════════════════════════════════════════════════════ */

/* ===================== GENERAR MANNING =====================
   Lee un Excel consolidado (FECHA, VUELO, PROYECTO, HORA ETD, ORIGEN, DESTINO), aplica las reglas
   de cada base (esquemas y exclusiones, las mismas del validador) y exporta los libros como la macro
   CREACION_MANNING_JUAN: MANNING_NACIONAL, MANNING_<BASE> y MANNING_<BASE>_<RESPONSABLE>, cada uno con
   la hoja "Manning" y una hoja por día (01, 02, …). Se guardan en Manning_Eficiencia/<MES>_<AÑO>/. */

const MESES_ES = [
  "ENERO",
  "FEBRERO",
  "MARZO",
  "ABRIL",
  "MAYO",
  "JUNIO",
  "JULIO",
  "AGOSTO",
  "SEPTIEMBRE",
  "OCTUBRE",
  "NOVIEMBRE",
  "DICIEMBRE"
];

const GEN_DEF = {
  bases: "BOG,MDE,SMR,PEI,CLO,BAQ,BGA,CUC,AXM,CTG",
  nacional: true,
  consolidado: "BOG,MDE",
  responsables:
    "BOG | ANGIE: JETSMART | JENY: EMIRATES, VIVA, AEROLINEAS ARGENTINAS, CARGUERO AMERIJET, ARAJET, EUROPA, VOLARIS, GOL | SONIA: COPA, WINGO, CARGUERO COPA\n" +
    "MDE | ANGIE_JENY: JETSMART, EUROPA, VIVA, ARAJET | SONIA: COPA, WINGO"
};

const genCfg = () => Object.assign({}, GEN_DEF, APP.reglas.gen || {});
const sinEspG = s => SC.up(s).replace(/[\s\-_.]/g, "");

// "COPA, WINGO" → ["COPA", "WINGO"].
const listaG = s =>
  String(s || "")
    .split(/[,;\s]+/)
    .map(SC.up)
    .filter(Boolean);

// "BOG | ANGIE: JETSMART | SONIA: COPA, WINGO" -> { BOG: [{ nombre, proyectos: [...] }] }
function leerResponsables(txt) {
  const out = {};
  for (const linea of String(txt || "").split("\n")) {
    const partes = linea.split("|").map(SC.norm).filter(Boolean);
    if (partes.length < 2) continue;
    const base = SC.up(partes[0]);
    out[base] = partes
      .slice(1)
      .map(p => {
        const [nom, pr] = p.split(":");
        return {
          nombre: SC.up(nom).replace(/\s+/g, "_"),
          proyectos: String(pr || "")
            .split(",")
            .map(sinEspG)
            .filter(Boolean)
        };
      })
      .filter(r => r.nombre && r.proyectos.length);
  }
  return out;
}

const esDeResp = (v, r) => r.proyectos.some(p => sinEspG(v.proyecto).startsWith(p));
const carpetaMes = mes => `${MESES_ES[+mes.slice(5, 7) - 1]}_${mes.slice(0, 4)}`;

/* ---------- leer y calcular ---------- */
// Lee el consolidado de vuelos, le pone a cada uno su esquema y deja listos los libros por exportar.
async function generarDesdeArchivo(file) {
  let wb;
  try {
    wb = await leerLibro(file);
  } catch (e) {
    toast("No pude abrir ese archivo. ¿Es un .xlsx?");
    return;
  }
  let datos = null,
    error = null;
  for (const ws of wb.worksheets) {
    try {
      datos = SC.leerManning(filasDeHoja(ws), SC.CONFIG_DEFECTO);
      break;
    } catch (e) {
      error = e;
    }
  }
  if (!datos) {
    toast(error ? error.message : "El archivo no tiene vuelos.");
    return;
  }
  const gc = genCfg(),
    validas = listaG(gc.bases),
    rc = Object.assign({}, APP.reglas, { fuente: "reglas" });
  const vuelos = [],
    otros = {};
  for (const [mes, bases] of Object.entries(datos.meses))
    for (const [base, dias] of Object.entries(bases)) {
      if (!validas.includes(base)) {
        otros[base] = (otros[base] || 0) + Object.values(dias).flat().length;
        continue;
      }
      SC.aplicarReglas(dias, base, rc);
      for (const lista of Object.values(dias))
        for (const v of lista) {
          v.mes = mes;
          v.base = base;
          const r = v.reglaIdx >= 0 ? rc.reglas[v.reglaIdx] : null;
          const segs = r ? SC.leerTramos(r.tramos).segs : [];
          // la cobertura empieza antes de las 00:00: la parte del día anterior se corta y la fila va en naranja
          v.diaAnterior = !!segs.length && v.etd !== null && SC.primeraFranja(v.etd, segs) < 0;
          if (!r) v.need = new Array(SC.NF).fill(0);
          vuelos.push(v);
        }
    }
  vuelos.sort(
    (a, b) =>
      a.fecha.localeCompare(b.fecha) ||
      a.base.localeCompare(b.base) ||
      (a.etd ?? 0) - (b.etd ?? 0) ||
      String(a.vuelo).localeCompare(String(b.vuelo))
  );
  APP.gen = {
    archivo: file.name,
    vuelos,
    otros,
    avisos: datos.avisos.filter(a => !/columnas de franjas/.test(a)),
    elegidos: null
  };
  render();
}

// Libros posibles por mes, en el orden de la macro: nacional, y por base (consolidado primero, luego responsables)
function unidadesGen(vuelos) {
  const gc = genCfg(),
    resp = leerResponsables(gc.responsables),
    cons = listaG(gc.consolidado);
  const validos = vuelos.filter(v => !v.excluido);
  const out = [];
  for (const mes of [...new Set(validos.map(v => v.mes))].sort()) {
    const delMes = validos.filter(v => v.mes === mes);
    if (gc.nacional) out.push({ mes, clave: `${mes}|NACIONAL`, nombre: "MANNING_NACIONAL", vuelos: delMes });
    for (const base of listaG(gc.bases)) {
      const vb = delMes.filter(v => v.base === base);
      if (!vb.length) continue;
      const rs = resp[base];
      if (!rs || !rs.length || cons.includes(base))
        out.push({ mes, clave: `${mes}|${base}`, nombre: `MANNING_${base}`, vuelos: vb, base });
      if (rs)
        for (const r of rs) {
          const vr = vb.filter(v => esDeResp(v, r));
          if (vr.length)
            out.push({
              mes,
              clave: `${mes}|${base}_${r.nombre}`,
              nombre: `MANNING_${base}_${r.nombre}`,
              vuelos: vr,
              base,
              resp: r.nombre
            });
        }
    }
  }
  return out;
}

// Vuelos de bases con responsables que no entran en el libro de ningún responsable (para avisar).
function sinResponsable(vuelos) {
  const resp = leerResponsables(genCfg().responsables);
  return vuelos.filter(v => !v.excluido && resp[v.base] && !resp[v.base].some(r => esDeResp(v, r)));
}

/* ---------- libro con el formato de la macro ---------- */
const AZUL = "FF1B365D",
  NARANJA = "FFFFE699";
const BORDE = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };

// Hoja con el formato de la macro: encabezado azul, FECHA/VUELO/PROYECTO/HORA ETD/ORIGEN/DESTINO, 96 franjas,
// bordes y fila naranja si la cobertura empieza el día anterior.
function hojaManning(wb, nombre, vuelos) {
  const ws = wb.addWorksheet(nombre, { views: [{ state: "frozen", xSplit: 6, ySplit: 1 }] });
  const enc = ["FECHA", "VUELO", "PROYECTO", "HORA ETD", "ORIGEN", "DESTINO"];
  const r1 = ws.getRow(1);
  enc.forEach((t, i) => {
    r1.getCell(i + 1).value = t;
  });
  for (let s = 0; s < SC.NF; s++) {
    const c = r1.getCell(7 + s);
    c.value = (s * 15) / 1440;
    c.numFmt = "hh:mm";
  }
  r1.eachCell(c => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
    c.border = BORDE;
    c.alignment = { horizontal: "center", vertical: "middle" };
  });
  [12, 12, 22, 10, 9, 10].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });
  for (let s = 0; s < SC.NF; s++) ws.getColumn(7 + s).width = 6.5;
  vuelos.forEach((v, i) => {
    const row = ws.getRow(i + 2);
    const [y, m, d] = v.fecha.split("-").map(Number);
    row.getCell(1).value = new Date(Date.UTC(y, m - 1, d));
    row.getCell(1).numFmt = "dd/mm/yyyy";
    row.getCell(2).value = /^\d+$/.test(String(v.vuelo)) ? +v.vuelo : v.vuelo;
    row.getCell(3).value = v.proyecto;
    if (v.etd !== null) {
      row.getCell(4).value = v.etd / 1440;
      row.getCell(4).numFmt = "hh:mm";
    }
    row.getCell(5).value = v.origen;
    row.getCell(6).value = v.destino;
    for (let s = 0; s < SC.NF; s++) if (v.need[s]) row.getCell(7 + s).value = v.need[s];
    const relleno = v.diaAnterior ? { type: "pattern", pattern: "solid", fgColor: { argb: NARANJA } } : null;
    for (let c = 1; c <= 6 + SC.NF; c++) {
      const cell = row.getCell(c);
      cell.border = BORDE;
      if (c > 6 || c === 4) cell.alignment = { horizontal: "center" };
      if (relleno) cell.fill = relleno;
    }
  });
  return ws;
}

// Libro de una unidad (nacional, base o responsable): hoja "Manning" con todo y una hoja por día (01, 02…).
async function libroManning(u) {
  const wb = new ExcelJS.Workbook();
  hojaManning(wb, "Manning", u.vuelos);
  for (const d of [...new Set(u.vuelos.map(v => v.fecha.slice(8, 10)))].sort())
    hojaManning(
      wb,
      d,
      u.vuelos.filter(v => v.fecha.slice(8, 10) === d)
    );
  return wb.xlsx.writeBuffer();
}

/* ---------- carpeta Manning_Eficiencia ---------- */
const CARPETA_M = { h: null, ok: false };

// Al arrancar, recupera la carpeta Manning_Eficiencia guardada y si tiene permiso.
async function cargarCarpetaManning() {
  try {
    const h = await DB.get("__carpetaManning__");
    if (!h || !h.h) return;
    CARPETA_M.h = h.h;
    CARPETA_M.ok = (await h.h.queryPermission({ mode: "readwrite" })) === "granted";
  } catch (e) {
    CARPETA_M.ok = false;
  }
}

// Deja escoger dónde va Manning_Eficiencia (la crea dentro, o usa la escogida si ya se llama así).
async function elegirCarpetaManning(sinRender) {
  if (!window.showDirectoryPicker) {
    toast("Este navegador no deja escoger carpetas. Usa Chrome o Edge; mientras tanto los libros se descargan uno por uno.");
    return false;
  }
  try {
    let h = await window.showDirectoryPicker({ id: "manning", mode: "readwrite" });
    if (SC.up(h.name) !== "MANNING_EFICIENCIA") h = await h.getDirectoryHandle("Manning_Eficiencia", { create: true });
    CARPETA_M.h = h;
    CARPETA_M.ok = true;
    await DB.put({ clave: "__carpetaManning__", h });
    if (!sinRender) render();
    return true;
  } catch (e) {
    if (e.name !== "AbortError") toast("No pude usar esa carpeta.");
    return false;
  }
}

// Pide de nuevo el permiso de la carpeta Manning_Eficiencia si se perdió (al exportar).
async function permisoCarpetaManning() {
  if (!CARPETA_M.h) return false;
  if (CARPETA_M.ok) return true;
  try {
    CARPETA_M.ok = (await CARPETA_M.h.requestPermission({ mode: "readwrite" })) === "granted";
  } catch (e) {
    CARPETA_M.ok = false;
  }
  return CARPETA_M.ok;
}

// Fecha y hora para el nombre de una versión nueva: 2026-11-28_1530.
const sello = () => {
  const t = new Date(),
    p = n => String(n).padStart(2, "0");
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}_${p(t.getHours())}${p(t.getMinutes())}`;
};

// Con carpeta general conectada, los manning van a <carpeta general>/Manning_Eficiencia (se crea si no está).
async function carpetaManningGeneral() {
  if (!CARPETA.h || !CARPETA.ok) return false;
  try {
    CARPETA_M.h = await CARPETA.h.getDirectoryHandle("Manning_Eficiencia", { create: true });
    CARPETA_M.ok = true;
    CARPETA_M.general = true;
    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
}

/* ---------- exportar ---------- */
// Guarda los libros de manning marcados en su carpeta del mes o, sin carpeta, los descarga.
async function exportarManning() {
  const G = APP.gen;
  if (!G) return;
  const us = unidadesGen(G.vuelos).filter(u => !G.elegidos || G.elegidos.has(u.clave));
  if (!us.length) {
    toast("No hay libros marcados para exportar.");
    return;
  }
  let usarCarpeta = (await carpetaManningGeneral()) || (CARPETA_M.h ? await permisoCarpetaManning() : false);
  if (!usarCarpeta) {
    const r = await dialogo(
      "Carpeta de los manning",
      `<p>${CARPETA_M.h ? `No hay permiso para escribir en <b>${esc(CARPETA_M.h.name)}</b>.` : "Todavía no escogiste la carpeta <b>Manning_Eficiencia</b>."} Puedes escogerla ahora o descargar los ${us.length} libros uno por uno.</p>`,
      [{ t: "Cancelar" }, { t: "Descargar uno por uno" }, { t: "Escoger carpeta", prim: true }]
    );
    if (r !== 1 && r !== 2) return;
    if (r === 2 && !(usarCarpeta = await elegirCarpetaManning(true))) return;
  }
  const hechos = [],
    versiones = {};
  const marca = $("#genProg");
  for (const [i, u] of us.entries()) {
    if (marca) marca.textContent = `Generando ${u.nombre} (${i + 1} de ${us.length})…`;
    await new Promise(r => setTimeout(r, 0));
    const buf = await libroManning(u);
    if (usarCarpeta) {
      try {
        const dir = await CARPETA_M.h.getDirectoryHandle(carpetaMes(u.mes), { create: true });
        // si el mes ya se exportó antes, esta corrida queda como versión nueva con fecha y hora
        if (versiones[u.mes] === undefined) {
          let ya = false;
          for await (const k of dir.keys())
            if (/^MANNING_.*\.xlsx$/i.test(k)) {
              ya = true;
              break;
            }
          versiones[u.mes] = ya ? `_V_${sello()}` : "";
        }
        const nombre = `${u.nombre}${versiones[u.mes]}.xlsx`;
        const fh = await dir.getFileHandle(nombre, { create: true });
        const w = await fh.createWritable();
        await w.write(buf);
        await w.close();
        hechos.push(`${carpetaMes(u.mes)}/${nombre}`);
      } catch (e) {
        console.error(e);
        toast(
          `No pude guardar ${u.nombre}: ${e.name === "NoModificationAllowedError" ? "está abierto en Excel" : "la carpeta no respondió"}. Se descarga.`
        );
        descargar(buf, `${u.nombre}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      }
    } else descargar(buf, `${u.nombre}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }
  G.ultimo = {
    cuando: new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }),
    archivos: hechos,
    carpeta: usarCarpeta ? CARPETA_M.h.name : null,
    version: Object.values(versiones).some(Boolean)
  };
  render();
}

/* ---------- llevar al sorteo ---------- */
// Abre los manning recién generados como proyecciones, sin pasar por archivos.
async function llevarAlSorteo() {
  const G = APP.gen;
  if (!G) return;
  const us = unidadesGen(G.vuelos).filter(u => !u.resp && u.base); // un libro completo por base
  const files = [];
  for (const u of us) files.push(new File([await libroManning({ ...u, vuelos: u.vuelos })], `${u.nombre}.xlsx`));
  if (!files.length) {
    toast("No hay vuelos para llevar al sorteo.");
    return;
  }
  APP.marcarTodas = true; // en el diálogo de bases quedan todas marcadas; desmarca las que no trabajas
  try {
    await cargarManning(files);
  } finally {
    APP.marcarTodas = false;
  }
}

/* ---------- pantalla ---------- */
// embebido = dentro de la pestaña Itinerario (con un mes abierto): sin título propio ni barra de inicio.
function renderGen(main, embebido) {
  const G = APP.gen,
    gc = genCfg();
  const nav = $("#dias");
  if (!APP.rec && !embebido) {
    nav.classList.remove("oculto");
    nav.innerHTML =
      `<button class="dia-t res" data-dia="INICIO">← Inicio</button>` +
      `<button class="dia-t res act" data-dia="GEN">Generar manning</button>`;
  }
  let cuerpo = "";
  if (G) {
    const us = unidadesGen(G.vuelos);
    if (!G.elegidos) G.elegidos = new Set(us.map(u => u.clave));
    const porBase = {};
    for (const v of G.vuelos) {
      const b = (porBase[v.base] ||= { n: 0, ok: 0, sin: {}, ex: 0, ant: 0 });
      b.n++;
      if (v.excluido) b.ex++;
      else if (v.reglaIdx >= 0) b.ok++;
      else b.sin[v.proyecto || "SIN PROYECTO"] = (b.sin[v.proyecto || "SIN PROYECTO"] || 0) + 1;
      if (v.diaAnterior && !v.excluido) b.ant++;
    }
    const meses = [...new Set(G.vuelos.map(v => v.mes))].sort();
    const filasB = listaG(gc.bases)
      .filter(b => porBase[b])
      .map(b => {
        const x = porBase[b],
          sin = Object.entries(x.sin);
        return (
          `<tr><td><b>${esc(b)}</b></td><td class="num">${x.n}</td><td class="num">${x.ok}</td>` +
          `<td class="num ${sin.length ? "malo" : ""}">${sin.reduce((a, [, n]) => a + n, 0) || ""}</td>
        <td>${sin.map(([p, n]) => `${esc(p)} (${n})`).join(", ")}</td><td class="num">${x.ex || ""}</td>` +
          `<td class="num">${x.ant || ""}</td></tr>`
        );
      })
      .join("");
    const sr = sinResponsable(G.vuelos);
    const otros = Object.entries(G.otros);
    const lista = us
      .map(
        u =>
          `<label class="fila-f gen-u">` +
          `<input type="checkbox" data-u="${esc(u.clave)}" ${G.elegidos.has(u.clave) ? "checked" : ""}>
      <span class="gen-n">${esc(u.nombre)}</span><span class="sub">` +
          `${carpetaMes(u.mes)} · ${u.vuelos.length} vuelos</span></label>`
      )
      .join("");
    cuerpo =
      `
    <div class="panel gen-p"><h3>${esc(G.archivo)} <span>` +
      `${G.vuelos.length} vuelos de las bases configuradas · ${meses.map(carpetaMes).join(", ")}</span></h3>
      <div class="desliza"><table class="tabla-mini gen-t"><tr><th>Base</th><th>Vuelos</th><th>Con esquema</th>` +
      `<th>Sin esquema</th><th>Proyectos sin esquema</th><th>Excluidos</th>` +
      `<th title="Su cobertura empieza antes de las 00:00: se corta en el día y la fila va en naranja">Desde el día anterior</th>` +
      `</tr>${filasB}</table>` +
      `</div>
      ${otros.length ? `<p class="nota">No se incluyen ${otros.reduce((a, [, n]) => a + n, 0)} vuelos de otros orígenes: ${otros.map(([b, n]) => `${esc(b)} (${n})`).join(", ")}.</p>` : ""}
      ${
        sr.length
          ? `<p class="aviso-am">` +
            `${sr.length} vuelo(s) de bases con responsables no quedan en ningún libro de responsable (sí en el consolidado y el nacional): ${esc([...new Set(sr.map(v => `${v.base} ${v.proyecto}`))].join(", "))}.</p>`
          : ""
      }
      ${
        G.avisos.length
          ? `<p class="aviso-am">` +
            `${esc(G.avisos.slice(0, 5).join(" · "))}${G.avisos.length > 5 ? ` (y ${G.avisos.length - 5} más)` : ""}</p>`
          : ""
      }
      <p class="nota">Los vuelos sin esquema salen sin personas marcadas; agrégales esquema en la Ficha de la base y vuelve a cargar el consolidado.</p>` +
      `</div>
    <div class="panel gen-p"><h3>Libros a exportar <span>` +
      `<a href="#" id="genTodos">marcar todos</a> · <a href="#" id="genNinguno">ninguno</a></span></h3>
      <div class="gen-lista">${lista}</div>
      <div class="gen-bot">` +
      `<button class="btn prim" id="bGenExp">Exportar ${G.elegidos.size} libro(s)</button>
        <button class="btn claro" id="bGenSorteo" title="Abre en el validador un manning por base, sin pasar por la carpeta">Llevar al sorteo</button>
        <span id="genProg" class="sub">` +
      `</span></div>
      ${
        G.ultimo
          ? `<p class="${G.ultimo.archivos.length ? "bien" : "nota"}">Exportado a las ${G.ultimo.cuando}${G.ultimo.carpeta ? ` en ${esc(G.ultimo.carpeta)}: ${G.ultimo.archivos.length} libro(s)${G.ultimo.version ? " como versión nueva (ese mes ya tenía libros)" : ""}.` : " por descarga."}` +
            `</p>`
          : ""
      }
    </div>`;
  }
  main.innerHTML =
    `${
      embebido
        ? `<p class="sub" style="margin:8px 0">`
        : `<div class="cab-dia"><h2>Generar manning</h2>
    <span class="sub">`
    }Carga el consolidado de vuelos (FECHA, VUELO, PROYECTO, HORA ETD, ORIGEN, DESTINO). Se marcan las personas de cada vuelo con los esquemas de cada base y sale igual que con la macro.${embebido ? "</p>" : "</span></div>"}
  <div class="gen-arriba">
    <div class="panel gen-p">` +
    `<h3>1. Carpeta de los manning</h3>
      ${
        CARPETA.h
          ? `<p><b>${esc(CARPETA.h.name)} / Manning_Eficiencia</b>` +
            `${CARPETA.ok ? " · dentro de tu carpeta general" : ` · <span class="malo">carpeta general sin conectar: haz clic en el botón rojo de arriba</span>`}` +
            `</p>
        <p class="nota">Cada exportación crea dentro la carpeta del mes (por ejemplo ${carpetaMes(new Date().toISOString().slice(0, 7))}). Si el mes ya tiene libros, los nuevos llevan _V_ con fecha y hora.</p>`
          : CARPETA_M.h
            ? `<p><b>${esc(CARPETA_M.h.name)}</b>` +
              `${CARPETA_M.ok ? " · conectada" : ` · <span class="malo">sin permiso: se pide al exportar</span>`}` +
              `</p>
        <p class="nota">Cada exportación crea dentro la carpeta del mes (por ejemplo ${carpetaMes(new Date().toISOString().slice(0, 7))}). Si el mes ya tiene libros, los nuevos llevan _V_ con fecha y hora.</p>`
            : `<p class="nota">Escoge dónde guardar. Se crea la carpeta <b>Manning_Eficiencia</b> (o usa la que escojas si ya se llama así) y adentro una carpeta por mes.</p>`
      }
      ${CARPETA.h ? "" : `<button class="btn claro" id="bGenCarpeta">${CARPETA_M.h ? "Cambiar carpeta" : "Escoger carpeta"}</button>`}` +
    `</div>
    <div class="panel gen-p"><h3>2. Consolidado de vuelos</h3>
      <div class="soltar" id="genSoltar"><p style="margin:0 0 8px">Arrastra aquí el Excel consolidado</p>` +
    `<button class="btn prim" id="bGenArchivo">Escoger archivo</button></div></div>
  </div>
  ${cuerpo}
  <details class="panel gen-p gen-cfg" ${APP.genCfgAbierto ? "open" : ""}>` +
    `<summary>Configuración de la exportación</summary>
    <label class="fila-f">Bases que se incluyen (origen) <input id="gBases" value="${esc(gc.bases)}" size="48">` +
    `</label>
    <label class="fila-f">` +
    `<input type="checkbox" id="gNac" ${gc.nacional ? "checked" : ""}> Generar MANNING_NACIONAL con todas las bases</label>
    <label class="fila-f">Bases con libro consolidado además de los de responsables <input id="gCons" value="${esc(gc.consolidado)}" size="20">` +
    `</label>
    <p class="nota">Responsables: una línea por base, <code>BASE | NOMBRE: PROYECTO, PROYECTO | NOMBRE: …</code>. Cada responsable genera MANNING_&lt;BASE&gt;_&lt;NOMBRE&gt;. Dos personas que comparten archivo van juntas (ANGIE_JENY). Una base sin línea genera un solo libro.</p>
    <textarea id="gResp" rows="4" style="width:100%;font-family:inherit">` +
    `${esc(gc.responsables)}</textarea>
    <div class="gen-bot"><button class="btn claro" id="bGenGuardar">Guardar configuración</button>` +
    `<button class="btn claro" id="bGenDef">Volver a la de la macro</button></div>
    <p class="nota">Los esquemas y exclusiones son los de la Ficha de cada base en el validador.</p></details>`;
  bindGen();
}

// Conecta los botones de la pantalla Generar manning.
function bindGen() {
  if ($("#bGenCarpeta")) $("#bGenCarpeta").onclick = () => elegirCarpetaManning();
  $("#bGenArchivo").onclick = () => $("#fGen").click();
  const z = $("#genSoltar");
  z.ondragover = e => {
    e.preventDefault();
    z.classList.add("sobre");
  };
  z.ondragleave = () => z.classList.remove("sobre");
  z.ondrop = e => {
    e.preventDefault();
    z.classList.remove("sobre");
    if (e.dataTransfer.files[0]) generarDesdeArchivo(e.dataTransfer.files[0]);
  };
  const cfgD = $(".gen-cfg");
  cfgD.ontoggle = () => {
    APP.genCfgAbierto = cfgD.open;
  };
  $("#bGenGuardar").onclick = () => {
    APP.reglas.gen = {
      bases: listaG($("#gBases").value).join(","),
      nacional: $("#gNac").checked,
      consolidado: listaG($("#gCons").value).join(","),
      responsables: $("#gResp").value.trim()
    };
    guardarReglas();
    if (APP.gen) APP.gen.elegidos = null;
    toast("Configuración guardada.");
    render();
  };
  $("#bGenDef").onclick = () => {
    delete APP.reglas.gen;
    guardarReglas();
    if (APP.gen) APP.gen.elegidos = null;
    render();
  };
  if (!APP.gen) return;
  document.querySelectorAll("[data-u]").forEach(
    c =>
      (c.onchange = () => {
        if (c.checked) APP.gen.elegidos.add(c.dataset.u);
        else APP.gen.elegidos.delete(c.dataset.u);
        $("#bGenExp").textContent = `Exportar ${APP.gen.elegidos.size} libro(s)`;
      })
  );
  $("#genTodos").onclick = ev => {
    ev.preventDefault();
    APP.gen.elegidos = null;
    render();
  };
  $("#genNinguno").onclick = ev => {
    ev.preventDefault();
    APP.gen.elegidos = new Set();
    render();
  };
  $("#bGenExp").onclick = exportarManning;
  $("#bGenSorteo").onclick = llevarAlSorteo;
}
