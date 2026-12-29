/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 22 · Restricciones de las personas
   ──────────────────────────────────────────────────────────────────────────
   Pestaña "Restricciones" de la programación: a cada persona se le agregan condiciones (solo entrar desde las
   12:00, no entrar de madrugada, no salir a las 22:00 o más, un día libre, máximo de horas…), para todo el mes,
   ciertos días de la semana o un rango de fechas. La asignación automática nunca rompe una restricción; si la
   persona la rompe porque se le puso el turno a mano, sale un aviso amarillo (no bloquea).
   Usa:  personas(), celda(), infoCelda(), columnasProg() (capítulo 14).
   Deja: restriccionesDe(), violaRestr(), renderRestricciones().
   Datos: APP.reglas.restricciones[unidad] = [{ id, pid, tipo, a, b, n, aero, texto, cuando: { modo, dias, desde, hasta } }]
   ══════════════════════════════════════════════════════════════════════════ */

// Tipos de restricción. campos: qué se pide en el formulario; frase: cómo se lee; viola(t, extra): true si el turno
// la rompe (t = { ini, fin, dur, partido } en minutos; fin puede pasar de 1440 si sale al día siguiente).
const TIPOS_RESTR = {
  entraDesde: {
    nombre: "Solo turnos que entren desde…",
    campos: ["a"],
    frase: r => `solo entrar desde las ${SC.hhmm(r.a)}`,
    viola: (r, t) => t.ini % 1440 < r.a
  },
  noEntraEntre: {
    nombre: "No turnos que entren entre… y…",
    campos: ["a", "b"],
    frase: r => `no entrar entre ${SC.hhmm(r.a)} y ${SC.hhmm(r.b)}`,
    viola: (r, t) => enRango(t.ini % 1440, r.a, r.b)
  },
  noSaleDesde: {
    nombre: "No turnos que terminen a las… o más tarde",
    campos: ["a"],
    frase: r => `no salir a las ${SC.hhmm(r.a)} o más tarde`,
    viola: (r, t) => t.fin >= r.a
  },
  noSaleEntre: {
    nombre: "No turnos que terminen entre… y…",
    campos: ["a", "b"],
    frase: r => `no salir entre ${SC.hhmm(r.a)} y ${SC.hhmm(r.b)}`,
    viola: (r, t) => enRango(t.fin % 1440, r.a, r.b)
  },
  noTrabaja: { nombre: "No trabajar (día libre)", campos: [], frase: () => "no trabajar", viola: () => true },
  maxHoras: {
    nombre: "Máximo de horas por turno",
    campos: ["n"],
    frase: r => `turnos de máximo ${r.n} h`,
    viola: (r, t) => t.dur > r.n * 60
  },
  noPartido: {
    nombre: "No hacer turnos partidos",
    campos: [],
    frase: () => "no hacer turnos partidos",
    viola: (r, t) => !!t.partido
  },
  noAerolinea: {
    nombre: "No trabajar con una aerolínea",
    campos: ["aero"],
    frase: r => `no trabajar con ${r.aero}`,
    viola: (r, t, x) => !!x && (x.aeros || []).some(a => sinEspC(a).startsWith(sinEspC(r.aero)))
  },
  otra: { nombre: "Otra (solo como nota)", campos: ["texto"], frase: r => r.texto || "(sin texto)", viola: () => false }
};

// a..b en minutos del día; si b < a el rango pasa por medianoche (22:00 a 02:00)
const enRango = (m, a, b) => (a <= b ? m >= a && m <= b : m >= a || m <= b);

// Todas las restricciones guardadas de la base o grupo.
function restriccionesTodas(U = unidad()) {
  return ((APP.reglas.restricciones ||= {})[U] ||= []);
}

// ¿la restricción aplica en esa fecha?
function aplicaEn(r, iso) {
  const c = r.cuando || { modo: "mes" };
  if (c.modo === "semana") return (c.dias || []).includes(dowISO(iso));
  if (c.modo === "rango") return (!c.desde || iso >= c.desde) && (!c.hasta || iso <= c.hasta);
  return true;
}

const restriccionesDe = (pid, iso) => restriccionesTodas().filter(r => r.pid === pid && (!iso || aplicaEn(r, iso)));

// Cuándo aplica una restricción, en palabras.
const cuandoTxt = r => {
  const c = r.cuando || { modo: "mes" };
  if (c.modo === "semana")
    return `los ${[1, 2, 3, 4, 5, 6, 0]
      .filter(d => (c.dias || []).includes(d))
      .map(d => {
        const n = DSEM_L[d].toLowerCase();
        return n.endsWith("s") ? n : n + "s";
      })
      .join(", ")}`;
  if (c.modo === "rango")
    return c.desde === c.hasta ? `el ${fechaDM(c.desde)}` : `del ${fechaDM(c.desde)} al ${fechaDM(c.hasta)}`;
  return "todo el mes";
};

const fraseRestr = r => `${TIPOS_RESTR[r.tipo] ? TIPOS_RESTR[r.tipo].frase(r) : r.tipo} (${cuandoTxt(r)})`;

// Aerolíneas de los vuelos de una fila del sorteo (para "no trabajar con una aerolínea")
function aerolineasFila(d, f) {
  if (!f || !f.asig) return [];
  const vs = vuelosDia(d);
  return [...new Set(f.asig.map(a => (vs.find(v => v.id === a.fid) || {}).proyecto).filter(Boolean))];
}

// Restricciones que rompe un turno (t) de la persona en esa fecha. trabaja = la celda es trabajo aunque no tenga horario.
function violaRestr(p, iso, t, extra = {}) {
  const out = [];
  for (const r of restriccionesDe(p.id, iso)) {
    const T = TIPOS_RESTR[r.tipo];
    if (!T) continue;
    if (r.tipo === "noTrabaja") {
      if (extra.trabaja !== false) out.push(r);
      continue;
    }
    if (t && T.viola(r, t, extra)) out.push(r);
  }
  return out;
}

// ---------- pestaña ----------
function renderRestricciones(main) {
  if (!APP.rec.prog) APP.rec.prog = { celdas: {} };
  const V = validarProg(),
    lista = restriccionesTodas();
  const q = SC.up(APP.restBusca || "");
  const ps = activas().filter(p => !q || SC.up(p.nombre).includes(q));
  const incumple = V.ps.reduce(
    (n, p) => n + V.cols.filter(iso => (V.celdas[`${p.id}|${iso}`].al || []).some(a => /^Restricción/.test(a[1]))).length,
    0
  );
  const filas = ps
    .map(p => {
      const rs = lista.filter(r => r.pid === p.id);
      return (
        `<tr><td${estiloColorP(p)}><b>${esc(p.nombre)}</b><small>${esc(tiposDe(p).join(", ") || "—")}</small></td>
      <td>` +
        `${
          rs.length
            ? rs
                .map(
                  r =>
                    `<span class="chip-r ${r.tipo === "otra" ? "nota" : ""}">${esc(fraseRestr(r))}` +
                    `<b data-editr="${r.id}" title="Editar">✎</b><b data-quitar-r="${r.id}" title="Quitar">×</b></span>`
                )
                .join(" ")
            : `<span class="sub">sin restricciones</span>`
        }` +
        `</td>
      <td>` +
        `<button class="btn claro mini" data-addr="${p.id}" ${soloLectura() ? "disabled" : ""}>+ Agregar</button></td>` +
        `</tr>`
      );
    })
    .join("");
  main.innerHTML =
    `${avisoHist()}${cabProg(V)}
    ${htmlConfigDescansos()}
    <div class="panel"><div class="tr-filtros">` +
    `<input type="search" id="busqR" class="buscador" placeholder="Buscar persona" value="${esc(APP.restBusca || "")}">
      <span class="sub">` +
    `${lista.length} restricción(es) en ${new Set(lista.map(r => r.pid)).size} persona(s)${
      incumple
        ? ` · <b class="rojo-t">` +
          `${incumple} turno(s) puestos a mano no las cumplen</b> (salen en amarillo en la programación)`
        : ""
    }` +
    `</span></div>
      <p class="nota" style="padding:0 12px">La asignación automática nunca le pone a una persona un turno que rompa su restricción. Si tú se lo pones a mano, se permite y sale un aviso amarillo. "Otra" sirve para anotar cualquier condición; se ve aquí y en la celda, pero la asignación automática no la puede aplicar.</p>
      <div class="desliza" style="max-height:none">` +
    `<table class="t-restr"><thead><tr><th>Persona</th><th>Restricciones</th><th></th></tr></thead><tbody>` +
    `${filas || `<tr><td colspan="3" style="padding:12px">No hay personas en la programación.</td></tr>`}</tbody>` +
    `</table></div></div>`;
  bindTabsProg();
  bindConfigDescansos();
  const bq = $("#busqR");
  bq.oninput = () => {
    APP.restBusca = bq.value;
    clearTimeout(APP.tBusca);
    APP.tBusca = setTimeout(() => {
      render();
      setTimeout(() => {
        const x = $("#busqR");
        if (x) {
          x.focus();
          x.setSelectionRange(x.value.length, x.value.length);
        }
      }, 30);
    }, 250);
  };
  main.querySelectorAll("[data-addr]").forEach(b => (b.onclick = () => editarRestriccion(b.dataset.addr, null)));
  main.querySelectorAll("[data-editr]").forEach(
    b =>
      (b.onclick = () => {
        const r = lista.find(x => x.id === b.dataset.editr);
        if (r) editarRestriccion(r.pid, r);
      })
  );
  main.querySelectorAll("[data-quitar-r]").forEach(
    b =>
      (b.onclick = () => {
        APP.reglas.restricciones[unidad()] = lista.filter(r => r.id !== b.dataset.quitarR);
        guardarReglas();
        render();
      })
  );
}

// Formulario para agregar o editar una restricción
async function editarRestriccion(pid, r0) {
  const p = personas().find(x => x.id === pid);
  if (!p) return;
  const r = r0
    ? clon(r0)
    : {
        tipo: "entraDesde",
        a: 12 * 60,
        b: null,
        n: 8,
        aero: "",
        texto: "",
        cuando: { modo: "mes", dias: [], desde: "", hasta: "" }
      };
  const [y, m] = APP.rec.mes.split("-");
  const primero = `${APP.rec.mes}-01`,
    ultimo = `${APP.rec.mes}-${String(new Date(+y, +m, 0).getDate()).padStart(2, "0")}`;
  const aeros = [
    ...new Set(
      Object.values(APP.rec.vuelos || {})
        .flat()
        .map(v => v.proyecto)
    )
  ].sort();
  const html =
    `<div class="f-restr">
    <label>Tipo <select id="rTipo">${Object.entries(TIPOS_RESTR)
      .map(([k, T]) => `<option value="${k}" ${k === r.tipo ? "selected" : ""}>${esc(T.nombre)}</option>`)
      .join("")}</select></label>
    <div id="rCampos"></div>
    <fieldset><legend>Cuándo</legend>
      <label>` +
    `<input type="radio" name="rModo" value="mes" ${r.cuando.modo === "mes" ? "checked" : ""}> Todo el mes</label>
      <label>` +
    `<input type="radio" name="rModo" value="semana" ${r.cuando.modo === "semana" ? "checked" : ""}> Estos días de la semana:</label>
      <span class="r-dias">` +
    `${[1, 2, 3, 4, 5, 6, 0]
      .map(
        d =>
          `<label><input type="checkbox" data-rdia="${d}" ${(r.cuando.dias || []).includes(d) ? "checked" : ""}> ${DSEM_L[d].slice(0, 3)}` +
          `</label>`
      )
      .join("")}` +
    `</span>
      <label>` +
    `<input type="radio" name="rModo" value="rango" ${r.cuando.modo === "rango" ? "checked" : ""}> Desde <input type="date" id="rDesde" min="${primero}" max="${ultimo}" value="${r.cuando.desde || primero}"> hasta <input type="date" id="rHasta" min="${primero}" max="${ultimo}" value="${r.cuando.hasta || r.cuando.desde || primero}">` +
    `</label>
    </fieldset></div>`;
  const campos = () => {
    const t = $("#rTipo").value,
      cs = TIPOS_RESTR[t].campos;
    const hora = (id, v, l) =>
      `<label>${l} <input type="time" id="${id}" value="${v === null || v === undefined ? "" : SC.hhmm(v)}" step="900">` +
      `</label>`;
    $("#rCampos").innerHTML =
      (cs.includes("a")
        ? hora(
            "rA",
            r.a ?? (t === "noSaleDesde" ? 22 * 60 : t === "noEntraEntre" ? 60 : 12 * 60),
            cs.includes("b") ? "Desde" : "Hora"
          )
        : "") +
      (cs.includes("b") ? hora("rB", r.b ?? (t === "noEntraEntre" ? 270 : 23 * 60 + 59), "hasta") : "") +
      (cs.includes("n")
        ? `<label>Horas <input type="number" id="rN" min="1" max="16" step="0.5" value="${r.n || 8}" style="width:70px">` +
          `</label>`
        : "") +
      (cs.includes("aero")
        ? `<label>Aerolínea <select id="rAero">` +
          `${aeros.map(a => `<option ${a === r.aero ? "selected" : ""}>${esc(a)}</option>`).join("")}</select></label>`
        : "") +
      (cs.includes("texto")
        ? `<label>Restricción <input type="text" id="rTexto" value="${esc(r.texto || "")}" style="width:340px" placeholder="Ej. no ponerlo con Juan en el mismo turno">` +
          `</label>`
        : "");
  };
  const leerHora = id => {
    const v = ($(id) || {}).value;
    if (!v) return null;
    const [h, mi] = v.split(":").map(Number);
    return h * 60 + mi;
  };
  const pr = dialogo(`Restricción de ${p.nombre}`, html, [{ t: "Cancelar" }, { t: r0 ? "Guardar" : "Agregar", prim: true }]);
  setTimeout(() => {
    campos();
    $("#rTipo").onchange = () => {
      r.a = r.b = null;
      campos();
    };
  }, 0);
  // el formulario sigue en la página después de cerrar el diálogo: se lee al terminar
  let leido = null;
  const tomar = () => {
    const t = $("#rTipo");
    if (!t) return;
    const modo = (document.querySelector('[name="rModo"]:checked') || {}).value || "mes";
    leido = {
      id: r.id || "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      pid,
      tipo: t.value,
      a: leerHora("#rA"),
      b: leerHora("#rB"),
      n: $("#rN") ? +$("#rN").value : null,
      aero: $("#rAero") ? $("#rAero").value : "",
      texto: $("#rTexto") ? $("#rTexto").value.trim() : "",
      cuando: {
        modo,
        dias: [...document.querySelectorAll("[data-rdia]:checked")].map(x => +x.dataset.rdia),
        desde: $("#rDesde").value,
        hasta: $("#rHasta").value
      }
    };
  };
  const res = await pr;
  if (res !== 1) return;
  tomar();
  if (!leido) return;
  const T = TIPOS_RESTR[leido.tipo];
  if ((T.campos.includes("a") && leido.a === null) || (T.campos.includes("b") && leido.b === null)) {
    toast("Falta la hora.");
    return;
  }
  if (leido.tipo === "otra" && !leido.texto) {
    toast("Escribe la restricción.");
    return;
  }
  if (leido.cuando.modo === "semana" && !leido.cuando.dias.length) {
    toast("Marca al menos un día de la semana.");
    return;
  }
  if (leido.cuando.modo === "rango" && leido.cuando.hasta < leido.cuando.desde)
    [leido.cuando.desde, leido.cuando.hasta] = [leido.cuando.hasta, leido.cuando.desde];
  const lista = restriccionesTodas();
  const i = lista.findIndex(x => x.id === leido.id);
  if (i >= 0) lista[i] = leido;
  else lista.push(leido);
  await guardarReglas();
  render();
  toast(`${p.nombre}: ${fraseRestr(leido)}.`);
}
