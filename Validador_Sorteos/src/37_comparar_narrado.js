/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 37 · Comparar contado: qué pasó con cada turno
   ──────────────────────────────────────────────────────────────────────────
   Sorteo contra sorteo y programación contra programación, en lenguaje de operación:
     · Sorteo: por consecutivo (la pareja del capítulo 36), y siguiendo a la persona si la movieron de fila.
       "Proyección: X · 05:00 A 13:00 · cubría A, B, C → Operación: Y · 05:30 A 13:00.
        A lo cubrió Y ✓ · B lo cubrieron Z y W ✖ faltó 1 de 05:30 a 06:45 · C nadie. ¿Y X? Pasó al
        consecutivo 15 / no aparece este día (AUS …)".
     · Programación: por persona y día. En la operación la base cambia el horario al que hizo realmente;
       "su turno lo hizo" = quien ese día quedó con un turno que se cruza con el proyectado y no lo tenía.
   La proyección se interpreta con las mismas reglas que la copia (interpretarFilas sobre la proyección
   leída con el mismo escáner), así se compara igual con igual.
   Usa:  PAREJAS / pedirParejas / filasComunes / normCelda (36), interpretarDia / interpretarFilas (33),
         tiempos (14), vuelosDia, tramos, rangoTxt (34).
   Deja: htmlContadoDia, htmlContadoProg, bindContado, quienesProy.
   ══════════════════════════════════════════════════════════════════════════ */

// La proyección leída (capítulo 36) si ya está lista para la versión actual; si no, la pide.
function proyLista(tipo) {
  const c = PAREJAS.proy[tipo];
  if (c && c.firma === firmaProy()) return c.datos;
  pedirParejas(tipo);
  return null;
}
const nomFila = f => (f.ant ? "fila del día anterior" : f.per && f.per.p ? f.per.p.nombre : f.nombre && SC.up(f.nombre) !== "SIN ASIGNAR" ? f.nombre : `consecutivo ${f.consec || "?"}`);
const llavePer = f => (f.per && f.per.p ? "P:" + f.per.p.id : f.nombre && SC.up(f.nombre) !== "SIN ASIGNAR" ? "N:" + normNombre(f.nombre) : "");
const vuelosFila = f => [...new Set(f.piezas.filter(p => p.tipo === "vuelo").map(p => p.fid))];

// Quiénes cubrían cada vuelo en la proyección (para la tabla Por vuelo): { fid: [nombres] } o null si no está lista.
function quienesProy(d) {
  const P = proyLista("sorteo"); if (!P || !P.dias || !P.dias[d]) return null;
  const IP = interpretarFilas(d, P.dias[d]), out = {};
  IP.filas.forEach(f => vuelosFila(f).forEach(fid => (out[fid] ||= new Set()).add(nomFila(f))));
  for (const k in out) out[k] = [...out[k]];
  return out;
}

// Historias del sorteo de un día: [{ tipo, titulo, proy, oper, vuelos:[{codigo, quien, ok, det}], extra, donde, idx }]
function contarDia(d) {
  const P = proyLista("sorteo"); const I = interpretarDia(d);
  if (!P || !I || !P.dias || !P.dias[d]) return null;
  const IP = interpretarFilas(d, P.dias[d]);
  const vs = vuelosDia(d).filter(x => !x.cancelado && !x.excluido), porId = Object.fromEntries(vs.map(v => [v.id, v]));
  // cobertura en la operación por vuelo (sin OJT) y quiénes lo cubrieron
  const cubren = {}; I.filas.forEach(f => vuelosFila(f).forEach(fid => (cubren[fid] ||= new Set()).add(nomFila(f))));
  const estadoV = fid => {
    const v = porId[fid]; if (!v) return { ok: true, det: "" };
    const need = v.need || [], op = I.conteo[fid] || [], menos = tramos(s => (op[s] || 0) < (need[s] || 0));
    if (!menos.length) return { ok: true, det: "completo" };
    return { ok: false, det: menos.map(([a, b]) => `faltó ${Math.max(...need.slice(a, b + 1)) - Math.min(...op.slice(a, b + 1))} de ${rangoTxt(a, b)}`).join(" · ") };
  };
  const vueloTxt = fid => { const e = estadoV(fid), q = [...(cubren[fid] || [])]; return { codigo: (porId[fid] || {}).codigo || "?", quien: q.length ? q.join(", ") : "nadie", ok: e.ok && q.length > 0, det: q.length ? e.det : "quedó sin cubrir" }; };
  // dónde quedó cada persona en la operación
  const enOper = new Map(); I.filas.forEach((f, i) => { const k = llavePer(f); if (k && !f.ant) enOper.set(k, { f, i }); });
  const progOp = opProgPersonas(), iso = fechaISO(APP.rec.mes, d);
  const novedadDe = f => { if (!progOp || !f.per || !f.per.p) return ""; const x = progOp.filas.find(r => r.p && r.p.id === f.per.p.id); const c = x && x.celdas[iso]; return c ? c.t : ""; };
  // parejas por consecutivo (mismas llaves del capítulo 36)
  const kP = filasComunes("sorteo", P.dias[d]), kO = filasComunes("sorteo", opRec().sorteo.dias[d]);
  const mapO = new Map(kO.map(x => [x.llave, x.idx])), vistas = new Set(), out = [];
  const lado = f => ({ quien: f.per && f.per.p ? f.per.p.nombre : f.nombre && SC.up(f.nombre) !== "SIN ASIGNAR" ? f.nombre : "sin nombre", horario: f.horario || "sin horario", vuelos: vuelosFila(f).map(fid => (porId[fid] || {}).codigo).filter(Boolean) });
  for (const kp of kP) {
    const fp = IP.filas[kp.idx]; if (fp.ant) continue;
    const oi = mapO.get(kp.llave); const fo = oi === undefined ? null : I.filas[oi];
    if (oi !== undefined) vistas.add(kp.llave);
    const vP = vuelosFila(fp);
    if (!fo) {
      if (!fp.horario) continue;
      out.push({ tipo: "quitada", titulo: `Consecutivo ${fp.consec}`, proy: lado(fp), oper: null, vuelos: vP.map(vueloTxt), extra: [], idx: null });
      continue;
    }
    const cambiaPer = llavePer(fp) !== llavePer(fo), cambiaTur = normCelda(fp.horario) !== normCelda(fo.horario);
    const vO = vuelosFila(fo), cambiaV = vP.length !== vO.length || vP.some(x => !vO.includes(x));
    if (!cambiaPer && !cambiaTur && !cambiaV) continue;
    const tipo = cambiaPer && cambiaTur ? "ambos" : cambiaPer ? "persona" : cambiaTur ? "turno" : "vuelos";
    const titulo = `Consecutivo ${fp.consec}`;
    const extra = [];
    const nuevos = vO.filter(x => !vP.includes(x)).map(fid => (porId[fid] || {}).codigo).filter(Boolean);
    if (nuevos.length) extra.push(`En la operación además cubrió ${nuevos.join(", ")}.`);
    if (cambiaPer && llavePer(fp)) {
      const e = enOper.get(llavePer(fp));
      if (e) extra.push(`¿Y ${nomFila(fp)}? Pasó al consecutivo ${e.f.consec || e.i + 1}, turno ${e.f.horario || "sin horario"}.`);
      else { const nv = novedadDe(fp); extra.push(`¿Y ${nomFila(fp)}? No aparece en la operación de este día${nv ? ` (programación: ${nv})` : ""}.`); }
    }
    out.push({ tipo, titulo, proy: lado(fp), oper: lado(fo), vuelos: vP.map(vueloTxt), extra, idx: oi });
  }
  for (const ko of kO) {
    if (vistas.has(ko.llave)) continue;
    const fo = I.filas[ko.idx]; if (fo.ant || (!fo.horario && !fo.piezas.length)) continue;
    out.push({ tipo: "nueva", titulo: fo.consec ? `Consecutivo ${fo.consec}` : "Fila sin consecutivo", proy: null, oper: lado(fo), vuelos: [], extra: [], idx: ko.idx });
  }
  return out;
}

// Historias de la programación: por persona y día. [{ iso, nombre, proy, oper, que, cubrio:[…], loHizo:[…], idx }]
function contarProg() {
  const P = proyLista("prog"), op = opRec().prog;
  if (!P || !op || !op.filas) return null;
  const aus = progCfg().ausencias.map(SC.up);
  const clase = t => { const u = normCelda(t); if (!u) return "vacio"; if (u === "D") return "descanso"; if (aus.some(a => u.startsWith(a))) return "ausencia"; return tiempos(t) ? "turno" : "otro"; };
  const kP = filasComunes("prog", P.filas), kO = filasComunes("prog", op.filas), mapP = new Map(kP.map(x => [x.llave, x]));
  const pares = kO.map(o => ({ o, p: mapP.get(o.llave) || null }));
  const out = [];
  for (const iso of diasDelMes().map(d => fechaISO(APP.rec.mes, d))) {
    const dia = pares.map(({ o, p }) => ({ nombre: o.nombre || o.etq, idx: o.idx, tp: p ? p.celdas["d" + iso] || "" : "", to: o.celdas["d" + iso] || "" }))
      .map(x => Object.assign(x, { cp: clase(x.tp), co: clase(x.to), Tp: tiempos(x.tp), To: tiempos(x.to) }));
    const cambiados = dia.filter(x => normCelda(x.tp) !== normCelda(x.to));
    const cruza = (a, b) => a && b && Math.max(0, Math.min(a.fin, b.fin) - Math.max(a.ini, b.ini)) >= Math.min(a.dur, b.dur) / 2;
    for (const x of cambiados) {
      const que = x.co === "ausencia" ? "Ausencia" : x.cp === "turno" && x.co === "turno" ? "Cambió de turno" : x.cp === "ausencia" && x.co === "turno" ? "Trabajó (tenía novedad en la proyección)" : x.cp !== "turno" && x.co === "turno" ? "Trabajó (no estaba proyectado)" : x.cp === "turno" && x.co === "descanso" ? "Quedó en descanso" : x.cp === "turno" && x.co === "vacio" ? "Sin turno en la operación" : "Cambió";
      // quién hizo el turno que esta persona tenía proyectado (la base le cambió el horario al que lo hizo)
      const loHizo = x.cp === "turno" && !cruza(x.Tp, x.To) ? cambiados.filter(y => y !== x && y.co === "turno" && cruza(x.Tp, y.To) && !cruza(y.Tp, y.To)).map(y => `${y.nombre} (${y.tp ? `tenía ${y.tp}` : "no tenía turno"})`) : [];
      // a quién le cubrió el turno (cuando ella quedó con un turno que no tenía)
      const cubrio = x.co === "turno" && !cruza(x.Tp, x.To) ? cambiados.filter(y => y !== x && y.cp === "turno" && cruza(y.Tp, x.To) && !cruza(y.Tp, y.To)).map(y => `${y.nombre} (su turno ${y.tp}${y.co === "ausencia" ? `; quedó ${y.to}` : ""})`) : [];
      out.push({ iso, nombre: x.nombre, proy: x.tp || "vacío", oper: x.to || "vacío", que, loHizo, cubrio, idx: x.idx, sinPareja: !pares.find(z => z.o.idx === x.idx).p });
    }
  }
  return out;
}

/* ---------------- pantalla ---------------- */
const CHIP_CONT = { ambos: ["malo", "Cambió la persona y el turno"], persona: ["camb", "Cambió la persona"], turno: ["camb", "Cambió el turno"], vuelos: ["func", "Cambiaron los vuelos"], nueva: ["apoyo", "Fila nueva (apoyo)"], quitada: ["aus", "La base quitó la fila"] };
const ladoTxt = (t, l) => (l ? `<div class="cont-l"><b>${t}:</b> ${esc(l.quien)} · ${esc(l.horario)}${l.vuelos.length ? ` · ${t === "Proyección" ? "cubría" : "cubre"} ${esc(l.vuelos.join(", "))}` : " · sin vuelos"}</div>` : "");
function htmlContadoDia(d) {
  const H = contarDia(d);
  const tit = `<h3>Qué pasó, fila por fila <span>sorteo contra sorteo: lo proyectado, lo que hizo la operación y quién cubrió cada vuelo</span></h3>`;
  if (!H) return `<div class="panel">${tit}<p class="nota" style="margin:8px 12px">${opRec().sorteo && opRec().sorteo.dias && opRec().sorteo.dias[d] ? "Preparando la comparación…" : "La copia no tiene este día."}</p></div>`;
  if (!H.length) return `<div class="panel">${tit}<p class="nota" style="margin:8px 12px">${chipC("completo", "Igual")} Cada fila se hizo como se proyectó.</p></div>`;
  const orden = ["ambos", "persona", "turno", "vuelos", "nueva", "quitada"];
  const cuenta = orden.filter(k => H.some(x => x.tipo === k)).map(k => `${chipC(CHIP_CONT[k][0], CHIP_CONT[k][1])} ${H.filter(x => x.tipo === k).length}`).join(" ");
  const cards = H.sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo)).map(x => `<div class="cont-card ${x.tipo}"${x.idx !== null && x.idx !== undefined ? ` data-contidx="${x.idx}"` : ""}>
      <div class="cont-t">${chipC(CHIP_CONT[x.tipo][0], CHIP_CONT[x.tipo][1])} <b>${esc(x.titulo)}</b></div>
      ${ladoTxt("Proyección", x.proy)}${ladoTxt("Operación", x.oper)}
      ${x.vuelos.length ? `<div class="cont-v"><b>${x.tipo === "quitada" ? "Esos vuelos quedaron así:" : "Sus vuelos proyectados quedaron así:"}</b>${x.vuelos.map(v => `<div class="${v.ok ? "ok" : "mal"}">${v.ok ? "✓" : "✖"} <b>${esc(v.codigo)}</b> → ${esc(v.quien)}${v.det && v.det !== "completo" ? ` · ${esc(v.det)}` : ""}</div>`).join("")}</div>` : ""}
      ${x.extra.map(t => `<div class="cont-x">${esc(t)}</div>`).join("")}</div>`).join("");
  return `<div class="panel">${tit}<p class="nota" style="margin:6px 12px">${cuenta} · clic en una tarjeta para ver la fila en Operación.</p><div class="cont-lista">${cards}</div></div>`;
}
function htmlContadoProg() {
  const H = contarProg();
  const tit = `<h3>Qué pasó, persona por persona <span>programación contra programación: lo proyectado, lo que quedó y quién hizo cada turno</span></h3>`;
  if (!H) return `<div class="panel">${tit}<p class="nota" style="margin:8px 12px">Preparando la comparación…</p></div>`;
  if (!H.length) return `<div class="panel">${tit}<p class="nota" style="margin:8px 12px">${chipC("completo", "Igual")} Cada persona hizo lo proyectado.</p></div>`;
  const porDia = {}; H.forEach(x => (porDia[x.iso] ||= []).push(x));
  const chip = q => chipC(q === "Ausencia" ? "aus" : q.startsWith("Trabajó") ? "apoyo" : q === "Cambió de turno" ? "camb" : "rev", q);
  const html = Object.entries(porDia).map(([iso, xs]) => `<div class="cont-dia"><div class="cont-fecha">${esc(`${DSEM_L[dowISO(iso)]} ${+iso.slice(8)}/${+iso.slice(5, 7)}`)}</div>${xs.map(x => `<div class="cont-card" data-contp="${x.idx}" data-contiso="${iso}">
      <div class="cont-t">${chip(x.que)} <b>${esc(x.nombre)}</b>${x.sinPareja ? ` <small class="sub">(no estaba en la proyección)</small>` : ""}</div>
      <div class="cont-l"><b>Proyección:</b> ${esc(x.proy)} → <b>Operación:</b> ${esc(x.oper)}</div>
      ${x.loHizo.length ? `<div class="cont-x">Su turno lo hizo: <b>${esc(x.loHizo.join(", "))}</b></div>` : ""}
      ${x.cubrio.length ? `<div class="cont-x">Cubrió el turno de: <b>${esc(x.cubrio.join(", "))}</b></div>` : ""}</div>`).join("")}</div>`).join("");
  return `<div class="panel">${tit}<p class="nota" style="margin:6px 12px">${H.length} ${H.length === 1 ? "cambio" : "cambios"} · clic en una tarjeta para ver la celda en Operación.</p><div class="cont-lista">${html}</div></div>`;
}
function bindContado(main, tipo) {
  main.querySelectorAll("[data-contidx]").forEach(c => c.onclick = () => { const i = +c.dataset.contidx; APP.capa = "oper"; render(); setTimeout(() => irAFilaOper(i), 60); });
  main.querySelectorAll("[data-contp]").forEach(c => c.onclick = () => {
    const i = +c.dataset.contp, iso = c.dataset.contiso; APP.capaProg = "oper"; render();
    setTimeout(() => { const f = document.querySelectorAll("#gridP tbody:first-of-type tr")[i]; const td = f && (f.querySelector(`td[data-iso="${iso}"]`) || f); if (td) { td.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" }); td.classList.remove("destello"); void td.offsetWidth; td.classList.add("destello"); } }, 60);
  });
}
// Hoja del Excel de la comparación con las historias (después de hojaCambiosCelda, que deja lista la proyección leída).
function hojaContado(wb, hoja) {
  const ws = hoja("QUÉ PASÓ", ["COPIA", "DÍA", "FILA / PERSONA", "QUÉ PASÓ", "PROYECCIÓN", "OPERACIÓN", "VUELOS / TURNO CUBIERTO POR", "NOTAS"], [13, 8, 30, 26, 44, 44, 60, 50]);
  const ladoX = l => (l ? `${l.quien} · ${l.horario}${l.vuelos.length ? ` · ${l.vuelos.join(", ")}` : ""}` : "—");
  for (const d of diasDelMes()) {
    const H = contarDia(d); if (!H) continue;
    H.forEach(x => ws.addRow(["Sorteo", +d, x.titulo, CHIP_CONT[x.tipo][1], ladoX(x.proy), ladoX(x.oper), x.vuelos.map(v => `${v.ok ? "✓" : "✖"} ${v.codigo} → ${v.quien}${v.det && v.det !== "completo" ? ` (${v.det})` : ""}`).join(" | "), x.extra.join(" ")]));
  }
  [...(contarProg() || [])].sort((a, b) => a.nombre.localeCompare(b.nombre) || a.iso.localeCompare(b.iso)).forEach(x => ws.addRow(["Programación", +x.iso.slice(8), x.nombre, x.que, x.proy, x.oper, x.loHizo.length ? `Su turno lo hizo: ${x.loHizo.join(", ")}` : "", x.cubrio.length ? `Cubrió el turno de: ${x.cubrio.join(", ")}` : ""]));
}
