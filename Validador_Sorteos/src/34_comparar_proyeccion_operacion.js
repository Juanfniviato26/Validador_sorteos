/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 34 · Comparar proyección contra operación
   ──────────────────────────────────────────────────────────────────────────
   Con la copia de la base leída (capítulo 33), compara lo proyectado con lo que hizo la operación:
   - Por vuelo, cuadrito por cuadrito: personas que pide el manning, las de la proyección y las de la
     operación (sin OJT). De menos, de más, igual a la proyección, y vuelos que no están en el manning.
   - Por persona: ausente, estirado/acortado, cambio de turno, otra función (carga, percnota) cubriendo
     vuelos, OJT usado como posición y apoyo (no estaba en la proyección).
   - Programación: por persona y semana (lunes a domingo), horas proyectadas, de operación y el tope.
   - Excel con todo el mes: Por vuelo, Por persona y Programación.
   Usa:  val (1), interpretarDia y opProgPersonas (33), infoCelda y tiempos (14), entregar (11).
   Deja: compararDia, compararProg, semanasMes, renderDiaComparar, renderProgComparar, excelComparacion.
   ══════════════════════════════════════════════════════════════════════════ */

const rangoTxt = (a, b) => `${SC.hhmm(a * 15)} a ${SC.hhmm(((b + 1) * 15) % 1440)}`;

// Tramos seguidos donde se cumple fn(s): [[a, b], …]
function tramos(fn) {
  const out = [];
  let a = null;
  for (let s = 0; s <= SC.NF; s++) {
    const ok = s < SC.NF && fn(s);
    if (ok && a === null) a = s;
    if (!ok && a !== null) {
      out.push([a, s - 1]);
      a = null;
    }
  }
  return out;
}

// Horas en palabras: 7.5 → "7 h 30".
const hTxt = h => {
  const m = Math.round(h * 60);
  return `${Math.floor(Math.abs(m) / 60)} h${Math.abs(m) % 60 ? " " + String(Math.abs(m) % 60).padStart(2, "0") : ""}`;
};

const signoH = h => (h > 0 ? "+" : h < 0 ? "−" : "") + hTxt(h);

// Persona que tiene cada fila del sorteo proyectado ese día (desde la programación).
function personasDeFilas(d) {
  const iso = fechaISO(APP.rec.mes, d),
    out = {};
  for (const p of activas()) {
    const c = celda(p.id, iso);
    if (c && c.fila) out[c.fila] = p;
  }
  return out;
}

const grupoP = p => (p ? grupoCob(p) : "TODO");

// Cada vuelo, cuadrito por cuadrito, contra lo que pide; y los códigos de la copia que no están en el manning (fuera).
function compararVuelos(I, v, vs) {
  // ---- por vuelo
  const vuelos = vs.map(x => {
    const need = x.need || [],
      proy = (v.infoV[x.id] || {}).asg || new Array(SC.NF).fill(0),
      op = I.conteo[x.id] || new Array(SC.NF).fill(0);
    const req = Math.max(0, ...need);
    const menos = tramos(s => op[s] < (need[s] || 0)),
      mas = tramos(s => op[s] > (need[s] || 0));
    const igual = op.every((n, s) => n === proy[s]);
    let res = "completo",
      det = "";
    if (menos.length) {
      res = "menos";
      det = menos
        .map(([a, b]) => {
          const mn = Math.min(...op.slice(a, b + 1)),
            mx = Math.max(...need.slice(a, b + 1));
          return `${mn} de ${mx} de ${rangoTxt(a, b)}`;
        })
        .join(" · ");
    } else if (mas.length) {
      res = "mas";
      det = mas
        .map(([a, b]) => {
          const mx = Math.max(...op.slice(a, b + 1)),
            nd = Math.max(...need.slice(a, b + 1));
          return nd ? `${mx} de ${nd} de ${rangoTxt(a, b)}` : `${mx} fuera de su horario, de ${rangoTxt(a, b)}`;
        })
        .join(" · ");
    }
    // quiénes lo cubrieron en la operación
    const quien = [
      ...new Set(
        I.filas
          .filter(f => f.piezas.some(p => p.fid === x.id && p.tipo === "vuelo"))
          .map(f =>
            f.ant ? "fila del día anterior" : f.nombre && SC.up(f.nombre) !== "SIN ASIGNAR" ? f.nombre : `fila ${f.consec}`
          )
      )
    ];
    return { v: x, req, res, det, igual, quien };
  });
  const fuera = [];
  I.filas.forEach(f =>
    f.piezas
      .filter(p => p.tipo === "nomanning")
      .forEach(p => {
        const k = SC.numerosCelda(p.txt)[0];
        let e = fuera.find(z => z.num === k);
        if (!e) fuera.push((e = { num: k, filas: new Set() }));
        e.filas.add(f.nombre || `fila ${f.consec}`);
      })
  );
  return { vuelos, fuera };
}

// Cada persona: ausente, estirado, acortado, cambio de turno, otra función o apoyo.
function compararPersonas(proyP, opP, sinNombre, cubre) {
  const personas_ = [];
  for (const [id, a] of proyP) {
    const b = opP.get(id);
    if (!b) {
      personas_.push({ nombre: a.p.nombre, proy: a.horario, oper: "—", tipo: "aus", que: "Ausente", cubre: "" });
      continue;
    }
    const ta = tiempos(a.horario),
      tb = tiempos(b.horario),
      list = cubre(b.f);
    const g = grupoP(a.p),
      ojt = /\bOJT\b/.test(SC.up(a.horario)) && list.length;
    const otraFuncion = ["CARGA", "PERCNOTA", "TERNA"].includes(g) && list.length;
    let tipo = "igual",
      que = "Igual";
    if (ta && tb && (ta.ini !== tb.ini || ta.fin !== tb.fin)) {
      const solape = Math.max(0, Math.min(ta.fin, tb.fin) - Math.max(ta.ini, tb.ini)),
        dif = (tb.dur - ta.dur) / 60;
      tipo = "camb";
      que =
        solape < Math.min(ta.dur, tb.dur) / 2
          ? "Cambió de turno"
          : dif > 0
            ? `Estirado ${signoH(dif)}`
            : dif < 0
              ? `Acortado ${signoH(dif)}`
              : "Corrido";
    } else if (!tb && b.horario !== a.horario) {
      tipo = "camb";
      que = "Horario distinto";
    }
    if (ojt) {
      tipo = "func";
      que = `OJT usado como posición${que !== "Igual" ? " · " + que : ""}`;
    } else if (otraFuncion) {
      tipo = "func";
      que = `${NOMBRE_GRUPO[g] || g} cubriendo vuelos${que !== "Igual" ? " · " + que : ""}`;
    }
    if (tipo !== "igual")
      personas_.push({ nombre: a.p.nombre, proy: a.horario, oper: b.horario, tipo, que, cubre: list.join(", ") });
  }
  for (const [id, b] of opP)
    if (!proyP.has(id))
      personas_.push({
        nombre: b.p.nombre,
        proy: "—",
        oper: b.horario,
        tipo: "apoyo",
        que: "Apoyo (no estaba en la proyección)",
        cubre: cubre(b.f).join(", ")
      });
  sinNombre.forEach(f =>
    personas_.push({
      nombre: f.nombre,
      proy: "—",
      oper: f.horario,
      tipo: "rev",
      que: "No está en el personal",
      cubre: cubre(f).join(", ")
    })
  );
  return personas_;
}

// Sin nombres en la proyección se compara por fila, con el consecutivo.
function compararPorFila(I, dia, conNombres) {
  // sin nombres en la proyección: por fila (consecutivo)
  const porFila = [];
  if (!conNombres) {
    // pareja por consecutivo (el libro exportado numera 1, 2, 3… las filas que no son del día anterior), no por
    // posición: si la base inserta una fila, las de abajo no se corren
    const pr = new Map(dia.filas.filter(f => SC.up(f.marca) !== "ANTERIOR").map((f, i) => [String(i + 1), f])),
      vistas = new Set();
    I.filas
      .filter(f => !f.ant)
      .forEach((f, i) => {
        const k = String(f.consec || "").trim(),
          a = pr.get(k);
        if (!a) {
          porFila.push({ fila: f.consec || i + 1, proy: "—", oper: f.horario || "—", que: "Fila nueva" });
          return;
        }
        vistas.add(k);
        if (SC.up(a.horario || "") !== SC.up(f.horario || ""))
          porFila.push({ fila: k, proy: a.horario || "—", oper: f.horario || "—", que: "Horario distinto" });
      });
    for (const [k, a] of pr)
      if (!vistas.has(k) && a.horario) porFila.push({ fila: k, proy: a.horario, oper: "—", que: "Ya no está" });
  }
  return porFila;
}

// Un día de la operación contra la proyección. Devuelve { vuelos, fuera, personas, porFila }: por vuelo, cuadrito por
// cuadrito contra lo que pide; por persona, si faltó, cambió de turno, hizo otra función o fue apoyo.
function compararDia(d) {
  const I = interpretarDia(d);
  if (!I) return null;
  const v = val(d),
    dia = diaDe(d),
    vs = vuelosDia(d).filter(x => !x.cancelado && !x.excluido);
  const { vuelos, fuera } = compararVuelos(I, v, vs);
  // ---- por persona
  const pf = personasDeFilas(d),
    proyP = new Map();
  dia.filas.forEach(f => {
    const p = pf[f.id];
    if (p && f.horario) proyP.set(p.id, { p, horario: f.horario, f });
  });
  const opP = new Map(),
    sinNombre = [];
  I.filas.forEach(f => {
    if (f.ant) return;
    if (f.per && f.per.p) opP.set(f.per.p.id, { p: f.per.p, horario: f.horario, f });
    else if (f.nombre && SC.up(f.nombre) !== "SIN ASIGNAR") sinNombre.push(f);
  });
  const cubre = f => [
    ...new Set(
      f.piezas
        .filter(p => p.tipo === "vuelo")
        .map(p => (vs.find(x => x.id === p.fid) || {}).codigo)
        .filter(Boolean)
    )
  ];
  const personas_ = compararPersonas(proyP, opP, sinNombre, cubre);
  const conNombres = proyP.size > 0;
  const porFila = compararPorFila(I, dia, conNombres);
  const orden = { aus: 0, rev: 1, camb: 2, func: 3, apoyo: 4 };
  personas_.sort((x, y) => orden[x.tipo] - orden[y.tipo] || x.nombre.localeCompare(y.nombre));
  return { vuelos, fuera, personas: personas_, conNombres, porFila, I };
}

/* ---------------- programación: horas por semana ---------------- */
// El lunes de la semana de una fecha.
const lunesDe = iso => {
  const d = new Date(iso + "T00:00:00Z"),
    w = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - w);
  return d.toISOString().slice(0, 10);
};

// Períodos en que se revisa el tope de horas: cada semana (lunes a domingo) o, si la base solo revisa el promedio, el mes
// entero ({ mes: true }). El tope de cada uno va según sus días. Devuelve [{ ini, dias: [iso], tope, mes }].
function periodosTope(isos, pc) {
  const out = {};
  for (const iso of isos) {
    const l = pc.porSemana ? lunesDe(iso) : isos[0];
    (out[l] ||= { ini: l, dias: [], mes: !pc.porSemana, apagado: pc.tope === "apagado" }).dias.push(iso);
  }
  return Object.values(out).map(s => Object.assign(s, { tope: Math.round(((pc.topeSemana * s.dias.length) / 7) * 10) / 10 }));
}

// Los períodos del mes abierto.
const semanasMes = () =>
  periodosTope(
    diasDelMes().map(d => fechaISO(APP.rec.mes, d)),
    progCfg()
  );

// Horas por encima del tope en un período. Con el tope de la base apagado, siempre 0.
const horasDeMas = (s, h) => (s.apagado || h <= s.tope + 1e-6 ? 0 : h - s.tope);

// Horas por semana en promedio: las del período entre sus semanas (días ÷ 7).
const promSemana = (horas, dias) => (dias ? (horas * 7) / dias : 0);

// Título de la columna de horas en las tablas y los Excel, según cómo se revise el tope.
const tituloTope = pc =>
  pc.porSemana
    ? `Semanas sobre ${pc.topeSemana} h`
    : pc.tope === "promedio"
      ? `Promedio por semana (máx. ${pc.topeSemana} h)`
      : "Promedio por semana";

// La regla del tope en palabras.
const topeTxt = (pc = progCfg()) =>
  pc.tope === "apagado"
    ? "sin tope de horas"
    : pc.porSemana
      ? `${pc.topeSemana} h por semana`
      : `promedio de ${pc.topeSemana} h por semana en el mes`;

// Cuánto se pasó una persona, para las lecturas: horas de más por semanas, o su promedio.
const sobreTxt = (pc, sobreH, semanas, prom) =>
  pc.porSemana
    ? `+${redondear1(sobreH)} h sobre el tope (${semanas} semana${semanas > 1 ? "s" : ""})`
    : `promedio de ${redondear1(prom)} h por semana (máximo ${pc.topeSemana})`;

// Un período con sus horas, para las notas de Excel.
const periodoTxt = (s, h) => `${s.mes ? "Todo el mes" : `Semana del ${fechaDM(s.ini)}`}: ${redondear1(h)} h (tope ${s.tope} h)`;

// Horas de un texto de programación (proyección: infoCelda; operación: texto de la copia).
const horasInf = inf => (inf && inf.t && ["turno", "manual", "curso"].includes(inf.tipo) ? inf.t.dur / 60 : 0);

// Programación proyectada contra la de la operación: horas de cada persona por semana, contra el tope.
function compararProg() {
  const X = opProgPersonas();
  if (!X) return null;
  const sem = semanasMes(),
    filas = [];
  const vistos = new Set();
  for (const f of X.filas) {
    const p = f.p;
    if (p) vistos.add(p.id);
    const dias = {};
    for (const s of sem)
      for (const iso of s.dias) {
        const inf = p ? infoCelda(p.id, iso) : null,
          c = f.celdas[iso];
        const tp = inf ? (inf.tipo === "turno" ? inf.texto : inf.texto || "") : "",
          to = c ? c.t : "";
        dias[iso] = {
          proy: tp,
          oper: to,
          hp: horasInf(inf),
          ho: c && c.ti ? c.ti.dur / 60 : 0,
          tipo: c ? c.tipo : "",
          rev: c ? c.rev : "",
          cambia: SC.up(tp) !== SC.up(to)
        };
      }
    const semanas = sem.map(s => {
      const hp = s.dias.reduce((n, i) => n + dias[i].hp, 0),
        ho = s.dias.reduce((n, i) => n + dias[i].ho, 0);
      return { ini: s.mes ? "Mes" : s.ini, hp, ho, apagado: s.apagado, tope: s.tope, sobre: horasDeMas(s, ho) > 0 };
    });
    filas.push({
      nombre: f.nombre,
      p,
      sugerida: f.sugerida,
      rev: f.rev,
      dias,
      semanas,
      cambios: Object.values(dias).filter(x => x.cambia).length
    });
  }
  // personas de la proyección que no aparecen en la copia de la base
  const faltan = activas()
    .filter(p => !vistos.has(p.id))
    .map(p => p.nombre);
  return { sem, filas, faltan };
}

/* ---------------- pantallas ---------------- */
const CHIP_CMP = {
  menos: ["malo", "De menos"],
  mas: ["mas", "De más"],
  completo: ["bien", "Completo"],
  aus: ["malo", "Ausente"],
  camb: ["camb", ""],
  func: ["func", ""],
  apoyo: ["mas", ""],
  rev: ["rev", ""]
};

// Etiqueta de color de Comparar. Un estado desconocido sale en gris (rev) en lugar de romper la pantalla.
const chipC = (k, t) => {
  const c = CHIP_CMP[k] || CHIP_CMP.rev;
  return `<span class="cmp-chip ${c[0]}">${esc(t || c[1] || String(k || ""))}</span>`;
};

// Pestaña Comparar de un día: lo contado por persona, la tabla por vuelo y los cambios celda a celda.
function renderDiaComparar(main, d, titulo) {
  const R = compararDia(d);
  const cab =
    `${avisoHist()}${htmlBarraOper("dia", esc(titulo[0].toUpperCase() + titulo.slice(1)))}` +
    `<p class="sub cab-sub">Comparar: la proyección contra lo que hizo la operación</p>`;
  if (!R) {
    main.innerHTML =
      `${cab}<div class="panel" style="padding:16px"><p>` +
      `${opRec().sorteo && opRec().sorteo.leido ? `La copia de la base no tiene la hoja del día ${+d}.` : "Todavía no hay una copia de la base enlazada."}` +
      `</p><button class="btn prim" data-copias="1">Copias de la operación</button></div>`;
    bindBarraOper();
    return;
  }
  const n = k => R.vuelos.filter(x => x.res === k).length,
    nIg = R.vuelos.filter(x => x.igual).length;
  const nP = k => R.personas.filter(x => x.tipo === k).length;
  const kp = (t, v, s, cl) => `<div class="cmp-kp"><span>${t}</span><b class="${cl || ""}">${v}</b><small>${s}</small></div>`;
  const QP = quienesProy(d); // capítulo 37: quiénes lo tenían en la proyección
  const quienTxt = x =>
    QP
      ? `<span class="sub">Proyección:</span> ${esc((QP[x.v.id] || ["nadie"]).join(", "))}<br>` +
        `<span class="sub">Operación:</span> ${esc(x.quien.join(", ") || "nadie")}`
      : esc(x.quien.join(", "));
  const filasV = R.vuelos
    .filter(x => x.res !== "completo" || !x.igual)
    .sort((a, b) => ({ menos: 0, mas: 1, completo: 2 })[a.res] - { menos: 0, mas: 1, completo: 2 }[b.res])
    .map(
      x =>
        `<tr data-rfid="${esc(x.v.id)}"><th scope="row">${esc(x.v.codigo)}</th><td>${esc(x.v.etdTxt)}</td>` +
        `<td class="num">${x.req}</td><td>` +
        `${chipC(x.res)}${x.igual ? "" : ` <small class="sub">distinto a la proyección</small>`}</td><td>${esc(x.det)}` +
        `</td><td>${quienTxt(x)}</td></tr>`
    )
    .join("");
  const iguales = R.vuelos.filter(x => x.res === "completo" && x.igual).map(x => x.v.codigo);
  const filasF = R.fuera
    .map(
      x =>
        `<tr><th scope="row">${esc(String(x.num))}</th><td>—</td><td class="num">0</td><td>` +
        (`${chipC("rev", "No está en el manning")}</td><td></td><td class="sub">${esc([...x.filas].join(", "))}</td>` + `</tr>`)
    )
    .join("");
  const filasP = R.personas
    .map(
      x =>
        `<tr><th scope="row">${esc(x.nombre)}</th><td class="sub">${esc(x.proy)}</td><td>${esc(x.oper)}</td><td>` +
        `${chipC(x.tipo === "aus" ? "aus" : x.tipo, x.que)}</td><td class="sub">${esc(x.cubre)}</td></tr>`
    )
    .join("");
  const filasFila = R.porFila
    .map(
      x =>
        `<tr><th scope="row">Fila ${esc(String(x.fila))}</th><td class="sub">${esc(x.proy)}</td><td>${esc(x.oper)}</td>` +
        `<td>${chipC(x.que === "Ya no está" ? "aus" : x.que === "Fila nueva" ? "apoyo" : "camb", x.que)}</td><td></td>` +
        `</tr>`
    )
    .join("");
  main.innerHTML =
    `${cab}
  <div class="cmp-kps">
    <div class="panel"><h3>Vuelos <span>` +
    `${R.vuelos.length} del manning${R.fuera.length ? ` y ${R.fuera.length} por fuera` : ""}</span></h3>` +
    `<div class="cmp-kg">` +
    `${kp("Iguales a la proyección", nIg, "cada cuadrito igual", "bien")}${kp("Con posiciones de menos", n("menos"), "contra lo que pide el manning", "malo")}${kp("Con posiciones de más", n("mas"), "o fuera de su horario", "mas")}${kp("Fuera del manning", R.fuera.length, "vuelos que no están", "rev")}` +
    `</div></div>
    <div class="panel"><h3>Personas <span>` +
    `${R.conNombres ? "según los nombres" : "la proyección no tiene nombres: se compara por fila"}</span></h3>` +
    `<div class="cmp-kg">` +
    `${kp("Ausentes", nP("aus"), "en la proyección y no en la operación", "malo")}${kp("Horario cambiado", nP("camb"), "estirado, acortado o de turno", "camb")}${kp("Otra función en vuelos", nP("func"), "carga, percnota u OJT", "func")}${kp("Apoyo", nP("apoyo"), "no estaban en la proyección", "mas")}` +
    `</div></div>
  </div>
  ${htmlContadoDia(d)}
  <div class="panel">` +
    `<h3>Por vuelo <span>cuadrito por cuadrito: lo que pide el manning contra lo que se cubrió en la operación (sin OJT)</span>` +
    `</h3>
    <div class="desliza" style="max-height:none"><table class="t-cmp"><thead><tr><th>Vuelo</th><th>ETD</th>` +
    `<th>Pide</th><th>Resultado</th><th>Detalle</th><th>Lo cubrieron</th></tr></thead><tbody>${filasV}${filasF}` +
    `</tbody></table>` +
    `</div>
    ${iguales.length ? `<p class="nota" style="margin:8px 12px">${chipC("completo", "Iguales")} ${esc(iguales.join(" · "))}</p>` : ""}` +
    `</div>
  <details class="cmp-det"><summary>Tabla por persona</summary><div class="panel">` +
    `<h3>Por persona <span>solo las que cambiaron; las demás hicieron su turno proyectado</span></h3>
    <div class="desliza" style="max-height:none"><table class="t-cmp"><thead><tr><th>Persona</th>` +
    `<th>Proyección</th><th>Operación</th><th>Qué pasó</th><th>Cubrió</th></tr></thead><tbody>` +
    `${filasP || filasFila || `<tr><td colspan="5" class="sub">Nadie cambió.</td></tr>`}</tbody></table></div></div>
  </details>
  <details class="cmp-det"><summary>Cambios celda por celda</summary>${htmlCambiosCelda("sorteo", d)}</details>
  <p><button class="btn claro" id="bExcelCmp">Descargar comparación del mes (Excel)</button></p>`;
  bindBarraOper();
  main.querySelectorAll("[data-rfid]").forEach(
    tr =>
      (tr.onclick = () => {
        APP.capa = "proy";
        irAVuelo(d, tr.dataset.rfid);
      })
  );
  bindCambiosCelda(main);
  bindContado(main);
  $("#bExcelCmp").onclick = excelComparacion;
}

// Pestaña Comparar de la programación.
function renderProgComparar(main) {
  // Solo la tabla de la programación: P (proyección) y O (operación) en cada celda que cambió. Los detalles
  // por persona (horas, tope, 12 h, descansos, vuelos de cada cambio) van en el Excel del resumen.
  const X = opProgPersonas();
  const cab =
    `${avisoHist()}${htmlBarraOper("prog", `Programación de ${esc(nombreMes(APP.rec.mes))}`)}` +
    `<p class="sub cab-sub">Comparar: la proyección contra la copia de la base · clic en una celda para ver el turno y los vuelos proyectados contra los de la operación</p>`;
  if (!X) {
    main.innerHTML =
      `${cab}<div class="panel" style="padding:16px">` +
      `<p>Todavía no hay una copia de la programación de la base enlazada.</p>` +
      `<button class="btn prim" data-copias="1">Copias de la operación</button></div>`;
    bindBarraOper();
    return;
  }
  main.innerHTML =
    `${cab}
  <div class="cmp-barra-x">` +
    `<input type="search" id="buscaProgCmp" class="busca-p" placeholder="Buscar persona por nombre…" value="${esc(APP.buscaProgCmp || "")}" autocomplete="off">` +
    `<span class="sub" id="buscaProgCmpN"></span>${LEYENDA_CMP_PROG}<span style="flex:1"></span>` +
    `<button class="btn prim" id="bExcelCmp">Descargar resumen de la comparación (Excel)</button></div>
  ${htmlGridProgOper(X, "comp")}${htmlBurbujaProgOper(X)}`;
  bindBarraOper();
  bindBurbujaProgOper(main);
  bindDetalleProg(main); // capítulo 39: clic en una celda = detalle
  $("#bExcelCmp").onclick = excelComparacion;
  // buscador por nombre: oculta las filas que no coinciden (sin tildes ni mayúsculas; todas las palabras escritas)
  const filtrar = () => {
    const nb = t => normNombre(t).replace(/Ñ/g, "N"); // al buscar, "pena" encuentra PEÑA
    const q = nb(APP.buscaProgCmp || "")
        .split(" ")
        .filter(Boolean),
      filas = document.querySelectorAll("#gridP tbody:first-of-type tr");
    let n = 0;
    filas.forEach(tr => {
      const nom = nb((tr.querySelector(".pnom") || {}).textContent || "");
      const ok = q.every(w => nom.includes(w));
      tr.style.display = ok ? "" : "none";
      if (ok) n++;
    });
    $("#buscaProgCmpN").textContent = q.length ? `${n} de ${filas.length}` : "";
  };
  const inp = $("#buscaProgCmp");
  inp.oninput = () => {
    APP.buscaProgCmp = inp.value;
    filtrar();
  };
  filtrar();
}

/* ---------------- Excel del mes ---------------- */
// Excel de la comparación del mes: por vuelo, por persona, semanas y lo que pasó.
async function excelComparacion() {
  const wb = new ExcelJS.Workbook();
  const hoja = (nombre, enc, anchos) => titulosExcel(wb.addWorksheet(nombre), enc, anchos);
  const hayProgOper = await hojasOperProg(wb, hoja); // capítulo 38: resumen de la operación
  const wv = hoja(
    "POR VUELO",
    ["DÍA", "VUELO", "ETD", "PIDE", "RESULTADO", "IGUAL A LA PROYECCIÓN", "DETALLE", "LO CUBRIERON"],
    [8, 12, 8, 7, 14, 12, 50, 50]
  );
  const wp = hoja("POR PERSONA", ["DÍA", "PERSONA", "PROYECCIÓN", "OPERACIÓN", "QUÉ PASÓ", "CUBRIÓ"], [8, 36, 18, 18, 34, 40]);
  const RES = { menos: "De menos", mas: "De más", completo: "Completo" };
  for (const d of diasDelMes()) {
    const R = compararDia(d);
    if (!R) continue;
    R.vuelos.forEach(x =>
      wv.addRow([+d, x.v.codigo, x.v.etdTxt, x.req, RES[x.res], x.igual ? "Sí" : "No", x.det, x.quien.join(", ")])
    );
    R.fuera.forEach(x => wv.addRow([+d, String(x.num), "", 0, "Fuera del manning", "No", "", [...x.filas].join(", ")]));
    R.personas.forEach(x => wp.addRow([+d, x.nombre, x.proy, x.oper, x.que, x.cubre]));
  }
  const P = compararProg();
  if (P) {
    const ws = hoja(
      "PROGRAMACIÓN",
      ["PERSONA", "SEMANA", "DÍAS DEL MES", "HORAS PROYECTADAS", "HORAS OPERACIÓN", "TOPE", "SOBRE EL TOPE", "CELDAS CAMBIADAS"],
      [36, 12, 12, 12, 12, 8, 10, 12]
    );
    P.filas.forEach(f =>
      f.semanas.forEach((s, i) =>
        ws.addRow([
          f.nombre,
          s.ini,
          P.sem[i].dias.length,
          Math.round(s.hp * 100) / 100,
          Math.round(s.ho * 100) / 100,
          s.apagado ? "" : s.tope,
          s.sobre ? "Sí" : "",
          i === 0 ? f.cambios : ""
        ])
      )
    );
  }
  const hayParejas = await hojaCambiosCelda(hoja); // capítulo 36
  if (hayParejas) hojaContado(hoja); // capítulo 37
  if (wv.rowCount < 2 && !P && !hayParejas && !hayProgOper) {
    toast("Todavía no hay copia de la base leída para comparar.");
    return;
  }
  const buf = await wb.xlsx.writeBuffer();
  entregar(
    buf,
    `COMPARACION_PROY_OPER_${SC.up(APP.rec.base)}_${APP.rec.mes}.xlsx`,
    APP.rec.base,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
}
