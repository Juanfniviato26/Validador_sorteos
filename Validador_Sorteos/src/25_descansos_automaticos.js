/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 25 · Descansos automáticos
   ──────────────────────────────────────────────────────────────────────────
   Pone los D del mes en la Programación, persona por persona, siguiendo el ciclo de su grupo:
     PERCNOTA 4 días trabajados y 2 de descanso; el resto 6 trabajados y 1 de descanso (configurable por grupo).
   Reglas (todas en Restricciones → Descansos automáticos, por base o grupo):
   - Punto de partida: el último D (o vacaciones) de la semana anterior al día 1. Quien no tiene, descansa el día 1.
   - Las vacaciones reinician el conteo. La incapacidad y las otras novedades no cuentan ni como descanso ni como
     trabajo, y la persona sale marcada para revisarla a mano.
   - Días en que un grupo no descansa (por ejemplo agente de vuelo ni miércoles ni domingo).
   - Personas con "No trabajar" ciertos días (pestaña Restricciones): esos días son su descanso fijo.
   - Cuántos pueden descansar el mismo día: personas del grupo disponibles − lo que pide la Cobertura ese día.
   - Si el día que le toca no se puede: primero adelantar (con al menos 5 días trabajados), si no, correr hasta el
     día 7 u 8. Si nada se puede, se escoge lo menos malo y el D sale en amarillo con el motivo.
   - El botón "Poner descansos" reparte los de ciclo de un día (6x1) de todas las personas a la vez, con HiGHS: escoge los
     días en que menos falta gente contra el sorteo y nunca usa un día prohibido. La percnota va con su ciclo.
   - Solo se escribe en casillas vacías. Los D que pone la herramienta llevan dAuto; los escritos a mano se respetan.
   - Si escribes un D a mano a alguien que tiene D automáticos, toda su fila se recalcula desde tus D.
   Usa:  Programación (14), Cobertura (21), Restricciones (22).
   Deja: ponerDescansos(), cfgDescansos(), recalcularFilasPendientes(), htmlConfigDescansos().
   ══════════════════════════════════════════════════════════════════════════ */

const DESC_DEF = {
  ciclos: { PERCNOTA: { trab: 4, desc: 2 }, OTROS: { trab: 6, desc: 1 } },
  prohibidos: { "AGENTE DE VUELO": [3, 0], CARGA: [3, 4] }, // dowISO: 0 domingo … 6 sábado
  minAdelantar: 5,
  maxSeguidos: 8
};

// Configuración de descansos de la base o grupo abierto (con lo que falte de la predeterminada)
function cfgDescansos(U = unidad()) {
  APP.reglas.descansos ||= {};
  const g = APP.reglas.descansos[U] || {};
  return {
    ciclos: Object.assign(clon(DESC_DEF.ciclos), g.ciclos || {}),
    prohibidos: g.prohibidos ? clon(g.prohibidos) : clon(DESC_DEF.prohibidos),
    minAdelantar: g.minAdelantar ?? DESC_DEF.minAdelantar,
    maxSeguidos: g.maxSeguidos ?? DESC_DEF.maxSeguidos
  };
}

// Guarda la configuración de descansos de la base o grupo.
function guardarCfgDescansos(c, U = unidad()) {
  APP.reglas.descansos ||= {};
  APP.reglas.descansos[U] = c;
  guardarReglas();
}

const cicloDe = (p, C) => (esPercP(p) ? C.ciclos.PERCNOTA : C.ciclos[grupoCob(p)] || C.ciclos.OTROS);
const prohibido = (p, iso, C) => (C.prohibidos[grupoCob(p)] || []).includes(dowISO(iso));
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
  return !!(c && c.dAuto);
};

// ¿Tiene esta persona descansos puestos por la herramienta?
const tieneDAuto = pid => Object.values((progRec().celdas || {})[pid] || {}).some(c => c && c.dAuto);

// De los días posibles, el primero que cumple todo; si ninguno, el menos malo, con su motivo.
function escogerDiaDescanso(mes, grupo, valido, cands) {
  let c = cands.find(j => valido(j)),
    motivo = null;
  if (c === undefined) {
    c = cands.find(j => valido(j, true));
    motivo =
      c !== undefined
        ? `Descanso con más personas del grupo descansando de las que permite la cobertura del ${+mes[c].slice(8)}.`
        : null;
  }
  if (c === undefined) {
    c = cands.find(j => valido(j, true, true));
    motivo = c !== undefined ? `Descanso en un día en que el grupo ${NOMBRE_GRUPO[grupo] || grupo} no debería descansar.` : null;
  }
  return { c, motivo };
}

// Recorre el mes de una persona y le pone sus descansos.
function descansosDePersona({ C, cols, mes, cupo, fijo, avisos, revisar, poner, p }) {
  const ci = cicloDe(p, C),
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
  const valido = (i, ignorarCupo, ignorarDia) => {
    // ¿se puede empezar un bloque de descanso el día mes[i]?
    for (let j = 0; j < ci.desc; j++) {
      const iso = mes[i + j];
      if (!iso) return j > 0; // el bloque puede seguir el mes siguiente
      if (claseDesc(p.id, iso) !== "VACIO") return false;
      if (!ignorarDia && prohibido(p, iso, C)) return false;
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
  const minAd = Math.min(C.minAdelantar, ci.trab - 1); // percnota (4 trabajados) puede adelantar con 3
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
    for (let j = i; j < mes.length && k + (j - i) <= C.maxSeguidos - 1; j++) {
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
    for (let j = i + 1; j < mes.length && k + (j - i) <= C.maxSeguidos - 1; j++) cands.push(j);
    let { c, motivo } = escogerDiaDescanso(mes, grupo, valido, cands);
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
    descansosDePersona({ C, cols, mes, cupo, fijo, avisos, revisar, poner, p });
  }
  return { puestos, avisos, revisar };
}

/* ---------------- repartir los descansos de todos a la vez ----------------
   Variables: r[p,i] = la persona p descansa el día i (solo casillas vacías y días permitidos de su grupo).
   Cada persona: un descanso por cada ciclo (6 trabajados y 1 libre). Correrlo un día (7 trabajados) cuesta mucho, y pasar del
     máximo, muchísimo más; no se ponen dos descansos con menos de 5 días trabajados en medio.
   Cada día y grupo: el primer descanso cuesta poco y cada uno más cuesta más; los que dejan gente faltando contra el
     sorteo cuestan 100, 200, 300… Así lo que falte queda repartido y no en un solo día. */

// Los grupos en que cuenta una persona para repartir: el suyo, cada carga que hace y el total (sin supervisores).
const gruposReparto = p => {
  const g = grupoCob(p);
  return [g, ...cargasDe(p).map(c => `CARGA|${c}`), ...(g === "SUPERVISOR" ? [] : ["TOTAL"])];
};

// ¿Puede trabajar ese día? (ni descansa, ni tiene novedad, ni está en curso)
const puedeTrabajar = (p, iso) => ["VACIO", "TRABAJO"].includes(claseDesc(p.id, iso)) && infoCelda(p.id, iso).tipo !== "curso";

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
      if (q.tipo !== "PERCNOTA") suma("TOTAL", iso);
    }
  }
  return o;
}

// Las casillas de una persona, en orden, desde su último descanso de la semana anterior: "D", "V" (vacía) o "T" (trabaja).
// La incapacidad y las otras novedades no cuentan. Sin datos de la semana anterior, empieza el día 1.
function filaParaDescansos(p, cols) {
  let l = [];
  for (const iso of cols) {
    const c = claseDesc(p.id, iso);
    if (c === "NEUTRO") continue;
    if (!enMes(iso)) {
      if (c === "TRABAJO") l.push({ iso, c: "T" });
      else l = [];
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
    const fila = filaParaDescansos(p, cols),
      trab = cicloDe(p, C).trab,
      cerca = Math.min(C.minAdelantar, trab - 1) + 1;
    for (const x of fila) {
      if (x.c !== "V" || prohibido(p, x.iso, C)) continue;
      x.n = `r${pi}_${mes.indexOf(x.iso)}`;
      X.push({ n: x.n, p, iso: x.iso });
      bin.push(x.n);
      obj.push(`+ 1 ${x.n}`);
      for (const g of gruposReparto(p)) (porDia[`${g}#${x.iso}`] ||= []).push(x.n);
    }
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
    exigir(trab + 1, 5000);
    exigir(Math.max(trab + 2, C.maxSeguidos), 50000);
    for (let i = 0; i + 1 < fila.length; i++) {
      const l = fila.slice(i, i + cerca).filter(x => x.n);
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
        obj.push(`+ ${(queda < 0 ? 20 - 100 * queda : 20 * Math.max(0, 1 - queda / (hay || 1))).toFixed(2)} ${n}`);
        return n;
      });
    st.push(`${suma(l)} ${y.map(n => `- ${n}`).join(" ")} = 0`);
    nd++;
  }
  const lp = `Minimize\n obj: ${obj.join("\n ")}\nSubject To\n${st.map((x, i) => ` c${i}: ${x}`).join("\n")}\nBounds\n${cotas.join("\n")}\nBinary\n ${bin.join("\n ")}\nEnd\n`;
  return { lp, X };
}

// Anota por qué un descanso quedó corrido y a quién no se le encontró día.
function avisosDeReparto(lista) {
  const C = cfgDescansos(),
    av = (progRec().avisosDesc ||= {}),
    out = [];
  const avisa = (p, iso, motivo) => {
    av[`${p.id}|${iso}`] = motivo;
    out.push({ pid: p.id, iso, motivo });
  };
  for (const p of lista) {
    const trab = cicloDe(p, C).trab;
    let k = 0,
      dicho = false;
    for (const x of filaParaDescansos(p, columnasProg())) {
      if (x.c === "D") {
        if (k > trab && esDAuto(p.id, x.iso)) avisa(p, x.iso, `Descansa después de ${k} días seguidos: antes no se podía.`);
        k = 0;
        dicho = false;
        continue;
      }
      k++;
      if (k >= C.maxSeguidos && enMes(x.iso) && !dicho) {
        dicho = true;
        out.push({ pid: p.id, iso: x.iso, motivo: `Llega a ${k} días seguidos: no se encontró un día para su descanso.` });
      }
    }
  }
  return out;
}

// Cómo queda cada día del mes, sin percnota ni supervisores: turnos, cuántos descansan, cuántos quedan y cuántos faltan.
// Las personas sin grupo (TODO) cubren lo que falte en cualquier grupo.
function cuadroDescansos(mes) {
  const pide = pedidoPorDia(mes),
    ps = activas().filter(p => !tiposDe(p).includes("NO OPERATIVO") && !esPercP(p) && grupoCob(p) !== "SUPERVISOR");
  return mes.map(iso => {
    const de = g => ps.filter(p => grupoCob(p) === g && puedeTrabajar(p, iso)).length,
      falta = ["AGENTE DE VUELO", "CARGA", "TERNA"].reduce((n, g) => n + Math.max(0, (pide[`${g}#${iso}`] || 0) - de(g)), 0);
    return {
      iso,
      turnos: pide[`TOTAL#${iso}`] || 0,
      descansan: ps.filter(p => claseDesc(p.id, iso) === "D").length,
      quedan: ps.filter(p => puedeTrabajar(p, iso)).length,
      faltan: Math.max(0, falta - de("TODO"))
    };
  });
}

// Calcula los descansos del mes sin cambiar nada todavía. Devuelve { prog, avisos, revisar, puestos, cuadro }.
async function proponerDescansos(segundos = 20) {
  const R = APP.rec,
    real = progRec(),
    copia = clon(real),
    C = cfgDescansos(),
    mes = columnasProg().filter(enMes);
  // hace algo sobre la copia y deja la programación de la pantalla como estaba
  const enCopia = fn => {
    R.prog = copia;
    cacheVal = {};
    try {
      return fn();
    } finally {
      R.prog = real;
      cacheVal = {};
    }
  };
  const quien = activas().filter(p => !tiposDe(p).includes("NO OPERATIVO")),
    aparte = quien.filter(p => esPercP(p) || cicloDe(p, C).desc > 1), // percnota y ciclos de dos días o más: uno por uno
    juntos = quien.filter(p => !aparte.includes(p));
  const uno = enCopia(() => {
    limpiarDAuto(quien, mes);
    // el día fijo de una persona ("No trabajar") es su descanso
    for (const p of juntos)
      for (const iso of mes)
        if (claseDesc(p.id, iso) === "VACIO" && restriccionesDe(p.id, iso).some(r => r.tipo === "noTrabaja"))
          ponerCelda(p.id, iso, { t: "D", dAuto: true, nota: (celda(p.id, iso) || {}).nota });
    return { r: calcularDescansos(aparte.map(p => p.id)), M: modeloDescansos(juntos, mes) };
  });
  const M = uno.M,
    r = M.X.length ? await resolverHighs(M.lp, segundos, false, 0.005) : { ok: true, sol: {} };
  if (!r.ok || (M.X.length && !Object.keys(r.sol).length && !/optimal/i.test(String(r.estado))))
    throw new Error(r.error || "sin solución");
  if (APP.rec !== R || R.prog !== real) throw new Error("la programación cambió mientras se calculaba");
  return enCopia(() => {
    for (const x of M.X)
      if (r.sol[x.n]) ponerCelda(x.p.id, x.iso, { t: "D", dAuto: true, nota: (celda(x.p.id, x.iso) || {}).nota });
    const avisos = [...uno.r.avisos, ...avisosDeReparto(juntos)];
    return {
      prog: copia,
      avisos,
      revisar: [...uno.r.revisar, ...juntos.filter(p => mes.some(i => claseDesc(p.id, i) === "NEUTRO")).map(p => p.id)],
      puestos: quien.reduce((n, p) => n + mes.filter(i => esDAuto(p.id, i)).length, 0),
      cuadro: cuadroDescansos(mes)
    };
  });
}

// El cuadro de la propuesta: un renglón por día, con lo que falta en rojo.
function htmlCuadroDescansos(l) {
  const con = l.filter(x => x.faltan),
    peor = Math.max(0, ...l.map(x => x.faltan));
  const dice = con.length
    ? `Faltan personas en <b>${cuantos(con.length, "día", "días")}` +
      `</b>; en el peor ${peor === 1 ? "falta" : "faltan"} <b>${peor}</b>.`
    : "Con estos descansos alcanza la gente todos los días.";
  return (
    `<p>${dice}</p><div class="desliza" style="max-height:42vh"><table class="t-reglas t-cuadro-d"><thead><tr>` +
    `<th>Día</th><th>Turnos</th>` +
    (`<th>Descansan</th><th>Quedan para trabajar</th><th>Resultado</th></tr></thead><tbody>` +
      `${l
        .map(
          x =>
            `<tr><td>${esc(diaLargo(x.iso))}</td><td>${x.turnos}</td><td>${x.descansan}</td><td>${x.quedan}</td>` +
            (`<td class="${x.faltan ? "falta" : ""}">` +
              `${x.faltan ? (x.faltan === 1 ? "Falta 1" : `Faltan ${x.faltan}`) : "Alcanza"}</td></tr>`)
        )
        .join("")}` +
      `</tbody></table></div>`) +
    `<p class="nota">Sin percnotas ni supervisores. "Quedan para trabajar" no cuenta descansos, novedades ni cursos.</p>`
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

// Botón de la Programación: calcula los descansos de todo el mes, muestra cómo queda cada día y los pone si se acepta.
async function ponerDescansos() {
  if (soloLectura()) return;
  const r0 = await dialogo(
    "Poner descansos automáticamente",
    `<p>Se reparten los D del mes en las casillas vacías, en los días en que menos falta gente. Los D que ya escribiste a mano se respetan; los que había puesto la herramienta se vuelven a calcular.</p>
    <p class="nota">Los días en que nadie descansa se marcan en Restricciones → Descansos automáticos. Antes de poner nada verás cómo queda cada día.</p>`,
    [{ t: "Cancelar" }, { t: "Calcular", prim: true }]
  );
  if (r0 !== 1) return;
  toast("Calculando los descansos…");
  let res;
  try {
    res = await proponerDescansos();
  } catch (e) {
    console.error(e);
    toast(`No se pudieron calcular los descansos (${e.message}). No se cambió nada.`);
    return;
  }
  const antes = progRec(),
    r1 = await dialogo(
      "Así quedarían los descansos",
      `<p>${res.puestos} descanso(s) en el mes. Todavía no se ha cambiado nada.</p>` +
        `${htmlCuadroDescansos(res.cuadro)}${htmlAvisosDescansos(res)}`,
      [{ t: "Cancelar" }, { t: "Poner estos descansos", prim: true }]
    );
  if (r1 !== 1 || progRec() !== antes) return;
  cambioProg(() => {
    const pr = progRec();
    pr.celdas = res.prog.celdas;
    pr.avisosDesc = res.prog.avisosDesc;
  });
  toast(`${res.puestos} descansos puestos. Puedes usar Deshacer.`);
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

/* ---------------- configuración (pestaña Restricciones) ---------------- */
const DIAS_DESC = [
  ["L", 1],
  ["M", 2],
  ["X", 3],
  ["J", 4],
  ["V", 5],
  ["S", 6],
  ["D", 0]
];

// Restricciones → Descansos automáticos: ciclo y días sin descanso de cada grupo.
function htmlConfigDescansos() {
  const C = cfgDescansos();
  const grupos = GRUPOS_COB.filter(g => g !== "SUPERVISOR");
  const deTodos = grupos.filter(g => g !== "PERCNOTA"),
    casillas = marcado =>
      DIAS_DESC.map(
        ([l, n]) =>
          `<label title="${DSEM_L[n]}"><input type="checkbox" data-dow="${n}" ${marcado(n) ? "checked" : ""}>${l}</label>`
      ).join("");
  const todos =
    `<tr id="descTodos"><td><b>Todos menos percnota</b></td>` +
    `<td colspan="2">Marca aquí los días en que nadie descansa</td>` +
    `<td class="dias-desc">${casillas(n => deTodos.every(g => (C.prohibidos[g] || []).includes(n)))}</td></tr>`;
  const filas = grupos
    .map(g => {
      const ci = g === "PERCNOTA" ? C.ciclos.PERCNOTA : C.ciclos[g] || C.ciclos.OTROS;
      return (
        `<tr data-gdesc="${g}"><td><b>${esc(NOMBRE_GRUPO[g] || g)}</b></td>
      <td>` +
        `<input type="number" min="1" max="12" data-k="trab" value="${ci.trab}" style="width:52px"> trabajados</td>
      <td>` +
        `<input type="number" min="1" max="4" data-k="desc" value="${ci.desc}" style="width:52px"> de descanso</td>
      <td class="dias-desc">` +
        `${casillas(n => (C.prohibidos[g] || []).includes(n))}` +
        `</td></tr>`
      );
    })
    .join("");
  return (
    `<div class="panel">` +
    `<h3>Descansos automáticos <span>reglas para el botón "Poner descansos" de la Programación</span></h3>
    <div class="desliza" style="max-height:none"><table class="t-reglas t-desc"><thead><tr><th>Grupo</th>` +
    (`<th>Ciclo</th><th></th><th>Días en que NO descansa</th></tr></thead><tbody id="tDesc">${todos}${filas}</tbody>` +
      `</table>`) +
    `</div>
    <div class="tr-filtros">` +
    `<label>Adelantar solo con al menos <input type="number" id="dMin" min="1" max="10" value="${C.minAdelantar}" style="width:52px"> días trabajados</label>
      <label>Correr hasta el día <input type="number" id="dMax" min="6" max="12" value="${C.maxSeguidos}" style="width:52px"> seguido como máximo</label>` +
    `</div>
    <p class="nota" style="padding:0 12px 10px">Los descansos se reparten entre los días permitidos según los turnos del sorteo, para que falte la menor cantidad de gente en cada día. Un día fijo de una persona (por ejemplo, descansa todos los martes) se pone abajo con "No trabajar" en sus restricciones. Las vacaciones reinician el conteo; la incapacidad se revisa a mano.</p>` +
    `</div>`
  );
}

// Guarda lo que se cambie en la configuración de descansos.
function bindConfigDescansos() {
  const t = $("#tDesc");
  if (!t) return;
  const leer = () => {
    const C = cfgDescansos();
    t.querySelectorAll("tr[data-gdesc]").forEach(tr => {
      const g = tr.dataset.gdesc;
      const ci = {
        trab: Math.max(1, +tr.querySelector('[data-k="trab"]').value || 6),
        desc: Math.max(1, +tr.querySelector('[data-k="desc"]').value || 1)
      };
      if (g === "PERCNOTA") C.ciclos.PERCNOTA = ci;
      else C.ciclos[g] = ci;
      if (g === "TODO") C.ciclos.OTROS = ci;
      C.prohibidos[g] = [...tr.querySelectorAll("[data-dow]:checked")].map(x => +x.dataset.dow);
    });
    C.prohibidos.SUPERVISOR = [...t.querySelectorAll("#descTodos [data-dow]:checked")].map(x => +x.dataset.dow);
    C.minAdelantar = Math.max(1, +$("#dMin").value || 5);
    C.maxSeguidos = Math.max(6, +$("#dMax").value || 8);
    guardarCfgDescansos(C);
    toast("Reglas de descansos guardadas.");
  };
  const todos = [...t.querySelectorAll("#descTodos [data-dow]")],
    deGrupos = n => [...t.querySelectorAll(`tr[data-gdesc]:not([data-gdesc="PERCNOTA"]) [data-dow="${n}"]`)];
  t.addEventListener("change", e => {
    // la fila de todos marca o quita ese día en cada grupo; y se marca sola cuando todos lo tienen
    if (e.target.closest("#descTodos")) deGrupos(e.target.dataset.dow).forEach(x => (x.checked = e.target.checked));
    todos.forEach(x => (x.checked = deGrupos(x.dataset.dow).every(y => y.checked)));
    leer();
  });
  $("#dMin").onchange = leer;
  $("#dMax").onchange = leer;
}
