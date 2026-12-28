/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 7 · La vista de un día
   ──────────────────────────────────────────────────────────────────────────
   El sorteo de un día: los vuelos con su esquema arriba y las filas de turnos abajo, con cada franja
   de 15 min.
   Usa:  val(d) (5) y render (6).
   Deja: renderDia().
   ══════════════════════════════════════════════════════════════════════════ */

/* ---------------------------- vista del día ---------------------------- */
// Filas de la tabla de vuelos del día.
function filasDeVuelos(d, v, vOrden, pendPorV, marcaArm) {
  const filasV = vOrden
    .map(x => {
      const i = v.infoV[x.id];
      const tr = transitoDe(d, x),
        nov =
          x.novedad === "NUEVO"
            ? `<span class="tag-nov nuevo" title="${esc(`Nuevo: no estaba en el manning, ${textoOrigen(x.origenNov || { fuente: x.fuente })}`)}">NUEVO</span>`
            : x.cancelado
              ? `<span class="tag-nov cancelado" title="${esc(`No vino ${textoOrigen(x.cancelado) || "en la última actualización"}. Se dejó en el sorteo.`)}">CANCELADO</span>`
              : x.cambio
                ? `<span class="tag-nov ${x.cambio.tipo === "ATRASO" ? "atraso" : "adelanto"}" title="${esc(`Antes ${x.cambio.antes}, ${textoOrigen(x.cambio)}`)}">` +
                  `${x.cambio.tipo} ${x.cambio.tipo === "ATRASO" ? "+" : "−"}${x.cambio.min}′</span>`
                : "";
      const tTr = tr
        ? ` <span class="tag-nov ${tr.dorado ? "dorado" : "tr"}" title="${esc(`Tránsito ${SC.hhmm(tr.min)} desde ${tr.llega} (${tr.reg}), llega ${SC.hhmm(tr.desde)}${tr.archivo ? `\nArchivo: ${tr.archivo}` : ""}`)}">TR ${SC.hhmm(tr.min)}${tr.extra ? ` +${tr.extra * 15}′` : ""}` +
          `</span>`
        : "";
      return (
        `<tr class="vuelo ${i.ok ? "" : "mal"} ${x.novedad === "NUEVO" ? "v-nuevo" : ""} ${x.cancelado ? "v-cancelado" : ""} ${tr && tr.dorado ? "v-dorado" : ""}" data-fid="${esc(x.id)}">` +
        `<td class="marca num">` +
        `${esc(x.codigo)}${tagFerry(x)}${marcaArm(x)}${x.charter ? ` <span class="tag-ch" title="Vuelo charter: no viene en el manning">CHARTER</span>` : ""} ${nov}${tTr}` +
        `</td><td>${esc(x.proyecto)}</td>
      <td class="num">${esc(x.etdTxt)}</td><td>${esc(x.destino)}</td>` +
        `<td class="marca num" title="${esc(x.regla ? "Regla: " + x.regla : "Sin esquema: usa lo que trae el manning")}">` +
        (`${i.reqMax ? `${i.cob}/${i.reqMax}` : "—"}${x.origenNeed !== "regla" ? " *" : ""}</td>
      <td class="marca ${i.ok ? "est-ok" : ""}">${esc(i.estado)}</td>` +
          `<td class="num" style="color:var(--suave)">`) +
        `${pendPorV[x.id] ? pendPorV[x.id] + " sin asignar" : ""}</td></tr>`
      );
    })
    .join("");
  return filasV;
}

// Buscador del día: filtra los vuelos por número o proyecto y resalta sus piezas si queda uno solo.
function bindBuscadorVuelos() {
  // buscador del día: filtra la lista de vuelos por número o proyecto (y resalta sus piezas si queda uno solo)
  const filtrarV = () => {
    const q = SC.up(APP.busqV || "").replace(/[\s-]+/g, "");
    let vis = [];
    document.querySelectorAll("#tVuelos tr.vuelo").forEach(tr => {
      const ok =
        !q ||
        SC.up(tr.textContent)
          .replace(/[\s-]+/g, "")
          .includes(q);
      tr.style.display = ok ? "" : "none";
      if (ok) vis.push(tr.dataset.fid);
    });
    return vis;
  };
  filtrarV();
  $("#busqV").oninput = e => {
    APP.busqV = e.target.value;
    const vis = filtrarV();
    if (vis.length === 1 && APP.marcado !== vis[0]) {
      APP.marcado = vis[0];
      guardarScroll();
      APP.foco = null;
      render();
      setTimeout(() => {
        const x = $("#busqV");
        if (x) {
          x.focus();
          x.setSelectionRange(x.value.length, x.value.length);
        }
      }, 0);
    }
  };
}

// Devolver los puestos fijos y las filas quitadas, y agregar una fila.
function bindFilasDelDia(d) {
  const brc = $("#bRestCarga");
  if (brc)
    brc.onclick = ev => {
      ev.preventDefault();
      cambio(d, dd => {
        delete dd.fijosQuitados;
        aplicarFijos();
        sincronizarAnterior(d);
      });
    };
  const brf = $("#bRestFilas");
  if (brf)
    brf.onclick = ev => {
      ev.preventDefault();
      cambio(d, dd => {
        delete dd.filasDia;
        ordenarDia(dd);
      });
    };
  const baf = $("#bAddFila");
  if (baf)
    baf.onclick = () => {
      guardarScroll();
      cambio(d, dd => {
        dd.filasDia = dd.filas.length + 1;
        const k = dd.filas.findIndex(f => f.fijo && SC.up(f.marca) !== "ANTERIOR");
        dd.filas.splice(k < 0 ? dd.filas.length : k, 0, filaVacia());
        ordenarDia(dd);
      });
    };
}

// Después de pintar, deja el cursor y el sorteo donde estaban.
function volverADondeEstaba(main) {
  if (APP.foco) {
    const el = main.querySelector(`.fila[data-r="${APP.foco.r}"] [data-campo="${APP.foco.campo}"]`);
    if (el) {
      el.focus();
      if (el.select) el.select();
    }
    APP.foco = null;
  }
  if (APP.scroll) {
    const t = $("#tablero");
    t.scrollLeft = APP.scroll.x;
    t.scrollTop = APP.scroll.y;
    APP.scroll = null;
  }
}

// Pantalla de un día: vuelos (paso 1), contador (paso 2) y sorteo (paso 3), o Operación y Comparar.
function renderDia(main) {
  const d = APP.dia,
    vuelos = vuelosDia(d),
    v = val(d),
    dia = diaDe(d);
  const fecha = new Date(Date.UTC(+APP.rec.mes.slice(0, 4), +APP.rec.mes.slice(5) - 1, +d));
  const titulo = fecha.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  if (APP.capa === "oper" || APP.capa === "comp") {
    // Operación y Comparar (capítulos 33 y 34)
    const tt = titulo[0].toUpperCase() + titulo.slice(1);
    return APP.capa === "comp" && typeof renderDiaComparar === "function"
      ? renderDiaComparar(main, d, tt)
      : renderDiaOperacion(main, d, tt);
  }
  const cmpTxt = APP.comparar
    ? ` · ${SC.compararDias(dia, APP.comparar.dias[d])} fila(s) distintas a la copia del historial`
    : "";

  const vOrden = [...vuelos].sort((a, b) => (a.etd ?? 0) - (b.etd ?? 0));
  const pendPorV = {};
  v.pendientes.forEach(p => {
    pendPorV[p.fid] = (pendPorV[p.fid] || 0) + 1;
  });
  const arm = APP.rec.armado && APP.rec.armado.dias[d];
  const marcaArm = x => {
    if (!arm) return "";
    if (arm.nuevos.includes(x.codigo))
      return ` <span class="tag-arm nuevo" title="No estaba en el día del que se armó">nuevo</span>`;
    const h = arm.hora.find(y => y[0] === x.codigo);
    return h ? ` <span class="tag-arm" title="Hora en el día del que se armó: ${h[1]}">antes ${h[1]}</span>` : "";
  };
  const filasV = filasDeVuelos(d, v, vOrden, pendPorV, marcaArm);

  const cuentan = vuelos.filter(x => !x.cancelado && v.infoV[x.id].reqMax),
    nVal = cuentan.length,
    nMal = cuentan.filter(x => !v.infoV[x.id].ok).length,
    nExc = excluidosDia(d).length;
  main.innerHTML =
    `${avisoHist()}
  ${htmlBarraOper("dia", esc(titulo[0].toUpperCase() + titulo.slice(1)), htmlDiaMarca(dia))}
  ${htmlChartersDia(d)}
  ${htmlPaso(
    1,
    "Vuelos del día",
    `${nMal ? `<span class="paso-mal">${nMal} de ${nVal} vuelos sin completar</span>` : nVal ? `<span class="paso-ok">✓ ${nVal} vuelos completos</span>` : "Sin vuelos"}${nExc ? `<span>${nExc} no cuentan en ${esc(APP.rec.base)}</span>` : ""}${cmpTxt ? `<span>${cmpTxt.replace(/^ · /, "")}</span>` : ""}`,
    nMal && !diaSinTrabajo(dia),
    `<div class="arriba solo">
    <div class="panel">` +
      `<h3>Vuelos del manning <input type="search" id="busqV" class="buscador" placeholder="Buscar vuelo o proyecto" value="${esc(APP.busqV || "")}"> <span>clic en un vuelo para verlo en el sorteo</span>` +
      `</h3>
      <div class="desliza v-dia"><table class="t-vdia"><thead><tr><th>Vuelo</th><th>Proyecto</th><th>ETD</th>` +
      `<th>Destino</th><th>Posiciones</th><th>Validación del vuelo</th><th></th></tr></thead>
      <tbody id="tVuelos">${filasV}</tbody></table></div>` +
      `</div>
    <!-- novedades, cambios y alertas del día: en el botón Resumen, abajo a la derecha (capítulo 26); el plan de turnos va debajo (capítulo 29) -->
  </div>`
  )}
  ${htmlPlanDia(d)}
  <div class="s-cab tablero-cab">` +
    `<span class="paso-n">3</span><b>Sorteo</b>` +
    `<button class="s-lk gris" id="bGrasa" title="Horas grasa: tiempo de turno sin vuelos asignados">${txtGrasa(d)}` +
    `</button>
    <span class="der"><span class="busca-s">` +
    `<input type="search" id="busqS" class="buscador" placeholder="Buscar vuelo" title="Busca un vuelo en el sorteo de todos los días" autocomplete="off" value="${esc(APP.busqS || "")}">` +
    `<div id="resS" class="res-busca" hidden></div>` +
    `</span>
    ${Object.values(APP.rec.transitos || {}).some(t => t.dorado) ? `<button class="btn claro" id="bGuardarTrD" title="Quita el dorado de los vuelos con tránsito largo y deja los cuadritos agregados">Guardar cambios de tránsitos</button>` : ""}
    <button class="btn claro" id="bCharter" ${soloLectura() ? "disabled" : ""} title="Agregar un vuelo que no viene en el manning">+ Vuelo charter</button>
    <button class="btn claro" id="bLimpiar" ${soloLectura() ? "disabled" : ""}>Vaciar el día</button>
    <button class="btn prim" id="bAutoV" ${soloLectura() || !nVal ? "disabled" : ""} title="Ubica los vuelos en tus turnos, propone otros o compara las dos cosas">Ubicar vuelos automáticamente</button>` +
    `</span></div>
  <div class="burbujas">${htmlBotonResumen(d)}</div>
  ${APP.verGrasa ? htmlGrasa(d) : ""}${APP.verResumen ? htmlResumenDia(d) : ""}
  <div class="tablero ${hayNombresProg() ? "con-nombres" : ""}" id="tablero">${htmlTablero(d, v, dia)}` +
    `</div>
  ${
    soloLectura()
      ? ""
      : `<div class="pie-tablero">` +
        `<button class="btn claro" id="bAddFila" title="Agrega una fila de turno solo en este día">+ Agregar fila</button>` +
        `<button class="btn claro" id="bMasFilas">+ 5 filas</button>` +
        `${
          dia.filasDia
            ? `<a href="#" id="bRestFilas" title="Volver a ${cfg().filasPorDia} filas; solo se quitan las filas vacías">` +
              `${dia.filas.length} filas en este día · volver a ${cfg().filasPorDia}</a>`
            : ""
        }${
          (dia.fijosQuitados || []).length
            ? `<a href="#" id="bRestCarga" title="Volver a poner las percnotas y cargas quitadas en este día">` +
              `${dia.fijosQuitados.length} puesto(s) fijo(s) quitado(s) este día · restaurar</a>`
            : ""
        }` +
        `<span class="sub">Arrastra cada vuelo a la fila de la persona: se acomoda solo en su hora. Para quitar una fila usa la × de la izquierda. ${dia.filasDia ? "Este día tiene su propio número de filas." : `Todos los días empiezan con ${cfg().filasPorDia} filas (Archivo → Configuración).`}` +
        `</span></div>`
  }
  `;
  bindAvisoHist();
  bindDia(d);
  bindBuscadorVuelos();
  const bgt = $("#bGuardarTrD");
  if (bgt) bgt.onclick = guardarCambiosTransitos;
  $("#bAutoV").onclick = () => ubicarVuelosAuto(d);
  bindBuscaSorteo();
  bindGrasa(d);
  bindResumenDia(d);
  bindPlanDia(d);
  bindBarraOper();
  if (APP.flash) {
    const fid = APP.flash;
    APP.flash = null;
    setTimeout(() => irAPieza(fid), 30);
  }
  document.querySelectorAll("[data-avance]").forEach(b => (b.onclick = () => marcarAvance(d, b.dataset.avance)));
  bindFilasDelDia(d);
  volverADondeEstaba(main);
}

// Avance del trabajo en cada día, para no perderse: sin marcar → armado (ya se pusieron los turnos) → revisado
// (alguien lo revisó). Lo marca la persona; si después cambia algo en un día revisado, vuelve a "armado" (autoHorarios).
const AVANCES = [
  ["", "Sin marcar"],
  ["armado", "Armado"],
  ["revisado", "Revisado"]
];

// Marca el día como armado o revisado, o le quita la marca.
function marcarAvance(d, k) {
  if (soloLectura()) return;
  const dia = diaDe(d, APP.rec.dias);
  if (k) dia.avance = k;
  else delete dia.avance;
  guardar();
  render();
}

// Marca visual de un vuelo por novedad: dorado (tránsito largo sin guardar), nuevo (verde) o cancelado (rojo).
const claseNov = (d, fl) =>
  !fl ? "" : doradoDe(d, fl) ? "nv-dorado" : fl.novedad === "NUEVO" ? "nv-nuevo" : fl.cancelado ? "nv-cancelado" : "";

// HTML del sorteo de un día: barra de horas, bandeja de piezas por asignar (fijas arriba) y las filas con sus celdas.
// ¿hay personas en la programación de esta base? Entonces el sorteo muestra, después del número de fila, el nombre
// completo de quien tiene cada turno, con su color.
// Turno del sorteo que no tiene persona en la programación (rojo con letra blanca, aquí y en el Excel)
const turnoSinPersona = (d, f, quien = undefined) =>
  hayNombresProg() &&
  SC.up(f.marca) !== "ANTERIOR" &&
  !!SC.norm(f.horario || "") &&
  !!tiempos(f.horario) &&
  !esQuitado(d, f.id) &&
  !(quien === undefined ? personaDeFila(d, f.id) : quien);

// Turno que se quitó a propósito en la programación ("Borrar solo en programación"): sigue en el sorteo, sin persona, en
// gris oscuro
const turnoQuitado = (d, f, quien = undefined) =>
  hayNombresProg() &&
  SC.up(f.marca) !== "ANTERIOR" &&
  !!tiempos(f.horario || "") &&
  esQuitado(d, f.id) &&
  !(quien === undefined ? personaDeFila(d, f.id) : quien);

const hayNombresProg = () => !!(APP.rec && APP.rec.prog && activas().length > 0);

// Bandeja de posiciones por asignar, acomodadas en renglones para que no se monten.
function htmlPorAsignar(d, v, cw) {
  // piezas pendientes, acomodadas en carriles
  const pend = [...v.pendientes].sort((a, b) => a.ini - b.ini || b.fin - a.fin);
  const carriles = [];
  for (const p of pend) {
    let c = carriles.find(cr => cr.fin < p.ini);
    if (!c) {
      c = { fin: -1, piezas: [] };
      carriles.push(c);
    }
    c.piezas.push(p);
    c.fin = p.fin;
  }
  const porId = Object.fromEntries(vuelosDia(d).map(x => [x.id, x]));
  let pool = `<div class="carriles" id="pool">`;
  if (!carriles.length)
    pool += `<div class="carril"><div class="izq">Todas las posiciones están asignadas</div><div class="pista"></div></div>`;
  carriles.forEach((cr, i) => {
    pool += `<div class="carril"><div class="izq">${i === 0 ? `Por asignar (${pend.length})` : ""}</div><div class="pista">`;
    for (const p of cr.piezas) {
      const fl = porId[p.fid];
      pool +=
        `<div class="pieza ${APP.marcado === p.fid ? "marcada" : ""} ${claseNov(d, fl)}" data-fid="${esc(p.fid)}" data-k="${p.k}"
        style="left:${p.ini * cw + 1}px;width:${(p.fin - p.ini + 1) * cw - 2}px;background:${colorProyecto(fl.proyecto)}"
        title="${esc(fl.codigo)} · ${esc(fl.proyecto)} · ETD ${esc(fl.etdTxt)} · ${esc(etiquetaPos(fl, p.k))} · de ${SC.hhmm(p.ini * 15)} a ${SC.hhmm(p.fin * 15)}">` +
        `${esc(fl.codigo)} · ${esc(nombrePos(fl, p.k) || p.k)}</div>`;
    }
    pool += `</div></div>`;
  });
  pool += `</div>`;
  return { porId, pool };
}

// Los 96 cuadritos de una fila, con su color y su texto.
function cuadritosDeFila(d, porId, r, vf, pzSlot) {
  let celdas = "",
    prev = null;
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
      const cn = claseNov(d, fl);
      if (cn) cls.push(cn);
      if (APP.marcado && pzSlot[s].some(a => a.fid === APP.marcado)) cls.push("marcada");
      if (APP.sel && APP.sel.r === r && pzSlot[s].some(a => a.fid === APP.sel.fid && a.k === APP.sel.k)) cls.push("sel");
    } else if (c.fijo) cls.push("fj");
    else if (c.texto) cls.push("x");
    if (c.fuera || c.raro) cls.push("err");
    else if (c.pasa) cls.push("pasa");
    const dice = contenidoCelda(d, c),
      etiqueta = dice && dice !== prev ? `<span>${esc(dice)}</span>` : "";
    prev = dice;
    const datos = tienePieza ? ` data-fid="${esc(pzSlot[s][0].fid)}" data-k="${pzSlot[s][0].k}"` : "";
    celdas +=
      `<div class="${cls.join(" ")}" data-s="${s}"${datos}${estilo ? ` style="${estilo}"` : ""}${dice ? ` title="${esc(dice)}"` : ""}>` +
      `${etiqueta}</div>`;
  }
  return celdas;
}

// El tablero del sorteo: el eje de horas, la bandeja de posiciones por asignar y una fila por turno con sus cuadritos.
function htmlTablero(d, v, dia) {
  const cw = ANCHO_CUADRITO;
  // eje de horas
  let eje =
    `<div class="eje"><div class="izq"><span style="width:34px">#</span>` +
    `${hayNombresProg() ? `<span style="width:236px">Persona</span>` : ""}<span style="width:72px">Consec.</span>` +
    `<span style="width:44px">Est.</span><span>Horario</span></div>`;
  // un encabezado por cuadrito de 15 min, igual que la cuadrícula del Excel (00:00, 00:15, 00:30…)
  for (let s = 0; s < SC.NF; s++) eje += `<div class="h num">${SC.hhmm(s * 15)}</div>`;
  eje += `</div>`;
  let { porId, pool } = htmlPorAsignar(d, v, cw);
  // filas
  let nConsec = 0,
    filas = "";
  dia.filas.forEach((f, r) => {
    const vf = v.filas[r];
    const ant = SC.up(f.marca) === "ANTERIOR";
    const fj = f.fijo;
    if (!ant) nConsec++;
    // mapa franja -> pieza (para arrastrar desde la fila)
    const pzSlot = {};
    for (const a of f.asig) {
      const p = (v.piezas[a.fid] || []).find(x => x.k === a.k);
      if (p)
        p.slots.forEach(s => {
          (pzSlot[s] ||= []).push(a);
        });
    }
    let celdas = cuadritosDeFila(d, porId, r, vf, pzSlot);
    const ro = soloLectura() ? "disabled" : "";
    const cargaHoy = fj && !ant; // percnota o carga de hoy: horario y quitar solo en este día
    const quien = !ant && !APP.ver ? personaDeFila(d, f.id) : null;
    const sinAsignar = turnoSinPersona(d, f, quien),
      quitado = !sinAsignar && turnoQuitado(d, f, quien);
    const roF = soloLectura() || (fj && !cargaHoy) ? "disabled" : "";
    const tFijo = !fj
      ? ""
      : cargaHoy
        ? `${TIPOS_FIJO[fj.tipo] || "Puesto fijo"} ${fj.etiqueta}${fj.horarioDia ? " (horario cambiado solo este día; bórralo para volver al configurado)" : ""}. Puedes cambiar el horario o quitarlo solo en este día. ${esTodas(fj.cubre) ? "Lleva vuelos de cualquier aerolínea." : `Solo lleva vuelos de ${fj.cubre || "su aerolínea"}.`}${fj.tipo === "OTRO" ? " La ubicación automática no le pone vuelos." : ""}`
        : `${TIPOS_FIJO[fj.tipo] || "Puesto fijo"} ${fj.etiqueta}${esTodas(fj.cubre) ? " (todas las aerolíneas)" : fj.cubre === "-" ? " (no recibe vuelos)" : ` (solo ${fj.cubre || "ninguna aerolínea"})`}: se cambia en Ficha de ${APP.rec.base} → Puestos fijos`;
    filas +=
      `<div class="fila ${ant ? "anterior" : ""} ${fj ? "fijo" : ""}" data-r="${r}"><div class="izq">
      <span class="n num">${r + 1}` +
      `</span>
      ${
        hayNombresProg()
          ? quien
            ? `<span class="quien" title="${esc(quien.nombre)}"${estiloColorP(quien)}>${esc(quien.nombre)}</span>`
            : sinAsignar
              ? `<span class="quien sin-asig" title="Este turno no tiene persona en la programación">SIN ASIGNAR</span>`
              : quitado
                ? `<span class="quien quitado" title="Lo quitaste a propósito en la programación (Borrar solo en programación). El turno sigue aquí; vuelve a la normalidad cuando le pongas una persona.">QUITADO EN PROGRAMACIÓN</span>`
                : `<span class="quien"></span>`
          : ""
      }
      <select data-campo="marca" ${fj ? "disabled" : roF} title="${fj ? esc(tFijo) : "Consecutivo"}">` +
      `<option value="">${ant ? "" : nConsec}</option>` +
      `<option value="ANTERIOR" ${ant ? "selected" : ""}>ANTERIOR</option>` +
      `</select>
      ${
        fj
          ? `<span class="tag-fijo" title="${esc((vf.etiquetaFijo && vf.etiquetaFijo.startsWith("PERC-") ? vf.etiquetaFijo + "\n" : "") + tFijo)}">` +
            `${fj.tipo === "PERC" ? esc(vf.etiquetaFijo && vf.etiquetaFijo.startsWith("PERC-") ? vf.etiquetaFijo : "PERC") : esc(nombreFijo(fj))}` +
            `</span>`
          : `<input class="est" data-campo="estado" value="${esc(f.estado)}" ${ro} title="Estado" maxlength="6">`
      }
      <input class="hor ${vf.kError ? "kerr" : sinAsignar ? "sin-asig" : quitado ? "quitado" : ""}" data-campo="horario" value="${esc(f.horario)}" ${roF} placeholder="${ant ? "ANTERIOR sin horario" : "HH:MM A HH:MM"}" title="${esc((fj ? tFijo : f.horario) + (quien ? "\nPersona: " + quien.nombre : ""))}">
      ${f.porque && !fj ? `<button type="button" class="porque" data-porque="${r}" title="${esc(f.porque)}">?</button>` : ""}
      <button class="quitar" data-quitar="${r}" title="${cargaHoy ? `Quitar este puesto (${(TIPOS_FIJO[fj.tipo] || "fijo").toLowerCase()}) solo en este día` : fj ? "Los puestos fijos se quitan en la Ficha de la base" : "Quitar fila"}" ${roF}>×</button>` +
      `</div>
      <div style="display:flex">${celdas}</div></div>`;
  });
  // la barra de horas y las piezas por asignar quedan fijas arriba: solo se desplazan las filas
  return `<div class="cab-t">${eje}${pool}</div>` + filas;
}
