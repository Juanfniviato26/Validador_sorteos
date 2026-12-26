/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 29 · Plan de turnos del día
   ──────────────────────────────────────────────────────────────────────────
   El día se trabaja en orden: 1 vuelos del manning → 2 plan de turnos → 3 sorteo. El plan dice cuántas personas
   entran en cada horario; el sorteo es la representación de ese plan (una fila por persona) y no cambia en nada.
   El plan y el sorteo son el mismo dato: el plan es la lista de filas de vuelos del sorteo agrupadas por horario.
   - Cambiar las personas de un horario (− / +) escribe o vacía filas del sorteo (pregunta si la fila tiene persona).
   - Escribir el horario de una fila en el sorteo cambia el plan solo.
   - "Proponer plan desde el manning": la ubicación automática (capítulo 19) arma los turnos de lo que falta.
   - "Copiar del <día> anterior": arma el día desde el mismo día de la semana anterior (capítulo 8).
   - "Empezar en blanco": vacía los turnos del día (las percnotas y la carga vuelven solas).
   - Si quedan posiciones sin poner, propone un turno que las cubre (entrada en punto o :30) o lo creas tú.
   Indicadores: lo que pide el manning, horas de turnos de vuelos, cuadritos sin cubrir, horas grasa (solo turnos de
   vuelos: percnota, carga y terna cumplen una función todo su horario y nunca son grasa) y puestos fijos.
   Personas del día: por grupo, requeridos (los turnos del sorteo de ese día), disponibles y cuántos pueden descansar.
   Usa:  datosCobertura(), grupoCob(), NOMBRE_GRUPO, requeridos() (capítulo 21), cfgDescansos() (capítulo 25),
         infoCelda(), filasSorteo(), requisitos(), tiempos() (capítulo 14), horasGrasa() (capítulo 6),
         ubicarVuelosAuto() (capítulo 19), armarDia() (capítulo 8), autoHorarios() (capítulo 4), val().
   Deja: disponiblesDia(), datosPlan(), htmlPlanDia(), bindPlanDia(), cambiarCantidad(), cambiarHorarioGrupo(),
         propuestaTurno(), irAColumna().
   ══════════════════════════════════════════════════════════════════════════ */

const tiemposReq = h => { const t = tiempos(h || ""); return t ? `${t.ini}|${t.fin}` : null; };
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

/* ---------------- datos del plan ---------------- */
const TIPO_FILA = f => !f.fijo ? "VUELO" : ({ CARGA: "CARGA", PERC: "PERC", TERNA: "TERNA" }[f.fijo.tipo] || "OTRO");
const NOMBRE_TF = { VUELO: "vuelos", CARGA: "carga", PERC: "percnota", TERNA: "terna", OTRO: "otros puestos" };
function datosPlan(d) {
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
  return { porTipo, personas, need, cov, mont, pers, libre, montados, falta, prim, grasa: g, demanda: need.reduce((a, b) => a + b, 0) / 4, grupos: gl, personasG: grupos2, iso };
}

// Turno propuesto para las posiciones que quedaron sin poner: toma la primera y le suma, en orden, las que no se
// cruzan mientras el turno no pase del máximo de un turno normal. El horario sale como el de la ubicación automática:
// entra con el margen de llegada en punto o a las :30 y sale en la media hora siguiente, con el mínimo de horas.
function propuestaTurno(d) {
  const v = val(d), pend = [...v.pendientes].sort((a, b) => a.ini - b.ini || b.fin - a.fin);
  if (!pend.length) return null;
  const tc = turnosCfg(), maxMin = (+tc.normal.max || 10) * 60, minimo = (cfg().minHorasTurno ?? 7) * 60;
  const elegidas = [pend[0]]; let fin = pend[0].fin;
  for (const p of pend.slice(1)) { if (p.ini <= fin) continue; if ((p.fin + 1) * 15 - entradaTurno(pend[0].ini * 15) > maxMin) break; elegidas.push(p); fin = p.fin; }
  let ini = entradaTurno(pend[0].ini * 15), sal = Math.ceil((fin + 1) * 15 / 30) * 30;
  if (sal - ini < minimo) { if (ini + minimo <= 1440) sal = ini + minimo; else { sal = Math.max(sal, 1440); ini = Math.max(0, sal - minimo); } }
  const cod = id => ((APP.rec.vuelos[d] || []).find(x => x.id === id) || {}).codigo || "";
  return { piezas: elegidas, horario: `${SC.hhmm(ini)} A ${SC.hhmm(sal % 1440)}`, vuelos: [...new Set(elegidas.map(p => cod(p.fid)))], quedan: pend.length - elegidas.length };
}
// Pone el turno propuesto en una fila libre (o nueva) con sus posiciones; el horario lo calcula autoHorarios.
function aceptarPropuesta(d) {
  const pr = propuestaTurno(d); if (!pr) return;
  guardarScroll();
  cambio(d, dd => {
    let f = dd.filas.find(filaLibre);
    if (!f) { f = filaVacia(); const k = dd.filas.findIndex(x => x.fijo && !esAnt(x)); dd.filas.splice(k < 0 ? dd.filas.length : k, 0, f); }
    f.asig = pr.piezas.map(p => ({ fid: p.fid, k: p.k })); f.horario = ""; f.horAuto = true; f.horMin = true;
    ordenarDia(dd);
  });
  toast(`Turno agregado con ${pr.vuelos.join(", ")}.`);
}

/* ---------------- pantalla: plan de turnos (entre los vuelos y el sorteo) ---------------- */
// Encabezado de cada paso del día (1 vuelos, 2 plan de turnos, 3 sorteo)
const pasoDia = (n, t, sub) => `<div class="paso-dia"><span class="paso-n">${n}</span><b>${t}</b><span class="sub">${sub}</span></div>`;
function htmlPlanDia(d) {
  const x = datosPlan(d), v = val(d), dia = diaDe(d), hf = n => n.toFixed(2).replace(/\.?0+$/, ""), ro = soloLectura();
  const kpi = (t, val_, s, cls = "") => `<div class="cd-k"><span>${t}</span><b class="${cls}">${val_}</b><small>${s}</small></div>`;
  const seg = x.need.map((n, s) => { const c = x.cov[s], cub = Math.min(n, c), mo = Math.min(x.mont[s], cub); return { n, c, cu: cub - mo, mo, fa: Math.max(0, n - c), so: x.libre[s], p: x.pers[s] }; });
  const mx = Math.max(1, ...seg.map(b => b.cu + b.mo + b.fa + b.so));
  const barras = seg.map((b, s) => { const u = 150 / mx;
    const t = [`${SC.hhmm(s * 15)}: pide ${b.n}`, `posiciones cubiertas ${Math.min(b.n, b.c)}`, `personas en turno de vuelos ${b.p}`];
    if (b.mo) t.push(`${b.mo} cubierta${b.mo > 1 ? "s" : ""} por alguien montado 15 min entre dos vuelos`);
    if (b.fa) t.push(`faltan ${b.fa}`); if (b.so) t.push(`${b.so} en turno sin vuelos`);
    return `<i data-cds="${s}" title="${t.join(" · ")} · clic para ir a esta columna del sorteo"><em class="so" style="height:${b.so * u}px"></em><em class="fa" style="height:${b.fa * u}px"></em><em class="mo" style="height:${b.mo * u}px"></em><em class="cu" style="height:${b.cu * u}px"></em></i>`; }).join("");
  // turnos de vuelos agrupados por horario, con su origen y su grasa
  const grupos = {};
  dia.filas.forEach((f, r) => {
    if (f.fijo || esAnt(f) || !tiempos(f.horario || "")) return;
    const h = SC.norm(f.horario).toUpperCase(), g = (grupos[tiemposReq(h)] ||= { h, n: 0, auto: 0, turno: 0, conV: 0, o: tiempos(h).ini });
    g.n++; if (f.horAuto) g.auto++;
    const vf = v.filas[r]; if (vf) for (const c of vf.celdas) if (c.turno) { g.turno++; if (c.codigos.length) g.conV++; }
  });
  const gl = Object.values(grupos).sort((a, b) => a.o - b.o);
  const fijos = {};
  dia.filas.forEach(f => { if (!f.fijo || esAnt(f) || !tiempos(f.horario || "")) return; const k = `${SC.norm(f.horario).toUpperCase()}|${TIPO_FILA(f)}`; (fijos[k] ||= { h: SC.norm(f.horario).toUpperCase(), t: TIPO_FILA(f), n: 0, o: tiempos(f.horario).ini }).n++; });
  const fl = Object.values(fijos).sort((a, b) => a.o - b.o);
  const g = x.grasa, nVuelos = gl.reduce((n, y) => n + y.n, 0), nFijos = fl.reduce((n, y) => n + y.n, 0);
  const pr = propuestaTurno(d);
  const dSem = DSEM_L[dowISO(fechaISO(APP.rec.mes, d))].toLowerCase();
  const filaG = gg => gg.comodin
    ? `<tr class="cd-com"><td><b>Comodines</b> <small>sin grupo (TODO)</small></td><td>—</td><td class="num">${gg.disp}</td><td>Pueden cubrir cualquier grupo</td></tr>`
    : `<tr><td><b>${esc(NOMBRE_GRUPO[gg.g] || gg.g)}</b><small>${gg.personas} personas − ${gg.desc} descansan − ${gg.curso} en curso − ${gg.nov} con novedad</small></td><td class="num">${gg.req ?? "—"}</td><td class="num">${gg.disp}</td>
      <td class="${gg.dif === null ? "" : gg.dif < 0 ? "cd-mal" : "cd-ok"}">${gg.dif === null ? "—" : gg.dif < 0 ? `Faltan ${-gg.dif}` : gg.noDesc ? `Completo · hoy este grupo no descansa${gg.dif ? ` (sobran ${gg.dif})` : ""}` : gg.dif ? `Pueden descansar ${gg.dif}` : "Completo"}</td></tr>`;
  return `${pasoDia(2, "Plan de turnos", "cuántas personas y en qué horarios para cubrir los vuelos · lo que cambies aquí arma el sorteo de abajo")}
  <div class="panel plan-dia" id="planDia">
    ${ro ? "" : `<div class="pl-acc"><span class="sub">Empieza con una propuesta, cópiala o arma el plan tú mismo:</span><span style="flex:1"></span>
      <button class="btn prim" id="plProponer" ${v.pendientes.length ? "" : "disabled"} title="${v.pendientes.length ? "La herramienta arma los turnos para las posiciones que faltan (lo que ya está puesto no se toca)" : "Todas las posiciones ya tienen turno"}">Proponer plan desde el manning</button>
      <button class="btn claro" id="plCopiar" title="Arma este día desde el ${esc(dSem)} de la semana anterior (reemplaza los turnos de hoy)">Copiar del ${esc(dSem)} anterior</button>
      <button class="btn claro" id="plBlanco" title="Vacía los turnos de vuelos de hoy (las percnotas y la carga vuelven solas)">Empezar en blanco</button></div>`}
    <div class="cd-kpis">
      ${kpi("Pide el manning", hf(x.demanda) + " h", "suma de las posiciones de los vuelos")}
      ${kpi("Turnos de vuelos", hf(g.total) + " h", `${nVuelos} ${nVuelos === 1 ? "persona" : "personas"} en ${gl.length} ${gl.length === 1 ? "horario" : "horarios"}`)}
      ${kpi("Cuadritos sin cubrir", x.falta, (x.falta ? `el primero a las ${SC.hhmm(x.prim * 15)}` : "todas las posiciones del manning tienen a alguien") + (x.montados ? ` · ${x.montados} con alguien montado 15 min entre dos vuelos` : ""), x.falta ? "cd-mal" : "cd-ok")}
      ${kpi("Horas grasa", g.pct.toFixed(0) + "%", `${hf(g.grasa)} h de turnos de vuelos sin vuelo`, g.pct > 40 ? "cd-mal" : "")}
      ${kpi("Puestos fijos en función", nFijos, `${hf(g.fijosH)} h de percnota, carga y terna · no son grasa`)}
    </div>
    <div class="cd-cuerpo">
      <div class="cd-col pl-lista">
        <div class="pl-cab"><span>Horario</span><span>Personas</span><span>Origen</span><span>Grasa</span></div>
        ${gl.map(y => `<div class="pl-fila">${ro ? `<b>${esc(y.h)}</b>` : `<input value="${esc(y.h)}" data-tdh="${esc(y.h)}" aria-label="Horario">`}
          <span class="pl-n">${ro ? `<b>${y.n}</b>` : `<button class="btn claro mini" data-tdm="${esc(y.h)}" aria-label="Una persona menos">−</button><b>${y.n}</b><button class="btn claro mini" data-tdp="${esc(y.h)}" aria-label="Una persona más">+</button>`}</span>
          <span><span class="pl-o ${y.auto === y.n ? "prop" : "mano"}">${y.auto === y.n ? "propuesto" : y.auto ? "propuesto y a mano" : "a mano"}</span></span>
          <span class="num sub">${y.turno ? Math.round((y.turno - y.conV) / y.turno * 100) + "%" : "—"}</span></div>`).join("") || `<p class="sub" style="padding:6px 0">Todavía no hay turnos de vuelos. Pide una propuesta o crea el primer turno.</p>`}
        ${fl.map(y => `<div class="pl-fila fijo"><b>${esc(y.h)}</b><span class="pl-n"><b>${y.n}</b></span><span><span class="pl-o fijo">${esc(NOMBRE_TF[y.t])}</span> <small class="sub">viene de la Ficha · en función todo el turno</small></span><span class="num sub">—</span></div>`).join("")}
        ${ro ? "" : `<div class="pl-nuevo"><input id="tdNuevoH" placeholder="05:00 A 13:00" aria-label="Horario del turno nuevo"><input type="number" min="1" max="60" value="1" id="tdNuevoN" aria-label="Personas del turno nuevo"><button class="btn claro" id="tdAgregar">+ Crear turno</button></div>`}
      </div>
      <div class="cd-col" style="flex:2 1 520px">
        <div class="cd-graf"><b>Manning contra el plan, cuarto de hora por cuarto de hora</b> <span class="sub">clic en una barra para ir a esa columna del sorteo</span>
          <div class="cd-barras">${barras}</div><div class="cd-eje">${[0, 3, 6, 9, 12, 15, 18, 21].map(h => `<span>${String(h).padStart(2, "0")}:00</span>`).join("")}<span>23:45</span></div>
          <div class="cd-ley"><span><i class="cu"></i>cubierto</span><span><i class="mo"></i>cubierto montándose 15 min entre dos vuelos</span><span><i class="fa"></i>falta gente</span><span><i class="so"></i>turno de vuelos sin vuelo (grasa)</span></div></div>
        ${pr ? `<div class="pl-prop"><b>${v.pendientes.length} ${v.pendientes.length === 1 ? "posición sin turno" : "posiciones sin turno"}</b>
          <span>La herramienta propone 1 persona de <b>${esc(pr.horario)}</b> para ${esc(pr.vuelos.join(", "))}${pr.quedan ? ` (después quedan ${pr.quedan} por poner)` : ""}.</span>
          ${ro ? "" : `<span class="pl-prop-b"><button class="btn prim" id="plAceptar">Agregar ${esc(pr.horario)}</button><button class="btn claro" id="plLoCreo" data-h="${esc(pr.horario)}">Lo creo yo</button></span>`}</div>`
          : x.falta ? `<div class="pl-prop"><b>Todas las posiciones tienen turno.</b><span>Los ${x.falta} cuadritos sin cubrir son de posiciones recortadas (cuadritos antes o después) o dentro de la tolerancia.</span></div>`
          : `<div class="pl-ok"><b>El plan cubre todo el manning.</b> Ya puedes revisar el sorteo o programar a las personas.</div>`}
        ${x.personasG ? `<b style="display:block;margin-top:12px">Personas del día</b><table class="t-cd"><thead><tr><th>Grupo</th><th>Requeridos</th><th>Disponibles</th><th>Resultado</th></tr></thead><tbody>${x.personasG.map(filaG).join("")}</tbody></table>` : ""}
      </div>
    </div>
  </div>`;
}
function bindPlanDia(d) {
  const root = $("#planDia"); if (!root) return;
  root.querySelectorAll("[data-tdp]").forEach(b => b.onclick = () => cambiarCantidad(d, b.dataset.tdp, filasGrupo(diaDe(d), b.dataset.tdp).length + 1));
  root.querySelectorAll("[data-tdm]").forEach(b => b.onclick = () => cambiarCantidad(d, b.dataset.tdm, Math.max(0, filasGrupo(diaDe(d), b.dataset.tdm).length - 1)));
  root.querySelectorAll("[data-tdh]").forEach(i => i.onchange = () => cambiarHorarioGrupo(d, i.dataset.tdh, i.value));
  const ag = $("#tdAgregar"); if (ag) ag.onclick = () => {
    const h = SC.norm($("#tdNuevoH").value).toUpperCase(), n = Math.max(1, Math.round(+$("#tdNuevoN").value || 1));
    if (!tiemposReq(h)) { toast("Escribe el horario como 05:00 A 13:00."); return; }
    cambiarCantidad(d, h, filasGrupo(diaDe(d), h).length + n);
  };
  const pp = $("#plProponer"); if (pp) pp.onclick = () => ubicarVuelosAuto(d);
  const pa = $("#plAceptar"); if (pa) pa.onclick = () => aceptarPropuesta(d);
  const pl = $("#plLoCreo"); if (pl) pl.onclick = () => { const i = $("#tdNuevoH"); if (i) { i.value = pl.dataset.h; i.focus(); i.select(); } };
  const pb = $("#plBlanco"); if (pb) pb.onclick = () => { const b = $("#bLimpiar"); if (b) b.click(); };
  const pc = $("#plCopiar"); if (pc) pc.onclick = () => copiarSemanaAnterior(d);
  root.querySelectorAll("[data-cds]").forEach(b => b.onclick = () => irAColumna(+b.dataset.cds));
}
// "Copiar del <día> anterior": arma este día desde el mismo día de la semana anterior (como Armar el mes, solo este día).
async function copiarSemanaAnterior(d) {
  if (soloLectura()) return;
  const iso = fechaISO(APP.rec.mes, d), isoSrc = sumarDias(iso, -7), dSem = DSEM_L[dowISO(iso)].toLowerCase();
  let fuente = {};
  if (isoSrc.slice(0, 7) !== APP.rec.mes) {
    const prev = await DB.get(`${unidad()}|${isoSrc.slice(0, 7)}`);
    if (!prev) { toast(`No hay proyección guardada de ${nombreMes(isoSrc.slice(0, 7))} para copiar el ${dSem} ${+isoSrc.slice(8)}.`); return; }
    prepararFuenteRegistro(prev, fuente);
  }
  const vacio = diaSinTrabajo(diaDe(d)), ds = diasDelMes(), ayer = ds[ds.indexOf(d) - 1];
  // vuelos de madrugada que cubre quien viene de la noche anterior: si ayer no se ha armado, no tendrían quién los cubra
  const src = isoSrc.slice(0, 7) === APP.rec.mes ? plantillaDeRegistro(APP.rec, isoSrc.slice(8)) : fuente[isoSrc];
  const deNoche = ayer && src && diaSinTrabajo(diaDe(ayer)) ? src.filas.filter(f => f.ant && !f.fijoClave && f.vuelos.length) : [];
  let dias = [d];
  if (!vacio || deNoche.length) {
    const r = await dialogo(`Copiar del ${dSem} anterior`, `${vacio ? "" : `<p>Los turnos de hoy se reemplazan por los del ${dSem} ${+isoSrc.slice(8)}. Los vuelos que cambiaron de hora se corren; los nuevos quedan por poner. Las personas conservan su turno si sigue igual.</p>`}
      ${deNoche.length ? `<p><b>El día ${+ayer} todavía no está armado.</b> De ahí vienen ${deNoche.length} turno(s) de noche que cubren ${esc([...new Set(deNoche.flatMap(f => f.vuelos.map(y => y.codigo)))].join(", "))} en la madrugada. Si no lo copias primero, esos vuelos quedan por asignar.</p>` : ""}
      <p class="nota">Si te equivocas, usa Deshacer.</p>`,
      deNoche.length ? [{ t: "Cancelar" }, { t: "Copiar solo este día" }, { t: `Copiar el ${+ayer} y el ${+d}`, prim: true }] : [{ t: "Cancelar" }, { t: "Copiar", prim: true }]);
    if (r < 1) return;
    if (r === 2) dias = [ayer, d];
  }
  APP.undo.push({ todo: { charters: clon(APP.rec.charters || []), dias: clon(APP.rec.dias), dia: APP.dia }, ajustes: clon(APP.rec.ajustes || {}), progDia: APP.rec.prog ? clon(APP.rec.prog) : null });
  let inf;
  for (const x of dias) {
    inf = armarDia(x, fuente);
    aplicarFijos(); sincronizarAnterior(x); if (siguiente(x)) sincronizarAnterior(siguiente(x));
    APP.rec.armado ||= { fuente: "semana anterior", fecha: new Date().toISOString(), dias: {} };
    (APP.rec.armado.dias ||= {})[x] = inf;
  }
  cacheVal = {}; guardar(); render();
  const pend = val(d).pendientes.length;
  toast(`Día copiado del ${dSem} ${+isoSrc.slice(8)}: ${pend ? `${pend} posición(es) por asignar` : "todo quedó puesto"}${inf.nuevos.length ? `, ${inf.nuevos.length} vuelo(s) nuevo(s)` : ""}${inf.personas.length ? `, ${inf.personas.length} persona(s) con el turno cambiado` : ""}. El detalle está en Resumen del día.`, 7000);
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


/* ---------------- cambiar el plan: escribe o vacía filas del sorteo ---------------- */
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
