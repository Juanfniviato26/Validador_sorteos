/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 29 · Plan de turnos del día
   ──────────────────────────────────────────────────────────────────────────
   El día se trabaja en orden: 1 vuelos del manning → 2 plan de turnos → 3 sorteo. El plan dice cuántas personas
   entran en cada horario; el sorteo es la representación de ese plan (una fila por persona) y no cambia en nada.
   El plan y el sorteo son el mismo dato: el plan es la lista de filas de vuelos del sorteo agrupadas por horario.
   - Cambiar las personas de un horario (− / +) escribe o vacía filas del sorteo (pregunta si la fila tiene persona).
   - Escribir el horario de una fila en el sorteo cambia el plan solo.
   - "Proponer plan desde el manning": abre la ventana de ubicar (capítulo 47) con "Que proponga la app".
   - "Copiar del <día> anterior": arma el día desde el mismo día de la semana anterior (capítulo 8).
   - "Empezar en blanco": vacía los turnos del día (las percnotas y la carga vuelven solas).
   - Si quedan posiciones sin poner, propone un turno que las cubre (entrada en punto o :30) o lo creas tú.
   La pantalla (contador, gráfica y horas grasa) está en el capítulo 46.
   Personas del día: por grupo, requeridos (los turnos del sorteo de ese día), disponibles y cuántos pueden descansar.
   Usa:  datosCobertura(), grupoCob(), NOMBRE_GRUPO, requeridos() (capítulo 21), cfgDescansos() (capítulo 25),
         infoCelda(), filasSorteo(), requisitos(), tiempos() (capítulo 14), 
         ubicarVuelosAuto() (capítulo 47), armarDia() (capítulo 8), autoHorarios() (capítulo 4), val().
   Deja: disponiblesDia(), personasDelDia(), bindPlanDia(), cambiarCantidad(), cambiarHorarioGrupo(),
         propuestaTurno(), irAColumna().
   ══════════════════════════════════════════════════════════════════════════ */

// Horario como clave para agrupar turnos iguales, sin importar cómo se escribieron.
const tiemposReq = h => {
  const t = tiempos(h || "");
  return t ? `${SC.esOjt(h) ? "OJT|" : ""}${t.ini}|${t.fin}` : null; // con las mismas horas, OJT y normal son turnos distintos
};

// Personas de cada grupo un día: total, descansan, en curso (solo curso), con novedad y disponibles.
function disponiblesDia(iso) {
  const out = {};
  for (const p of activas()) {
    if (tiposDe(p).includes("NO OPERATIVO")) continue;
    const g = grupoCob(p),
      x = (out[g] ||= { personas: 0, desc: 0, curso: 0, nov: 0, disp: 0 }),
      inf = infoCelda(p.id, iso);
    x.personas++;
    if (inf.tipo === "D") x.desc++;
    else if (inf.tipo === "ausencia") x.nov++;
    else if (inf.tipo === "curso" || (inf.req && inf.req.tipo === "OJT")) x.curso++;
    else x.disp++;
  }
  return out;
}

/* ---------------- datos del plan ---------------- */
// Qué clase de turno es la fila: OJT, de vuelos o el puesto fijo que tenga.
const TIPO_FILA = f =>
  SC.esOjt(f.horario) ? "OJT" : !f.fijo ? "VUELO" : { CARGA: "CARGA", PERC: "PERC", TERNA: "TERNA" }[f.fijo.tipo] || "OTRO";

// Personas del día por grupo: requeridos, disponibles y cuántos pueden descansar (solo si hay personas en la programación).
function personasDelDia(d) {
  if (!hayNombresProg()) return "";
  const iso = fechaISO(APP.rec.mes, d),
    disp = disponiblesDia(iso),
    delSorteo = {};
  for (const f of filasSorteo(d)) {
    const t = requisitos(d, f).tipo;
    delSorteo[t] = (delSorteo[t] || 0) + 1;
  }
  const C = cfgDescansos(),
    dw = dowISO(iso);
  const grupos = Object.keys(disp)
    .filter(x => x !== "TODO")
    .sort((a, b) => GRUPOS_COB.indexOf(a) - GRUPOS_COB.indexOf(b))
    .map(x => {
      const r = requeridos(x, delSorteo),
        req = r ? r.n : null,
        dd = disp[x];
      return {
        g: x,
        req,
        disp: dd.disp,
        desc: dd.desc,
        nov: dd.nov,
        curso: dd.curso,
        personas: dd.personas,
        dif: req === null ? null : dd.disp - req,
        noDesc: (x === "CARGA" ? cargasBase() : [x]).every(g => sinDescanso(g, C).includes(dw))
      };
    });
  if (disp.TODO) grupos.push({ g: "TODO", comodin: true, disp: disp.TODO.disp });
  const filaG = gg =>
    gg.comodin
      ? `<tr class="cd-com"><td><b>Comodines</b> <small>sin grupo (TODO)</small></td><td>—</td><td class="num">` +
        `${gg.disp}</td><td>Pueden cubrir cualquier grupo</td></tr>`
      : `<tr><td><b>${esc(NOMBRE_GRUPO[gg.g] || gg.g)}</b><small>` +
        `${gg.personas} personas − ${gg.desc} descansan − ${gg.curso} en curso − ${gg.nov} con novedad</small></td>` +
        `<td class="num">${gg.req ?? "—"}</td><td class="num">${gg.disp}</td>
      <td class="${gg.dif === null ? "" : gg.dif < 0 ? "cd-mal" : "cd-ok"}">` +
        `${gg.dif === null ? "—" : gg.dif < 0 ? `Faltan ${-gg.dif}` : gg.noDesc ? `Completo · hoy este grupo no descansa${gg.dif ? ` (sobran ${gg.dif})` : ""}` : gg.dif ? `Pueden descansar ${gg.dif}` : "Completo"}` +
        `</td></tr>`;
  return grupos.length
    ? `<details class="pl-pers"><summary>Personas del día por grupo</summary><table class="t-cd"><thead><tr>` +
        `<th>Grupo</th><th>Requeridos</th><th>Disponibles</th><th>Resultado</th></tr></thead><tbody>` +
        `${grupos.map(filaG).join("")}</tbody></table></details>`
    : "";
}

// Turno propuesto para las posiciones que quedaron sin poner: toma la primera y le suma, en orden, las que no se
// cruzan mientras el turno no pase del máximo de un turno normal. El horario sale como el de la ubicación automática:
// entra con el margen de llegada en punto o a las :30 y sale en la media hora siguiente, con el mínimo de horas.
function propuestaTurno(d) {
  const v = val(d),
    pend = [...v.pendientes].sort((a, b) => a.ini - b.ini || b.fin - a.fin);
  if (!pend.length) return null;
  const tc = turnosCfg(),
    maxMin = (+tc.normal.max || 10) * 60,
    minimo = (cfg().minHorasTurno ?? 7) * 60;
  const elegidas = [pend[0]];
  let fin = pend[0].fin;
  for (const p of pend.slice(1)) {
    if (p.ini <= fin) continue;
    if ((p.fin + 1) * 15 - entradaTurno(pend[0].ini * 15) > maxMin) break;
    elegidas.push(p);
    fin = p.fin;
  }
  let ini = entradaTurno(pend[0].ini * 15),
    sal = Math.ceil(((fin + 1) * 15) / 30) * 30;
  if (sal - ini < minimo) {
    if (ini + minimo <= 1440) sal = ini + minimo;
    else {
      sal = Math.max(sal, 1440);
      ini = Math.max(0, sal - minimo);
    }
  }
  const cod = id => ((APP.rec.vuelos[d] || []).find(x => x.id === id) || {}).codigo || "";
  return {
    piezas: elegidas,
    horario: `${SC.hhmm(ini)} A ${SC.hhmm(sal % 1440)}`,
    vuelos: [...new Set(elegidas.map(p => cod(p.fid)))],
    quedan: pend.length - elegidas.length
  };
}

// Pone el turno propuesto en una fila libre (o nueva) con sus posiciones; el horario lo calcula autoHorarios.
function aceptarPropuesta(d) {
  const pr = propuestaTurno(d);
  if (!pr) return;
  guardarScroll();
  cambio(d, dd => {
    let f = dd.filas.find(filaLibre);
    if (!f) {
      f = filaVacia();
      const k = dd.filas.findIndex(x => x.fijo && !esAnt(x));
      dd.filas.splice(k < 0 ? dd.filas.length : k, 0, f);
    }
    f.asig = pr.piezas.map(p => ({ fid: p.fid, k: p.k }));
    f.horario = "";
    f.horAuto = true;
    f.horMin = true;
    ordenarDia(dd);
  });
  toast(`Turno agregado con ${pr.vuelos.join(", ")}.`);
}

/* ---------------- botones del plan (la pantalla está en el capítulo 46) ---------------- */
// Botones del contador: más o menos personas, cambiar un horario, crear, proponer y copiar.
function bindPlanDia(d) {
  const root = $("#planDia");
  if (!root) return;
  root
    .querySelectorAll("[data-tdp]")
    .forEach(b => (b.onclick = () => cambiarCantidad(d, b.dataset.tdp, filasGrupo(diaDe(d), b.dataset.tdp).length + 1)));
  root
    .querySelectorAll("[data-tdm]")
    .forEach(
      b => (b.onclick = () => cambiarCantidad(d, b.dataset.tdm, Math.max(0, filasGrupo(diaDe(d), b.dataset.tdm).length - 1)))
    );
  root.querySelectorAll("[data-tdh]").forEach(i => (i.onchange = () => cambiarHorarioGrupo(d, i.dataset.tdh, i.value)));
  const ag = $("#tdAgregar");
  if (ag)
    ag.onclick = () => {
      const h = SC.norm($("#tdNuevoH").value).toUpperCase(),
        n = Math.max(1, Math.round(+$("#tdNuevoN").value || 1));
      if (!tiemposReq(h)) {
        toast("Escribe el horario como 05:00 A 13:00.");
        return;
      }
      cambiarCantidad(d, h, filasGrupo(diaDe(d), h).length + n);
    };
  const pp = $("#plProponer");
  if (pp) pp.onclick = () => ubicarVuelosAuto(d, "app");
  const pa = $("#plAceptar");
  if (pa) pa.onclick = () => aceptarPropuesta(d);
  const pl = $("#plLoCreo");
  if (pl)
    pl.onclick = () => {
      const i = $("#tdNuevoH");
      if (i) {
        i.value = pl.dataset.h;
        i.focus();
        i.select();
      }
    };
  const pb = $("#plBlanco");
  if (pb)
    pb.onclick = () => {
      const b = $("#bLimpiar");
      if (b) b.click();
    };
  const pc = $("#plCopiar");
  if (pc) pc.onclick = () => copiarSemanaAnterior(d);
  bindContador(d);
  root.querySelectorAll("[data-cds]").forEach(b => (b.onclick = () => irAColumna(+b.dataset.cds)));
}

// "Copiar del <día> anterior": arma este día desde el mismo día de la semana anterior (como Armar el mes, solo este día).
async function copiarSemanaAnterior(d) {
  if (soloLectura()) return;
  const iso = fechaISO(APP.rec.mes, d),
    isoSrc = sumarDias(iso, -7),
    dSem = DSEM_L[dowISO(iso)].toLowerCase();
  let fuente = {};
  if (isoSrc.slice(0, 7) !== APP.rec.mes) {
    const prev = await DB.get(`${unidad()}|${isoSrc.slice(0, 7)}`);
    if (!prev) {
      toast(`No hay proyección guardada de ${nombreMes(isoSrc.slice(0, 7))} para copiar el ${dSem} ${+isoSrc.slice(8)}.`);
      return;
    }
    prepararFuenteRegistro(prev, fuente);
  }
  const vacio = diaSinTrabajo(diaDe(d)),
    ds = diasDelMes(),
    ayer = ds[ds.indexOf(d) - 1];
  // vuelos de madrugada que cubre quien viene de la noche anterior: si ayer no se ha armado, no tendrían quién los cubra
  const src = isoSrc.slice(0, 7) === APP.rec.mes ? plantillaDeRegistro(APP.rec, isoSrc.slice(8)) : fuente[isoSrc];
  const deNoche =
    ayer && src && diaSinTrabajo(diaDe(ayer)) ? src.filas.filter(f => f.ant && !f.fijoClave && f.vuelos.length) : [];
  let dias = [d];
  if (!vacio || deNoche.length) {
    const r = await dialogo(
      `Copiar del ${dSem} anterior`,
      `${vacio ? "" : `<p>Los turnos de hoy se reemplazan por los del ${dSem} ${+isoSrc.slice(8)}. Los vuelos que cambiaron de hora se corren; los nuevos quedan por poner. Las personas conservan su turno si sigue igual.</p>`}
      ${deNoche.length ? `<p><b>El día ${+ayer} todavía no está armado.</b> De ahí vienen ${deNoche.length} turno(s) de noche que cubren ${esc([...new Set(deNoche.flatMap(f => f.vuelos.map(y => y.codigo)))].join(", "))} en la madrugada. Si no lo copias primero, esos vuelos quedan por asignar.</p>` : ""}
      <p class="nota">Si te equivocas, usa Deshacer.</p>`,
      deNoche.length
        ? [{ t: "Cancelar" }, { t: "Copiar solo este día" }, { t: `Copiar el ${+ayer} y el ${+d}`, prim: true }]
        : [{ t: "Cancelar" }, { t: "Copiar", prim: true }]
    );
    if (r < 1) return;
    if (r === 2) dias = [ayer, d];
  }
  APP.undo.push({
    todo: { charters: clon(APP.rec.charters || []), dias: clon(APP.rec.dias), dia: APP.dia },
    ajustes: clon(APP.rec.ajustes || {}),
    progDia: APP.rec.prog ? clon(APP.rec.prog) : null
  });
  let inf;
  for (const x of dias) {
    inf = armarDia(x, fuente);
    aplicarFijos();
    sincronizarAnterior(x);
    if (siguiente(x)) sincronizarAnterior(siguiente(x));
    APP.rec.armado ||= { fuente: "semana anterior", fecha: new Date().toISOString(), dias: {} };
    (APP.rec.armado.dias ||= {})[x] = inf;
  }
  cacheVal = {};
  guardar();
  render();
  const pend = val(d).pendientes.length;
  toast(
    `Día copiado del ${dSem} ${+isoSrc.slice(8)}: ${pend ? `${pend} posición(es) por asignar` : "todo quedó puesto"}${inf.nuevos.length ? `, ${inf.nuevos.length} vuelo(s) nuevo(s)` : ""}${inf.personas.length ? `, ${inf.personas.length} persona(s) con el turno cambiado` : ""}. El detalle está en Resumen del día.`,
    7000
  );
}

// Lleva el sorteo hasta la columna del cuadrito s (y la hace destellar).
function irAColumna(s) {
  const t = $("#tablero");
  if (!t) return;
  const cel = t.querySelector(`.fila [data-s="${s}"]`) || t.querySelector(`.eje .h:nth-child(${s + 2})`);
  if (!cel) return;
  const izq = (t.querySelector(".fila .izq") || {}).offsetWidth || 0;
  t.scrollTo({ left: Math.max(0, cel.offsetLeft - izq - (t.clientWidth - izq) / 2), behavior: "smooth" });
  t.scrollIntoView({ block: "start", behavior: "smooth" });
  t.querySelectorAll(`[data-s="${s}"]`).forEach(c => {
    c.classList.remove("col-destello");
    void c.offsetWidth;
    c.classList.add("col-destello");
  });
}

/* ---------------- cambiar el plan: escribe o vacía filas del sorteo ---------------- */
// ¿Es una fila que viene del día anterior?
const esAnt = f => SC.up(f.marca) === "ANTERIOR";

// Filas de vuelos de hoy (no fijas, no ANTERIOR) con ese horario
const filasGrupo = (dia, h) => {
  const k = tiemposReq(h);
  return k ? dia.filas.filter(f => !f.fijo && !esAnt(f) && tiemposReq(f.horario) === k) : [];
};

// ¿La fila está libre para poner ahí un turno nuevo?
const filaLibre = f =>
  !f.fijo && !esAnt(f) && !SC.norm(f.horario || "") && !(f.asig || []).length && !Object.keys(f.texto || {}).length;

// Escribe el horario h en n filas más: primero en las filas vacías del día; si no alcanzan, agrega filas.
function ponerFilas(dd, h, n) {
  const libres = dd.filas.filter(filaLibre);
  for (let i = 0; i < n; i++) {
    let f = libres[i];
    if (!f) {
      f = filaVacia();
      const k = dd.filas.findIndex(x => x.fijo && !esAnt(x));
      dd.filas.splice(k < 0 ? dd.filas.length : k, 0, f);
    }
    f.horario = h;
    delete f.horAuto;
    delete f.horMin;
    delete f.horPartido;
    delete f.porque;
    delete f.porqueFirma;
  }
  const ocupadas = dd.filas.filter(f => !f.fijo && !esAnt(f)).length;
  if (ocupadas > (dd.filasDia || cfg().filasPorDia)) dd.filasDia = ocupadas;
  ordenarDia(dd);
}

// Cambia cuántas filas tienen el horario h: sube escribiéndolo en filas libres; baja vaciando primero las filas sin
// vuelos ni persona. Si una fila que se vacía tiene persona en la Programación o vuelos, pregunta antes.
async function cambiarCantidad(d, h, nuevo) {
  h = SC.norm(h).toUpperCase();
  const dia = diaDe(d),
    filas = filasGrupo(dia, h),
    n = filas.length;
  if (nuevo === n) return;
  if (nuevo > n) {
    guardarScroll();
    cambio(d, dd => ponerFilas(dd, h, nuevo - n));
    toast(`${nuevo - n} fila(s) nueva(s) con ${h}.`);
    return;
  }
  const quien = f => personaDeFila(d, f.id),
    conV = f => (f.asig || []).length > 0;
  const orden = filas
    .slice()
    .sort((a, b) => !!quien(a) - !!quien(b) || conV(a) - conV(b) || dia.filas.indexOf(b) - dia.filas.indexOf(a));
  const quitar = orden.slice(0, n - nuevo);
  const conPersona = quitar.filter(quien),
    conVuelos = quitar.filter(conV);
  if (conPersona.length || conVuelos.length) {
    const r = await dialogo(
      "Quitar turnos",
      `<p>Vas a quitar ${quitar.length} turno(s) de ${esc(h)}.</p>
      ${
        conPersona.length
          ? `<p><b>${conPersona.map(f => esc(quien(f).nombre)).join(", ")}` +
            `</b> ${conPersona.length === 1 ? "tiene" : "tienen"} este turno en la Programación: ${conPersona.length === 1 ? "quedará" : "quedarán"} con un turno borrado del sorteo.</p>`
          : ""
      }
      ${conVuelos.length ? `<p>${conVuelos.length} de esas filas ${conVuelos.length === 1 ? "tiene" : "tienen"} vuelos: sus posiciones vuelven a quedar sin asignar.</p>` : ""}`,
      [{ t: "Cancelar" }, { t: "Quitar", prim: true }]
    );
    if (r !== 1) {
      render();
      return;
    }
  }
  const ids = new Set(quitar.map(f => f.id));
  guardarScroll();
  cambio(d, dd => {
    for (const f of dd.filas)
      if (ids.has(f.id)) {
        f.horario = "";
        f.asig = [];
        f.texto = {};
        delete f.horAuto;
        delete f.porque;
        delete f.porqueFirma;
      }
    ordenarDia(dd);
  });
  toast(`${quitar.length} turno(s) de ${h} quitado(s): las filas quedaron vacías.`);
}

// Cambia el horario de todas las filas del grupo hViejo. Los vuelos se quedan en su fila (si quedan por fuera,
// sale "fuera de turno", igual que al cambiarlo a mano).
function cambiarHorarioGrupo(d, hViejo, hNuevo) {
  const h = SC.norm(hNuevo).toUpperCase();
  if (!tiemposReq(h)) {
    toast("Escribe el horario como 05:00 A 13:00.");
    render();
    return;
  }
  const ids = new Set(filasGrupo(diaDe(d), hViejo).map(f => f.id));
  if (!ids.size) return;
  guardarScroll();
  cambio(d, dd => {
    for (const f of dd.filas)
      if (ids.has(f.id)) {
        f.horario = h;
        delete f.horAuto;
        delete f.horMin;
        delete f.horPartido;
        delete f.porque;
        delete f.porqueFirma;
      }
    ordenarDia(dd);
  });
  toast(`${ids.size} turno(s) pasaron a ${h}.`);
}
