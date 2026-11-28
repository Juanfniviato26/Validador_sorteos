/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 19 · Ubicar vuelos automáticamente
   ──────────────────────────────────────────────────────────────────────────
   Arma los turnos del día con lo que está por asignar: puestos fijos primero, luego normales y
   partidos en un solo cálculo que equilibra personas y horas grasa.
   Usa:  resolverHighs (17), cambio() (4).
   Deja: ubicarVuelosDia(), porqueTurno() (el "?" de cada fila), verCurvaEquilibrio() y el panel de turnos.
   ══════════════════════════════════════════════════════════════════════════ */

/* ===================== UBICAR VUELOS AUTOMÁTICAMENTE EN EL SORTEO =====================
   Arma turnos con las posiciones (piezas) que están por asignar en un día. Las reglas son solo para la máquina:
   lo que pones a mano (bajar vuelos, escribir turnos) no se valida con esto.
   Reglas fijas:
     - dentro de un turno los vuelos van uno detrás de otro: no se puede meter un vuelo en medio de la posición de otro;
     - un vuelo solo puede montarse 15 min (una franja) sobre el final o el inicio de otro, y solo si el vuelo al
       que se le "quita" ese cuarto de hora tiene 3 posiciones o más (a los de 1 o 2 posiciones no se les quita nada).
   Reglas por base (Ficha de la base → Ubicación automática, APP.reglas.turnosAuto[BASE]):
     - turno normal: mínimo, ideal (desde–hasta) y máximo de horas (por defecto 7, 8–10, 12);
     - turno partido (opcional): dos tramos de al menos X horas, con una pausa de A a B horas entre ellos, máximo
       Y horas trabajadas en total y un máximo de partidos por día;
     - part time (opcional): de X a Y horas y un máximo de turnos part time por día.
   Equilibrio (por base): margen de llegada (min antes del primer vuelo, 30) y "una persona = X horas grasa" (6).
   Cómo se arma:
     0. Puestos fijos (percnota, terna, carga) con las piezas que les caben.
     1. Turnos normales y partidos en un solo MILP (HiGHS): cada pieza es un nodo; un arco x dice "en el mismo tramo,
        después de a va b" y un arco z dice "a cierra el primer tramo del partido y b abre el segundo" (solo si la pausa
        queda entre A y B horas). Cada cadena es una persona. Costo en franjas: persona = X horas grasa; cada franja sin
        vuelos dentro del tramo, cada franja para llegar al mínimo y cada franja sobre el ideal = 1. Así el modelo decide
        si conviene un partido (sin grasa en la pausa), un turno largo con huecos o una persona más.
        Duro: máximo del normal, máximo trabajado del partido, un solo corte por partido y el cupo de partidos del día.
     2. Respaldo: método rápido + emparejamiento de partidos; se queda la solución de menor costo.
     3. Part time (si están activos): los turnos normales más cortos (hasta el máximo de part time) pasan a part
        time, hasta la cantidad permitida. */

const TURNOS_DEF = {
  normal: { min: 7, idealMin: 8, idealMax: 10, max: 12 },
  partido: { activo: false, minTramo: 4, pausaMin: 5, pausaMax: 6, maxHoras: 12, cantidad: 2 },
  partime: { activo: false, min: 4, max: 6, cantidad: 2 },
  // margen: minutos que la persona entra antes de su primer vuelo; grasaPersona: cuántas horas sin vuelos vale una persona
  equilibrio: { margen: 30, grasaPersona: 6 },
};
// Configuración de turnos de una base (lo guardado, completado con los valores por defecto)
// Se guarda por base en APP.reglas.turnosAuto[BASE]; las bases sin configuración propia usan __GENERAL__.
// Un grupo sin configuración propia usa la de su base ("BOG#JETSMART" → "BOG" → general).
function turnosCfg(base = unidad()) {
  const ta = APP.reglas.turnosAuto || {}, B = SC.up(base);
  const g = APP.turnosBorrador && APP.turnosBorrador.base === B ? APP.turnosBorrador.cfg : (ta[B] || ta[B.split("#")[0]] || ta.__GENERAL__ || {});
  return { normal: Object.assign({}, TURNOS_DEF.normal, g.normal), partido: Object.assign({}, TURNOS_DEF.partido, g.partido), partime: Object.assign({}, TURNOS_DEF.partime, g.partime),
    equilibrio: Object.assign({}, TURNOS_DEF.equilibrio, g.equilibrio) };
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
// Entrada y salida exactas (en franjas) de un tramo que empieza con la pieza a y termina con la pieza b
const entF = p => entradaTurno(p.ini * 15) / 15;
const salF = p => Math.ceil((p.fin + 1) * 15 / 30) * 2;
const pesoPersona = tc => Math.max(1, F(tc.equilibrio.grasaPersona));      // una persona = X horas grasa, en franjas
/* Paso 1 (un solo cálculo para turnos normales y partidos). Cada pieza es un nodo; un arco dice qué va después:
     x[a,b]  en el mismo tramo, b sigue a a (las franjas entre las dos son horas grasa);
     z[a,b]  a cierra el primer tramo de un partido y b abre el segundo (la pausa no es grasa ni se paga).
   Cada cadena es una persona. Costo (en franjas de 15 min): cada persona vale "una persona = X horas grasa"; cada
   franja sin vuelos dentro del turno, cada franja que hay que agregar para llegar al mínimo y cada franja sobre el
   ideal valen 1. Así el cálculo compara "una persona menos" contra "más horas grasa" en la misma moneda.
   Variables por pieza: T (entrada del tramo, igual en todo el tramo), W (horas ya trabajadas en el primer tramo de un
   partido), P (1 si la pieza está en el segundo tramo), c (franjas para llegar al mínimo), e (sobre el ideal). */
function modeloAuto(ps, tc = turnosCfg()) {
  const M = 200, N = tc.normal, PA = tc.partido, G = pesoPersona(tc), conP = PA.activo && PA.cantidad > 0;
  const maxN = F(N.max), maxP = F(PA.maxHoras), minN = F(N.min), minT = F(PA.minTramo);
  const arcos = [], R = [], obj = [], bin = [];
  const t = (c, n) => `${c < 0 ? "-" : "+"} ${Math.abs(c)} ${n}`;
  for (const a of ps) for (const b of ps) {
    if (a.i === b.i) continue;
    if (puedeSeguir(a, b, 999) && salF(b) - entF(a) <= maxN) {
      const gap = Math.max(0, b.ini - a.fin - 1);
      if (gap < G + minN) arcos.push({ n: `x${a.i}_${b.i}`, a, b, tipo: "x", gap });    // un hueco más caro que una persona nunca conviene
    }
    if (conP && b.ini > a.fin) {
      const pausa = entF(b) - salF(a);
      if (pausa >= F(PA.pausaMin) && pausa <= F(PA.pausaMax)) arcos.push({ n: `z${a.i}_${b.i}`, a, b, tipo: "z", gap: 0 });
    }
  }
  let nr = 0; const fila = (e, op, rhs) => R.push(` r${nr++}: ${e} ${op} ${rhs}`);
  for (const x of arcos) { bin.push(x.n); obj.push(t(x.gap - G, x.n)); }
  const sale = {}, entra = {}, saleX = {}, entraX = {}, entraZ = {};
  for (const x of arcos) {
    (sale[x.a.i] ||= []).push(x.n); (entra[x.b.i] ||= []).push(x.n);
    if (x.tipo === "x") { (saleX[x.a.i] ||= []).push(x.n); (entraX[x.b.i] ||= []).push(x.n); } else (entraZ[x.b.i] ||= []).push(x.n);
  }
  const suma = (l, c = 1) => (l || []).map(n => ` ${t(c, n)}`).join("");
  // cotas de T (entrada del tramo): no después de la propia entrada, no antes de lo que permite el máximo.
  // Con cotas ajustadas la "M grande" de cada restricción es pequeña y HiGHS resuelve mucho más rápido.
  const Lo = {}, Up = {};
  for (const p of ps) { Up[p.i] = entF(p); Lo[p.i] = Math.max(0, Math.min(Up[p.i], salF(p) - Math.max(maxN, conP ? maxP : 0))); }
  for (const p of ps) {
    const E = entF(p), S = salF(p);
    if ((sale[p.i] || []).length > 1) fila(suma(sale[p.i]).trim(), "<=", 1);
    if ((entra[p.i] || []).length > 1) fila(suma(entra[p.i]).trim(), "<=", 1);
    // entrada del tramo: si nadie la antecede en el tramo, entra con esta pieza
    if (E - Lo[p.i] > 0) fila(`T${p.i}${suma(entraX[p.i], E - Lo[p.i])}`, ">=", E);
    // duración: tramo actual + lo trabajado antes (partido) <= máximo normal, o máximo del partido en el segundo tramo
    if (conP) fila(`T${p.i} - W${p.i} ${t(maxP - maxN, `P${p.i}`)}`, ">=", S - maxN);
    else fila(`T${p.i}`, ">=", S - maxN);
    // sobre el ideal
    fila(`e${p.i} + T${p.i}${conP ? ` - W${p.i}` : ""}`, ">=", S - F(N.idealMax)); obj.push(`+ 1 e${p.i}`);
    // mínimo: si es la última pieza del turno normal, cada franja que falte para el mínimo es grasa
    const mc = Math.max(0, minN - S + Up[p.i]), mt = Math.max(0, minT - S + Up[p.i]);
    if (mc > 0) fila(`c${p.i} - T${p.i}${suma(sale[p.i], mc)}${conP ? ` + ${mc} P${p.i}` : ""}`, ">=", minN - S);
    // mínimo de cada tramo del partido (fin del primer tramo o fin del segundo)
    if (conP && mt > 0) fila(`c${p.i} - T${p.i}${suma(saleX[p.i], mt)}`, ">=", minT - S);
    obj.push(`+ 1 c${p.i}`);
    if (conP) {
      // P solo puede valer 1 si llega por una pausa o viene de otra pieza del segundo tramo
      fila(`P${p.i}${suma(entraZ[p.i], -1)}${suma(entraX[p.i], -1)}`, "<=", 0);
    }
  }
  for (const x of arcos) {
    const a = x.a.i, b = x.b.i;
    if (x.tipo === "x") {
      const m1 = Up[b] - Lo[a], m2 = Up[a] - Lo[b];
      if (m1 > 0) fila(`T${b} - T${a} + ${m1} ${x.n}`, "<=", m1);
      if (m2 > 0) fila(`T${a} - T${b} + ${m2} ${x.n}`, "<=", m2);
      if (conP) {
        fila(`W${b} - W${a} - ${M} ${x.n}`, ">=", -M);
        fila(`P${b} - P${a} - 1 ${x.n}`, ">=", -1);
        fila(`P${b} - P${a} + 1 ${x.n}${suma(entraZ[b], -1)}`, "<=", 1);
      }
    } else {
      // pausa: el primer tramo queda trabajado (al menos su mínimo) y la pieza siguiente pasa al segundo tramo
      fila(`W${b} + T${a} - ${M} ${x.n}`, ">=", salF(x.a) - M);
      fila(`W${b} - ${M + minT} ${x.n}`, ">=", -M);
      fila(`P${b} - ${x.n}`, ">=", 0);
      fila(`P${a} + ${x.n}`, "<=", 1);
    }
  }
  // simetría: posiciones iguales (mismo inicio y final) son intercambiables; se ordenan por su entrada
  const gem = {};
  for (const p of ps) (gem[`${p.ini}|${p.fin}|${p.pos}`] ||= []).push(p);
  for (const g of Object.values(gem)) for (let k = 1; k < g.length; k++) fila(`T${g[k - 1].i} - T${g[k].i}`, "<=", 0);
  const zs = arcos.filter(x => x.tipo === "z").map(x => x.n);
  if (zs.length) fila(zs.join(" + "), "<=", PA.cantidad);
  const cotas = ps.map(p => ` ${Lo[p.i]} <= T${p.i} <= ${Up[p.i]}\n e${p.i} >= 0\n c${p.i} >= 0${conP ? `\n W${p.i} >= 0\n 0 <= P${p.i} <= 1` : ""}`).join("\n");
  const lp = `Minimize\n obj: ${obj.join(" ") || "0"}\nSubject To\n${R.join("\n")}\nBounds\n${cotas}\nBinary\n ${bin.join(" ")}\nEnd\n`;
  return { lp, arcos, nVars: bin.length + ps.length * (conP ? 5 : 3), nRest: R.length };
}
/* Paso 1, versión por columnas (la que se usa primero): las posiciones iguales (mismo vuelo, mismo inicio y final)
   se agrupan en un "tipo" con su cantidad. Se enumeran todos los tramos posibles (secuencias de tipos, uno detrás de
   otro, dentro del máximo) y los partidos posibles (pares de tramos con la pausa dentro del rango). Cada columna ya
   trae su costo exacto (persona + grasa + sobre el ideal) y el modelo solo escoge cuántas veces usar cada una para
   cubrir cada tipo exactamente. Es un modelo pequeño y con buena cota: HiGHS lo resuelve en segundos.
   Si el día tiene demasiadas combinaciones (más de LIM_COL), se usa el modelo de arcos (modeloAuto). */
const LIM_COL = 40000;
// Arma el modelo por columnas del día (devuelve null si hay demasiadas combinaciones).
function modeloColumnas(ps, tc = turnosCfg()) {
  const N = tc.normal, PA = tc.partido, conP = PA.activo && PA.cantidad > 0, G = pesoPersona(tc);
  const maxN = F(N.max), minN = F(N.min), maxP = F(PA.maxHoras), minT = F(PA.minTramo), ideal = F(N.idealMax);
  const tipos = [], porClave = {};
  for (const p of [...ps].sort((a, b) => a.ini - b.ini || a.fin - b.fin)) {
    const k = `${p.fid}|${p.ini}|${p.fin}`;
    if (!porClave[k]) { porClave[k] = { j: tipos.length, rep: p, piezas: [] }; tipos.push(porClave[k]); }
    porClave[k].piezas.push(p);
  }
  const cubre = seq => { const c = new Set(); seq.forEach(j => { const r = tipos[j].rep; for (let s = r.ini; s <= r.fin; s++) c.add(s); }); return c.size; };
  const largo = seq => salF(tipos[seq[seq.length - 1]].rep) - entF(tipos[seq[0]].rep);
  const tramos = [];
  const maxSpan = Math.max(maxN, conP ? maxP - minT : 0);
  let demasiadas = false;
  const dfs = seq => {
    if (tramos.length > LIM_COL) { demasiadas = true; return; }
    tramos.push(seq);
    const a = tipos[seq[seq.length - 1]].rep, a0 = tipos[seq[0]].rep;
    for (let j = seq[seq.length - 1] + 1; j < tipos.length; j++) {
      const b = tipos[j].rep;
      if (seq.some(x => tipos[x].rep.fid === b.fid)) continue;
      if (puedeSeguir(a, b, 999) && salF(b) - entF(a0) <= maxSpan && b.ini - a.fin - 1 < G + minN) dfs([...seq, j]);
    }
  };
  for (let j = 0; j < tipos.length && !demasiadas; j++) dfs([j]);
  if (demasiadas) return null;
  const cols = [];
  for (const sq of tramos) {
    const L = largo(sq); if (L > maxN) continue;
    const pag = Math.max(L, minN);
    cols.push({ tipo: "normal", tramos: [sq], costo: G + pag - cubre(sq) + Math.max(0, pag - ideal) });
  }
  if (conP) {
    const cortos = tramos.filter(sq => largo(sq) <= maxP - minT).sort((x, y) => entF(tipos[x[0]].rep) - entF(tipos[y[0]].rep));
    let pares = 0;
    for (const t1 of cortos) {
      const fin1 = salF(tipos[t1[t1.length - 1]].rep), l1 = Math.max(largo(t1), minT);
      for (const t2 of cortos) {
        const pausa = entF(tipos[t2[0]].rep) - fin1;
        if (pausa < F(PA.pausaMin) || pausa > F(PA.pausaMax)) continue;
        const l2 = Math.max(largo(t2), minT);
        if (l1 + l2 > maxP) continue;
        const f1 = new Set(t1.map(j => tipos[j].rep.fid)); if (t2.some(j => f1.has(tipos[j].rep.fid))) continue;
        cols.push({ tipo: "partido", tramos: [t1, t2], costo: G + l1 - cubre(t1) + l2 - cubre(t2) + Math.max(0, l1 + l2 - ideal) });
        if (++pares > LIM_COL) return null;
      }
    }
  }
  // cuántas veces se usa cada columna (entero) para cubrir cada tipo exactamente su cantidad
  const usa = tipos.map(() => []);
  cols.forEach((c, i) => { c.n = `y${i}`; c.tramos.flat().forEach(j => usa[j].push(c.n)); });
  const R = tipos.map((t, j) => ` r${j}: ${usa[j].join(" + ")} = ${t.piezas.length}`);
  const ps_ = cols.filter(c => c.tipo === "partido").map(c => c.n);
  if (ps_.length) R.push(` rp: ${ps_.join(" + ")} <= ${PA.cantidad}`);
  const cota = c => Math.min(...c.tramos.flat().map(j => tipos[j].piezas.length));
  const lp = `Minimize\n obj: ${cols.map(c => `+ ${c.costo} ${c.n}`).join(" ")}\nSubject To\n${R.join("\n")}\nBounds\n${cols.map(c => ` 0 <= ${c.n} <= ${cota(c)}`).join("\n")}\nGeneral\n ${cols.map(c => c.n).join(" ")}\nEnd\n`;
  return { lp, cols, tipos };
}
// Convierte la solución por columnas en turnos: a cada uso de una columna le toca una posición libre de cada tipo
function cadenasDeColumnas(M, valores) {
  const libres = M.tipos.map(t => t.piezas.slice()), out = [];
  for (const c of M.cols) for (let r = 0; r < Math.round(valores[c.n] || 0); r++) {
    const tr = c.tramos.map(sq => sq.map(j => libres[j].shift()).filter(Boolean));
    const cad = { tipo: c.tipo, piezas: tr.flat() };
    if (c.tipo === "partido") cad.corte = tr[0].length;
    out.push(cad);
  }
  // por seguridad: lo que hubiera quedado suelto va en un turno propio
  libres.flat().forEach(p => out.push({ tipo: "normal", piezas: [p] }));
  return out;
}
// Costo de una solución en la misma moneda del modelo (franjas): personas × peso + grasa (huecos, mínimos) + sobre el ideal
function costoCadenas(cadenas, tc = turnosCfg()) {
  const G = pesoPersona(tc); let total = 0;
  for (const c of cadenas) {
    total += G;
    const tramos = c.corte ? [c.piezas.slice(0, c.corte), c.piezas.slice(c.corte)] : [c.piezas];
    let trab = 0;
    for (const tr of tramos) {
      const a = entF(tr[0]), b = Math.max(...tr.map(salF)), len = b - a;
      const minimo = c.corte ? F(tc.partido.minTramo) : c.tipo === "partime" ? F(tc.partime.min) : F(tc.normal.min);
      const cubre = new Set(); tr.forEach(p => { for (let s = p.ini; s <= p.fin; s++) cubre.add(s); });
      total += Math.max(len, minimo) - cubre.size; trab += Math.max(len, minimo);
    }
    total += Math.max(0, trab - F(tc.normal.idealMax));
  }
  return total;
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
  for (const p of elegidos) { usados.add(p.i); usados.add(p.j); out.push({ tipo: "partido", corte: cadenas[p.i].piezas.length, piezas: [...cadenas[p.i].piezas, ...cadenas[p.j].piezas] }); }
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
// Turnos a partir de la solución: se sigue cada arco desde las piezas que no tienen anterior.
// Una cadena con un arco de pausa (z) es un partido; c.corte = cuántas piezas lleva el primer tramo.
function cadenasDeSolucion(ps, arcos, sol) {
  const sig = {}, tieneAnt = new Set();
  for (const x of arcos) if (sol[x.n] > 0.5) { sig[x.a.i] = x; tieneAnt.add(x.b.i); }
  const out = [];
  for (const p of ps) if (!tieneAnt.has(p.i)) {
    const c = { tipo: "normal", piezas: [p] }; let q = p;
    while (sig[q.i]) { const x = sig[q.i]; if (x.tipo === "z") { c.tipo = "partido"; c.corte = c.piezas.length; } q = x.b; c.piezas.push(q); }
    out.push(c);
  }
  return out;
}
// ¿dos piezas pueden ir en la misma fila? Sin cruzarse; solo se pueden tocar 15 min si alguna tiene 3+ posiciones.
function compatibles(a, b) {
  if (a.fid === b.fid) return false;
  if (a.fin < b.ini || b.fin < a.ini) return true;
  if (a.fin === b.ini || b.fin === a.ini) return a.pos >= 3 || b.pos >= 3;
  return false;
}
// Paso 0: antes de armar turnos nuevos, llena los puestos fijos del día con las piezas que les correspondan
// (su aerolínea, o todas si el puesto acepta todas), sin cruzarse con lo que ya tienen:
//   percnotas primero, luego ternas: solo piezas que caben completas dentro de su horario; en cada fila se toman
//     las que terminan primero (así caben las más posibles);
//   carga: su horario se respeta; solo recibe piezas que quedan completas antes de su inicio o después de su final,
//     y el turno se alarga hasta ellas sin pasar de 12 h (el horario de ese día queda como horarioDia).
//   "otro puesto" nunca recibe vuelos de la máquina.
// Devuelve las piezas que siguen por asignar y cuántas se pusieron en cada tipo de puesto.
// Con soloMedir no escribe nada en el día (lo usa la curva de equilibrio).
function llenarFijos(d, ps, tc = turnosCfg(), soloMedir = false) {
  const dia = diaDe(d, APP.rec.dias), v = val(d), porId = Object.fromEntries(vuelosDia(d).map(x => [x.id, x]));
  const posDe = fid => Math.max(0, ...((porId[fid] || {}).need || [0]));
  const libres = new Set(ps.map(p => p.i)), cuenta = { PERC: 0, TERNA: 0, CARGA: 0 };
  const yaEn = f => (f.asig || []).map(a => { const p = (v.piezas[a.fid] || []).find(x => x.k === a.k); return p && { fid: a.fid, ini: p.ini, fin: p.fin, pos: posDe(a.fid) }; }).filter(Boolean);
  const cabeEnFila = (puestas, p) => puestas.every(q => compatibles(q, p));
  const orden = { PERC: 0, TERNA: 1, CARGA: 2 };
  const filas = dia.filas.filter(f => f.fijo && orden[f.fijo.tipo] !== undefined).sort((a, b) => orden[a.fijo.tipo] - orden[b.fijo.tipo]);
  const maxCarga = tc.normal.max * 60;
  for (const f of filas) {
    const fj = f.fijo, ant = SC.up(f.marca) === "ANTERIOR";
    const h = SC.leerHorario(f.horario, ant, cfg()); if (!h.valido) continue;
    const delPuesto = p => libres.has(p.i) && porId[p.fid] && SC.cubreFijo(fj, porId[p.fid].proyecto);
    const puestas = yaEn(f), nuevas = [];
    if (fj.tipo !== "CARGA") {
      const cands = ps.filter(p => delPuesto(p) && v.piezas[p.fid].find(x => x.k === p.k).slots.every(sl => SC.enTurno(h, sl))).sort((a, b) => a.fin - b.fin || a.ini - b.ini);
      for (const p of cands) if (libres.has(p.i) && cabeEnFila([...puestas, ...nuevas], p)) { nuevas.push(p); libres.delete(p.i); }
    } else if (!ant && h.horas.length === 2) {
      let A = h.horas[0], B = h.horas[1]; if (B <= A) B += 1440;
      if (B > 1440) continue;                                                   // carga que cruza medianoche: no se alarga
      const fuera = ps.filter(delPuesto);
      // después del final: en orden de inicio, mientras el turno no pase de 12 h
      for (const p of fuera.filter(p => p.ini * 15 >= B).sort((a, b) => a.ini - b.ini)) {
        const fin = Math.ceil((p.fin + 1) * 15 / 30) * 30;
        if (libres.has(p.i) && Math.max(B, fin) - A <= maxCarga && cabeEnFila([...puestas, ...nuevas], p)) { nuevas.push(p); libres.delete(p.i); B = Math.max(B, fin); }
      }
      // antes del inicio: de la más cercana hacia atrás
      for (const p of fuera.filter(p => (p.fin + 1) * 15 <= A).sort((a, b) => b.fin - a.fin)) {
        const ini = entradaTurno(p.ini * 15);
        if (libres.has(p.i) && B - Math.min(A, ini) <= maxCarga && cabeEnFila([...puestas, ...nuevas], p)) { nuevas.push(p); libres.delete(p.i); A = Math.min(A, ini); }
      }
      if (nuevas.length && !soloMedir) { const hor = `${SC.hhmm(A)} A ${SC.hhmm(B % 1440)}`; if (SC.norm(hor) !== SC.norm(f.horario)) { f.horario = hor; fj.horarioDia = hor; } }
    }
    if (!soloMedir) f.asig.push(...nuevas.map(p => ({ fid: p.fid, k: p.k })));
    cuenta[fj.tipo] += nuevas.length;
  }
  return { resto: ps.filter(p => libres.has(p.i)), cuenta };
}
// Arma los turnos (cadenas de piezas) de un grupo de piezas, sin tocar el sorteo. Primero el modelo por columnas;
// si el día tiene demasiadas combinaciones, el de arcos; y siempre compara con el método rápido. Lo usan
// ubicarVuelosDia (que después escribe las filas) y la curva de equilibrio (que solo mide).
async function armarCadenas(ps, tc, segundos) {
  let cadenas = null, metodo = "HiGHS";
  try {
    const MC = modeloColumnas(ps, tc);
    if (MC) {
      const r = await resolverHighs(MC.lp, segundos, true);
      if (r.ok && /optimal|time limit/i.test(String(r.estado)) && r.valores && Object.keys(r.valores).length) { cadenas = cadenasDeColumnas(MC, r.valores); metodo = "HiGHS por columnas"; }
    }
  } catch (e) { console.error(e); }
  if (!cadenas) try {
    const M = modeloAuto(ps, tc);
    if (!M.arcos.length) cadenas = ps.map(p => ({ tipo: "normal", piezas: [p] }));       // ninguna pieza puede seguir a otra
    else {
      const r = await resolverHighs(M.lp, segundos);
      if (r.ok && /optimal|time limit/i.test(String(r.estado)) && Object.keys(r.sol).length) cadenas = cadenasDeSolucion(ps, M.arcos, r.sol);
    }
  } catch (e) { console.error(e); }
  // respaldo: método rápido (y sus partidos por emparejamiento); se queda la solución de menor costo
  let voraz = cadenasVoraz(ps, tc);
  if (tc.partido.activo && tc.partido.cantidad > 0) voraz = await juntarPartidos(voraz, tc.partido);
  if (!cadenas || costoCadenas(voraz, tc) < costoCadenas(cadenas, tc)) { cadenas = voraz; metodo = "rápido"; }
  if (tc.partime.activo && tc.partime.cantidad > 0) cadenas = marcarPartime(cadenas, tc.partime);
  return { cadenas, metodo };
}

// ─── Por qué la máquina armó cada turno ─────────────────────────────────────
// Medidas de un turno, en horas: pagadas, sin vuelos (grasa) y, si es partido, la pausa.
function medirTurno(c, tc) {
  const tramos = c.corte ? [c.piezas.slice(0, c.corte), c.piezas.slice(c.corte)] : [c.piezas];
  const minimo = c.corte ? F(tc.partido.minTramo) : c.tipo === "partime" ? F(tc.partime.min) : F(tc.normal.min);
  let pagadas = 0, grasa = 0, alargue = 0;
  for (const tr of tramos) {
    const len = Math.max(...tr.map(salF)) - entF(tr[0]), pag = Math.max(len, minimo);
    const cubre = new Set(); tr.forEach(p => { for (let s = p.ini; s <= p.fin; s++) cubre.add(s); });
    pagadas += pag; grasa += pag - cubre.size; alargue += pag - len;
  }
  const pausa = c.corte ? entF(tramos[1][0]) - salF(tramos[0][tramos[0].length - 1]) : 0;
  const seguido = Math.max(...c.piezas.map(salF)) - entF(c.piezas[0]);           // de la primera entrada a la última salida
  return { h: x => +(x / 4).toFixed(2), pagadas, grasa, alargue, pausa, seguido, vuelos: new Set(c.piezas.map(p => p.fid)).size };
}
// Horas en palabras: 4,75 → "4 h 45 min"; 6 → "6 h"; 0,5 → "30 min".
function horasTxt(h) {
  const m = Math.round(h * 60), hh = Math.floor(m / 60), mm = m % 60;
  return hh && mm ? `${hh} h ${mm} min` : hh ? `${hh} h` : `${mm} min`;
}
// Explicación del turno en lenguaje de la operación (para el "?" de la fila y el cuadro "Así quedó el día").
// Dice qué cubre, cuánto tiempo pagado queda sin vuelos y por qué se dejó así, sin términos técnicos.
function porqueTurno(c, tc, horario = "") {
  const m = medirTurno(c, tc), X = tc.equilibrio.grasaPersona, hrs = x => horasTxt(x / 4);
  const vuelos = `${m.vuelos} vuelo${m.vuelos > 1 ? "s" : ""}`;
  if (c.tipo === "partido") {
    const tramos = String(horario).match(/\d{1,2}:\d{2} A \d{1,2}:\d{2}/g) || [];
    const quien = tramos.length === 2 ? `Trabaja de ${tramos[0].replace(" A ", " a ")}, descansa ${hrs(m.pausa)} y vuelve de ${tramos[1].replace(" A ", " a ")}.` : `Trabaja en dos partes con ${hrs(m.pausa)} de descanso en medio.`;
    const porque = m.seguido > F(tc.normal.max)
      ? `Un solo turno de corrido tendría que durar ${hrs(m.seguido)}, más de las ${tc.normal.max} h permitidas: sin el turno partido harían falta 2 personas para estos vuelos.`
      : `Un turno de corrido pagaría esas ${hrs(m.pausa)} sin vuelos; con el turno partido el descanso no se paga.`;
    return `${quien} Cubre ${vuelos}. ${porque}`;
  }
  if (c.tipo === "partime") return `Turno corto (part time) de ${hrs(m.pagadas)}: alcanza para sus ${vuelos} y no hace falta un turno completo.`;
  const huecos = m.grasa - m.alargue, partes = [`Cubre ${vuelos}${horario ? ` entre ${String(horario).replace(" A ", " y ")}` : ""}.`];
  if (huecos > 0) partes.push(`Entre un vuelo y otro quedan ${hrs(huecos)} sin trabajo. Se dejó así porque sale más barato que poner otra persona (la base acepta hasta ${X} h sin vuelos para ahorrar una).`);
  if (m.alargue > 0) partes.push(`El turno se alargó ${hrs(m.alargue)} para cumplir el mínimo de ${tc.normal.min} h; ese tiempo queda libre.`);
  if (huecos <= 0 && m.alargue <= 0) partes.push("Los vuelos van seguidos: casi no queda tiempo libre.");
  return partes.join(" ");
}

// Ubica las piezas por asignar del día d: puestos fijos primero, luego los turnos que arma armarCadenas,
// cada uno en una fila libre con su explicación (f.porque).
async function ubicarVuelosDia(d, segundos = 15) {
  const tc = turnosCfg(), todas = piezasAuto(d);
  if (!todas.length) return { turnos: 0, piezas: 0, metodo: "—", partidos: 0, partime: 0, fijos: { PERC: 0, TERNA: 0, CARGA: 0 }, detalle: [] };
  const { resto, cuenta: enFijos } = llenarFijos(d, todas, tc);
  const ps = resto.map((p, i) => Object.assign({}, p, { i }));
  if (!ps.length) { cacheVal = {}; autoHorarios(d, diaDe(d, APP.rec.dias)); return { turnos: 0, piezas: todas.length, metodo: "puestos fijos", partidos: 0, partime: 0, fijos: enFijos, detalle: [] }; }
  const { cadenas, metodo } = await armarCadenas(ps, tc, segundos);
  const dia = diaDe(d, APP.rec.dias);
  // filas libres: sin horario, sin piezas, sin textos, que no sean puestos fijos ni ANTERIOR
  const libre = f => !f.fijo && SC.up(f.marca) !== "ANTERIOR" && !SC.norm(f.horario || "") && !(f.asig || []).length && !Object.values(f.texto || {}).some(t => SC.norm(t));
  cadenas.sort((a, b) => a.piezas[0].ini - b.piezas[0].ini);
  const detalle = [];
  for (const c of cadenas) {
    let f = dia.filas.find(libre);
    if (!f) { f = filaVacia(); const k = dia.filas.findIndex(x => x.fijo && SC.up(x.marca) !== "ANTERIOR"); dia.filas.splice(k < 0 ? dia.filas.length : k, 0, f); dia.filasDia = dia.filas.length; }
    f.asig.push(...c.piezas.map(p => ({ fid: p.fid, k: p.k })));
    // la fila la armó la máquina: su horario automático lleva el mínimo de horas de su tipo
    f.horMin = (c.tipo === "partime" ? tc.partime.min : tc.normal.min) * 60;
    if (c.tipo === "partido") f.horPartido = { minTramo: tc.partido.minTramo * 60, pausaMin: tc.partido.pausaMin * 60, corte: c.piezas[c.corte].ini }; else delete f.horPartido;
    f.estado = f.estado || (c.tipo === "partime" ? "PT" : "");
    detalle.push({ f, c, m: medirTurno(c, tc) });
  }
  autoHorarios(d, dia);
  for (const x of detalle) { x.f.porque = porqueTurno(x.c, tc, x.f.horario); x.f.porqueFirma = firmaFila(x.f); }      // con el horario ya calculado
  ordenarDia(dia);
  cacheVal = {};
  return { turnos: cadenas.length, piezas: todas.length, fijos: enFijos, metodo, costo: costoCadenas(cadenas, tc), partidos: cadenas.filter(c => c.tipo === "partido").length, partime: cadenas.filter(c => c.tipo === "partime").length,
    detalle: detalle.map(x => ({ horario: x.f.horario, tipo: x.c.tipo, pagadas: x.m.pagadas / 4, grasa: x.m.grasa / 4, porque: x.f.porque })) };
}

// ─── Curva de equilibrio ───────────────────────────────────────────────────
// Resuelve el día con varios valores de "una persona = X horas grasa" sin tocar el sorteo, para ver cuántas
// personas y cuántas horas grasa da cada uno. Sirve para escoger X con datos en lugar de suponerlo.
const VALORES_CURVA = [1, 2, 3, 4, 6, 8, 10, 12];
async function curvaEquilibrio(d, alAvanzar = () => {}) {
  const base = turnosCfg(), todas = piezasAuto(d);
  if (!todas.length) return [];
  const { resto } = llenarFijos(d, todas, base, true);
  const ps = resto.map((p, i) => Object.assign({}, p, { i }));
  const out = [];
  for (const [i, X] of VALORES_CURVA.entries()) {
    alAvanzar(i, VALORES_CURVA.length);
    const tc = Object.assign({}, base, { equilibrio: Object.assign({}, base.equilibrio, { grasaPersona: X }) });
    const { cadenas } = ps.length ? await armarCadenas(ps, tc, 6) : { cadenas: [] };
    const ms = cadenas.map(c => medirTurno(c, tc));
    out.push({ X, personas: cadenas.length, grasa: ms.reduce((a, m) => a + m.grasa, 0) / 4, pagadas: ms.reduce((a, m) => a + m.pagadas, 0) / 4,
      partidos: cadenas.filter(c => c.tipo === "partido").length });
  }
  return out;
}
const coma = (v, d = 1) => v.toFixed(d).replace(".", ",");   // número con coma decimal
// Dibuja la comparación: barras = personas necesarias; línea = horas pagadas sin vuelos. El valor actual va resaltado.
function htmlCurva(puntos, actual) {
  if (!puntos.length) return `<p class="nota">Este día no tiene posiciones por asignar.</p>`;
  const W = 620, H = 230, m = { l: 20, r: 20, t: 28, b: 40 }, n = puntos.length, bw = (W - m.l - m.r) / n;
  const maxP = Math.max(...puntos.map(p => p.personas)) || 1, maxG = Math.max(...puntos.map(p => p.grasa)) || 1;
  const alto = H - m.t - m.b, yP = v => H - m.b - (v / maxP) * alto * 0.8, yG = v => H - m.b - (v / maxG) * alto, x = i => m.l + bw * i + bw / 2;
  const barras = puntos.map((p, i) => `<rect x="${x(i) - bw * 0.3}" y="${yP(p.personas)}" width="${bw * 0.6}" height="${H - m.b - yP(p.personas)}" rx="3" fill="${p.X === actual ? "#1b365d" : "#b7c3d6"}"><title>${p.personas} personas</title></rect>
    <text x="${x(i)}" y="${H - m.b - 8}" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">${p.personas}</text>
    <text x="${x(i)}" y="${H - m.b + 16}" text-anchor="middle" font-size="12" fill="#1d2229" font-weight="${p.X === actual ? 700 : 400}">${p.X} h${p.X === actual ? " (hoy)" : ""}</text>`).join("");
  const linea = puntos.map((p, i) => `${i ? "L" : "M"}${x(i)},${yG(p.grasa)}`).join(" ");
  const puntosG = puntos.map((p, i) => `<circle cx="${x(i)}" cy="${yG(p.grasa)}" r="4" fill="#c0581b"><title>${horasTxt(p.grasa)} sin vuelos</title></circle>`).join("");
  return `<div class="curva-ley"><span><i style="background:#b7c3d6"></i>Personas necesarias (número dentro de la barra)</span><span><i class="ln"></i>Horas pagadas sin vuelos</span></div>
    <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px" role="img" aria-label="Personas y horas sin vuelos según cuántas horas se aceptan para ahorrar una persona">
    ${barras}<path d="${linea}" fill="none" stroke="#c0581b" stroke-width="2.5"/>${puntosG}
    <text x="${m.l}" y="${H - 6}" font-size="12" fill="#5d6673">Horas sin vuelos que se aceptan para ahorrar una persona</text></svg>
    <table class="t-curva"><thead><tr><th>Si se aceptan hasta…</th>${puntos.map(p => `<th class="${p.X === actual ? "act" : ""}">${p.X} h</th>`).join("")}</tr></thead>
    <tbody><tr><td>Personas</td>${puntos.map(p => `<td class="num">${p.personas}</td>`).join("")}</tr>
    <tr><td>Horas sin vuelos</td>${puntos.map(p => `<td class="num">${horasTxt(p.grasa).replace(" min", "")}</td>`).join("")}</tr>
    <tr><td>Turnos partidos</td>${puntos.map(p => `<td class="num">${p.partidos}</td>`).join("")}</tr></tbody></table>`;
}
// Lectura en palabras: dónde está hoy, qué pasa si se baja o se sube, y cuál es el valor más bajo que ya
// consigue el menor número de personas (de ahí en adelante subirlo no ahorra a nadie).
function lecturaCurva(pts, actual) {
  if (!pts.length) return "";
  const hoy = pts.find(p => p.X === actual) || pts[0];
  const minP = Math.min(...pts.map(p => p.personas)), maxP = Math.max(...pts.map(p => p.personas));
  if (minP === maxP) return `En este día da lo mismo el valor: siempre salen <b>${minP} personas</b>. Lo que decide el número de personas son los vuelos que coinciden a la misma hora, no este ajuste.`;
  const punto = pts.find(p => p.personas === minP);
  const masBajo = pts[0];
  const partes = [`<b>Hoy (${actual} h):</b> el día queda con <b>${hoy.personas} personas</b> y ${horasTxt(hoy.grasa)} pagadas sin vuelos.`];
  if (masBajo.personas > hoy.personas) partes.push(`Si se aceptara solo ${masBajo.X} h, harían falta <b>${masBajo.personas - hoy.personas} persona${masBajo.personas - hoy.personas > 1 ? "s" : ""} más</b> para quitar ${horasTxt(Math.max(0, hoy.grasa - masBajo.grasa))} sin vuelos.`);
  partes.push(punto.X < actual ? `Con ${punto.X} h ya se llega al mínimo de ${minP} personas: subirlo más no ahorra a nadie y solo suma tiempo sin vuelos.`
    : punto.X > actual ? `Subiéndolo a ${punto.X} h se bajaría a ${minP} personas, a cambio de ${horasTxt(Math.max(0, punto.grasa - hoy.grasa))} más sin vuelos.`
    : `Es el valor más bajo que ya consigue el mínimo de ${minP} personas: un buen punto.`);
  return partes.join(" ");
}
// Botón "Comparar opciones": calcula la comparación del día abierto y la muestra con una lectura en palabras.
async function verCurvaEquilibrio(d) {
  const actual = turnosCfg().equilibrio.grasaPersona;
  toast("Comparando opciones para el día (tarda unos segundos)…");
  const pts = await curvaEquilibrio(d, (i, n) => toast(`Comparando opciones: ${i + 1} de ${n}…`));
  await dialogo(`Día ${+d}: menos personas o menos tiempo sin vuelos`, `<p>Al armar los turnos hay que escoger: <b>menos personas</b> (pero con más horas pagadas sin vuelos) o <b>más personas</b> (con turnos más justos). El ajuste dice cuántas horas sin vuelos se aceptan para ahorrar una persona. Así quedaría este día con cada valor; el sorteo no cambia.</p>
    ${htmlCurva(pts, actual)}<p class="curva-lect">${lecturaCurva(pts, actual)}</p>
    <p class="nota">El ajuste se cambia en Ficha de ${esc(nombreUnidad(APP.rec.clave))} → Ubicación automática.</p>`, [{ t: "Cerrar", prim: true }]);
}

// Botón "Ubicar vuelos automáticamente": pregunta qué días y ubica cada uno.
async function ubicarVuelosAuto(dActual) {
  if (soloLectura()) return;
  const tc = turnosCfg();
  const r = await dialogo("Ubicar vuelos automáticamente", `<p>Arma turnos con las posiciones que están <b>por asignar</b>. Lo que ya está puesto (a mano o antes) no se toca.</p>
    <ul class="nota"><li>Turnos normales de ${tc.normal.min} a ${tc.normal.max} h (mejor entre ${tc.normal.idealMin} y ${tc.normal.idealMax} h). La persona entra al menos ${tc.equilibrio.margen} min antes de su primer vuelo.</li>
    <li>Se aceptan hasta ${tc.equilibrio.grasaPersona} h sin vuelos para ahorrar una persona${tc.partido.activo ? "; los turnos partidos se usan cuando evitan pagar tiempo sin vuelos" : ""}.</li>
    ${tc.partido.activo ? `<li>Partidos: hasta ${tc.partido.cantidad} por día; tramos de ${tc.partido.minTramo} h o más, pausa de ${tc.partido.pausaMin} a ${tc.partido.pausaMax} h, máximo ${tc.partido.maxHoras} h trabajadas.</li>` : ""}
    ${tc.partime.activo ? `<li>Part time: hasta ${tc.partime.cantidad} por día, de ${tc.partime.min} a ${tc.partime.max} h.</li>` : ""}
    <li>Primero llena las percnotas, las ternas y la carga; con los vuelos que sobren arma turnos nuevos. "Otro puesto" no recibe vuelos.</li>
    <li>Una persona hace un vuelo detrás de otro, nunca dos al mismo tiempo (solo se cruzan 15 min si el otro vuelo tiene 3 personas o más).</li>
    <li>Se cambia en Ficha de ${esc(nombreUnidad(APP.rec.clave))} → Ubicación automática.</li></ul>
    <label class="fila-f"><input type="radio" name="uvA" value="dia" checked> Solo este día (${+dActual})</label>
    <label class="fila-f"><input type="radio" name="uvA" value="mes"> Todos los días del mes</label>`, [{ t: "Cancelar" }, { t: "Ubicar", prim: true }]);
  const todos = document.querySelector('[name="uvA"][value="mes"]').checked;
  if (r !== 1) return;
  const dias = todos ? diasDelMes() : [dActual];
  APP.undo.push({ todo: { charters: clon(APP.rec.charters || []), dias: clon(APP.rec.dias), dia: APP.dia }, novedades: clon(APP.rec.novedades || []), transitos: clon(APP.rec.transitos || {}) });
  let t = 0, p = 0, pa = 0, pt = 0, fx = 0, ultimo = null; const metodos = new Set();
  for (const [i, d] of dias.entries()) {
    if (dias.length > 1) toast(`Ubicando día ${+d} (${i + 1} de ${dias.length})…`);
    cacheVal = {};
    const x = await ubicarVuelosDia(d, dias.length > 1 ? 5 : 12); ultimo = x;
    t += x.turnos; p += x.piezas; pa += x.partidos; pt += x.partime; fx += Object.values(x.fijos || {}).reduce((a, b) => a + b, 0); if (x.piezas) metodos.add(x.metodo);
    const s = siguiente(d); if (s) sincronizarAnterior(s);
  }
  cacheVal = {}; guardar(); render();
  if (dias.length === 1 && ultimo && ultimo.detalle.length) {
    const fila = x => `<tr><td><b>${esc(x.horario)}</b><br><span class="sub">${x.tipo === "partido" ? "Turno partido" : x.tipo === "partime" ? "Part time" : "Turno normal"} · ${horasTxt(x.pagadas)} pagadas · ${horasTxt(x.grasa)} sin vuelos</span></td><td style="white-space:normal">${esc(x.porque)}</td></tr>`;
    const tot = ultimo.detalle.reduce((a, x) => ({ p: a.p + x.pagadas, g: a.g + x.grasa }), { p: 0, g: 0 });
    dialogo(`Así quedó el día ${+dActual}`, `<p><b>${t} turno${t === 1 ? "" : "s"} nuevo${t === 1 ? "" : "s"}</b>${fx ? ` y ${fx} posición(es) puestas en percnota, terna o carga` : ""}. En total se pagan ${horasTxt(tot.p)}, de las cuales ${horasTxt(tot.g)} quedan sin vuelos.</p>
      <p class="nota">Debajo, cada turno con la razón por la que quedó así. La misma explicación queda en el <b>?</b> al lado del horario de cada fila.</p>
      <div class="desliza"><table class="t-porque"><thead><tr><th>Turno</th><th>Por qué quedó así</th></tr></thead><tbody>${ultimo.detalle.map(fila).join("")}</tbody></table></div>`, [{ t: "Listo", prim: true }]);
    return;
  }
  toast(p ? `${p} posición(es) ubicadas: ${fx} en puestos fijos y el resto en ${t} turno(s) nuevo(s)${pa ? `, ${pa} partido(s)` : ""}${pt ? `, ${pt} part time` : ""}${[...metodos].some(m => /rápid|voraz/i.test(m)) ? " (en algún día se usó la opción rápida porque dio mejor resultado)" : ""}. Si no te gusta, usa Deshacer.` : "No había posiciones por asignar.");
}
// Bases conocidas: las de las reglas, las de las proyecciones guardadas y las de Generar manning
function basesConocidas() {
  const bs = new Set((APP.reglas.reglas || []).map(r => SC.up(r.base)).filter(Boolean));
  (APP.claves || []).forEach(k => bs.add(k.split("|")[0]));
  String((APP.reglas.gen && APP.reglas.gen.bases) || (typeof GEN_DEF !== "undefined" ? GEN_DEF.bases : "")).split(/[,\s]+/).filter(Boolean).forEach(b => bs.add(SC.up(b)));
  if (APP.rec) bs.add(unidad());
  for (const b of [...bs]) if (!b.includes("#")) gruposBase(b).forEach(g => bs.add(`${b}#${g.id}`));   // los grupos también
  return [...bs].sort();
}
// Panel de Reglas: configuración de los turnos que arma la ubicación automática. Los cambios quedan en borrador
// hasta "Guardar turnos…", que pregunta dónde aplicarlos: solo esta base, todas o las que se elijan.
function htmlTurnosAuto(base) {
  const B = SC.up(base), ta = APP.reglas.turnosAuto || {};
  const tc = turnosCfg(base), n = (k, v, paso = 0.5) => `<input type="number" data-ta="${k}" value="${v}" step="${paso}" min="0" max="24" style="width:58px">`;
  const conPartido = basesConocidas().filter(b => turnosCfg(b).partido.activo), conPT = basesConocidas().filter(b => turnosCfg(b).partime.activo);
  const borrador = APP.turnosBorrador && APP.turnosBorrador.base === B;
  return `<div class="panel" style="margin-bottom:14px"><h3>Turnos para ubicar automáticamente en ${esc(nombreUnidad(base))} <span>solo para el botón "Ubicar vuelos automáticamente"; a mano puedes hacer los turnos como quieras</span></h3>
    <div class="t-auto">
      <div><b>Turno normal</b><br>mínimo ${n("normal.min", tc.normal.min)} h · ideal de ${n("normal.idealMin", tc.normal.idealMin)} a ${n("normal.idealMax", tc.normal.idealMax)} h · máximo ${n("normal.max", tc.normal.max)} h</div>
      <div><label><input type="checkbox" data-ta="partido.activo" ${tc.partido.activo ? "checked" : ""}> <b>Turnos partidos</b></label><br>
        hasta ${n("partido.cantidad", tc.partido.cantidad, 1)} por día · cada tramo mínimo ${n("partido.minTramo", tc.partido.minTramo)} h · pausa de ${n("partido.pausaMin", tc.partido.pausaMin)} a ${n("partido.pausaMax", tc.partido.pausaMax)} h · máximo ${n("partido.maxHoras", tc.partido.maxHoras)} h trabajadas</div>
      <div><label><input type="checkbox" data-ta="partime.activo" ${tc.partime.activo ? "checked" : ""}> <b>Part time</b></label><br>
        hasta ${n("partime.cantidad", tc.partime.cantidad, 1)} por día · de ${n("partime.min", tc.partime.min)} a ${n("partime.max", tc.partime.max)} h</div>
    </div>
    <div class="t-auto t-equil">
      <div><b>Llegada antes del vuelo</b><br>la persona entra al menos <input type="number" data-ta="equilibrio.margen" value="${tc.equilibrio.margen}" step="15" min="0" max="120" style="width:58px"> min antes de su primer vuelo
        <div class="sub">El turno empieza en hora en punto o y media. Con 30 min: si el vuelo empieza a las 06:00 o 06:15, la persona entra a las 05:30; si empieza a las 06:30 o 06:45, entra a las 06:00.</div></div>
      <div style="grid-column:span 2"><b>¿Cuántas horas sin vuelos se aceptan para ahorrar una persona?</b><br>hasta ${n("equilibrio.grasaPersona", tc.equilibrio.grasaPersona)} horas
        <div class="sub">Al armar los turnos, la máquina puede poner menos personas con turnos más largos (con tiempo pagado sin vuelos) o más personas con turnos más justos.
          Con ${tc.equilibrio.grasaPersona} h: si para ahorrar una persona hay que pagar menos de ${tc.equilibrio.grasaPersona} h sin vuelos, la ahorra; si hay que pagar más, pone la persona.
          <b>Número alto</b> = menos personas. <b>Número bajo</b> = turnos más justos. El botón <b>Comparar opciones</b> de cada día muestra qué pasaría con cada valor.</div></div>
    </div>
    <div style="padding:0 12px 10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <button class="btn ${borrador ? "prim" : "claro"}" id="bGuardarTA">Guardar turnos…</button>${borrador ? `<button class="btn claro" id="bDescTA">Descartar cambios</button><span class="aviso-am">Cambios sin guardar</span>` : ""}
      <span class="sub">${ta[B] ? `${esc(nombreUnidad(B))} tiene su propia configuración` : ta[B.split("#")[0]] && B.includes("#") ? `Usa la configuración de ${esc(B.split("#")[0])}` : "Usa la configuración de todas las bases"}. Partidos en: ${conPartido.length ? esc(conPartido.map(nombreUnidad).join(", ")) : "ninguna base"} · Part time en: ${conPT.length ? esc(conPT.map(nombreUnidad).join(", ")) : "ninguna base"}.</span></div></div>`;
}
// Conecta el panel de turnos para ubicar: borrador en pantalla y "Guardar turnos…" pregunta dónde aplicar.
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
    const p = dialogo("¿Dónde aplicar estos turnos?", `<p>Turno normal ${cfgN.normal.min}–${cfgN.normal.max} h · llegada ${cfgN.equilibrio.margen} min antes · acepta ${cfgN.equilibrio.grasaPersona} h sin vuelos por persona ahorrada · partidos ${cfgN.partido.activo ? `sí (hasta ${cfgN.partido.cantidad} por día)` : "no"} · part time ${cfgN.partime.activo ? `sí (hasta ${cfgN.partime.cantidad} por día)` : "no"}.</p>
      <label class="fila-f"><input type="radio" name="taDonde" value="esta" checked> Solo en ${esc(nombreUnidad(B))}</label>
      <label class="fila-f"><input type="radio" name="taDonde" value="todas"> En todas las bases (reemplaza lo que tenga cada una)</label>
      <label class="fila-f"><input type="radio" name="taDonde" value="elegir"> Solo en las bases que marque:</label>
      <div class="dias-exp" style="margin-left:24px">${bases.map(b => `<label class="dia-exp"><input type="checkbox" data-tab="${esc(b)}" ${b === B ? "checked" : ""}> ${esc(nombreUnidad(b))}</label>`).join("")}</div>`,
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
    toast(donde === "todas" ? "Turnos guardados para todas las bases." : `Turnos guardados en ${(donde === "elegir" ? elegidas : [B]).map(nombreUnidad).join(", ") || "ninguna base"}.`);
  };
}
