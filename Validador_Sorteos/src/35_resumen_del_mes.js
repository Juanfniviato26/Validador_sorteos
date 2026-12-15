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

const FRANJAS = [["Madrugada", 0, 7 * 60, "#1f4e8c"], ["Mañana", 7 * 60, 12 * 60, "#5b8fd1"], ["Mediodía", 12 * 60, 16 * 60, "#e0a43a"], ["Tarde-noche", 16 * 60, 1440, "#7a4a12"]];
const franjaDe = ini => FRANJAS.findIndex(([, a, b]) => (ini % 1440) >= a && (ini % 1440) < b);
const ROTA_MAX = 0.75;          // más de este porcentaje en una sola franja = no rotó
const EQUIDAD_TOL = 0.15;       // ±15 % del promedio del grupo

// Turno de una persona un día: de la copia de la operación si está leída y la persona está ahí; si no, de la proyección.
function turnoPersona(p, iso, X) {
  const fo = X && X.get(p.id);
  if (fo) { const c = fo.celdas[iso]; return c && c.tipo === "turno" && c.ti ? { t: c.ti, oper: true } : { t: null, oper: true }; }
  const inf = infoCelda(p.id, iso);
  return { t: inf && inf.t && ["turno", "manual", "curso"].includes(inf.tipo) ? inf.t : null, oper: false };
}
function datosPersonalMes() {
  const pc = progCfg(), V = validarProg(), isos = diasDelMes().map(d => fechaISO(APP.rec.mes, d));
  const Xo = opProgPersonas(), X = Xo ? new Map(Xo.filas.filter(f => f.p).map(f => [f.p.id, f])) : null;
  const sem = semanasMes();
  const out = activas().filter(p => !tiposDe(p).includes("NO OPERATIVO")).map(p => {
    let hp = 0, ho = 0, t12 = 0, r12 = 0, max12 = 0, seg = 0, maxSeg = 0, dom = 0, turnos = 0, deOper = false;
    const fr = [0, 0, 0, 0], porIso = {};
    for (const iso of isos) {
      const inf = infoCelda(p.id, iso);
      if (inf && inf.t && ["turno", "manual", "curso"].includes(inf.tipo)) hp += inf.t.dur / 60;
      const x = turnoPersona(p, iso, X); if (x.oper) deOper = true;
      porIso[iso] = x.t ? x.t.dur / 60 : 0;
      if (x.t) {
        ho += x.t.dur / 60; turnos++; seg++; maxSeg = Math.max(maxSeg, seg);
        const f = franjaDe(x.t.ini); if (f >= 0) fr[f]++;
        if (x.t.dur >= pc.largoHoras * 60) { t12++; r12++; max12 = Math.max(max12, r12); } else r12 = 0;
        if (dowISO(iso) === 0) dom++;
      } else { seg = 0; r12 = 0; }
    }
    const semanas = sem.map(s => ({ ini: s.ini, h: s.dias.reduce((n, i) => n + (porIso[i] || 0), 0), tope: s.tope }));
    const sobre = semanas.filter(s => s.h > s.tope + 1e-6).length;
    const desc = V.casos.filter(c => c.p.id === p.id).length;
    const fMax = Math.max(...fr), fIdx = fr.indexOf(fMax), noRota = turnos >= 8 && fMax / turnos > ROTA_MAX;
    const rotaTxt = noRota ? `No rotó: ${Math.round(fMax / turnos * 100)} % ${FRANJAS[fIdx][0].toLowerCase()}` : "";
    let lectura = ["bien", "Parejo"];
    if (sobre) lectura = ["malo", `${sobre} semana${sobre > 1 ? "s" : ""} sobre el tope`];
    else if (desc) lectura = ["malo", `${desc} descanso${desc > 1 ? "s" : ""} insuficiente${desc > 1 ? "s" : ""}`];
    else if (noRota) lectura = ["func", rotaTxt];
    return { p, grupo: grupoCob(p), rotaTxt, hp, ho, deOper, turnos, t12, max12, maxSeg, dom, fr, sobre, semanas, desc, noRota, lectura, madrugadas: fr[0] };
  });
  const peso = x => (x.sobre ? 100 : 0) + x.desc * 10 + (x.noRota ? 5 : 0) + x.t12;
  out.sort((a, b) => peso(b) - peso(a) || b.ho - a.ho);
  return { filas: out, conOper: !!X, sem };
}
// Equidad: cada persona contra el promedio de su grupo (horas, turnos de 12 h, domingos, madrugadas).
function datosEquidad(P) {
  const grupos = {};
  P.filas.forEach(x => (grupos[x.grupo] ||= []).push(x));
  const prom = {};
  for (const [g, l] of Object.entries(grupos)) prom[g] = { n: l.length, ho: l.reduce((a, x) => a + x.ho, 0) / l.length, t12: l.reduce((a, x) => a + x.t12, 0) / l.length, dom: l.reduce((a, x) => a + x.dom, 0) / l.length, mad: l.reduce((a, x) => a + x.madrugadas, 0) / l.length };
  const filas = P.filas.map(x => {
    const m = prom[x.grupo], dif = m.ho ? (x.ho - m.ho) / m.ho : 0;
    return Object.assign({}, x, { prom: m, dif, fuera: Math.abs(dif) > EQUIDAD_TOL });
  }).sort((a, b) => a.grupo.localeCompare(b.grupo) || b.dif - a.dif);
  return { filas, prom };
}
// Días del mes: vuelos, demanda (horas que pide el manning), turnos, personas y grasa.
function datosDiasMes() {
  const out = diasDelMes().map(d => {
    const v = val(d), vs = vuelosDia(d).filter(x => !x.cancelado && !x.excluido), g = horasGrasa(d);
    const demanda = vs.reduce((n, x) => n + (x.need || []).reduce((a, b) => a + b, 0), 0) / 4;
    const I = typeof interpretarDia === "function" ? interpretarDia(d) : null;
    const persOper = I ? I.filas.filter(f => !f.ant && f.horario && (SC.leerHorario(f.horario, false, cfg()).valido)).length : null;
    return { d, dow: dowISO(fechaISO(APP.rec.mes, d)), vuelos: vs.length, demanda, turnos: v.cont.turnosVuelo + v.cont.turnosCarga + v.cont.turnosPerc, persOper, grasa: g.total ? g.pct : 0 };
  });
  const porDow = {};
  out.forEach(x => { const k = x.dow; (porDow[k] ||= { n: 0, vuelos: 0, demanda: 0, turnos: 0 }); porDow[k].n++; porDow[k].vuelos += x.vuelos; porDow[k].demanda += x.demanda; porDow[k].turnos += x.turnos; });
  const orden = [...out].sort((a, b) => b.demanda - a.demanda);
  return { dias: out, fuertes: orden.slice(0, 5), flojos: orden.slice(-5).reverse(), porDow };
}

/* ---------------- pantallas ---------------- */
const VISTAS_RES = [["oper", "Operación"], ["dias", "Días fuertes y flojos"], ["personal", "Personal"], ["equidad", "Equidad y rotación"]];
const htmlSubRes = () => `<div class="res-sub">${VISTAS_RES.map(([k, t]) => `<button data-resv="${k}" class="${(APP.resVista || "oper") === k ? "act" : ""}">${t}</button>`).join("")}<span style="flex:1"></span><button class="btn prim" id="bExcelRes">Descargar resumen del mes (Excel)</button></div>`;
function bindSubRes() {
  document.querySelectorAll("[data-resv]").forEach(b => b.onclick = () => { APP.resVista = b.dataset.resv; render(); });
  const e = $("#bExcelRes"); if (e) e.onclick = excelResumenMes;
}
const barraFr = fr => { const t = fr.reduce((a, b) => a + b, 0) || 1; return `<div class="res-fr">${fr.map((n, i) => n ? `<span style="width:${n / t * 100}%;background:${FRANJAS[i][3]}" title="${FRANJAS[i][0]}: ${n}">${n}</span>` : "").join("")}</div>`; };
const chipR = ([k, t]) => `<span class="cmp-chip ${k}">${esc(t)}</span>`;
const legFr = () => `<p class="nota res-leg">${FRANJAS.map(([n, a, b, c]) => `<span><i style="background:${c}"></i><b>${n}</b> entra ${SC.hhmm(a)}–${SC.hhmm(b - 1)}</span>`).join("")}</p>`;
function htmlResumenVista(vista) {
  if (vista === "dias") {
    const D = datosDiasMes(), f1 = n => n.toFixed(1);
    const fila = x => `<tr data-dia="${x.d}"><th scope="row">${DSEM[x.dow]} ${+x.d}</th><td class="num">${x.vuelos}</td><td class="num">${f1(x.demanda)}</td><td class="num">${x.turnos}</td><td class="num">${x.persOper ?? "—"}</td><td class="num">${x.grasa.toFixed(0)} %</td></tr>`;
    const tabla = (t, l) => `<div class="panel"><h3>${t}</h3><table class="t-cmp"><thead><tr><th>Día</th><th>Vuelos</th><th>Horas que pide el manning</th><th>Turnos proyectados</th><th>Personas en operación</th><th>Grasa</th></tr></thead><tbody>${l.map(fila).join("")}</tbody></table></div>`;
    const dowO = [1, 2, 3, 4, 5, 6, 0];
    const semana = `<div class="panel"><h3>Promedio por día de la semana <span>para comparar lunes con lunes</span></h3><table class="t-cmp"><thead><tr><th>Día</th><th>Días en el mes</th><th>Vuelos</th><th>Horas que pide el manning</th><th>Turnos</th></tr></thead><tbody>${dowO.filter(k => D.porDow[k]).map(k => { const x = D.porDow[k]; return `<tr><th scope="row">${DSEM_L[k][0] + DSEM_L[k].slice(1).toLowerCase()}</th><td class="num">${x.n}</td><td class="num">${f1(x.vuelos / x.n)}</td><td class="num">${f1(x.demanda / x.n)}</td><td class="num">${f1(x.turnos / x.n)}</td></tr>`; }).join("")}</tbody></table></div>`;
    return `<div class="res-2">${tabla("Los 5 días más fuertes", D.fuertes)}${tabla("Los 5 días más flojos", D.flojos)}</div>${semana}${tabla("Todos los días", D.dias)}`;
  }
  const P = datosPersonalMes();
  const fuente = P.conOper ? "Horas de la copia de la operación (lo trabajado); las personas que no están en la copia, con la proyección." : "Todavía no hay copia de la programación de la base: las horas son las de la proyección.";
  if (vista === "personal") {
    const kp = (t, v, s, cl) => `<div class="cmp-kp"><span>${t}</span><b class="${cl}">${v}</b><small>${s}</small></div>`;
    const sob = P.filas.filter(x => x.sobre).length, t12 = P.filas.reduce((n, x) => n + x.t12, 0), c12 = P.filas.filter(x => x.t12).length, desc = P.filas.reduce((n, x) => n + x.desc, 0), nr = P.filas.filter(x => x.noRota).length;
    const filas = P.filas.map(x => `<tr><th scope="row">${esc(x.p.nombre)}<br><small class="sub">${esc(NOMBRE_GRUPO[x.grupo] || x.grupo)}</small></th><td class="num">${x.hp.toFixed(1)}</td><td class="num"><b>${x.ho.toFixed(1)}</b>${x.deOper ? "" : ` <small class="sub">proy.</small>`}</td><td class="num ${x.sobre ? "malo" : ""}">${x.sobre}</td><td class="num">${x.t12}${x.t12 ? ` <small class="sub">(máx. ${x.max12} seguidos)</small>` : ""}</td><td class="num">${x.maxSeg}</td><td class="num ${x.desc ? "malo" : ""}">${x.desc}</td><td>${barraFr(x.fr)}</td><td>${chipR(x.lectura)}</td></tr>`).join("");
    return `<div class="cmp-kg" style="padding:0;margin-bottom:12px">${kp(`Pasaron el tope de ${progCfg().topeSemana} h`, `${sob}`, `persona${sob === 1 ? "" : "s"}, al menos una semana`, "malo")}${kp(`Turnos de ${progCfg().largoHoras} h o más`, t12, `entre ${c12} persona${c12 === 1 ? "" : "s"}`, "camb")}${kp("Descansos insuficientes", desc, "casos en el mes", "malo")}${kp("No rotaron", nr, `más del ${ROTA_MAX * 100} % en una franja`, "func")}</div>
      <div class="panel"><h3>Por persona <span>${esc(fuente)}</span></h3><div class="desliza" style="max-height:none"><table class="t-cmp"><thead><tr><th>Persona</th><th>Horas proy.</th><th>Horas oper.</th><th>Semanas sobre el tope</th><th>Turnos de ${progCfg().largoHoras} h o más</th><th>Días seguidos máx.</th><th>Descansos insuf.</th><th>Turnos por franja</th><th>Lectura</th></tr></thead><tbody>${filas}</tbody></table></div>${legFr()}</div>`;
  }
  const E = datosEquidad(P), pct = n => `${n > 0 ? "+" : ""}${Math.round(n * 100)} %`;
  const filas = E.filas.map(x => `<tr><th scope="row">${esc(x.p.nombre)}</th><td>${esc(NOMBRE_GRUPO[x.grupo] || x.grupo)}</td><td class="num">${x.ho.toFixed(1)} <small class="sub">prom. ${x.prom.ho.toFixed(1)}</small></td><td class="num ${x.fuera ? (x.dif > 0 ? "malo" : "camb") : ""}">${pct(x.dif)}</td><td class="num">${x.t12} <small class="sub">prom. ${x.prom.t12.toFixed(1)}</small></td><td class="num">${x.dom} <small class="sub">prom. ${x.prom.dom.toFixed(1)}</small></td><td class="num">${x.madrugadas} <small class="sub">prom. ${x.prom.mad.toFixed(1)}</small></td><td>${barraFr(x.fr)}</td><td>${x.noRota ? chipR(["func", x.rotaTxt]) : ""}${x.noRota && x.fuera ? " " : ""}${x.fuera ? chipR([x.dif > 0 ? "malo" : "camb", x.dif > 0 ? "Más horas que su grupo" : "Menos horas que su grupo"]) : (x.noRota ? "" : chipR(["bien", "Parejo"]))}</td></tr>`).join("");
  return `<div class="panel"><h3>Equidad y rotación <span>cada persona contra el promedio de su grupo · fuera de ±${EQUIDAD_TOL * 100} % en horas se marca · ${esc(fuente)}</span></h3><div class="desliza" style="max-height:none"><table class="t-cmp"><thead><tr><th>Persona</th><th>Grupo</th><th>Horas</th><th>Contra el grupo</th><th>Turnos de 12 h</th><th>Domingos</th><th>Madrugadas</th><th>Turnos por franja</th><th>Lectura</th></tr></thead><tbody>${filas}</tbody></table></div>${legFr()}</div>`;
}

/* ---------------- Excel ---------------- */
async function excelResumenMes() {
  const wb = new ExcelJS.Workbook();
  const hoja = (nombre, enc, anchos) => {
    const ws = wb.addWorksheet(nombre, { views: [{ state: "frozen", ySplit: 1 }] });
    enc.forEach((t, i) => { const c = ws.getRow(1).getCell(i + 1); c.value = t; c.fill = relleno(C.marino); c.font = { bold: true, color: { argb: C.blanco } }; c.border = borde; ws.getColumn(i + 1).width = anchos[i]; });
    return ws;
  };
  const wo = hoja("OPERACIÓN", ["DÍA", "VUELOS", "POSICIONES COMPLETAS", "UNA SOLA POSICIÓN", "NO APARECEN", "PIEZAS SIN ASIGNAR", "HORAS EN TURNO", "HORAS ASIGNADAS", "TURNOS DE VUELO", "TURNOS DE CARGA", "TURNOS DE PERCNOTA", "ALERTAS"], [10, 9, 12, 10, 10, 10, 10, 10, 10, 10, 10, 9]);
  for (const d of diasDelMes()) { const v = val(d), c = v.cont; wo.addRow([`${diaSemana(APP.rec.mes, d)} ${+d}`, c.vuelos, c.completas, c.unaPos, c.noAparecen, c.piezasPendientes, +c.horasTurno.toFixed(2), +c.horasAsig.toFixed(2), c.turnosVuelo, c.turnosCarga, c.turnosPerc, v.alertas.length]); }
  const D = datosDiasMes();
  const wd = hoja("DÍAS", ["DÍA", "DÍA DE LA SEMANA", "VUELOS", "HORAS QUE PIDE EL MANNING", "TURNOS PROYECTADOS", "PERSONAS EN OPERACIÓN", "GRASA %", "RANKING (1 = MÁS FUERTE)"], [8, 12, 9, 14, 12, 12, 9, 12]);
  const rk = new Map([...D.dias].sort((a, b) => b.demanda - a.demanda).map((x, i) => [x.d, i + 1]));
  D.dias.forEach(x => wd.addRow([+x.d, DSEM_L[x.dow], x.vuelos, +x.demanda.toFixed(2), x.turnos, x.persOper ?? "", +x.grasa.toFixed(1), rk.get(x.d)]));
  const P = datosPersonalMes();
  const wp = hoja("PERSONAL", ["PERSONA", "GRUPO", "HORAS PROYECTADAS", "HORAS OPERACIÓN", "FUENTE", "SEMANAS SOBRE EL TOPE", "TURNOS ≥ " + progCfg().largoHoras + " H", "MÁX. SEGUIDOS ≥ " + progCfg().largoHoras + " H", "DÍAS SEGUIDOS MÁX.", "DESCANSOS INSUFICIENTES", "DOMINGOS", ...FRANJAS.map(f => f[0].toUpperCase()), "LECTURA"], [34, 16, 11, 11, 11, 11, 10, 10, 10, 12, 9, 10, 10, 10, 11, 30]);
  P.filas.forEach(x => wp.addRow([x.p.nombre, NOMBRE_GRUPO[x.grupo] || x.grupo, +x.hp.toFixed(2), +x.ho.toFixed(2), x.deOper ? "Operación" : "Proyección", x.sobre, x.t12, x.max12, x.maxSeg, x.desc, x.dom, ...x.fr, x.lectura[1]]));
  const ws = hoja("SEMANAS", ["PERSONA", ...P.sem.map(s => `${+s.dias[0].slice(8)}–${+s.dias[s.dias.length - 1].slice(8)} (tope ${s.tope})`)], [34, ...P.sem.map(() => 14)]);
  P.filas.forEach(x => { const r = ws.addRow([x.p.nombre, ...x.semanas.map(s => +s.h.toFixed(2))]); x.semanas.forEach((s, i) => { if (s.h > s.tope + 1e-6) r.getCell(i + 2).font = { bold: true, color: { argb: C.rojo } }; }); });
  const E = datosEquidad(P);
  const we = hoja("EQUIDAD", ["PERSONA", "GRUPO", "HORAS", "PROMEDIO DEL GRUPO", "DIFERENCIA %", "TURNOS ≥ 12 H", "PROM.", "DOMINGOS", "PROM.", "MADRUGADAS", "PROM.", "NO ROTÓ"], [34, 16, 10, 12, 11, 10, 8, 10, 8, 11, 8, 9]);
  E.filas.forEach(x => we.addRow([x.p.nombre, NOMBRE_GRUPO[x.grupo] || x.grupo, +x.ho.toFixed(2), +x.prom.ho.toFixed(2), Math.round(x.dif * 100), x.t12, +x.prom.t12.toFixed(1), x.dom, +x.prom.dom.toFixed(1), x.madrugadas, +x.prom.mad.toFixed(1), x.noRota ? "Sí" : ""]));
  const buf = await wb.xlsx.writeBuffer();
  entregar(buf, `RESUMEN_MES_${SC.up(APP.rec.base)}_${APP.rec.mes}.xlsx`, APP.rec.base, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
