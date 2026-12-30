/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 21 · Cobertura y descansos
   ──────────────────────────────────────────────────────────────────────────
   Pestaña "Cobertura" de la programación: por día y por grupo de personal, cuántas personas se necesitan,
   cuántas tienen turno, cuántas descansan o tienen novedad, y si faltan o sobran. Debajo, el resumen de las
   personas que no descansaron lo suficiente (12 h entre turnos, 24 h alrededor del descanso en 6x1, más de 8
   días seguidos). Las dos cosas salen también en el Excel de la programación (hojas COBERTURA y DESCANSOS).
   Usa:  validarProg(), infoCelda(), requisitos() y filasSorteo() (capítulo 14).
   Deja: renderCobertura(), datosCobertura(), hojasCoberturaExcel().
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

// Resumen del día: una fila por grupo con lo requerido, lo que hay y la diferencia.
function filasCoberturaDia(C, fd, faltas) {
  const filasDia =
    C.grupos
      .map(g => {
        const x = fd[g];
        const diasFalta = C.dias.filter(iso => C.porDia[iso][g].dif !== null && C.porDia[iso][g].dif < 0);
        const peor = diasFalta.sort((a, b) => C.porDia[a][g].dif - C.porDia[b][g].dif)[0];
        return (
          `<tr class="${/\|/.test(g) ? "cob-sub" : ""}"><td><b>${esc(nombreGrupo(g))}</b>` +
          `</td>
      <td class="num" title="${x.req === null ? "Este día el sorteo no tiene turnos de este grupo" : "Turnos de este grupo en el plan de turnos (sorteo) del día"}">` +
          `${x.req === null ? "—" : x.req}` +
          `</td>
      <td class="num" title="${g === "TODO" ? "Comodines: pueden cubrir cualquier grupo" : "Personas del grupo − descansos − cursos − novedades"}">` +
          `${x.disp}${g === "TODO" && x.disp ? " <small>comodines</small>" : ""}</td>
      <td class="num">` +
          `${x.turno}${x.cursoYTurno ? ` <small title="También tuvieron curso">(${x.cursoYTurno} con curso)</small>` : ""}` +
          (`</td><td class="num">${x.curso}</td><td class="num">${x.desc}</td><td class="num">${x.nov}</td>` +
            `<td class="num">`) +
          `${x.vacio}${x.otro ? ` <small title="Celdas con un texto que no es horario, D, novedad ni curso">+${x.otro} otro</small>` : ""}` +
          `</td>
      <td class="cob-dif ${x.dif === null ? "" : x.dif < 0 ? "falta" : "ok"}">${txtDif(x.dif)}</td>
      <td>` +
          `${diasFalta.length ? `<a href="#" data-cobir="${peor}" data-g="${g}">${diasFalta.length} día(s) · peor: ${fmtDiaCob(peor)}</a>` : `<span class="sub">ninguno</span>`}` +
          `</td></tr>`
        );
      })
      .join("") +
    (() => {
      const x = fd.TOTAL;
      return (
        `<tr class="cob-total"><td><b>Total de la base</b><small>todos los grupos juntos</small></td><td class="num">` +
        (`${x.req === null ? "—" : x.req}</td><td class="num">` +
          `${C.grupos.reduce((n, g) => n + (/\|/.test(g) ? 0 : fd[g].disp || 0), 0)}` +
          `</td>`) +
        `<td class="num">${x.turno}</td><td class="num">${x.curso}</td>
      <td class="num">${x.desc}</td><td class="num">${x.nov}</td><td class="num">${x.vacio}</td>` +
        `<td class="cob-dif ${x.dif === null ? "" : x.dif < 0 ? "falta" : "ok"}">${txtDif(x.dif)}</td>
      <td class="sub">` +
        `${x.dif !== null && x.dif >= 0 && faltas.length ? "Hay personas suficientes: el faltante es de grupo, no de gente." : ""}` +
        `</td></tr>`
      );
    })();
  return filasDia;
}

// La tabla del mes: un grupo por fila y un día por columna.
function tablaCoberturaMes(C, dia) {
  // mes completo
  const cabMes = C.dias
    .map(
      iso =>
        `<th class="${iso === dia ? "act" : ""}" data-cobdia="${iso}"><span>${DSEM_L[dowISO(iso)].slice(0, 1)}</span>` +
        `${+iso.slice(8)}</th>`
    )
    .join("");
  const filasMes = [...C.grupos, "TOTAL"]
    .map(
      g =>
        `<tr class="${g === "TOTAL" ? "cob-total" : /\|/.test(g) ? "cob-sub" : ""}"><td class="cob-g">` +
        `${esc(nombreGrupo(g))}</td>` +
        `${C.dias
          .map(iso => {
            const x = C.porDia[iso][g];
            const cls = x.dif === null ? "nd" : x.dif < 0 ? (x.dif <= -3 ? "f3" : x.dif === -2 ? "f2" : "f1") : "ok";
            return (
              `<td class="cobm ${cls} ${iso === dia ? "act" : ""}" data-cobir="${iso}" data-g="${g}" title="${esc(`${nombreGrupo(g)} · ${fmtDiaCob(iso)}\nRequeridos: ${x.req ?? "—"} · con turno: ${x.turno} · descansan: ${x.desc} · novedad: ${x.nov} · en curso: ${x.curso} · sin asignar: ${x.vacio}\n${txtDif(x.dif)}\nClic: ir a la programación de ese día`)}">` +
              `${x.dif === null ? "" : x.dif === 0 ? "✓" : x.dif > 0 ? "+" + x.dif : x.dif}</td>`
            );
          })
          .join("")}` +
        `</tr>`
    )
    .join("");
  return { cabMes, filasMes };
}

// Botones de la pestaña Cobertura.
function bindCobertura(main, C, dia) {
  $("#cobAnt").onclick = () => {
    APP.cobDia = C.dias[C.dias.indexOf(dia) - 1];
    render();
  };
  $("#cobSig").onclick = () => {
    APP.cobDia = C.dias[C.dias.indexOf(dia) + 1];
    render();
  };
  main.querySelectorAll("[data-cobdia]").forEach(
    th =>
      (th.onclick = () => {
        APP.cobDia = th.dataset.cobdia;
        render();
      })
  );
  main.querySelectorAll("[data-cobir]").forEach(
    el =>
      (el.onclick = ev => {
        ev.preventDefault();
        irADiaProg(el.dataset.cobir, el.dataset.g);
      })
  );
  main.querySelectorAll("[data-cobord]").forEach(
    a =>
      (a.onclick = ev => {
        ev.preventDefault();
        APP.cobOrden = a.dataset.cobord;
        render();
      })
  );
  main.querySelectorAll("[data-cobcaso]").forEach(
    tr =>
      (tr.onclick = () => {
        const [pid, iso] = tr.dataset.cobcaso.split("|");
        irACeldaProg(pid, iso);
      })
  );
}

// Pestaña Cobertura (APP.progVista === "cobertura").
function renderCobertura(main) {
  if (!APP.rec.prog) APP.rec.prog = { celdas: {} };
  const V = validarProg(),
    C = datosCobertura(V);
  if (!C.dias.length) {
    main.innerHTML = `${avisoHist()}${cabProg(V)}<div class="panel" style="padding:16px">Este mes no tiene días.</div>`;
    bindTabsProg();
    return;
  }
  const dia = C.dias.includes(APP.cobDia) ? APP.cobDia : C.dias[0];
  const fd = C.porDia[dia];
  // resumen del día
  const faltas = C.grupos
    .filter(g => fd[g].dif !== null && fd[g].dif < 0)
    .filter((g, i, l) => g !== "CARGA" || !l.some(x => /^CARGA\|/.test(x))) // si falta en una carga, se dice cuál
    .map(g => `${-fd[g].dif} en ${nombreGrupo(g).toLowerCase()}`);
  const filasDia = filasCoberturaDia(C, fd, faltas);
  const { cabMes, filasMes } = tablaCoberturaMes(C, dia);
  // descansos insuficientes
  const casos = [...V.casos].sort((a, b) =>
    APP.cobOrden === "persona" ? a.p.nombre.localeCompare(b.p.nombre) || a.iso.localeCompare(b.iso) : gravedad(b) - gravedad(a)
  );
  const personasCaso = new Set(casos.map(c => c.p.id)).size;
  const filaCaso = c =>
    `<tr data-cobcaso="${c.p.id}|${c.iso}" class="${gravedad(c) >= 6 ? "grave" : ""}"><td${estiloColorP(c.p)}>` +
    `${esc(c.p.nombre)}<small>${esc(NOMBRE_GRUPO[grupoCob(c.p)])}</small></td>
    <td>` +
    `${c.tipo === "racha" || c.tipo === "largos" ? `${fmtDiaCob(c.desde)} → ${fmtDiaCob(c.iso)}` : c.tipo === "descanso" ? `${fmtDiaCob(c.desde)} → D → ${fmtDiaCob(c.iso)}` : `${fmtDiaCob(c.desde)} → ${fmtDiaCob(c.iso)}`}` +
    `</td>
    <td>${esc(c.texto)}</td>
    <td class="num">` +
    `${c.tipo === "racha" ? `${c.dias} días` : c.tipo === "largos" ? `${c.dias} turnos` : horasCortas(c.horas)}</td>` +
    `<td class="num">` +
    `${c.tipo === "racha" ? `máx. ${c.debe} días` : c.tipo === "semana" ? `máx. ${horasCortas(c.debe)}` : c.tipo === "largos" ? `máx. ${progCfg().largosMax}` : `${c.debe} h`}` +
    `</td>
    <td class="sub">${["racha", "largos", "semana"].includes(c.tipo) ? "" : esc(`${c.antes} → ${c.despues}`)}` +
    `</td></tr>`;
  main.innerHTML =
    `${avisoHist()}${cabProg(V)}
  <div class="cob-cab panel"><div class="cob-nav">` +
    `<button class="btn claro" id="cobAnt" ${C.dias.indexOf(dia) ? "" : "disabled"}>◀</button>
      <h3>` +
    `${esc(DSEM_L[dowISO(dia)][0] + DSEM_L[dowISO(dia)].slice(1).toLowerCase())} ${+dia.slice(8)} de ${esc(nombreMes(APP.rec.mes))}` +
    `</h3><button class="btn claro" id="cobSig" ${C.dias.indexOf(dia) < C.dias.length - 1 ? "" : "disabled"}>▶</button>` +
    `</div>
    <p class="cob-res ${faltas.length ? "malo" : ""}">` +
    `${faltas.length ? `Te faltan ${faltas.join(" · ")}.` : "Este día no le falta personal a ningún grupo con cantidad requerida."}` +
    `</p>
    <div class="desliza"><table class="t-cob"><thead><tr><th>Grupo de personal</th><th>Requeridos</th>` +
    `<th>Disponibles</th><th>Con turno</th><th>En curso</th><th>Descansan</th><th>Novedad</th><th>Sin asignar</th>` +
    `<th>Diferencia</th><th>Días del mes con faltantes</th></tr></thead>
      <tbody>${filasDia}</tbody></table>` +
    `</div>
    <p class="nota">Requeridos: los turnos que tiene el plan de turnos (el sorteo) de ese día para el grupo. Disponibles: personas del grupo menos las que descansan, están en curso o tienen novedad; las de "Sin grupo (TODO)" son comodines. "Con turno" cuenta a la persona en el grupo del turno que hace; un horario escrito a mano cuenta en el grupo de la persona y no ocupa ningún turno del sorteo. El total junta todos los grupos: si dice "Completo" pero un grupo dice "Faltan", sobra gente en otro grupo.</p>` +
    `</div>
  <div class="panel cob-mes">` +
    `<h3>Todo el mes <span>rojo = faltan · verde = completo o sobran · clic para ir a ese día de la programación</span>` +
    `</h3>
    <div class="desliza"><table class="t-cobm"><thead><tr><th></th>${cabMes}</tr></thead><tbody>${filasMes}` +
    `</tbody></table></div></div>
  <div class="panel cob-desc"><h3>Descansos y horas por revisar <span>` +
    `${casos.length ? `${personasCaso} persona(s) · ${casos.length} caso(s)` : "ninguno"}</span>` +
    `</h3>
    ${
      casos.length
        ? `<div style="padding:6px 12px" class="sub">Ordenar: <a href="#" data-cobord="gravedad" class="${APP.cobOrden === "persona" ? "" : "act"}">más grave primero</a> · <a href="#" data-cobord="persona" class="${APP.cobOrden === "persona" ? "act" : ""}">por persona</a> · clic en un caso para corregirlo</div>
      <div class="desliza">` +
          `<table class="t-casos"><thead><tr><th>Persona</th><th>Días</th><th>Qué pasó</th><th>Tuvo</th><th>Regla</th>` +
          `<th>Turnos</th></tr></thead><tbody>${casos.map(filaCaso).join("")}</tbody></table></div>`
        : `<p style="padding:10px 12px">Todas las personas descansaron lo que deben: ${progCfg().descansoMin} h entre turnos, ${progCfg().descansoD} h alrededor del descanso, máximo 7 días seguidos, ${topeTxt()} y máximo ${progCfg().largosMax} turnos seguidos de ${progCfg().largoHoras} h.</p>`
    }` +
    `</div>`;
  bindTabsProg();
  bindCobertura(main, C, dia);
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

// Encabezado común de Programación y Cobertura, con las dos pestañas.
function cabProg(V) {
  return htmlCabProg(V);
} // el mismo de la plantilla (capítulo 45)

// Pestañas de la Programación: plantilla, cobertura y restricciones.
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

// Desde la cobertura: abre la programación con ese día marcado y, si viene un grupo, avisa el resumen.
function irADiaProg(iso, g) {
  APP.progVista = "plantilla";
  APP.progDiaMarcado = iso;
  APP.progSel = null;
  APP.cobDia = iso;
  render();
  setTimeout(() => {
    const th = document.querySelector(`#gridP th[data-iso="${iso}"]`);
    if (th) {
      const gr = $("#gridP");
      gr.scrollLeft = Math.max(0, th.offsetLeft - gr.clientWidth / 2);
    }
    if (g) {
      const x = datosCobertura().porDia[iso][g];
      toast(
        `${nombreGrupo(g)} · ${fmtDiaCob(iso)}: ${x.turno} con turno${x.req !== null ? ` de ${x.req} requeridos — ${txtDif(x.dif).toLowerCase()}` : ""}, ${x.desc} descansan, ${x.nov} con novedad.`
      );
    }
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
