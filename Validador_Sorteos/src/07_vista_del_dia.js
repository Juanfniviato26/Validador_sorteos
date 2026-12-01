/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 7 · La vista de un día
   ──────────────────────────────────────────────────────────────────────────
   El sorteo de un día: los vuelos con su esquema arriba y las filas de turnos abajo, con cada franja
   de 15 min.
   Usa:  val(d) (5) y render (6).
   Deja: renderDia().
   ══════════════════════════════════════════════════════════════════════════ */

/* ---------------------------- vista del día ---------------------------- */
function renderDia(main) {
  const d = APP.dia, vuelos = vuelosDia(d), v = val(d), dia = diaDe(d);
  const fecha = new Date(Date.UTC(+APP.rec.mes.slice(0, 4), +APP.rec.mes.slice(5) - 1, +d));
  const titulo = fecha.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const cmpTxt = APP.comparar ? ` · ${SC.compararDias(dia, APP.comparar.dias[d])} fila(s) distintas a la copia del historial` : "";

  const vOrden = [...vuelos].sort((a, b) => (a.etd ?? 0) - (b.etd ?? 0));
  const pendPorV = {};
  v.pendientes.forEach(p => { pendPorV[p.fid] = (pendPorV[p.fid] || 0) + 1; });
  const arm = APP.rec.armado && APP.rec.armado.dias[d];
  const marcaArm = x => { if (!arm) return "";
    if (arm.nuevos.includes(x.codigo)) return ` <span class="tag-arm nuevo" title="No estaba en el día del que se armó">nuevo</span>`;
    const h = arm.hora.find(y => y[0] === x.codigo); return h ? ` <span class="tag-arm" title="Hora en el día del que se armó: ${h[1]}">antes ${h[1]}</span>` : ""; };
  const filasV = vOrden.map(x => {
    const i = v.infoV[x.id];
    const tr = transitoDe(d, x), nov = x.novedad === "NUEVO" ? `<span class="tag-nov nuevo" title="${esc(`Nuevo: no estaba en el manning, ${textoOrigen(x.origenNov || { fuente: x.fuente })}`)}">NUEVO</span>`
      : x.cancelado ? `<span class="tag-nov cancelado" title="${esc(`No vino ${textoOrigen(x.cancelado) || "en la última actualización"}. Se dejó en el sorteo.`)}">CANCELADO</span>`
      : x.cambio ? `<span class="tag-nov ${x.cambio.tipo === "ATRASO" ? "atraso" : "adelanto"}" title="${esc(`Antes ${x.cambio.antes}, ${textoOrigen(x.cambio)}`)}">${x.cambio.tipo} ${x.cambio.tipo === "ATRASO" ? "+" : "−"}${x.cambio.min}′</span>` : "";
    const tTr = tr ? ` <span class="tag-nov ${tr.dorado ? "dorado" : "tr"}" title="${esc(`Tránsito ${SC.hhmm(tr.min)} desde ${tr.llega} (${tr.reg}), llega ${SC.hhmm(tr.desde)}${tr.archivo ? `\nArchivo: ${tr.archivo}` : ""}`)}">TR ${SC.hhmm(tr.min)}${tr.extra ? ` +${tr.extra * 15}′` : ""}</span>` : "";
    return `<tr class="vuelo ${i.ok ? "" : "mal"} ${x.novedad === "NUEVO" ? "v-nuevo" : ""} ${x.cancelado ? "v-cancelado" : ""} ${tr && tr.dorado ? "v-dorado" : ""}" data-fid="${esc(x.id)}"><td class="marca num">${esc(x.codigo)}${tagFerry(x)}${marcaArm(x)}${x.charter ? ` <span class="tag-ch" title="Vuelo charter: no viene en el manning">CHARTER</span>` : ""} ${nov}${tTr}</td><td>${esc(x.proyecto)}</td>
      <td class="num">${esc(x.etdTxt)}</td><td>${esc(x.destino)}</td><td class="marca num" title="${esc(x.regla ? "Regla: " + x.regla : "Sin esquema: usa lo que trae el manning")}">${i.reqMax ? `${i.cob}/${i.reqMax}` : "—"}${x.origenNeed !== "regla" ? " *" : ""}</td>
      <td class="marca ${i.ok ? "est-ok" : ""}">${esc(i.estado)}</td><td class="num" style="color:var(--suave)">${pendPorV[x.id] ? pendPorV[x.id] + " sin asignar" : ""}</td></tr>`;
  }).join("");

  const c = v.cont;
  main.innerHTML = `${avisoHist()}
  <div class="cab-dia"><h2>${esc(titulo[0].toUpperCase() + titulo.slice(1))}</h2>
    <span class="sub">${(dia.fijosQuitados || []).length ? `<a href="#" id="bRestCarga" title="Volver a poner las percnotas y cargas quitadas en este día">${dia.fijosQuitados.length} puesto(s) fijo(s) quitado(s) este día · restaurar</a> · ` : ""}${dia.filasDia ? `<a href="#" id="bRestFilas" title="Volver a ${cfg().filasPorDia} filas; solo se quitan las filas vacías">${dia.filas.length} filas en este día · volver a ${cfg().filasPorDia}</a> · ` : ""}${vuelos.length} vuelos · ${c.piezasPendientes} posiciones sin asignar${excluidosDia(d).length ? ` · ${excluidosDia(d).length} vuelos que no cuentan en ${esc(APP.rec.base)}` : ""}${cmpTxt}</span>${htmlAvance(d, dia)}</div>
  ${htmlChartersDia(d)}
  <div class="arriba">
    <div class="panel"><h3>Vuelos del manning <input type="search" id="busqV" class="buscador" placeholder="Buscar vuelo o proyecto" value="${esc(APP.busqV || "")}"> <span>clic en un vuelo para verlo en el sorteo</span></h3>
      <div class="desliza"><table><thead><tr><th>Vuelo</th><th>Proyecto</th><th>ETD</th><th>Destino</th><th>Posiciones</th><th>Validación del vuelo</th><th></th></tr></thead>
      <tbody id="tVuelos">${filasV}</tbody></table></div></div>
    <div class="panel">
      <div class="cont">
        <div><b class="num">${c.completas}</b><small>vuelos con posiciones completas</small></div>
        <div><b class="num">${c.unaPos}</b><small>vuelos con una sola posición</small></div>
        <div><b class="num ${c.noAparecen ? "malo" : ""}">${c.noAparecen}</b><small>vuelos que no aparecen en el sorteo</small></div>
        <div><b class="num">${c.horasTurno.toFixed(2)}</b><small>horas en turno</small></div>
        <div><b class="num">${c.horasAsig.toFixed(2)}</b><small>horas asignadas</small></div>
        <div><b class="num">${c.turnosVuelo}</b><small>turnos de vuelo</small></div>
        <div><b class="num">${c.turnosCarga}</b><small>turnos de carga</small></div>
        <div><b class="num">${c.turnosPerc}</b><small>turnos de percnota</small></div>
      </div>
      ${htmlCambiosDia(d)}
      ${htmlNovedadesDia(d)}
      <h3>Alertas y comentarios <span>${v.alertas.length}</span></h3>
      <ol class="alertas">${v.alertas.length ? v.alertas.map((a, i) => `<li><b class="num">${i + 1}</b>${esc(a)}</li>`).join("")
        : `<li class="sin" style="display:block">Sin alertas: turnos y vuelos cuadran con el manning.</li>`}</ol>
    </div>
  </div>
  <div class="tablero-cab"><h3>Sorteo</h3>
    <span class="busca-s"><input type="search" id="busqS" class="buscador" placeholder="Buscar vuelo en el sorteo (todos los días)" autocomplete="off" value="${esc(APP.busqS || "")}"><div id="resS" class="res-busca" hidden></div></span>
    <span class="ayuda">Escribe el horario de cada fila. Arrastra cada vuelo de arriba a la fila de la persona que lo cubre: se acomoda solo en su hora, la sueltes donde la sueltes. También puedes escribir el número del vuelo en una celda.</span>
    ${Object.values(APP.rec.transitos || {}).some(t => t.dorado) ? `<button class="btn prim" id="bGuardarTrD" title="Quita el dorado de los vuelos con tránsito largo y deja los cuadritos agregados">Guardar cambios de tránsitos</button>` : ""}
    <button class="btn prim" id="bAutoV" ${soloLectura() || !v.pendientes.length ? "disabled" : ""} title="La herramienta arma los turnos con los vuelos que faltan por poner">Ubicar vuelos automáticamente</button>
    <button class="btn claro" id="bCharter" ${soloLectura() ? "disabled" : ""} title="Agregar un vuelo que no viene en el manning">+ Vuelo charter</button>
    <button class="btn claro" id="bMasFilas" ${soloLectura() ? "disabled" : ""}>Agregar 5 filas</button>
    <button class="btn claro" id="bLimpiar" ${soloLectura() ? "disabled" : ""}>Vaciar el día</button></div>
  <div class="tablero ${hayNombresProg() ? "con-nombres" : ""}" id="tablero">${htmlTablero(d, v, dia)}</div>
  <button class="burbuja-grasa" id="bGrasa" title="Horas grasa: tiempo de turno sin vuelos asignados">${(() => { const g = horasGrasa(d); return g.total ? `Horas grasa ${g.pct.toFixed(0)}%` : "Horas grasa"; })()}</button>
  ${APP.verGrasa ? htmlGrasa(d) : ""}
  ${soloLectura() ? "" : `<div class="pie-tablero"><button class="btn claro" id="bAddFila" title="Agrega una fila de turno solo en este día">+ Agregar fila</button><span class="sub">Para quitar una fila usa la × de la izquierda. ${dia.filasDia ? "Este día tiene su propio número de filas." : `Todos los días empiezan con ${cfg().filasPorDia} filas (Archivo → Configuración).`}</span></div>`}`;
  bindAvisoHist();
  bindDia(d);
  // buscador del día: filtra la lista de vuelos por número o proyecto (y resalta sus piezas si queda uno solo)
  const filtrarV = () => {
    const q = SC.up(APP.busqV || "").replace(/[\s-]+/g, ""); let vis = [];
    document.querySelectorAll("#tVuelos tr.vuelo").forEach(tr => {
      const ok = !q || SC.up(tr.textContent).replace(/[\s-]+/g, "").includes(q); tr.style.display = ok ? "" : "none"; if (ok) vis.push(tr.dataset.fid); });
    return vis;
  };
  filtrarV();
  $("#busqV").oninput = e => { APP.busqV = e.target.value; const vis = filtrarV(); if (vis.length === 1 && APP.marcado !== vis[0]) { APP.marcado = vis[0]; guardarScroll(); APP.foco = null; render(); setTimeout(() => { const x = $("#busqV"); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, 0); } };
  const bgt = $("#bGuardarTrD"); if (bgt) bgt.onclick = guardarCambiosTransitos;
  $("#bAutoV").onclick = () => ubicarVuelosAuto(d);
  bindBuscaSorteo(); bindGrasa(d);
  if (APP.flash) { const fid = APP.flash; APP.flash = null; setTimeout(() => irAPieza(fid), 30); }
  document.querySelectorAll("[data-avance]").forEach(b => b.onclick = () => marcarAvance(d, b.dataset.avance));
  const brc = $("#bRestCarga");
  if (brc) brc.onclick = ev => { ev.preventDefault(); cambio(d, dd => { delete dd.fijosQuitados; aplicarFijos(); sincronizarAnterior(d); }); };
  const brf = $("#bRestFilas");
  if (brf) brf.onclick = ev => { ev.preventDefault(); cambio(d, dd => { delete dd.filasDia; ordenarDia(dd); }); };
  const baf = $("#bAddFila");
  if (baf) baf.onclick = () => { guardarScroll(); cambio(d, dd => { dd.filasDia = dd.filas.length + 1; const k = dd.filas.findIndex(f => f.fijo && SC.up(f.marca) !== "ANTERIOR"); dd.filas.splice(k < 0 ? dd.filas.length : k, 0, filaVacia()); ordenarDia(dd); }); };
  if (APP.foco) {
    const el = main.querySelector(`.fila[data-r="${APP.foco.r}"] [data-campo="${APP.foco.campo}"]`);
    if (el) { el.focus(); if (el.select) el.select(); }
    APP.foco = null;
  }
  if (APP.scroll) { const t = $("#tablero"); t.scrollLeft = APP.scroll.x; t.scrollTop = APP.scroll.y; APP.scroll = null; }
}

// Avance del trabajo en cada día, para no perderse: sin marcar → armado (ya se pusieron los turnos) → revisado
// (alguien lo revisó). Lo marca la persona; si después cambia algo en un día revisado, vuelve a "armado" (autoHorarios).
const AVANCES = [["", "Sin marcar"], ["armado", "Armado"], ["revisado", "Revisado"]];
function htmlAvance(d, dia) {
  const a = dia.avance || "", ds = diasDelMes();
  const n = k => ds.filter(x => ((APP.rec.dias[x] || {}).avance || "") === k).length;
  return `<span class="avance" title="Marca hasta dónde vas con este día. Si cambias algo en un día revisado, vuelve a quedar como armado.">
    <span class="av-lab">Este día está:</span>${AVANCES.map(([k, t]) => `<button type="button" class="av-b ${k || "nada"} ${a === k ? "act" : ""}" data-avance="${k}" ${soloLectura() ? "disabled" : ""}>${t}</button>`).join("")}
    <span class="av-cuenta">Mes: ${n("revisado")} revisados · ${n("armado")} armados · ${ds.length - n("revisado") - n("armado")} sin marcar</span></span>`;
}
function marcarAvance(d, k) {
  if (soloLectura()) return;
  const dia = diaDe(d, APP.rec.dias);
  if (k) dia.avance = k; else delete dia.avance;
  guardar(); render();
}
// Marca visual de un vuelo por novedad: dorado (tránsito largo sin guardar), nuevo (verde) o cancelado (rojo).
const claseNov = (d, fl) => !fl ? "" : doradoDe(d, fl) ? "nv-dorado" : fl.novedad === "NUEVO" ? "nv-nuevo" : fl.cancelado ? "nv-cancelado" : "";
// HTML del sorteo de un día: barra de horas, bandeja de piezas por asignar (fijas arriba) y las filas con sus celdas.
// ¿hay personas en la programación de esta base? Entonces el sorteo muestra, después del número de fila, el nombre
// completo de quien tiene cada turno, con su color.
// Turno del sorteo que no tiene persona en la programación (rojo con letra blanca, aquí y en el Excel)
const turnoSinPersona = (d, f, quien = undefined) => hayNombresProg() && SC.up(f.marca) !== "ANTERIOR" && !!SC.norm(f.horario || "")
  && !!tiempos(f.horario) && !(quien === undefined ? personaDeFila(d, f.id) : quien);
const hayNombresProg = () => !!(APP.rec && APP.rec.prog && personas().some(p => !p.baja));
function htmlTablero(d, v, dia) {
  const cw = ANCHO_CUADRITO;
  // eje de horas
  let eje = `<div class="eje"><div class="izq"><span style="width:34px">#</span>${hayNombresProg() ? `<span style="width:236px">Persona</span>` : ""}<span style="width:72px">Consec.</span><span style="width:44px">Est.</span><span>Horario</span></div>`;
  // un encabezado por cuadrito de 15 min, igual que la cuadrícula del Excel (00:00, 00:15, 00:30…)
  for (let s = 0; s < SC.NF; s++) eje += `<div class="h num">${SC.hhmm(s * 15)}</div>`;
  eje += `</div>`;
  // piezas pendientes, acomodadas en carriles
  const pend = [...v.pendientes].sort((a, b) => a.ini - b.ini || b.fin - a.fin);
  const carriles = [];
  for (const p of pend) {
    let c = carriles.find(cr => cr.fin < p.ini);
    if (!c) { c = { fin: -1, piezas: [] }; carriles.push(c); }
    c.piezas.push(p); c.fin = p.fin;
  }
  const porId = Object.fromEntries(vuelosDia(d).map(x => [x.id, x]));
  let pool = `<div class="carriles" id="pool">`;
  if (!carriles.length) pool += `<div class="carril"><div class="izq">Todas las posiciones están asignadas</div><div class="pista"></div></div>`;
  carriles.forEach((cr, i) => {
    pool += `<div class="carril"><div class="izq">${i === 0 ? `Por asignar (${pend.length})` : ""}</div><div class="pista">`;
    for (const p of cr.piezas) {
      const fl = porId[p.fid];
      pool += `<div class="pieza ${APP.marcado === p.fid ? "marcada" : ""} ${claseNov(d, fl)}" data-fid="${esc(p.fid)}" data-k="${p.k}"
        style="left:${p.ini * cw + 1}px;width:${(p.fin - p.ini + 1) * cw - 2}px;background:${colorProyecto(fl.proyecto)}"
        title="${esc(fl.codigo)} · ${esc(fl.proyecto)} · ETD ${esc(fl.etdTxt)} · posición ${p.k} · ${SC.hhmm(p.ini * 15)}–${SC.hhmm(p.fin * 15 + 15)}">${esc(fl.codigo)} · ${p.k}</div>`;
    }
    pool += `</div></div>`;
  });
  pool += `</div>`;
  // filas
  let nConsec = 0, filas = "";
  dia.filas.forEach((f, r) => {
    const vf = v.filas[r];
    const ant = SC.up(f.marca) === "ANTERIOR";
    const fj = f.fijo;
    if (!ant) nConsec++;
    // mapa franja -> pieza (para arrastrar desde la fila)
    const pzSlot = {};
    for (const a of f.asig) {
      const p = (v.piezas[a.fid] || []).find(x => x.k === a.k);
      if (p) p.slots.forEach(s => { (pzSlot[s] ||= []).push(a); });
    }
    let celdas = "", prev = null;
    for (let s = 0; s < NF; s++) {
      const c = vf.celdas[s];
      const cls = ["c"];
      let estilo = "";
      if (c.turno) cls.push("t");
      const tienePieza = !!pzSlot[s];
      if (tienePieza) {
        cls.push("b");
        const fl = porId[pzSlot[s][0].fid];
        estilo = `background:${colorProyecto(fl.proyecto)}`;
        const cn = claseNov(d, fl); if (cn) cls.push(cn);
        if (APP.marcado && pzSlot[s].some(a => a.fid === APP.marcado)) cls.push("marcada");
        if (APP.sel && APP.sel.r === r && pzSlot[s].some(a => a.fid === APP.sel.fid && a.k === APP.sel.k)) cls.push("sel");
      } else if (c.fijo) cls.push("fj");
      else if (c.texto) cls.push("x");
      if (c.fuera || c.raro) cls.push("err");
      const etiqueta = c.contenido && c.contenido !== prev ? `<span>${esc(c.contenido)}</span>` : "";
      prev = c.contenido;
      const datos = tienePieza ? ` data-fid="${esc(pzSlot[s][0].fid)}" data-k="${pzSlot[s][0].k}"` : "";
      celdas += `<div class="${cls.join(" ")}" data-s="${s}"${datos}${estilo ? ` style="${estilo}"` : ""}${c.contenido ? ` title="${esc(c.contenido)}"` : ""}>${etiqueta}</div>`;
    }
    const ro = soloLectura() ? "disabled" : "";
    const cargaHoy = fj && !ant;   // percnota o carga de hoy: horario y quitar solo en este día
    const quien = !ant && !APP.ver ? personaDeFila(d, f.id) : null;
    const sinAsignar = turnoSinPersona(d, f, quien);
    const roF = soloLectura() || (fj && !cargaHoy) ? "disabled" : "";
    const tFijo = !fj ? "" : cargaHoy
      ? `${TIPOS_FIJO[fj.tipo] || "Puesto fijo"} ${fj.etiqueta}${fj.horarioDia ? " (horario cambiado solo este día; bórralo para volver al configurado)" : ""}. Puedes cambiar el horario o quitarlo solo en este día. ${esTodas(fj.cubre) ? "Lleva vuelos de cualquier aerolínea." : `Solo lleva vuelos de ${fj.cubre || "su aerolínea"}.`}${fj.tipo === "OTRO" ? " La ubicación automática no le pone vuelos." : ""}`
      : `${TIPOS_FIJO[fj.tipo] || "Puesto fijo"} ${fj.etiqueta}${esTodas(fj.cubre) ? " (todas las aerolíneas)" : fj.cubre === "-" ? " (no recibe vuelos)" : ` (solo ${fj.cubre || "ninguna aerolínea"})`}: se cambia en Ficha de ${APP.rec.base} → Puestos fijos`;
    filas += `<div class="fila ${ant ? "anterior" : ""} ${fj ? "fijo" : ""}" data-r="${r}"><div class="izq">
      <span class="n num">${r + 1}</span>
      ${hayNombresProg() ? (quien ? `<span class="quien" title="${esc(quien.nombre)}"${estiloColorP(quien)}>${esc(quien.nombre)}</span>`
        : sinAsignar ? `<span class="quien sin-asig" title="Este turno no tiene persona en la programación">SIN ASIGNAR</span>` : `<span class="quien"></span>`) : ""}
      <select data-campo="marca" ${fj ? "disabled" : roF} title="${fj ? esc(tFijo) : "Consecutivo"}"><option value="">${ant ? "" : nConsec}</option><option value="ANTERIOR" ${ant ? "selected" : ""}>ANTERIOR</option></select>
      ${fj ? `<span class="tag-fijo" title="${esc((vf.etiquetaFijo && vf.etiquetaFijo.startsWith("PERC-") ? vf.etiquetaFijo + "\n" : "") + tFijo)}">${fj.tipo === "PERC" ? esc(vf.etiquetaFijo && vf.etiquetaFijo.startsWith("PERC-") ? vf.etiquetaFijo : "PERC") : esc(nombreFijo(fj))}</span>` : `<input class="est" data-campo="estado" value="${esc(f.estado)}" ${ro} title="Estado" maxlength="6">`}
      <input class="hor ${vf.kError ? "kerr" : ""} ${sinAsignar ? "sin-asig" : ""}" data-campo="horario" value="${esc(f.horario)}" ${roF} placeholder="${ant ? "ANTERIOR sin horario" : "HH:MM A HH:MM"}" title="${esc((fj ? tFijo : f.horario) + (quien ? "\nPersona: " + quien.nombre : ""))}">
      ${f.porque && !fj ? `<button type="button" class="porque" data-porque="${r}" title="${esc(f.porque)}">?</button>` : ""}
      <button class="quitar" data-quitar="${r}" title="${cargaHoy ? `Quitar este puesto (${(TIPOS_FIJO[fj.tipo] || "fijo").toLowerCase()}) solo en este día` : fj ? "Los puestos fijos se quitan en la Ficha de la base" : "Quitar fila"}" ${roF}>×</button></div>
      <div style="display:flex">${celdas}</div></div>`;
  });
  // la barra de horas y las piezas por asignar quedan fijas arriba: solo se desplazan las filas
  return `<div class="cab-t">${eje}${pool}</div>` + filas;
}



// Novedades del día en colores (no son errores): verde nuevos, rojo cancelados (salen del sorteo), azul atrasos y
// amarillo adelantos. Clic en uno para resaltarlo en el sorteo.
function htmlNovedadesDia(d) {
  const vs = APP.rec.vuelos[d] || [];
  const grupos = [["nuevo", "Nuevos", vs.filter(v => v.novedad === "NUEVO"), v => `${v.etdTxt}`, v => textoOrigen(v.origenNov || { fuente: v.fuente })],
    ["cancelado", "Cancelados (fuera del sorteo)", vs.filter(v => v.cancelado), v => `${v.etdTxt}`, v => textoOrigen(v.cancelado)],
    ["atraso", "Atrasos", vs.filter(v => v.cambio && v.cambio.tipo === "ATRASO"), v => `${v.cambio.antes} → ${v.etdTxt}`, v => textoOrigen(v.cambio)],
    ["adelanto", "Adelantos", vs.filter(v => v.cambio && v.cambio.tipo === "ADELANTO"), v => `${v.cambio.antes} → ${v.etdTxt}`, v => textoOrigen(v.cambio)]].filter(g => g[2].length);
  if (!grupos.length) return "";
  return `<h3>Novedades del día <span>${grupos.reduce((n, g) => n + g[2].length, 0)}</span></h3><div class="nov-dia">${grupos.map(([cls, tit, l, hora, org]) =>
    `<div class="nov-g ${cls}"><b>${tit}</b>${l.map(v => `<span class="nov-v ${cls}" data-fidnov="${esc(v.id)}" title="${esc(org(v))}">${esc(v.codigo)} <small>${esc(hora(v))}</small></span>`).join("")}</div>`).join("")}</div>`;
}
