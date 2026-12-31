/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 25 · Descansos automáticos
   ──────────────────────────────────────────────────────────────────────────
   Pone los D del mes en la Programación.
   Reglas (se cambian en la pestaña Disponibilidad, por base o grupo):
   - Se descansa después de trabajar entre el mínimo y el máximo de días que se escriban (4 y 7 si no se cambian). Se buscan 6
     si caben en ese rango; si no, el número del rango más cercano.
   - Vuelos y cada carga (Copa, Latam…) tienen sus días en que nadie descansa. Ahí la app no pone un descanso nunca. Terna y
     TODO siguen los de vuelos; quien hace varias cosas sigue los días de todas.
   - PERCNOTA va aparte: 4 días trabajados y 2 de descanso, sin días prohibidos, una persona a la vez.
   - Las vacaciones reinician el conteo. La incapacidad y las otras novedades no cuentan ni como descanso ni como
     trabajo, y la persona sale marcada para revisarla a mano.
   - Personas con "No trabajar" ciertos días (capítulo 22): esos días son su descanso fijo.
   - El botón "Calcular descansos" reparte los de todas las personas a la vez, con HiGHS: escoge los días en que menos falta
     gente contra el sorteo. Muestra el análisis y solo cambia la programación si se acepta.
   - Al calcular se levantan los turnos y los D que había puesto la app, se reparten los descansos y se vuelven a ubicar los
     turnos. Lo escrito o movido a mano no se toca. Los D de la app llevan dAuto (o auto, los de versiones anteriores).
   - Si escribes un D a mano a alguien que tiene D automáticos, toda su fila se recalcula con las mismas reglas.
   Usa:  Programación (14), Cobertura (21), Restricciones (22), Disponibilidad (49).
   Deja: ponerDescansos(), cfgDescansos(), recalcularFilasPendientes(), htmlConfigDescansos().
   ══════════════════════════════════════════════════════════════════════════ */

const DESC_DEF = {
  prohibidos: { VUELOS: [3, 0], CARGA: [3, 4] }, // dowISO: 0 domingo … 6 sábado
  min: 4,
  max: 7
};

const CICLO_PERC = { trab: 4, desc: 2 };

// Días trabajados que se buscan entre un descanso y otro: 6, o el número del rango más cercano.
const idealDesc = C => Math.min(C.max, Math.max(C.min, 6));

// Configuración de descansos de la base o grupo abierto (con lo que falte de la predeterminada). Los días que se habían
// marcado para agente de vuelo pasan a vuelos.
function cfgDescansos(U = unidad()) {
  const g = (APP.reglas.descansos ||= {})[U] || {},
    pr = g.prohibidos || {};
  return {
    // cada carga por aparte: "CARGA|COPA". La que no se ha tocado usa los de CARGA
    prohibidos: Object.assign(
      Object.fromEntries(
        Object.entries(pr)
          .filter(([g]) => /^CARGA\|/.test(g))
          .map(([g, l]) => [g, [...l]])
      ),
      {
        VUELOS: [...(pr.VUELOS || pr["AGENTE DE VUELO"] || DESC_DEF.prohibidos.VUELOS)],
        CARGA: [...(pr.CARGA || DESC_DEF.prohibidos.CARGA)]
      }
    ),
    min: g.min ?? DESC_DEF.min,
    max: Math.max(g.max ?? DESC_DEF.max, g.min ?? DESC_DEF.min)
  };
}

// Guarda la configuración de descansos de la base o grupo.
function guardarCfgDescansos(c, U = unidad()) {
  APP.reglas.descansos ||= {};
  APP.reglas.descansos[U] = c;
  guardarReglas();
}

// Días de la semana en que no descansa un grupo ("CARGA|COPA" es una sola carga). La percnota puede cualquier día.
const sinDescanso = (g, C) =>
  g === "PERCNOTA" ? [] : /^CARGA/.test(g) ? C.prohibidos[g] || C.prohibidos.CARGA : C.prohibidos.VUELOS;

// Las cargas de la base: las que tienen turnos en el sorteo, puestos fijos o personas. Más CARGA, si hay turnos o personas
// de carga sin una aerolínea.
function cargasBase() {
  const s = new Set(personas().flatMap(p => (p.baja || !cargasDe(p).length ? [] : cargasDe(p).map(c => `CARGA|${c}`))));
  let general = activas().some(p => seCuenta(p) && grupoReparto(p) === "CARGA");
  for (const f of fijosBase(unidad()))
    if (f.tipo === "CARGA" && f.cubre !== "-" && !esTodas(f.cubre)) s.add(`CARGA|${SC.up(f.cubre)}`);
  for (const k of Object.keys(pedidoPorDia(columnasProg().filter(enMes)))) {
    const g = k.split("#")[0];
    if (/^CARGA\|/.test(g)) s.add(g);
    else if (g === "CARGA_SIN") general = true;
  }
  return [...[...s].sort(), ...(general || !s.size ? ["CARGA"] : [])];
}

// El grupo en que se cuenta una persona: VUELOS, su carga ("CARGA|COPA") o CARGA si hace varias o no tiene aerolínea.
const grupoReparto = p => (grupoCob(p) !== "CARGA" ? "VUELOS" : cargasDe(p).length === 1 ? `CARGA|${cargasDe(p)[0]}` : "CARGA");

// Cómo se lee ese grupo dentro de una frase: "vuelos", "carga Copa", "carga general".
const nombreReparto = g =>
  g === "VUELOS" ? "vuelos" : g === "CARGA" ? "carga general" : nombreGrupo(g).replace("Carga", "carga");

// ¿Esta persona no puede descansar ese día? Quien hace vuelos y carga, o varias cargas, sigue los días de todas.
const prohibido = (p, iso, C) => {
  if (esPercP(p)) return false;
  const t = tiposDe(p),
    d = dowISO(iso);
  return (
    (t.includes("CARGA") &&
      (cargasDe(p).length ? cargasDe(p).map(c => `CARGA|${c}`) : ["CARGA"]).some(g => sinDescanso(g, C).includes(d))) ||
    (t.some(x => !["CARGA", "PERCNOTA"].includes(x)) && C.prohibidos.VUELOS.includes(d))
  );
};

const esVac = t => /^VAC/.test(SC.up(t || ""));

// Qué es una casilla para contar el ciclo: D (descanso), VAC (reinicia), NEUTRO (incapacidad u otra novedad),
// TRABAJO (turno, horario, curso) o VACIO (se va a llenar con un turno: cuenta como trabajo si no es descanso).
function claseDesc(pid, iso) {
  const inf = infoCelda(pid, iso);
  if (inf.tipo === "D") return "D";
  if (inf.tipo === "novedad") return "NEUTRO";
  if (inf.tipo === "ausencia") return esVac(inf.texto) ? "VAC" : "NEUTRO";
  if (inf.tipo === "vacio" || inf.tipo === "roto") return "VACIO";
  return "TRABAJO";
}

// ¿Es un descanso que puso la herramienta? (los escritos a mano no se tocan)
const esDAuto = (pid, iso) => {
  const c = celda(pid, iso);
  return !!(c && (c.dAuto || (c.auto && c.t === "D"))); // auto: los que ponía "Ubicar" en versiones anteriores
};

// ¿Tiene esta persona descansos puestos por la herramienta?
const tieneDAuto = pid => Object.values((progRec().celdas || {})[pid] || {}).some(c => c && (c.dAuto || (c.auto && c.t === "D")));

// De los días posibles, el primero que cumple todo; si ninguno, el primero libre, con su motivo.
function escogerDiaDescanso(mes, valido, cands) {
  const c = cands.find(j => valido(j));
  if (c !== undefined) return { c, motivo: null };
  const otro = cands.find(j => valido(j, true));
  return {
    c: otro,
    motivo:
      otro === undefined
        ? null
        : `Descanso con más personas del grupo descansando de las que permite la cobertura del ${+mes[otro].slice(8)}.`
  };
}

// Recorre el mes de una percnota y le pone sus descansos, con su ciclo.
function descansosDePercnota({ C, cols, mes, cupo, fijo, avisos, revisar, poner, p }) {
  const ci = CICLO_PERC,
    maxSeguidos = CICLO_PERC.trab + 4,
    grupo = grupoCob(p);
  if (mes.some(iso => claseDesc(p.id, iso) === "NEUTRO")) revisar.push(p.id);
  // días fijos de descanso (restricción "No trabajar")
  for (const iso of mes) if (fijo(p, iso) && claseDesc(p.id, iso) === "VACIO") poner(p, iso, null);
  // punto de partida: trabajados desde el último descanso de la semana anterior
  let k = null;
  for (const iso of cols.filter(i => !enMes(i))) {
    const cl = claseDesc(p.id, iso);
    if (cl === "D" || cl === "VAC") k = 0;
    else if (cl === "TRABAJO" && k !== null) k++;
  }
  const valido = (i, ignorarCupo) => {
    // ¿se puede empezar un bloque de descanso el día mes[i]?
    for (let j = 0; j < ci.desc; j++) {
      const iso = mes[i + j];
      if (!iso) return j > 0; // el bloque puede seguir el mes siguiente
      if (claseDesc(p.id, iso) !== "VACIO") return false;
      if (!ignorarCupo && cupo(grupo, iso) <= 0) return false;
    }
    return true;
  };
  const ponerBloque = (i, motivo) => {
    for (let j = 0; j < ci.desc && mes[i + j]; j++)
      poner(p, mes[i + j], j === 0 ? motivo : motivo ? "Sigue el descanso anterior." : null);
  };
  let desde = 0;
  if (k === null) {
    // sin descanso en la semana anterior: descansa el día 1
    let i0 = 0;
    while (i0 < mes.length && !valido(i0)) i0++;
    if (i0 < mes.length)
      ponerBloque(
        i0,
        i0 > 0 ? `No tenía descanso la semana anterior y el día 1 no se podía: descansa el ${+mes[i0].slice(8)}.` : null
      );
    else
      avisos.push({
        pid: p.id,
        iso: mes[0],
        motivo: "No tenía descanso la semana anterior y no se encontró un día para ponerlo."
      });
    desde = i0 + ci.desc;
    k = 0;
  }
  const minAd = ci.trab - 1; // puede adelantar con 3 trabajados
  // recorrido del mes: kAt[i] = días trabajados antes del día i desde el último descanso
  const kAt = [];
  let i = desde;
  while (i < mes.length) {
    const cl = claseDesc(p.id, mes[i]);
    kAt[i] = k;
    if (cl === "D" || cl === "VAC") {
      k = 0;
      i++;
      continue;
    }
    if (cl === "NEUTRO") {
      i++;
      continue;
    }
    if (k < ci.trab) {
      k++;
      i++;
      continue;
    }
    // le toca descansar en mes[i]. Si más adelante, dentro de lo permitido, ya hay un D escrito a mano (o
    // vacaciones), ese es su descanso: no se pone otro.
    let yaHay = false;
    for (let j = i; j < mes.length && k + (j - i) <= maxSeguidos - 1; j++) {
      const cj = claseDesc(p.id, mes[j]);
      if (cj === "D" || cj === "VAC") {
        yaHay = true;
        break;
      }
    }
    if (yaHay) {
      k++;
      i++;
      continue;
    }
    // si no: el mismo día, o adelantar, o correr
    const cands = [i];
    for (let j = i - 1; j >= desde && kAt[j] !== undefined && kAt[j] >= minAd; j--) cands.push(j);
    for (let j = i + 1; j < mes.length && k + (j - i) <= maxSeguidos - 1; j++) cands.push(j);
    let { c, motivo } = escogerDiaDescanso(mes, valido, cands);
    if (c === undefined) {
      // nada sirve: se deja sin D y se avisa en el primer día posible
      avisos.push({ pid: p.id, iso: mes[i], motivo: "No se encontró un día para el descanso: revísalo a mano." });
      k++;
      i++;
      continue;
    }
    ponerBloque(c, motivo);
    // se sigue contando desde el final del bloque
    i = c + ci.desc;
    k = 0;
  }
}

// Lo que cuesta que descanse una persona más un día: poco si sobra gente; 100, 200, 300… si queda faltando.
const costoDescanso = (queda, hay) => (queda < 0 ? 20 - 100 * queda : 20 * Math.max(0, 1 - queda / (hay || 1)));

// Lo que cuesta descansar después de k días trabajados: nada con 6; un poco con otro número entre el mínimo y el máximo;
// mucho por
// fuera de ahí.
const costoTramo = (k, C) =>
  k > C.max ? 50000 * (k - C.max) : k < C.min ? 2000 : k > idealDesc(C) ? 30 * (k - idealDesc(C)) : 4 * (idealDesc(C) - k);

// Pone los descansos de una sola persona, con los demás como están: de todas las formas de repartirlos en el mes, la que
// menos cuesta. Es lo que se usa al recalcular su fila.
function descansosDeUna({ C, cols, mes, fijo, avisos, revisar, poner, p }) {
  if (mes.some(iso => claseDesc(p.id, iso) === "NEUTRO")) revisar.push(p.id);
  for (const iso of mes) if (fijo(p, iso) && claseDesc(p.id, iso) === "VACIO") poner(p, iso, null);
  const fila = filaParaDescansos(p, cols),
    n = fila.length,
    pide = pedidoPorDia(mes),
    todos = activas().filter(q => !tiposDe(q).includes("NO OPERATIVO") && !esPercP(q));
  const deUnDia = x =>
    gruposReparto(p).reduce((t, g) => {
      const hay = todos.filter(q => gruposReparto(q).includes(g) && puedeTrabajar(q, x.iso)).length;
      return t + costoDescanso(hay - (pide[`${g}#${x.iso}`] || 0) - 1, hay);
    }, 1);
  // mejor[i] = lo menos que cuesta llegar a descansar en la casilla i, y desde qué descanso anterior
  const mejor = fila.map(() => ({ costo: Infinity, de: -1 })),
    fijoEn = i => fila[i].c === "D",
    puede = i => fijoEn(i) || (fila[i].c === "V" && !prohibido(p, fila[i].iso, C));
  let fin = { costo: Infinity, de: -1 };
  for (let i = 0; i <= n; i++) {
    if (i < n && !puede(i)) continue;
    const base = i < n ? (fijoEn(i) ? 0 : deUnDia(fila[i])) : 0;
    let m = { costo: Infinity, de: -1 };
    for (let a = i - 1; a >= -1; a--) {
      const k = i - a - 1,
        antes = a < 0 ? 0 : mejor[a].costo,
        sinDato = a < 0 && !fila.trasD, // sin semana anterior no se sabe cuánto lleva: solo cuenta el máximo
        c = antes + base + (i === n || sinDato ? (k > C.max ? costoTramo(k, C) : 0) : costoTramo(k, C));
      if (c < m.costo) m = { costo: c, de: a };
      if (a >= 0 && fijoEn(a)) break; // un descanso ya escrito no se puede saltar
    }
    if (i < n) mejor[i] = m;
    else fin = m;
  }
  for (let a = fin.de; a >= 0; a = mejor[a].de) if (!fijoEn(a)) poner(p, fila[a].iso, null);
  avisos.push(...revisarReparto([p]).avisos);
}

// Quita los D que puso la herramienta a esas personas, con sus avisos.
function limpiarDAuto(lista, mes) {
  const av = (progRec().avisosDesc ||= {});
  for (const p of lista) {
    for (const iso of mes)
      if (esDAuto(p.id, iso)) {
        const c = celda(p.id, iso);
        ponerCelda(p.id, iso, c.nota ? { nota: c.nota } : null);
      }
    for (const k of Object.keys(av)) if (k.startsWith(p.id + "|")) delete av[k];
  }
}

// Pone (o vuelve a poner) los descansos automáticos de las personas `pids` (todas si no se dice).
// Devuelve { puestos, avisos: [{pid, iso, motivo}], revisar: [pid con incapacidad u otra novedad] }.
function calcularDescansos(pids) {
  const C = cfgDescansos(),
    cols = columnasProg(),
    mes = cols.filter(enMes);
  const todas = activas().filter(p => !tiposDe(p).includes("NO OPERATIVO"));
  const objetivo = pids ? todas.filter(p => pids.includes(p.id)) : todas;
  const prog = progRec();
  // 1. se quitan los D automáticos de esas personas (los demás quedan)
  limpiarDAuto(objetivo, mes);
  // 2. cuántos pueden descansar cada día por grupo: disponibles − requeridos (de la Cobertura)
  const V = validarProg(),
    cob = datosCobertura(V);
  const libres = {}; // "GRUPO|iso" -> cupos de descanso que quedan
  const cupo = (g, iso) => {
    const k = `${g}|${iso}`;
    if (libres[k] === undefined) {
      const x = (cob.porDia[iso] || {})[g];
      if (!x || x.req === null || x.req === undefined) libres[k] = Infinity;
      else {
        const disp = V.ps.filter(p => grupoCob(p) === g && ["VACIO", "TRABAJO"].includes(claseDesc(p.id, iso))).length;
        libres[k] = disp - x.req;
      }
    }
    return libres[k];
  };
  // personas con días fijos sin trabajar (restricción "No trabajar"): primero, luego percnotas, luego el resto
  const fijo = (p, iso) => restriccionesDe(p.id, iso).some(r => r.tipo === "noTrabaja");
  const orden = objetivo.slice().sort((a, b) => mes.some(i => fijo(b, i)) - mes.some(i => fijo(a, i)) || esPercP(b) - esPercP(a));
  const avisos = [],
    revisar = [];
  let puestos = 0;
  const poner = (p, iso, motivo) => {
    const c = celda(p.id, iso) || {};
    ponerCelda(p.id, iso, { t: "D", dAuto: true, nota: c.nota });
    const g = grupoCob(p);
    libres[`${g}|${iso}`] = cupo(g, iso) - 1;
    if (motivo) {
      prog.avisosDesc[`${p.id}|${iso}`] = motivo;
      avisos.push({ pid: p.id, iso, motivo });
    }
    puestos++;
  };
  for (const p of orden) {
    if (esPercP(p)) descansosDePercnota({ C, cols, mes, cupo, fijo, avisos, revisar, poner, p });
    else descansosDeUna({ C, cols, mes, fijo, avisos, revisar, poner, p });
  }
  return { puestos, avisos, revisar };
}

/* ---------------- repartir los descansos de todos a la vez ----------------
   Variables: r[p,i] = la persona p descansa el día i (solo casillas vacías y días permitidos de su grupo).
   Cada persona: después de 6 días trabajados descansar no cuesta; esperar a 7 cuesta un poco; pasar del máximo, muchísimo.
     Entre dos descansos quedan al menos 4 días trabajados.
   Cada día y grupo: el primer descanso cuesta poco y cada uno más cuesta más; los que dejan gente faltando contra el
     sorteo cuestan 100, 200, 300… Así lo que falte queda repartido y no en un solo día. */

// Los grupos en que cuenta una persona para repartir: el suyo, cada carga que hace y el total (sin supervisores).
const gruposReparto = p => {
  if (!seCuenta(p)) return ["SUPERVISOR"];
  return [grupoCob(p), ...cargasDe(p).map(c => `CARGA|${c}`), "TOTAL"];
};

// ¿Trabaja o puede trabajar ese día? (ni descansa, ni tiene un motivo para no poder: capítulo 49)
const puedeTrabajar = (p, iso) => infoCelda(p.id, iso).tipo !== "D" && !porQueNoPuede(p, iso);

// Turnos que pide el sorteo cada día: { "GRUPO|día": n }. El total va sin percnota, que tiene su propio ciclo.
function pedidoPorDia(mes) {
  const o = {},
    suma = (g, iso) => (o[`${g}#${iso}`] = (o[`${g}#${iso}`] || 0) + 1);
  for (const iso of mes) {
    const d = iso.slice(8);
    for (const f of filasSorteo(d)) {
      const q = requisitos(d, f);
      if (!q.tipo || q.tipo === "OJT") continue;
      suma(q.tipo, iso);
      if (q.carga) suma(`CARGA|${q.carga}`, iso);
      else if (q.tipo === "CARGA") suma("CARGA_SIN", iso);
      if (q.tipo !== "PERCNOTA") suma("TOTAL", iso);
    }
  }
  return o;
}

// Las casillas de una persona, en orden, desde su último descanso de la semana anterior: "D", "V" (vacía) o "T" (trabaja).
// La incapacidad y las otras novedades no cuentan. trasD = se sabe cuándo fue su último descanso; sin datos de la semana
// anterior, empieza el día 1.
function filaParaDescansos(p, cols) {
  let l = [];
  l.trasD = false;
  for (const iso of cols) {
    const c = claseDesc(p.id, iso);
    if (c === "NEUTRO") continue;
    if (!enMes(iso)) {
      if (c === "TRABAJO") l.push({ iso, c: "T" });
      else {
        l = [];
        l.trasD = c !== "VACIO";
      }
    } else l.push({ iso, c: c === "D" || c === "VAC" ? "D" : c === "VACIO" ? "V" : "T" });
  }
  return l;
}

// El modelo con todas las personas de ciclo de un día. Devuelve el texto para HiGHS y las variables.
function modeloDescansos(lista, mes) {
  const C = cfgDescansos(),
    cols = columnasProg(),
    pide = pedidoPorDia(mes),
    obj = [],
    st = [],
    bin = [],
    cotas = [],
    X = [],
    porDia = {};
  const suma = l => l.map(n => `+ ${n}`).join(" ");
  let ns = 0;
  lista.forEach((p, pi) => {
    const fila = filaParaDescansos(p, cols);
    fila.forEach((x, i) => {
      if (x.c !== "V" || prohibido(p, x.iso, C)) return;
      x.n = `r${pi}_${mes.indexOf(x.iso)}`;
      X.push({ n: x.n, p, iso: x.iso });
      bin.push(x.n);
      // muy cerca de un descanso que ya está (escrito, vacaciones o de la semana anterior) cuesta mucho
      const pegado = (fila.trasD && i < C.min) || fila.some((y, j) => y.c === "D" && Math.abs(i - j) <= C.min);
      obj.push(`+ ${pegado ? 2000 : 8} ${x.n}`);
      for (const g of gruposReparto(p)) (porDia[`${g}#${x.iso}`] ||= []).push(x.n);
    });
    // en cada tramo de "largo" días tiene que haber un descanso; si no se puede, se paga
    const exigir = (largo, costo) => {
      for (let i = 0; i + largo <= fila.length; i++) {
        const v = fila.slice(i, i + largo);
        if (v.some(x => x.c === "D") || !enMes(v[largo - 1].iso)) continue;
        const l = v.filter(x => x.n).map(x => x.n);
        if (!l.length) continue;
        const s = `s${ns++}`;
        cotas.push(` 0 <= ${s} <= 1`);
        obj.push(`+ ${costo} ${s}`);
        st.push(`${suma(l)} + ${s} >= 1`);
      }
    };
    if (C.max > idealDesc(C)) exigir(idealDesc(C) + 1, 30);
    exigir(C.max + 1, 50000);
    for (let i = 0; i + 1 < fila.length; i++) {
      const l = fila.slice(i, i + C.min + 1).filter(x => x.n);
      if (l.length > 1) st.push(`${suma(l.map(x => x.n))} <= 1`);
    }
  });
  // cada día y grupo: los descansos se pagan cada vez más caros a medida que queda menos gente
  let nd = 0;
  const todos = activas().filter(p => !tiposDe(p).includes("NO OPERATIVO") && !esPercP(p));
  for (const [k, l] of Object.entries(porDia)) {
    const [g, iso] = k.split("#"),
      hay = todos.filter(p => gruposReparto(p).includes(g) && puedeTrabajar(p, iso)).length,
      y = l.map((_, j) => {
        const queda = hay - (pide[k] || 0) - (j + 1),
          n = `y${nd}_${j}`;
        cotas.push(` 0 <= ${n} <= 1`);
        obj.push(`+ ${costoDescanso(queda, hay).toFixed(2)} ${n}`);
        return n;
      });
    st.push(`${suma(l)} ${y.map(n => `- ${n}`).join(" ")} = 0`);
    nd++;
  }
  const lp = `Minimize\n obj: ${obj.join("\n ")}\nSubject To\n${st.map((x, i) => ` c${i}: ${x}`).join("\n")}\nBounds\n${cotas.join("\n")}\nBinary\n ${bin.join("\n ")}\nEnd\n`;
  return { lp, X };
}

// Revisa cómo quedaron los descansos que puso la app: cuántos después de 6 días, antes o después, los que quedaron con menos del
// mínimo (salen en amarillo) y a quién no se le encontró día.
function revisarReparto(lista) {
  const C = cfgDescansos(),
    av = (progRec().avisosDesc ||= {}),
    out = { avisos: [], seis: 0, antes: 0, tarde: 0, primero: 0, sinDia: 0 };
  for (const p of lista) {
    const fila = filaParaDescansos(p, columnasProg());
    let k = 0,
      sabe = fila.trasD,
      largo = null; // primer día en que pasó del máximo sin que después apareciera un descanso
    for (const x of fila) {
      if (x.c === "D") {
        if (esDAuto(p.id, x.iso)) {
          if (!sabe && k < C.min) out.primero++;
          else if (k === idealDesc(C)) out.seis++;
          else out[k < idealDesc(C) ? "antes" : "tarde"]++;
          if ((sabe && k < C.min) || k > C.max) {
            const motivo =
              k > C.max
                ? `Descansa después de ${k} días seguidos: antes no se podía.`
                : `Descansa con solo ${cuantos(k, "día trabajado", "días trabajados")}.`;
            av[`${p.id}|${x.iso}`] = motivo;
            out.avisos.push({ pid: p.id, iso: x.iso, motivo });
          }
        }
        k = 0;
        sabe = true;
        largo = null;
        continue;
      }
      k++;
      if (k > C.max && enMes(x.iso)) largo ||= x.iso;
    }
    if (!largo) continue;
    out.sinDia++;
    out.avisos.push({
      pid: p.id,
      iso: largo,
      motivo: `Pasa de ${C.max} días seguidos: no se encontró un día permitido para su descanso.`
    });
  }
  return out;
}

// Quita lo que puso la app en el mes: turnos y descansos. Lo escrito o movido a mano queda.
function levantarAutomatico(lista, mes) {
  limpiarDAuto(lista, mes);
  for (const p of lista)
    for (const iso of mes) {
      const c = celda(p.id, iso);
      if (c && c.auto) ponerCelda(p.id, iso, c.nota ? { nota: c.nota } : null);
    }
}

// Calcula los descansos del mes y ubica los turnos con ellos, sin cambiar nada todavía: todo se hace sobre una copia, y mientras
// se espera a HiGHS la programación de la pantalla es la de siempre. Devuelve { prog, avisos, revisar, puestos, turnos, reparto,
// D, motivos }.
async function proponerDescansos(segundos = 20, segTurnos = 60, alAvanzar = () => {}) {
  const R = APP.rec,
    real = progRec(),
    foto = JSON.stringify(real.celdas),
    copia = clon(real),
    mes = columnasProg().filter(enMes);
  const usar = x => {
    R.prog = x;
    cacheVal = {};
  };
  const esperar = async f => {
    usar(real);
    const r = await f();
    if (APP.rec !== R || R.prog !== real || JSON.stringify(real.celdas) !== foto)
      throw new Error("la programación cambió mientras se calculaba");
    usar(copia);
    return r;
  };
  const quien = activas().filter(p => !tiposDe(p).includes("NO OPERATIVO")),
    aparte = quien.filter(esPercP),
    juntos = quien.filter(p => !esPercP(p));
  usar(copia);
  try {
    levantarAutomatico(activas(), mes);
    // el día fijo de una persona ("No trabajar") es su descanso
    for (const p of juntos)
      for (const iso of mes)
        if (claseDesc(p.id, iso) === "VACIO" && restriccionesDe(p.id, iso).some(r => r.tipo === "noTrabaja"))
          ponerCelda(p.id, iso, { t: "D", dAuto: true, nota: (celda(p.id, iso) || {}).nota });
    const perc = calcularDescansos(aparte.map(p => p.id)),
      M = modeloDescansos(juntos, mes);
    if (M.X.length) {
      const r = await esperar(() => resolverHighs(M.lp, segundos, false, 0.005));
      if (!r.ok || (!Object.keys(r.sol).length && !/optimal/i.test(String(r.estado)))) throw new Error(r.error || "sin solución");
      for (const x of M.X)
        if (r.sol[x.n]) ponerCelda(x.p.id, x.iso, { t: "D", dAuto: true, nota: (celda(x.p.id, x.iso) || {}).nota });
    }
    const reparto = revisarReparto(juntos),
      hay = mes.some(iso => filasSorteo(iso.slice(8)).length),
      u = hay && segTurnos ? await ubicarOptimo(segTurnos, alAvanzar, esperar) : { puestos: 0 };
    cacheVal = {};
    const D = datosDisponibles();
    return {
      prog: copia,
      avisos: [...perc.avisos, ...reparto.avisos],
      revisar: [...perc.revisar, ...juntos.filter(p => mes.some(i => claseDesc(p.id, i) === "NEUTRO")).map(p => p.id)],
      puestos: quien.reduce((n, p) => n + mes.filter(i => esDAuto(p.id, i)).length, 0),
      turnos: u.puestos,
      reparto,
      D,
      motivos: motivosSinPersona(D.dias)
    };
  } finally {
    if (R.prog === copia) usar(real);
  }
}

// "lunes, miércoles y domingo"
const nombresDias = l => enLista([1, 2, 3, 4, 5, 6, 0].filter(d => l.includes(d)).map(d => DSEM_L[d].toLowerCase()));

// El análisis de la propuesta: cuántos turnos quedan sin persona y por qué, cuántos descansos se adelantan o atrasan, y el mes.
function htmlAnalisisDescansos(res) {
  const l = res.D.dias,
    C = cfgDescansos(),
    con = l.filter(x => x.sin.length).sort((a, b) => b.sin.length - a.sin.length),
    total = con.reduce((n, x) => n + x.sin.length, 0),
    justos = l.filter(x => !x.sin.length && !x.falta && !x.resta),
    R = res.reparto,
    fila = (t, n) => `<tr><td>${t}</td><td class="num">${n}</td></tr>`;
  const cuenta = lista => {
    const n = {};
    for (const m of lista) n[m.resumen] = (n[m.resumen] || 0) + 1;
    return Object.entries(n).sort((a, b) => b[1] - a[1]);
  };
  const porQue = cuenta(con.flatMap(x => res.motivos[x.iso]));
  return (
    `<p>${cuantos(res.puestos, "descanso", "descansos")} en el mes, contando percnotas, y los turnos ubicados con esos descansos. Todavía no se ha cambiado nada.</p>` +
    (`<div class="an-dos"><div><p class="an-t ${total ? "malo" : ""}">` +
      `${total ? `${total === 1 ? "Queda" : "Quedan"} ${cuantos(total, "turno", "turnos")} sin persona en ${cuantos(con.length, "día", "días")}` : "Todos los turnos quedan con persona"}</p>`) +
    (total ? `<ul class="an-l">${porQue.map(([m, n]) => `<li><b>${n}</b> ${esc(m)}</li>`).join("")}</ul>` : "") +
    con
      .slice(0, 4)
      .map(
        x =>
          `<p><b>${esc(diaLargo(x.iso))}.</b> ${cuantos(x.sin.length, "turno", "turnos")} sin persona. ${esc([...new Set(res.motivos[x.iso].map(m => m.texto))].slice(0, 2).join(" "))}` +
          `</p>`
      )
      .join("") +
    (con.length > 4 ? `<p>Los demás días salen en rojo en la tabla.</p>` : "") +
    (justos.length
      ? `<p>${justos.length === 1 ? "Queda justo un día" : `Quedan justos ${justos.length} días`}, sin nadie de reemplazo: ${enLista(justos.map(x => `${+x.iso.slice(8)}`))}.</p>`
      : "") +
    `</div><table class="an-r"><tbody>` +
    fila(`Descansan tras ${cuantos(idealDesc(C), "día", "días")} de trabajo`, R.seis) +
    (C.min < idealDesc(C) || R.antes ? fila("Se adelantan", R.antes) : "") +
    (C.max > idealDesc(C) || R.tarde ? fila("Se atrasan", R.tarde) : "") +
    (R.primero ? fila("Primer descanso, sin semana anterior", R.primero) : "") +
    fila("Personas sin un día posible", R.sinDia) +
    `</tbody></table></div>` +
    `<div class="desliza">${htmlTablaDisp(res.D, true)}</div>` +
    `<p class="nota">Descansan después de ${C.min === C.max ? C.min : `${C.min} a ${C.max}`} días trabajados. Nadie descansa: ${esc(res.D.grupos.map(g => `${nombreReparto(g)}, ${nombresDias(sinDescanso(g, C)) || "ningún día"}`).join("; "))}.</p>`
  );
}

// Lo que quedó fuera de regla o por revisar, en lista.
function htmlAvisosDescansos(res) {
  const nombre = pid => (personas().find(p => p.id === pid) || {}).nombre || pid;
  return (
    (res.avisos.length
      ? `<p class="aviso-am"><b>${res.avisos.length} fuera de regla</b> (salen en amarillo):</p><ul>${res.avisos
          .slice(0, 15)
          .map(a => `<li>${esc(nombre(a.pid))} · ${fechaDM(a.iso)}: ${esc(a.motivo)}</li>`)
          .join("")}${res.avisos.length > 15 ? "<li>…</li>" : ""}</ul>`
      : "") +
    (res.revisar.length
      ? `<p class="aviso-am">Con incapacidad u otra novedad en el mes (revisa sus descansos a mano): ${esc(res.revisar.map(nombre).join(", "))}.</p>`
      : "")
  );
}

// Botón Calcular descansos: reparte los descansos y los turnos del mes, muestra el análisis y los pone si se acepta. Lo escrito a
// mano se respeta; lo que había puesto la app se vuelve a calcular.
async function ponerDescansos() {
  if (soloLectura()) return;
  const b = $("#bCalcDesc"),
    dice = t => {
      if (b) b.textContent = t;
    };
  if (b) b.disabled = true;
  dice("Repartiendo descansos…");
  let res;
  try {
    res = await proponerDescansos(20, 60, (i, n) => dice(`Ubicando semana ${i} de ${n}…`));
  } catch (e) {
    console.error(e);
    toast(`No se pudieron calcular los descansos (${e.message}). No se cambió nada.`);
    return;
  } finally {
    if (b) b.disabled = false;
    dice("Calcular descansos");
  }
  const antes = progRec(),
    dlg = $("#dlg"),
    pr = dialogo("Así quedaría el mes", `${htmlAnalisisDescansos(res)}${htmlAvisosDescansos(res)}`, [
      { t: "Cancelar" },
      { t: "Poner descansos y turnos", prim: true }
    ]);
  dlg.classList.add("ancho");
  const r1 = await pr;
  dlg.classList.remove("ancho");
  if (r1 !== 1 || progRec() !== antes) return;
  cambioProg(() => {
    const pr = progRec();
    pr.celdas = res.prog.celdas;
    pr.avisosDesc = res.prog.avisosDesc;
  });
  toast(`${res.puestos} descansos y ${res.turnos} turnos puestos. Puedes usar Deshacer.`);
}

// Quita los descansos que puso la herramienta (los escritos a mano quedan)
function quitarDescansosAuto() {
  cambioProg(() => {
    for (const p of activas())
      for (const iso of columnasProg().filter(enMes))
        if (esDAuto(p.id, iso)) {
          const c = celda(p.id, iso);
          ponerCelda(p.id, iso, c.nota ? { nota: c.nota } : null);
        }
    progRec().avisosDesc = {};
  });
  toast("Se quitaron los descansos automáticos. Los D escritos a mano quedaron.");
}

// Las casillas del mes que llenó la herramienta: { turnos: [[pid, iso]], desc: [[pid, iso]] }. Lo que se puso, movió o
// escribió a mano no lleva la marca y no está aquí.
function casillasAuto() {
  const out = { turnos: [], desc: [] };
  for (const p of activas())
    for (const iso of columnasProg().filter(enMes)) {
      const c = celda(p.id, iso);
      if (c && (c.auto || c.dAuto)) out[c.fila ? "turnos" : "desc"].push([p.id, iso]);
    }
  return out;
}

// Borra solo lo automático (turnos y descansos). Lo hecho a mano y las notas quedan; el sorteo no se toca.
async function borrarAutomatico() {
  if (soloLectura()) {
    toast(APP.ver ? "Estás viendo el historial: es solo lectura." : AVISO_CONGELADA);
    return;
  }
  const { turnos, desc } = casillasAuto(),
    dice = enLista(
      [
        turnos.length ? cuantos(turnos.length, "turno", "turnos") : "",
        desc.length ? cuantos(desc.length, "descanso", "descansos") : ""
      ].filter(Boolean)
    );
  if (!dice) {
    toast("No hay nada puesto automáticamente este mes.");
    return;
  }
  const r = await dialogo(
    "Borrar lo automático",
    `<p>Se quitan <b>${dice}</b> que puso la app en ${esc(nombreMes(APP.rec.mes))}.</p>` +
      `<p>Lo que asignaste, moviste o escribiste tú se queda igual. El sorteo no cambia y puedes usar Deshacer.</p>`,
    [{ t: "Cancelar" }, { t: "Borrar lo automático", prim: true }]
  );
  if (r !== 1) return;
  cambioProg(() => {
    for (const [pid, iso] of [...turnos, ...desc]) {
      const { nota } = celda(pid, iso);
      ponerCelda(pid, iso, nota ? { nota } : null);
    }
    progRec().avisosDesc = {};
  });
  toast(`Se borraron ${dice}. Lo tuyo quedó igual.`);
}

// Se escribió un D a mano a alguien con descansos automáticos: se recalcula su fila desde ahí (dentro de cambioProg).
const filasARecalcular = new Set();

// Vuelve a poner los descansos de las personas a las que se les escribió un D a mano.
function recalcularFilasPendientes() {
  if (!filasARecalcular.size) return;
  const pids = [...filasARecalcular];
  filasARecalcular.clear();
  calcularDescansos(pids);
}

/* ---------------- configuración (pestaña Disponibilidad) ---------------- */
const DIAS_DESC = [
  ["L", 1],
  ["M", 2],
  ["X", 3],
  ["J", 4],
  ["V", 5],
  ["S", 6],
  ["D", 0]
];

// Los días en que nadie descansa, de vuelos y de cada carga, y entre cuántos días trabajados se descansa.
function htmlConfigDescansos() {
  const C = cfgDescansos(),
    cargas = cargasBase(),
    ro = soloLectura() ? "disabled" : "",
    fila = (g, t) =>
      `<div class="cd-f" data-gdesc="${g}"><span>${t}</span>` +
      `${DIAS_DESC.map(([l, n]) => {
        const si = sinDescanso(g, C).includes(n);
        return (
          `<button type="button" data-dow="${n}" class="${si ? "act" : ""}" aria-pressed="${si}" ${ro} title="${DSEM_L[n]}: ${si ? "nadie descansa" : "se puede descansar"}">` +
          `${l}</button>`
        );
      }).join("")}` +
      `</div>`;
  return (
    `<div id="cfgDesc"><div><b>Días en que nadie descansa</b>` +
    `${fila("VUELOS", "Vuelos")}${cargas.map(g => fila(g, esc(g === "CARGA" ? (cargas.length > 1 ? "Carga general" : "Carga") : nombreGrupo(g)))).join("")}` +
    `</div>` +
    (`<div><b>Descansan después de trabajar</b><div class="cd-n">` +
      `<label>de <input type="number" id="dMin" min="1" max="30" value="${C.min}" ${ro}></label>`) +
    `<label>a <input type="number" id="dMax" min="1" max="30" value="${C.max}" ${ro}> días</label></div></div>` +
    `<button type="button" class="btn prim" id="bCalcDesc" ${ro}>Calcular descansos</button></div>`
  );
}

// Guarda lo que se cambie en los días y el rango, y vuelve a pintar.
function bindConfigDescansos() {
  const t = $("#cfgDesc");
  if (!t) return;
  const guardar = fn => {
    const C = cfgDescansos();
    fn(C);
    guardarCfgDescansos(C);
    render();
  };
  t.querySelectorAll("[data-dow]").forEach(
    b =>
      (b.onclick = () =>
        guardar(C => {
          const g = b.parentElement.dataset.gdesc,
            l = (C.prohibidos[g] = [...sinDescanso(g, C)]),
            n = +b.dataset.dow;
          if (l.includes(n)) l.splice(l.indexOf(n), 1);
          else l.push(n);
        }))
  );
  // el rango es libre; si el primero queda mayor que el segundo, el otro se mueve con él
  const dias = (e, falta) => Math.min(30, Math.max(1, Math.round(+e.target.value) || falta));
  $("#dMin").onchange = e =>
    guardar(C => {
      C.min = dias(e, DESC_DEF.min);
      C.max = Math.max(C.max, C.min);
    });
  $("#dMax").onchange = e =>
    guardar(C => {
      C.max = dias(e, DESC_DEF.max);
      C.min = Math.min(C.min, C.max);
    });
  $("#bCalcDesc").onclick = ponerDescansos;
}
