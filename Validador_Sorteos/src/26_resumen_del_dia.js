/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 26 · Resumen del día y turnos quitados solo en programación
   ──────────────────────────────────────────────────────────────────────────
   Dos cosas que ayudan a no dejar nada pendiente en el sorteo:
   - Botón "Resumen" junto a Horas grasa: en un panel, lo que falta en el día (vuelos sin meter, posiciones
     incompletas, turnos sin persona, turnos con alerta) y las novedades del día, que arriba se pasan por alto.
   - "Borrar solo en programación": quita a la persona de un turno del sorteo sin que el sorteo lo marque como
     sin asignar. El turno sigue en el sorteo, sin persona, en gris oscuro (el negro de 12 h o más manda), y deja
     de pedir persona: no sale en los pendientes, la asignación automática no lo vuelve a llenar y no cuenta en
     los requeridos de Cobertura. Se guarda en la programación del mes (APP.rec.prog.quitados["iso|filaId"]),
     así que Deshacer lo revierte; la marca se borra sola cuando el turno vuelve a tener persona.
   Usa:  val(), turnoSinPersona(), turnoQuitado() (capítulo 7), celda(), ponerCelda(), cambioProg(),
         enlacesManuales() (capítulo 14), irAVuelo()/irAPieza() (capítulo 6).
   Deja: esQuitado(), selLigadas(), borrarSoloProg(), htmlBotonResumen(), htmlResumenDia(), bindResumenDia().
   ══════════════════════════════════════════════════════════════════════════ */

/* ---------------- turnos quitados solo en programación ---------------- */
// ¿el turno (fila filaId del día d) se quitó a propósito en la programación?
function esQuitado(d, filaId) {
  const q = APP.rec && APP.rec.prog && APP.rec.prog.quitados;
  return !!(q && filaId && q[`${fechaISO(APP.rec.mes, d)}|${filaId}`]);
}
// Celdas seleccionadas que tienen un turno del sorteo: ligado ({fila}) o un horario escrito a mano que coincide con uno.
function selLigadas() {
  if (!APP.progSel) return [];
  const sel = selCeldas(), enl = enlacesManuales([...new Set(sel.map(x => x[1]))]);
  return sel.map(([pid, iso]) => {
    const c = celda(pid, iso) || {};
    const fila = c.fila || (enl.get(`${pid}|${iso}`) || {}).id;
    return fila && enMes(iso) ? { pid, iso, fila, nota: c.nota } : null;
  }).filter(Boolean);
}
// Quita a las personas seleccionadas de sus turnos del sorteo, sin que el sorteo los marque como sin asignar.
function borrarSoloProg() {
  const l = selLigadas(); if (!l.length) return;
  cambioProg(() => {
    const q = (progRec().quitados ||= {});
    for (const x of l) { ponerCelda(x.pid, x.iso, x.nota ? { nota: x.nota } : null); q[`${x.iso}|${x.fila}`] = true; }
  });
  toast(`${l.length === 1 ? "Turno quitado" : `${l.length} turnos quitados`} solo en la programación: en el sorteo ${l.length === 1 ? "sigue" : "siguen"}, sin persona y en gris oscuro.`);
}

/* ---------------- resumen del día ---------------- */
// Lo pendiente del día d, a partir de la validación que ya existe.
function datosResumen(d) {
  const v = val(d), dia = diaDe(d), vs = APP.rec.vuelos[d] || [];
  const vuelos = vs.filter(x => !x.excluido && !x.cancelado && v.infoV[x.id]).sort((a, b) => (a.etd ?? 0) - (b.etd ?? 0));
  const fuera = vuelos.filter(x => !v.infoV[x.id].total && v.infoV[x.id].reqMax);
  const incompletos = vuelos.filter(x => v.infoV[x.id].total && !v.infoV[x.id].ok);
  const completos = vuelos.filter(x => v.infoV[x.id].ok && v.infoV[x.id].reqMax && !v.infoV[x.id].encimado).length;
  const sinPersona = [], quitados = [], alertas = [];
  dia.filas.forEach((f, r) => {
    if (turnoSinPersona(d, f)) sinPersona.push({ r, f });
    else if (turnoQuitado(d, f)) quitados.push({ r, f });
    const vf = v.filas[r]; if (vf && vf.kError) alertas.push({ r, f, largo: vf.largo });
  });
  const nov = { nuevo: vs.filter(x => x.novedad === "NUEVO"), cancelado: vs.filter(x => x.cancelado),
    atraso: vs.filter(x => x.cambio && x.cambio.tipo === "ATRASO"), adelanto: vs.filter(x => x.cambio && x.cambio.tipo === "ADELANTO") };
  const nNov = Object.values(nov).reduce((n, l) => n + l.length, 0);
  const trAv = avisosTransitos(d);                           // tránsitos aplicados que el archivo oficial cambió (capítulo 18)
  const choques = choquesDia(d);                             // dos vuelos encima en la misma fila (capítulo 31)
  return { fuera, incompletos, completos, sinPersona, quitados, alertas, nov, nNov, v, trAv, choques,
    pendientes: fuera.length + incompletos.length + sinPersona.length + alertas.length + trAv.length + choques.length };
}
// Botón junto a Horas grasa: amarillo con el número de pendientes, verde si no hay ninguno.
function htmlBotonResumen(d) {
  const r = datosResumen(d), sp = r.sinPersona.length, otros = r.pendientes - sp, pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const t = !r.pendientes ? "✓ Sin pendientes" : [sp ? pl(sp, "turno sin persona", "turnos sin persona") : "", otros ? pl(otros, sp ? "pendiente más" : "pendiente", sp ? "pendientes más" : "pendientes") : ""].filter(Boolean).join(" · ");
  return `<button class="s-lk ${r.pendientes ? "" : "ok"}" id="bResumenDia" aria-expanded="${!!APP.verResumen}" title="Lo que falta en este día: vuelos sin meter, posiciones incompletas, turnos sin persona, alertas y novedades">${t}</button>`;
}
// Panel del resumen.
function htmlResumenDia(d) {
  const r = datosResumen(d);
  const chip = (n, txt, cls) => n ? `<span class="pr-chip ${cls}">${n} ${n === 1 ? txt[0] : txt[1]}</span>` : "";
  const vuelo = (x, extra) => `<div class="pr-item" data-rfid="${esc(x.id)}"><b>${esc(x.codigo)}</b><span>${esc(x.etdTxt)} · ${esc(x.destino || "")}${extra ? " · " + esc(extra) : ""}</span></div>`;
  const fila = (x, txt) => `<div class="pr-item" data-rfila="${x.r}"><b>Fila ${x.r + 1}</b><span>${esc(x.f.horario)}${txt ? " · " + esc(txt) : ""}</span></div>`;
  const vacio = t => `<div class="pr-vacio">${t}</div>`;
  const posTxt = x => { const i = r.v.infoV[x.id]; return `${i.reqMax} ${i.reqMax === 1 ? "posición" : "posiciones"}`; };
  const NOV = [["nuevo", "Nuevos", x => ""], ["cancelado", "Cancelados (fuera del sorteo)", x => ""],
    ["atraso", "Atrasos", x => `${x.cambio.antes} → ${x.etdTxt}`], ["adelanto", "Adelantos", x => `${x.cambio.antes} → ${x.etdTxt}`]];
  return `<div class="panel-res" id="panelResumen"><div class="pg-cab"><b>Resumen del día ${+d}</b><button class="btn claro" id="bResumenX" title="Cerrar">×</button></div>
    <div class="pr-chips">${chip(r.fuera.length, ["vuelo sin meter", "vuelos sin meter"], "malo")}${chip(r.incompletos.length, ["vuelo con posiciones incompletas", "vuelos con posiciones incompletas"], "malo")}${chip(r.sinPersona.length, ["turno sin persona", "turnos sin persona"], "malo")}${chip(r.alertas.length, ["turno con alerta", "turnos con alerta"], "malo")}${chip(r.trAv.length, ["tránsito cambiado", "tránsitos cambiados"], "malo")}${chip(r.choques.length, ["vuelo encima de otro", "vuelos encima de otros"], "malo")}${chip(r.quitados.length, ["quitado en programación", "quitados en programación"], "gris")}${chip(r.nNov, ["novedad", "novedades"], "info")}${chip(r.completos, ["vuelo completo", "vuelos completos"], "bien")}</div>
    <div class="pr-cuerpo">
      ${r.nNov ? `<h4>Novedades del día</h4><div class="nov-dia">${NOV.filter(([k]) => r.nov[k].length).map(([k, t, ex]) => `<div class="nov-g ${k}" style="margin:4px 0"><b>${t}</b>${r.nov[k].map(x => `<span class="nov-v ${k}" data-rfid="${esc(x.id)}" title="${esc(textoOrigen(k === "nuevo" ? (x.origenNov || { fuente: x.fuente }) : k === "cancelado" ? x.cancelado : x.cambio))}">${esc(x.codigo)} <small>${esc(ex(x) || x.etdTxt)}</small></span>`).join("")}</div>`).join("")}</div>` : ""}
      ${r.trAv.length ? `<h4>Tránsitos que cambiaron en el archivo oficial <small>${r.trAv.length}</small></h4>${r.trAv.map(a => `<div class="pr-item"><b>${esc(a.vuelo)}</b><span>${a.tipo === "falta" ? `aplicado con ${esc(durTxt(a.antes))}; ya no es tránsito` : `aplicado con ${esc(durTxt(a.antes))}; ahora ${esc(durTxt(a.ahora))}`} · revísalo en Tránsitos</span></div>`).join("")}` : ""}
      ${r.choques.length ? `<h4>Vuelos encima de otro en la misma fila <small>${r.choques.length}</small></h4>${r.choques.map(x => fila(x, `${x.a} y ${x.b} comparten ${x.n} cuadritos (${x.n * 15} min); solo se permite 1`)).join("")}` : ""}
      <h4>Vuelos sin meter en el sorteo <small>${r.fuera.length}</small></h4>${r.fuera.map(x => vuelo(x, posTxt(x))).join("") || vacio("Todos los vuelos están en el sorteo.")}
      <h4>Posiciones incompletas <small>${r.incompletos.length}</small></h4>${r.incompletos.map(x => vuelo(x, r.v.infoV[x.id].estado.replace(/^✖\s*/, ""))).join("") || vacio("Ninguna.")}
      ${hayNombresProg() ? `<h4>Turnos sin persona en la programación <small>${r.sinPersona.length}</small></h4>${r.sinPersona.map(x => fila(x, "nadie lo tiene en la programación")).join("") || vacio("Todos los turnos tienen persona.")}` : ""}
      ${r.quitados.length ? `<h4>Quitados a propósito en la programación <small>${r.quitados.length}</small></h4>${r.quitados.map(x => fila(x, "sin persona a propósito")).join("")}` : ""}
      <h4>Turnos con alerta <small>${r.alertas.length}</small></h4>${r.alertas.map(x => fila(x, x.largo ? "12 h o más: agregar horas extras" : "revisar el horario o lo asignado")).join("") || vacio("Ninguno.")}
      ${htmlCambiosDia(d) ? `<h4>Cambios al armar el día</h4><div class="pr-cambios">${htmlCambiosDia(d)}</div>` : ""}
      <h4>Alertas y comentarios <small>${r.v.alertas.length}</small></h4><ol class="alertas pr-alertas">${r.v.alertas.map((a, i) => `<li><b class="num">${i + 1}</b>${esc(a)}</li>`).join("") || `<li class="sin" style="display:block">Sin alertas: turnos y vuelos cuadran con el manning.</li>`}</ol>
      <p class="sub" style="margin:12px 0 0">Clic en un vuelo o en una fila para ir a él en el sorteo.</p>
    </div></div>`;
}
// Abre y cierra el panel; clic en un vuelo o fila lleva a él.
function bindResumenDia(d) {
  const b = $("#bResumenDia"); if (b) b.onclick = () => { APP.verResumen = !APP.verResumen; if (APP.verResumen) APP.verGrasa = false; guardarScroll(); render(); };
  const x = $("#bResumenX"); if (x) x.onclick = () => { APP.verResumen = false; guardarScroll(); render(); };
  document.querySelectorAll("#panelResumen [data-rfid]").forEach(e => e.onclick = () => { irAVuelo(d, e.dataset.rfid); setTimeout(() => irAPieza(e.dataset.rfid), 60); });
  document.querySelectorAll("#panelResumen [data-rfila]").forEach(e => e.onclick = () => {
    const f = document.querySelector(`#tablero .fila[data-r="${e.dataset.rfila}"]`);
    if (f) { f.scrollIntoView({ block: "center", behavior: "smooth" }); f.classList.remove("destello"); void f.offsetWidth; f.classList.add("destello"); }
  });
}
