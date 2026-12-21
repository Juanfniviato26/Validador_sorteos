/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 38 · Programación de la operación: celdas grandes y resumen en Excel
   ──────────────────────────────────────────────────────────────────────────
   1. Comparar de la programación: la misma grilla con celdas grandes. Si el turno es igual se ve una vez;
      si cambió, "P:" (proyección) arriba y "O:" (operación) abajo, con color por tipo de cambio, y los
      vuelos que esa persona cubrió ese día según el sorteo (operación y proyección). Sin deducciones.
   2. Excel de la comparativa: el resumen del mes calculado sobre lo que hizo la operación, con la
      proyección al lado: tope semanal, turnos de 12 h (más y menos), descanso corrido (regla 6x1: 7 o más
      días seguidos trabajando), descanso corto entre turnos, equidad (de más y de menos) por grupo.
   Las dos versiones se leen igual (proyección leída con el mismo escáner, capítulo 36) y se emparejan por
   cédula, código o nombre (filasComunes).
   Usa:  PAREJAS / proyLista / filasComunes / normCelda / contarProg (36-37), tiempos (14), semanasMes (34).
   Deja: claseCambioProg, vuelosSorteoPorPersona, LEYENDA_CMP_PROG, datosOperProg, hojasOperProg.
   ══════════════════════════════════════════════════════════════════════════ */

// Clase de un texto de programación: vacio, descanso, ausencia, curso, turno u otro.
function claseProg(t) {
  const u = normCelda(t);
  if (!u) return "vacio";
  if (u === "D") return "descanso";
  if (progCfg().ausencias.map(SC.up).some(a => u.startsWith(a))) return "ausencia";
  if (/CURSO/.test(u)) return "curso";
  return tiempos(t) ? "turno" : "otro";
}
// Tipo de cambio de una celda (para el color en Comparar).
function claseCambioProg(tp, to) {
  const cp = claseProg(tp), co = claseProg(to);
  if (co === "ausencia") return "cmp-aus";
  if (co === "turno" && cp !== "turno") return "cmp-nuevo";
  if (cp === "turno" && (co === "descanso" || co === "vacio")) return "cmp-desc";
  return "cmp-turno";
}
const LEYENDA_CMP_PROG = `<div class="leyenda-p"><span class="pc turno tv">Igual a la proyección</span><span class="pc op-cambia cmp-turno"><span class="pp">P: proyección</span><span class="po">O: cambió el turno</span></span><span class="pc op-cambia cmp-aus">Ausencia</span><span class="pc op-cambia cmp-nuevo">Trabajó sin estar proyectado</span><span class="pc op-cambia cmp-desc">Quedó en descanso o sin turno</span></div>`;
// Vuelos de cada persona en el sorteo de un día, en la operación (O) y en la proyección (P), por llave de persona
// (id del personal o nombre). El sorteo se interpreta con las mismas reglas en los dos lados (capítulos 33 y 37).
function vuelosSorteoPorPersona() {
  const cache = {};
  const porDia = (d, lado) => {
    const k = lado + d; if (k in cache) return cache[k];
    let I = null;
    if (lado === "O") I = interpretarDia(d);
    else { const P = proyLista("sorteo"); I = P && P.dias && P.dias[d] ? interpretarFilas(d, P.dias[d]) : null; }
    if (!I) return (cache[k] = null);
    const cod = Object.fromEntries(vuelosDia(d).map(v => [v.id, v.codigo])), m = new Map();
    I.filas.forEach(f => {
      const kk = !f.ant && llavePer(f); if (!kk) return;
      const e = m.get(kk) || { consec: f.consec, horario: f.horario, vuelos: [], fids: [], idx: I.filas.indexOf(f) };
      vuelosFila(f).forEach(fid => { const c = cod[fid]; if (c && !e.vuelos.includes(c)) { e.vuelos.push(c); e.fids.push(fid); } });
      m.set(kk, e);
    });
    return (cache[k] = m);
  };
  // undefined = no hay sorteo de ese lado; null = la persona no aparece en ese sorteo
  return (llave, iso) => { if (!llave || !enMes(iso)) return null; const d = iso.slice(8), o = porDia(d, "O"), p = porDia(d, "P"); return { O: o ? o.get(llave) || null : undefined, P: p ? p.get(llave) || null : undefined }; };
}
const llaveProgFila = f => (f.p ? "P:" + f.p.id : f.nombre ? "N:" + normNombre(f.nombre) : "");
const txtVuelosSorteo = (t, e) => (e === undefined ? "" : e ? `${t}: consecutivo ${e.consec || "?"} · ${e.horario || "sin horario"} · ${e.vuelos.length ? "vuelos " + e.vuelos.join(", ") : "sin vuelos"}` : `${t}: no aparece en el sorteo de ese día`);
// Para el Excel: [vuelos en la operación, vuelos proyectados] de un cambio de la programación.
function vuelosCambioProg(x, vs) {
  const X = opProgPersonas(), f = X && X.filas[x.idx], V = f && vs(llaveProgFila(f), x.iso);
  if (!V) return ["", ""];
  const t = e => (e === undefined ? "" : e ? (e.vuelos.join(", ") || "sin vuelos") : "no aparece en el sorteo");
  return [t(V.O), t(V.P)];
}

// Textos de la proyección por fila de la copia (índice → { fecha: texto }), emparejados por cédula / código / nombre.
function proyProgPorFila() {
  const P = proyLista("prog"), op = opRec().prog; if (!P || !op || !op.filas) return null;
  const mapP = new Map(filasComunes("prog", P.filas).map(x => [x.llave, x.idx])), out = {};
  filasComunes("prog", op.filas).forEach(o => { const pi = mapP.get(o.llave); out[o.idx] = pi === undefined ? {} : P.filas[pi].celdas || {}; });
  return out;
}

/* ---------------- métricas por persona (proyección y operación, con las mismas reglas) ---------------- */
const diaSig = iso => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
function metricasProg(textos, isosMes) {
  // incluye los días anteriores al mes que traiga el libro, para los días seguidos que vienen del mes pasado
  const pc = progCfg(), enMesSet = new Set(isosMes), isos = [...new Set([...Object.keys(textos), ...isosMes])].sort();
  const m = { horas: 0, turnos: 0, t12: 0, max12: 0, D: 0, aus: 0, maxSeg: 0, corridos: [], cortos: [], porIso: {}, entre: 0, dTot: 0, dCortos: [] };
  let seg = 0, ini = null, r12 = 0, prev = null, ultT = null, dPend = null;   // último turno y primer D desde él
  const cerrar = fin => { if (seg >= 7 && isos.filter(i => i >= ini && i <= fin).some(i => enMesSet.has(i))) m.corridos.push({ desde: ini, hasta: fin, dias: seg }); };
  isos.forEach((iso, k) => {
    const t = textos[iso] || "", cl = claseProg(t), T = cl === "turno" ? tiempos(t) : null, trabaja = cl === "turno" || cl === "curso";
    if (enMesSet.has(iso)) {
      if (T) { m.horas += T.dur / 60; m.turnos++; m.porIso[iso] = T.dur / 60; if (T.dur >= pc.largoHoras * 60) { m.t12++; r12++; m.max12 = Math.max(m.max12, r12); } else r12 = 0; } else r12 = 0;
      if (cl === "descanso") m.D++;
      if (cl === "ausencia") m.aus++;
    }
    // días seguidos trabajando (regla 6x1: el 7.º día debe ser descanso)
    if (trabaja) { if (!seg) ini = iso; seg++; m.maxSeg = Math.max(m.maxSeg, seg); }
    else { if (seg) cerrar(isos[k - 1]); seg = 0; }
    // descanso entre turnos (días seguidos): menos de las horas mínimas entre la salida y la siguiente entrada
    if (T && prev && prev.T && diaSig(prev.iso) === iso && enMesSet.has(iso)) {
      const libre = (T.ini + 1440 - prev.T.fin) / 60;
      m.entre++;
      if (libre < pc.descansoMin) m.cortos.push({ iso, sale: SC.hhmm(prev.T.fin % 1440), entra: SC.hhmm(T.ini % 1440), horas: Math.round(libre * 10) / 10 });
    }
    // descanso semanal (D): desde la salida del último turno antes del D hasta la entrada siguiente, mínimo 24 h
    if (cl === "descanso" && !dPend) dPend = iso;
    if (T) {
      if (dPend && ultT && enMesSet.has(dPend)) {
        const dias = Math.round((Date.parse(iso + "T12:00:00Z") - Date.parse(ultT.iso + "T12:00:00Z")) / 864e5);
        const libre = (dias * 1440 + T.ini - ultT.T.fin) / 60;
        m.dTot++;
        if (libre < 24) m.dCortos.push({ iso: dPend, sale: (isoS => `${SC.hhmm(ultT.T.fin % 1440)} del ${+isoS.slice(8)}/${+isoS.slice(5, 7)}`)(ultT.T.fin >= 1440 ? diaSig(ultT.iso) : ultT.iso), entra: `${SC.hhmm(T.ini % 1440)} del ${+iso.slice(8)}/${+iso.slice(5, 7)}`, horas: Math.round(libre * 10) / 10 });
      }
      dPend = null; ultT = { iso, T };
    }
    prev = { iso, T };
  });
  if (seg) cerrar(isos[isos.length - 1]);
  return m;
}
// Personas de la copia emparejadas con la proyección, con métricas de las dos versiones.
async function datosOperProg() {
  const op = opRec().prog; if (!op || !op.filas) return null;
  await parejas("prog");
  const P = proyLista("prog"); if (!P) return null;
  const isosMes = diasDelMes().map(d => fechaISO(APP.rec.mes, d)), sem = semanasMes();
  const kP = filasComunes("prog", P.filas), mapP = new Map(kP.map(x => [x.llave, x]));
  const X = opProgPersonas(), porIdx = new Map((X ? X.filas : []).map((f, i) => [i, f]));

  const filas = filasComunes("prog", op.filas).map(o => {
    const p = mapP.get(o.llave), fx = porIdx.get(o.idx), per = fx && fx.p;
    const tO = op.filas[o.idx].celdas || {}, tP = p ? P.filas[p.idx].celdas || {} : {};
    const mo = metricasProg(tO, isosMes), mp = metricasProg(tP, isosMes);
    const semanas = sem.map(s => ({ ini: s.ini, dias: s.dias.length, tope: s.tope, hp: s.dias.reduce((n, i) => n + (mp.porIso[i] || 0), 0), ho: s.dias.reduce((n, i) => n + (mo.porIso[i] || 0), 0) }));
    const cambios = isosMes.filter(i => normCelda(tO[i]) !== normCelda(tP[i])).length;
    return { nombre: o.nombre || o.etq, grupo: per ? grupoCob(per) : "Sin personal", mo, mp, semanas, sobreO: semanas.filter(s => s.ho > s.tope + 1e-6).length, sobreP: semanas.filter(s => s.hp > s.tope + 1e-6).length, cambios, enProy: !!p };
  });
  // equidad por grupo (solo quien trabajó algo en la operación)
  const grupos = {};
  filas.filter(f => f.mo.turnos).forEach(f => (grupos[f.grupo] ||= []).push(f));
  const prom = Object.fromEntries(Object.entries(grupos).map(([g, l]) => [g, { n: l.length, h: l.reduce((a, f) => a + f.mo.horas, 0) / l.length, t: l.reduce((a, f) => a + f.mo.turnos, 0) / l.length }]));
  filas.forEach(f => {
    const m = prom[f.grupo];
    f.difH = m && m.h ? (f.mo.horas - m.h) / m.h : 0; f.difT = m && m.t ? (f.mo.turnos - m.t) / m.t : 0;
    f.equidad = !f.mo.turnos ? "Sin turnos en la operación" : f.difH > EQUIDAD_TOL ? "Trabajó de más" : f.difH < -EQUIDAD_TOL ? "Trabajó de menos" : "Parejo";
  });
  return { filas, sem, prom };
}

/* ---------------- hojas del Excel de la comparativa ---------------- */
async function hojasOperProg(wb, hoja) {
  const D = await datosOperProg(); if (!D) return false;
  const r1 = n => Math.round(n * 10) / 10, F = D.filas, fmt = iso => `${+iso.slice(8)}/${+iso.slice(5, 7)}`;
  const suma = (f, k) => F.reduce((n, x) => n + f(x)[k], 0);
  const wr = hoja("RESUMEN OPERACIÓN", ["INDICADOR (PROGRAMACIÓN DEL MES)", "PROYECCIÓN", "OPERACIÓN", "DIFERENCIA"], [52, 14, 14, 14]);
  const fila = (t, p, o) => wr.addRow([t, p, o, typeof p === "number" && typeof o === "number" ? r1(o - p) : ""]);
  fila("Personas", F.filter(x => x.enProy).length, F.length);
  fila("Horas trabajadas", r1(suma(x => x.mp, "horas")), r1(suma(x => x.mo, "horas")));
  fila("Turnos", suma(x => x.mp, "turnos"), suma(x => x.mo, "turnos"));
  fila(`Turnos de ${progCfg().largoHoras} h o más`, suma(x => x.mp, "t12"), suma(x => x.mo, "t12"));
  fila("Personas que pasan el tope alguna semana", F.filter(x => x.sobreP).length, F.filter(x => x.sobreO).length);
  fila("Personas con descanso corrido (7 o más días seguidos)", F.filter(x => x.mp.corridos.length).length, F.filter(x => x.mo.corridos.length).length);
  fila(`Descansos cortos (menos de ${progCfg().descansoMin} h entre turnos)`, F.reduce((n, x) => n + x.mp.cortos.length, 0), F.reduce((n, x) => n + x.mo.cortos.length, 0));
  fila("Ausencias (días)", suma(x => x.mp, "aus"), suma(x => x.mo, "aus"));
  fila("Celdas cambiadas por la base", "", F.reduce((n, x) => n + x.cambios, 0));
  fila("Personas que trabajaron de más (más de 15 % sobre su grupo)", "", F.filter(x => x.equidad === "Trabajó de más").length);
  fila("Personas que trabajaron de menos (más de 15 % bajo su grupo)", "", F.filter(x => x.equidad === "Trabajó de menos").length);

  const wpp = hoja("PERSONAS OPERACIÓN", ["PERSONA", "GRUPO", "HORAS PROY.", "HORAS OPER.", "TURNOS PROY.", "TURNOS OPER.", "12 H PROY.", "12 H OPER.", "12 H SEGUIDOS (OPER.)", "D PROY.", "D OPER.", "DÍAS SEGUIDOS MÁX. (OPER.)", "SEMANAS SOBRE TOPE (OPER.)", "DESCANSOS CORTOS (OPER.)", "AUSENCIAS (OPER.)", "CELDAS CAMBIADAS", "EQUIDAD"], [34, 16, 10, 10, 9, 9, 8, 8, 10, 7, 7, 11, 11, 11, 10, 10, 24]);
  [...F].sort((a, b) => b.sobreO - a.sobreO || b.mo.corridos.length - a.mo.corridos.length || b.mo.t12 - a.mo.t12 || b.mo.horas - a.mo.horas).forEach(x => wpp.addRow([x.nombre, x.grupo, r1(x.mp.horas), r1(x.mo.horas), x.mp.turnos, x.mo.turnos, x.mp.t12, x.mo.t12, x.mo.max12, x.mp.D, x.mo.D, x.mo.maxSeg, x.sobreO, x.mo.cortos.length, x.mo.aus, x.cambios, x.equidad]));

  const wt = hoja("SOBRE EL TOPE", ["PERSONA", "SEMANA (LUNES)", "DÍAS DEL MES", "TOPE (H)", "HORAS PROY.", "HORAS OPER.", "EXCESO OPER. (H)"], [34, 14, 10, 9, 11, 11, 12]);
  F.forEach(x => x.semanas.filter(s => s.ho > s.tope + 1e-6).forEach(s => wt.addRow([x.nombre, fmt(s.ini), s.dias, s.tope, r1(s.hp), r1(s.ho), r1(s.ho - s.tope)])));
  if (wt.rowCount < 2) wt.addRow(["Nadie pasó el tope en la operación."]);

  const w12 = hoja(`TURNOS ${progCfg().largoHoras} H`, ["PUESTO", "PERSONA", "GRUPO", `TURNOS ${progCfg().largoHoras} H OPER.`, "PROYECTADOS", "MÁS SEGUIDOS (OPER.)", "TURNOS TOTALES OPER."], [8, 34, 16, 12, 12, 12, 12]);
  [...F].filter(x => x.mo.turnos).sort((a, b) => b.mo.t12 - a.mo.t12 || b.mo.max12 - a.mo.max12 || a.nombre.localeCompare(b.nombre)).forEach((x, i) => w12.addRow([i + 1, x.nombre, x.grupo, x.mo.t12, x.mp.t12, x.mo.max12, x.mo.turnos]));

  const wc = hoja("DESCANSO CORRIDO", ["PERSONA", "VERSIÓN", "DESDE", "HASTA", "DÍAS SEGUIDOS TRABAJANDO"], [34, 12, 10, 10, 14]);
  F.forEach(x => { x.mo.corridos.forEach(c => wc.addRow([x.nombre, "Operación", fmt(c.desde), fmt(c.hasta), c.dias])); x.mp.corridos.forEach(c => wc.addRow([x.nombre, "Proyección", fmt(c.desde), fmt(c.hasta), c.dias])); });
  if (wc.rowCount < 2) wc.addRow(["Nadie trabajó 7 días o más seguidos."]);

  const wk = hoja("DESCANSO CORTO", ["PERSONA", "VERSIÓN", "DÍA", "SALIÓ EL DÍA ANTERIOR", "ENTRÓ", "HORAS DE DESCANSO"], [34, 12, 8, 14, 10, 12]);
  F.forEach(x => { x.mo.cortos.forEach(c => wk.addRow([x.nombre, "Operación", fmt(c.iso), c.sale, c.entra, c.horas])); x.mp.cortos.forEach(c => wk.addRow([x.nombre, "Proyección", fmt(c.iso), c.sale, c.entra, c.horas])); });
  if (wk.rowCount < 2) wk.addRow([`Nadie tuvo menos de ${progCfg().descansoMin} h entre turnos.`]);

  const we = hoja("EQUIDAD OPERACIÓN", ["GRUPO", "PERSONA", "HORAS OPER.", "PROMEDIO DEL GRUPO (H)", "DIFERENCIA HORAS", "TURNOS OPER.", "PROMEDIO DEL GRUPO (TURNOS)", "DIFERENCIA TURNOS", "RESULTADO"], [16, 34, 11, 14, 12, 11, 14, 12, 24]);
  const pct = n => `${n > 0 ? "+" : ""}${Math.round(n * 100)} %`;
  [...F].sort((a, b) => a.grupo.localeCompare(b.grupo) || b.difH - a.difH).forEach(x => { const m = D.prom[x.grupo] || { h: 0, t: 0 }; we.addRow([x.grupo, x.nombre, r1(x.mo.horas), r1(m.h), x.mo.turnos ? pct(x.difH) : "", x.mo.turnos, r1(m.t), x.mo.turnos ? pct(x.difT) : "", x.equidad]); });
  return true;
}
