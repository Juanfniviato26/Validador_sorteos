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
const NOMBRE_GRUPO = { "AGENTE DE VUELO": "Agente de vuelo", CARGA: "Carga", PERCNOTA: "Percnota", TERNA: "Terna", SUPERVISOR: "Supervisor", TODO: "Sin grupo (TODO)", TOTAL: "Total de la base" };
const DSEM_COB = [["L", 1], ["M", 2], ["X", 3], ["J", 4], ["V", 5], ["S", 6], ["D", 0]];   // se muestran de lunes a domingo; el número es dowISO (0 = domingo)

// Grupo de una persona para la cobertura: el primero de sus grupos concretos, o TODO.
function grupoCob(p) {
  const t = tiposDe(p);
  return GRUPOS_COB.find(g => g !== "TODO" && t.includes(g)) || "TODO";
}
// Personas requeridas que escribió el usuario (APP.reglas.cobertura[unidad][grupo] = [7 valores, por dowISO: 0 = domingo]).
// Un valor vacío quiere decir "lo que pida el sorteo".
function reqManual(U = unidad()) { return ((APP.reglas.cobertura ||= {})[U] ||= {}); }
function requeridos(iso, g, delSorteo) {
  const m = (reqManual()[g] || [])[dowISO(iso)];
  if (m !== undefined && m !== null && m !== "") return { n: +m, manual: true };
  return delSorteo[g] !== undefined ? { n: delSorteo[g], manual: false } : null;
}

// Cuenta todo por día y grupo. "Con turno" va al grupo del turno que hace la persona (un TODO que hace un turno
// de carga suma en Carga); descansos, novedades, cursos y celdas vacías van al grupo de la persona.
function datosCobertura(V = validarProg()) {
  const dias = V.cols.filter(enMes), out = {};
  for (const iso of dias) {
    const d = iso.slice(8), fila = {};
    const delSorteo = {};
    for (const f of filasSorteo(d)) { const g = requisitos(d, f).tipo; delSorteo[g] = (delSorteo[g] || 0) + 1; }
    for (const g of GRUPOS_COB) fila[g] = { turno: 0, curso: 0, desc: 0, nov: 0, vacio: 0, otro: 0, cursoYTurno: 0 };
    for (const p of V.ps) {
      const inf = V.celdas[`${p.id}|${iso}`].inf, gp = grupoCob(p);
      if (inf.tipo === "turno") fila[GRUPOS_COB.includes(inf.req.tipo) ? inf.req.tipo : gp].turno++;
      else if (inf.enlazado) fila[GRUPOS_COB.includes(inf.req.tipo) ? inf.req.tipo : gp].turno++;   // a mano, pero es un turno del sorteo
      else if (inf.tipo === "manual") {                         // horario escrito a mano: grupo de la persona (TODO hace vuelos)
        const gm = gp === "TODO" ? "AGENTE DE VUELO" : gp;
        fila[gm].turno++; if (inf.curso) fila[gm].cursoYTurno++;
      }
      else if (inf.tipo === "curso") fila[gp].curso++;
      else if (inf.tipo === "D") fila[gp].desc++;
      else if (inf.tipo === "ausencia") fila[gp].nov++;
      else if (inf.tipo === "vacio") fila[gp].vacio++;
      else fila[gp].otro++;
    }
    for (const g of GRUPOS_COB) {
      const r = requeridos(iso, g, delSorteo), x = fila[g];
      x.req = r ? r.n : null; x.reqManual = r ? r.manual : false;
      x.dif = r ? x.turno - r.n : null;
    }
    // total de la base: todas las personas con turno contra la suma de lo requerido, sin importar el grupo
    const conReq = GRUPOS_COB.filter(g => fila[g].req !== null);
    const T = { turno: 0, curso: 0, desc: 0, nov: 0, vacio: 0, otro: 0, cursoYTurno: 0 };
    for (const g of GRUPOS_COB) for (const k of Object.keys(T)) T[k] += fila[g][k];
    T.req = conReq.length ? conReq.reduce((n, g) => n + fila[g].req, 0) : null;
    T.reqManual = conReq.some(g => fila[g].reqManual);
    T.dif = T.req === null ? null : T.turno - T.req;
    fila.TOTAL = T;
    out[iso] = fila;
  }
  // grupos que tienen algo en el mes (personas, turnos o requeridos)
  const usados = GRUPOS_COB.filter(g => V.ps.some(p => grupoCob(p) === g) || dias.some(iso => out[iso][g].turno || out[iso][g].req));
  return { dias, porDia: out, grupos: usados };
}
const txtDif = n => n === null ? "—" : n < 0 ? `Faltan ${-n}` : n > 0 ? `Sobran ${n}` : "Completo";
const fmtDiaCob = iso => `${DSEM_L[dowISO(iso)].slice(0, 3).toLowerCase()} ${+iso.slice(8)}`;
const horasCortas = h => `${Math.floor(h)} h${Math.round((h % 1) * 60) ? ` ${String(Math.round((h % 1) * 60)).padStart(2, "0")}` : ""}`;

// Pestaña Cobertura (APP.progVista === "cobertura").
function renderCobertura(main) {
  if (!APP.rec.prog) APP.rec.prog = { celdas: {} };
  const V = validarProg(), C = datosCobertura(V);
  if (!C.dias.length) { main.innerHTML = `${avisoHist()}${cabProg(V)}<div class="panel" style="padding:16px">Este mes no tiene días.</div>`; bindTabsProg(); return; }
  const dia = C.dias.includes(APP.cobDia) ? APP.cobDia : C.dias[0];
  const fd = C.porDia[dia];
  // resumen del día
  const faltas = C.grupos.filter(g => fd[g].dif !== null && fd[g].dif < 0).map(g => `${-fd[g].dif} en ${NOMBRE_GRUPO[g].toLowerCase()}`);
  const filasDia = C.grupos.map(g => {
    const x = fd[g];
    const diasFalta = C.dias.filter(iso => C.porDia[iso][g].dif !== null && C.porDia[iso][g].dif < 0);
    const peor = diasFalta.sort((a, b) => C.porDia[a][g].dif - C.porDia[b][g].dif)[0];
    return `<tr><td><b>${esc(NOMBRE_GRUPO[g])}</b></td>
      <td class="num" title="${x.req === null ? "Sin cantidad: escríbela abajo si la necesitas" : x.reqManual ? "Cantidad que escribiste" : "Turnos de este grupo en el sorteo del día"}">${x.req === null ? "—" : x.req}${x.reqManual ? " ✎" : ""}</td>
      <td class="num">${x.turno}${x.cursoYTurno ? ` <small title="También tuvieron curso">(${x.cursoYTurno} con curso)</small>` : ""}</td><td class="num">${x.curso}</td><td class="num">${x.desc}</td><td class="num">${x.nov}</td><td class="num">${x.vacio}${x.otro ? ` <small title="Celdas con un texto que no es horario, D, novedad ni curso">+${x.otro} otro</small>` : ""}</td>
      <td class="cob-dif ${x.dif === null ? "" : x.dif < 0 ? "falta" : "ok"}">${txtDif(x.dif)}</td>
      <td>${diasFalta.length ? `<a href="#" data-cobir="${peor}" data-g="${g}">${diasFalta.length} día(s) · peor: ${fmtDiaCob(peor)}</a>` : `<span class="sub">ninguno</span>`}</td></tr>`;
  }).join("") + (() => {
    const x = fd.TOTAL;
    return `<tr class="cob-total"><td><b>Total de la base</b><small>todos los grupos juntos</small></td><td class="num">${x.req === null ? "—" : x.req}</td><td class="num">${x.turno}</td><td class="num">${x.curso}</td>
      <td class="num">${x.desc}</td><td class="num">${x.nov}</td><td class="num">${x.vacio}</td><td class="cob-dif ${x.dif === null ? "" : x.dif < 0 ? "falta" : "ok"}">${txtDif(x.dif)}</td>
      <td class="sub">${x.dif !== null && x.dif >= 0 && faltas.length ? "Hay personas suficientes: el faltante es de grupo, no de gente." : ""}</td></tr>`;
  })();
  // mes completo
  const cabMes = C.dias.map(iso => `<th class="${iso === dia ? "act" : ""}" data-cobdia="${iso}"><span>${DSEM_L[dowISO(iso)].slice(0, 1)}</span>${+iso.slice(8)}</th>`).join("");
  const filasMes = [...C.grupos, "TOTAL"].map(g => `<tr class="${g === "TOTAL" ? "cob-total" : ""}"><td class="cob-g">${esc(NOMBRE_GRUPO[g])}</td>${C.dias.map(iso => {
    const x = C.porDia[iso][g];
    const cls = x.dif === null ? "nd" : x.dif < 0 ? (x.dif <= -3 ? "f3" : x.dif === -2 ? "f2" : "f1") : "ok";
    return `<td class="cobm ${cls} ${iso === dia ? "act" : ""}" data-cobir="${iso}" data-g="${g}" title="${esc(`${NOMBRE_GRUPO[g]} · ${fmtDiaCob(iso)}\nRequeridos: ${x.req ?? "—"} · con turno: ${x.turno} · descansan: ${x.desc} · novedad: ${x.nov} · en curso: ${x.curso} · sin asignar: ${x.vacio}\n${txtDif(x.dif)}\nClic: ir a la programación de ese día`)}">${x.dif === null ? "" : x.dif === 0 ? "✓" : x.dif > 0 ? "+" + x.dif : x.dif}</td>`;
  }).join("")}</tr>`).join("");
  // cantidades requeridas (opcionales)
  const man = reqManual();
  const filasReq = C.grupos.map(g => `<tr><td>${esc(NOMBRE_GRUPO[g])}</td><td><input type="number" min="0" max="999" data-reqtodos="${g}" placeholder="—" title="Escribe un número para ponerlo en todos los días"></td>
    ${DSEM_COB.map(([l, i]) => `<td><input type="number" min="0" max="999" data-reqg="${g}" data-reqd="${i}" value="${(man[g] || [])[i] ?? ""}" placeholder="auto" title="${l}"></td>`).join("")}</tr>`).join("");
  // descansos insuficientes
  const casos = [...V.casos].sort((a, b) => (APP.cobOrden === "persona" ? a.p.nombre.localeCompare(b.p.nombre) || a.iso.localeCompare(b.iso)
    : gravedad(b) - gravedad(a)));
  const personasCaso = new Set(casos.map(c => c.p.id)).size;
  const filaCaso = c => `<tr data-cobcaso="${c.p.id}|${c.iso}" class="${gravedad(c) >= 6 ? "grave" : ""}"><td${estiloColorP(c.p)}>${esc(c.p.nombre)}<small>${esc(NOMBRE_GRUPO[grupoCob(c.p)])}</small></td>
    <td>${c.tipo === "racha" || c.tipo === "largos" ? `${fmtDiaCob(c.desde)} → ${fmtDiaCob(c.iso)}` : c.tipo === "descanso" ? `${fmtDiaCob(c.desde)} → D → ${fmtDiaCob(c.iso)}` : `${fmtDiaCob(c.desde)} → ${fmtDiaCob(c.iso)}`}</td>
    <td>${esc(c.texto)}</td>
    <td class="num">${c.tipo === "racha" ? `${c.dias} días` : c.tipo === "largos" ? `${c.dias} turnos` : horasCortas(c.horas)}</td><td class="num">${c.tipo === "racha" ? "máx. 8 días" : c.tipo === "largos" ? `máx. ${progCfg().largosMax}` : `${c.debe} h`}</td>
    <td class="sub">${c.tipo === "racha" || c.tipo === "largos" ? "" : esc(`${c.antes} → ${c.despues}`)}</td></tr>`;
  main.innerHTML = `${avisoHist()}${cabProg(V)}
  <div class="cob-cab panel"><div class="cob-nav"><button class="btn claro" id="cobAnt" ${C.dias.indexOf(dia) ? "" : "disabled"}>◀</button>
      <h3>${esc(DSEM_L[dowISO(dia)][0] + DSEM_L[dowISO(dia)].slice(1).toLowerCase())} ${+dia.slice(8)} de ${esc(nombreMes(APP.rec.mes))}</h3><button class="btn claro" id="cobSig" ${C.dias.indexOf(dia) < C.dias.length - 1 ? "" : "disabled"}>▶</button></div>
    <p class="cob-res ${faltas.length ? "malo" : ""}">${faltas.length ? `Te faltan ${faltas.join(" · ")}.` : "Este día no le falta personal a ningún grupo con cantidad requerida."}</p>
    <div class="desliza"><table class="t-cob"><thead><tr><th>Grupo de personal</th><th>Requeridos</th><th>Con turno</th><th>En curso</th><th>Descansan</th><th>Novedad</th><th>Sin asignar</th><th>Diferencia</th><th>Días del mes con faltantes</th></tr></thead>
      <tbody>${filasDia}</tbody></table></div>
    <p class="nota">Requeridos: si no escribes una cantidad, son los turnos que tiene el sorteo de ese día para el grupo (✎ = la escribiste tú). "Con turno" cuenta a la persona en el grupo del turno que hace; un horario escrito a mano que coincide con un turno del sorteo (hasta 30 min de diferencia) cuenta como ese turno. El total junta todos los grupos: si dice "Completo" pero un grupo dice "Faltan", sobra gente en otro grupo.</p></div>
  <div class="panel cob-mes"><h3>Todo el mes <span>rojo = faltan · verde = completo o sobran · clic para ir a ese día de la programación</span></h3>
    <div class="desliza"><table class="t-cobm"><thead><tr><th></th>${cabMes}</tr></thead><tbody>${filasMes}</tbody></table></div></div>
  <div class="panel cob-desc"><h3>Descansos insuficientes <span>${casos.length ? `${personasCaso} persona(s) · ${casos.length} caso(s)` : "ninguno"}</span></h3>
    ${casos.length ? `<div style="padding:6px 12px" class="sub">Ordenar: <a href="#" data-cobord="gravedad" class="${APP.cobOrden === "persona" ? "" : "act"}">más grave primero</a> · <a href="#" data-cobord="persona" class="${APP.cobOrden === "persona" ? "act" : ""}">por persona</a> · clic en un caso para corregirlo</div>
      <div class="desliza"><table class="t-casos"><thead><tr><th>Persona</th><th>Días</th><th>Qué pasó</th><th>Descansó</th><th>Debía</th><th>Turnos</th></tr></thead><tbody>${casos.map(filaCaso).join("")}</tbody></table></div>`
      : `<p style="padding:10px 12px">Todas las personas descansaron lo que deben: ${progCfg().descansoMin} h entre turnos, 24 h alrededor del descanso, máximo 8 días seguidos y máximo ${progCfg().largosMax} turnos seguidos de ${progCfg().largoHoras} h.</p>`}</div>
  <details class="panel cob-req" ${APP.cobReqAbierto ? "open" : ""}><summary><b>Personas requeridas por día</b> <span class="sub">(opcional: si lo dejas en blanco se usa lo que pide el sorteo)</span></summary>
    <div class="desliza"><table class="t-req"><thead><tr><th>Grupo</th><th>Todos los días</th>${DSEM_COB.map(([l]) => `<th>${l}</th>`).join("")}</tr></thead><tbody>${filasReq}</tbody></table></div>
    <div style="padding:6px 12px 10px"><button class="btn claro" id="cobReqBorrar">Volver a lo que pide el sorteo</button></div></details>`;
  bindTabsProg();
  $("#cobAnt").onclick = () => { APP.cobDia = C.dias[C.dias.indexOf(dia) - 1]; render(); };
  $("#cobSig").onclick = () => { APP.cobDia = C.dias[C.dias.indexOf(dia) + 1]; render(); };
  main.querySelectorAll("[data-cobdia]").forEach(th => th.onclick = () => { APP.cobDia = th.dataset.cobdia; render(); });
  main.querySelectorAll("[data-cobir]").forEach(el => el.onclick = ev => { ev.preventDefault(); irADiaProg(el.dataset.cobir, el.dataset.g); });
  main.querySelectorAll("[data-cobord]").forEach(a => a.onclick = ev => { ev.preventDefault(); APP.cobOrden = a.dataset.cobord; render(); });
  main.querySelectorAll("[data-cobcaso]").forEach(tr => tr.onclick = () => { const [pid, iso] = tr.dataset.cobcaso.split("|"); irACeldaProg(pid, iso); });
  const det = main.querySelector(".cob-req"); det.ontoggle = () => { APP.cobReqAbierto = det.open; };
  const guardarReq = () => { guardarReglas(); render(); };
  main.querySelectorAll("[data-reqg]").forEach(i => i.onchange = () => {
    const g = i.dataset.reqg, arr = (man[g] ||= [null, null, null, null, null, null, null]);
    arr[+i.dataset.reqd] = i.value === "" ? null : Math.max(0, Math.round(+i.value)); guardarReq();
  });
  main.querySelectorAll("[data-reqtodos]").forEach(i => i.onchange = () => {
    if (i.value === "") return; man[i.dataset.reqtodos] = Array(7).fill(Math.max(0, Math.round(+i.value))); guardarReq();
  });
  $("#cobReqBorrar").onclick = () => { APP.reglas.cobertura[unidad()] = {}; guardarReq(); };
}
// Qué tan grave es un caso: horas que le faltaron (o días de más en una racha, contados como 3 h cada uno).
const gravedad = c => c.tipo === "racha" ? (c.dias - 8) * 3 : c.tipo === "largos" ? (c.dias - progCfg().largosMax) * 4 : c.debe - c.horas;

// Encabezado común de Programación y Cobertura, con las dos pestañas.
function cabProg(V) {
  const vista = ["cobertura", "restricciones"].includes(APP.progVista) ? APP.progVista : "plantilla";
  return `<div class="cab-dia"><h2>Programación de ${esc(nombreMes(APP.rec.mes))}</h2><span class="sub">${esc(nombreUnidad(APP.rec.clave))} · ${V.ps.length} personas</span></div>
    <div class="tabs-p"><button data-pvista="plantilla" class="${vista === "plantilla" ? "act" : ""}">Programación</button><button data-pvista="cobertura" class="${vista === "cobertura" ? "act" : ""}">Cobertura${V.casos.length ? ` <i class="tab-n" title="Casos de descanso insuficiente">${V.casos.length}</i>` : ""}</button><button data-pvista="restricciones" class="${vista === "restricciones" ? "act" : ""}">Restricciones${restriccionesTodas().length ? ` <i class="tab-n gris">${restriccionesTodas().length}</i>` : ""}</button></div>`;
}
function bindTabsProg() {
  document.querySelectorAll("[data-pvista]").forEach(b => b.onclick = () => { APP.progVista = b.dataset.pvista; render(); window.scrollTo(0, 0); });
}
// Desde la cobertura: abre la programación con ese día marcado y, si viene un grupo, avisa el resumen.
function irADiaProg(iso, g) {
  APP.progVista = "plantilla"; APP.progDiaMarcado = iso; APP.progSel = null; APP.cobDia = iso;
  render();
  setTimeout(() => {
    const th = document.querySelector(`#gridP th[data-iso="${iso}"]`);
    if (th) { const gr = $("#gridP"); gr.scrollLeft = Math.max(0, th.offsetLeft - gr.clientWidth / 2); }
    if (g) { const x = datosCobertura().porDia[iso][g];
      toast(`${NOMBRE_GRUPO[g]} · ${fmtDiaCob(iso)}: ${x.turno} con turno${x.req !== null ? ` de ${x.req} requeridos — ${txtDif(x.dif).toLowerCase()}` : ""}, ${x.desc} descansan, ${x.nov} con novedad.`); }
  }, 30);
}
function irACeldaProg(pid, iso) {
  APP.progVista = "plantilla"; APP.progSel = { pid, iso }; APP.progDiaMarcado = iso;
  render();
  setTimeout(() => {
    const td = document.querySelector(`#gridP td[data-p="${pid}"][data-iso="${iso}"]`), gr = $("#gridP");
    if (td && gr) { gr.scrollLeft = Math.max(0, td.offsetLeft - gr.clientWidth / 2); gr.scrollTop = Math.max(0, td.offsetTop - gr.clientHeight / 2); }
  }, 30);
}

// Hojas COBERTURA y DESCANSOS del Excel de la programación.
function hojasCoberturaExcel(wb, V) {
  const K = datosCobertura(V);
  const blanco = { bold: true, color: { argb: "FFFFFFFF" } };
  // COBERTURA: por cada grupo, un bloque de filas (requeridos, con turno, …, diferencia) y una columna por día
  const ws = wb.addWorksheet("COBERTURA", { views: [{ state: "frozen", xSplit: 2, ySplit: 2 }] });
  ws.getColumn(1).width = 20; ws.getColumn(2).width = 16;
  ws.getRow(1).getCell(1).value = "GRUPO"; ws.getRow(1).getCell(2).value = "CONCEPTO";
  K.dias.forEach((iso, j) => {
    ws.getColumn(3 + j).width = 7;
    const c = ws.getRow(1).getCell(3 + j); c.value = new Date(iso + "T00:00:00Z"); c.numFmt = "dd";
    ws.getRow(2).getCell(3 + j).value = DSEM_L[dowISO(iso)].slice(0, 3);
  });
  for (const r of [1, 2]) ws.getRow(r).eachCell(c => { c.font = blanco; c.fill = relleno(C.marino); c.alignment = { horizontal: "center" }; });
  const conceptos = [["REQUERIDOS", "req"], ["CON TURNO", "turno"], ["EN CURSO", "curso"], ["DESCANSAN", "desc"], ["NOVEDAD", "nov"], ["SIN ASIGNAR", "vacio"], ["DIFERENCIA", "dif"]];
  let r = 3;
  for (const g of [...K.grupos, "TOTAL"]) {
    conceptos.forEach(([t, k], i) => {
      const row = ws.getRow(r++);
      if (!i) row.getCell(1).value = NOMBRE_GRUPO[g].toUpperCase();
      row.getCell(2).value = t;
      K.dias.forEach((iso, j) => {
        const x = K.porDia[iso][g], cel = row.getCell(3 + j);
        cel.value = x[k] === null ? null : x[k]; cel.alignment = { horizontal: "center" };
        if (k === "dif" && x.dif !== null) cel.fill = relleno(x.dif < 0 ? "FFF4C7C3" : "FFD7EFDF");
      });
      if (k === "dif") row.font = { bold: true };
    });
    r++;
  }
  // DESCANSOS: un caso por fila
  const wd = wb.addWorksheet("DESCANSOS", { views: [{ state: "frozen", ySplit: 1 }] });
  const enc = ["CODIGO EMPRESARIAL", "CEDULA", "APELLIDOS Y NOMBRE", "GRUPO", "DESDE", "HASTA", "QUÉ PASÓ", "DESCANSÓ (H)", "DEBÍA (H)", "DÍAS / TURNOS SEGUIDOS", "TURNO ANTES", "TURNO DESPUÉS"];
  [16, 13, 34, 18, 12, 12, 34, 13, 11, 13, 22, 22].forEach((w, i) => { wd.getColumn(i + 1).width = w; });
  enc.forEach((t, i) => { const c = wd.getRow(1).getCell(i + 1); c.value = t; c.font = blanco; c.fill = relleno(C.marino); c.alignment = { horizontal: "center", wrapText: true }; });
  [...V.casos].sort((a, b) => a.p.nombre.localeCompare(b.p.nombre) || a.iso.localeCompare(b.iso)).forEach((c, i) => {
    const row = wd.getRow(2 + i);
    [c.p.codigo || null, c.p.cedula || null, c.p.nombre, NOMBRE_GRUPO[grupoCob(c.p)], new Date(c.desde + "T00:00:00Z"), new Date(c.iso + "T00:00:00Z"), c.texto,
      c.dias ? null : Math.round(c.horas * 100) / 100, c.dias ? null : c.debe, c.dias || null,
      c.dias ? null : c.antes, c.dias ? null : c.despues].forEach((v, k) => { row.getCell(k + 1).value = v; });
    row.getCell(5).numFmt = row.getCell(6).numFmt = "dd/mm/yyyy";
  });
  if (!V.casos.length) wd.getRow(2).getCell(3).value = "Sin casos: todas las personas descansaron lo que deben.";
}
