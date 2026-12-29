/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 46 · Contador de turnos del día
   ──────────────────────────────────────────────────────────────────────────
   El contador y el sorteo son la misma información: el contador agrupa las filas del sorteo por horario y pinta el
   número de personas en cada cuadrito de 15 min, con el mismo encabezado de horas. No guarda nada propio, así que se
   puede empezar por cualquiera de los dos y nunca se contradicen.
   - Un renglón por horario: turnos de vuelos (se escribe el horario y la cantidad) y puestos fijos (percnota, carga y
     terna: su cantidad viene de la Ficha). Lo que viene del día anterior va primero, como en el sorteo.
   - Total de personas · En vuelos · Falta o sobra contra lo que pide el manning, y la gráfica del día.
   - Los puestos fijos no cubren vuelos por sí solos; si en el sorteo tienen una posición encima, esa sí cuenta.
   - 15 min de cruce: quien termina un vuelo y empieza otro cubre las dos posiciones; no es un faltante (amarillo).
   - Horas grasa: percnota, carga y terna están ocupadas todo su turno; entran en el total del día y no suman grasa.
     Mientras falten posiciones por poner en el sorteo, la grasa es la estimada: gente que sobra contra el manning.
   Usa:  val(), piezas (capítulo 1), horasGrasa() (6), htmlPaso() (45), personasDelDia(), propuestaTurno(),
         tiemposReq() (29), TIPOS_FIJO (3).
   Deja: genteDia(), grasaDia(), txtGrasa(), hComa(), htmlPlanDia(), bindContador().
   ══════════════════════════════════════════════════════════════════════════ */

// Horas con coma y sin ceros de sobra: 35.250 → "35,25".
function hComa(n) {
  return n
    .toFixed(2)
    .replace(/\.?0+$/, "")
    .replace(".", ",");
}

// Gente contra manning, cuadrito por cuadrito.
//  need: lo que pide el manning · min: lo mínimo que alcanza (descuenta los cruces de 15 min y la tolerancia)
//  have: personas en turnos de vuelos + posiciones puestas sobre un puesto fijo · fijos: personas en puestos fijos
function genteDia(d) {
  const v = val(d),
    dia = diaDe(d),
    c = cfg(),
    cero = () => new Array(SC.NF).fill(0);
  const need = cero(),
    sale = cero(),
    entra = cero(),
    tol = cero(),
    pers = cero(),
    fijos = cero(),
    ojt = cero(),
    encima = cero(),
    activos = new Set();
  for (const x of APP.rec.vuelos[d] || []) {
    if (x.cancelado || x.excluido) continue;
    activos.add(x.id);
    const vent = [];
    (x.need || []).forEach((n, s) => {
      need[s] += n;
      if (n) vent.push(s);
    });
    for (const p of v.piezas[x.id] || []) {
      entra[p.ini]++;
      sale[p.fin]++;
    }
    const a = vent[0],
      b = vent[vent.length - 1];
    const k =
      c.tolActiva && vent.length && (b - a + 1) * 15 >= (+c.tolDesdeH || 0) * 60
        ? Math.max(0, Math.round((+c.tolMin || 0) / 15))
        : 0;
    for (const s of vent) if (s < a + k || s > b - k) tol[s]++;
  }
  dia.filas.forEach((f, r) => {
    const vf = v.filas[r];
    if (!vf) return;
    vf.celdas.forEach((q, s) => {
      if (f.fijo) {
        if (q.turno) {
          fijos[s]++;
          encima[s] += new Set((q.fids || []).filter(id => activos.has(id))).size;
        }
      } else if (vf.horario.ojt) {
        if (q.turno) ojt[s]++; // en capacitación: no cubre vuelos
      } else if (q.turno) pers[s]++;
      else if (q.pasa) encima[s]++; // se queda 15 min más con su vuelo
    });
  });
  const have = pers.map((n, s) => n + encima[s]),
    min = need.map((n, s) => Math.max(0, n - Math.min(sale[s], entra[s]) - tol[s]));
  const falta = min.map((n, s) => Math.max(0, n - have[s])),
    sobra = have.map((n, s) => Math.max(0, n - need[s]));
  const cruce = need.map((n, s) => Math.max(0, n - have[s] - falta[s]));
  const tramos = [];
  falta.forEach((n, s) => {
    if (!n) return;
    const u = tramos[tramos.length - 1];
    if (u && u.b === s && u.n === n) u.b++;
    else tramos.push({ a: s, b: s + 1, n });
  });
  return { need, min, have, pers, fijos, ojt, falta, sobra, cruce, tramos };
}

// Horas grasa del día, la misma cifra en el contador, el sorteo y el resumen.
function grasaDia(d, G = null) {
  const g = horasGrasa(d);
  if (!val(d).pendientes.length) return { h: g.grasa, pct: g.pct, total: g.total, est: false };
  const h = (G || genteDia(d)).sobra.reduce((a, b) => a + b, 0) / 4;
  return { h, pct: g.total ? (h / g.total) * 100 : 0, total: g.total, est: true };
}

// "35,25 h grasa, 21 %".
function txtGrasa(d, G = null) {
  const g = grasaDia(d, G);
  return g.total ? `${hComa(g.h)} h grasa${g.est ? " estimada" : ""}, ${g.pct.toFixed(0)} %` : "Sin horas grasa";
}

// Hora en que empieza un cuadrito (el 96, que es el final del día, es 00:00).
const hhFin = s => SC.hhmm((s * 15) % 1440);

// Los ratos en los que falta gente. Si son muchos, junta los seguidos y dice cuánta falta en el peor momento.
function txtTramos(t, max = 4) {
  let l = t;
  if (t.length > max) {
    l = [];
    for (const x of t) {
      const u = l[l.length - 1];
      if (u && u.b === x.a) {
        u.b = x.b;
        u.n = Math.max(u.n, x.n);
        u.j = 1;
      } else l.push({ ...x });
    }
  }
  return (
    l
      .slice(0, max)
      .map(x => `${x.j ? "hasta " : ""}${x.n} de ${hhFin(x.a)} a ${hhFin(x.b)}`)
      .join(" · ") + (l.length > max ? ` · y ${l.length - max} ratos más` : "")
  );
}

// Renglones del contador: las filas del sorteo agrupadas por horario y tipo.
function renglonesContador(d) {
  const v = val(d),
    dia = diaDe(d),
    g = new Map();
  dia.filas.forEach((f, r) => {
    const t = tiempos(f.horario || "");
    if (!t || !v.filas[r]) return;
    const h = SC.norm(f.horario).toUpperCase(),
      ant = esAnt(f),
      fj = f.fijo || null,
      tipo = TIPO_FILA(f);
    const nom = !fj ? "" : fj.tipo === "PERC" || fj.tipo === "OTRO" ? fj.etiqueta || TIPOS_FIJO[fj.tipo] : TIPOS_FIJO[fj.tipo];
    const k = [ant ? 1 : 0, tipo, nom, tiemposReq(h)].join("|");
    if (!g.has(k))
      g.set(k, { h, ant, fj, tipo, nom, n: 0, ini: t.ini, r, turno: v.filas[r].celdas.map(c => c.turno), en: 0, con: 0 });
    const x = g.get(k);
    x.n++;
    for (const c of v.filas[r].celdas)
      if (c.turno) {
        x.en++;
        if (c.codigos.length) x.con++;
      }
  });
  const orden = x => (x.ant ? (x.fj ? 0 : 1) : x.fj ? 3 : 2);
  return [...g.values()].sort((a, b) => orden(a) - orden(b) || (a.fj ? a.r - b.r : a.ini - b.ini));
}

// El contador: una fila por horario con las personas en cada cuadrito, y abajo el total, en vuelos y falta o sobra.
function htmlContador(d, G, ren) {
  const ro = soloLectura(),
    ds = diasDelMes(),
    i0 = ds.indexOf(d),
    ayer = i0 > 0 ? `del día ${+ds[i0 - 1]}` : "del mes anterior";
  const cel = (f, cls = "") => {
    let o = "";
    for (let s = 0; s < SC.NF; s++) {
      const [t, c = ""] = f(s);
      o += `<i class="${cls}${c ? " " + c : ""}">${t}</i>`;
    }
    return o;
  };
  const fila = (izq, cs, cls = "") => `<div class="ct-f ${cls}"><div class="izq">${izq}</div>${cs}</div>`;
  const eje =
    `<div class="eje"><div class="izq"><span class="ct-h">Turno</span><span>Personas</span></div>` +
    `${Array.from({ length: SC.NF }, (_, s) => `<div class="h num">${SC.hhmm(s * 15)}</div>`).join("")}</div>`;
  const filas = ren
    .map(x => {
      const cs = cel(s => (x.turno[s] ? [x.n, "p"] : [""]));
      if (x.fj || x.ant)
        return fila(
          `<b class="ct-h">${esc(x.h)}</b><b class="ct-n">${x.ant ? "" : x.n}</b><span class="ct-t">` +
            `${esc(x.nom || "Vuelos")}${x.ant ? `<small>${ayer}</small>` : ""}</span>`,
          cs,
          `fj f-${x.tipo}`
        );
      const gr = x.en && x.tipo !== "OJT" ? ` · ${Math.round(((x.en - x.con) / x.en) * 100)} % sin vuelos` : "",
        H = esc(x.h);
      return fila(
        ro
          ? `<b class="ct-h">${H}</b><b class="ct-n">${x.n}</b>`
          : `<input class="ct-h" value="${H}" data-tdh="${H}" aria-label="Horario" title="Cambia el horario de ${x.n === 1 ? "esta fila" : `estas ${x.n} filas`} del sorteo${gr}">
      <span class="ct-n">` +
              `<button class="btn claro mini" data-tdm="${H}" aria-label="Una persona menos en ${H}">−</button><b>${x.n}</b>` +
              `<button class="btn claro mini" data-tdp="${H}" aria-label="Una persona más en ${H}">+</button></span>`,
        cs,
        "vu"
      );
    })
    .join("");
  const hoy = ren.filter(x => !x.ant),
    nV = hoy.filter(x => !x.fj && x.tipo !== "OJT").reduce((n, x) => n + x.n, 0),
    nT = hoy.reduce((n, x) => n + x.n, 0);
  const nuevo = ro
    ? ""
    : fila(
        `<input class="ct-h" id="tdNuevoH" placeholder="01:00 A 12:00" aria-label="Horario del turno nuevo">` +
          `<input class="ct-c" type="number" min="1" max="60" value="1" id="tdNuevoN" aria-label="Personas del turno nuevo">` +
          `<button class="btn claro mini" id="tdAgregar">Crear turno</button>`,
        cel(() => [""]),
        "nuevo"
      );
  const difer = s => {
    const n = G.have[s] - G.need[s];
    if (!G.have[s] && !G.need[s]) return [""];
    return G.falta[s]
      ? [`−${G.need[s] - G.have[s]}`, "fa"]
      : G.cruce[s]
        ? [`−${G.cruce[s]}`, "mo"]
        : n
          ? [`+${n}`, "so"]
          : ["✓", "ok"];
  };
  return `<div class="ct ${hayNombresProg() ? "con-nombres" : ""}" id="contador">${eje}
    ${fila(
      "<b>Pide el manning</b>",
      cel(s => [G.need[s] || ""]),
      "tot pide"
    )}
    ${filas}${nuevo}
    <div class="ct-pie">${fila(
      `<b>Total de personas</b><span class="ct-d">${nT} en el día</span>`,
      cel(s => [G.fijos[s] + G.pers[s] + G.ojt[s] || ""]),
      "tot"
    )}
      ${fila(
        `<b>En vuelos</b><span class="ct-d">${nV} en el día</span>`,
        cel(s => [G.have[s] || ""])
      )}
      ${fila("<b>Falta o sobra</b>", cel(difer), "dif")}</div></div>`;
}

// Gráfica del día: cubierto, falta y sobra en cada cuadrito.
function htmlGraficaDia(G) {
  const mx = Math.max(1, ...G.need, ...G.have),
    u = 130 / mx;
  const barras = G.need
    .map((n, s) => {
      const h = G.have[s],
        t = [`${SC.hhmm(s * 15)}: pide ${n}`, `en vuelos ${h}`];
      if (G.falta[s]) t.push(`falta${G.falta[s] > 1 ? "n" : ""} ${G.falta[s]}`);
      if (G.cruce[s]) t.push(`${G.cruce[s]} por quien une dos vuelos`);
      if (G.sobra[s]) t.push(`sobra${G.sobra[s] > 1 ? "n" : ""} ${G.sobra[s]}`);
      return (
        `<i data-cds="${s}" title="${t.join(" · ")} · clic para ir a esta hora">` +
        `<em class="so" style="height:${G.sobra[s] * u}px"></em><em class="fa" style="height:${G.falta[s] * u}px"></em>` +
        `<em class="mo" style="height:${G.cruce[s] * u}px"></em><em class="cu" style="height:${Math.min(n, h) * u}px">` +
        `</em></i>`
      );
    })
    .join("");
  return (
    `<div class="cd-graf"><div class="cd-ley"><b>Todo el día</b><span><i class="cu"></i>cubierto</span><span>` +
    `<i class="fa"></i>falta gente</span><span><i class="mo"></i>una persona une dos vuelos</span><span>` +
    `<i class="so"></i>sobra gente</span></div>
    <div class="cd-barras">${barras}</div><div class="cd-eje">` +
    `${Array.from({ length: 12 }, (_, h) => `<span>${String(h * 2).padStart(2, "0")}:00</span>`).join("")}</div>` +
    `</div>`
  );
}

// Paso 2 del día: contador, gráfica, propuesta para lo que falta y personas del día.
function htmlPlanDia(d) {
  const v = val(d),
    G = genteDia(d),
    ren = renglonesContador(d),
    ro = soloLectura(),
    nP = v.pendientes.length;
  const hoy = ren.filter(x => !x.ant),
    n = hoy.reduce((a, x) => a + x.n, 0),
    pide = G.need.some(x => x),
    t = G.tramos;
  const dSem = DSEM_L[dowISO(fechaISO(APP.rec.mes, d))].toLowerCase(),
    g = grasaDia(d, G);
  const tipos = [
    ["VUELO", "de vuelos"],
    ["CARGA", "de carga"],
    ["PERC", "percnota"],
    ["TERNA", "terna"],
    ["OTRO", "de otros puestos"],
    ["OJT", "en OJT"]
  ]
    .map(([k, x]) => [hoy.filter(y => y.tipo === k).reduce((a, y) => a + y.n, 0), x])
    .filter(([a]) => a)
    .map(([a, x]) => `${a} ${a > 1 && (x === "percnota" || x === "terna") ? x + "s" : x}`);
  const lista = tipos.length > 1 ? tipos.slice(0, -1).join(", ") + " y " + tipos[tipos.length - 1] : tipos[0];
  const res =
    `${!pide ? "Sin vuelos que cubrir" : t.length ? (hoy.length || ren.length ? `<span class="paso-mal">Falta gente: ${txtTramos(t)}</span>` : `<span class="paso-mal">Todavía no hay turnos</span>`) : `<span class="paso-ok">✓ Alcanza la gente todo el día</span>`}
    ${nP ? `<span>${nP} ${nP === 1 ? "posición" : "posiciones"} por ubicar en el sorteo</span>` : ""}` +
    `<span class="cerrado">${n} ${n === 1 ? "persona" : "personas"} · ${txtGrasa(d, G)}</span>`;
  const pr = ro ? null : propuestaTurno(d),
    PG = personasDelDia(d);
  return htmlPaso(
    2,
    "Contador de turnos",
    res,
    nP || t.length,
    `<div class="plan-dia" id="planDia">
    <div class="ct-res"><span><b>${n}` +
      `</b> ${n === 1 ? "persona" : "personas"}${lista && tipos.length > 1 ? `: ${lista}` : ""}</span><span><b>` +
      `${hComa(g.total)} h</b> en turno</span>` +
      `<span title="${g.est ? "Estimada con la gente que sobra contra el manning; será la real cuando todas las posiciones estén en el sorteo" : "Tiempo de turno sin vuelos. Percnota, carga y terna cuentan como ocupadas todo su turno"}">` +
      `<b class="${g.pct > 40 ? "cd-mal" : ""}">` +
      `${hComa(g.h)} h</b> grasa${g.est ? " estimada" : ""}, <b class="${g.pct > 40 ? "cd-mal" : ""}">` +
      `${g.pct.toFixed(0)} %</b></span>` +
      `</div>
    ${htmlGraficaDia(G)}
    ${htmlContador(d, G, ren)}
    ${
      pr
        ? `<div class="pl-prop"><span>Para ${esc(pr.vuelos.join(", "))} puedes agregar 1 persona de <b>${esc(pr.horario)}` +
          `</b>${pr.quedan ? `; después quedan ${pr.quedan} posiciones por ubicar` : ""}.</span>
      <span class="pl-prop-b"><button class="btn claro" id="plAceptar">Agregar ${esc(pr.horario)}</button>` +
          `<button class="btn claro" id="plLoCreo" data-h="${esc(pr.horario)}">Lo creo yo</button></span></div>`
        : ""
    }
    ${PG}
    ${
      ro
        ? ""
        : `<div class="pl-acc">` +
          `<button class="btn claro" id="plProponer" ${nP ? "" : "disabled"} title="${nP ? "La app decide cuántas personas y en qué horarios. Si ya tienes turnos, pregunta antes de cambiarlos" : "Todas las posiciones ya tienen turno"}">Proponer plan desde el manning</button>
      <button class="btn claro" id="plCopiar" title="Arma este día desde el ${esc(dSem)} de la semana anterior (reemplaza los turnos de hoy)">Copiar del ${esc(dSem)} anterior</button>
      <button class="btn claro" id="plBlanco" title="Vacía los turnos de vuelos de hoy (las percnotas y la carga vuelven solas)">Empezar en blanco</button>` +
          `</div>`
    }
  </div>`
  );
}

// El contador y el sorteo muestran siempre la misma hora: al mover uno se mueve el otro. El que sigue no responde a ese
// movimiento (si respondiera, frenaría al que guía cuando se desplaza solo hasta un vuelo).
const SIGUE = new WeakMap();

document.addEventListener(
  "scroll",
  e => {
    const a = e.target;
    if (!a || (a.id !== "contador" && a.id !== "tablero")) return;
    if (a.id === "contador") APP.ctY = { d: APP.dia, y: a.scrollTop };
    if (SIGUE.has(a) && Math.abs(SIGUE.get(a) - a.scrollLeft) <= 1) {
      SIGUE.delete(a);
      return;
    }
    const b = document.getElementById(a.id === "contador" ? "tablero" : "contador");
    if (b && Math.abs(b.scrollLeft - a.scrollLeft) > 1) {
      b.scrollLeft = a.scrollLeft;
      SIGUE.set(b, b.scrollLeft);
    }
  },
  true
);

// Deja el contador en la misma hora del sorteo y conecta la casilla del turno nuevo.
function bindContador(d) {
  const c = $("#contador");
  if (!c) return;
  if (APP.scroll) c.scrollLeft = APP.scroll.x;
  if (APP.ctY && APP.ctY.d === d) c.scrollTop = APP.ctY.y;
  // al abrir el paso, el contador toma la hora en la que está el sorteo
  c.closest("details").addEventListener("toggle", () => {
    const t = $("#tablero");
    if (t) c.scrollLeft = t.scrollLeft;
  });
  const n = $("#tdNuevoN"),
    h = $("#tdNuevoH");
  [n, h].forEach(i => {
    if (i)
      i.onkeydown = e => {
        if (e.key === "Enter") {
          e.preventDefault();
          $("#tdAgregar").click();
        }
      };
  });
}
