/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 29 · Turnos requeridos y contadores del día
   ──────────────────────────────────────────────────────────────────────────
   Turnos requeridos (Ficha de la base → Turnos requeridos, por base o por grupo como el resto de la ficha):
   "05:00 A 13:00 · lunes a viernes · 4 personas · agente de vuelo". Con la tabla:
   - Los requeridos de Cobertura de cada grupo y día son la suma de sus turnos de ese día. Un grupo sin filas en
     la tabla sigue como antes (cantidad escrita a mano en Cobertura o, si no hay, los turnos del sorteo).
   - Los descansos automáticos toman el cupo de esa misma cuenta (capítulo 25: disponibles − requeridos).
   Contadores del día (debajo de cada sorteo), con la lógica de Headcount_Manning pero con las personas reales:
   - Personas en turno por tipo (vuelos, carga, percnota, terna, otros): carga y percnota suman personas, no cubren vuelos.
   - Horas que pide el manning, horas en turno y horas grasa (el mismo cálculo de la burbuja de Horas grasa).
   - Cuadritos sin cubrir: donde los turnos de vuelos que hay son menos que las personas que pide el manning.
   - Por grupo: requeridos, disponibles (personas del grupo − descansos − cursos − novedades) y cuántos pueden
     descansar; si el grupo no descansa ese día (Restricciones → Descansos automáticos), lo dice. Las personas
     sin grupo (TODO) salen aparte como comodines, para no contarlas dos veces.
   - Turnos del día agrupados por horario (cuántas personas entran) contra los turnos requeridos.
   Usa:  requeridos(), datosCobertura(), grupoCob(), NOMBRE_GRUPO (capítulo 21), cfgDescansos() (capítulo 25),
         infoCelda(), filasSorteo(), requisitos(), tiempos() (capítulo 14), horasGrasa() (capítulo 6), val().
   La lista "Turnos del día" también arma el sorteo: cambiar el número de un turno escribe o vacía filas, cambiar el
   horario cambia todas sus filas, y "Traer la plantilla de este día" escribe los turnos requeridos que faltan.
   Deja: turnosReq(), reqTablaDia(), disponiblesDia(), faltanArmar(), htmlTurnosReq(), bindTurnosReq(),
         htmlContadoresDia(), bindContadoresDia(), cambiarCantidad(), cambiarHorarioGrupo(), traerPlantilla().
   ══════════════════════════════════════════════════════════════════════════ */

const TIPOS_REQ = ["AGENTE DE VUELO", "CARGA", "PERCNOTA", "TERNA", "SUPERVISOR"];
const DSEM_REQ = [["L", 1], ["M", 2], ["X", 3], ["J", 4], ["V", 5], ["S", 6], ["D", 0]];
// Tabla de turnos requeridos de la unidad (base o grupo).
const turnosReq = (U = unidad()) => (APP.reglas.turnosReq || {})[U] || [];             // solo leer
const turnosReqEditar = (U = unidad()) => (((APP.reglas.turnosReq ||= {})[U]) ||= []);  // para cambiarla
const tiemposReq = h => { const t = tiempos(h || ""); return t ? `${t.ini}|${t.fin}` : null; };
// Requeridos de la tabla para un día: { porTipo: { tipo: n } (solo los tipos con filas en la tabla), filas: [...] }
function reqTablaDia(iso, U = unidad()) {
  const l = turnosReq(U), dw = dowISO(iso), porTipo = {}, filas = [];
  for (const t of l) { if (!tiemposReq(t.horario)) continue; porTipo[t.tipo] ??= 0; if ((t.dias || []).includes(dw)) { porTipo[t.tipo] += +t.n || 0; filas.push(t); } }
  return { porTipo, filas };
}
// Personas de cada grupo un día: total, descansan, en curso (solo curso), con novedad y disponibles.
function disponiblesDia(iso) {
  const out = {};
  for (const p of activas()) {
    if (tiposDe(p).includes("NO OPERATIVO")) continue;
    const g = grupoCob(p), x = (out[g] ||= { personas: 0, desc: 0, curso: 0, nov: 0, disp: 0 }), inf = infoCelda(p.id, iso);
    x.personas++;
    if (inf.tipo === "D") x.desc++; else if (inf.tipo === "ausencia") x.nov++; else if (inf.tipo === "curso") x.curso++; else x.disp++;
  }
  return out;
}
// Turnos requeridos del día que faltan por armar en el sorteo: [{ horario, tipo, pide, hay }]
function faltanArmar(d) {
  const iso = fechaISO(APP.rec.mes, d), { filas } = reqTablaDia(iso); if (!filas.length) return [];
  const hay = {};
  for (const f of (diaDe(d).filas || [])) { if (SC.up(f.marca) === "ANTERIOR") continue; const k = tiemposReq(f.horario); if (!k) continue; const t = requisitos(d, f).tipo; hay[`${k}|${t}`] = (hay[`${k}|${t}`] || 0) + 1; }
  const pide = {};
  for (const t of filas) { const k = `${tiemposReq(t.horario)}|${t.tipo}`; (pide[k] ||= { horario: SC.norm(t.horario).toUpperCase(), tipo: t.tipo, pide: 0 }).pide += +t.n || 0; }
  return Object.entries(pide).map(([k, x]) => Object.assign(x, { hay: hay[k] || 0 })).filter(x => x.hay < x.pide);
}

/* ---------------- Ficha: tabla de turnos requeridos ---------------- */
function htmlTurnosReq(U) {
  const l = turnosReq(U), nU = nombreUnidad(U);
  const filas = l.map((t, i) => `<tr data-tri="${i}"><td><input data-trk="horario" value="${esc(t.horario)}" placeholder="05:00 A 13:00" size="13" class="${t.horario && !tiemposReq(t.horario) ? "mal" : ""}"></td>
    <td><span class="tr-dias">${DSEM_REQ.map(([l2, dw]) => `<button type="button" class="tr-d ${(t.dias || []).includes(dw) ? "act" : ""}" data-trd="${dw}" aria-pressed="${(t.dias || []).includes(dw)}" title="${DSEM_L[dw].toLowerCase()}">${l2}</button>`).join("")}</span></td>
    <td><input data-trk="n" type="number" min="0" max="99" value="${t.n ?? ""}" style="width:56px"></td>
    <td><select data-trk="tipo">${TIPOS_REQ.map(x => `<option value="${x}" ${t.tipo === x ? "selected" : ""}>${esc(NOMBRE_GRUPO[x] || x)}</option>`).join("")}</select></td>
    <td><button class="quitar-r" data-trq="${i}" title="Quitar este turno">×</button></td></tr>`).join("");
  const tipos = TIPOS_REQ.filter(x => l.some(t => t.tipo === x && tiemposReq(t.horario)));
  const suma = (x, dw) => l.filter(t => t.tipo === x && tiemposReq(t.horario) && (t.dias || []).includes(dw)).reduce((n, t) => n + (+t.n || 0), 0);
  const C = cfgDescansos(U);
  return `<div class="panel" style="margin-bottom:14px"><h3>Turnos requeridos de ${esc(nU)} <span>van con los puestos fijos de arriba: los fijos se ponen solos cada día; estos los pones con "Traer la plantilla de este día" debajo del sorteo. Con esta tabla salen los requeridos de Cobertura, el cupo de los descansos automáticos y los contadores</span></h3>
    <div class="tr-cuerpo"><div class="desliza" style="max-height:none;flex:1 1 520px"><table class="t-treq"><thead><tr><th>Horario</th><th>Días de la semana</th><th>Personas</th><th>Tipo de personal</th><th></th></tr></thead>
      <tbody>${filas || `<tr><td colspan="5" class="sub" style="padding:10px">Sin turnos requeridos: Cobertura usa lo que escribas allá o, si no, los turnos del sorteo.</td></tr>`}</tbody></table>
      <div style="padding:8px 0;display:flex;gap:8px;flex-wrap:wrap"><button class="btn claro" id="bTrAdd">+ Agregar turno</button>${l.length ? `<button class="btn claro" id="bTrBorrar">Borrar la tabla</button>` : ""}</div></div>
    ${tipos.length ? `<div style="flex:0 1 420px"><b>Así suma cada día</b><table class="t-treq t-trsum"><thead><tr><th>Tipo</th>${DSEM_REQ.map(([x]) => `<th>${x}</th>`).join("")}</tr></thead><tbody>
      ${tipos.map(x => `<tr><td>${esc(NOMBRE_GRUPO[x] || x)}</td>${DSEM_REQ.map(([, dw]) => `<td class="num ${(C.prohibidos[x] || []).includes(dw) ? "tr-nodesc" : ""}" title="${(C.prohibidos[x] || []).includes(dw) ? "Este grupo no descansa ese día" : ""}">${suma(x, dw)}</td>`).join("")}</tr>`).join("")}
      <tr class="tot"><td>Total</td>${DSEM_REQ.map(([, dw]) => `<td class="num">${tipos.reduce((n, x) => n + suma(x, dw), 0)}</td>`).join("")}</tr></tbody></table>
      <p class="sub" style="margin:6px 0 0">Subrayado: días en que ese grupo no descansa (Restricciones → Descansos automáticos). Ese día tienes que tener disponibles a todos los que pides.</p></div>` : ""}</div></div>`;
}
function bindTurnosReq(U) {
  const l = turnosReqEditar(U), listo = () => { guardarReglas(); render(); };
  document.querySelectorAll("[data-tri]").forEach(tr => {
    const t = l[+tr.dataset.tri];
    tr.querySelectorAll("[data-trk]").forEach(inp => inp.onchange = () => {
      const k = inp.dataset.trk;
      if (k === "horario") { const h = SC.norm(inp.value).toUpperCase(); if (h && !tiemposReq(h)) { toast("Ese horario no se entiende: escríbelo como 05:00 A 13:00."); } t.horario = h; }
      else if (k === "n") t.n = Math.max(0, Math.round(+inp.value || 0)); else t.tipo = inp.value;
      listo();
    });
    tr.querySelectorAll("[data-trd]").forEach(b => b.onclick = () => { const dw = +b.dataset.trd; t.dias = (t.dias || []).includes(dw) ? t.dias.filter(x => x !== dw) : [...(t.dias || []), dw]; listo(); });
  });
  document.querySelectorAll("[data-trq]").forEach(b => b.onclick = () => { l.splice(+b.dataset.trq, 1); listo(); });
  const a = $("#bTrAdd"); if (a) a.onclick = () => { l.push({ horario: "", dias: [1, 2, 3, 4, 5, 6, 0], n: 1, tipo: "AGENTE DE VUELO" }); listo(); };
  const bb = $("#bTrBorrar"); if (bb) bb.onclick = async () => {
    const r = await dialogo("Borrar la tabla de turnos requeridos", `<p>Se borran los ${l.length} turnos requeridos de ${esc(nombreUnidad(U))}. Cobertura vuelve a usar las cantidades escritas allá o los turnos del sorteo.</p>`, [{ t: "Cancelar" }, { t: "Borrar", prim: true }]);
    if (r === 1) { l.length = 0; listo(); }
  };
}

/* ---------------- contadores debajo del sorteo ---------------- */
const TIPO_FILA = f => !f.fijo ? "VUELO" : ({ CARGA: "CARGA", PERC: "PERC", TERNA: "TERNA" }[f.fijo.tipo] || "OTRO");
const NOMBRE_TF = { VUELO: "vuelos", CARGA: "carga", PERC: "percnota", TERNA: "terna", OTRO: "otros puestos" };
function datosContadores(d) {
  const v = val(d), dia = diaDe(d), vs = APP.rec.vuelos[d] || [], iso = fechaISO(APP.rec.mes, d);
  // personas en turno por tipo (cada fila de hoy con horario es una persona)
  const porTipo = {}; let personas = 0;
  dia.filas.forEach(f => { if (SC.up(f.marca) === "ANTERIOR" || !tiempos(f.horario || "")) return; const t = TIPO_FILA(f); porTipo[t] = (porTipo[t] || 0) + 1; personas++; });
  // manning contra el sorteo, cuadrito por cuadrito (las filas ANTERIOR cuentan su parte de hoy):
  //  cov   = posiciones asignadas (cada vuelo distinto en una celda es una posición, también sobre percnota, carga o terna)
  //  mont  = posiciones de más que una misma persona cubre "montándose" 15 min entre dos vuelos
  //  pers  = personas en turno de vuelos; libre = las que están en turno sin vuelo en ese cuadrito (grasa)
  const need = new Array(SC.NF).fill(0), cov = new Array(SC.NF).fill(0), mont = new Array(SC.NF).fill(0), pers = new Array(SC.NF).fill(0), libre = new Array(SC.NF).fill(0);
  const activos = new Set();
  for (const x of vs) if (!x.cancelado && !x.excluido) { activos.add(x.id); (x.need || []).forEach((n, s) => need[s] += n); }
  dia.filas.forEach((f, r) => { const vf = v.filas[r]; if (!vf) return; vf.celdas.forEach((c, s) => {
    const k = new Set((c.fids || []).filter(id => activos.has(id))).size;
    cov[s] += k; if (k > 1) mont[s] += k - 1;
    if (!f.fijo && c.turno) { pers[s]++; if (!k) libre[s]++; }
  }); });
  let falta = 0, prim = null, montados = 0;
  for (let s = 0; s < SC.NF; s++) { if (cov[s] < need[s]) { falta++; if (prim === null) prim = s; } if (mont[s] && need[s]) montados++; }
  const g = horasGrasa(d);
  // turnos del día agrupados por horario y tipo
  const grupos = {};
  dia.filas.forEach(f => { if (SC.up(f.marca) === "ANTERIOR" || !tiempos(f.horario || "")) return; const k = `${SC.norm(f.horario).toUpperCase()}|${TIPO_FILA(f)}`; grupos[k] = (grupos[k] || 0) + 1; });
  const gl = Object.entries(grupos).map(([k, n]) => { const [h, t] = k.split("|"); return { h, t, n, o: tiempos(h).ini }; }).sort((a, b) => a.o - b.o || a.t.localeCompare(b.t));
  // personas: requeridos, disponibles y cuántos pueden descansar por grupo (solo si hay personas en la programación)
  let grupos2 = null;
  if (hayNombresProg()) {
    const disp = disponiblesDia(iso), delSorteo = {};
    for (const f of filasSorteo(d)) { const t = requisitos(d, f).tipo; delSorteo[t] = (delSorteo[t] || 0) + 1; }
    const C = cfgDescansos(), dw = dowISO(iso);
    grupos2 = Object.keys(disp).filter(x => x !== "TODO").sort((a, b) => GRUPOS_COB.indexOf(a) - GRUPOS_COB.indexOf(b)).map(x => {
      const r = requeridos(iso, x, delSorteo), req = r ? r.n : null, dd = disp[x];
      return { g: x, req, disp: dd.disp, desc: dd.desc, nov: dd.nov, curso: dd.curso, personas: dd.personas, dif: req === null ? null : dd.disp - req, noDesc: (C.prohibidos[x] || []).includes(dw) };
    });
    if (disp.TODO) grupos2.push({ g: "TODO", comodin: true, disp: disp.TODO.disp, personas: disp.TODO.personas, desc: disp.TODO.desc, nov: disp.TODO.nov, curso: disp.TODO.curso });
  }
  return { porTipo, personas, need, cov, mont, pers, libre, montados, falta, prim, grasa: g, demanda: need.reduce((a, b) => a + b, 0) / 4, grupos: gl, personasG: grupos2, faltanArmar: faltanArmar(d), iso };
}
function htmlContadoresDia(d) {
  const x = datosContadores(d), hf = n => n.toFixed(2).replace(/\.?0+$/, "");
  const det = ["VUELO", "CARGA", "PERC", "TERNA", "OTRO"].filter(t => x.porTipo[t]).map(t => `${x.porTipo[t]} ${NOMBRE_TF[t]}`).join(" + ") || "ningún turno escrito";
  const kpi = (t, v, s, cls = "") => `<div class="cd-k"><span>${t}</span><b class="${cls}">${v}</b><small>${s}</small></div>`;
  const seg = x.need.map((n, s) => { const c = x.cov[s], cub = Math.min(n, c), mo = Math.min(x.mont[s], cub); return { n, c, cu: cub - mo, mo, fa: Math.max(0, n - c), so: x.libre[s], p: x.pers[s] }; });
  const mx = Math.max(1, ...seg.map(b => b.cu + b.mo + b.fa + b.so));
  const barras = seg.map((b, s) => { const u = 150 / mx;
    const t = [`${SC.hhmm(s * 15)}: pide ${b.n}`, `posiciones cubiertas ${Math.min(b.n, b.c)}`, `personas en turno ${b.p}`];
    if (b.mo) t.push(`${b.mo} cubierta${b.mo > 1 ? "s" : ""} por alguien montado 15 min entre dos vuelos`);
    if (b.fa) t.push(`faltan ${b.fa}`); if (b.so) t.push(`${b.so} en turno sin vuelos`);
    return `<i data-cds="${s}" title="${t.join(" · ")} · clic para ir a esta columna del sorteo"><em class="so" style="height:${b.so * u}px"></em><em class="fa" style="height:${b.fa * u}px"></em><em class="mo" style="height:${b.mo * u}px"></em><em class="cu" style="height:${b.cu * u}px"></em></i>`; }).join("");
  const vc = val(d).cont;
  const filaG = g => g.comodin
    ? `<tr class="cd-com"><td><b>Comodines</b> <small>sin grupo (TODO)</small></td><td>—</td><td class="num">${g.disp}</td><td>Pueden cubrir cualquier grupo</td></tr>`
    : `<tr><td><b>${esc(NOMBRE_GRUPO[g.g] || g.g)}</b><small>${g.personas} personas − ${g.desc} descansan − ${g.curso} en curso − ${g.nov} con novedad</small></td><td class="num">${g.req ?? "—"}</td><td class="num">${g.disp}</td>
      <td class="${g.dif === null ? "" : g.dif < 0 ? "cd-mal" : "cd-ok"}">${g.dif === null ? "—" : g.dif < 0 ? `Faltan ${-g.dif}` : g.noDesc ? `Completo · hoy este grupo no descansa${g.dif ? ` (sobran ${g.dif})` : ""}` : g.dif ? `Pueden descansar ${g.dif}` : "Completo"}</td></tr>`;
  return `<details class="panel cont-dia" id="contDia" ${APP.contDiaCerrado ? "" : "open"}><summary><b>Contadores del día</b> <span class="sub">con los turnos que escribes arriba · percnota y carga cuentan como cubierto solo donde tienen una posición de vuelo puesta</span></summary>
    <div class="cd-kpis">${kpi("Personas en turno", x.personas, det)}${kpi("Horas que pide el manning", hf(x.demanda) + " h", "suma de las posiciones de los vuelos")}
      ${kpi("Horas en turno", hf(x.grasa.total) + " h", `${hf(x.grasa.conVuelos)} h con vuelos asignados`)}${kpi("Horas grasa", x.grasa.pct.toFixed(0) + "%", "igual que la burbuja de Horas grasa", x.grasa.pct > 40 ? "cd-mal" : "")}
      ${kpi("Cuadritos sin cubrir", x.falta, (x.falta ? `el primero a las ${SC.hhmm(x.prim * 15)}` : "todas las posiciones del manning tienen a alguien") + (x.montados ? ` · ${x.montados} con alguien montado 15 min entre dos vuelos` : ""), x.falta ? "cd-mal" : "cd-ok")}
      ${kpi("Vuelos", `${vc.completas} de ${vc.vuelos}`, `con posiciones completas · ${vc.unaPos} de una sola posición · ${vc.noAparecen} no aparecen en el sorteo`, vc.noAparecen ? "cd-mal" : "")}</div>
    <div class="cd-cuerpo">
      <div class="cd-col"><b>Turnos del día</b> <small class="sub">el número es cuántas personas entran; cámbialo o cambia el horario y el sorteo se arma solo</small>
        ${x.grupos.map(g => g.t === "VUELO" && !soloLectura()
          ? `<div class="cd-t ed"><input type="number" min="0" max="60" value="${g.n}" data-tdn="${esc(g.h)}" aria-label="Personas en ${esc(g.h)}"><input value="${esc(g.h)}" data-tdh="${esc(g.h)}" aria-label="Horario"><small>vuelos</small></div>`
          : `<div class="cd-t"><b>${g.n}</b><span>${esc(g.h)}</span><small>${NOMBRE_TF[g.t]}${g.t === "VUELO" ? "" : " · se cambia en su fila o en la Ficha"}</small></div>`).join("") || `<p class="sub">Todavía no hay turnos escritos.</p>`}
        ${soloLectura() ? "" : `<div class="cd-t ed nuevo"><input type="number" min="1" max="60" value="1" id="tdNuevoN" aria-label="Personas del turno nuevo"><input id="tdNuevoH" placeholder="05:00 A 13:00" aria-label="Horario del turno nuevo"><button class="btn claro mini" id="tdAgregar">Agregar</button></div>
        ${turnosReq().length ? `<button class="btn claro" id="tdPlantilla" style="margin-top:8px" title="Escribe en el sorteo los turnos de la tabla de turnos requeridos que faltan este día">Traer la plantilla de este día</button>` : ""}`}
        ${x.faltanArmar.length ? `<div class="cd-falta"><b>Turnos requeridos sin armar</b>${x.faltanArmar.map(f => `<div>${esc(f.horario)} · ${esc((NOMBRE_GRUPO[f.tipo] || f.tipo).toLowerCase())}: pides ${f.pide}, armaste ${f.hay} · <b>falta${f.pide - f.hay > 1 ? "n" : ""} ${f.pide - f.hay}</b></div>`).join("")}</div>` : ""}</div>
      <div class="cd-col" style="flex:2 1 520px">
        ${x.personasG ? `<b>Personas del día</b><table class="t-cd"><thead><tr><th>Grupo</th><th>Requeridos</th><th>Disponibles</th><th>Resultado</th></tr></thead><tbody>${x.personasG.map(filaG).join("")}</tbody></table>` : `<p class="sub">Cuando cargues las personas en la Programación, aquí sale cuántas tienes disponibles y cuántas pueden descansar.</p>`}
      </div>
    </div>
    <div class="cd-graf"><b>Manning contra sorteo, hora por hora</b> <span class="sub">una barra por cuadrito de 15 min · clic en una barra para ir a esa columna del sorteo</span>
      <div class="cd-barras">${barras}</div><div class="cd-eje">${[0, 3, 6, 9, 12, 15, 18, 21].map(h => `<span>${String(h).padStart(2, "0")}:00</span>`).join("")}<span>23:45</span></div>
      <div class="cd-ley"><span><i class="cu"></i>cubierto</span><span><i class="mo"></i>cubierto montándose 15 min entre dos vuelos</span><span><i class="fa"></i>falta gente</span><span><i class="so"></i>en turno sin vuelos (grasa)</span></div></div>
    </details>`;
}
function bindContadoresDia(d) {
  const dt = $("#contDia"); if (dt) dt.ontoggle = () => { APP.contDiaCerrado = !dt.open; };
  document.querySelectorAll("#contDia [data-tdn]").forEach(i => i.onchange = () => cambiarCantidad(d, i.dataset.tdn, Math.max(0, Math.round(+i.value || 0))));
  document.querySelectorAll("#contDia [data-tdh]").forEach(i => i.onchange = () => cambiarHorarioGrupo(d, i.dataset.tdh, i.value));
  const ag = $("#tdAgregar"); if (ag) ag.onclick = () => {
    const h = SC.norm($("#tdNuevoH").value).toUpperCase(), n = Math.max(1, Math.round(+$("#tdNuevoN").value || 1));
    if (!tiemposReq(h)) { toast("Escribe el horario como 05:00 A 13:00."); return; }
    cambiarCantidad(d, h, filasGrupo(diaDe(d), h).length + n);
  };
  const tp = $("#tdPlantilla"); if (tp) tp.onclick = () => traerPlantilla(d);
  document.querySelectorAll("#contDia [data-cds]").forEach(b => b.onclick = () => irAColumna(+b.dataset.cds));
}
// Lleva el sorteo hasta la columna del cuadrito s (y la hace destellar).
function irAColumna(s) {
  const t = $("#tablero"); if (!t) return;
  const cel = t.querySelector(`.fila [data-s="${s}"]`) || t.querySelector(`.eje .h:nth-child(${s + 2})`); if (!cel) return;
  const izq = (t.querySelector(".fila .izq") || {}).offsetWidth || 0;
  t.scrollTo({ left: Math.max(0, cel.offsetLeft - izq - (t.clientWidth - izq) / 2), behavior: "smooth" });
  t.scrollIntoView({ block: "start", behavior: "smooth" });
  t.querySelectorAll(`[data-s="${s}"]`).forEach(c => { c.classList.remove("col-destello"); void c.offsetWidth; c.classList.add("col-destello"); });
}

/* ---------------- armar turnos desde la lista "Turnos del día" ---------------- */
const esAnt = f => SC.up(f.marca) === "ANTERIOR";
// Filas de vuelos de hoy (no fijas, no ANTERIOR) con ese horario
const filasGrupo = (dia, h) => { const k = tiemposReq(h); return k ? dia.filas.filter(f => !f.fijo && !esAnt(f) && tiemposReq(f.horario) === k) : []; };
const filaLibre = f => !f.fijo && !esAnt(f) && !SC.norm(f.horario || "") && !(f.asig || []).length && !Object.keys(f.texto || {}).length;
// Escribe el horario h en n filas más: primero en las filas vacías del día; si no alcanzan, agrega filas.
function ponerFilas(dd, h, n) {
  const libres = dd.filas.filter(filaLibre);
  for (let i = 0; i < n; i++) {
    let f = libres[i];
    if (!f) { f = filaVacia(); const k = dd.filas.findIndex(x => x.fijo && !esAnt(x)); dd.filas.splice(k < 0 ? dd.filas.length : k, 0, f); }
    f.horario = h; delete f.horAuto; delete f.horMin; delete f.horPartido; delete f.porque; delete f.porqueFirma;
  }
  const ocupadas = dd.filas.filter(f => !f.fijo && !esAnt(f)).length;
  if (ocupadas > (dd.filasDia || cfg().filasPorDia)) dd.filasDia = ocupadas;
  ordenarDia(dd);
}
// Cambia cuántas filas tienen el horario h: sube escribiéndolo en filas libres; baja vaciando primero las filas sin
// vuelos ni persona. Si una fila que se vacía tiene persona en la Programación o vuelos, pregunta antes.
async function cambiarCantidad(d, h, nuevo) {
  h = SC.norm(h).toUpperCase();
  const dia = diaDe(d), filas = filasGrupo(dia, h), n = filas.length;
  if (nuevo === n) return;
  if (nuevo > n) { guardarScroll(); cambio(d, dd => ponerFilas(dd, h, nuevo - n)); toast(`${nuevo - n} fila(s) nueva(s) con ${h}.`); return; }
  const quien = f => personaDeFila(d, f.id), conV = f => (f.asig || []).length > 0;
  const orden = filas.slice().sort((a, b) => ((!!quien(a)) - (!!quien(b))) || (conV(a) - conV(b)) || (dia.filas.indexOf(b) - dia.filas.indexOf(a)));
  const quitar = orden.slice(0, n - nuevo);
  const conPersona = quitar.filter(quien), conVuelos = quitar.filter(conV);
  if (conPersona.length || conVuelos.length) {
    const r = await dialogo("Quitar turnos", `<p>Vas a quitar ${quitar.length} turno(s) de ${esc(h)}.</p>
      ${conPersona.length ? `<p><b>${conPersona.map(f => esc(quien(f).nombre)).join(", ")}</b> ${conPersona.length === 1 ? "tiene" : "tienen"} este turno en la Programación: ${conPersona.length === 1 ? "quedará" : "quedarán"} con un turno borrado del sorteo.</p>` : ""}
      ${conVuelos.length ? `<p>${conVuelos.length} de esas filas ${conVuelos.length === 1 ? "tiene" : "tienen"} vuelos: sus posiciones vuelven a quedar sin asignar.</p>` : ""}`, [{ t: "Cancelar" }, { t: "Quitar", prim: true }]);
    if (r !== 1) { render(); return; }
  }
  const ids = new Set(quitar.map(f => f.id));
  guardarScroll();
  cambio(d, dd => { for (const f of dd.filas) if (ids.has(f.id)) { f.horario = ""; f.asig = []; f.texto = {}; delete f.horAuto; delete f.porque; delete f.porqueFirma; } ordenarDia(dd); });
  toast(`${quitar.length} turno(s) de ${h} quitado(s): las filas quedaron vacías.`);
}
// Cambia el horario de todas las filas del grupo hViejo. Los vuelos se quedan en su fila (si quedan por fuera,
// sale "fuera de turno", igual que al cambiarlo a mano).
function cambiarHorarioGrupo(d, hViejo, hNuevo) {
  const h = SC.norm(hNuevo).toUpperCase();
  if (!tiemposReq(h)) { toast("Escribe el horario como 05:00 A 13:00."); render(); return; }
  const ids = new Set(filasGrupo(diaDe(d), hViejo).map(f => f.id)); if (!ids.size) return;
  guardarScroll();
  cambio(d, dd => { for (const f of dd.filas) if (ids.has(f.id)) { f.horario = h; delete f.horAuto; delete f.horMin; delete f.horPartido; delete f.porque; delete f.porqueFirma; } ordenarDia(dd); });
  toast(`${ids.size} turno(s) pasaron a ${h}.`);
}
// Botón "Traer la plantilla de este día": escribe en filas vacías los turnos de vuelos de la tabla de turnos
// requeridos que faltan este día. Nunca borra ni cambia lo que ya está. Carga, percnota y terna vienen de los puestos fijos.
async function traerPlantilla(d) {
  const faltan = faltanArmar(d), deVuelo = faltan.filter(x => x.tipo === "AGENTE DE VUELO" || x.tipo === "SUPERVISOR"), otros = faltan.filter(x => !deVuelo.includes(x));
  const { filas } = reqTablaDia(fechaISO(APP.rec.mes, d));
  if (!filas.length) { toast("La tabla de turnos requeridos no tiene turnos para este día de la semana."); return; }
  if (!deVuelo.length) { toast(otros.length ? "Los turnos de vuelos ya están; lo que falta es de carga, percnota o terna (se ponen en Ficha → Puestos fijos)." : "Ya están todos los turnos de la plantilla de este día."); return; }
  const r = await dialogo("Traer la plantilla de este día", `<p>Se van a escribir en filas vacías:</p><ul>${deVuelo.map(x => `<li><b>${x.pide - x.hay} × ${esc(x.horario)}</b> <span class="sub">(pides ${x.pide}, ya hay ${x.hay})</span></li>`).join("")}</ul>
    ${otros.length ? `<p class="nota">No se crean aquí: ${otros.map(x => `${x.pide - x.hay} × ${esc(x.horario)} de ${esc((NOMBRE_GRUPO[x.tipo] || x.tipo).toLowerCase())}`).join(", ")}. Esos turnos salen de Ficha → Puestos fijos.</p>` : ""}
    <p class="sub">No se borra ni se cambia nada de lo que ya tienes.</p>`, [{ t: "Cancelar" }, { t: "Escribir los turnos", prim: true }]);
  if (r !== 1) return;
  guardarScroll();
  cambio(d, dd => { for (const x of deVuelo) ponerFilas(dd, x.horario, x.pide - x.hay); });
  toast(`Listo: ${deVuelo.reduce((n, x) => n + x.pide - x.hay, 0)} turno(s) escritos desde la plantilla.`);
}
