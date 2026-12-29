/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 11 · Exportar a Excel
   ──────────────────────────────────────────────────────────────────────────
   Arma el libro del sorteo: una hoja por día con la cuadrícula coloreada por turno, y el resumen.
   Usa:  val(d) (5) y los colores (10).
   Deja: exportar(), exportarDias(), exportarBases().
   ══════════════════════════════════════════════════════════════════════════ */

/* ============================ EXPORTAR A EXCEL ============================ */
const GRIS_QUITADO = "FF4A4F57"; // turno quitado a propósito en la programación (capítulo 26)

const C = {
  fijo: "FFE2EAD0",
  marino: "FF1B365D",
  azul: "FF366092",
  turno: "FFBDD7EE",
  negro: "FF000000",
  blanco: "FFFFFFFF",
  rojo: "FFC00000"
};

// Fila de títulos de una hoja: azul marino, letra blanca, bordes, anchos y fila fija. La usan todos los Excel de la app.
function titulosExcel(ws, titulos, anchos = [], opc = {}) {
  titulos.forEach((t, i) => {
    const c = ws.getRow(1).getCell(i + 1);
    c.value = t;
    c.fill = relleno(C.marino);
    c.font = { bold: true, color: { argb: C.blanco } };
    c.border = borde;
    c.alignment = { vertical: "middle", wrapText: true, ...(opc.centrado ? { horizontal: "center" } : {}) };
    if (anchos[i]) ws.getColumn(i + 1).width = anchos[i];
  });
  if (opc.alto) ws.getRow(1).height = opc.alto;
  ws.views = [{ state: "frozen", ySplit: 1 }];
  return ws;
}

const relleno = c => ({ type: "pattern", pattern: "solid", fgColor: { argb: c } });
const borde = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
// Colores de turno al exportar: pasteles de intensidad media. El mismo horario lleva el mismo color en todo el libro.
// percnota morado claro, carga verde claro, terna azul claro, otro puesto durazno
const COLORES_DEF = { perc: "#D9C2F0", carga: "#C6EFCE", terna: "#BDD7EE", otro: "#F8CBAD" };

// Paletas para escoger en Configuración (los mismos 18 huecos; el primer color es el del primer horario del día)
const PALETAS = {
  "Pastel medio": [
    "#F4A6A6",
    "#F7C59F",
    "#F3E08A",
    "#B5DE8C",
    "#8FD3C1",
    "#8EC5E8",
    "#A9B8F0",
    "#C9A7EB",
    "#EDA5D3",
    "#F2B880",
    "#D4C88B",
    "#9ED6A0",
    "#7FC8D6",
    "#B3A2D9",
    "#E8A0A0",
    "#C5D98A",
    "#9FB7D9",
    "#E6B3CC"
  ],
  "Vivos": [
    "#FF6B6B",
    "#FFA94D",
    "#FFD43B",
    "#69DB7C",
    "#38D9A9",
    "#4DABF7",
    "#748FFC",
    "#9775FA",
    "#F783AC",
    "#FF922B",
    "#A9E34B",
    "#3BC9DB",
    "#DA77F2",
    "#FCC419",
    "#20C997",
    "#5C7CFA",
    "#E599F7",
    "#FF8787"
  ],
  "Tierra": [
    "#D9A47C",
    "#C8B07A",
    "#A8B57E",
    "#8FAE8B",
    "#B79A82",
    "#D4B483",
    "#9C8F6F",
    "#C1A57B",
    "#A3B18A",
    "#CDB79E",
    "#B08968",
    "#BFA37C",
    "#8E9F7A",
    "#D6C29A",
    "#A98467",
    "#C9B18A",
    "#9AAE8E",
    "#C7A27C"
  ],
  "Fríos": [
    "#9AD0EC",
    "#8EC3D9",
    "#A0C4FF",
    "#BDB2FF",
    "#9BF6FF",
    "#7FB7BE",
    "#A8DADC",
    "#90BEDE",
    "#B8C0FF",
    "#87CEEB",
    "#99C1DE",
    "#A2D2FF",
    "#B5EAD7",
    "#8ECAE6",
    "#C3B1E1",
    "#9FD8CB",
    "#AEC6CF",
    "#B0C4DE"
  ],
  "Cálidos": [
    "#FFB4A2",
    "#FFCDB2",
    "#FFD6A5",
    "#FDFFB6",
    "#FFC6FF",
    "#F9C74F",
    "#F9844A",
    "#F8961E",
    "#F3722C",
    "#FFADAD",
    "#FFC09F",
    "#FFEE93",
    "#FCF5C7",
    "#F4A261",
    "#E9C46A",
    "#F6BD60",
    "#F28482",
    "#F5CAC3"
  ],
  "Alto contraste": [
    "#E6194B",
    "#3CB44B",
    "#FFE119",
    "#4363D8",
    "#F58231",
    "#911EB4",
    "#42D4F4",
    "#F032E6",
    "#BFEF45",
    "#FABED4",
    "#469990",
    "#DCBEFF",
    "#9A6324",
    "#FFFAC8",
    "#AAFFC3",
    "#808000",
    "#FFD8B1",
    "#A9A9A9"
  ]
};

const PALETA_DEF = [
  "FFF4A6A6",
  "FFF7C59F",
  "FFF3E08A",
  "FFB5DE8C",
  "FF8FD3C1",
  "FF8EC5E8",
  "FFA9B8F0",
  "FFC9A7EB",
  "FFEDA5D3",
  "FFF2B880",
  "FFD4C88B",
  "FF9ED6A0",
  "FF7FC8D6",
  "FFB3A2D9",
  "FFE8A0A0",
  "FFC5D98A",
  "FF9FB7D9",
  "FFE6B3CC"
];

// Horario como clave para su color: mayúsculas y un solo espacio.
const claveHorario = t =>
  SC.up(t || "")
    .replace(/\s+/g, " ")
    .trim();

// Colores elegidos en Configuración (o los de fábrica); en ExcelJS van como ARGB "FFRRGGBB"
const aArgb = h =>
  "FF" +
  String(h || "")
    .replace("#", "")
    .toUpperCase()
    .padStart(6, "0")
    .slice(-6);

// Colores elegidos en Configuración, completados con los de fábrica.
const coloresConf = () => {
  let c = APP.reglas.colores || {};
  // los de fábrica anteriores
  if (SC.up(c.perc) === "#C6EFCE" && SC.up(c.carga) === "#4B2A7B") c = Object.assign({}, c, { perc: null, carga: null });
  return {
    perc: c.perc || COLORES_DEF.perc,
    carga: c.carga || COLORES_DEF.carga,
    terna: c.terna || COLORES_DEF.terna,
    otro: c.otro || COLORES_DEF.otro,
    turnos: c.turnos && c.turnos.length ? c.turnos : PALETA_DEF.map(x => "#" + x.slice(2))
  };
};

const PALETA_TURNOS = () => coloresConf().turnos.map(aArgb);

// ¿texto blanco sobre este color? (fondos oscuros como el morado de la carga)
const oscuro = argb => {
  const n = parseInt(argb.slice(2), 16),
    r = n >> 16,
    g = (n >> 8) & 255,
    b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
};

// Mapa horario -> color para los días que se exportan: horarios ordenados por hora de entrada, un color cada uno.
function coloresTurnos(dias) {
  const hs = new Map();
  for (const d of dias)
    for (const f of diaDe(d).filas) {
      const k = claveHorario(f.horario);
      if (!k || hs.has(k)) continue;
      const h = SC.leerHorario(f.horario, false, cfg());
      if (h.valido) hs.set(k, h.horas[0]);
    }
  const orden = [...hs.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  const pal = PALETA_TURNOS();
  return Object.fromEntries(orden.map(([k], i) => [k, pal[i % pal.length]]));
}

// Fila 1: títulos y las 96 horas.
function encabezadoHoja(conVal, K, ws) {
  // encabezados
  const enc = {
    1: "FECHA",
    2: "VUELO",
    3: "PROYECTO",
    4: "HORA ETD",
    5: "ORIGEN",
    6: "DESTINO",
    [K.con]: "CONCECUTIVO",
    [K.est]: "",
    [K.hor]: "HORARIOS"
  };
  // Con personas en la programación, la columna entre CONCECUTIVO y HORARIOS lleva el nombre de quien tiene el turno
  // (CONCECUTIVO · NOMBRE · HORARIOS; las franjas no se corren de columna). Un estado del turno (PT…) va entre paréntesis.
  const conNombres = hayNombresProg();
  if (conNombres) {
    enc[K.est] = "NOMBRE";
    ws.getColumn(K.est).width = 38;
  }
  if (conVal) Object.assign(enc, { 9: "POSICIONES", 10: "VALIDACIÓN DEL VUELO" });
  const f1 = ws.getRow(1);
  f1.height = 20;
  for (const [c, t] of Object.entries(enc)) {
    const cel = f1.getCell(+c);
    cel.value = t;
    cel.fill = relleno(+c <= (conVal ? 10 : 6) ? C.marino : C.azul);
    cel.font = { bold: true, color: { argb: C.blanco } };
    cel.alignment = { horizontal: "center", vertical: "middle" };
    cel.border = borde;
  }
  for (let s = 0; s < NF; s++) {
    const cel = f1.getCell(K.s0 + s);
    cel.value = (s * 15) / 1440;
    cel.numFmt = "hh:mm";
    cel.fill = relleno(C.azul);
    cel.font = { bold: true, color: { argb: C.blanco } };
    cel.alignment = { horizontal: "center" };
    cel.border = borde;
  }
  return conNombres;
}

// Los vuelos del día, a la izquierda.
function vuelosEnHoja(conVal, ws, vuelos, v) {
  // vuelos
  vuelos.forEach((fl, i) => {
    const row = ws.getRow(2 + i),
      info = v.infoV[fl.id];
    const [y, m, dd] = fl.fecha.split("-").map(Number);
    row.getCell(1).value = new Date(Date.UTC(y, m - 1, dd));
    row.getCell(1).numFmt = "dd/mm/yyyy";
    row.getCell(2).value = /^\d+$/.test(fl.vuelo) ? +fl.vuelo : fl.vuelo;
    row.getCell(3).value = fl.proyecto;
    if (fl.etd !== null) {
      row.getCell(4).value = fl.etd / 1440;
      row.getCell(4).numFmt = "hh:mm";
    }
    row.getCell(5).value = fl.origen;
    row.getCell(6).value = fl.destino;
    if (conVal) {
      row.getCell(9).value = info.reqMax ? `${info.cob}/${info.reqMax}` : "—";
      row.getCell(10).value = info.estado;
    }
    for (const c of conVal ? [1, 2, 3, 4, 5, 6, 9, 10] : [1, 2, 3, 4, 5, 6]) {
      const cel = row.getCell(c);
      cel.border = borde;
      cel.alignment = { horizontal: c === 10 ? "left" : "center", vertical: "middle" };
      if (conVal && !info.ok && [2, 9, 10].includes(c)) {
        cel.fill = relleno(C.negro);
        cel.font = { bold: true, color: { argb: C.blanco } };
      }
    }
  });
}

// Los 96 cuadritos de una fila, con el color de su turno.
function franjasEnHoja({ d, conVal, K, codExcel, row, vf, colorFila }) {
  for (let s = 0; s < NF; s++) {
    const c = vf.celdas[s],
      cel = row.getCell(K.s0 + s);
    if (c.contenido) cel.value = contenidoCelda(d, c, codExcel);
    cel.border = borde;
    cel.alignment = { horizontal: "center", vertical: "middle" };
    if (conVal && (c.fuera || c.raro)) {
      cel.fill = relleno(C.negro);
      cel.font = { bold: true, color: { argb: C.blanco } };
    } else if (conVal && c.pasa) cel.fill = relleno("FFF2C230");
    else if (c.turno && colorFila) {
      cel.fill = relleno(colorFila);
      if (oscuro(colorFila)) cel.font = { color: { argb: C.blanco } };
    } else if (c.fijo) cel.fill = relleno(C.fijo);
    else if (c.turno) cel.fill = relleno(C.turno);
  }
}

// Las filas del sorteo: consecutivo, nombre, horario y cuadritos.
function filasEnHoja({ d, colores, conVal, K, ws, dia, v, conNombres }) {
  // sorteo
  const codExcel = codigoExcel(d); // R5834: inicial de la posición y número (capítulo 44)
  let nConsec = 0;
  dia.filas.forEach((f, r) => {
    const row = ws.getRow(2 + r),
      vf = v.filas[r];
    const ant = SC.up(f.marca) === "ANTERIOR";
    if (!ant) nConsec++;
    row.getCell(K.con).value = ant ? "ANTERIOR" : nConsec;
    row.getCell(K.est).value = f.estado || null;
    row.getCell(K.hor).value = f.horario || null;
    for (const c of [K.con, K.est, K.hor]) {
      const cel = row.getCell(c);
      cel.border = borde;
      cel.alignment = { horizontal: "center", vertical: "middle" };
    }
    if (conNombres) {
      const cel = row.getCell(K.est),
        quien = ant ? null : personaDeFila(d, f.id);
      cel.border = borde;
      cel.alignment = { horizontal: "left", vertical: "middle" };
      cel.value = f.estado ? `(${f.estado})` : null;
      if (quien) {
        cel.value = quien.nombre + (f.estado ? ` (${f.estado})` : "");
        if (quien.color) cel.fill = relleno("FF" + quien.color.slice(1).toUpperCase());
      } else if (turnoSinPersona(d, f, null)) {
        cel.value = "SIN ASIGNAR";
        cel.fill = relleno("FFC62828");
        cel.font = { bold: true, color: { argb: C.blanco } };
      } else if (turnoQuitado(d, f, null)) {
        cel.value = "QUITADO EN PROGRAMACIÓN";
        cel.fill = relleno(GRIS_QUITADO);
        cel.font = { bold: true, color: { argb: C.blanco } };
      }
    }
    // Prioridad del color de HORARIOS: negro (horas extras o error) > rojo (sin persona) > gris oscuro (quitado en
    // programación) > color del horario
    const quitado = !turnoSinPersona(d, f) && turnoQuitado(d, f),
      sinPersona = turnoSinPersona(d, f) || quitado;
    if (sinPersona)
      for (const c of [K.con, K.est, K.hor]) {
        const cel = row.getCell(c);
        cel.fill = relleno(quitado ? GRIS_QUITADO : "FFC62828");
        cel.font = { bold: true, color: { argb: C.blanco } };
      } // turno sin persona o quitado
    // la franja del turno se pinta: percnota y carga con su color fijo; los demás turnos, con el color de su horario
    const cc = coloresConf();
    const colorFila = f.fijo
      ? aArgb({ CARGA: cc.carga, TERNA: cc.terna, OTRO: cc.otro }[f.fijo.tipo] || cc.perc)
      : colores[claveHorario(f.horario)] || null;
    if (colorFila && !sinPersona) {
      row.getCell(K.hor).fill = relleno(colorFila);
      if (oscuro(colorFila)) row.getCell(K.hor).font = { color: { argb: C.blanco } };
    }
    // horario en negro: error de la fila (con la validación) o turno de horas extras (siempre, aunque esté sin persona)
    if ((conVal && vf.kError) || vf.largo) {
      row.getCell(K.hor).fill = relleno(C.negro);
      row.getCell(K.hor).font = { bold: true, color: { argb: C.blanco } };
    }
    franjasEnHoja({ d, conVal, K, codExcel, row, vf, colorFila });
  });
}

// Contadores y alertas debajo del sorteo (solo con "incluir la validación").
function contadoresEnHoja(ws, vuelos, dia, v) {
  // contadores y alertas debajo
  const base = 2 + Math.max(vuelos.length, dia.filas.length) + 2;
  const cab = (r, c, t) => {
    const cel = ws.getRow(r).getCell(c);
    cel.value = t;
    cel.fill = relleno(C.marino);
    cel.font = { bold: true, color: { argb: C.blanco } };
    cel.border = borde;
    cel.alignment = { horizontal: "center" };
  };
  cab(base, 9, "VALOR");
  cab(base, 10, "CONTADOR");
  const cont = v.cont;
  [
    [cont.completas, "VUELOS COMPLETOS"],
    [cont.unaPos, "VUELOS CON UNA SOLA POSICIÓN"],
    [cont.noAparecen, "VUELOS QUE NO APARECEN EN EL SORTEO"],
    [cont.horasTurno, "HORAS EN TURNO"],
    [cont.horasAsig, "HORAS ASIGNADAS"],
    [cont.fijos, "PUESTOS FIJOS (PERCNOTAS Y CARGA)"]
  ].forEach(([val_, lab], i) => {
    const row = ws.getRow(base + 1 + i);
    row.getCell(9).value = val_;
    row.getCell(10).value = lab;
    row.getCell(9).font = { bold: true };
    row.getCell(10).font = { bold: true, color: { argb: C.marino } };
    row.getCell(9).alignment = { horizontal: "center" };
    row.getCell(9).border = borde;
    row.getCell(10).border = borde;
  });
  const ba = base + 8;
  cab(ba, 9, "N°");
  ws.mergeCells(ba, 10, ba, 14);
  cab(ba, 10, `ALERTAS Y COMENTARIOS: ${v.alertas.length ? v.alertas.length : "✔ SIN ALERTAS"}`);
  ws.getRow(ba).getCell(10).alignment = { horizontal: "left" };
  v.alertas.forEach((a, i) => {
    const r = ba + 1 + i;
    ws.mergeCells(r, 10, r, 14);
    const row = ws.getRow(r);
    row.getCell(9).value = i + 1;
    row.getCell(10).value = a;
    row.getCell(9).font = { bold: true, color: { argb: C.rojo } };
    row.getCell(10).font = { color: { argb: C.rojo } };
    row.getCell(9).alignment = { horizontal: "center" };
    for (let c = 9; c <= 14; c++) row.getCell(c).border = borde;
  });
}

// Hoja de Excel de un día con el formato del sorteo actual (manning A:F, CONCECUTIVO, HORARIOS, 96 franjas) y su resumen.
function hojaDia(wb, d, colores = coloresTurnos([d])) {
  // Formato del archivo de sorteo: A:F manning · I CONCECUTIVO · J (sin título) · K HORARIOS · L:DC franjas.
  // Con "incluir la validación": I POSICIONES · J VALIDACIÓN · L CONCECUTIVO · M · N HORARIOS · O:DF franjas, más
  // contadores y alertas.
  const conVal = !!cfg().exportarValidacion;
  const K = conVal ? { con: 12, est: 13, hor: 14, s0: 15 } : { con: 9, est: 10, hor: 11, s0: 12 };
  const ws = wb.addWorksheet(d, { views: [{ state: "frozen", xSplit: K.hor, ySplit: 1 }] });
  const vuelos = [...vuelosDia(d)].sort((a, b) => (a.etd ?? 0) - (b.etd ?? 0));
  const dia = diaDe(d),
    v = val(d);
  const anchos = conVal ? [12, 10, 14, 10, 8, 9, 3, 3, 12, 50, 3, 13, 7, 30] : [12, 10, 14, 10, 8, 9, 3, 3, 13, 7, 30];
  anchos.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });
  for (let s = 0; s < NF; s++) ws.getColumn(K.s0 + s).width = 9;
  const conNombres = encabezadoHoja(conVal, K, ws);
  vuelosEnHoja(conVal, ws, vuelos, v);
  filasEnHoja({ d, colores, conVal, K, ws, dia, v, conNombres });
  escribirResumenDia(ws, d, v, ws.lastRow ? ws.lastRow.number + 2 : 4, K.s0 + 24);
  if (!conVal) return;
  contadoresEnHoja(ws, vuelos, dia, v);
}

// Resumen en palabras de lo que dice el sorteo de un día: qué está bien y qué hay que revisar.
function resumenDia(d, v = val(d)) {
  const info = id => v.infoV[id],
    vs = vuelosDia(d).filter(x => !x.cancelado && info(x.id).reqMax), // los que cuentan, como en la pantalla
    c = v.cont;
  const [y, m] = APP.rec.mes.split("-").map(Number);
  const fecha = new Date(Date.UTC(y, m - 1, +d)).toLocaleDateString("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC"
  });
  const faltan = vs.filter(x => info(x.id).total && info(x.id).faltan);
  const noEstan = vs.filter(x => !info(x.id).total);
  const fuera = vs.filter(x => info(x.id).total && (info(x.id).fueraTurno || info(x.id).fueraHor));
  const pend = {};
  for (const p of v.pendientes) (pend[p.fid] ||= []).push(p);
  const nPend = v.pendientes.length;
  const ok = !v.alertas.length && !nPend;
  const secciones = [];
  const pct = c.horasTurno ? Math.round((100 * c.horasAsig) / c.horasTurno) : 0;
  secciones.push([
    "",
    [
      `${vs.length} vuelos en el manning: ${c.completas} completos${faltan.length ? `, ${faltan.length} con posiciones faltantes` : ""}${noEstan.length ? `, ${noEstan.length} que no aparecen en el sorteo` : ""}.`,
      `Turnos que empiezan este día: ${c.turnosVuelo} de vuelo, ${c.turnosCarga} de carga y ${c.turnosPerc} de percnota. Horas en turno: ${c.horasTurno.toFixed(2)}; horas asignadas a vuelos: ${c.horasAsig.toFixed(2)} (${pct}%).`,
      ...(excluidosDia(d).length ? [`${excluidosDia(d).length} vuelo(s) que no cuentan en ${APP.rec.base}: no se revisan.`] : [])
    ],
    false
  ]);
  if (ok)
    secciones.push([
      "",
      [
        "Todo en orden: cada vuelo tiene sus posiciones completas, dentro de su horario y del turno de la persona, y no quedan posiciones por ubicar."
      ],
      false
    ]);
  if (faltan.length)
    secciones.push([
      "Vuelos con posiciones faltantes",
      faltan.map(x => {
        const i = info(x.id);
        return `${x.codigo} (ETD ${x.etdTxt}): faltan personas desde las ${SC.hhmm(i.primFalta * 15)}; cubierto ${i.cob} de ${i.reqMax}.`;
      }),
      true
    ]);
  if (noEstan.length)
    secciones.push([
      `Vuelos que no aparecen en el sorteo (${noEstan.length})`,
      noEstan
        .slice()
        .sort((a, b) => a.etd - b.etd)
        .map(x => {
          const ps = pend[x.id] || [];
          return `${x.codigo} (ETD ${x.etdTxt}): necesita ${info(x.id).reqMax} persona(s) y no tiene ninguna${ps.length ? `; ${ps.length} posición(es) por ubicar desde las ${SC.hhmm(Math.min(...ps.map(p => p.ini)) * 15)}` : ""}.`;
        }),
      true
    ]);
  // posiciones por ubicar de vuelos que sí están en el sorteo (los que no aparecen ya se listan arriba)
  const parciales = Object.entries(pend).filter(([fid]) => !noEstan.some(x => x.id === fid));
  if (parciales.length)
    secciones.push([
      `Posiciones sin asignar de vuelos que ya están en el sorteo (${parciales.reduce((n, [, ps]) => n + ps.length, 0)})`,
      parciales.map(([fid, ps]) => {
        const x = vs.find(z => z.id === fid),
          g = {};
        ps.forEach(p => {
          const k = `de ${SC.hhmm(p.ini * 15)} a ${SC.hhmm(p.fin * 15)}`;
          g[k] = (g[k] || 0) + 1;
        });
        return `${x ? x.codigo : fid}: ${ps.length} posición(es) por ubicar (${Object.entries(g)
          .map(([k, n]) => (n > 1 ? `${n} × ${k}` : k))
          .join(", ")}).`;
      }),
      true
    ]);
  if (fuera.length)
    secciones.push([
      "Posiciones fuera de turno o de horario",
      fuera.map(x => {
        const i = info(x.id);
        return `${x.codigo} (ETD ${x.etdTxt}): ${[i.fueraTurno ? `${i.fueraTurno * 15} min fuera del turno de la persona` : "", i.fueraHor ? `asignado fuera de su horario desde las ${SC.hhmm(i.primFueraHor * 15)}` : ""].filter(Boolean).join("; ")}.`;
      }),
      true
    ]);
  if (v.alertasFila.length) secciones.push(["Turnos con observaciones", v.alertasFila.slice(), true]);
  return {
    ok,
    fecha,
    titulo: `RESUMEN DEL DÍA · ${fecha.toUpperCase()} · ${ok ? "TODO EN ORDEN" : "REVISAR"}`,
    secciones,
    corto: ok
      ? "OK"
      : [
          faltan.length ? `${faltan.length} vuelo(s) con faltantes` : "",
          noEstan.length ? `${noEstan.length} sin sorteo` : "",
          nPend ? `${nPend} posiciones sin asignar` : "",
          fuera.length ? `${fuera.length} fuera de turno/horario` : "",
          v.alertasFila.length ? `${v.alertasFila.length} observación(es) de turnos` : ""
        ]
          .filter(Boolean)
          .join(" · ")
  };
}

// Escribe en la hoja el RESUMEN DEL DÍA (texto de resumenDia) dos filas debajo del sorteo.
function escribirResumenDia(ws, d, v, fila, hastaCol) {
  const R = resumenDia(d, v);
  const linea = (texto, estilo) => {
    ws.mergeCells(fila, 1, fila, hastaCol);
    const cel = ws.getRow(fila).getCell(1);
    cel.value = texto;
    Object.assign(cel, estilo || {});
    cel.alignment = { horizontal: "left", vertical: "middle", wrapText: false };
    fila++;
  };
  linea(R.titulo, { fill: relleno(R.ok ? "FF2E7D4F" : C.rojo), font: { bold: true, size: 12, color: { argb: C.blanco } } });
  for (const [t, ls, malo] of R.secciones) {
    if (t) linea(t, { font: { bold: true, color: { argb: malo ? C.rojo : C.marino } } });
    for (const l of ls) linea(`  • ${l}`, { font: { color: { argb: malo ? C.rojo : "FF222222" } } });
  }
}

// Hoja RESUMEN del libro: un renglón por día con contadores y ESTADO DEL DÍA.
function hojaResumen(wb, dias) {
  const ws = wb.addWorksheet("RESUMEN");
  const enc = [
    "DÍA",
    "VUELOS",
    "VUELOS COMPLETOS",
    "UNA SOLA POSICIÓN",
    "NO APARECEN",
    "PIEZAS SIN ASIGNAR",
    "HORAS EN TURNO",
    "HORAS ASIGNADAS",
    "TURNOS DE VUELO",
    "TURNOS DE CARGA",
    "TURNOS DE PERCNOTA",
    "POR CORREGIR",
    "ALERTAS",
    "ESTADO DEL DÍA"
  ];
  titulosExcel(
    ws,
    enc,
    enc.map((_, i) => (i ? 14 : 10)),
    { centrado: true, alto: 32 }
  );
  dias.forEach((d, i) => {
    const v = val(d),
      c = v.cont,
      S = datosResumen(d), // lo mismo que dice el botón Resumen de ese día
      row = ws.getRow(2 + i);
    [
      +d,
      c.vuelos,
      c.completas,
      c.unaPos,
      c.noAparecen,
      c.piezasPendientes,
      c.horasTurno,
      c.horasAsig,
      c.turnosVuelo,
      c.turnosCarga,
      c.turnosPerc,
      S.rojo.length,
      S.ama.length
    ].forEach((x, j) => {
      const cel = row.getCell(j + 1);
      cel.value = x;
      cel.border = borde;
      cel.alignment = { horizontal: "center" };
    });
    if (S.rojo.length) row.getCell(12).font = { bold: true, color: { argb: C.rojo } };
    const est = row.getCell(14),
      R = resumenDia(d, v),
      bien = R.ok && !S.rojo.length; // un turno sin persona no lo ve la validación, pero sí hay que corregirlo
    est.value = bien ? "✔ Todo en orden" : "Revisar: " + (R.ok ? S.rojo.map(x => x.t).join(" · ") : R.corto);
    est.border = borde;
    est.font = { bold: !bien, color: { argb: bien ? "FF2E7D4F" : C.rojo } };
  });
  ws.getColumn(14).width = 70;
}

// Exporta el día abierto o el mes completo de la proyección a Excel (carpeta de trabajo o descarga).
async function exportar(todos) {
  if (!APP.rec) return;
  const lista = Array.isArray(todos) ? todos : null; // exportarDias pasa la lista de días elegidos
  if (lista && lista.length === diasDelMes().length) todos = true;
  const dias = lista && todos !== true ? lista : todos ? diasDelMes() : /^\d+$/.test(APP.dia) ? [APP.dia] : null;
  if (!dias) {
    toast("Abre un día para exportarlo, o exporta el mes completo.");
    return;
  }
  toast("Generando el Excel…");
  await new Promise(r => setTimeout(r, 30));
  const buf = await libroSorteo(dias, todos === true || dias.length > 1);
  // Proyección: un solo archivo por mes que queda con este rango de días y se rehace solo con cada cambio.
  // Una copia del historial sale aparte, en la carpeta de la base, y no cambia el rango de la proyección.
  if (APP.ver)
    return entregar(
      buf,
      `SORTEO_${sufijoUnidad()}_${APP.rec.mes}_HISTORIAL.xlsx`,
      APP.rec.base,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
  APP.rec.expSorteo = { dias: todos === true ? null : dias.slice() };
  guardar();
  return entregar(
    buf,
    nombreSorteo(APP.rec),
    carpetaSorteo(APP.rec),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
}

// Exporta solo los días que elijas (casillas, todos/ninguno o un rango). El RESUMEN incluye solo esos días.
async function exportarDias() {
  if (!APP.rec) return;
  const ds = diasDelMes(),
    [y, m] = APP.rec.mes.split("-").map(Number);
  const marcados = new Set(APP.diasExp && APP.diasExp.mes === APP.rec.clave ? APP.diasExp.dias : ds);
  const casillas = ds
    .map(d => {
      const w = new Date(Date.UTC(y, m - 1, +d)).getUTCDay();
      return (
        `<label class="dia-exp">` +
        `<input type="checkbox" data-dexp="${d}" ${marcados.has(d) ? "checked" : ""}> ${DSEM[w]} ${+d}</label>`
      );
    })
    .join("");
  const r = dialogo(
    "Exportar días",
    `<p class="sub">Marca los días que quieres en el Excel. El resumen solo incluye esos días.</p>
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:8px 0">
      <button type="button" class="btn claro" id="dxTodos">Todos</button>` +
      `<button type="button" class="btn claro" id="dxNinguno">Ninguno</button>
      <span style="margin-left:8px">Del <input id="dxDesde" type="number" min="1" max="${ds.length}" style="width:52px"> al <input id="dxHasta" type="number" min="1" max="${ds.length}" style="width:52px">` +
      `</span>
      <button type="button" class="btn claro" id="dxRango">Marcar solo ese rango</button></div>
    <div class="dias-exp">${casillas}</div>`,
    [{ t: "Cancelar" }, { t: "Exportar", prim: true }]
  );
  const cb = () => [...document.querySelectorAll("[data-dexp]")];
  $("#dxTodos").onclick = () =>
    cb().forEach(x => {
      x.checked = true;
    });
  $("#dxNinguno").onclick = () =>
    cb().forEach(x => {
      x.checked = false;
    });
  $("#dxRango").onclick = () => {
    const a = +$("#dxDesde").value,
      b = +$("#dxHasta").value || a;
    if (!a) return;
    cb().forEach(x => {
      const n = +x.dataset.dexp;
      x.checked = n >= Math.min(a, b) && n <= Math.max(a, b);
    });
  };
  const res = await r;
  const elegidos = cb()
    .filter(x => x.checked)
    .map(x => x.dataset.dexp);
  if (res !== 1) return;
  if (!elegidos.length) {
    toast("No marcaste ningún día.");
    return;
  }
  APP.diasExp = { mes: APP.rec.clave, dias: elegidos };
  return exportar(elegidos);
}

let workerExcel = null,
  nExcel = 0;

// Pasa el libro a bytes en otro hilo (Worker), para que la pantalla no se congele mientras se guardan los Excel solos.
// El contenido es el mismo que da ExcelJS aquí; si el navegador no deja usar el otro hilo, se hace aquí.
function bytesExcel(wb) {
  const aqui = () => wb.xlsx.writeBuffer();
  let w;
  try {
    if (!workerExcel) {
      const codigo = `${document.getElementById("exceljsSrc").textContent}
const H = {};
self.onmessage = async e => {
  if (e.data.hoja) { (H[e.data.n] ||= []).push(e.data.hoja); return; }
  try { const x = new ExcelJS.Workbook().xlsx, model = e.data.model; model.worksheets = H[e.data.n] || []; delete H[e.data.n]; x.workbook = { model }; const b = new Uint8Array(await x.writeBuffer()); self.postMessage({ n: e.data.n, b }, [b.buffer]); }
  catch (err) { self.postMessage({ n: e.data.n, error: String(err && err.message || err) }); }
};`;
      workerExcel = new Worker(URL.createObjectURL(new Blob([codigo], { type: "text/javascript" })));
    }
    w = workerExcel;
  } catch (e) {
    return aqui();
  }
  return new Promise((ok, mal) => {
    const n = ++nExcel,
      fin = f => {
        w.removeEventListener("message", oye);
        w.removeEventListener("error", falla);
        f();
      };
    const oye = e => {
      if (e.data.n === n) fin(() => (e.data.b ? ok(e.data.b) : aqui().then(ok, mal)));
    };
    const falla = () =>
      fin(() => {
        workerExcel = null;
        aqui().then(ok, mal);
      });
    w.addEventListener("message", oye);
    w.addEventListener("error", falla);
    // las hojas viajan una por una, con un respiro entre ellas; al final, los datos generales del libro
    (async () => {
      try {
        const hojas = wb.worksheets;
        for (const h of hojas) {
          const m = h.model;
          // el rango viaja como texto (A1:DC40)
          w.postMessage({ n, hoja: Object.assign({}, m, { dimensions: m.dimensions && String(m.dimensions) }) });
          await new Promise(r => setTimeout(r, 0));
        }
        const g = wb._worksheets;
        let model;
        wb._worksheets = [];
        try {
          model = wb.model;
        } finally {
          wb._worksheets = g;
        }
        w.postMessage({ n, model });
      } catch (e) {
        fin(() => aqui().then(ok, mal));
      }
    })();
  });
}

// Libro ExcelJS con la hoja RESUMEN y una hoja por cada día pedido.
async function libroSorteo(dias, conResumen) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Validador de sorteos";
  if (conResumen) hojaResumen(wb, dias);
  const colores = coloresTurnos(dias);
  const t0 = performance.now();
  for (const d of dias) {
    const antes = PINTANDO;
    PINTANDO = new Map();
    try {
      hojaDia(wb, d, colores);
    } finally {
      PINTANDO = antes;
    }
    await new Promise(r => setTimeout(r, 0));
  } // una hoja a la vez: la pantalla no se congela
  const buf = await bytesExcel(wb);
  anotarMedida("armar Excel del sorteo (" + dias.length + " días)", performance.now() - t0);
  return buf;
}

// guarda en la carpeta de trabajo (BASE/archivo) o, si no hay carpeta, descarga
async function entregar(datos, nombre, sub, tipo, silencio) {
  if (await escribirEnCarpeta(sub, nombre, datos)) {
    if (!silencio) toast(`Guardado en ${CARPETA.h.name}/${sub}/${nombre}`);
    return "carpeta";
  }
  descargar(datos, nombre, tipo);
  return "descarga";
}

// Exporta el mes de varias bases a la vez: un libro por base.
async function exportarBases() {
  if (!APP.rec) return;
  await refrescarClaves();
  const mes = APP.rec.mes;
  const claves = [...new Set([...(APP.claves || []), APP.rec.clave])].filter(k => k.endsWith("|" + mes)).sort();
  const html =
    `<p>Sale un Excel por cada base (o grupo) con todo ${esc(nombreMes(mes))}: un resumen y una hoja por día.</p>
    <div id="expLista" style="border:1px solid var(--linea);border-radius:4px;padding:6px 8px;max-height:260px;overflow:auto">` +
    `${claves
      .map(
        k =>
          `<label class="fila-f" style="padding:2px 0"><input type="checkbox" value="${esc(k)}" checked> <b>` +
          `${esc(nombreUnidad(k))}</b></label>`
      )
      .join("")}` +
    `</div>
    <p class="nota">` +
    `${
      CARPETA.ok
        ? `Se guardan en la carpeta <b>${esc(CARPETA.h.name)}` +
          `</b>, en PROYECCION SORTEO de cada base, y desde ahí se actualizan solos con el mes completo.`
        : "Se descargan uno por uno; el navegador puede pedirte permiso para descargar varios archivos. Con una carpeta general se guardan directo, en la carpeta de cada base."
    }` +
    `</p>`;
  if ((await dialogo("Exportar el mes de varias bases", html, [{ t: "Cancelar" }, { t: "Exportar", prim: true }])) !== 1) return;
  const elegidas = [...$("#expLista").querySelectorAll("input:checked")].map(c => c.value);
  if (!elegidas.length) {
    toast("No marcaste ninguna base.");
    return;
  }
  clearTimeout(tGuardar);
  await guardar(true);
  const actual = APP.rec,
    estado = { dia: APP.dia, ver: APP.ver, comparar: APP.comparar, estReglas: APP.estReglas };
  const hechos = [];
  try {
    for (const k of elegidas) {
      const rec = k === actual.clave ? actual : await DB.get(k);
      if (!rec) continue;
      toast(`Generando ${nombreUnidad(rec.clave)}…`);
      prepararRegistro(rec);
      cacheVal = {};
      const como = await exportar(true);
      hechos.push(nombreUnidad(rec.clave));
      if (como === "descarga") await new Promise(r => setTimeout(r, 400)); // los navegadores bloquean descargas muy seguidas
      if (k !== actual.clave) await DB.put(rec);
    }
  } finally {
    APP.rec = actual;
    Object.assign(APP, estado);
    cacheVal = {};
    render();
  }
  toast(`Exportadas ${hechos.length} base(s): ${hechos.join(", ")}.`);
}
