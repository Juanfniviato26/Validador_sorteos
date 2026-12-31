/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 17 · El optimizador de personas (HiGHS)
   ──────────────────────────────────────────────────────────────────────────
   Reparte los turnos entre las personas con programación entera. HiGHS corre dentro del archivo, en un
   Worker.
   Usa:  La programación (14).
   Deja: resolverHighs() — también lo usa el capítulo 19.
   ══════════════════════════════════════════════════════════════════════════ */

/* ===================== UBICACIÓN ÓPTIMA CON HiGHS =====================
   Reparte los turnos del sorteo entre las personas resolviendo un modelo de programación entera
   (MILP) con HiGHS, que corre dentro del HTML (WebAssembly, en un Worker para no congelar la pantalla).

   Variables (todas 0/1):
     x[p,t]  la persona p toma el turno t (solo si p puede hacerlo: grupo, cursos, part time, celda libre)
     u[t]    el turno t queda sin persona (permite resolver aunque falte gente; se castiga mucho)
     s[p,w]  6x1: la ventana de 7 días w pasa de 6 días de trabajo (descanso corrido; se castiga)
     z[p,o]  percnota: la persona sigue el ciclo de 6 días con el desfase o (2 días, 2 noches, 2 libres)
   Restricciones:
     cada turno: Σ_p x + u = 1 · cada persona: un turno por día como máximo
     12 h entre la salida de un día y la entrada del siguiente
     6x1: máximo 6 días de trabajo en 7 (con s) y nunca más de 7 seguidos
     tope de la semana (42 h): e[p,s] horas por encima, se castigan 60 cada una (no aplica a percnotas)
     24 h libres entre el último turno antes del descanso y el siguiente (solo 6x1)
     percnota: un ciclo por persona; de día solo turnos de día, de noche solo de noche, libres sin turno
   Lo escrito a mano no se toca: entra como dato fijo. Lo que había puesto el validador antes se recalcula.
   Objetivo (minimizar): 1000·turnos sin persona + 40·descansos corridos + cambios de horario + avisos. */

// Lo escrito a mano en cada celda y los turnos que ya tienen persona: entra como dato y no se toca.
// Lo que puso antes el validador se borra y se recalcula.
function loQueYaEsta(k0, cols, ps) {
  // 1. qué hay fijo (escrito a mano) en cada celda; lo puesto por el validador se borra y se recalcula
  const fijo = {}; // `${pid}|${k}` -> { trabaja, t, rest, ocupada }
  const usadas = new Set(); // filas del sorteo ya tomadas a mano
  for (const p of ps)
    cols.forEach((iso, k) => {
      const c = celda(p.id, iso);
      if (!c || (c.auto && k >= k0)) return;
      const inf = infoCelda(p.id, iso);
      if (inf.tipo === "vacio") return;
      if (inf.tipo === "turno") usadas.add(`${iso}|${inf.fila.id}`);
      fijo[`${p.id}|${k}`] = {
        trabaja: !!inf.trabaja,
        t: inf.t || null,
        rest: inf.tipo === "D" || inf.tipo === "ausencia",
        ocupada: true
      };
    });
  return { fijo, usadas };
}

// Los turnos del sorteo por asignar, en lista y agrupados por día.
function turnosSinPersona(k0, cols, K, usadas) {
  // 2. turnos por asignar, por día del mes
  const turnos = []; // { i, k, iso, fila, t, req, noche }
  const porK = {};
  cols.forEach((iso, k) => {
    if (!enMes(iso) || k < k0 || k >= K) return;
    const d = iso.slice(8);
    for (const f of filasSorteo(d)) {
      if (usadas.has(`${iso}|${f.id}`) || SC.esOjt(f.horario)) continue; // el OJT se asigna a mano
      const t = tiempos(f.horario);
      if (!t) continue;
      const tu = { i: turnos.length, k, iso, fila: f, t, req: requisitos(d, f), noche: esNoche(t) };
      turnos.push(tu);
      (porK[k] ||= []).push(tu);
    }
  });
  return turnos;
}

// Una variable por cada pareja persona–turno que se puede dar. El costo es menor si el turno se parece al horario
// habitual de la persona.
function combinacionesPosibles(ps, pc, minimo, K, fijo, turnos) {
  // 3. variables x: solo las combinaciones posibles
  const X = []; // { n, p, pi, tu, costo }
  const xs = {}; // `${pi}|${k}` -> [x]
  const pref = ps.map(p => {
    // hora de entrada habitual: la del último turno escrito a mano
    for (let k = K - 1; k >= 0; k--) {
      const f = fijo[`${p.id}|${k}`];
      if (f && f.t) return f.t.ini % 1440;
    }
    return null;
  });
  ps.forEach((p, pi) => {
    if (!ubicableAuto(p)) return;
    const perc = esPercP(p);
    for (const tu of turnos) {
      if (fijo[`${p.id}|${tu.k}`]) continue; // celda ocupada a mano
      // restricción de la persona
      if (violaRestr(p, tu.iso, tu.t, { aeros: aerolineasFila(tu.iso.slice(8), tu.fila) }).length) continue;
      const al = evaluar(p, tu.req);
      if (al.some(a => a[0] === "rojo")) continue; // no puede (grupo, curso, part time)
      const ant = fijo[`${p.id}|${tu.k - 1}`],
        sig = fijo[`${p.id}|${tu.k + 1}`];
      if (ant && ant.t && 1440 + tu.t.ini - ant.t.fin < minimo) continue; // 12 h con un turno fijo del día anterior
      if (sig && sig.t && 1440 + sig.t.ini - tu.t.fin < minimo) continue; // 12 h con un turno fijo del día siguiente
      if (!perc) {
        // 24 h después de un descanso fijo, y antes del turno que ya tiene dos días después
        const r = fijo[`${p.id}|${tu.k - 1}`],
          a2 = fijo[`${p.id}|${tu.k - 2}`];
        if (r && r.rest && a2 && a2.t && 2880 + tu.t.ini - a2.t.fin < pc.descansoD * 60) continue;
        const s2 = fijo[`${p.id}|${tu.k + 2}`];
        if (!(sig && sig.trabaja) && s2 && s2.t && 2880 + s2.t.ini - tu.t.fin < pc.descansoD * 60) continue;
      }
      let costo = al.length * 5; // avisos amarillos (sin cursos, no operativo)
      if (pref[pi] !== null) costo += Math.min(12, Math.abs((tu.t.ini % 1440) - pref[pi]) / 60) * 0.5;
      if (perc && !tiposDe(p).includes("PERCNOTA")) costo += 2;
      const x = { n: `x${X.length}`, p, pi, tu, costo };
      X.push(x);
      (xs[`${pi}|${tu.k}`] ||= []).push(x);
    }
  });
  return { X, xs };
}

// Construye el modelo en formato CPLEX LP. Devuelve el texto y lo necesario para leer la solución.
// k0..k1: columnas (días) que se deciden en esta corrida. Lo anterior a k0 (incluido lo que puso el
// validador en bloques ya resueltos) entra como dato fijo; lo posterior a k1 no se mira.
function modeloOptimo(k0 = 0, k1 = Infinity) {
  const cols = columnasProg(),
    ps = activas(),
    pc = progCfg(),
    minimo = pc.descansoMin * 60;
  const K = Math.min(cols.length, k1 + 1);
  const { fijo, usadas } = loQueYaEsta(k0, cols, ps);
  const turnos = turnosSinPersona(k0, cols, K, usadas);
  const { X, xs } = combinacionesPosibles(ps, pc, minimo, K, fijo, turnos);
  // 4. restricciones
  const R = [],
    obj = [],
    bin = [];
  const suma = l => l.map(x => `+ ${x.n}`).join(" ");
  let nr = 0;
  const fila = (expr, op, rhs) => {
    if (expr.trim()) R.push(` r${nr++}: ${expr} ${op} ${rhs}`);
  };
  for (const x of X) {
    bin.push(x.n);
    if (x.costo) obj.push(`+ ${x.costo.toFixed(2)} ${x.n}`);
  }
  // cada turno: una persona o queda sin persona
  for (const tu of turnos) {
    const l = X.filter(x => x.tu === tu);
    bin.push(`u${tu.i}`);
    obj.push(`+ 1000 u${tu.i}`);
    fila(`${suma(l)} + u${tu.i}`, "=", 1);
  }
  ps.forEach((p, pi) => {
    const perc = esPercP(p);
    const W = k => xs[`${pi}|${k}`] || [];
    const fx = k => fijo[`${p.id}|${k}`];
    const trabajaFijo = k => (fx(k) && fx(k).trabaja ? 1 : 0);
    // un turno por día
    for (let k = 0; k < K; k++) if (W(k).length > 1) fila(suma(W(k)), "<=", 1);
    // máximo de turnos largos (12 h o más) seguidos: en cada ventana de largosMax + 1 días, a lo sumo largosMax
    {
      const L = pc.largosMax,
        H = pc.largoHoras * 60;
      const largoFijo = k => (k >= 0 && fx(k) && fx(k).t && fx(k).t.dur >= H ? 1 : 0);
      for (let s = Math.max(0, k0 - L); s + L < K + L && s < K; s++) {
        const ks = Array.from({ length: L + 1 }, (_, i) => s + i);
        const vs = ks.flatMap(k => (k < K ? W(k) : []).filter(x => x.tu.t.dur >= H));
        if (!vs.length) continue;
        const fijos = ks.reduce((n, k) => n + largoFijo(k), 0);
        fila(suma(vs), "<=", Math.max(0, L - fijos));
      }
    }
    // 12 h entre días seguidos (agregado: el turno de hoy contra todos los incompatibles de mañana)
    for (let k = 0; k < K - 1; k++)
      for (const x of W(k)) {
        const malos = W(k + 1).filter(y => 1440 + y.tu.t.ini - x.tu.t.fin < minimo);
        if (malos.length) fila(`${x.n} ${suma(malos)}`, "<=", 1);
      }
    if (!perc) {
      // 24 h libres después del descanso: turno del día k, descanso el k+1, turno del k+2
      for (let k = 0; k < K - 2; k++) {
        const mid = fx(k + 1);
        if (mid && mid.trabaja) continue;
        const hoy = W(k).map(x => ({ x, fin: x.tu.t.fin }));
        const fijoHoy = fx(k) && fx(k).t ? fx(k).t.fin : null;
        const midVars = mid ? [] : W(k + 1);
        for (const h of hoy) {
          const malos = W(k + 2).filter(y => 2880 + y.tu.t.ini - h.fin < pc.descansoD * 60);
          if (malos.length) fila(`${h.x.n} ${suma(malos)} ${midVars.map(m => `- ${m.n}`).join(" ")}`, "<=", 1);
        }
        if (fijoHoy !== null) {
          const malos = W(k + 2).filter(y => 2880 + y.tu.t.ini - fijoHoy < pc.descansoD * 60);
          if (malos.length) fila(`${suma(malos)} ${midVars.map(m => `- ${m.n}`).join(" ")}`, "<=", 0);
        }
      }
      // 6x1: en 7 días seguidos, máximo 6 de trabajo (el séptimo se puede correr, con castigo); nunca 8 seguidos
      // (las ventanas siguen hasta el final del mes: así cuentan los turnos escritos a mano de los días que vienen)
      for (let k = 6; k < cols.length; k++) {
        const ks = [...Array(7).keys()].map(j => k - j),
          vars = ks.flatMap(W),
          fijos = ks.reduce((a, j) => a + trabajaFijo(j), 0);
        if (!vars.length || fijos + vars.length <= 6) continue;
        const s = `s${pi}_${k}`;
        bin.push(s);
        obj.push(`+ 40 ${s}`);
        fila(`${suma(vars)} - ${s}`, "<=", Math.max(0, 6 - fijos));
      }
      for (let k = 7; k < cols.length; k++) {
        const ks = [...Array(8).keys()].map(j => k - j),
          vars = ks.flatMap(W),
          fijos = ks.reduce((a, j) => a + trabajaFijo(j), 0);
        if (vars.length && fijos <= 7 && fijos + vars.length > 7) fila(suma(vars), "<=", 7 - fijos);
      }
      // tope de horas de la semana (o del promedio del mes): las que pasen se castigan, pero un turno sin persona pesa más
      semanasMes().forEach((s, si) => {
        const ks = s.dias.map(i => cols.indexOf(i)).filter(k => k >= 0 && k < K),
          vars = ks.flatMap(W);
        if (!vars.length) return;
        const fijas = ks.reduce((n, k) => n + (fx(k) && fx(k).t ? fx(k).t.dur / 60 : 0), 0);
        const tope = s.mes ? (s.tope * ks.length) / s.dias.length : s.tope; // promedio: lo que corresponde a los días que van
        if (fijas + vars.reduce((n, x) => n + x.tu.t.dur / 60, 0) <= tope) return;
        obj.push(`+ 60 e${pi}_${si}`);
        fila(
          `${vars.map(x => `+ ${(x.tu.t.dur / 60).toFixed(2)} ${x.n}`).join(" ")} - e${pi}_${si}`,
          "<=",
          (tope - fijas).toFixed(2)
        );
      });
    } else {
      // percnota: ciclo de 6 días con un desfase o. Posición del día k: (k + o) % 6 → 0,1 día · 2,3 noche · 4,5 libre
      const zs = [0, 1, 2, 3, 4, 5].map(o => `z${pi}_${o}`);
      zs.forEach(z => bin.push(z));
      fila(zs.map(z => `+ ${z}`).join(" "), "=", 1);
      for (let k = 0; k < K; k++) {
        const pos = o => (k + o) % 6;
        const dia = zs.filter((z, o) => pos(o) <= 1),
          noche = zs.filter((z, o) => pos(o) === 2 || pos(o) === 3);
        const vD = W(k).filter(x => !x.tu.noche),
          vN = W(k).filter(x => x.tu.noche);
        if (vD.length) fila(`${suma(vD)} ${dia.map(z => `- ${z}`).join(" ")}`, "<=", 0);
        if (vN.length) fila(`${suma(vN)} ${noche.map(z => `- ${z}`).join(" ")}`, "<=", 0);
        // lo escrito a mano (la semana anterior, por ejemplo) define el ciclo: se castiga el desfase que no coincide
        const f = fx(k);
        if (f && (f.trabaja || f.rest))
          zs.forEach((z, o) => {
            const p6 = pos(o),
              quiere = f.rest ? "libre" : f.t && esNoche(f.t) ? "noche" : "dia";
            const da = p6 <= 1 ? "dia" : p6 <= 3 ? "noche" : "libre";
            if (quiere !== da) obj.push(`+ 30 ${z}`);
          });
      }
    }
  });
  const lp = `Minimize\n obj: ${obj.join(" ") || "0"}\nSubject To\n${R.join("\n")}\nBinary\n ${bin.join(" ")}\nEnd\n`;
  return { lp, X, turnos, ps, cols, nVars: bin.length, nRest: R.length };
}

// HiGHS corre en un Worker creado desde el código incrustado en el HTML (sin internet ni archivos aparte)
let workerHighs = null;

// Crea (una sola vez) el Worker que corre HiGHS con el código y el .wasm incrustados en el HTML.
function crearWorkerHighs() {
  if (workerHighs) return workerHighs;
  const src = document.getElementById("highsSrc").textContent;
  const b64 = document.getElementById("highsWasm").textContent.trim();
  const codigo = `${src}
let highsP = null;
self.onmessage = async e => {
  try {
    if (!highsP) { const bin = Uint8Array.from(atob(e.data.wasm), c => c.charCodeAt(0)); highsP = Module({ wasmBinary: bin, instantiateWasm: (imports, listo) => { WebAssembly.instantiate(bin, imports).then(r => listo(r.instance, r.module)); return {}; } }); }
    const highs = await highsP;
    const r = highs.solve(e.data.lp, e.data.opciones);
    const sol = {}, valores = e.data.valores ? {} : null;
    for (const [k, v] of Object.entries(r.Columns || {})) { if (v.Primal > 0.5) sol[k] = 1; if (valores && v.Primal > 0.5) valores[k] = Math.round(v.Primal); }
    self.postMessage({ ok: true, estado: r.Status, objetivo: r.ObjectiveValue, sol, valores });
  } catch (err) { self.postMessage({ ok: false, error: String(err && err.message || err) }); }
};`;
  workerHighs = new Worker(URL.createObjectURL(new Blob([codigo], { type: "text/javascript" })));
  workerHighs.b64 = b64;
  return workerHighs;
}

// Manda un modelo LP al Worker con un tiempo límite; devuelve { ok, estado, objetivo, sol } (sol: variables en 1).
function resolverHighs(lp, segundos, valores = false, margen = 0.02) {
  return new Promise(ok => {
    const w = crearWorkerHighs();
    w.onmessage = e => ok(e.data);
    w.onerror = e => ok({ ok: false, error: e.message || "el solucionador falló" });
    w.postMessage({
      wasm: w.b64,
      lp,
      valores,
      opciones: { time_limit: segundos, mip_rel_gap: margen, output_flag: false, presolve: "on" }
    });
  });
}

// Medida de calidad de una programación: turnos sin persona, errores y descansos corridos (menos es mejor)
function calidadProg() {
  const V = validarProg();
  let rojos = 0,
    corridos = 0;
  for (const x of Object.values(V.celdas))
    for (const a of x.al) {
      if (a[0] === "rojo") rojos++;
      else if (/corrido|seguido/.test(a[1])) corridos++;
    }
  const sinPersona = Object.values(V.pendientes).reduce((n, l) => n + l.length, 0);
  return { sinPersona, rojos, corridos, puntos: sinPersona * 1000 + rojos * 100 + corridos * 10 };
}

// Ubica con HiGHS, semana por semana (cada bloque toma como fijo lo resuelto antes): así cada modelo es
// pequeño y HiGHS llega al óptimo de cada semana en pocos segundos. Al final compara con el método rápido
// y se queda con el mejor resultado. Devuelve { puestos, corridos, sinPersona, estado, segundos, metodo }.
async function ubicarOptimo(segundos = 60, alAvanzar = () => {}, esperar = f => f()) {
  const t0 = Date.now();
  const cols = columnasProg(),
    ps = activas();
  const limpiarAuto = () => {
    for (const p of ps)
      for (const iso of cols) {
        const c = celda(p.id, iso);
        if (c && c.auto) ponerCelda(p.id, iso, c.nota ? { nota: c.nota } : null);
      }
  };
  // 1. referencia: el método rápido
  limpiarAuto();
  ubicarPersonas();
  const rapido = { celdas: clon(progRec().celdas), q: calidadProg() };
  // 2. HiGHS por bloques de 7 días del mes
  limpiarAuto();
  const ks = cols.map((iso, k) => (enMes(iso) ? k : -1)).filter(k => k >= 0);
  const bloques = [];
  for (let i = 0; i < ks.length; i += 7) bloques.push([ks[i], ks[Math.min(i + 6, ks.length - 1)]]);
  const porBloque = Math.max(5, Math.floor(segundos / bloques.length));
  const estados = [];
  for (const [i, [k0, k1]] of bloques.entries()) {
    alAvanzar(i + 1, bloques.length);
    const M = modeloOptimo(k0, k1);
    if (!M.X.length) continue;
    const r = await esperar(() => resolverHighs(M.lp, porBloque));
    if (!r.ok) throw new Error(r.error);
    estados.push(r.estado);
    for (const x of M.X)
      if (r.sol[x.n]) {
        const nota = (celda(x.p.id, x.tu.iso) || {}).nota;
        ponerCelda(x.p.id, x.tu.iso, Object.assign({ fila: x.tu.fila.id, auto: true }, nota ? { nota } : {}));
      }
  }
  respetarReglas();
  emparejarDias();
  const optimo = { q: calidadProg() };
  // 3. se queda con el mejor
  let metodo = "HiGHS";
  if (rapido.q.puntos < optimo.q.puntos) {
    progRec().celdas = rapido.celdas;
    metodo = "rápido (dio mejor resultado)";
  }
  const q = metodo === "HiGHS" ? optimo.q : rapido.q;
  const puestos = ps.reduce(
    (n, p) =>
      n +
      cols.filter(iso => {
        const c = celda(p.id, iso);
        return c && c.auto && c.fila;
      }).length,
    0
  );
  return {
    sobreTope: pasanTope(),
    puestos,
    corridos: q.corridos,
    sinPersona: q.sinPersona,
    estado: estados.every(e => /Optimal/i.test(e)) ? "Optimal" : "Time limit reached",
    segundos: Math.round((Date.now() - t0) / 1000),
    metodo,
    rapido: rapido.q,
    optimo: optimo.q
  };
}

/* ---------------- lo automático no rompe reglas ---------------- */
// Un aviso que lo automático no puede dejar: cualquier rojo, una restricción de la persona o el ciclo de la percnota.
const prohibeAuto = a => a[0] === "rojo" || /^(Restricción|Percnota:)/.test(a[1]);

// Los avisos prohibidos de una persona, con la programación como está: { "2026-11-05|aviso": posición del día }. Va el
// aviso completo:
// si uno que ya estaba empeora (de 8 a 9 días seguidos), también cuenta como nuevo.
function faltasDe(p, X) {
  const o = {};
  X.celdas = {};
  X.casos = [];
  revisarPersona(p, X);
  X.cols.forEach((iso, k) => {
    for (const a of X.celdas[`${p.id}|${iso}`].al) if (prohibeAuto(a)) o[`${iso}|${a[1]}`] = k;
  });
  return o;
}

// Revisa todo lo puesto automáticamente con las mismas reglas de la pantalla y quita lo que rompa alguna, aunque el daño
// salga en un turno escrito a mano de otro día. Luego intenta darle cada turno sin persona a alguien que sí pueda. Lo hecho a
// mano no se toca, ni sus avisos. Con llenar = false solo quita.
function respetarReglas(llenar = true) {
  const cols = columnasProg(),
    ps = activas().filter(ubicableAuto),
    X = Object.assign(contextoReglas(cols), { vacioComoD: true }),
    todas = progRec().celdas,
    esAuto = c => !!(c && c.auto),
    antes = {};
  // 1. lo que ya estaba mal solo con lo hecho a mano
  for (const p of ps) {
    const suyas = todas[p.id];
    if (!suyas) {
      antes[p.id] = {};
      continue;
    }
    todas[p.id] = Object.fromEntries(Object.entries(suyas).filter(([, c]) => !esAuto(c)));
    antes[p.id] = faltasDe(p, X);
    todas[p.id] = suyas;
  }
  const nuevas = p => Object.entries(faltasDe(p, X)).filter(([k]) => !(k in antes[p.id]));
  const quitar = (p, iso) => {
    const { nota } = celda(p.id, iso);
    ponerCelda(p.id, iso, nota ? { nota } : null);
  };
  // 2. se quita el turno automático que causa cada falta: el de ese día o el último de antes
  for (const p of ps)
    for (let v = 0; v < cols.length; v++) {
      const l = nuevas(p);
      if (!l.length) break;
      let k = Math.min(...l.map(x => x[1]));
      while (k >= 0 && !(esAuto(celda(p.id, cols[k])) && celda(p.id, cols[k]).fila)) k--;
      if (k < 0) break;
      quitar(p, cols[k]);
    }
  if (!llenar) return;
  // 3. los que quedaron sin persona, para quien pueda sin romper nada (primero el de menos horas)
  const horas = {};
  for (const p of ps) horas[p.id] = cols.reduce((n, i) => n + (enMes(i) ? horasInf(infoCelda(p.id, i)) : 0), 0);
  const usadas = new Set();
  for (const p of activas()) for (const i of cols) if ((celda(p.id, i) || {}).fila) usadas.add(`${i}|${celda(p.id, i).fila}`);
  for (const iso of cols.filter(enMes)) {
    const d = iso.slice(8);
    for (const f of filasSorteo(d)) {
      if (usadas.has(`${iso}|${f.id}`) || SC.esOjt(f.horario)) continue;
      const req = requisitos(d, f),
        t = req.t,
        aeros = aerolineasFila(d, f);
      const cand = ps
        .filter(p => {
          const c = celda(p.id, iso);
          return (!c || (!c.fila && !SC.norm(c.t || ""))) && !noCumple(p, req) && !violaRestr(p, iso, t, { aeros }).length;
        })
        .sort((a, b) => evaluar(a, req).length - evaluar(b, req).length || horas[a.id] - horas[b.id]);
      for (const p of cand) {
        const c = celda(p.id, iso);
        ponerCelda(p.id, iso, Object.assign({ fila: f.id, auto: true }, c && c.nota ? { nota: c.nota } : {}));
        if (!nuevas(p).length) {
          horas[p.id] += t.dur / 60;
          break;
        }
        ponerCelda(p.id, iso, c);
      }
    }
  }
}

// Cuántos turnos puso la app, cuántos con el descanso corrido y cuántos siguen sin persona.
function cuentaAuto() {
  const q = calidadProg();
  let puestos = 0;
  for (const p of activas())
    for (const i of columnasProg()) {
      const c = celda(p.id, i);
      if (c && c.auto && c.fila) puestos++;
    }
  return { puestos, corridos: q.corridos, sinPersona: q.sinPersona };
}

// Pasa turnos automáticos de quien tiene menos días vacíos a quien tiene más, mientras no se rompa ninguna regla: así cada
// persona trabaja los días que hay entre sus descansos. No agrega descansos ni toca lo hecho a mano.
function emparejarDias() {
  const cols = columnasProg(),
    mes = cols.filter(enMes),
    ps = activas().filter(ubicableAuto),
    X = Object.assign(contextoReglas(cols), { vacioComoD: true }),
    vacia = (p, i) => {
      const c = celda(p.id, i);
      return !c || (!c.fila && !SC.norm(c.t || ""));
    },
    vacios = {},
    faltas = {},
    turnos = [];
  for (const p of ps) {
    vacios[p.id] = mes.filter(i => vacia(p, i)).length;
    faltas[p.id] = faltasDe(p, X);
    for (const iso of mes) {
      const c = celda(p.id, iso);
      if (!c || !c.auto || !c.fila) continue;
      const d = iso.slice(8),
        f = filasSorteo(d).find(x => x.id === c.fila);
      if (f) turnos.push({ iso, fila: f.id, req: requisitos(d, f), aeros: aerolineasFila(d, f), p });
    }
  }
  const avisos = o => Object.keys(o).length;
  const conNota = (p, iso, v) => {
    const { nota } = celda(p.id, iso) || {};
    ponerCelda(p.id, iso, v || nota ? Object.assign({}, v, nota ? { nota } : {}) : null);
  };
  for (let vuelta = 0, cambio = true; cambio && vuelta < 8; vuelta++) {
    cambio = false;
    for (const x of turnos) {
      const de = x.p,
        cand = ps
          .filter(
            q =>
              vacios[q.id] - vacios[de.id] >= 2 &&
              vacia(q, x.iso) &&
              evaluar(q, x.req).length <= evaluar(de, x.req).length &&
              !noCumple(q, x.req) &&
              !violaRestr(q, x.iso, x.req.t, { aeros: x.aeros }).length
          )
          .sort((a, b) => vacios[b.id] - vacios[a.id]);
      if (!cand.length) continue;
      const cDe = celda(de.id, x.iso);
      conNota(de, x.iso, null);
      const fDe = faltasDe(de, X);
      let a = null;
      if (!Object.keys(fDe).some(k => !(k in faltas[de.id])))
        for (const q of cand) {
          const cQ = celda(q.id, x.iso);
          conNota(q, x.iso, { fila: x.fila, auto: true });
          const fQ = faltasDe(q, X);
          if (avisos(fQ) <= avisos(faltas[q.id]) && !Object.keys(fQ).some(k => !(k in faltas[q.id])) && !corridoEn(q, X)) {
            a = q;
            faltas[q.id] = fQ;
            break;
          }
          ponerCelda(q.id, x.iso, cQ || null);
        }
      if (!a) {
        ponerCelda(de.id, x.iso, cDe);
        continue;
      }
      faltas[de.id] = fDe;
      vacios[de.id]++;
      vacios[a.id]--;
      x.p = a;
      cambio = true;
    }
  }
}

// ¿Quedó con el descanso corrido en algún día? Mira la última revisión de la persona (faltasDe).
const corridoEn = (p, X) => X.cols.some(i => enMes(i) && X.celdas[`${p.id}|${i}`].al.some(a => /descanso corrido/.test(a[1])));
