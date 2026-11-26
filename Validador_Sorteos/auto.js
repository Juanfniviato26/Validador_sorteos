/* ===================== UBICAR VUELOS AUTOMÁTICAMENTE EN EL SORTEO =====================
   Arma turnos con las posiciones (piezas) que están por asignar en un día. Las reglas son solo para la máquina:
   lo que pones a mano (bajar vuelos, escribir turnos) no se valida con esto.
   Reglas fijas:
     - dentro de un turno los vuelos van uno detrás de otro: no se puede meter un vuelo en medio de la posición de otro;
     - un vuelo solo puede montarse 15 min (una franja) sobre el final o el inicio de otro, y solo si el vuelo al
       que se le "quita" ese cuarto de hora tiene 3 posiciones o más (a los de 1 o 2 posiciones no se les quita nada).
   Reglas por base (Reglas de la base → Turnos para ubicar automáticamente, APP.reglas.turnosAuto[BASE]):
     - turno normal: mínimo, ideal (desde–hasta) y máximo de horas (por defecto 7, 8–10, 12);
     - turno partido (opcional): dos tramos de al menos X horas, con una pausa de A a B horas entre ellos, máximo
       Y horas trabajadas en total y un máximo de partidos por día;
     - part time (opcional): de X a Y horas y un máximo de turnos part time por día.
   Cómo se arma, en tres pasos:
     1. Turnos normales (MILP con HiGHS, el mismo de la programación): cada pieza es un nodo y un arco i→j dice "en
        el mismo turno, después de i va j"; cada cadena es un turno. T[i] es la franja de entrada del turno de i
        (igual en toda la cadena, con M grande en cada arco usado). Objetivo: el menor número de turnos (−1000 por
        arco), luego 2 por franja sobre el ideal y 5 por franja que le falte al mínimo. El máximo es duro (con 45 min de
        margen: la entrada se adelanta hasta media hora y la salida se redondea a :00/:30); el mínimo es blando y el horario se alarga al escribirlo.
     2. Partidos (si están activos): emparejamiento de turnos del paso 1 que quedan a una pausa de A a B horas, con
        tramos de al menos X horas y máximo Y trabajadas; cada par es una persona menos.
     3. Part time (si están activos): los turnos normales más cortos (hasta el máximo de part time) pasan a part
        time, hasta la cantidad permitida.
   Un solo modelo con los tres tipos a la vez resultó demasiado grande (20.000 restricciones por día y sin solución
   en 30 s), por eso se resuelve por pasos. */

const TURNOS_DEF = {
  normal: { min: 7, idealMin: 8, idealMax: 10, max: 12 },
  partido: { activo: false, minTramo: 4, pausaMin: 5, pausaMax: 6, maxHoras: 12, cantidad: 2 },
  partime: { activo: false, min: 4, max: 6, cantidad: 2 },
};
// Configuración de turnos de una base (lo guardado, completado con los valores por defecto)
// Se guarda por base en APP.reglas.turnosAuto[BASE]; las bases sin configuración propia usan __GENERAL__.
function turnosCfg(base = APP.rec.base) {
  const ta = APP.reglas.turnosAuto || {};
  const g = APP.turnosBorrador && APP.turnosBorrador.base === SC.up(base) ? APP.turnosBorrador.cfg : (ta[SC.up(base)] || ta.__GENERAL__ || {});
  return { normal: Object.assign({}, TURNOS_DEF.normal, g.normal), partido: Object.assign({}, TURNOS_DEF.partido, g.partido), partime: Object.assign({}, TURNOS_DEF.partime, g.partime) };
}
const F = h => Math.round(h * 4);                     // horas -> franjas de 15 min

// Piezas por asignar del día que entran en la ubicación automática (no las de vuelos cancelados)
function piezasAuto(d) {
  const v = val(d), porId = Object.fromEntries(vuelosDia(d).map(x => [x.id, x]));
  const pos = {};
  for (const x of vuelosDia(d)) pos[x.id] = Math.max(0, ...x.need);
  return v.pendientes.filter(p => porId[p.fid] && !porId[p.fid].cancelado).map((p, i) => ({ i, fid: p.fid, k: p.k, ini: p.ini, fin: p.fin, pos: pos[p.fid] }));
}
// ¿b puede ir justo después de a en el mismo tramo de turno, sin pasarse de maxF franjas desde a?
function puedeSeguir(a, b, maxF = F(12) - 3) {
  if (a.fid === b.fid || b.ini < a.fin) return false;                       // en medio de otro vuelo: no
  if (b.ini === a.fin && a.pos < 3 && b.pos < 3) return false;              // montarse 15 min solo sobre vuelos de 3+ posiciones
  return b.fin + 1 - a.ini <= maxF;
}
function modeloAuto(ps, tc = turnosCfg()) {
  const M = 96, N = tc.normal, maxN = F(N.max) - 3, arcos = [], R = [], obj = [], bin = [];
  for (const a of ps) for (const b of ps) if (puedeSeguir(a, b, maxN)) arcos.push({ n: `x${a.i}_${b.i}`, a, b });
  let nr = 0; const fila = (e, op, rhs) => R.push(` r${nr++}: ${e} ${op} ${rhs}`);
  for (const x of arcos) { bin.push(x.n); obj.push(`- 1000 ${x.n}`); }
  const sale = {}, entra = {};
  for (const x of arcos) { (sale[x.a.i] ||= []).push(x.n); (entra[x.b.i] ||= []).push(x.n); }
  for (const p of ps) {
    if ((sale[p.i] || []).length > 1) fila(sale[p.i].map(n => `+ ${n}`).join(" "), "<=", 1);
    if ((entra[p.i] || []).length > 1) fila(entra[p.i].map(n => `+ ${n}`).join(" "), "<=", 1);
    // sin anterior: el turno entra con esta pieza (T = ini); con anterior, T viene de la cadena
    fila(`T${p.i}${(entra[p.i] || []).map(n => ` + ${M} ${n}`).join("")}`, ">=", p.ini);
    // duración máxima (dura) y sobre el ideal (blanda), desde la entrada del turno hasta el final de esta pieza
    fila(`T${p.i}`, ">=", p.fin + 1 - maxN);
    fila(`e${p.i} + T${p.i}`, ">=", p.fin + 1 - F(N.idealMax));
    obj.push(`+ 2 e${p.i}`);
    // turno corto: si esta pieza es la última del turno, cada franja que le falte para el mínimo cuesta 5
    // (menos que un turno de más: nunca agrega turnos por esto, pero prefiere juntar las piezas sueltas)
    fila(`c${p.i} - T${p.i}${(sale[p.i] || []).map(n => ` + ${M} ${n}`).join("")}`, ">=", F(N.min) - (p.fin + 1));
    obj.push(`+ 5 c${p.i}`);
  }
  for (const x of arcos) {                                                   // misma entrada en toda la cadena
    fila(`T${x.b.i} - T${x.a.i} + ${M} ${x.n}`, "<=", M);
    fila(`T${x.a.i} - T${x.b.i} + ${M} ${x.n}`, "<=", M);
  }
  const cotas = ps.map(p => ` 0 <= T${p.i} <= ${p.ini}\n e${p.i} >= 0\n c${p.i} >= 0`).join("\n");
  const lp = `Minimize\n obj: ${obj.join(" ") || "0"}\nSubject To\n${R.join("\n")}\nBounds\n${cotas}\nBinary\n ${bin.join(" ")}\nEnd\n`;
  return { lp, arcos, nVars: bin.length + ps.length * 3, nRest: R.length };
}
// Tramo de un turno en minutos, redondeado a :00/:30 y alargado hasta el mínimo dado
function tramoDe(c, minimo = 0) {
  const a = entradaTurno(c.piezas[0].ini * 15), fin = Math.max(...c.piezas.map(p => p.fin));
  return [a, Math.max(Math.ceil((fin + 1) * 15 / 30) * 30, a + minimo)];
}
// Paso 2, partidos: junta pares de turnos (uno temprano y uno tarde) con una pausa de A a B horas entre ellos,
// cada tramo de al menos X horas y máximo Y horas trabajadas. Cada par es una persona menos. Se escogen con un
// emparejamiento en HiGHS (el máximo de pares, hasta la cantidad permitida; a igualdad, menos horas trabajadas).
async function juntarPartidos(cadenas, PA) {
  const min = PA.minTramo * 60, pares = [];
  cadenas.forEach((A, i) => cadenas.forEach((B, j) => {
    if (i === j) return;
    const ta = tramoDe(A, min), tb = tramoDe(B, min), pausa = tb[0] - ta[1], trab = (ta[1] - ta[0]) + (tb[1] - tb[0]);
    if (pausa >= PA.pausaMin * 60 && pausa <= PA.pausaMax * 60 && trab <= PA.maxHoras * 60) pares.push({ n: `y${pares.length}`, i, j, trab });
  }));
  if (!pares.length) return cadenas;
  const R = []; let nr = 0;
  cadenas.forEach((c, k) => { const l = pares.filter(p => p.i === k || p.j === k).map(p => p.n); if (l.length > 1) R.push(` r${nr++}: ${l.join(" + ")} <= 1`); });
  R.push(` r${nr++}: ${pares.map(p => p.n).join(" + ")} <= ${PA.cantidad}`);
  const lp = `Minimize\n obj: ${pares.map(p => `- ${1000 - p.trab / 100} ${p.n}`).join(" ")}\nSubject To\n${R.join("\n")}\nBinary\n ${pares.map(p => p.n).join(" ")}\nEnd\n`;
  const r = await resolverHighs(lp, 10);
  const elegidos = r.ok ? pares.filter(p => r.sol[p.n]) : [];
  const usados = new Set(), out = [];
  for (const p of elegidos) { usados.add(p.i); usados.add(p.j); out.push({ tipo: "partido", piezas: [...cadenas[p.i].piezas, ...cadenas[p.j].piezas] }); }
  cadenas.forEach((c, k) => { if (!usados.has(k)) out.push(c); });
  return out;
}
// Paso 3, part time: los turnos normales más cortos (hasta X horas de vuelos) pasan a part time, hasta la cantidad
// permitida; así llevan el mínimo de part time y no el de turno normal.
function marcarPartime(cadenas, PT) {
  const cand = cadenas.filter(c => c.tipo === "normal").map(c => ({ c, dur: (t => t[1] - t[0])(tramoDe(c)) }))
    .filter(x => x.dur <= PT.max * 60).sort((a, b) => a.dur - b.dur).slice(0, PT.cantidad);
  cand.forEach(x => { x.c.tipo = "partime"; });
  return cadenas;
}
// Respaldo sin HiGHS: va tomando piezas por hora de inicio y las pega al turno normal abierto que mejor encaje
function cadenasVoraz(ps, tc = turnosCfg()) {
  const maxF = F(tc.normal.max) - 3, turnos = [];
  for (const p of [...ps].sort((a, b) => a.ini - b.ini || b.fin - a.fin)) {
    const t = turnos.filter(c => puedeSeguir(c.piezas[c.piezas.length - 1], p, maxF) && p.fin + 1 - c.piezas[0].ini <= maxF)
      .sort((a, b) => (b.piezas[b.piezas.length - 1].fin - a.piezas[a.piezas.length - 1].fin))[0];
    if (t) t.piezas.push(p); else turnos.push({ tipo: "normal", piezas: [p] });
  }
  return turnos;
}
// Turnos a partir de la solución: se sigue cada arco desde las piezas que no tienen anterior
function cadenasDeSolucion(ps, arcos, sol) {
  const sig = {}, tieneAnt = new Set();
  for (const x of arcos) if (sol[x.n]) { sig[x.a.i] = x.b; tieneAnt.add(x.b.i); }
  const out = [];
  for (const p of ps) if (!tieneAnt.has(p.i)) { const c = { tipo: "normal", piezas: [p] }; let q = p; while (sig[q.i]) { q = sig[q.i]; c.piezas.push(q); } out.push(c); }
  return out;
}
// Ubica las piezas por asignar de un día; deja intacto lo que ya está puesto.
// Devuelve { turnos, piezas, metodo, partidos, partime }.
async function ubicarVuelosDia(d, segundos = 15) {
  const ps = piezasAuto(d), tc = turnosCfg();
  if (!ps.length) return { turnos: 0, piezas: 0, metodo: "—", partidos: 0, partime: 0 };
  let cadenas = null, metodo = "HiGHS";
  try {
    const M = modeloAuto(ps, tc);
    if (!M.arcos.length) cadenas = ps.map(p => ({ tipo: "normal", piezas: [p] }));       // ninguna pieza puede seguir a otra
    else {
      const r = await resolverHighs(M.lp, segundos);
      if (r.ok && /optimal|time limit/i.test(String(r.estado)) && Object.keys(r.sol).length) cadenas = cadenasDeSolucion(ps, M.arcos, r.sol);
    }
  } catch (e) { console.error(e); }
  const voraz = cadenasVoraz(ps, tc);
  if (!cadenas || voraz.length < cadenas.length) { cadenas = voraz; metodo = "rápido"; }
  if (tc.partido.activo && tc.partido.cantidad > 0) cadenas = await juntarPartidos(cadenas, tc.partido);
  if (tc.partime.activo && tc.partime.cantidad > 0) cadenas = marcarPartime(cadenas, tc.partime);
  const dia = diaDe(d, APP.rec.dias);
  // filas libres: sin horario, sin piezas, sin textos, que no sean puestos fijos ni ANTERIOR
  const libre = f => !f.fijo && SC.up(f.marca) !== "ANTERIOR" && !SC.norm(f.horario || "") && !(f.asig || []).length && !Object.values(f.texto || {}).some(t => SC.norm(t));
  cadenas.sort((a, b) => a.piezas[0].ini - b.piezas[0].ini);
  for (const c of cadenas) {
    let f = dia.filas.find(libre);
    if (!f) { f = filaVacia(); const k = dia.filas.findIndex(x => x.fijo && SC.up(x.marca) !== "ANTERIOR"); dia.filas.splice(k < 0 ? dia.filas.length : k, 0, f); dia.filasDia = dia.filas.length; }
    f.asig.push(...c.piezas.map(p => ({ fid: p.fid, k: p.k })));
    // la fila la armó la máquina: su horario automático lleva el mínimo de horas de su tipo
    f.horMin = (c.tipo === "partime" ? tc.partime.min : tc.normal.min) * 60;
    if (c.tipo === "partido") f.horPartido = { minTramo: tc.partido.minTramo * 60, pausaMin: tc.partido.pausaMin * 60 }; else delete f.horPartido;
    f.estado = f.estado || (c.tipo === "partime" ? "PT" : "");
  }
  autoHorarios(d, dia);
  ordenarDia(dia);
  cacheVal = {};
  return { turnos: cadenas.length, piezas: ps.length, metodo, partidos: cadenas.filter(c => c.tipo === "partido").length, partime: cadenas.filter(c => c.tipo === "partime").length };
}
async function ubicarVuelosAuto(dActual) {
  if (soloLectura()) return;
  const tc = turnosCfg();
  const r = await dialogo("Ubicar vuelos automáticamente", `<p>Arma turnos con las posiciones que están <b>por asignar</b>. Lo que ya está puesto (a mano o antes) no se toca.</p>
    <ul class="nota"><li>Turnos normales de ${tc.normal.min} a ${tc.normal.max} h, idealmente de ${tc.normal.idealMin} a ${tc.normal.idealMax}.</li>
    ${tc.partido.activo ? `<li>Partidos: hasta ${tc.partido.cantidad} por día; tramos de ${tc.partido.minTramo} h o más, pausa de ${tc.partido.pausaMin} a ${tc.partido.pausaMax} h, máximo ${tc.partido.maxHoras} h trabajadas.</li>` : ""}
    ${tc.partime.activo ? `<li>Part time: hasta ${tc.partime.cantidad} por día, de ${tc.partime.min} a ${tc.partime.max} h.</li>` : ""}
    <li>Los vuelos van uno detrás de otro: nada en medio de la posición de otro vuelo. Un vuelo puede montarse 15 min sobre otro solo si ese otro tiene 3 posiciones o más.</li>
    <li>Se cambia en Reglas de ${esc(APP.rec.base)} → Turnos para ubicar automáticamente.</li></ul>
    <label class="fila-f"><input type="radio" name="uvA" value="dia" checked> Solo este día (${+dActual})</label>
    <label class="fila-f"><input type="radio" name="uvA" value="mes"> Todos los días del mes</label>`, [{ t: "Cancelar" }, { t: "Ubicar", prim: true }]);
  const todos = document.querySelector('[name="uvA"][value="mes"]').checked;
  if (r !== 1) return;
  const dias = todos ? diasDelMes() : [dActual];
  APP.undo.push({ todo: { charters: clon(APP.rec.charters || []), dias: clon(APP.rec.dias), dia: APP.dia }, novedades: clon(APP.rec.novedades || []), transitos: clon(APP.rec.transitos || {}) });
  let t = 0, p = 0, pa = 0, pt = 0; const metodos = new Set();
  for (const [i, d] of dias.entries()) {
    if (dias.length > 1) toast(`Ubicando día ${+d} (${i + 1} de ${dias.length})…`);
    cacheVal = {};
    const x = await ubicarVuelosDia(d, dias.length > 1 ? 5 : 12);
    t += x.turnos; p += x.piezas; pa += x.partidos; pt += x.partime; if (x.piezas) metodos.add(x.metodo);
    const s = siguiente(d); if (s) sincronizarAnterior(s);
  }
  cacheVal = {}; guardar(); render();
  toast(p ? `${p} posición(es) ubicadas en ${t} turno(s) nuevo(s)${pa ? `, ${pa} partido(s)` : ""}${pt ? `, ${pt} part time` : ""} (${[...metodos].join(", ")}). Deshacer las quita.` : "No había posiciones por asignar.");
}
// Bases conocidas: las de las reglas, las de las proyecciones guardadas y las de Generar manning
function basesConocidas() {
  const bs = new Set((APP.reglas.reglas || []).map(r => SC.up(r.base)).filter(Boolean));
  (APP.claves || []).forEach(k => bs.add(k.split("|")[0]));
  String((APP.reglas.gen && APP.reglas.gen.bases) || (typeof GEN_DEF !== "undefined" ? GEN_DEF.bases : "")).split(/[,\s]+/).filter(Boolean).forEach(b => bs.add(SC.up(b)));
  if (APP.rec) bs.add(SC.up(APP.rec.base));
  return [...bs].sort();
}
// Panel de Reglas: configuración de los turnos que arma la ubicación automática. Los cambios quedan en borrador
// hasta "Guardar turnos…", que pregunta dónde aplicarlos: solo esta base, todas o las que se elijan.
function htmlTurnosAuto(base) {
  const B = SC.up(base), ta = APP.reglas.turnosAuto || {};
  const tc = turnosCfg(base), n = (k, v, paso = 0.5) => `<input type="number" data-ta="${k}" value="${v}" step="${paso}" min="0" max="24" style="width:58px">`;
  const conPartido = basesConocidas().filter(b => turnosCfg(b).partido.activo), conPT = basesConocidas().filter(b => turnosCfg(b).partime.activo);
  const borrador = APP.turnosBorrador && APP.turnosBorrador.base === B;
  return `<div class="panel" style="margin-bottom:14px"><h3>Turnos para ubicar automáticamente en ${esc(base)} <span>solo aplican al botón "Ubicar vuelos automáticamente"; a mano no hay restricciones</span></h3>
    <div class="t-auto">
      <div><b>Turno normal</b><br>mínimo ${n("normal.min", tc.normal.min)} h · ideal de ${n("normal.idealMin", tc.normal.idealMin)} a ${n("normal.idealMax", tc.normal.idealMax)} h · máximo ${n("normal.max", tc.normal.max)} h</div>
      <div><label><input type="checkbox" data-ta="partido.activo" ${tc.partido.activo ? "checked" : ""}> <b>Turnos partidos</b></label><br>
        hasta ${n("partido.cantidad", tc.partido.cantidad, 1)} por día · cada tramo mínimo ${n("partido.minTramo", tc.partido.minTramo)} h · pausa de ${n("partido.pausaMin", tc.partido.pausaMin)} a ${n("partido.pausaMax", tc.partido.pausaMax)} h · máximo ${n("partido.maxHoras", tc.partido.maxHoras)} h trabajadas</div>
      <div><label><input type="checkbox" data-ta="partime.activo" ${tc.partime.activo ? "checked" : ""}> <b>Part time</b></label><br>
        hasta ${n("partime.cantidad", tc.partime.cantidad, 1)} por día · de ${n("partime.min", tc.partime.min)} a ${n("partime.max", tc.partime.max)} h</div>
    </div>
    <div style="padding:0 12px 10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <button class="btn ${borrador ? "prim" : "claro"}" id="bGuardarTA">Guardar turnos…</button>${borrador ? `<button class="btn claro" id="bDescTA">Descartar cambios</button><span class="aviso-am">Cambios sin guardar</span>` : ""}
      <span class="sub">${ta[B] ? `${esc(B)} tiene su propia configuración` : "Usa la configuración de todas las bases"}. Partidos en: ${conPartido.length ? esc(conPartido.join(", ")) : "ninguna base"} · Part time en: ${conPT.length ? esc(conPT.join(", ")) : "ninguna base"}.</span></div></div>`;
}
function bindTurnosAuto(base) {
  const B = SC.up(base);
  document.querySelectorAll("[data-ta]").forEach(el => el.onchange = () => {
    const [g, k] = el.dataset.ta.split(".");
    const cur = turnosCfg(base);
    cur[g][k] = el.type === "checkbox" ? el.checked : Math.max(0, +el.value || 0);
    APP.turnosBorrador = { base: B, cfg: cur };
    render();
  });
  const bd = $("#bDescTA"); if (bd) bd.onclick = () => { APP.turnosBorrador = null; render(); };
  $("#bGuardarTA").onclick = async () => {
    const cfgN = clon(turnosCfg(base)), bases = basesConocidas();
    const p = dialogo("¿Dónde aplicar estos turnos?", `<p>Turno normal ${cfgN.normal.min}–${cfgN.normal.max} h · partidos ${cfgN.partido.activo ? `sí (hasta ${cfgN.partido.cantidad} por día)` : "no"} · part time ${cfgN.partime.activo ? `sí (hasta ${cfgN.partime.cantidad} por día)` : "no"}.</p>
      <label class="fila-f"><input type="radio" name="taDonde" value="esta" checked> Solo en ${esc(B)}</label>
      <label class="fila-f"><input type="radio" name="taDonde" value="todas"> En todas las bases (reemplaza lo que tenga cada una)</label>
      <label class="fila-f"><input type="radio" name="taDonde" value="elegir"> Solo en las bases que marque:</label>
      <div class="dias-exp" style="margin-left:24px">${bases.map(b => `<label class="dia-exp"><input type="checkbox" data-tab="${esc(b)}" ${b === B ? "checked" : ""}> ${esc(b)}</label>`).join("")}</div>`,
      [{ t: "Cancelar" }, { t: "Guardar", prim: true }]);
    document.querySelectorAll("[data-tab]").forEach(c => c.onchange = () => { document.querySelector('[name="taDonde"][value="elegir"]').checked = true; });
    const r = await p;
    const donde = (document.querySelector('[name="taDonde"]:checked') || {}).value;
    const elegidas = [...document.querySelectorAll("[data-tab]:checked")].map(c => c.dataset.tab);
    if (r !== 1) return;
    APP.reglas.turnosAuto ||= {};
    if (donde === "todas") { APP.reglas.turnosAuto = { __GENERAL__: cfgN }; }
    else for (const b of donde === "elegir" ? elegidas : [B]) APP.reglas.turnosAuto[b] = clon(cfgN);
    APP.turnosBorrador = null;
    await guardarReglas(); render();
    toast(donde === "todas" ? "Turnos guardados para todas las bases." : `Turnos guardados en ${(donde === "elegir" ? elegidas : [B]).join(", ") || "ninguna base"}.`);
  };
}
