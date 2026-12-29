/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 47 · Ubicar vuelos: en mis turnos, los de la app o comparar
   ──────────────────────────────────────────────────────────────────────────
   Lo que hace el botón "Ubicar vuelos automáticamente". Tres opciones:
   - En mis turnos: reparte lo que falta en los turnos que ya están escritos (en el contador o en el sorteo). No crea
     turnos, no cambia horarios y no mueve lo que ya está puesto. Un vuelo puede terminar hasta 15 min después del
     final del turno; antes de la entrada, no. Lo que no cabe queda por asignar.
   - Que proponga la app: la ubicación automática del capítulo 19 decide personas y horarios.
   - Comparar las dos: calcula ambas en copias del día y las muestra lado a lado. El sorteo cambia solo al escoger.
   Es una ayuda: el sorteo se puede hacer entero a mano, y seguir a mano después de cualquiera de las tres.

   Cómo reparte "En mis turnos": los turnos con el mismo horario son un grupo de n personas. Para cada grupo hay una red
   de tiempo (personas libres en cada cuadrito); tomar una posición saca a una persona de los libres hasta que termina.
   Se maximiza cuántas posiciones quedan cubiertas (y, entre iguales, los vuelos completos, los que no pasan del
   final y las primeras posiciones del vuelo). HiGHS lo resuelve exacto en menos de un segundo; si no abre, se usa un reparto sencillo.
   Usa:  ubicarVuelosDia(), llenarFijos(), piezasAuto(), compatibles(), turnosCfg() (19), resolverHighs() (17),
         conservarPersonas() (8), sincronizarAnterior() (2), dialogo() (4), horasGrasa() (6), hComa() (46).
   Deja: conDia(), ubicarEnMisTurnos(), resumenPropuesta(), ubicarVuelosAuto().
   ══════════════════════════════════════════════════════════════════════════ */

// Hace algo como si el día d fuera "dia" (una copia) y deja todo como estaba. fn no puede ser asíncrona.
function conDia(d, dia, fn) {
  const real = APP.rec.dias[d];
  if (real === dia) return fn();
  APP.rec.dias[d] = dia;
  cacheVal = {};
  try {
    return fn();
  } finally {
    APP.rec.dias[d] = real;
    cacheVal = {};
  }
}

const MOTIVO_SIN = { nadie: "a esa hora ya no hay nadie libre", turno: "ningún turno tuyo cubre esa hora" };
// turno de vuelos escrito en este día
const esMio = f => !f.fijo && !esAnt(f) && !SC.esOjt(f.horario) && !!tiempos(f.horario || "");
const misTurnos = dia => dia.filas.filter(esMio);

/* ---------------- en mis turnos ---------------- */
// Los grupos de turnos iguales y las posiciones que le caben a cada uno. Una fila que ya tiene vuelos o textos es su
// propio grupo.
function gruposDeTurnos(d, dia, ps) {
  const v = val(d),
    porId = Object.fromEntries(vuelosDia(d).map(x => [x.id, x])),
    G = new Map();
  for (const f of dia.filas) {
    if (f.fijo || !SC.norm(f.horario || "") || SC.esOjt(f.horario)) continue;
    const h = SC.leerHorario(f.horario, esAnt(f), cfg());
    if (!h.valido || !h.segs.length) continue;
    const ya = (f.asig || [])
      .map(a => {
        const p = (v.piezas[a.fid] || []).find(x => x.k === a.k);
        return p && { fid: a.fid, ini: p.ini, fin: p.fin, pos: Math.max(0, ...((porId[a.fid] || {}).need || [0])) };
      })
      .filter(Boolean);
    const txt = Object.keys(f.texto || {})
      .filter(s => SC.norm(f.texto[s]))
      .map(Number);
    const clave =
      ya.length || txt.length ? f.id : [esAnt(f) ? "A" : "", f.horAuto ? "auto" : "", JSON.stringify(h.segs)].join("|");
    if (!G.has(clave)) {
      // en un horario que calcula la app (sin escribir), pasarse 15 min lo alargaría: ahí la posición debe caber completa
      const cabe = p => {
        const sl = v.piezas[p.fid].find(x => x.k === p.k).slots;
        return f.horAuto ? sl.every(s => SC.enTurno(h, s)) : SC.cabeTurno(h, sl);
      };
      G.set(clave, {
        filas: [],
        h,
        P: ps.filter(p => cabe(p) && ya.every(q => compatibles(q, p)) && !txt.some(s => s >= p.ini && s <= p.fin))
      });
    }
    G.get(clave).filas.push(f);
  }
  return [...G.values()];
}

const pasaDelFinal = (h, p) => !SC.enTurno(h, p.fin);

// El modelo: y = el grupo k toma la posición i · c = la misma persona pasa de a a b cruzándose 15 min · l = libres en cada
// cuadrito
function modeloMisTurnos(G, ps) {
  const obj = [],
    st = [],
    bin = [],
    cub = {};
  G.forEach((g, k) => {
    const en = {},
      sal = {},
      T = Array.from({ length: SC.NF + 1 }, () => []);
    g.C = [];
    for (const a of g.P)
      for (const b of g.P)
        if (a.fin === b.ini && a.ini < b.ini && b.fin > a.fin && compatibles(a, b)) {
          const n = `c_${k}_${a.i}_${b.i}`;
          g.C.push([a, b, n]);
          bin.push(n);
          (sal[a.i] ||= []).push(n);
          (en[b.i] ||= []).push(n);
        }
    const suma = l => l.map(n => "+ " + n).join(" ");
    for (const p of g.P) {
      const y = `y_${k}_${p.i}`;
      bin.push(y);
      (cub[p.i] ||= []).push(y);
      obj.push(`+ ${(pasaDelFinal(g.h, p) ? 990 : 1000) - Math.min(p.orden, 8)} ${y}`); // si falta gente, primero Puerta y Rampa
      if (sal[p.i]) st.push(`${suma(sal[p.i])} - ${y} <= 0`);
      if (en[p.i]) st.push(`${suma(en[p.i])} - ${y} <= 0`);
      T[p.ini].push(`- ${y}`, ...(en[p.i] || []).map(n => "+ " + n));
      T[p.fin + 1].push(`+ ${y}`, ...(sal[p.i] || []).map(n => "- " + n));
    }
    for (let t = 0; t <= SC.NF; t++)
      st.push(`${t ? `+ l_${k}_${t - 1} ` : ""}${T[t].join(" ")} - l_${k}_${t} = ${t ? 0 : -g.filas.length}`);
  });
  for (const l of Object.values(cub)) st.push(`${l.map(y => "+ " + y).join(" ")} <= 1`);
  const V = {};
  ps.forEach(p => (V[p.fid] ||= []).push(p.i));
  Object.values(V).forEach((l, n) => {
    if (!l.every(i => cub[i])) return;
    bin.push(`z_${n}`);
    obj.push(`+ 40 z_${n}`);
    l.forEach(i => st.push(`z_${n} ${cub[i].map(y => "- " + y).join(" ")} <= 0`));
  });
  return obj.length
    ? `Maximize\n obj: ${obj.join("\n ")}\nSubject To\n${st.map((x, i) => ` r${i}: ${x}`).join("\n")}\nBinary\n ${bin.join("\n ")}\nEnd\n`
    : null;
}

// Reparte en el día "dia" lo que falta. Devuelve { total, puestas, fijos, sin: [{ fid, k, ini, fin, motivo }] }.
async function ubicarEnMisTurnos(d, segundos = 15, dia = diaDe(d, APP.rec.dias)) {
  const { todas, fijos, ps, G } = conDia(d, dia, () => {
    const todas = piezasAuto(d);
    if (!todas.length || !misTurnos(dia).length) return { todas, fijos: {}, ps: [], G: [] };
    const { resto, cuenta } = llenarFijos(d, todas);
    cacheVal = {};
    const porId = Object.fromEntries(vuelosDia(d).map(x => [x.id, x]));
    const ps = resto.map((p, i) =>
      Object.assign({}, p, { i, orden: p.k + (/^[PR]$/.test(inicialPos(porId[p.fid], p.k)) ? 0 : 4) })
    ); // orden: Puerta y Rampa van primero
    return { todas, fijos: cuenta, ps, G: gruposDeTurnos(d, dia, ps).filter(g => g.P.length) };
  });
  const lp = modeloMisTurnos(G, ps),
    listas = []; // listas: [fila, [posiciones]]
  let S = null;
  if (lp)
    try {
      const r = await resolverHighs(lp, segundos, true, 0);
      if (r.ok && /optimal|time limit/i.test(String(r.estado)) && r.valores && Object.keys(r.valores).length) S = r.valores;
    } catch (e) {
      console.error(e);
    }
  if (S) {
    const si = n => {
      const x = S[n];
      return (x && x.Primal !== undefined ? x.Primal : x) > 0.5;
    };
    G.forEach((g, k) => {
      const viene = {};
      for (const [a, b, n] of g.C) if (si(n)) viene[b.i] = a.i;
      const H = g.filas.map(f => ({ f, l: [], carga: 0 })),
        ult = x => x.l[x.l.length - 1];
      // el que sigue pegado a otro va con esa persona; los demás, con quien esté libre y tenga menos trabajo
      for (const p of g.P.filter(p => si(`y_${k}_${p.i}`)).sort((a, b) => a.ini - b.ini || a.fin - b.fin)) {
        const x =
          viene[p.i] !== undefined
            ? H.find(x => x.l.length && ult(x).i === viene[p.i])
            : H.filter(x => !x.l.length || ult(x).fin < p.ini).sort((a, b) => a.carga - b.carga)[0];
        if (!x) continue;
        x.l.push(p);
        x.carga += p.fin - p.ini + 1;
      }
      H.forEach(x => listas.push([x.f, x.l]));
    });
  } else {
    const H = G.flatMap(g => g.filas.map(f => ({ f, P: new Set(g.P), l: [], fin: Math.max(...g.h.segs.map(x => x[1])) })));
    for (const p of [...ps].sort((a, b) => a.ini - b.ini || a.fin - b.fin)) {
      const x = H.filter(x => x.P.has(p) && x.l.every(q => compatibles(q, p))).sort((a, b) => a.fin - b.fin)[0];
      if (x) x.l.push(p);
    }
    H.forEach(x => listas.push([x.f, x.l]));
  }
  const puestas = new Set();
  for (const [f, l] of listas)
    for (const p of l) {
      (f.asig ||= []).push({ fid: p.fid, k: p.k });
      puestas.add(p.i);
    }
  if (puestas.size || Object.values(fijos).some(Boolean)) autoHorarios(d, dia);
  cacheVal = {};
  const sin = ps
    .filter(p => !puestas.has(p.i))
    .map(p => ({ fid: p.fid, k: p.k, ini: p.ini, fin: p.fin, motivo: G.some(g => g.P.includes(p)) ? "nadie" : "turno" }));
  return { total: todas.length, puestas: todas.length - (misTurnos(dia).length ? sin.length : todas.length), fijos, sin };
}

/* ---------------- las dos propuestas, en números ---------------- */
// Copia del día sin sus turnos de vuelos: filas nuevas, para que nadie de la programación quede con un turno que cambió.
function diaSinMisTurnos(dia) {
  const x = clon(dia);
  x.filas = x.filas.map(f =>
    esMio(f) || (!f.fijo && !esAnt(f) && !SC.esOjt(f.horario) && (f.asig || []).length) ? filaVacia() : f
  );
  return x;
}

// Una propuesta en números: posiciones cubiertas, personas, horas grasa y vuelos que quedan sin cubrir.
function resumenPropuesta(d, dia) {
  return conDia(d, dia, () => {
    const v = val(d),
      g = horasGrasa(d),
      porId = Object.fromEntries(vuelosDia(d).map(x => [x.id, x]));
    const total = vuelosDia(d)
        .filter(x => !x.cancelado)
        .reduce((n, x) => n + (v.piezas[x.id] || []).length, 0),
      sin = {};
    for (const p of v.pendientes)
      if (porId[p.fid]) {
        const s = (sin[p.fid] ||= { codigo: porId[p.fid].codigo, n: 0, ini: 99, fin: 0 });
        s.n++;
        s.ini = Math.min(s.ini, p.ini);
        s.fin = Math.max(s.fin, p.fin);
      }
    const filas = [];
    dia.filas.forEach((f, r) => {
      const vf = v.filas[r];
      if (f.fijo || !vf || vf.horario.ojt || !vf.horario.valido || !vf.horario.segs.length) return;
      const l = (f.asig || [])
        .map(a => {
          const p = (v.piezas[a.fid] || []).find(x => x.k === a.k);
          return (
            p &&
            porId[a.fid] && {
              fid: a.fid,
              num: porId[a.fid].num,
              codigo: porId[a.fid].codigo,
              proyecto: porId[a.fid].proyecto,
              k: a.k,
              ini: p.ini,
              fin: p.fin
            }
          );
        })
        .filter(Boolean)
        .sort((a, b) => a.ini - b.ini);
      filas.push({
        horario: SC.norm(f.horario).toUpperCase(),
        ant: esAnt(f),
        segs: vf.horario.segs,
        dur: vf.horario.dur,
        l,
        pasa: vf.celdas.findIndex(c => c.pasa)
      });
    });
    filas.sort((a, b) => b.ant - a.ant || a.segs[0][0] - b.segs[0][0]);
    const hoy = filas.filter(f => !f.ant);
    return {
      personas: hoy.length,
      total,
      cubiertas: total - v.pendientes.length,
      horas: g.total,
      grasa: g.grasa,
      pct: g.pct,
      largos: hoy.filter(f => f.dur > 600).length,
      pasan: filas.filter(f => f.pasa >= 0).length,
      sin: Object.values(sin).sort((a, b) => a.ini - b.ini),
      filas,
      fijos: dia.filas.filter(f => f.fijo && !esAnt(f)).length
    };
  });
}

// Un sorteo pequeño: todo el día en un vistazo
function mapaPropuesta(r) {
  const pc = s => `${((s / SC.NF) * 100).toFixed(3)}%`,
    horas = Array.from({ length: 12 }, (_, i) => `<i style="left:${pc(i * 8)}">${String(i * 2).padStart(2, "0")}</i>`).join("");
  return (
    `<div class="mp"><div class="mp-f mp-c"><b>Turno</b><div>${horas}</div></div>` +
    `${
      r.filas
        .map(
          f =>
            `<div class="mp-f"><b>${esc(f.horario)}${f.ant ? " <small>ant.</small>" : ""}</b><div>` +
            `${f.segs.map(([a, b]) => `<u style="left:${pc(a / 15)};width:${pc((b - a) / 15 + 1)}"></u>`).join("")}${f.l
              .map(
                p =>
                  `<s style="left:${pc(p.ini)};width:${pc(p.fin - p.ini + 1)};background:${colorProyecto(p.proyecto)}" title="${esc(`${p.codigo}, ${SC.hhmm(p.ini * 15)} a ${SC.hhmm(((p.fin + 1) * 15) % 1440)}`)}">` +
                  `${esc(String(p.num ?? p.codigo))}</s>`
              )
              .join(
                ""
              )}${f.pasa >= 0 ? `<em style="left:${pc(f.pasa)};width:${pc(1)}" title="15 min después del final"></em>` : ""}` +
            `</div></div>`
        )
        .join("") || `<div class="mp-f"><b>Sin turnos</b><div></div></div>`
    }` +
    `</div>`
  );
}

// Las dos propuestas lado a lado.
function htmlComparar(m, a) {
  const f = (t, x, y) => `<tr><th scope="row">${t}</th><td class="num">${x}</td><td class="num">${y}</td></tr>`;
  const sin = (r, de) =>
    r.sin.length
      ? `<div class="cp-sin"><b>Sin cubrir en ${de}: ${r.total - r.cubiertas}</b>` +
        `${r.sin
          .map(
            s =>
              `<div><b>${esc(s.codigo)}</b><span>${SC.hhmm(s.ini * 15)} a ${SC.hhmm(((s.fin + 1) * 15) % 1440)}</span><em>` +
              `${s.n === 1 ? "falta 1" : `faltan ${s.n}`}</em></div>`
          )
          .join("")}` +
        `</div>`
      : `<div class="cp-ok">✓ ${de === "la tuya" ? "La tuya" : "La de la app"} cubre todos los vuelos</div>`;
  return (
    `<p class="nota">El sorteo todavía no ha cambiado.</p><div class="cp"><table class="cp-t"><thead><tr><th></th>` +
    `<th>Tu propuesta</th><th>La de la app</th></tr></thead>` +
    `<tbody>
      ${f("Personas en vuelos", m.personas, a.personas)}${f("Posiciones cubiertas", `${m.cubiertas} de ${m.total}`, `${a.cubiertas} de ${a.total}`)}${f("Horas de turno", hComa(m.horas), hComa(a.horas))}
      ${f("Horas grasa", `${hComa(m.grasa)} · ${m.pct.toFixed(0)} %`, `${hComa(a.grasa)} · ${a.pct.toFixed(0)} %`)}${f("Turnos de más de 10 h", m.largos, a.largos)}${f("Terminan 15 min después", m.pasan, a.pasan)}` +
    `</tbody></table>
    <div>` +
    `${sin(m, "la tuya")}${sin(a, "la de la app")}${m.fijos ? `<p class="nota">Los ${m.fijos} puestos de percnota, terna o carga son los mismos en las dos y sus horas están incluidas.</p>` : ""}` +
    `</div>
    <div><h4>Tu propuesta <span>${m.personas} turnos</span></h4>${mapaPropuesta(m)}</div><div class="cp-app">` +
    `<h4>La de la app <span>${a.personas} turnos</span></h4>${mapaPropuesta(a)}</div></div>
    <p class="nota"><i class="cp-am"></i> 15 min después del final del turno</p>`
  );
}

/* ---------------- la ventana del botón ---------------- */
// Deja puesto el día calculado. reemplaza: los turnos de antes se fueron, así que las personas buscan uno igual.
function aplicarPropuesta(d, dia, reemplaza) {
  const inf = { personas: [] };
  guardarScroll();
  APP.undo.push({
    todo: { charters: clon(APP.rec.charters || []), dias: clon(APP.rec.dias), dia: APP.dia },
    ajustes: clon(APP.rec.ajustes || {}),
    novedades: clon(APP.rec.novedades || []),
    transitos: clon(APP.rec.transitos || {}),
    progDia: APP.rec.prog ? clon(APP.rec.prog) : null
  });
  if (reemplaza) conservarPersonas(d, APP.rec.dias[d].filas, dia.filas, inf);
  APP.rec.dias[d] = dia;
  const s = siguiente(d);
  if (s) sincronizarAnterior(s);
  cacheVal = {};
  guardar();
  render();
  return inf.personas;
}

// Aviso de las personas de la programación que quedarían sin su turno.
const txtPersonas = l =>
  l.length
    ? `${l.length} persona${l.length === 1 ? "" : "s"} de la Programación ${l.length === 1 ? "quedó" : "quedaron"} sin turno en el sorteo: ${l.map(x => x.nombre).join(", ")}.`
    : "";

// Ventana mientras calcula. Si se cierra, el resultado se descarta (devuelve null).
async function mientrasCalcula(texto, fn) {
  let listo = false,
    cerro = false;
  const v = dialogo("Un momento", `<p>${esc(texto)}</p>`, [{ t: "Cancelar" }]).then(() => {
    if (!listo) cerro = true;
  });
  let r;
  try {
    r = await fn();
  } finally {
    listo = true;
    if (!cerro) {
      $("#dlg").close();
      await v;
    }
  }
  return cerro ? null : r;
}

// Qué quedó por asignar después de "En mis turnos"
function htmlSinUbicar(d, sin) {
  const g = {};
  for (const p of sin) {
    const x = (g[p.fid + p.motivo] ||= { p, n: 0, ini: p.ini, fin: p.fin });
    x.n++;
    x.ini = Math.min(x.ini, p.ini);
    x.fin = Math.max(x.fin, p.fin);
  }
  return (
    `<div class="desliza"><table class="t-porque"><thead><tr><th>Vuelo</th><th>Hora</th><th>Faltan</th>` +
    `<th>Por qué</th></tr></thead><tbody>` +
    `${Object.values(g)
      .sort((a, b) => a.ini - b.ini)
      .map(
        x =>
          `<tr><td><b>${esc((vuelosDia(d).find(v => v.id === x.p.fid) || {}).codigo || "")}</b></td><td class="num">` +
          `${SC.hhmm(x.ini * 15)} a ${SC.hhmm(((x.fin + 1) * 15) % 1440)}</td><td class="num">${x.n}</td><td>` +
          `${MOTIVO_SIN[x.p.motivo]}</td></tr>`
      )
      .join("")}` +
    `</tbody></table></div>`
  );
}

// Los turnos que armó la app, cada uno con su razón
async function asiQuedoElDia(d, u, extra = "") {
  const fx = Object.values(u.fijos || {}).reduce((a, b) => a + b, 0),
    t = u.turnos;
  const fila = x =>
    `<tr><td><b>${esc(x.horario)}</b><br><span class="sub">` +
    `${x.tipo === "partido" ? "Turno partido" : x.tipo === "partime" ? "Part time" : "Turno normal"} · ${horasTxt(x.pagadas)} pagadas · ${horasTxt(x.grasa)} sin vuelos</span>` +
    `</td><td style="white-space:normal">${esc(x.porque)}</td></tr>`;
  const tot = u.detalle.reduce((a, x) => ({ p: a.p + x.pagadas, g: a.g + x.grasa }), { p: 0, g: 0 });
  await dialogo(
    `Así quedó el día ${+d}`,
    `${extra ? `<p>${esc(extra)}</p>` : ""}<p><b>${t} turno${t === 1 ? "" : "s"} nuevo${t === 1 ? "" : "s"}</b>` +
      `${fx ? ` y ${fx} posición(es) puestas en percnota o terna` : ""}. En total se pagan ${horasTxt(tot.p)}, de las cuales ${horasTxt(tot.g)} quedan sin vuelos.</p>
    <p class="nota">Debajo, cada turno con la razón por la que quedó así. La misma explicación queda en el <b>?</b> al lado del horario de cada fila.</p>
    <div class="desliza">` +
      `<table class="t-porque"><thead><tr><th>Turno</th><th>Por qué quedó así</th></tr></thead><tbody>` +
      `${u.detalle.map(fila).join("")}</tbody></table></div>`,
    [{ t: "Listo", prim: true }]
  );
}

// Las reglas que usa la app para proponer, en palabras.
function reglasApp(tc) {
  return (
    `<details><summary>Reglas que usa la app</summary><ul class="nota">` +
    `<li>Turnos normales de ${tc.normal.min} a ${tc.normal.max} h (mejor entre ${tc.normal.idealMin} y ${tc.normal.idealMax} h). La persona entra al menos ${tc.equilibrio.margen} min antes de su primer vuelo.</li>
    <li>Se aceptan hasta ${tc.equilibrio.grasaPersona} h sin vuelos para ahorrar una persona${tc.partido.activo ? "; los turnos partidos se usan cuando evitan pagar tiempo sin vuelos" : ""}.</li>
    ${tc.partido.activo ? `<li>Partidos: hasta ${tc.partido.cantidad} por día; tramos de ${tc.partido.minTramo} h o más, pausa de ${tc.partido.pausaMin} a ${tc.partido.pausaMax} h, máximo ${tc.partido.maxHoras} h trabajadas.</li>` : ""}
    ${tc.partime.activo ? `<li>Part time: hasta ${tc.partime.cantidad} por día, de ${tc.partime.min} a ${tc.partime.max} h.</li>` : ""}
    <li>Primero llena las percnotas y las ternas (cuando sale el avión de la percnota, el resto de su turno toma vuelos de cualquier aerolínea). La carga no se alarga ni recibe vuelos; a mano sí puedes ponérselos.</li>
    <li>Una persona hace un vuelo detrás de otro, nunca dos al mismo tiempo (solo se cruzan 15 min si el otro vuelo tiene 3 personas o más).</li>
    <li>Se cambia en Ficha de ${esc(nombreUnidad(APP.rec.clave))} → Ubicación automática.</li>` +
    `</ul></details>`
  );
}

// Si ya hay turnos, la app no los borra sin preguntar. Devuelve "cero", "completar" o null.
async function preguntarReemplazo(ds, conCompletar = true) {
  const mios = ds.flatMap(d => misTurnos(diaDe(d)).map(f => [d, f]));
  if (!mios.length) return "cero";
  const conP = mios.filter(([d, f]) => personaDeFila(d, f.id)).length,
    dias = new Set(mios.map(([d]) => d)).size,
    donde = ds.length > 1 ? `en ${dias} ${dias === 1 ? "día" : "días"}` : "en este día";
  const r = await dialogo(
    "Ya tienes turnos",
    `<p>Tienes <b>${mios.length} ${mios.length === 1 ? "turno" : "turnos"}</b> de vuelos ${donde}.</p>
    <ul class="nota">` +
      `${conCompletar ? "<li><b>Dejarlos y completar:</b> llena primero tus turnos y solo agrega los que falten.</li>" : ""}` +
      `<li><b>Reemplazarlos:</b> se quitan y quedan los de la app. La percnota, la terna y la carga no cambian.${conP ? ` <b>${conP} ${conP === 1 ? "tiene" : "tienen"} persona en la Programación</b>: quien no encuentre un turno con el mismo horario queda sin turno en el sorteo.` : ""}` +
      `</li></ul><p class="nota">Si te equivocas, usa Deshacer.</p>`,
    [{ t: "Cancelar" }, { t: "Reemplazarlos" }, ...(conCompletar ? [{ t: "Dejarlos y completar", prim: true }] : [])]
  );
  return r === 1 ? "cero" : r === 2 ? "completar" : null;
}

// Calcula lo de la app en una copia: desde cero o completando lo que hay.
async function calcularApp(d, como, segundos) {
  const dia = como === "completar" ? clon(diaDe(d, APP.rec.dias)) : diaSinMisTurnos(diaDe(d, APP.rec.dias));
  if (como === "completar") await ubicarEnMisTurnos(d, segundos, dia);
  return { dia, u: await ubicarVuelosDia(d, segundos, dia) };
}

// La ventana del botón "Ubicar vuelos automáticamente": pregunta el modo y hace lo que se escoja.
async function ubicarVuelosAuto(d, modo = "") {
  if (soloLectura()) return;
  const n = misTurnos(diaDe(d)).length,
    nMes = diasDelMes().some(x => misTurnos(diaDe(x)).length),
    pend = val(d).pendientes.length;
  const inicial = modo || (n ? "mios" : "app");
  const op = (v, t, s) =>
    `<label class="uv-op"><input type="radio" name="uvM" value="${v}" ${v === inicial ? "checked" : ""}><span><b>` +
    `${t}</b><small>${s}</small></span></label>`;
  const espera = dialogo(
    "Ubicar vuelos automáticamente",
    `<p class="nota">Día ${+d} · ${n ? `${n} ${n === 1 ? "turno puesto" : "turnos puestos"}` : "todavía no hay turnos"} · ${pend} ${pend === 1 ? "posición" : "posiciones"} por ubicar</p>
    ${op("mios", "En mis turnos", "Usa solo los turnos que pusiste. No crea otros ni cambia horarios. Un vuelo puede terminar hasta 15 min después del final.")}
    ${op("app", "Que proponga la app", "La app decide cuántas personas y en qué horarios.")}
    ${op("comparar", "Comparar las dos", "Calcula las dos y te las muestra lado a lado. El sorteo no cambia hasta que escojas.")}
    <p class="nota" id="uvNota">` +
      (`</p>
    <div class="uv-dias"><label><input type="radio" name="uvA" value="dia" checked> Solo este día</label>` +
        `<label>`) +
      `<input type="radio" name="uvA" value="mes"> Todos los días del mes</label></div>${reglasApp(turnosCfg())}`,
    [{ t: "Cancelar" }, { t: "Ubicar", prim: true }]
  );
  const R = (nom, v) => document.querySelector(`#dlg [name="${nom}"][value="${v}"]`),
    vale = nom => (document.querySelector(`#dlg [name="${nom}"]:checked`) || {}).value;
  // sin turnos tuyos solo queda la opción de la app; comparar es de un solo día
  const revisar = () => {
    const mes = R("uvA", "mes").checked,
      hay = mes ? nMes : n;
    R("uvM", "mios").disabled = !hay;
    R("uvM", "comparar").disabled = mes || !n;
    if (!vale("uvM") || document.querySelector('#dlg [name="uvM"]:checked').disabled)
      R("uvM", hay ? "mios" : "app").checked = true;
    $("#uvNota").textContent = !hay
      ? "Para las otras dos opciones, escribe primero turnos en el contador o en el sorteo."
      : mes
        ? "Comparar es de un solo día."
        : "";
    $("#dlgPie .prim").textContent = vale("uvM") === "comparar" ? "Comparar" : "Ubicar";
  };
  document.querySelectorAll("#dlg [name=uvM],#dlg [name=uvA]").forEach(x => {
    x.onchange = revisar;
  });
  revisar();
  const r = await espera;
  if (r !== 1) return;
  const que = vale("uvM"),
    mes = vale("uvA") === "mes";
  if (mes) return ubicarMes(que);
  const s = 12;
  if (que === "comparar") return compararPropuestas(d, s);
  if (que === "mios") {
    if (!pend) {
      toast("Todas las posiciones de este día ya tienen turno.");
      return;
    }
    const c = await mientrasCalcula("Repartiendo los vuelos en tus turnos…", async () => {
      const dia = clon(diaDe(d, APP.rec.dias));
      return { dia, x: await ubicarEnMisTurnos(d, s, dia) };
    });
    if (c) await quedoEnMisTurnos(d, c);
    return;
  }
  const como = await preguntarReemplazo([d]);
  if (!como) return;
  const c = await mientrasCalcula("Armando los turnos…", () => calcularApp(d, como, s));
  if (!c) return;
  if (!c.u.piezas && como === "completar") {
    toast("Tus turnos alcanzaron: no hizo falta agregar otros.");
  }
  const l = aplicarPropuesta(d, c.dia, como === "cero");
  if (c.u.detalle.length) await asiQuedoElDia(d, c.u, txtPersonas(l));
  else if (l.length) toast(txtPersonas(l), 7000);
}

// Cuenta cómo quedó "En mis turnos" y qué quedó por asignar.
async function quedoEnMisTurnos(d, { dia, x }) {
  if (x.puestas) aplicarPropuesta(d, dia, false);
  if (!x.sin.length) {
    toast(`Las ${x.puestas} posiciones quedaron en tus turnos.`);
    return;
  }
  await dialogo(
    `Quedaron ${x.puestas} de ${x.total} posiciones en tus turnos`,
    `<p>Tus turnos no cambiaron. Por asignar ${x.sin.length === 1 ? "queda 1" : `quedan ${x.sin.length}`}:</p>` +
      `${htmlSinUbicar(d, x.sin)}`,
    [{ t: "Listo", prim: true }]
  );
}

// Calcula las dos propuestas en copias del día y deja escoger. El sorteo cambia solo al escoger.
async function compararPropuestas(d, segundos) {
  const c = await mientrasCalcula("Calculando las dos propuestas…", async () => {
    const mia = clon(diaDe(d, APP.rec.dias)),
      x = await ubicarEnMisTurnos(d, segundos, mia),
      app = await calcularApp(d, "cero", segundos);
    return { mia, x, app };
  });
  if (!c) return;
  const dlg = $("#dlg"),
    espera = dialogo(
      `Comparar propuestas · día ${+d}`,
      htmlComparar(resumenPropuesta(d, c.mia), resumenPropuesta(d, c.app.dia)),
      [{ t: "Volver a mis turnos" }, { t: "Usar la mía" }, { t: "Usar la de la app" }]
    );
  dlg.classList.add("ancho");
  const r = await espera;
  dlg.classList.remove("ancho");
  if (r === 1) {
    if (c.x.total) await quedoEnMisTurnos(d, { dia: c.mia, x: c.x });
    else toast("Tu sorteo queda como está.");
  }
  if (r === 2) {
    if ((await preguntarReemplazo([d], false)) !== "cero") return;
    const l = aplicarPropuesta(d, c.app.dia, true);
    await asiQuedoElDia(d, c.app.u, txtPersonas(l));
  }
}

// Todos los días del mes, uno por uno. Deshacer devuelve el mes entero.
async function ubicarMes(que) {
  const ds = diasDelMes(),
    como = que === "app" ? await preguntarReemplazo(ds) : "";
  if (como === null) return;
  APP.undo.push({
    todo: { charters: clon(APP.rec.charters || []), dias: clon(APP.rec.dias), dia: APP.dia },
    ajustes: clon(APP.rec.ajustes || {}),
    novedades: clon(APP.rec.novedades || []),
    transitos: clon(APP.rec.transitos || {}),
    progDia: APP.rec.prog ? clon(APP.rec.prog) : null
  });
  const inf = { personas: [] };
  let puestas = 0,
    sin = 0,
    turnos = 0,
    vacios = 0;
  for (const [i, d] of ds.entries()) {
    toast(`Ubicando día ${+d} (${i + 1} de ${ds.length})…`);
    cacheVal = {};
    const hoy = diaDe(d, APP.rec.dias),
      antes = val(d).pendientes.length;
    if (que === "mios") {
      if (!misTurnos(hoy).length) {
        if (antes) vacios++;
      } else {
        const x = await ubicarEnMisTurnos(d, 5, hoy);
        puestas += x.puestas;
        sin += x.sin.length;
      }
    } else {
      const c = await calcularApp(d, como, 5);
      if (como === "cero") conservarPersonas(d, hoy.filas, c.dia.filas, inf);
      APP.rec.dias[d] = c.dia;
      turnos += c.u.turnos;
    }
    const s = siguiente(d);
    if (s) sincronizarAnterior(s);
  }
  cacheVal = {};
  guardar();
  render();
  toast(
    que === "mios"
      ? `${puestas} posiciones quedaron en tus turnos${sin ? ` y ${sin} siguen por asignar` : ""}.${vacios ? ` ${vacios} ${vacios === 1 ? "día no tiene" : "días no tienen"} turnos.` : ""}`
      : `La app armó ${turnos} turnos en el mes. Si no te gusta, usa Deshacer. ${txtPersonas(inf.personas)}`,
    7000
  );
}
