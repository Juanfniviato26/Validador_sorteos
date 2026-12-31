/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 21 · Cobertura y descansos
   ──────────────────────────────────────────────────────────────────────────
   Por día y por grupo de personal, cuántas personas se necesitan (se ve en Disponibilidad, al tocar un día),
   cuántas tienen turno, cuántas descansan o tienen novedad, y si faltan o sobran. Debajo, el resumen de las
   personas que no descansaron lo suficiente (12 h entre turnos, 24 h alrededor del descanso en 6x1, más de 8
   días seguidos). Las dos cosas salen también en el Excel de la programación (hojas COBERTURA y DESCANSOS).
   Usa:  validarProg(), infoCelda(), requisitos() y filasSorteo() (capítulo 14).
   Deja: datosCobertura(), htmlCasosDesc(), hojasCoberturaExcel().
   ══════════════════════════════════════════════════════════════════════════ */

// Grupos en el orden en que se muestran. TODO = personas sin grupo concreto (pueden hacer cualquier turno).
const GRUPOS_COB = ["AGENTE DE VUELO", "CARGA", "PERCNOTA", "TERNA", "SUPERVISOR", "TODO"];

const NOMBRE_GRUPO = {
  "AGENTE DE VUELO": "Agente de vuelo",
  CARGA: "Carga",
  PERCNOTA: "Percnota",
  TERNA: "Terna",
  SUPERVISOR: "Supervisor",
  TODO: "Sin grupo (TODO)",
  TOTAL: "Total de la base"
};

// Nombre de un grupo. La carga de una sola aerolínea va como "CARGA|COPA".
const nombreGrupo = g => (/^CARGA\|/.test(g) ? `Carga ${g.slice(6)[0]}${g.slice(7).toLowerCase()}` : NOMBRE_GRUPO[g] || g);

// Grupo de una persona para la cobertura: el primero de sus grupos concretos, o TODO.
function grupoCob(p) {
  const t = tiposDe(p);
  return GRUPOS_COB.find(g => g !== "TODO" && t.includes(g)) || "TODO";
}

// Personas requeridas de un grupo un día: los turnos que tiene el sorteo de ese día (el plan de turnos, capítulo 29).
function requeridos(g, delSorteo) {
  return delSorteo[g] !== undefined ? { n: delSorteo[g], manual: false } : null;
}

// Cuenta todo por día y grupo. "Con turno" va al grupo del turno que hace la persona (un TODO que hace un turno
// de carga suma en Carga); descansos, novedades, cursos y celdas vacías van al grupo de la persona.
function datosCobertura(V = validarProg()) {
  const dias = V.cols.filter(enMes),
    out = {};
  // la carga también se cuenta por aerolínea, si hay turnos o personas de una en particular
  const cargas = [
    ...new Set([
      ...dias.flatMap(iso => filasSorteo(iso.slice(8)).map(f => requisitos(iso.slice(8), f).carga)),
      ...V.ps.flatMap(cargasDe)
    ])
  ]
    .filter(Boolean)
    .sort();
  for (const iso of dias) {
    const d = iso.slice(8),
      fila = {};
    const delSorteo = {};
    for (const f of filasSorteo(d)) {
      const g = requisitos(d, f).tipo;
      delSorteo[g] = (delSorteo[g] || 0) + 1;
    }
    for (const g of GRUPOS_COB) fila[g] = { turno: 0, curso: 0, desc: 0, nov: 0, vacio: 0, otro: 0, cursoYTurno: 0 };
    for (const p of V.ps) {
      const inf = V.celdas[`${p.id}|${iso}`].inf,
        gp = grupoCob(p);
      if (inf.tipo === "turno" && inf.req.tipo === "OJT")
        fila[gp].curso++; // en capacitación
      else if (inf.tipo === "turno") fila[GRUPOS_COB.includes(inf.req.tipo) ? inf.req.tipo : gp].turno++;
      else if (inf.tipo === "manual") {
        // horario escrito a mano: grupo de la persona (TODO hace vuelos)
        const gm = gp === "TODO" ? "AGENTE DE VUELO" : gp;
        fila[gm].turno++;
        if (inf.curso) fila[gm].cursoYTurno++;
      } else if (inf.tipo === "curso") fila[gp].curso++;
      else if (inf.tipo === "D") fila[gp].desc++;
      else if (inf.tipo === "ausencia") fila[gp].nov++;
      else if (inf.tipo === "vacio") fila[gp].vacio++;
      else fila[gp].otro++;
    }
    const dsp = disponiblesDia(iso); // personas del grupo que pueden trabajar ese día (capítulo 29)
    for (const g of GRUPOS_COB) {
      const r = requeridos(g, delSorteo),
        x = fila[g];
      x.disp = (dsp[g] || {}).disp || 0;
      x.req = r ? r.n : null;
      x.dif = r ? x.turno - r.n : null;
    }
    // total de la base: todas las personas con turno contra la suma de lo requerido, sin importar el grupo
    const conReq = GRUPOS_COB.filter(g => fila[g].req !== null);
    const T = { turno: 0, curso: 0, desc: 0, nov: 0, vacio: 0, otro: 0, cursoYTurno: 0 };
    for (const g of GRUPOS_COB) for (const k of Object.keys(T)) T[k] += fila[g][k];
    T.req = conReq.length ? conReq.reduce((n, g) => n + fila[g].req, 0) : null;
    T.dif = T.req === null ? null : T.turno - T.req;
    fila.TOTAL = T;
    for (const c of cargas) fila[`CARGA|${c}`] = coberturaCarga(c, iso, V);
    out[iso] = fila;
  }
  // grupos que tienen algo en el mes (personas, turnos o requeridos)
  const usados = GRUPOS_COB.filter(
    g => V.ps.some(p => grupoCob(p) === g) || dias.some(iso => out[iso][g].turno || out[iso][g].req)
  );
  return { dias, porDia: out, grupos: usados.flatMap(g => (g === "CARGA" ? [g, ...cargas.map(c => `CARGA|${c}`)] : [g])) };
}

// Lo mismo para la carga de una aerolínea: sus turnos y las personas que la hacen. Va dentro de Carga y no suma al total.
function coberturaCarga(c, iso, V) {
  const x = { turno: 0, curso: 0, desc: 0, nov: 0, vacio: 0, otro: 0, cursoYTurno: 0, disp: 0 },
    d = iso.slice(8);
  for (const p of V.ps) {
    const inf = V.celdas[`${p.id}|${iso}`].inf,
      suya = cargasDe(p).includes(c),
      ojt = inf.req && inf.req.tipo === "OJT";
    if (inf.tipo === "turno" && !ojt) x.turno += inf.req.carga === c ? 1 : 0;
    if (!suya) continue;
    if (inf.tipo === "manual" && cargasDe(p).length === 1) x.turno++;
    else if (inf.tipo === "curso" || ojt) x.curso++;
    else if (inf.tipo === "D") x.desc++;
    else if (inf.tipo === "ausencia") x.nov++;
    else if (inf.tipo === "vacio") x.vacio++;
    else if (inf.tipo === "novedad") x.otro++;
    if (!["D", "ausencia", "curso"].includes(inf.tipo) && !ojt && !tiposDe(p).includes("NO OPERATIVO")) x.disp++;
  }
  x.req = filasSorteo(d).filter(f => requisitos(d, f).carga === c).length;
  x.dif = x.turno - x.req;
  return x;
}

const txtDif = n => (n === null ? "—" : n < 0 ? `Faltan ${-n}` : n > 0 ? `Sobran ${n}` : "Completo");
const fmtDiaCob = iso => `${DSEM_L[dowISO(iso)].slice(0, 3).toLowerCase()} ${+iso.slice(8)}`;
// 7.5 → "7 h 30".
const horasCortas = h =>
  `${Math.floor(h)} h${Math.round((h % 1) * 60) ? ` ${String(Math.round((h % 1) * 60)).padStart(2, "0")}` : ""}`;

// Los descansos y horas por revisar, uno por renglón: clic lleva a la casilla.
function htmlCasosDesc(V) {
  const casos = [...V.casos].sort((a, b) =>
    APP.cobOrden === "persona" ? a.p.nombre.localeCompare(b.p.nombre) || a.iso.localeCompare(b.iso) : gravedad(b) - gravedad(a)
  );
  const incumple = V.ps.reduce(
    (n, p) => n + V.cols.filter(iso => (V.celdas[`${p.id}|${iso}`].al || []).some(a => /^Restricción/.test(a[1]))).length,
    0
  );
  const filaCaso = c =>
    `<tr data-cobcaso="${c.p.id}|${c.iso}" class="${gravedad(c) >= 6 ? "grave" : ""}"><td${estiloColorP(c.p)}>` +
    `${esc(c.p.nombre)}<small>${esc(NOMBRE_GRUPO[grupoCob(c.p)])}</small></td><td>` +
    `${c.tipo === "descanso" ? `${fmtDiaCob(c.desde)} → D → ${fmtDiaCob(c.iso)}` : `${fmtDiaCob(c.desde)} → ${fmtDiaCob(c.iso)}`}</td>` +
    `<td>${esc(c.texto)}</td><td class="num">` +
    (`${c.tipo === "racha" ? `${c.dias} días` : c.tipo === "largos" ? `${c.dias} turnos` : horasCortas(c.horas)}</td>` +
      `<td class="num">`) +
    `${c.tipo === "racha" ? `máx. ${c.debe} días` : c.tipo === "semana" ? `máx. ${horasCortas(c.debe)}` : c.tipo === "largos" ? `máx. ${progCfg().largosMax}` : `${c.debe} h`}</td>` +
    (`<td class="sub">${["racha", "largos", "semana"].includes(c.tipo) ? "" : esc(`${c.antes} → ${c.despues}`)}</td>` + `</tr>`);
  return (
    `<div class="panel cob-desc"><h3>Descansos y horas por revisar <span>` +
    `${casos.length ? `${cuantos(new Set(casos.map(c => c.p.id)).size, "persona", "personas")} · ${cuantos(casos.length, "caso", "casos")}` : "ninguno"}</span></h3>` +
    (casos.length
      ? `<div style="padding:6px 12px" class="sub">Ordenar: <a href="#" data-cobord="gravedad" class="${APP.cobOrden === "persona" ? "" : "act"}">más grave primero</a> · ` +
        `<a href="#" data-cobord="persona" class="${APP.cobOrden === "persona" ? "act" : ""}">por persona</a> · clic en un caso para corregirlo</div>` +
        (`<div class="desliza"><table class="t-casos"><thead><tr><th>Persona</th><th>Días</th><th>Qué pasó</th>` +
          `<th>Tuvo</th><th>Regla</th>`) +
        `<th>Turnos</th></tr></thead><tbody>${casos.map(filaCaso).join("")}</tbody></table></div>`
      : `<p style="padding:10px 12px">Todas las personas descansaron lo que deben: ${progCfg().descansoMin} h entre turnos, ${progCfg().descansoD} h alrededor del descanso, máximo 7 días seguidos, ${topeTxt()} y máximo ${progCfg().largosMax} turnos seguidos de ${progCfg().largoHoras} h.</p>`) +
    (incumple
      ? `<p class="rojo-t" style="padding:0 12px 10px">` +
        `${cuantos(incumple, "turno puesto a mano no cumple", "turnos puestos a mano no cumplen")} una restricción de la persona: en la programación salen en amarillo.</p>`
      : "") +
    `</div>`
  );
}

// Botones de esa lista.
function bindCasosDesc(main) {
  main.querySelectorAll("[data-cobord]").forEach(
    a =>
      (a.onclick = ev => {
        ev.preventDefault();
        APP.cobOrden = a.dataset.cobord;
        render();
      })
  );
  main.querySelectorAll("[data-cobcaso]").forEach(tr => (tr.onclick = () => irACeldaProg(...tr.dataset.cobcaso.split("|"))));
}

// Qué tan grave es un caso: horas que le faltaron (o días de más en una racha, contados como 3 h cada uno).
const gravedad = c =>
  c.tipo === "racha"
    ? (c.dias - c.debe) * 3
    : c.tipo === "semana"
      ? c.horas - c.debe
      : c.tipo === "largos"
        ? (c.dias - progCfg().largosMax) * 4
        : c.debe - c.horas;

// Encabezado común de Programación y Disponibilidad, con las dos pestañas.
function cabProg(V) {
  return htmlCabProg(V);
} // el mismo de la plantilla (capítulo 45)

// Pestañas de la Programación.
function bindTabsProg() {
  bindBarraOper();
  document.querySelectorAll("[data-pvista]").forEach(
    b =>
      (b.onclick = () => {
        APP.progVista = b.dataset.pvista;
        APP.verResProg = false;
        render();
        window.scrollTo(0, 0);
      })
  );
}

// Abre la programación con ese día marcado y a la vista.
function irADiaProg(iso) {
  APP.progVista = "plantilla";
  APP.progDiaMarcado = iso;
  APP.progSel = null;
  render();
  setTimeout(() => {
    const th = document.querySelector(`#gridP th[data-iso="${iso}"]`);
    if (!th) return;
    const gr = $("#gridP");
    gr.scrollLeft = Math.max(0, th.offsetLeft - gr.clientWidth / 2);
  }, 30);
}

// Desde un aviso: abre la plantilla y lleva hasta la celda de esa persona ese día.
function irACeldaProg(pid, iso) {
  APP.progVista = "plantilla";
  APP.progSel = { pid, iso };
  APP.progDiaMarcado = iso;
  render();
  setTimeout(() => {
    const td = document.querySelector(`#gridP td[data-p="${pid}"][data-iso="${iso}"]`),
      gr = $("#gridP");
    if (td && gr) {
      gr.scrollLeft = Math.max(0, td.offsetLeft - gr.clientWidth / 2);
      gr.scrollTop = Math.max(0, td.offsetTop - gr.clientHeight / 2);
    }
  }, 30);
}

// Hojas COBERTURA y DESCANSOS del Excel de la programación.
function hojasCoberturaExcel(wb, V) {
  const K = datosCobertura(V);
  const blanco = { bold: true, color: { argb: "FFFFFFFF" } };
  // COBERTURA: por cada grupo, un bloque de filas (requeridos, con turno, …, diferencia) y una columna por día
  const ws = wb.addWorksheet("COBERTURA", { views: [{ state: "frozen", xSplit: 2, ySplit: 2 }] });
  ws.getColumn(1).width = 20;
  ws.getColumn(2).width = 16;
  ws.getRow(1).getCell(1).value = "GRUPO";
  ws.getRow(1).getCell(2).value = "CONCEPTO";
  K.dias.forEach((iso, j) => {
    ws.getColumn(3 + j).width = 7;
    const c = ws.getRow(1).getCell(3 + j);
    c.value = new Date(iso + "T00:00:00Z");
    c.numFmt = "dd";
    ws.getRow(2).getCell(3 + j).value = DSEM_L[dowISO(iso)].slice(0, 3);
  });
  for (const r of [1, 2])
    ws.getRow(r).eachCell(c => {
      c.font = blanco;
      c.fill = relleno(C.marino);
      c.alignment = { horizontal: "center" };
    });
  const conceptos = [
    ["REQUERIDOS", "req"],
    ["CON TURNO", "turno"],
    ["EN CURSO", "curso"],
    ["DESCANSAN", "desc"],
    ["NOVEDAD", "nov"],
    ["SIN ASIGNAR", "vacio"],
    ["DIFERENCIA", "dif"]
  ];
  let r = 3;
  for (const g of [...K.grupos, "TOTAL"]) {
    conceptos.forEach(([t, k], i) => {
      const row = ws.getRow(r++);
      if (!i) row.getCell(1).value = nombreGrupo(g).toUpperCase();
      row.getCell(2).value = t;
      K.dias.forEach((iso, j) => {
        const x = K.porDia[iso][g],
          cel = row.getCell(3 + j);
        cel.value = x[k] === null ? null : x[k];
        cel.alignment = { horizontal: "center" };
        if (k === "dif" && x.dif !== null) cel.fill = relleno(x.dif < 0 ? "FFF4C7C3" : "FFD7EFDF");
      });
      if (k === "dif") row.font = { bold: true };
    });
    r++;
  }
  // DESCANSOS: un caso por fila
  const wd = wb.addWorksheet("DESCANSOS", { views: [{ state: "frozen", ySplit: 1 }] });
  const enc = [
    "CODIGO EMPRESARIAL",
    "CEDULA",
    "APELLIDOS Y NOMBRE",
    "GRUPO",
    "DESDE",
    "HASTA",
    "QUÉ PASÓ",
    "DESCANSÓ (H)",
    "DEBÍA (H)",
    "DÍAS / TURNOS SEGUIDOS",
    "TURNO ANTES",
    "TURNO DESPUÉS"
  ];
  titulosExcel(wd, enc, [16, 13, 34, 18, 12, 12, 34, 13, 11, 13, 22, 22], { centrado: true });
  [...V.casos]
    .sort((a, b) => a.p.nombre.localeCompare(b.p.nombre) || a.iso.localeCompare(b.iso))
    .forEach((c, i) => {
      const row = wd.getRow(2 + i);
      [
        c.p.codigo || null,
        c.p.cedula || null,
        c.p.nombre,
        NOMBRE_GRUPO[grupoCob(c.p)],
        new Date(c.desde + "T00:00:00Z"),
        new Date(c.iso + "T00:00:00Z"),
        c.texto,
        c.dias ? null : Math.round(c.horas * 100) / 100,
        c.dias ? null : c.debe,
        c.dias || null,
        c.dias ? null : c.antes,
        c.dias ? null : c.despues
      ].forEach((v, k) => {
        row.getCell(k + 1).value = v;
      });
      row.getCell(5).numFmt = row.getCell(6).numFmt = "dd/mm/yyyy";
    });
  if (!V.casos.length) wd.getRow(2).getCell(3).value = "Sin casos: todas las personas descansaron lo que deben.";
}
