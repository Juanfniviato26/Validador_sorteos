/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 35 · Resumen del mes: días, personal, equidad y rotación
   ──────────────────────────────────────────────────────────────────────────
   El Resumen del mes tiene cuatro partes (APP.resVista):
   - Operación: la tabla día por día de siempre (capítulo 6).
   - Días fuertes y flojos: vuelos, horas que pide el manning, turnos, personas y grasa por día; los 5 más
     pesados y los 5 más livianos, y el promedio por día de la semana.
   - Personal: por persona, horas del mes, semanas sobre el tope, turnos de 12 h o más, días seguidos,
     descansos insuficientes y turnos por franja.
   - Equidad y rotación: cada persona contra el promedio de su grupo y quién no rotó de franja.
   Las horas salen de la copia de la operación cuando está leída (capítulo 33); si no, de la proyección.
   Franjas por la hora de entrada: madrugada 00–06, mañana 07–11, mediodía 12–15, tarde-noche 16 en adelante.
   Usa:  val, horasGrasa (6), validarProg e infoCelda (14), grupoCob (21), opProgPersonas (33), semanasMes (34).
   Deja: datosPersonalMes, datosDiasMes, htmlResumenVista, excelResumenMes.
   ══════════════════════════════════════════════════════════════════════════ */

const FRANJAS = [
  ["Madrugada", 0, 7 * 60, "#1f4e8c"],
  ["Mañana", 7 * 60, 12 * 60, "#5b8fd1"],
  ["Mediodía", 12 * 60, 16 * 60, "#e0a43a"],
  ["Tarde-noche", 16 * 60, 1440, "#7a4a12"]
];

const franjaDe = ini => FRANJAS.findIndex(([, a, b]) => ini % 1440 >= a && ini % 1440 < b);
const ROTA_MAX = 0.75; // más de este porcentaje en una sola franja = no rotó
const EQUIDAD_TOL = 0.15; // ±15 % del promedio del grupo

// Horas por encima del tope sumando las semanas del mes.
const semanasMesH = (sem, porIso) =>
  sem.reduce(
    (n, s) =>
      n +
      horasDeMas(
        s,
        s.dias.reduce((a, i) => a + (porIso[i] || 0), 0)
      ),
    0
  );

// Turno de una persona un día: de la copia de la operación si está leída y la persona está ahí; si no, de la proyección.
function turnoPersona(p, iso, X) {
  const fo = X && X.get(p.id);
  if (fo) {
    const c = fo.celdas[iso];
    return c && ["turno", "curso"].includes(c.tipo) && c.ti ? { t: c.ti, oper: true } : { t: null, oper: true };
  }
  const inf = infoCelda(p.id, iso);
  return { t: inf && inf.t && ["turno", "manual", "curso"].includes(inf.tipo) ? inf.t : null, oper: false };
}

// Cuentas del mes de cada persona: horas, semanas sobre el tope, turnos de 12 h, días seguidos, descansos y franjas.
function datosPersonalMes() {
  const pc = progCfg(),
    isos = diasDelMes().map(d => fechaISO(APP.rec.mes, d));
  const Xo = opProgPersonas(),
    X = Xo ? new Map(Xo.filas.filter(f => f.p).map(f => [f.p.id, f])) : null;
  const sem = semanasMes();
  const out = activas()
    .filter(p => !tiposDe(p).includes("NO OPERATIVO"))
    .map(p => {
      let hp = 0,
        ho = 0,
        t12 = 0,
        r12 = 0,
        max12 = 0,
        seg = 0,
        maxSeg = 0,
        dom = 0,
        turnos = 0,
        deOper = false;
      const fr = [0, 0, 0, 0],
        porIso = {};
      for (const iso of isos) {
        const inf = infoCelda(p.id, iso);
        if (inf && inf.t && ["turno", "manual", "curso"].includes(inf.tipo)) hp += inf.t.dur / 60;
        const x = turnoPersona(p, iso, X);
        if (x.oper) deOper = true;
        porIso[iso] = x.t ? x.t.dur / 60 : 0;
        if (x.t) {
          ho += x.t.dur / 60;
          turnos++;
          seg++;
          maxSeg = Math.max(maxSeg, seg);
          const f = franjaDe(x.t.ini);
          if (f >= 0) fr[f]++;
          if (x.t.dur >= pc.largoHoras * 60) {
            t12++;
            r12++;
            max12 = Math.max(max12, r12);
          } else r12 = 0;
          if (dowISO(iso) === 0) dom++;
        } else {
          seg = 0;
          r12 = 0;
        }
      }
      const semanas = sem.map(s => ({
        ini: s.ini,
        mes: s.mes,
        apagado: s.apagado,
        h: s.dias.reduce((n, i) => n + (porIso[i] || 0), 0),
        tope: s.tope
      }));
      const sobre = esPercP(p) ? 0 : semanas.filter(s => horasDeMas(s, s.h) > 0).length; // el ciclo 4x2 de la percnota lo pasa
      // descansos y rachas con la misma fuente que las horas (operación si está en la copia; si no, proyección)
      const fo = X && X.get(p.id),
        textos = {};
      if (fo) for (const [iso, c] of Object.entries(fo.celdas || {})) textos[iso] = c.t;
      else
        for (const iso of columnasProg()) {
          const inf = infoCelda(p.id, iso);
          textos[iso] = (inf && inf.texto) || (inf && inf.tipo === "D" ? "D" : "");
        }
      const M = metricasProg(textos, isos, optsMetricas(grupoCob(p)));
      const sobreH = esPercP(p) ? 0 : semanasMesH(sem, porIso),
        semMax = sem.length
          ? sem
              .map(s => ({ ini: s.ini, h: s.dias.reduce((n, i) => n + (porIso[i] || 0), 0), tope: s.tope }))
              .sort((a, b) => b.h - a.h)[0]
          : null;
      const desc = M.cortos.length + M.dCortos.length;
      const fMax = Math.max(...fr),
        fIdx = fr.indexOf(fMax),
        noRota = turnos >= 8 && fMax / turnos > ROTA_MAX;
      const rotaTxt = noRota ? `No rotó: ${Math.round((fMax / turnos) * 100)} % ${FRANJAS[fIdx][0].toLowerCase()}` : "";
      const r1 = redondear1,
        mn = l => Math.min(...l.map(c => c.horas));
      const prom = promSemana(ho, isos.length); // horas por semana, en promedio
      const partes = [],
        grave = sobre || M.corridosRojo.length || M.mal.length || max12 > pc.largosMax;
      if (sobre) partes.push(sobreTxt(pc, sobreH, sobre, prom));
      if (M.cortos.length)
        partes.push(`${M.cortos.length} de ${M.entre} descansos entre turnos cortos (mín. ${r1(mn(M.cortos))} h)`);
      if (M.dCortos.length)
        partes.push(`${M.dCortos.length} de ${M.dTot} descansos semanales cortos (mín. ${r1(mn(M.dCortos))} h)`);
      if (M.corridos.length) partes.push(`${Math.max(...M.corridos.map(c => c.dias))} días seguidos`);
      if (M.mal.length) partes.push(`${M.mal.length} ${M.mal.length === 1 ? "día" : "días"} con el curso mal programado`);
      if (max12 > pc.largosMax) partes.push(`${max12} turnos de ${pc.largoHoras} h seguidos`);
      if (noRota) partes.push(rotaTxt.replace("No rotó: ", "no rotó: "));
      const lectura = partes.length ? [grave ? "malo" : "camb", partes.join(" · ")] : ["bien", "Parejo"];
      return {
        p,
        grupo: grupoCob(p),
        rotaTxt,
        hp,
        ho,
        deOper,
        turnos,
        t12,
        max12,
        maxSeg,
        dom,
        fr,
        sobre,
        sobreH,
        promS: prom,
        semMax,
        semanas,
        desc,
        noRota,
        lectura,
        madrugadas: fr[0],
        aus: M.aus,
        nDias: isos.length,
        entre: M.entre,
        entreCortos: M.cortos,
        dTot: M.dTot,
        dCortos: M.dCortos,
        corridos: M.corridos
      };
    });
  // primero la operación, de más a menos horas sobre el tope; luego quienes no están en la copia
  out.sort(
    (a, b) =>
      b.deOper - a.deOper || b.sobreH - a.sobreH || b.corridos.length - a.corridos.length || b.desc - a.desc || b.ho - a.ho
  );
  return { filas: out, conOper: !!X, sem };
}

// Equidad: cada persona contra el promedio de su grupo (horas, turnos de 12 h, domingos, madrugadas).
// Promedio por grupo de varias medidas: { grupo: { n, medida: promedio, … } }. Lo usan la equidad de la proyección y la de
// la operación (38).
function promediosPorGrupo(lista, medidas) {
  const grupos = {};
  lista.forEach(x => (grupos[x.grupo] ||= []).push(x));
  return Object.fromEntries(
    Object.entries(grupos).map(([g, l]) => [
      g,
      Object.assign(
        { n: l.length },
        ...Object.entries(medidas).map(([k, f]) => ({ [k]: l.reduce((a, x) => a + f(x), 0) / l.length }))
      )
    ])
  );
}

// Horas de una persona como si hubiera estado disponible todo el mes: se descuentan los días de vacaciones, incapacidad u
// otra ausencia, para no decir que trabajó de menos quien no podía trabajar.
const horasDisponible = (h, aus, dias) => (dias > aus ? (h * dias) / (dias - aus) : h);

// Equidad del mes: cada persona contra el promedio de su grupo en horas, turnos de 12 h, domingos y madrugadas.
function datosEquidad(P) {
  const prom = promediosPorGrupo(P.filas, {
    ho: x => x.ho,
    hd: x => horasDisponible(x.ho, x.aus, x.nDias),
    t12: x => x.t12,
    dom: x => x.dom,
    mad: x => x.madrugadas
  });
  const filas = P.filas
    .map(x => {
      const m = prom[x.grupo],
        dif = m.hd ? (horasDisponible(x.ho, x.aus, x.nDias) - m.hd) / m.hd : 0;
      return Object.assign({}, x, { prom: m, dif, fuera: Math.abs(dif) > EQUIDAD_TOL });
    })
    .sort((a, b) => a.grupo.localeCompare(b.grupo) || b.dif - a.dif);
  return { filas, prom };
}

// Días del mes: vuelos, demanda (horas que pide el manning), turnos, personas y grasa.
function datosDiasMes() {
  const out = diasDelMes().map(d => {
    const v = val(d),
      vs = vuelosDia(d).filter(x => !x.cancelado && !x.excluido),
      g = grasaDia(d); // la misma cifra del sorteo y el contador
    const demanda = vs.reduce((n, x) => n + (x.need || []).reduce((a, b) => a + b, 0), 0) / 4;
    const I = typeof interpretarDia === "function" ? interpretarDia(d) : null;
    const persOper = I ? I.filas.filter(f => !f.ant && f.horario && SC.leerHorario(f.horario, false, cfg()).valido).length : null;
    return {
      d,
      dow: dowISO(fechaISO(APP.rec.mes, d)),
      vuelos: vs.length,
      demanda,
      turnos: v.cont.turnosVuelo + v.cont.turnosCarga + v.cont.turnosPerc + v.cont.turnosOjt,
      persOper,
      grasa: g.total ? g.pct : 0
    };
  });
  const porDow = {};
  out.forEach(x => {
    const k = x.dow;
    porDow[k] ||= { n: 0, vuelos: 0, demanda: 0, turnos: 0 };
    porDow[k].n++;
    porDow[k].vuelos += x.vuelos;
    porDow[k].demanda += x.demanda;
    porDow[k].turnos += x.turnos;
  });
  const orden = [...out].sort((a, b) => b.demanda - a.demanda);
  return { dias: out, fuertes: orden.slice(0, 5), flojos: orden.slice(-5).reverse(), porDow };
}

/* ---------------- pantallas ---------------- */
const VISTAS_RES = [
  ["oper", "Operación"],
  ["dias", "Días fuertes y flojos"],
  ["personal", "Personal"],
  ["equidad", "Equidad y rotación"]
];

// Sub-pestañas del Resumen del mes y su botón de Excel.
const htmlSubRes = () =>
  `<div class="res-sub">` +
  `${VISTAS_RES.map(([k, t]) => `<button data-resv="${k}" class="${(APP.resVista || "oper") === k ? "act" : ""}">${t}</button>`).join("")}` +
  `<span style="flex:1"></span><button class="btn prim" id="bExcelRes">Descargar resumen del mes (Excel)</button>` +
  `</div>`;

// Conecta las sub-pestañas del Resumen del mes.
function bindSubRes() {
  document.querySelectorAll("[data-resv]").forEach(
    b =>
      (b.onclick = () => {
        APP.resVista = b.dataset.resv;
        render();
      })
  );
  const e = $("#bExcelRes");
  if (e) e.onclick = excelResumenMes;
  // Personal en los modos 2 y 3: los mismos controles de la auditoría (grupo, buscar, Excel, escribir GRUPO)
  const ao = $("#audOp");
  if (ao && APP.dia !== "PROG") {
    const X = auditoriaMesAbierto();
    if (X && X.A)
      bindCuerpoAud(
        ao,
        X.A,
        X.F,
        () => render(),
        v => {
          APP.audSoloOp = v;
        }
      );
  }
  document.querySelectorAll("#main [data-copias]").forEach(b => (b.onclick = abrirCopias));
}

// Barra de colores con las franjas en que entró una persona (madrugada, mañana, mediodía, noche).
const barraFr = fr => {
  const t = fr.reduce((a, b) => a + b, 0) || 1;
  return (
    `<div class="res-fr">` +
    `${fr.map((n, i) => (n ? `<span style="width:${(n / t) * 100}%;background:${FRANJAS[i][3]}" title="${FRANJAS[i][0]}: ${n}">${n}</span>` : "")).join("")}` +
    `</div>`
  );
};

const chipR = ([k, t]) => `<span class="cmp-chip ${k}">${esc(t)}</span>`;

// Leyenda de las franjas de entrada.
const legFr = () =>
  `<p class="nota res-leg">` +
  `${FRANJAS.map(([n, a, b, c]) => `<span><i style="background:${c}"></i><b>${n}</b> entra ${SC.hhmm(a)}–${SC.hhmm(b - 1)}</span>`).join("")}` +
  `</p>`;

// El contenido de cada sub-pestaña: días fuertes y flojos, personal, o equidad y rotación.
function htmlResumenVista(vista) {
  if (vista === "dias") {
    const D = datosDiasMes(),
      f1 = n => n.toFixed(1);
    const fila = x =>
      `<tr data-dia="${x.d}"><th scope="row">${DSEM[x.dow]} ${+x.d}</th><td class="num">${x.vuelos}</td>` +
      `<td class="num">${f1(x.demanda)}</td><td class="num">${x.turnos}</td><td class="num">${x.persOper ?? "—"}</td>` +
      `<td class="num">${x.grasa.toFixed(0)} %</td></tr>`;
    const tabla = (t, l) =>
      `<div class="panel"><h3>${t}</h3><table class="t-cmp"><thead><tr><th>Día</th><th>Vuelos</th>` +
      `<th>Horas que pide el manning</th><th>Turnos proyectados</th><th>Personas en operación</th><th>Grasa</th></tr>` +
      `</thead><tbody>${l.map(fila).join("")}</tbody></table></div>`;
    const dowO = [1, 2, 3, 4, 5, 6, 0];
    const semana =
      `<div class="panel"><h3>Promedio por día de la semana <span>para comparar lunes con lunes</span></h3>` +
      `<table class="t-cmp"><thead><tr><th>Día</th><th>Días en el mes</th><th>Vuelos</th>` +
      `<th>Horas que pide el manning</th><th>Turnos</th></tr></thead><tbody>` +
      `${dowO
        .filter(k => D.porDow[k])
        .map(k => {
          const x = D.porDow[k];
          return (
            `<tr><th scope="row">${DSEM_L[k][0] + DSEM_L[k].slice(1).toLowerCase()}</th><td class="num">${x.n}</td>` +
            `<td class="num">${f1(x.vuelos / x.n)}</td><td class="num">${f1(x.demanda / x.n)}</td><td class="num">` +
            `${f1(x.turnos / x.n)}</td></tr>`
          );
        })
        .join("")}` +
      `</tbody></table></div>`;
    return (
      `<div class="res-2">${tabla("Los 5 días más fuertes", D.fuertes)}${tabla("Los 5 días más flojos", D.flojos)}` +
      `</div>${semana}${tabla("Todos los días", D.dias)}`
    );
  }
  if (vista === "personal" && modoBase() !== 1) return htmlPersonalAud();
  const P = datosPersonalMes();
  const fuente = P.conOper
    ? "Horas de la copia de la operación (lo trabajado); las personas que no están en la copia, con la proyección."
    : "Todavía no hay copia de la programación de la base: las horas son las de la proyección.";
  if (vista === "personal") {
    const kp = (t, v, s, cl) => `<div class="cmp-kp"><span>${t}</span><b class="${cl}">${v}</b><small>${s}</small></div>`;
    const porSem = progCfg().porSemana,
      sob = P.filas.filter(x => x.sobre).length,
      t12 = P.filas.reduce((n, x) => n + x.t12, 0),
      c12 = P.filas.filter(x => x.t12).length,
      desc = P.filas.reduce((n, x) => n + x.desc, 0),
      nr = P.filas.filter(x => x.noRota).length;
    const filas = P.filas
      .map(
        x =>
          `<tr><th scope="row">${esc(x.p.nombre)}<br><small class="sub">${esc(NOMBRE_GRUPO[x.grupo] || x.grupo)}</small>` +
          `</th><td class="num">${x.hp.toFixed(1)}</td><td class="num"><b>${x.ho.toFixed(1)}</b>` +
          `${x.deOper ? "" : ` <small class="sub">proy.</small>`}</td><td class="num ${x.sobre ? "malo" : ""}">` +
          (`${!porSem ? `${redondear1(x.promS).toFixed(1)} h` : x.sobreH > 0 ? `+${x.sobreH.toFixed(1)} h <small class="sub">(${x.sobre} sem.)</small>` : "0"}` +
            `</td>`) +
          `<td class="num">${x.t12}${x.t12 ? ` <small class="sub">(máx. ${x.max12} seguidos)</small>` : ""}</td>` +
          `<td class="num">${x.maxSeg}</td><td class="num ${x.desc ? "malo" : ""}">` +
          `${x.entreCortos.length} de ${x.entre} <small class="sub">entre turnos</small><br>` +
          `${x.dCortos.length} de ${x.dTot} <small class="sub">semanales</small></td><td>${barraFr(x.fr)}</td><td>` +
          `${chipR(x.lectura)}</td></tr>`
      )
      .join("");
    return (
      `<div class="cmp-kg" style="padding:0;margin-bottom:12px">` +
      `${porSem ? kp(`Pasaron el tope de ${progCfg().topeSemana} h`, `${sob}`, `persona${sob === 1 ? "" : "s"}, al menos una semana`, "malo") : progCfg().tope === "promedio" ? kp(`Promedio de más de ${progCfg().topeSemana} h`, `${sob}`, `persona${sob === 1 ? "" : "s"}, por semana en el mes`, "malo") : kp("Promedio por semana", `${redondear1(P.filas.reduce((n, x) => n + x.promS, 0) / (P.filas.length || 1))} h`, "por persona en el mes", "")}${kp(`Turnos de ${progCfg().largoHoras} h o más`, t12, `entre ${c12} persona${c12 === 1 ? "" : "s"}`, "camb")}${(eT => kp("Descansos cortos", `${desc} de ${eT}`, `entre turnos (< ${progCfg().descansoMin} h) y semanales (< 24 h)`, "malo"))(P.filas.reduce((n, x) => n + x.entre + x.dTot, 0))}${kp("No rotaron", nr, `más del ${ROTA_MAX * 100} % en una franja`, "func")}` +
      `</div>
      <div class="panel"><h3>Por persona <span>${esc(fuente)}</span></h3>` +
      `<div class="desliza" style="max-height:none"><table class="t-cmp"><thead><tr><th>Persona</th>` +
      (`<th>Horas proy.</th><th>Horas oper.</th><th>${porSem ? "Sobre el tope" : "Promedio por semana"}</th>` +
        `<th>Turnos de ${progCfg().largoHoras} h o más</th>`) +
      `<th>Días seguidos máx.</th><th>Descansos cortos</th><th>Turnos por franja</th><th>Lectura</th></tr></thead>` +
      `<tbody>${filas}</tbody></table></div>${legFr()}</div>`
    );
  }
  const E = datosEquidad(P),
    pct = pctSigno;
  const filas = E.filas
    .map(
      x =>
        `<tr><th scope="row">${esc(x.p.nombre)}</th><td>${esc(NOMBRE_GRUPO[x.grupo] || x.grupo)}</td><td class="num">` +
        `${x.ho.toFixed(1)} <small class="sub">prom. ${x.prom.ho.toFixed(1)}</small></td>` +
        `<td class="num ${x.fuera ? (x.dif > 0 ? "malo" : "camb") : ""}">${pct(x.dif)}</td><td class="num">` +
        `${x.t12} <small class="sub">prom. ${x.prom.t12.toFixed(1)}</small></td><td class="num">` +
        `${x.dom} <small class="sub">prom. ${x.prom.dom.toFixed(1)}</small></td><td class="num">` +
        `${x.madrugadas} <small class="sub">prom. ${x.prom.mad.toFixed(1)}</small></td><td>${barraFr(x.fr)}</td><td>` +
        `${x.noRota ? chipR(["func", x.rotaTxt]) : ""}${x.noRota && x.fuera ? " " : ""}${x.fuera ? chipR([x.dif > 0 ? "malo" : "camb", x.dif > 0 ? "Más horas que su grupo" : "Menos horas que su grupo"]) : x.noRota ? "" : chipR(["bien", "Parejo"])}` +
        `</td></tr>`
    )
    .join("");
  return (
    `<div class="panel">` +
    `<h3>Equidad y rotación <span>cada persona contra el promedio de su grupo · fuera de ±${EQUIDAD_TOL * 100} % en horas se marca · ${esc(fuente)}` +
    `</span></h3><div class="desliza" style="max-height:none"><table class="t-cmp"><thead><tr><th>Persona</th>` +
    (`<th>Grupo</th><th>Horas</th><th>Contra el grupo</th><th>Turnos de 12 h</th><th>Domingos</th>` + `<th>Madrugadas</th>`) +
    `<th>Turnos por franja</th><th>Lectura</th></tr></thead><tbody>${filas}</tbody></table></div>${legFr()}</div>`
  );
}

// Modos 2 y 3: la auditoría de la programación de la base (copia de la operación) del mes abierto.
function auditoriaMesAbierto() {
  const F = fuenteProgOper();
  return F && F.D ? { A: datosAuditoria(baseRec(), F.D), F } : null;
}

// Resumen del mes → Personal en los modos 2 y 3: las reglas de la ficha aplicadas a la programación que hizo la base.
function htmlPersonalAud() {
  const X = auditoriaMesAbierto();
  if (!X || !X.A)
    return (
      `<div class="panel" style="padding:16px">` +
      `<p>Esta base está en el modo ${modoBase()}: el personal se revisa con la programación que hace la base. Todavía no hay una copia de esa programación enlazada.</p>` +
      `<button class="btn prim" data-copias="1">Copias de la operación</button></div>`
    );
  return `<div id="audOp">${htmlCuerpoAud(X.A, X.F, { dias: false, solo: !!APP.audSoloOp })}</div>`;
}

/* ---------------- Excel ---------------- */
// Excel del Resumen del mes: operación, días, personal y equidad.
async function excelResumenMes() {
  const wb = new ExcelJS.Workbook();
  const hoja = (nombre, enc, anchos) => titulosExcel(wb.addWorksheet(nombre), enc, anchos);
  const wo = hoja(
    "OPERACIÓN",
    [
      "DÍA",
      "VUELOS",
      "VUELOS COMPLETOS",
      "UNA SOLA POSICIÓN",
      "NO APARECEN",
      "PIEZAS SIN ASIGNAR",
      "HORAS EN TURNO",
      "HORAS ASIGNADAS",
      "TURNOS DE VUELO",
      "TURNOS DE CARGA",
      "TURNOS DE PERCNOTA",
      "POR CORREGIR",
      "ALERTAS"
    ],
    [10, 9, 12, 10, 10, 10, 10, 10, 10, 10, 10, 10, 9]
  );
  for (const d of diasDelMes()) {
    const c = val(d).cont,
      R = datosResumen(d);
    wo.addRow([
      `${diaSemana(APP.rec.mes, d)} ${+d}`,
      c.vuelos,
      c.completas,
      c.unaPos,
      c.noAparecen,
      c.piezasPendientes,
      +c.horasTurno.toFixed(2),
      +c.horasAsig.toFixed(2),
      c.turnosVuelo,
      c.turnosCarga,
      c.turnosPerc,
      R.rojo.length,
      R.ama.length
    ]);
  }
  const D = datosDiasMes();
  const wd = hoja(
    "DÍAS",
    [
      "DÍA",
      "DÍA DE LA SEMANA",
      "VUELOS",
      "HORAS QUE PIDE EL MANNING",
      "TURNOS PROYECTADOS",
      "PERSONAS EN OPERACIÓN",
      "GRASA %",
      "RANKING (1 = MÁS FUERTE)"
    ],
    [8, 12, 9, 14, 12, 12, 9, 12]
  );
  const rk = new Map([...D.dias].sort((a, b) => b.demanda - a.demanda).map((x, i) => [x.d, i + 1]));
  D.dias.forEach(x =>
    wd.addRow([
      +x.d,
      DSEM_L[x.dow],
      x.vuelos,
      +x.demanda.toFixed(2),
      x.turnos,
      x.persOper ?? "",
      +x.grasa.toFixed(1),
      rk.get(x.d)
    ])
  );
  const P = datosPersonalMes();
  // modos 2 y 3: personal = la programación de la base con las reglas de la ficha
  const Aud = modoBase() !== 1 ? (auditoriaMesAbierto() || {}).A : null;
  if (Aud) hojaAuditoria(wb, Aud);
  else hojaPersonalOper(hoja, P);
  if (!Aud && progCfg().porSemana) {
    const ws = hoja(
      "SEMANAS",
      ["PERSONA", ...P.sem.map(s => `${+s.dias[0].slice(8)}–${+s.dias[s.dias.length - 1].slice(8)} (tope ${s.tope})`)],
      [34, ...P.sem.map(() => 14)]
    );
    P.filas.forEach(x => {
      const r = ws.addRow([x.p.nombre, ...x.semanas.map(s => +s.h.toFixed(2))]);
      x.semanas.forEach((s, i) => {
        if (horasDeMas(s, s.h) > 0 && !esPercP(x.p)) r.getCell(i + 2).font = { bold: true, color: { argb: C.rojo } };
      });
    });
  }
  const E = datosEquidad(P);
  const we = hoja(
    "EQUIDAD",
    [
      "PERSONA",
      "GRUPO",
      "HORAS",
      "PROMEDIO DEL GRUPO",
      "DIFERENCIA %",
      "TURNOS ≥ 12 H",
      "PROM.",
      "DOMINGOS",
      "PROM.",
      "MADRUGADAS",
      "PROM.",
      "NO ROTÓ"
    ],
    [34, 16, 10, 12, 11, 10, 8, 10, 8, 11, 8, 9]
  );
  E.filas.forEach(x =>
    we.addRow([
      x.p.nombre,
      NOMBRE_GRUPO[x.grupo] || x.grupo,
      +x.ho.toFixed(2),
      +x.prom.ho.toFixed(2),
      Math.round(x.dif * 100),
      x.t12,
      +x.prom.t12.toFixed(1),
      x.dom,
      +x.prom.dom.toFixed(1),
      x.madrugadas,
      +x.prom.mad.toFixed(1),
      x.noRota ? "Sí" : ""
    ])
  );
  const buf = await wb.xlsx.writeBuffer();
  entregar(
    buf,
    `RESUMEN_MES_${SC.up(APP.rec.base)}_${APP.rec.mes}.xlsx`,
    APP.rec.base,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
}

// Hoja PERSONAL: resumen arriba, filas por gravedad (horas sobre el tope), columnas por tema con color según la regla,
// descansos contados contra su total y una lectura con todos los problemas. Quien no está en la copia va aparte.
function hojaPersonalOper(hoja, P) {
  const pc = progCfg(),
    r1 = redondear1,
    fmt = fechaDM;
  const ws = hoja(
    "PERSONAL",
    [
      "PERSONA",
      "GRUPO",
      "HORAS",
      "SOBRE EL TOPE (H)",
      pc.porSemana ? "SEMANA MÁS ALTA" : "PROMEDIO POR SEMANA",
      "DESCANSOS ENTRE TURNOS CORTOS (< " + pc.descansoMin + " H)",
      "DESCANSOS SEMANALES CORTOS (< 24 H)",
      "DÍAS SEGUIDOS MÁX.",
      "VECES CON 7 O MÁS DÍAS SEGUIDOS",
      "TURNOS DE " + pc.largoHoras + " H",
      "MÁX. " + pc.largoHoras + " H SEGUIDOS",
      "DOMINGOS",
      "FRANJA QUE MÁS HIZO",
      "HORAS VS SU GRUPO",
      "LECTURA"
    ],
    [32, 15, 8, 10, 16, 20, 20, 9, 11, 8, 9, 9, 18, 10, 60]
  );
  ws.getRow(1).height = 42;
  ws.getRow(1).eachCell(c => {
    c.alignment = { wrapText: true, vertical: "middle", horizontal: "center" };
  });
  ws.spliceRows(1, 0, [""]); // la fila 1 queda para el resumen; los títulos pasan a la 2
  const ROJO = "FFFBEBEB",
    AMA = "FFFFF1C2";
  const op = P.filas.filter(x => x.deOper),
    pr = P.filas.filter(x => !x.deOper);
  const prom = {};
  op.forEach(x => (prom[x.grupo] ||= []).push(x.ho));
  const promG = g => {
    const l = prom[g] || [];
    return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0;
  };
  const fila = x => {
    const fMax = Math.max(...x.fr),
      fI = x.fr.indexOf(fMax),
      pFr = x.turnos ? fMax / x.turnos : 0,
      pg = promG(x.grupo),
      dif = x.deOper && pg ? (x.ho - pg) / pg : null;
    const mn = l => r1(Math.min(...l.map(c => c.horas)));
    const v = [
      x.p.nombre,
      NOMBRE_GRUPO[x.grupo] || x.grupo,
      r1(x.ho),
      x.sobreH > 0 ? `+${r1(x.sobreH)}` : 0,
      !pc.porSemana ? `${r1(x.promS)} h` : x.semMax ? `${r1(x.semMax.h)} h (sem. del ${fmt(x.semMax.ini)})` : "",
      x.entre ? `${x.entreCortos.length} de ${x.entre}${x.entreCortos.length ? ` · mín. ${mn(x.entreCortos)} h` : ""}` : "—",
      x.dTot ? `${x.dCortos.length} de ${x.dTot}${x.dCortos.length ? ` · mín. ${mn(x.dCortos)} h` : ""}` : "—",
      x.maxSeg,
      x.corridos.length,
      x.t12,
      x.max12,
      x.dom,
      x.turnos ? `${FRANJAS[fI][0]} ${Math.round(pFr * 100)} %` : "—",
      dif === null ? "—" : `${dif > 0 ? "+" : ""}${Math.round(dif * 100)} %`,
      x.deOper || !op.length ? x.lectura[1] : `Proyección: ${x.lectura[1]}`
    ];
    const r = ws.addRow(v);
    r.eachCell({ includeEmpty: true }, c => {
      c.border = borde;
      c.alignment = { vertical: "top", wrapText: true };
    });
    const pinta = (col, color) => {
      r.getCell(col).fill = relleno(color);
    };
    if (x.sobreH > 0) {
      pinta(4, ROJO);
      pinta(5, ROJO);
    }
    if (x.entreCortos.length) pinta(6, AMA);
    if (x.dCortos.length) pinta(7, AMA);
    if (x.maxSeg >= 7) pinta(8, ROJO);
    if (x.corridos.length) pinta(9, ROJO);
    if (x.max12 > pc.largosMax) pinta(11, ROJO);
    if (x.noRota) pinta(13, AMA);
    if (dif !== null && Math.abs(dif) > 0.1) pinta(14, AMA);
    pinta(15, x.lectura[0] === "malo" ? ROJO : x.lectura[0] === "camb" ? AMA : "FFE5F4E4");
  };
  op.forEach(fila);
  if (pr.length && op.length) {
    const r = ws.addRow(["No están en la copia de la base: datos de la proyección (no se comparan con los de arriba)"]);
    ws.mergeCells(r.number, 1, r.number, 15);
    r.getCell(1).font = { bold: true };
    r.getCell(1).fill = relleno("FFE9ECF1");
  }
  pr.forEach(fila);
  // resumen arriba (la fila de títulos pasa a la 2)
  const L = op.length ? op : pr,
    n = l => l.length;
  const tope = L.filter(x => x.sobreH > 0),
    exc = tope.reduce((a, x) => a + x.sobreH, 0);
  const eT = L.reduce((a, x) => a + x.entre, 0),
    eC = L.reduce((a, x) => a + x.entreCortos.length, 0),
    dT = L.reduce((a, x) => a + x.dTot, 0),
    dC = L.reduce((a, x) => a + x.dCortos.length, 0);
  const txt = `${op.length ? "Operación" : "Proyección"} · ${pc.porSemana ? `${n(tope)} de ${n(L)} personas pasan el tope de ${pc.topeSemana} h · exceso total ${r1(exc)} h · promedio ${n(tope) ? r1(exc / n(tope)) : 0} h por persona · ` : pc.tope === "promedio" ? `${n(tope)} de ${n(L)} personas pasan el promedio de ${pc.topeSemana} h por semana · ` : ""}${eC} de ${eT} descansos entre turnos cortos · ${dC} de ${dT} descansos semanales cortos · ${personasTxt(n(L.filter(x => x.max12 > pc.largosMax)))} con más de ${pc.largosMax} turnos de ${pc.largoHoras} h seguidos · ${personasTxt(n(L.filter(x => x.corridos.length)))} con 7 o más días seguidos`;
  ws.getRow(1).getCell(1).value = txt;
  ws.mergeCells(1, 1, 1, 15);
  const c1 = ws.getRow(1).getCell(1);
  c1.font = { bold: true };
  c1.fill = relleno("FFE9ECF1");
  c1.alignment = { wrapText: true, vertical: "middle" };
  ws.getRow(1).height = 32;
  ws.views = [{ state: "frozen", ySplit: 2 }];
}
