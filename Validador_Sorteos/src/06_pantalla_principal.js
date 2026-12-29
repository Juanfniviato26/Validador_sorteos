/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 6 · La pantalla principal
   ──────────────────────────────────────────────────────────────────────────
   render(): decide qué se dibuja (inicio, resumen, un día, reglas, programación…). También el buscador
   del sorteo y la burbuja de horas grasa.
   Usa:  Todo lo anterior.
   Deja: render(), renderResumen(), renderItinerario().
   ══════════════════════════════════════════════════════════════════════════ */

/* ================================ RENDER ================================ */
// La última base y día abiertos se guardan para volver a abrirlos solos la próxima vez.
let tSesion = null,
  ultSesion = "";

// Anota qué proyección y qué día están abiertos, para reabrirlos al volver a abrir el archivo.
function recordarSesion() {
  if (VENTANA.P) return; // solo la ventana original recuerda dónde ibas
  const v = APP.rec && !APP.ver ? `${APP.rec.clave}|${APP.dia}` : "";
  if (v === ultSesion) return;
  ultSesion = v;
  clearTimeout(tSesion);
  tSesion = setTimeout(() => {
    (APP.rec && !APP.ver ? DB.put({ clave: "__sesion__", rec: APP.rec.clave, dia: APP.dia }) : DB.borrar("__sesion__")).catch(
      () => {}
    );
  }, 300);
}

// Al arrancar: reabre la última proyección y día de la sesión anterior (o la más reciente); si no hay, muestra el inicio.
async function abrirUltimo() {
  try {
    const ses = await DB.get("__sesion__");
    let r = ses && ses.rec ? await DB.get(ses.rec) : null;
    if (!r && (APP.claves || []).length) {
      // sin sesión guardada: la proyección modificada más recientemente
      const l = await DB.lista();
      l.sort((a, b) => String(b.actualizado || "").localeCompare(String(a.actualizado || "")));
      r = l[0] || null;
    }
    if (r) {
      abrirRegistro(r, ses && ses.rec === r.clave ? ses.dia : "RES");
      return;
    }
  } catch (e) {
    console.error(e);
  }
  render();
}

// Redibuja toda la pantalla según APP.dia: inicio, Generar manning, Resumen, Reglas, Programación o un día.
let PINTANDO = null; // solo mientras se pinta: personas de cada fila, ya buscadas (capítulo 14)

// Vuelve a pintar la pantalla completa y anota cuánto se demoró. Mientras pinta, PINTANDO guarda lo ya calculado.
function render() {
  const t0 = performance.now();
  const antes = PINTANDO;
  PINTANDO = new Map();
  try {
    renderInterno();
  } finally {
    PINTANDO = antes;
    anotarMedida("pintar " + nombrePantalla(APP.dia), performance.now() - t0);
  }
}

// Nombre de cada pantalla, para el medidor de velocidad.
const nombrePantalla = d =>
  ({
    AUD: "Auditoría de programaciones",
    RES: "Resumen del mes",
    REG: "Ficha de la base",
    MAN: "Manning",
    PROG: "Programación",
    NOV: "Novedades",
    ITI: "Itinerario",
    TRA: "Tránsitos",
    GEN: "Generar manning"
  })[d] || (/^\d+$/.test(d || "") ? "un día del sorteo" : "inicio");

// Decide qué pantalla toca según APP.dia y la pinta, dejando el sorteo en la misma hora y la misma fila.
function renderInterno() {
  cacheVal = {};
  // Si se vuelve a pintar el mismo día (por un cambio), el sorteo queda donde estabas: misma hora y misma fila.
  // Solo al cambiar de día (o cuando alguien ya guardó otra posición) se empieza desde el inicio.
  const tPrev = $("#tablero");
  if (!APP.scroll && tPrev && APP.dia === APP.diaPintado && APP.rec && APP.rec.clave === APP.recPintado)
    APP.scroll = { x: tPrev.scrollLeft, y: tPrev.scrollTop };
  APP.diaPintado = APP.dia;
  APP.recPintado = APP.rec && APP.rec.clave;
  if (/^\d+$/.test(APP.dia || "")) APP.diaSorteo = APP.dia; // último día del sorteo abierto (para Nueva ventana)
  recordarSesion();
  const main = $("#main");
  $("#bDeshacer").disabled = !APP.undo.length || soloHistorial();
  if (APP.dia === "GEN" && APP.rec) APP.dia = "ITI"; // con un mes abierto, Generar manning vive dentro del Itinerario
  anotarVista();
  pintarNav(); // Volver, Salir y la ruta (capítulo 42)
  if (APP.dia === "GEN") {
    pintarCtx();
    renderGen(main);
    return;
  }
  if (APP.dia === "AUD") {
    if (APP.rec) renderDias();
    else $("#dias").classList.add("oculto");
    pintarCtx();
    renderAuditoria(main);
    return;
  }
  if (!APP.rec) {
    $("#dias").classList.add("oculto");
    pintarCtx();
    renderInicio();
    return;
  }
  pintarCtx();
  renderDias();
  if (APP.dia === "RES") renderResumen(main);
  else if (APP.dia === "REG") renderReglas(main);
  else if (APP.dia === "MAN") renderManning(main);
  else if (APP.dia === "PROG") renderProg(main);
  else if (APP.dia === "NOV") renderNov(main);
  else if (APP.dia === "ITI") renderItinerario(main);
  else if (APP.dia === "TRA") renderTra(main);
  else renderDia(main);
}

// Pantalla de inicio: cargar manning, generar manning y lista de proyecciones guardadas en el navegador.
function renderInicio() {
  const main = $("#main");
  main.innerHTML =
    `<section class="inicio">
    <h2>Valida el sorteo contra el manning</h2>
    <p>Carga el manning del mes. Aparecen todos los días con sus vuelos; en cada día escribes los turnos y arrastras cada vuelo a la fila de la persona que lo cubre.</p>
    <div class="soltar" id="soltar">` +
    `<p style="margin:0 0 10px;color:var(--texto)">Arrastra aquí el manning (.xlsx). Puedes soltar varios a la vez, uno por base.</p>
      <button class="btn prim" id="bCargarIni">Escoger archivo</button>` +
    `</div>
    <p style="margin:12px 0 0">¿Todavía no tienes el manning? <button class="btn claro" id="bGenIni">Generar manning desde el consolidado de vuelos</button>` +
    `</p>
    <p style="margin:8px 0 0">¿Solo auditas la programación de una base? <button class="btn claro" id="bAudIni">Auditoría de programaciones de las bases</button>` +
    `</p>
    <h3 style="font-size:16px;margin:24px 0 6px">Proyecciones guardadas en este navegador</h3>
    <p class="sub" style="color:var(--suave);margin:0 0 6px">Tu trabajo se guarda solo en este computador, aunque cierres el archivo o lo apagues. Ojo: se pierde si borras el historial del navegador o abres el archivo en otro navegador. Para tener una copia en OneDrive, usa Archivo → Carpeta general.</p>
    <ul class="guardados" id="lGuardados">` +
    `<li style="color:var(--suave)">Buscando…</li></ul>
  </section>`;
  $("#bCargarIni").onclick = () => $("#fManning").click();
  $("#bGenIni").onclick = () => {
    APP.dia = "GEN";
    render();
  };
  $("#bAudIni").onclick = () => {
    APP.dia = "AUD";
    render();
  };
  const z = $("#soltar");
  z.ondragover = e => {
    e.preventDefault();
    z.classList.add("sobre");
  };
  z.ondragleave = () => z.classList.remove("sobre");
  z.ondrop = e => {
    e.preventDefault();
    z.classList.remove("sobre");
    if (e.dataTransfer.files.length) cargarManning(e.dataTransfer.files);
  };
  DB.lista()
    .then(lista => {
      const ul = $("#lGuardados");
      if (!ul) return;
      lista.sort((a, b) => String(b.actualizado).localeCompare(String(a.actualizado)));
      ul.innerHTML = lista.length
        ? lista
            .map(
              r =>
                `<li><span><b>${esc(nombreUnidad(r.clave))}` +
                `</b> · ${esc(nombreMes(r.mes))}
        <small style="color:var(--suave)"> · actualizado ${esc(fechaHora(r.actualizado))} · ${r.hist?.length || 0} copia(s) en historial</small>` +
                `</span>
        <span><button class="btn claro" data-abrir="${esc(r.clave)}">Abrir</button>
        <button class="btn claro" data-borrar="${esc(r.clave)}">Eliminar</button></span></li>`
            )
            .join("")
        : `<li style="color:var(--suave)">Todavía no hay proyecciones. Carga un manning para empezar.</li>`;
      ul.onclick = async e => {
        const a = e.target.dataset.abrir,
          b = e.target.dataset.borrar;
        if (a) abrirRegistro(await DB.get(a));
        if (b) {
          const r = await dialogo(
            "Eliminar proyección",
            `<p>Se borra la proyección <b>${esc(nombreUnidad(b))} · ${esc(nombreMes(b.split("|")[1]))}` +
              `</b> y su historial de este equipo. Esto no se puede deshacer.</p>`,
            [{ t: "Cancelar" }, { t: "Eliminar", prim: true }]
          );
          if (r === 1) {
            await DB.borrar(b);
            refrescarClaves();
            renderInicio();
          }
        }
      };
    })
    .catch(() => {
      $("#lGuardados").innerHTML =
        `<li>Este navegador no permite guardar datos locales. Usa "Descargar respaldo" para no perder el trabajo.</li>`;
    });
}

// Barra de pestañas en el orden del trabajo y un botón por día (verde u rojo según alertas).
function renderDias() {
  const nav = $("#dias");
  nav.classList.remove("oculto");
  // Vuelos ▾ (Itinerario, Manning, Novedades, Tránsitos) → Programación → Resumen → Auditoría → Ficha │ los días del mes
  const nNov = (APP.rec.novedades || []).length,
    dorado = Object.values(APP.rec.transitos || {}).some(t => t.dorado),
    deVuelos = ["ITI", "MAN", "NOV", "TRA"].includes(APP.dia);
  const p = (k, t, sub = "", tit = "") =>
    `<button class="dia-t res ${APP.dia === k ? "act" : ""}" data-dia="${k}"${tit ? ` title="${tit}"` : ""}>` +
    `${t}${sub ? `<small>${sub}</small>` : ""}</button>`;
  const pest = [
    menuC(
      `Vuelos${nNov ? ` (${nNov})` : ""}`,
      [
        p("ITI", "Itinerario", "Todos los vuelos del mes y generar el manning"),
        p("MAN", "Manning", "Cuántas personas pide cada vuelo"),
        p("NOV", `Novedades${nNov ? ` (${nNov})` : ""}`, "Actualización de Wingo, JetSMART o COPA"),
        p("TRA", "Tránsitos", dorado ? "Hay vuelos en dorado por guardar" : "Tiempo en tierra de los aviones de JetSMART")
      ].join(""),
      { cls: `dia-t res ${deVuelos ? "act" : ""} ${dorado ? "dorado" : ""}`, izq: true }
    ),
    p("PROG", "Programación"),
    p("RES", "Resumen", "", "Resumen del mes"),
    p("AUD", "Auditoría", "", "Auditoría de las programaciones que hacen las bases"),
    p("REG", "Ficha", "", `Ficha de ${esc(nombreUnidad(APP.rec.clave))}`)
  ];
  // color de cada día: verde = listo, ámbar = empezado con pendientes, gris = sin empezar
  const dias = diasDelMes().map(d => {
    const dd = APP.rec.dias[d] || {},
      sp = hayNombresProg() ? (dd.filas || []).filter(f => turnoSinPersona(d, f)).length : 0,
      n = val(d).alertas.length + sp,
      av = dd.avance || "",
      est = !n ? "ok" : !av && (!dd.filas || diaSinTrabajo(dd)) ? "nada" : "mal";
    return (
      `<button class="dia-t ${est} ${APP.dia === d ? "act" : ""} ${av ? "av-" + av : ""}" data-dia="${d}" title="${est === "nada" ? "Sin empezar" : n ? "Con pendientes: mira el Resumen del día" : "Listo"}${av ? ` · ${av === "revisado" ? "Revisado" : "Armado"}` : ""}">
      <span class="s">` + `${diaSemana(APP.rec.mes, d)}</span><span class="d num">${+d}</span><span class="e"></span></button>`
    );
  });
  const x0 = (nav.querySelector(".dias-l") || {}).scrollLeft || 0;
  nav.innerHTML = `<div class="dias-p">${pest.join("")}</div><div class="dias-l">${dias.join("")}</div>`;
  const l = nav.querySelector(".dias-l"),
    act = l.querySelector(".act");
  l.scrollLeft = x0;
  if (
    act &&
    (act.offsetLeft - l.offsetLeft < l.scrollLeft ||
      act.offsetLeft - l.offsetLeft + act.offsetWidth > l.scrollLeft + l.clientWidth)
  )
    l.scrollLeft = act.offsetLeft - l.offsetLeft - l.clientWidth / 2;
}

/* ---------------- buscador del sorteo: busca un vuelo en todos los días y lleva hasta él ---------------- */
// Dónde está cada vuelo que coincide: día, fila (o bandeja si tiene posiciones por asignar) y el vuelo.
function buscarEnSorteo(q) {
  const t = SC.up(q || "").replace(/[\s-]+/g, "");
  if (t.length < 2) return [];
  const out = [];
  for (const d of diasDelMes()) {
    const v = val(d),
      dia = diaDe(d);
    for (const x of vuelosDia(d)) {
      if (
        !SC.up(`${x.codigo}|${x.vuelo}|${x.num}`)
          .replace(/[\s-]+/g, "")
          .includes(t)
      )
        continue;
      const filas = dia.filas
        .map((f, r) => (!SC.esOjt(f.horario) && (f.asig || []).some(a => a.fid === x.id) ? r : -1))
        .filter(r => r >= 0);
      const pend = v.pendientes.filter(p => p.fid === x.id).length;
      out.push({ d, fid: x.id, codigo: x.codigo, etd: x.etdTxt, proyecto: x.proyecto, filas, pend });
    }
  }
  return out;
}

// Abre el día del vuelo y lo señala: se desplaza hasta su primera celda en el sorteo o, si no está ubicado, hasta la bandeja.
function irAVuelo(d, fid) {
  APP.marcado = fid;
  APP.flash = fid;
  if (APP.dia !== d) {
    APP.dia = d;
    render();
    window.scrollTo(0, 0);
  } else render();
}

// Lleva la pantalla hasta la pieza del vuelo fid (en una fila o en la bandeja) y la hace destellar.
function irAPieza(fid) {
  const sel = `[data-fid="${CSS.escape(fid)}"]`;
  const el =
    document.querySelector(`#tablero .fila ${sel}`) ||
    document.querySelector(`.pieza${sel}`) ||
    document.querySelector(`#tVuelos tr${sel}`);
  if (!el) return;
  el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
  document.querySelectorAll(`#tablero ${sel}, .pieza${sel}`).forEach(x => {
    x.classList.remove("destello");
    void x.offsetWidth;
    x.classList.add("destello");
  });
}

// Conecta el buscador del sorteo: busca en todos los días y, al escoger un resultado, va hasta el vuelo.
function bindBuscaSorteo() {
  const inp = $("#busqS"),
    res = $("#resS");
  if (!inp) return;
  let lista = [];
  const pintar = () => {
    lista = buscarEnSorteo(inp.value);
    if (!SC.norm(inp.value)) {
      res.hidden = true;
      return;
    }
    res.hidden = false;
    res.innerHTML = lista.length
      ? lista
          .slice(0, 40)
          .map(
            (x, i) =>
              `<button type="button" data-ir="${i}"><b>${esc(x.codigo)}</b> · día ${+x.d} · ETD ${esc(x.etd)}
        <small>` +
              `${x.filas.length ? `fila ${x.filas.map(r => r + 1).join(", ")}` : ""}${x.filas.length && x.pend ? " · " : ""}${x.pend ? `${x.pend} por asignar (bandeja)` : ""}` +
              `</small></button>`
          )
          .join("") + (lista.length > 40 ? `<small>… y ${lista.length - 40} más</small>` : "")
      : `<small>Ningún vuelo con "${esc(inp.value)}" en este mes.</small>`;
  };
  inp.oninput = () => {
    APP.busqS = inp.value;
    pintar();
  };
  inp.onfocus = () => {
    if (SC.norm(inp.value)) pintar();
  };
  inp.onkeydown = e => {
    if (e.key === "Enter") {
      const aqui = lista.find(x => x.d === APP.dia) || lista[0];
      if (aqui) {
        res.hidden = true;
        irAVuelo(aqui.d, aqui.fid);
      }
    }
    if (e.key === "Escape") {
      res.hidden = true;
    }
  };
  res.onclick = e => {
    const b = e.target.closest("[data-ir]");
    if (!b) return;
    const x = lista[+b.dataset.ir];
    res.hidden = true;
    irAVuelo(x.d, x.fid);
  };
  document.addEventListener("pointerdown", function fuera(ev) {
    if (!ev.target.closest(".busca-s")) {
      res.hidden = true;
      document.removeEventListener("pointerdown", fuera);
    }
  });
}

/* ---------------- horas grasa: tiempo de turno de vuelos sin vuelos asignados ---------------- */
// Por cada fila con horario, en este día: franjas del turno, franjas ocupadas y la diferencia (grasa). En los turnos de
// vuelos, ocupada es la que tiene vuelo. Percnota, carga, terna y otros puestos fijos están ocupados todo su turno: entran
// en el total del día y no suman grasa (fijosH). Las filas ANTERIOR cuentan solo su parte de este día.
const TIPOS_GRASA = {
  VUELO: "Turnos de vuelos",
  PERC: "Percnota",
  CARGA: "Carga",
  TERNA: "Terna",
  OTRO: "Otros puestos fijos",
  OJT: "OJT (capacitación)"
};

// Horas grasa del día d: por turno, las franjas pagadas sin vuelos asignados, y el % del día.
function horasGrasa(d) {
  const v = val(d),
    dia = diaDe(d);
  const filas = [];
  let tot = 0,
    cub = 0,
    fij = 0;
  dia.filas.forEach((f, r) => {
    const tipo = f.fijo ? (TIPOS_GRASA[f.fijo.tipo] ? f.fijo.tipo : "PERC") : SC.esOjt(f.horario) ? "OJT" : "VUELO";
    const vf = v.filas[r];
    if (!vf) return;
    const turno = vf.celdas.filter(c => c.turno).length;
    if (!turno) return;
    if (tipo !== "VUELO") {
      fij += turno;
      filas.push({ r, tipo, horario: f.horario, ant: SC.up(f.marca) === "ANTERIOR", h: turno / 4, hv: turno / 4, g: 0 });
      return;
    }
    const conV = vf.celdas.filter(c => c.turno && c.codigos.length).length;
    filas.push({
      r,
      tipo,
      horario: f.horario,
      ant: SC.up(f.marca) === "ANTERIOR",
      h: turno / 4,
      hv: conV / 4,
      g: (turno - conV) / 4
    });
    tot += turno;
    cub += conV;
  });
  return {
    filas,
    total: (tot + fij) / 4,
    ocupadas: (cub + fij) / 4,
    grasa: (tot - cub) / 4,
    pct: tot + fij ? ((tot - cub) / (tot + fij)) * 100 : 0,
    fijosH: fij / 4
  };
}

// Burbuja de horas grasa, fila por fila.
function htmlGrasa(d) {
  const g = horasGrasa(d);
  const hf = hComa;
  return (
    `<div class="panel-grasa" id="panelGrasa"><div class="pg-cab"><b>Horas grasa del día ${+d}</b>` +
    `<button class="btn claro" id="bGrasaX" title="Cerrar">×</button>` +
    `</div>
    <div class="pg-tipos sub">Percnota, carga y terna están ocupadas todo su turno: sus ${hf(g.fijosH)} h entran en el total y no suman grasa.${val(d).pendientes.length ? " Aquí se cuenta solo lo que ya está puesto en el sorteo." : ""}` +
    `</div>
    <div class="pg-total"><span class="pg-pct ${g.pct > 40 ? "malo" : ""}">` +
    `${g.pct.toFixed(1)}%</span> de grasa · ${hf(g.grasa)} h sin vuelos de ${hf(g.total)} h de turno (${hf(g.ocupadas)} h ocupadas)</div>
    <div class="pg-lista">` +
    `<table><thead><tr><th>Fila</th><th>Turno</th><th>Tipo</th><th>Horas</th><th>Ocupadas</th><th>Grasa</th></tr>` +
    `</thead><tbody>
    ${
      g.filas
        .map(
          x =>
            `<tr data-gr="${x.r}"><td class="num">${x.r + 1}</td><td class="num">` +
            `${esc(x.horario)}${x.ant ? " <small>(anterior)</small>" : ""}</td><td>${esc(TIPOS_GRASA[x.tipo])}</td>` +
            `<td class="num">${hf(x.h)}</td><td class="num">${hf(x.hv)}</td>
      <td class="num ${x.h && x.g / x.h > 0.5 ? "malo" : ""}"><b>${hf(x.g)} h</b> <small>` +
            `${x.h ? ((x.g / x.h) * 100).toFixed(0) : 0}%</small></td></tr>`
        )
        .join("") || `<tr><td colspan="6" class="sub">No hay turnos.</td></tr>`
    }
    </tbody>` +
    `</table></div></div>`
  );
}

// Abre y cierra la burbuja de horas grasa.
function bindGrasa(d) {
  $("#bGrasa").onclick = () => {
    APP.verGrasa = !APP.verGrasa;
    if (APP.verGrasa) APP.verResumen = false;
    guardarScroll();
    render();
  };
  const x = $("#bGrasaX");
  if (x)
    x.onclick = () => {
      APP.verGrasa = false;
      guardarScroll();
      render();
    };
  document.querySelectorAll("[data-gr]").forEach(
    tr =>
      (tr.onclick = () => {
        const f = document.querySelector(`#tablero .fila[data-r="${tr.dataset.gr}"]`);
        if (f) {
          f.scrollIntoView({ block: "center", behavior: "smooth" });
          f.classList.remove("destello");
          void f.offsetWidth;
          f.classList.add("destello");
        }
      })
  );
}

// Pantalla Itinerario: todos los vuelos del mes en una tabla, con buscador por número de vuelo, proyecto o fecha.
// Clic en un vuelo: abre su día con el vuelo resaltado.
// Gráfica del itinerario: un barra por día del mes con la cantidad de vuelos (o posiciones, u horas de posición),
// de todas las aerolíneas o de una. No cuenta vuelos excluidos ni cancelados. Clic en una barra: abre ese día.
const METRICAS_ITI = {
  vuelos: ["Vuelos", v => 1],
  pos: ["Posiciones", v => Math.max(0, ...(v.need || [0]))],
  horas: ["Horas de posición", v => (v.need || []).reduce((a, b) => a + b, 0) / 4]
};

// Gráfica del Itinerario: vuelos, posiciones u horas de cada día del mes, por aerolínea.
function htmlGraficaMes() {
  const met = METRICAS_ITI[APP.itiMet] ? APP.itiMet : "vuelos",
    [nomMet, valor] = METRICAS_ITI[met];
  const aero = APP.itiAero || "";
  const [y, m] = APP.rec.mes.split("-").map(Number);
  const dias = diasDelMes();
  const proyectos = [...new Set(dias.flatMap(d => (APP.rec.vuelos[d] || []).map(v => v.proyecto)))].sort();
  const datos = dias.map(d => {
    const vs = (APP.rec.vuelos[d] || []).filter(v => !v.excluido && !v.cancelado && (!aero || v.proyecto === aero));
    const por = {};
    for (const v of vs) por[v.proyecto] = (por[v.proyecto] || 0) + valor(v);
    return { d, total: vs.reduce((n, v) => n + valor(v), 0), por, dow: new Date(Date.UTC(y, m - 1, +d)).getUTCDay() };
  });
  const max = Math.max(1, ...datos.map(x => x.total)),
    prom = datos.reduce((n, x) => n + x.total, 0) / datos.length;
  const paso = max <= 10 ? 2 : max <= 25 ? 5 : max <= 60 ? 10 : max <= 150 ? 25 : max <= 300 ? 50 : 100,
    tope = Math.ceil(max / paso) * paso;
  const W = 980,
    H = 250,
    M = { l: 40, r: 12, t: 16, b: 38 },
    bw = (W - M.l - M.r) / datos.length;
  const yv = v => H - M.b - (v / tope) * (H - M.t - M.b);
  const fmtN = v => (met === "horas" ? (Math.round(v * 10) / 10).toString().replace(".", ",") : String(Math.round(v)));
  const grid = [];
  for (let v = 0; v <= tope; v += paso)
    grid.push(
      `<line x1="${M.l}" x2="${W - M.r}" y1="${yv(v)}" y2="${yv(v)}" stroke="#e6e8ec"/>` +
        `<text x="${M.l - 6}" y="${yv(v) + 4}" text-anchor="end" font-size="11" fill="#6b7480">${v}</text>`
    );
  const maxD = datos.reduce((a, x) => (x.total > a.total ? x : a), datos[0]),
    minD = datos.reduce((a, x) => (x.total < a.total ? x : a), datos[0]);
  const barras = datos
    .map((x, i) => {
      const h = H - M.b - yv(x.total),
        xx = M.l + i * bw + bw * 0.18,
        w = bw * 0.64;
      const det = Object.entries(x.por)
        .sort((a, b) => b[1] - a[1])
        .map(([p, n]) => `${p}: ${fmtN(n)}`)
        .join("\n");
      const finde = x.dow === 0 || x.dow === 6;
      const r = Math.min(4, w / 2, h);
      return (
        `<g class="g-barra" data-giradia="${x.d}"><title>` +
        `${DSEM[x.dow]} ${+x.d}: ${fmtN(x.total)} ${nomMet.toLowerCase()}${det && !aero ? "\n" + det : ""}\nClic: abrir el día</title>
      <rect x="${M.l + i * bw}" y="${M.t}" width="${bw}" height="${H - M.t - M.b}" fill="transparent"/>
      ${x.total ? `<path d="M${xx},${H - M.b} V${H - M.b - h + r} Q${xx},${H - M.b - h} ${xx + r},${H - M.b - h} H${xx + w - r} Q${xx + w},${H - M.b - h} ${xx + w},${H - M.b - h + r} V${H - M.b} Z" fill="${x === maxD ? "#0f2a4a" : "#3d6fa8"}"/>` : ""}
      ${
        x === maxD || x === minD
          ? `<text x="${xx + w / 2}" y="${H - M.b - h - 5}" text-anchor="middle" font-size="11" font-weight="700" fill="#1d2229">` +
            `${fmtN(x.total)}</text>`
          : ""
      }
      <text x="${xx + w / 2}" y="${H - M.b + 14}" text-anchor="middle" font-size="11" fill="${finde ? "#b3261e" : "#1d2229"}">` +
        `${+x.d}</text>
      <text x="${xx + w / 2}" y="${H - M.b + 27}" text-anchor="middle" font-size="9.5" fill="#8a929c">` +
        `${"DLMXJVS"[x.dow]}</text></g>`
      );
    })
    .join("");
  const lp = yv(prom);
  return (
    `<div class="panel g-mes"><h3>${esc(nomMet)} por día <span>` +
    `${esc(aero || "todas las aerolíneas")} · promedio ${fmtN(prom)} por día · más: ${DSEM[maxD.dow]} ${+maxD.d} (${fmtN(maxD.total)}) · menos: ${DSEM[minD.dow]} ${+minD.d} (${fmtN(minD.total)})</span>` +
    `</h3>
    <div class="g-filtros"><span class="seg">${Object.entries(METRICAS_ITI)
      .map(([k, [n]]) => `<button data-itimet="${k}" class="${k === met ? "act" : ""}">${n}</button>`)
      .join("")}</span>
      <select id="itiAero"><option value="">Todas las aerolíneas</option>` +
    `${proyectos.map(p => `<option ${p === aero ? "selected" : ""}>${esc(p)}</option>`).join("")}` +
    `</select>
      <span class="sub">Sin vuelos excluidos ni cancelados. Fin de semana en rojo. Pasa el mouse por una barra para ver el detalle por aerolínea.</span>` +
    `</div>
    <svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(nomMet)} por día del mes">` +
    `${grid.join("")}${barras}
      <line x1="${M.l}" x2="${W - M.r}" y1="${lp}" y2="${lp}" stroke="#c0581b" stroke-width="1.5" stroke-dasharray="5 4"/>` +
    `<rect x="${M.l + 4}" y="${lp - 17}" width="${(String(fmtN(prom)).length + 9) * 6.4}" height="14" rx="3" fill="#fff" opacity=".9"/>` +
    `<text x="${M.l + 8}" y="${lp - 6}" font-size="11" fill="#9a4614">promedio ${fmtN(prom)}</text></svg></div>`
  );
}

// Botones y selector de la gráfica del mes.
function bindGraficaMes() {
  document.querySelectorAll("[data-itimet]").forEach(
    b =>
      (b.onclick = () => {
        APP.itiMet = b.dataset.itimet;
        render();
      })
  );
  const s = $("#itiAero");
  if (s)
    s.onchange = () => {
      APP.itiAero = s.value;
      render();
    };
  document.querySelectorAll("[data-giradia]").forEach(
    g =>
      (g.onclick = () => {
        APP.dia = g.dataset.giradia;
        render();
        window.scrollTo(0, 0);
      })
  );
}

// Pestaña Itinerario: generar el manning, la gráfica del mes y la tabla de todos los vuelos con su validación.
function renderItinerario(main) {
  const [y, m] = APP.rec.mes.split("-").map(Number);
  const filas = [];
  for (const d of diasDelMes()) {
    const v = val(d),
      fecha = new Date(Date.UTC(y, m - 1, +d));
    for (const x of [...(APP.rec.vuelos[d] || [])].sort((a, b) => (a.etd ?? 0) - (b.etd ?? 0))) {
      const i = v.infoV[x.id];
      const nov =
        x.novedad === "NUEVO"
          ? `<span class="tag-nov nuevo" title="${esc(textoOrigen(x.origenNov || { fuente: x.fuente }))}">NUEVO</span>`
          : x.cancelado
            ? `<span class="tag-nov cancelado" title="${esc(textoOrigen(x.cancelado))}">CANCELADO</span>`
            : x.cambio
              ? `<span class="tag-nov ${x.cambio.tipo === "ATRASO" ? "atraso" : "adelanto"}" title="${esc(textoOrigen(x.cambio))}">` +
                `${x.cambio.tipo} ${x.cambio.min}′</span>`
              : "";
      const tr = transitoDe(d, x);
      const buscar = [
        x.codigo,
        x.vuelo,
        x.proyecto,
        `${+d}/${m}`,
        `${d}/${String(m).padStart(2, "0")}`,
        `${d}/${String(m).padStart(2, "0")}/${y}`,
        `${y}-${String(m).padStart(2, "0")}-${d}`,
        DSEM[fecha.getUTCDay()]
      ].join("|");
      filas.push(
        `<tr class="vuelo ${x.excluido ? "v-excl" : ""}" data-dia="${d}" data-fid="${esc(x.id)}" data-b="${esc("|" + SC.up(buscar).replace(/[\s-]+/g, "") + "|")}">
        <td class="num">` +
          (`${DSEM[fecha.getUTCDay()]} ${d}/${String(m).padStart(2, "0")}</td><td class="num">` +
            `${esc(x.codigo)}${tagFerry(x)}`) +
          `</td><td>${esc(x.proyecto)}</td><td class="num">${esc(x.etdTxt)}</td>
        <td>${esc(x.origen)}</td><td>${esc(x.destino)}</td><td class="num">` +
          `${x.excluido ? "—" : i ? (i.reqMax ? `${i.cob}/${i.reqMax}` : "—") : ""}</td>
        <td>${x.excluido ? `<span class="sub">excluido</span>` : i ? esc(i.estado) : ""}</td><td>` +
          `${x.charter ? `<span class="tag-ch">CHARTER</span>` : ""}${nov}${tr ? ` <span class="tag-nov ${tr.dorado ? "dorado" : "tr"}">TR ${durTxt(tr.min)}</span>` : ""}` +
          `</td></tr>`
      );
    }
  }
  main.innerHTML =
    `${avisoHist()}<div class="cab-dia">` +
    `<h2>Itinerario de ${esc(nombreUnidad(APP.rec.clave))} · ${esc(nombreMes(APP.rec.mes))}</h2>` +
    `<span class="sub">Todos los vuelos del mes, con sus novedades. Clic en un vuelo para abrir su día.</span></div>
    <details class="panel gen-iti" id="genIti" ${APP.genIti === false ? "" : "open"}><summary>` +
    `<b>Cargar el consolidado y generar el manning</b> <span class="sub">antes estaba en la pestaña Generar manning</span>` +
    `</summary><div id="genZona"></div></details>
    ${htmlGraficaMes()}
    <div class="panel"><h3>` +
    `<input type="search" id="busqI" class="buscador ancho" placeholder="Buscar por número de vuelo, proyecto o fecha (ej. 5301, JETSMART, 26/11, Lun)" value="${esc(APP.busqI || "")}"> <span id="cuentaI">` +
    `</span></h3>
      <div class="desliza" style="max-height:none"><table class="t-iti"><thead><tr><th>Fecha</th><th>Vuelo</th>` +
    `<th>Proyecto</th><th>ETD</th><th>Origen</th><th>Destino</th><th>Posiciones</th><th>Validación</th>` +
    `<th>Novedad</th></tr></thead>
      <tbody id="tIti">${filas.join("")}</tbody></table></div></div>`;
  bindAvisoHist();
  bindGraficaMes();
  renderGen($("#genZona"), true);
  $("#genIti").ontoggle = e => {
    APP.genIti = e.currentTarget.open;
  };
  const filtrar = () => {
    const ts = SC.up(APP.busqI || "")
      .split(/\s+/)
      .map(t => t.replace(/-/g, ""))
      .filter(Boolean);
    let n = 0;
    // una fecha (con /) tiene que coincidir completa: 5/10 no trae el 15/10 ni el 25/10
    document.querySelectorAll("#tIti tr").forEach(tr => {
      const ok = ts.every(t => (t.includes("/") ? tr.dataset.b.includes("|" + t + "|") : tr.dataset.b.includes(t)));
      tr.style.display = ok ? "" : "none";
      if (ok) n++;
    });
    $("#cuentaI").textContent = `${n} de ${filas.length} vuelos`;
  };
  filtrar();
  $("#busqI").oninput = e => {
    APP.busqI = e.target.value;
    filtrar();
  };
  $("#tIti").onclick = e => {
    const tr = e.target.closest("tr[data-dia]");
    if (!tr) return;
    APP.dia = tr.dataset.dia;
    APP.marcado = tr.dataset.fid;
    render();
    window.scrollTo(0, 0);
  };
}

// Pantalla Resumen del mes: estado y contadores de cada día, y comparación contra el historial si está activa.
function renderResumen(main) {
  const cmp = APP.comparar;
  let filas = "",
    tot = { v: 0, c: 0, u: 0, n: 0, p: 0, ht: 0, ha: 0, r: 0, a: 0, ch: 0 };
  for (const d of diasDelMes()) {
    const v = val(d),
      c = v.cont,
      R = datosResumen(d); // lo mismo que dice el botón Resumen de ese día
    const ch = cmp ? SC.compararDias(diaDe(d), cmp.dias[d]) : 0;
    tot.v += c.vuelos;
    tot.c += c.completas;
    tot.u += c.unaPos;
    tot.n += c.noAparecen;
    tot.p += c.piezasPendientes;
    tot.ht += c.horasTurno;
    tot.ha += c.horasAsig;
    tot.tv = (tot.tv || 0) + c.turnosVuelo;
    tot.tc = (tot.tc || 0) + c.turnosCarga;
    tot.tp = (tot.tp || 0) + c.turnosPerc;
    tot.r += R.rojo.length;
    tot.a += R.ama.length;
    tot.ch += ch;
    filas +=
      `<tr data-dia="${d}"><td>${diaSemana(APP.rec.mes, d)} ${+d}</td><td class="num">${c.vuelos}</td>` +
      `<td class="num">` +
      `${c.completas}</td>
      <td class="num">${c.unaPos}</td><td class="num ${c.noAparecen ? "malo" : ""}">${c.noAparecen}</td>
      <td class="num ${c.piezasPendientes ? "malo" : ""}">${c.piezasPendientes}</td><td class="num">` +
      `${c.horasTurno.toFixed(2)}</td>
      <td class="num">${c.horasAsig.toFixed(2)}</td><td class="num">${c.turnosVuelo}</td><td class="num">` +
      `${c.turnosCarga}</td><td class="num">${c.turnosPerc}</td><td class="num ${R.rojo.length ? "malo" : ""}">` +
      `${R.rojo.length}</td><td class="num">${R.ama.length}</td>
      ${cmp ? `<td class="num">${ch}</td>` : ""}</tr>`;
  }
  main.innerHTML =
    `${avisoHist()}
    <div class="cab-dia"><h2>Resumen de ${esc(nombreMes(APP.rec.mes))}</h2>
      <span class="sub">${esc(nombreUnidad(APP.rec.clave))} · manning: ${esc(APP.rec.manning?.archivo || "—")}` +
    `</span>
      <span style="flex:1"></span>` +
    `<button class="btn prim" id="bCierre" title="Excel con cada turno de vuelos del mes: si fue obligatorio u opcional y por qué, comparando lunes con lunes, martes con martes…">Análisis de cierre del mes</button>` +
    `</div>
    ${htmlSubRes()}
    ${
      (APP.resVista || "oper") !== "oper"
        ? htmlResumenVista(APP.resVista)
        : `${htmlCambiosMes()}
    ${
      cmp
        ? `<p class="sub" style="color:var(--suave);margin:0 0 8px">Comparando con la copia del historial "${esc(cmp.nota || "sin nota")}" (${esc(fechaHora(cmp.fecha))}). <button class="btn claro" id="bQuitarCmp">Quitar comparación</button>` +
          `</p>`
        : ""
    }
    <div class="panel">` +
          `<div class="desliza" style="max-height:none"><table class="resumen">
      <thead><tr><th>Día</th><th>Vuelos</th><th>Vuelos completos</th><th>Una sola posición</th>` +
          `<th>No aparecen</th>
      <th>Piezas sin asignar</th><th>Horas en turno</th><th>Horas asignadas</th><th>Turnos de vuelo</th>` +
          (`<th>Turnos de carga</th><th>Turnos de percnota</th><th>Por corregir</th><th>Alertas</th>` +
            `${cmp ? "<th>Filas cambiadas</th>" : ""}` +
            `</tr>`) +
          `</thead>
      <tbody>${filas}</tbody>
      <tfoot><tr style="font-weight:600"><td>Total</td><td class="num">${tot.v}</td><td class="num">${tot.c}` +
          `</td><td class="num">${tot.u}</td>
      <td class="num">${tot.n}</td><td class="num">${tot.p}</td><td class="num">${tot.ht.toFixed(2)}</td>` +
          (`<td class="num">${tot.ha.toFixed(2)}</td>
      <td class="num">${tot.tv}</td><td class="num">${tot.tc}</td><td class="num">${tot.tp}</td>` +
            `<td class="num">`) +
          (`${tot.r}</td><td class="num">${tot.a}</td>${cmp ? `<td class="num">${tot.ch}</td>` : ""}</tr></tfoot></table>` +
            `</div></div>`)
    }`;
  bindSubRes();
  main.querySelectorAll("tbody").forEach(
    tb =>
      (tb.onclick = e => {
        const tr = e.target.closest("tr[data-dia]");
        if (tr) {
          APP.dia = tr.dataset.dia;
          APP.capa = "proy";
          render();
        }
      })
  );
  const bdA = $("#bDeshacerArmado");
  if (bdA) bdA.onclick = deshacerArmado;
  const boC = $("#bOcultarCambios");
  if (boC)
    boC.onclick = () => {
      delete APP.rec.armado;
      APP.antesArmado = null;
      guardar();
      render();
    };
  const q = $("#bQuitarCmp");
  if (q)
    q.onclick = () => {
      APP.comparar = null;
      render();
    };
  const bci = $("#bCierre");
  if (bci) bci.onclick = excelCierreMes;
  bindAvisoHist();
}

// Franja de aviso cuando se está viendo una copia del historial (solo lectura).
function avisoHist() {
  if (!APP.ver) return "";
  return (
    `<div class="aviso-hist">` +
    `<span>Estás viendo la copia del historial <b>"${esc(APP.ver.nota || "sin nota")}"</b> del ${esc(fechaHora(APP.ver.fecha))}. Es solo lectura.</span>
    <button class="btn claro" id="bVolverProy">Volver a la proyección</button>` +
    `</div>`
  );
}

// Conecta el botón "Volver a la proyección" de la franja de historial.
function bindAvisoHist() {
  const b = $("#bVolverProy");
  if (b)
    b.onclick = () => {
      APP.ver = null;
      render();
    };
}
