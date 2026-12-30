/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 45 · Pantallas recogidas (rediseño, Propuesta C)
   ──────────────────────────────────────────────────────────────────────────
   Piezas comunes del rediseño de diciembre de 2026. El tablero del sorteo no cambió.
   - Encabezado de un renglón: título, Proyección / Operación / Comparar, la copia leída y las acciones.
   - Pasos 1 y 2 del día en un renglón de resumen que se abre y se cierra. Se abren solos cuando falta algo; si la persona
     los abre o los cierra, se respeta esa decisión en todos los días.
   - Menús ("Vuelos ▾", "Día: sin marcar ▾", "Personas y descansos ▾").
   Usa:  htmlBarraOper (33), htmlCongelar (32), datosResumen (26).
   Deja: menuC, htmlPaso, htmlDiaMarca, htmlCabProg, htmlReglasProg.
   ══════════════════════════════════════════════════════════════════════════ */

// Botón con menú debajo. cont: botones del menú. izq: el menú se abre hacia la derecha.
function menuC(txt, cont, { cls = "btn claro", izq = false, tit = "" } = {}) {
  return (
    `<span class="menu menu-c">` +
    `<button type="button" class="${cls}" data-menuc aria-haspopup="true" aria-expanded="false"${tit ? ` title="${esc(tit)}"` : ""}>` +
    `${txt} <span aria-hidden="true">▾</span></button><span class="menu-pop${izq ? " a-izq" : ""}">${cont}</span>` +
    `</span>`
  );
}

// Cierra los menús desplegables que estén abiertos.
function cerrarMenusC() {
  document.querySelectorAll(".menu-c .menu-pop.abierto").forEach(m => {
    m.classList.remove("abierto");
    const b = m.parentElement.querySelector("[data-menuc]");
    if (b) b.setAttribute("aria-expanded", "false");
  });
}

document.addEventListener("click", e => {
  const b = e.target.closest("[data-menuc]"),
    m = b && b.parentElement.querySelector(".menu-pop"),
    abierto = m && m.classList.contains("abierto");
  cerrarMenusC();
  if (m && !abierto) {
    m.classList.add("abierto");
    b.setAttribute("aria-expanded", "true");
  }
});

/* ---------------- pasos del día ---------------- */
let PASOS = {};

try {
  PASOS = JSON.parse(localStorage.getItem("sl_pasos") || "{}") || {};
} catch (e) {
  PASOS = {};
}

const pasoAbierto = (n, falta) => (PASOS[n] === undefined ? !!falta : !!PASOS[n]);

// n: número del paso. res: resumen en el renglón. falta: hay algo por hacer (se abre solo). cont: lo que se ve abierto.
function htmlPaso(n, t, res, falta, cont) {
  return (
    `<details class="paso" data-paso="${n}" ${pasoAbierto(n, falta) ? "open" : ""}><summary><span class="paso-n">` +
    `${n}</span><b>${t}</b><span class="paso-r">${res}</span><span class="paso-ab" aria-hidden="true"></span>` +
    `</summary><div class="paso-c">${cont}</div></details>`
  );
}

document.addEventListener("click", e => {
  // solo la decisión de la persona se recuerda
  const s = e.target.closest(".paso>summary");
  if (!s) return;
  const d = s.parentElement;
  PASOS[d.dataset.paso] = !d.open;
  try {
    localStorage.setItem("sl_pasos", JSON.stringify(PASOS));
  } catch (err) {}
});

// "Día: sin marcar ▾"
function htmlDiaMarca(dia) {
  const a = dia.avance || "",
    ds = diasDelMes(),
    n = k => ds.filter(x => ((APP.rec.dias[x] || {}).avance || "") === k).length;
  return menuC(
    `Día: ${(AVANCES.find(([k]) => k === a) || AVANCES[0])[1].toLowerCase()}`,
    `${AVANCES.map(
      ([k, t]) =>
        `<button type="button" class="${a === k ? "act" : ""}" data-avance="${k}" ${soloLectura() ? "disabled" : ""}>` +
        `${t}</button>`
    ).join("")}
    <span class="menu-nota">Mes: ${n("revisado")} revisados · ${n("armado")} armados · ${ds.length - n("revisado") - n("armado")} sin marcar</span>`,
    {
      cls: `btn claro av-m ${a}`,
      tit: "Marca hasta dónde vas con este día. Si cambias algo en un día revisado, vuelve a quedar como armado."
    }
  );
}

/* ---------------- encabezado de la programación ---------------- */
// Encabezado de la Programación en un renglón: capas, pestañas y el menú Más.
function htmlCabProg(V) {
  const vista = vistaProg(),
    ro = soloLectura();
  const items =
    `<button type="button" id="bAddTurno" ${ro ? "disabled" : ""} title="Un turno normal o de capacitación (OJT). Queda también en el sorteo de ese día">Agregar turno…</button>` +
    `<button type="button" id="bAddPersona">Agregar persona…</button>` +
    `<button type="button" id="bPersonal" title="Un solo Excel con el personal de todas las bases (columna BASE)">Personal de todas las bases…</button>` +
    `<hr>
      <button type="button" id="bDescAuto" title="Pone los D del mes con el ciclo de cada grupo (Restricciones → Descansos automáticos)">Poner descansos…</button>` +
    `<button type="button" id="bDescQuitar" title="Quita los D que puso la herramienta; los escritos a mano quedan">Quitar descansos automáticos</button>` +
    `<hr>
      <button type="button" data-borrauto ${ro ? "disabled" : ""} title="Quita solo los turnos y descansos que puso la app. Lo que hiciste a mano se queda">Borrar lo automático…</button>
      <button type="button" class="peligro" id="bBorrarProg" ${ro ? "disabled" : ""} title="Deja vacía la programación de este mes: sin turnos y sin personas. No toca el sorteo ni los otros meses.">Borrar programación del mes…</button>`;
  const acc =
    `<button class="btn claro" id="bImpProg" ${ro ? "disabled" : ""} title="Trae la programación desde un Excel">Importar</button>` +
    (`<button class="btn claro" id="bExpProg" title="Descarga la programación en Excel">Exportar</button>` +
      `${menuC("Más", items)}`);
  const t = (k, txt, n = "") => `<button data-pvista="${k}" class="${vista === k ? "act" : ""}">${txt}${n}</button>`;
  const tabs =
    `<div class="tabs-p">` +
    `${t("plantilla", "Programación")}${t("cobertura", "Cobertura", V.casos.length ? ` <i class="tab-n" title="Descansos y horas por revisar">${V.casos.length}</i>` : "")}${t("restricciones", "Restricciones", restriccionesTodas().length ? ` <i class="tab-n gris">${restriccionesTodas().length}</i>` : "")}` +
    `</div>`;
  return htmlBarraOper("prog", "", vista === "plantilla" ? acc : "", tabs);
}

// La barra de la plantilla: buscar, qué falta, cuántos días se ven, reglas y opciones. Con un turno señalado, la tapa su franja.
function htmlBarraTabla({ V, D, ro, resumen, reglas }) {
  const nPend = Object.values(V.pendientes).reduce((n, l) => n + l.length, 0),
    rojos = Object.values(V.celdas).filter(x => x.al.some(a => a[0] === "rojo")).length,
    prev = nombreMes(mesAnterior(APP.rec.mes)).split(" ")[0],
    v = vistaTabla(),
    dias = (k, t, tit) =>
      `<button type="button" data-dias="${k}" class="${v.dias === k ? "act" : ""}" aria-pressed="${v.dias === k}" title="${tit}">` +
      `${t}</button>`;
  return (
    `<div class="barra-t">` +
    `<input type="search" id="busqP" class="busq-p" placeholder="Buscar persona" value="${esc(APP.progBuscar || "")}" autocomplete="off" aria-label="Buscar persona por nombre">` +
    (`<span class="seg" role="group" aria-label="Días a la vista">` +
      `${dias("7", "Semana", "Siete días a la vista, con los vuelos de cada turno")}`) +
    `${dias("15", "Quincena", "Quince días a la vista")}${dias("mes", "Mes", "Todo el mes a la vista")}</span>` +
    (nPend
      ? `<button class="btn claro" id="bIrPend" title="Lleva al primer día con turnos sin persona">` +
        `${nPend} ${nPend === 1 ? "turno sin persona" : "turnos sin persona"}</button>`
      : "") +
    (rojos
      ? `<button class="btn claro ch-rojo" id="bIrRojo" title="Lleva a la siguiente celda con una regla rota">` +
        `${rojos} ${rojos === 1 ? "regla rota" : "reglas rotas"}</button>`
      : "") +
    (`<span class="der">` +
      `<button class="btn claro" id="bTurnoDia" ${ro ? "disabled" : ""} title="Agrega un turno normal o de capacitación (OJT)">+ Turno</button>`) +
    reglas +
    htmlColoresCasilla() +
    menuC(
      "Ver",
      `<label><input type="checkbox" id="cfgGC" ${v.gc ? "checked" : ""}> Grupo y cursos en columnas</label>` +
        (`<label><input type="checkbox" id="cfgFoco" ${APP.focoP === false ? "" : "checked"}> Resaltar la fila y el día de la celda</label>` +
          `<hr>`) +
        (`<button type="button" id="bPrevia" aria-pressed="${!!APP.verPrevia}">` +
          `${APP.verPrevia ? "Ocultar" : "Ver"} 7 días de ${esc(prev)}</button>`) +
        (`<button type="button" id="bLeyenda" aria-pressed="${!!APP.verLeyenda}">` +
          `${APP.verLeyenda ? "Ocultar los colores" : "Qué significa cada color"}</button>`)
    ) +
    `${htmlResumenProg(resumen)}</span>${D ? htmlGuiaTurno(D, ro) : ""}</div>`
  );
}

// Conecta el encabezado de la Programación.
function bindCabProg() {
  const on = (id, fn) => {
    const b = $(id);
    if (b) b.onclick = fn;
  };
  on("#bPrevia", () => {
    APP.verPrevia = !APP.verPrevia;
    if (APP.progScroll) APP.progScroll.x = 0;
    render();
  });
  on("#bLeyenda", () => {
    APP.verLeyenda = !APP.verLeyenda;
    render();
  });
  const irA = td => {
    const g = $("#gridP");
    if (!td || !g) return;
    td.scrollIntoView({ block: "center", inline: "center" });
    td.classList.remove("destello");
    void td.offsetWidth;
    td.classList.add("destello");
  };
  let i = -1;
  on("#bIrRojo", () => {
    const l = [...document.querySelectorAll("#gridP td.pc.err")].filter(x => x.offsetWidth);
    i = (i + 1) % Math.max(1, l.length);
    irA(l[i]);
  });
  on("#bIrPend", () =>
    irA(document.querySelector("#gridP th.pd .pend") && document.querySelector("#gridP th.pd .pend").closest("th"))
  );
}

// Botón Reglas: al abrirlo salen debajo los campos de siempre. El título dice las reglas que se están usando.
function htmlReglasProg(campos) {
  const c = progCfg(),
    r = `${c.descansoMin} h de descanso · máximo ${c.largosMax} turnos seguidos de ${c.largoHoras} h · ${c.porSemana ? topeTxt(c) : "sin tope de horas"}`;
  return (
    `<details class="reglas-p" ${APP.verReglas ? "open" : ""} id="detReglas">` +
    `<summary class="btn claro" title="${esc(r)}">Reglas ▾` +
    `<span class="solo-lector">${esc(r)}</span></summary><div class="reglas-c">${campos}</div></details>`
  );
}
