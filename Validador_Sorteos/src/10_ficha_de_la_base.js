/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 10 · La ficha de la base
   ──────────────────────────────────────────────────────────────────────────
   La pestaña Reglas: esquemas por aerolínea, exclusiones, puestos fijos, reglas especiales, colores
   del Excel y turnos para ubicar.
   Usa:  APP.reglas (2) y aplicarReglas (2).
   Deja: renderReglas() (la ficha), irAFicha(), importarReglas().
   ══════════════════════════════════════════════════════════════════════════ */

/* ─── Piezas de la ficha: colores y reglas especiales ─────────────────────── */
APP.filtroBase = null;

// Panel "Colores del Excel" (Reglas): se guarda al instante en APP.reglas.colores, para todas las bases.
function htmlColores() {
  const c = coloresConf(),
    actual = Object.entries(PALETAS).find(([, l]) => l.every((x, i) => !c.turnos[i] || SC.up(x) === SC.up(c.turnos[i])));
  const fijo = (id, n, v) => `<label class="col-fijo"><input type="color" data-colf="${id}" value="${v}"> ${n}</label>`;
  return (
    `<div class="panel" id="panelColores" style="margin-bottom:14px">` +
    `<h3>Colores del Excel <span>así se pinta cada turno al exportar el sorteo; aplica a todas las bases y se guarda al instante</span>` +
    `</h3>
    <div class="colores-p">
      <div><b>Paleta de los turnos</b> <span class="sub">` +
    `${actual ? `en uso: ${esc(actual[0])}` : "personalizada"}</span>
        <div class="paletas">` +
    `${Object.entries(PALETAS)
      .map(
        ([n, l]) =>
          `<button type="button" class="pal-op ${actual && actual[0] === n ? "act" : ""}" data-pal="${esc(n)}"><span>${l
            .slice(0, 10)
            .map(x => `<i style="background:${x}"></i>`)
            .join("")}</span>${esc(n)}</button>`
      )
      .join("")}` +
    `</div></div>
      <div>` +
    `<b>Cada color de turno</b> <span class="sub">(el primero es el horario que entra más temprano; clic en uno para cambiarlo)</span>
        <div class="colores-cf">` +
    `${c.turnos.map((x, i) => `<input type="color" data-colt="${i}" value="${x}" title="Color ${i + 1}">`).join("")}` +
    `</div></div>
      <div><b>Puestos fijos</b><div class="colores-cf">` +
    `${fijo("perc", "Percnota", c.perc)}${fijo("carga", "Carga", c.carga)}${fijo("terna", "Terna", c.terna)}${fijo("otro", "Otros puestos fijos", c.otro)}
        <button type="button" class="btn claro" id="bColFab">Volver a los colores de fábrica</button>` +
    `</div></div>
    </div></div>`
  );
}

// Conecta el panel de colores: cada cambio se guarda al instante.
function bindColores() {
  const guardarC = l => {
    APP.reglas.colores = Object.assign({}, coloresConf(), l);
    guardarReglas();
  };
  document.querySelectorAll("#panelColores [data-pal]").forEach(
    b =>
      (b.onclick = () => {
        guardarC({ turnos: PALETAS[b.dataset.pal].slice() });
        guardarScroll();
        render();
        toast(`Paleta ${b.dataset.pal} para los turnos.`);
      })
  );
  document.querySelectorAll("#panelColores [data-colt]").forEach(
    x =>
      (x.onchange = () => {
        const t = coloresConf().turnos.slice();
        t[+x.dataset.colt] = x.value;
        guardarC({ turnos: t });
        guardarScroll();
        render();
      })
  );
  document.querySelectorAll("#panelColores [data-colf]").forEach(
    x =>
      (x.onchange = () => {
        guardarC({ [x.dataset.colf]: x.value });
      })
  );
  $("#bColFab").onclick = () => {
    APP.reglas.colores = {};
    guardarReglas();
    guardarScroll();
    render();
    toast("Colores de fábrica.");
  };
}

// Panel "Reglas especiales": excepciones al esquema general. Cada fila se lee como una frase:
// "<aerolínea> · <a qué vuelos> · <qué cambia> · <cuándo>", y al final dice en palabras lo que hace.
//   A qué vuelos: tres filtros opcionales que se pueden usar solos o juntos (el vacío no filtra):
//     número(s) de vuelo (e.vuelos), destino(s) (e.destinos, "CTG, SMR") y hora de salida (e.etdDesde, e.etdHasta).
//     Si los tres están vacíos, aplica a todos los vuelos de la aerolínea en la base.
//   Qué cambia: cantidad de personas, otro esquema o solo alargar; y, con cualquiera, alargar la cobertura
//     e.antes / e.despues minutos (redondeado hacia arriba a 15 min).
const listaTxt = t =>
  String(t || "")
    .split(/[,;\s]+/)
    .map(SC.up)
    .filter(Boolean);

// Lo que hace una regla especial, dicho en una frase para la columna "Así queda".
function fraseEspecial(e) {
  const a = SC.up(e.proyecto) || "(escoge la aerolínea)";
  const vs = SC.norm(e.vuelos),
    ds = listaTxt(e.destinos),
    h1 = SC.norm(e.etdDesde),
    h2 = SC.norm(e.etdHasta);
  const varios = !vs || /[,; ]/.test(vs);
  let quien = vs
    ? `${varios ? "Los vuelos" : "El vuelo"} ${a} ${vs}`
    : `${ds.length || h1 || h2 ? "Los vuelos" : "Todos los vuelos"} de ${a}`;
  if (ds.length) quien += ` con destino a ${ds.length > 1 ? ds.slice(0, -1).join(", ") + " o " + ds[ds.length - 1] : ds[0]}`;
  if (h1 || h2) quien += ` que despegan ${h1 ? "desde las " + h1 : ""}${h1 && h2 ? " " : ""}${h2 ? "hasta las " + h2 : ""}`;
  const pl = varios;
  const base =
    e.modo === "esquema"
      ? SC.norm(e.tramos)
        ? `${pl ? "usan" : "usa"} el esquema ${SC.norm(e.tramos)} (${SC.explicarTramos(e.tramos).texto})`
        : `${pl ? "usan" : "usa"} otro esquema (faltan los tramos)`
      : e.modo === "alargar"
        ? ""
        : +e.posiciones > 0
          ? `${pl ? "llevan" : "lleva"} ${+e.posiciones} personas, en las mismas horas de su esquema`
          : `${pl ? "llevan" : "lleva"} otra cantidad de personas (falta el número)`;
  const an = +e.antes > 0 ? Math.ceil(+e.antes / 15) * 15 : 0,
    de = +e.despues > 0 ? Math.ceil(+e.despues / 15) * 15 : 0;
  const alarga =
    an || de
      ? `cada posición ${an ? `empieza ${an} min antes` : ""}${an && de ? " y " : ""}${de ? `sigue ${de} min después de la salida del vuelo` : ""}`
      : "";
  const que =
    [base, alarga].filter(Boolean).join("; además, ") || (e.modo === "alargar" ? "(faltan los minutos para alargar)" : "");
  const cuando =
    e.vigencia === "dias"
      ? `solo los ${
          [1, 2, 3, 4, 5, 6, 0]
            .filter(x => (e.dias || [])[x])
            .map(x => DSEM[x])
            .join(", ") || "(ningún día marcado)"
        }`
      : e.vigencia === "fechas"
        ? `del ${e.desde || "…"} al ${e.hasta || "…"}`
        : "siempre";
  return `${quien}: ${que}, ${cuando}.`;
}

// Destinos que tiene una aerolínea en el mes abierto (para la lista de la regla especial)
function destinosDe(proyecto) {
  const p = SC.up(proyecto).replace(/[\s.\-]/g, ""),
    ds = new Set();
  for (const l of Object.values(APP.rec.vuelos))
    for (const v of l)
      if (
        v.destino &&
        (!p ||
          SC.up(v.proyecto)
            .replace(/[\s.\-]/g, "")
            .startsWith(p))
      )
        ds.add(SC.up(v.destino));
  return [...ds].sort();
}

// Tabla de reglas especiales de la base: aerolínea · a qué vuelos · qué cambia · cuándo · así queda.
function htmlEspeciales(base) {
  const B = SC.up(base),
    lista = (APP.reglas.especiales ||= []);
  const usos = {};
  for (const l of Object.values(APP.rec.vuelos))
    for (const v of l) if (v.especial) usos[v.especial] = (usos[v.especial] || 0) + 1;
  const aerolineas = proyectosBase();
  const filas = lista
    .map((e, i) => ({ e, i }))
    .filter(x => SC.up(x.e.base) === B)
    .map(({ e, i }) => {
      const ds = listaTxt(e.destinos),
        opD = [...new Set([...destinosDe(e.proyecto), ...ds])].sort();
      return (
        `<tr data-e="${i}">
      <td style="text-align:center">` +
        `<input type="checkbox" data-ke="activa" ${e.activa !== false ? "checked" : ""} title="Desmárcala para dejarla guardada pero sin aplicar">` +
        `</td>
      <td><select data-ke="proyecto"><option value="">— Aerolínea —</option>${[
        ...new Set([...aerolineas, SC.up(e.proyecto)].filter(Boolean))
      ]
        .sort()
        .map(x => `<option ${SC.up(e.proyecto) === x ? "selected" : ""}>${esc(x)}</option>`)
        .join("")}</select></td>
      <td class="esp-filtros">` +
        `<div class="sub">Llena solo lo que necesites; lo que dejes vacío no se tiene en cuenta</div>
        <div>Vuelo(s) <input data-ke="vuelos" value="${esc(e.vuelos || "")}" size="10" placeholder="cualquiera" title="Solo el número del vuelo, sin letras. Si son varios: 1234, 1236">` +
        `</div>
        <div>Destino(s) <details class="esp-dest"><summary>${ds.length ? esc(ds.join(", ")) : "cualquiera"}` +
        `</summary><div class="esp-dest-l">` +
        `${opD.length ? opD.map(x => `<label><input type="checkbox" data-edest="${esc(x)}" ${ds.includes(x) ? "checked" : ""}> ${esc(x)}</label>`).join("") : `<span class="sub">Escoge primero la aerolínea</span>`}` +
        `</div></details>` +
        `</div>
        <div>Despegan desde <input data-ke="etdDesde" value="${esc(e.etdDesde || "")}" size="5" placeholder="—"> hasta <input data-ke="etdHasta" value="${esc(e.etdHasta || "")}" size="5" placeholder="—" title="Hora de salida (ETD) del vuelo">` +
        `</div></td>
      <td><select data-ke="modo">` +
        `<option value="posiciones" ${!e.modo || e.modo === "posiciones" ? "selected" : ""}>Cambiar cuántas personas</option>` +
        `<option value="esquema" ${e.modo === "esquema" ? "selected" : ""}>Usar otro esquema</option>` +
        `<option value="alargar" ${e.modo === "alargar" ? "selected" : ""}>Solo alargar la cobertura</option></select>
        <div class="esp-det">` +
        `${
          e.modo === "esquema"
            ? `Tramos <input data-ke="tramos" value="${esc(e.tramos || "")}" size="16" placeholder="ej. 180-0:5" title="Mismo formato de la tabla de esquemas">`
            : e.modo === "alargar"
              ? ""
              : `Personas <input type="number" data-ke="posiciones" value="${esc(e.posiciones ?? "")}" min="1" max="30" style="width:56px" placeholder="5">`
        }` +
        `</div>
        <div class="esp-det" title="Minutos de más para cada persona del vuelo. Se cuentan en cuadritos de 15 min: si pones 20, quedan 30.">Alargar: <input type="number" data-ke="antes" value="${esc(e.antes || "")}" min="0" max="600" step="5" style="width:52px" placeholder="0"> min antes ·
          <input type="number" data-ke="despues" value="${esc(e.despues || "")}" min="0" max="600" step="5" style="width:52px" placeholder="0"> min después de la salida</div>` +
        `</td>
      <td><select data-ke="vigencia">` +
        `<option value="siempre" ${!e.vigencia || e.vigencia === "siempre" ? "selected" : ""}>Siempre</option>` +
        `<option value="dias" ${e.vigencia === "dias" ? "selected" : ""}>Solo ciertos días</option>` +
        `<option value="fechas" ${e.vigencia === "fechas" ? "selected" : ""}>Entre dos fechas</option></select>
        <div class="esp-det">` +
        `${
          e.vigencia === "dias"
            ? `<span class="dsem">` +
              `${[1, 2, 3, 4, 5, 6, 0].map(x => `<label><input type="checkbox" data-edia="${x}" ${(e.dias || [])[x] ? "checked" : ""}>${DSEM[x]}</label>`).join("")}` +
              `</span>`
            : ""
        }
        ${e.vigencia === "fechas" ? `<input type="date" data-ke="desde" value="${esc(e.desde || "")}"> a <input type="date" data-ke="hasta" value="${esc(e.hasta || "")}">` : ""}` +
        `</div></td>
      <td class="esp-frase">${esc(fraseEspecial(e))}<br><small>` +
        `${usos[e.id] ? `Este mes aplica a ${usos[e.id]} vuelo(s).` : e.activa === false ? "Desactivada." : "Este mes no aplica a ningún vuelo."}` +
        `</small>
        <input data-ke="nota" value="${esc(e.nota || "")}" size="22" placeholder="Nota (opcional)"></td>
      <td><button class="quitar-r" data-quitare="${i}" title="Quitar">×</button></td></tr>`
      );
    })
    .join("");
  return (
    `<div class="panel" style="margin-bottom:14px">` +
    `<h3>Reglas especiales de ${esc(nombreUnidad(B))} <span>para vuelos que llevan una cantidad de personas distinta a la normal</span>` +
    `</h3>
    ${
      filas
        ? `<div class="desliza" style="max-height:none"><table class="t-reglas t-esp"><thead><tr><th>Activa</th>` +
          `<th>1. Aerolínea</th><th>2. ¿A qué vuelos?</th><th>3. ¿Qué cambia?</th><th>4. ¿Cuándo?</th><th>Así queda</th>` +
          `<th></th></tr></thead>
      <tbody id="tEsp">${filas}</tbody></table></div>`
        : ""
    }
    <div style="padding:8px 12px">` +
    `<button class="btn claro" id="bAddE">Agregar regla especial</button>
      <div class="sub" style="color:var(--suave);margin-top:6px;line-height:1.5">Ejemplos:
        <b>COPA · vuelo 1234 · 5 personas</b> → ese vuelo lleva 5 personas en vez de las normales.
        <b>WINGO · despegan hasta las 09:59 · otro esquema</b> → los WINGO de la mañana llevan otra cantidad.
        <b>AVIANCA · destino CTG y SMR · 30 min antes</b> → las personas de esos vuelos entran media hora antes.
        Si un vuelo entra en dos reglas, se usa la más precisa: primero la del número de vuelo, luego la del destino y luego la del horario.</div>` +
    `</div></div>`
  );
}

// Conecta la tabla de reglas especiales: cada cambio se guarda y se vuelven a aplicar las reglas.
function bindEspeciales(base, reaplicar) {
  const lista = APP.reglas.especiales;
  const t = $("#tEsp");
  const hora = v => {
    const x = v.replace(/^(\d{1,2})(\d{2})$/, "$1:$2");
    return aMin(x) === null ? SC.norm(v) : SC.hhmm(aMin(x));
  };
  if (t) {
    t.addEventListener("change", ev => {
      const tr = ev.target.closest("tr[data-e]");
      if (!tr) return;
      const e = lista[+tr.dataset.e];
      if (ev.target.dataset.edia !== undefined) {
        e.dias ||= [false, false, false, false, false, false, false];
        e.dias[+ev.target.dataset.edia] = ev.target.checked;
      } else if (ev.target.dataset.edest !== undefined) {
        const d = ev.target.dataset.edest,
          ds = listaTxt(e.destinos).filter(x => x !== d);
        if (ev.target.checked) ds.push(d);
        e.destinos = ds.sort().join(", ");
        APP.espAbierto = tr.dataset.e;
      } else {
        const k = ev.target.dataset.ke;
        if (!k) return;
        const val = ev.target.value;
        e[k] =
          k === "activa"
            ? ev.target.checked
            : k === "proyecto"
              ? SC.up(val)
              : k === "posiciones"
                ? Math.max(0, Math.round(+val || 0))
                : k === "antes" || k === "despues"
                  ? Math.max(0, Math.round(+val || 0))
                  : k === "etdDesde" || k === "etdHasta"
                    ? hora(val)
                    : k === "vuelos"
                      ? SC.up(val)
                          .replace(/[^0-9A-Z,; ]/g, "")
                          .replace(/\b[A-Z]{2}(?=\d)/g, "")
                      : SC.norm(val);
        delete e.alcance;
        if (k === "vigencia" && e.vigencia === "dias" && !e.dias) e.dias = [true, true, true, true, true, true, true];
      }
      reaplicar();
    });
    t.addEventListener("click", ev => {
      const q = ev.target.dataset.quitare;
      if (q !== undefined) {
        lista.splice(+q, 1);
        reaplicar();
      }
    });
  }
  $("#bAddE").onclick = () => {
    lista.push({
      id: uid(),
      activa: true,
      base: SC.up(base),
      proyecto: "",
      vuelos: "",
      destinos: "",
      etdDesde: "",
      etdHasta: "",
      modo: "posiciones",
      posiciones: "",
      tramos: "",
      antes: 0,
      despues: 0,
      vigencia: "siempre",
      nota: ""
    });
    reaplicar();
  };
  // la lista de destinos queda abierta después de marcar uno (la pantalla se vuelve a dibujar)
  if (APP.espAbierto !== undefined) {
    const d = document.querySelector(`tr[data-e="${APP.espAbierto}"] details.esp-dest`);
    if (d) d.open = true;
    APP.espAbierto = undefined;
  }
}

// ─── La ficha de la base ───────────────────────────────────────────────────
// La pestaña de configuración es una "ficha": arriba un resumen de todo lo que está activo en la base, en
// tarjetas; cada tarjeta lleva a su sección. Debajo, las secciones en el orden en que se piensa una base:
// qué aerolíneas cuentan → cuántas personas pide cada vuelo → excepciones → puestos fijos → cómo ubica la
// máquina → configuración general → colores del Excel.
const SECCIONES_FICHA = [
  ["f-aero", "Aerolíneas"],
  ["f-grp", "Grupos"],
  ["f-esq", "Esquemas"],
  ["f-esp", "Reglas especiales"],
  ["f-excl", "Exclusiones"],
  ["f-fijos", "Puestos fijos"],
  ["f-pos", "Posiciones"],
  ["f-auto", "Ubicación automática"],
  ["f-cfg", "Configuración general"],
  ["f-pal", "Glosario"],
  ["f-col", "Colores"]
];

// Abre la ficha de la base en una sección (desde los menús o desde una tarjeta del resumen).
function irAFicha(seccion) {
  APP.dia = "REG";
  render();
  setTimeout(() => {
    const p = document.getElementById(seccion);
    if (p) {
      p.scrollIntoView({ block: "start", behavior: "smooth" });
      p.classList.add("destello");
      setTimeout(() => p.classList.remove("destello"), 1600);
    }
  }, 50);
}

// Resumen de la ficha: una tarjeta por sección con lo que está activo y un aviso si algo falta.
function htmlResumenFicha(base) {
  const B = SC.up(base),
    rc = APP.reglas,
    est = APP.estReglas || [],
    c = cfg(),
    tc = turnosCfg(base),
    col = coloresConf();
  const vuelos = Object.values(APP.rec.vuelos).flat();
  const sinRegla = est.filter(e => e.sinRegla > 0);
  const nReglas = rc.reglas.filter(r => SC.up(r.base) === B.split("#")[0]).length;
  const esp = (rc.especiales || []).filter(e => e.activa !== false && SC.up(e.base) === B); // B es la unidad (base o grupo)
  const excl = rc.exclusiones.filter(x => x.activa && SC.up(x.base) === B.split("#")[0]);
  const lf = fijosBase(base),
    porTipo = t => lf.filter(f => f.tipo === t).length;
  const fijosTxt =
    Object.entries(TIPOS_FIJO)
      .map(([k, n]) => (porTipo(k) ? `${porTipo(k)} ${n.toLowerCase()}` : ""))
      .filter(Boolean)
      .join(" · ") || "ninguno";
  const sw = l => l.map(x => `<i style="background:${x}"></i>`).join("");
  const tarjeta = (sec, titulo, lineas, aviso) =>
    `<button type="button" class="ficha-t ${aviso ? "aviso" : ""}" data-ir="${sec}"><b>${titulo}</b>${lineas
      .filter(Boolean)
      .map(l => `<span>${l}</span>`)
      .join("")}${aviso ? `<span class="ficha-aviso">${aviso}</span>` : ""}</button>`;
  return (
    `<div class="ficha-res">
    ${tarjeta(
      "f-aero",
      "Aerolíneas",
      [
        `${est.length} en el manning de ${esc(nombreMes(APP.rec.mes))}`,
        `${vuelos.filter(v => !v.excluido).length} vuelos cuentan · ${vuelos.filter(v => v.excluido).length} excluidos`,
        `Personas por vuelo: ${rc.fuente === "reglas" ? "según los esquemas" : "según el manning"}`
      ],
      sinRegla.length ? `Sin esquema: ${esc(sinRegla.map(e => e.proyecto).join(", "))}` : ""
    )}
    ${tarjeta("f-grp", "Grupos de aerolíneas", gruposBase(B.split("#")[0]).length ? [`${gruposBase(B.split("#")[0]).length} grupos en ${esc(B.split("#")[0])}`, B.includes("#") ? `Abierto: ${esc(nombreUnidad(B).split(" · ")[1])}` : "Esta proyección es de la base completa"] : ["La base se trabaja completa"])}
    ${tarjeta("f-esq", "Esquemas", [`${nReglas} reglas de ${esc(B.split("#")[0])}`, `${vuelos.filter(v => !v.excluido && v.reglaIdx >= 0).length} vuelos del mes usan una`])}
    ${tarjeta("f-esp", "Reglas especiales", [esp.length ? `${esp.length} activas` : "ninguna activa", esp.length ? `${vuelos.filter(v => v.especial).length} vuelos del mes cambian` : ""])}
    ${tarjeta("f-excl", "Exclusiones", [excl.length ? `${excl.length} activas` : "ninguna activa", `${(rc.nacionales || []).length} destinos nacionales`])}
    ${tarjeta("f-fijos", "Puestos fijos", [fijosTxt, usaPropios(base) ? `solo de ${esc(nombreUnidad(B))}` : "los mismos de otras bases"])}
    ${tarjeta("f-auto", "Ubicación automática", [
      `Normal ${tc.normal.min}–${tc.normal.max} h (ideal ${tc.normal.idealMin}–${tc.normal.idealMax})`,
      `Partidos: ${tc.partido.activo ? `hasta ${tc.partido.cantidad} por día` : "no"} · Part time: ${tc.partime.activo ? `hasta ${tc.partime.cantidad}` : "no"}`,
      `Llega ${tc.equilibrio.margen} min antes · acepta ${tc.equilibrio.grasaPersona} h sin vuelos por persona ahorrada`
    ])}
    ${tarjeta("f-cfg", "Configuración general", [`Tolerancia: ${c.tolActiva ? `${c.tolMin} min en vuelos de ${c.tolDesdeH} h o más` : "apagada"}`, `Alerta de horas extras desde ${c.horasAlerta} h`, `${c.filasPorDia} filas por día`, `Horas: ${topeTxt()}`])}
    ${tarjeta("f-pos", "Nombres de las posiciones", [`2 personas: ${esc((posConf()[2] || []).join(", "))}`, `4 personas: ${esc((posConf()[4] || []).join(", "))}`])}
    ${tarjeta("f-pal", "Glosario", [`Novedad: ${palabrasProg(unidad()).novedad.length} palabras`, `Curso: ${esc(palabrasProg(unidad()).curso.join(", "))}`])}
    ${tarjeta("f-col", "Colores del Excel", [`<span class="ficha-sw">${sw(col.turnos.slice(0, 8))}</span>`, `<span class="ficha-sw">${sw([col.perc, col.carga, col.terna, col.otro])}</span> fijos`])}
  </div>
  <nav class="ficha-nav">` +
    `${SECCIONES_FICHA.map(([id, n]) => `<button type="button" data-ir="${id}">${n}</button>`).join("")}</nav>`
  );
}

// Sección "Glosario": qué se escribe en una celda para decir que la persona tiene novedad (no
// está disponible) o curso. Son de esta base o grupo; se pueden agregar las que se vayan necesitando.
function htmlPalabras() {
  const P = palabrasProg(unidad());
  const chips = (k, l) =>
    l.map(w => `<span class="tag-p">${esc(w)}<b data-quitapal="${k}" data-w="${esc(w)}" title="Quitar">×</b></span>`).join(" ");
  return (
    `<div class="panel" style="margin-bottom:14px"><h3>Glosario <span>` +
    `lo que se puede escribir en la programación · ${esc(nombreUnidad(APP.rec.clave))}</span></h3>
    <div class="cfg-gen">
      <div><b>Novedad</b> <span class="sub">(la persona no está disponible ese día)</span><p>` +
    `${chips("novedad", P.novedad)}` +
    `</p>
        <input type="text" id="palNov" placeholder="Nueva palabra, ej. TRASLADO" style="width:200px"> <button class="btn claro" id="bPalNov">Agregar</button>
        <p class="nota">Una celda que empieza con una de estas palabras cuenta como novedad (ej. "VAC", "INC 3 DÍAS"); da igual con o sin tilde. Lo que no esté en el glosario ni sea un horario sale en amarillo y no cuenta como día trabajado.</p>` +
    (`</div>
      <div><b>Descanso</b> <span class="sub">(siempre se reconocen)</span><p>` +
      `${["D", "DL", "DESCANSO", "DÍA LIBRE", "LIBRE", "COMPENSATORIO"].map(w => `<span class="tag-p">${w}</span>`).join(" ")}` +
      `</p></div>
      <div><b>Curso</b> <span class="sub">(capacitación con horario)</span><p>${chips("curso", P.curso)}`) +
    `</p>
        <input type="text" id="palCur" placeholder="Nueva palabra, ej. ENTRENAMIENTO" style="width:200px"> <button class="btn claro" id="bPalCur">Agregar</button>
        <p class="nota">Ejemplo: <b>CURSO JA 8 A 13</b>. Si además tuvo turno, sepáralo con un guion: <b>CURSO JA 8 A 13 - 13:00 A 17:00</b> (también sirve // o ||). El curso suma a la jornada: turno más curso, máximo 12 h y sin cruzarse. Para los descansos cuenta de la primera entrada a la última salida.</p>` +
    `</div>
      <div><b>Curso de todo el día</b> <span class="sub">(de 8 a 17; cuenta 8 horas)</span><p>` +
    `${chips("cursoDia", P.cursoDia)}` +
    `</p>
        <input type="text" id="palDia" placeholder="Nueva palabra, ej. AVSEC" style="width:200px"> <button class="btn claro" id="bPalDia">Agregar</button>
        <p class="nota">Se escribe solo la palabra, sin horas. Si le escribes un horario, se usa ese.</p>` +
    `</div>
    </div><div style="padding:0 12px 10px">` +
    `<button class="btn claro" id="bPalDef">Volver a las palabras de fábrica</button></div></div>`
  );
}

// Ficha → Glosario: agregar, quitar y volver a las de fábrica.
function bindPalabras() {
  const U = unidad();
  const guardarP = (k, lista) => {
    ((APP.reglas.palabrasProg ||= {})[U] ||= {})[k] = lista;
    guardarReglas();
    render();
    setTimeout(() => irAFicha("f-pal"), 0);
  };
  const agregar = (k, id) => {
    const w = SC.up(SC.norm($(id).value));
    if (!w) return;
    const l = palabrasProg(U)[k];
    if (!l.includes(w)) guardarP(k, [...l, w]);
  };
  $("#bPalNov").onclick = () => agregar("novedad", "#palNov");
  $("#bPalCur").onclick = () => agregar("curso", "#palCur");
  $("#palNov").onkeydown = e => {
    if (e.key === "Enter") agregar("novedad", "#palNov");
  };
  $("#bPalDia").onclick = () => agregar("cursoDia", "#palDia");
  $("#palDia").onkeydown = e => {
    if (e.key === "Enter") agregar("cursoDia", "#palDia");
  };
  $("#palCur").onkeydown = e => {
    if (e.key === "Enter") agregar("curso", "#palCur");
  };
  document.querySelectorAll("[data-quitapal]").forEach(
    b =>
      (b.onclick = () => {
        const k = b.dataset.quitapal;
        guardarP(
          k,
          palabrasProg(U)[k].filter(w => w !== b.dataset.w)
        );
      })
  );
  $("#bPalDef").onclick = () => {
    if (APP.reglas.palabrasProg) delete APP.reglas.palabrasProg[U];
    guardarReglas();
    render();
    setTimeout(() => irAFicha("f-pal"), 0);
  };
}

// Sección "Configuración general" de la ficha (antes era un cuadro de diálogo aparte).
function htmlConfigGeneral() {
  const c = cfg(),
    pref = Object.entries(c.prefijos)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n");
  return (
    `<div class="panel" id="panelConfig" style="margin-bottom:14px">` +
    `<h3>Configuración general de ${esc(nombreUnidad(APP.rec.clave))} <span>cómo se valida y se exporta el sorteo</span>` +
    (`</h3>
    <div class="tope-ficha">${htmlTope("fTope", progCfg())}` +
      `<p class="nota">Vale para toda ${esc(APP.rec.base)}: Programación, Resumen y Auditoría. Apagado: las horas se muestran, pero no marcan a nadie ni limitan la asignación automática.</p>` +
      `</div>
    <div class="cfg-gen">
      <div><label>`) +
    `<input type="checkbox" id="cfTol" ${c.tolActiva ? "checked" : ""}> Usar tolerancia al revisar los vuelos</label>
        <div class="fila-f" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">De <input type="number" id="cfTolMin" min="15" max="120" step="15" value="${c.tolMin}" style="width:64px"> min,
          solo en vuelos de <input type="number" id="cfTolH" min="0" max="24" step="0.5" value="${c.tolDesdeH}" style="width:64px"> horas o más</div>
        <p class="nota">Si la enciendes: al comienzo y al final de esos vuelos se acepta una persona menos durante esos minutos, y una persona puesta hasta ese tiempo antes o después del vuelo no sale como error. Apagada, el vuelo se revisa exacto.</p>
        <label>` +
    `<input type="checkbox" id="cfVal" ${c.exportarValidacion ? "checked" : ""}> Incluir la validación en el Excel exportado</label>
        <p class="nota">Apagado (recomendado): el Excel sale igual al sorteo de siempre. Encendido: agrega columnas de revisión y alertas.</p>
        <p class="nota">Cada cuadrito del sorteo son 15 minutos. Un turno "06:00 A 14:00" se pinta hasta el cuadrito de las 13:45; uno que termina a las 00:00 no pasa al día siguiente.</p>` +
    `</div>
      <div><label for="cfHoras">Alerta de horas extras desde (horas de turno)</label>` +
    `<input type="number" id="cfHoras" min="1" max="24" value="${c.horasAlerta}">
        <label for="cfFilas">Filas de turno por día</label>` +
    `<input type="number" id="cfFilas" min="5" max="200" value="${c.filasPorDia}">
        <label for="cfEst">Estados que van en lugar de un horario (separados por coma)</label>` +
    `<input type="text" id="cfEst" value="${esc(c.estados.join(", "))}"></div>
      <div>` +
    `<label for="cfPref">Prefijo del código de vuelo por aerolínea (uno por línea, PROYECTO=PREFIJO)</label>` +
    `<textarea id="cfPref">${esc(pref)}</textarea>
        <p class="nota">Sirve cuando el manning trae solo el número del vuelo: 247 se muestra como CM-247.</p>` +
    `</div>
    </div>
    <div style="padding:0 12px 10px"><button class="btn prim" id="bGuardarCfg">Guardar configuración</button>` +
    `</div></div>`
  );
}

// Guarda la configuración general: vuelve a codificar los vuelos y a ordenar los días con los valores nuevos.
function bindConfigGeneral() {
  bindTope("fTope", baseLimites());
  $("#bGuardarCfg").onclick = () => {
    const c = cfg();
    c.tolActiva = $("#cfTol").checked;
    c.tolMin = Math.max(15, Math.round((+$("#cfTolMin").value || 15) / 15) * 15);
    c.tolDesdeH = Math.max(0, +$("#cfTolH").value || 0);
    delete c.tolerancia;
    c.exportarValidacion = $("#cfVal").checked;
    c.horasAlerta = Math.max(1, +$("#cfHoras").value || 12);
    c.estados = $("#cfEst").value.split(",").map(SC.up).filter(Boolean);
    c.filasPorDia = Math.max(5, +$("#cfFilas").value || 30);
    const np = {};
    $("#cfPref")
      .value.split("\n")
      .forEach(l => {
        const [k, v] = l.split("=");
        if (SC.norm(k) && SC.norm(v)) np[SC.up(k)] = SC.up(v);
      });
    c.prefijos = np;
    SC.recodificar(APP.rec.vuelos, c);
    for (const d of diasDelMes()) {
      sincronizarAnterior(d);
      if (APP.rec.dias[d]) ordenarDia(APP.rec.dias[d]);
    }
    guardar(true);
    guardarScroll();
    render();
    toast("Configuración guardada.");
  };
  document.querySelectorAll("[data-ir]").forEach(b => (b.onclick = () => irAFicha(b.dataset.ir)));
}

// (Las secciones de la ficha se arman abajo, en renderReglas.)
// Sección "Grupos de aerolíneas": cómo se divide la base hoy; "Cambiar grupos…" abre el editor (capítulo 5).
function htmlGrupos(base) {
  const B = SC.up(base),
    gs = gruposBase(B);
  return (
    `<div class="panel" style="margin-bottom:14px"><h3>Grupos de aerolíneas de ${esc(B)} <span>` +
    `${gs.length ? `${gs.length} grupos: cada uno con su propio manning, sorteo y programación` : "la base se trabaja completa"}` +
    `</span></h3>
    ${
      gs.length
        ? `<div class="desliza" style="max-height:none"><table><thead><tr><th>Grupo</th><th>Aerolíneas</th><th></th></tr>` +
          `</thead><tbody>` +
          `${gs
            .map(
              g =>
                `<tr><td><b>${esc(g.nombre)}</b></td><td>${esc(g.proyectos) || '<span class="sub">ninguna marcada</span>'}</td>` +
                `<td class="sub">${g.resto ? "recibe las aerolíneas nuevas" : ""}</td></tr>`
            )
            .join("")}` +
          `</tbody></table></div>`
        : ""
    }
    <div style="padding:8px 12px;display:flex;gap:10px;flex-wrap:wrap;align-items:center">
      <button class="btn prim" id="bEditG">` +
    `${gs.length ? "Cambiar grupos…" : `Dividir ${esc(B)} en grupos…`}` +
    `</button>
      <span class="sub" style="color:var(--suave)">Tú escoges qué aerolíneas se trabajan juntas (por ejemplo JETSMART con COPA). Cada grupo tiene su propio sorteo, su programación, sus percnotas y sus reglas. Los cambios se ven la próxima vez que cargues el manning.</span>` +
    `</div></div>`
  );
}

// Conecta la sección de grupos.
function bindGrupos(base) {
  $("#bEditG").onclick = async () => {
    const aero = Object.values(APP.rec.vuelos)
      .flat()
      .map(v => v.proyecto);
    if (await editorGrupos(base, aero)) {
      guardarScroll();
      render();
    }
  };
}

// Filas de la tabla de esquemas: qué pide cada aerolínea y destino, y cuántos vuelos del mes lo usan.
function htmlFilasEsquemas(rc, fb, usos) {
  const filasR = rc.reglas
    .map((r, i) => ({ r, i }))
    .filter(x => fb === "TODAS" || SC.up(x.r.base) === fb)
    .map(({ r, i }) => {
      const ex = SC.explicarTramos(r.tramos);
      const n = usos[i] || 0;
      return (
        `<tr data-i="${i}">
      <td><input data-k="base" value="${esc(r.base)}" size="4"></td>
      <td><input data-k="proyecto" value="${esc(r.proyecto)}" size="16"></td>
      <td><select data-k="destino">` +
        `${["TODOS", "NACIONAL", "INTERNACIONAL", "ADZ"].map(t => `<option ${SC.up(r.destino || "TODOS") === t ? "selected" : ""}>${t}</option>`).join("")}` +
        `</select></td>
      <td><input data-k="etdDesde" value="${esc(r.etdDesde)}" size="5" placeholder="—"></td>
      <td><input data-k="etdHasta" value="${esc(r.etdHasta)}" size="5" placeholder="—"></td>
      <td><input data-k="tramos" value="${esc(r.tramos)}" size="30">` +
        `</td>
      <td style="white-space:normal;min-width:260px;${ex.ok ? (ex.aviso ? "color:#8a5a00" : "") : "color:var(--rojo);font-weight:600"}">` +
        `${esc(ex.texto)}</td>
      <td class="num" style="text-align:right">${n || ""}</td>
      <td><button class="quitar-r" data-quitar="${i}" title="Quitar regla">×</button></td></tr>`
      );
    })
    .join("");
  return filasR;
}

// Filas de la tabla de vuelos que no cuentan en la base.
function htmlFilasExclusiones(rc) {
  const filasX = rc.exclusiones
    .map(
      (x, i) =>
        `<tr data-x="${i}">
      <td style="text-align:center"><input type="checkbox" data-k="activa" ${x.activa ? "checked" : ""}></td>
      <td><input data-k="base" value="${esc(x.base)}" size="4"></td>
      <td><input data-k="proyecto" value="${esc(x.proyecto)}" size="14" list="dlProyX"></td>
      <td><select data-k="modo">` +
        `<option value="" ${x.modo !== "solo" ? "selected" : ""}>No cuentan estos destinos</option>` +
        `<option value="solo" ${x.modo === "solo" ? "selected" : ""}>Solo cuentan estos destinos</option></select></td>
      <td class="x-dest">` +
        `<input data-k="destinos" value="${esc(x.destinos)}" size="14" placeholder="${x.modo === "solo" ? "escoge al menos uno" : "todos"}">` +
        `<button class="btn claro mini" data-elegirx="${i}" title="Escoger de la lista de destinos de esta aerolínea en el manning abierto">Elegir…</button>` +
        `</td>
      <td><input data-k="excepto" value="${esc(x.excepto)}" size="10" placeholder="ninguno"></td>
      <td><input data-k="nota" value="${esc(x.nota)}" size="38"></td>
      <td><button class="quitar-r" data-quitarx="${i}" title="Quitar exclusión">×</button></td></tr>`
    )
    .join("");
  return filasX;
}

// Filas de la tabla de puestos fijos, con el total de personas y de horas al mes.
function filasPuestosFijos(lf) {
  const [ya, ma] = APP.rec.mes.split("-").map(Number);
  const dsMes = diasDelMes().map(d => new Date(Date.UTC(ya, ma - 1, +d)).getUTCDay());
  let totPers = 0,
    totHoras = 0;
  const filasF = lf
    .map((f, i) => {
      const ok = fijoValido(f);
      const dur = ok ? (((aMin(f.fin) - aMin(f.inicio)) % 1440) + 1440) % 1440 : 0;
      const nd = dsMes.filter(x => f.dias[x]).length;
      if (ok) {
        totPers += f.cantidad * nd;
        totHoras += (f.cantidad * nd * dur) / 60;
      }
      return (
        `<tr data-f="${i}">
      <td><select data-k="tipo">${Object.entries(TIPOS_FIJO)
        .map(([k, n]) => `<option value="${k}" ${f.tipo === k ? "selected" : ""}>${n}</option>`)
        .join("")}</select></td>
      <td>` +
        `<input data-k="etiqueta" value="${esc(f.etiqueta)}" size="14" placeholder="${f.tipo === "CARGA" ? "CARGA" : f.tipo === "TERNA" ? "TERNA CM" : f.tipo === "OTRO" ? "Nombre del puesto" : "PER CM"}" ${f.tipo === "OTRO" && !f.etiqueta ? 'style="border-color:var(--rojo)"' : ""}>` +
        `</td>
      <td>` +
        `${
          true
            ? `<select data-k="cubre" title="Qué vuelos puede recibir este puesto: los de una aerolínea o los de todas">` +
              `<option value="*" ${esTodas(f.cubre) ? "selected" : ""}>Todas las aerolíneas</option>` +
              `${f.tipo !== "CARGA" ? `<option value="-" ${f.cubre === "-" ? "selected" : ""}>No recibe vuelos</option>` : ""}${[
                ...new Set(
                  [
                    ...(f.tipo === "CARGA" ? aerolineasCarga() : proyectosBase()),
                    esTodas(f.cubre) || f.cubre === "-" ? "" : SC.up(f.cubre)
                  ].filter(Boolean)
                )
              ]
                .sort()
                .map(x => `<option ${SC.up(f.cubre) === x ? "selected" : ""}>${esc(x)}</option>`)
                .join("")}` +
              `${f.tipo === "CARGA" ? `<option value="+">Agregar otra…</option>` : ""}</select>`
            : `<span style="color:var(--suave)">Todas</span>`
        }` +
        `</td>
      <td><input data-k="inicio" value="${esc(f.inicio)}" size="5" placeholder="HH:MM" inputmode="numeric"></td>
      <td><input data-k="fin" value="${esc(f.fin)}" size="5" placeholder="HH:MM" inputmode="numeric"></td>
      <td><input type="number" data-k="cantidad" value="${f.cantidad}" min="1" max="30" style="width:56px"></td>
      <td class="dsem">` +
        `${[1, 2, 3, 4, 5, 6, 0].map(x => `<label><input type="checkbox" data-dsem="${x}" ${f.dias[x] ? "checked" : ""}>${DSEM[x]}</label>`).join("")}` +
        `</td>
      <td class="num" style="${ok ? "" : "color:var(--rojo);font-weight:600"}">` +
        `${ok ? `${(dur / 60).toFixed(dur % 60 ? 2 : 0)} h · ${nd} días` : "Falta inicio, fin o cantidad"}</td>
      <td><button class="quitar-r" data-quitarf="${i}" title="Quitar">×</button></td></tr>`
      );
    })
    .join("");
  return { totPers, totHoras, filasF };
}

// Pide el nombre de una aerolínea que no está en la lista (por ejemplo, una que en esta base solo tiene carga) y se la pone al
// puesto de carga. Desde ahí sale en las opciones de los demás puestos y de las personas.
async function otraAerolineaCarga(f, listo) {
  const r = await dialogo(
    "Agregar aerolínea de carga",
    `<p>Sirve para una aerolínea que en esta base tiene carga pero no vuelos.</p>` +
      `<input id="aeroNueva" style="width:100%;padding:6px" placeholder="Ej. AEROMEXICO">`,
    [{ t: "Cancelar" }, { t: "Agregar", prim: true }]
  );
  const v = SC.up(SC.norm($("#aeroNueva").value));
  if (r === 1 && v) {
    if (!f.etiqueta || SC.up(f.etiqueta) === textoCarga(f.cubre)) f.etiqueta = textoCarga(v);
    f.cubre = v;
  }
  listo();
}

// Tabla de puestos fijos: editar, agregar, quitar y escoger entre los propios de la base y los generales.
function bindPuestosFijos(base, U, nU, lf, reaplicarFijos) {
  const tf = $("#tFijos");
  tf.addEventListener("change", e => {
    const tr = e.target.closest("tr[data-f]");
    if (!tr) return;
    const f = lf[+tr.dataset.f],
      k = e.target.dataset.k;
    if (k === "cubre" && e.target.value === "+") {
      otraAerolineaCarga(f, reaplicarFijos);
      return;
    }
    if (e.target.dataset.dsem !== undefined) f.dias[+e.target.dataset.dsem] = e.target.checked;
    else if (k === "cantidad") f.cantidad = Math.max(0, Math.min(30, Math.round(+e.target.value || 0)));
    else if (k === "cubre") {
      // al cambiar la aerolínea, el texto sugerido cambia con ella (PER CM, TERNA JA, PER TODAS…)
      const pre = f.tipo === "TERNA" ? "TERNA" : f.tipo === "CARGA" ? "CARGA" : "PER",
        suf = c => (f.tipo === "CARGA" ? textoCarga(c).slice(6) : c === "-" ? "" : esTodas(c) ? "TODAS" : prefijoDe(c));
      const antes = `${pre} ${suf(f.cubre)}`;
      f.cubre = esTodas(e.target.value) ? "*" : e.target.value === "-" ? "-" : SC.up(e.target.value);
      if (f.tipo !== "OTRO" && (!f.etiqueta || SC.up(f.etiqueta) === SC.norm(antes)))
        f.etiqueta = SC.norm(`${pre} ${suf(f.cubre)}`);
    } else if (k === "tipo") {
      f.tipo = e.target.value;
      if (f.tipo === "CARGA") {
        f.cubre = f.cubre || "*";
        f.etiqueta = textoCarga(f.cubre);
      } else if (f.tipo === "OTRO") {
        if (/^(PER|TERNA|CARGA)\b/.test(SC.up(f.etiqueta))) f.etiqueta = "";
        if (!f.cubre) f.cubre = "*";
      } else {
        if (esTodas(f.cubre) && f.tipo !== "PERC") f.cubre = f.cubre || "*";
        f.etiqueta = `${f.tipo === "TERNA" ? "TERNA" : "PER"} ${esTodas(f.cubre) ? "TODAS" : prefijoDe(f.cubre)}`;
      }
    } else if (k === "etiqueta") f[k] = SC.up(e.target.value);
    else if (k === "inicio" || k === "fin") {
      const durAntes = aMin(f.inicio) !== null && aMin(f.fin) !== null ? (aMin(f.fin) - aMin(f.inicio) + 1440) % 1440 : null;
      const m = aMin(e.target.value.replace(/^(\d{1,2})(\d{2})$/, "$1:$2"));
      f[k] = m === null ? SC.norm(e.target.value) : SC.hhmm(m);
      // al mover la entrada de una percnota se conserva su duración (12 h u otra); la salida se puede escribir libre
      if (k === "inicio" && (f.tipo === "PERC" || f.tipo === "TERNA") && m !== null)
        f.fin = SC.hhmm((m + (durAntes || 720)) % 1440);
    } else if (k) f[k] = e.target.value;
    reaplicarFijos();
  });
  tf.addEventListener("click", e => {
    const q = e.target.dataset.quitarf;
    if (q !== undefined) {
      lf.splice(+q, 1);
      reaplicarFijos();
    }
  });
  const nuevoFijo = tipo => {
    lf.push({
      id: uid(),
      tipo,
      etiqueta: { PERC: "PER CM", TERNA: "TERNA CM", CARGA: "CARGA", OTRO: "" }[tipo],
      cubre: { PERC: "COPA", TERNA: "COPA" }[tipo] || "*",
      inicio: tipo === "PERC" || tipo === "TERNA" ? "06:00" : "08:00",
      fin: tipo === "PERC" || tipo === "TERNA" ? "18:00" : "16:00",
      cantidad: 1,
      dias: [true, true, true, true, true, true, true]
    });
    reaplicarFijos();
  };
  $("#bAddPerc").onclick = () => nuevoFijo("PERC");
  $("#bAddCarga").onclick = () => nuevoFijo("CARGA");
  $("#bAddTerna").onclick = () => nuevoFijo("TERNA");
  $("#bAddOtro").onclick = () => nuevoFijo("OTRO");
  const copiaFijos = l => l.map(f => Object.assign(clon(f), { id: uid() }));
  if ($("#bFijPropia"))
    $("#bFijPropia").onclick = () => {
      APP.reglas.fijos[U] = copiaFijos(APP.reglas.fijos[GENERAL]);
      APP.reglas.fijosPropios[U] = true;
      reaplicarFijos();
      toast(`Ahora estos puestos son solo de ${base}.`);
    };
  if ($("#bFijGeneral"))
    $("#bFijGeneral").onclick = async () => {
      if (
        (await dialogo(
          "Usar los mismos de las demás bases",
          `<p>${esc(nU)} vuelve a usar los mismos puestos fijos de las demás bases. Los que tenía solo para sí se borran.</p>`,
          [{ t: "Cancelar" }, { t: "Volver a la general", prim: true }]
        )) !== 1
      )
        return;
      delete APP.reglas.fijos[U];
      delete APP.reglas.fijosPropios[U];
      reaplicarFijos();
    };
  if ($("#bFijComoGeneral"))
    $("#bFijComoGeneral").onclick = async () => {
      if (
        (await dialogo(
          "Pasar estos puestos a las demás bases",
          `<p>Los puestos fijos de ${esc(nU)} pasan a todas las bases que no tienen los suyos.</p>`,
          [{ t: "Cancelar" }, { t: "Usar como general", prim: true }]
        )) !== 1
      )
        return;
      APP.reglas.fijos[GENERAL] = copiaFijos(APP.reglas.fijos[U]);
      delete APP.reglas.fijos[U];
      delete APP.reglas.fijosPropios[U];
      reaplicarFijos();
      toast(`Los puestos fijos de ${base} ahora los usan todas las bases que no tienen los suyos.`);
    };
}

// Tabla de esquemas: de dónde sale lo que pide cada vuelo, filtro por base, editar y quitar.
function bindTablaEsquemas(main, rc, reaplicar) {
  main.querySelectorAll('input[name="fuente"]').forEach(
    r =>
      (r.onchange = () => {
        rc.fuente = r.value;
        reaplicar();
      })
  );
  $("#selBase").onchange = e => {
    APP.filtroBase = e.target.value;
    render();
  };
  $("#tReglas").addEventListener("change", e => {
    const tr = e.target.closest("tr");
    const k = e.target.dataset.k;
    if (!tr || !k) return;
    rc.reglas[+tr.dataset.i][k] = ["base", "proyecto"].includes(k) ? SC.up(e.target.value) : SC.norm(e.target.value);
    reaplicar();
  });
  $("#tReglas").addEventListener("click", e => {
    const q = e.target.dataset.quitar;
    if (q !== undefined) {
      rc.reglas.splice(+q, 1);
      reaplicar();
    }
  });
}

// Agregar un esquema, la tabla de exclusiones y la lista de destinos nacionales.
function bindExclusiones(rc, base, fb, reaplicar) {
  $("#bAddR").onclick = () => {
    rc.reglas.push({ base: fb === "TODAS" ? base : fb, proyecto: "", destino: "TODOS", etdDesde: "", etdHasta: "", tramos: "" });
    reaplicar();
  };
  $("#tExcl").addEventListener("change", e => {
    const tr = e.target.closest("tr");
    const k = e.target.dataset.k;
    if (!tr || !k) return;
    rc.exclusiones[+tr.dataset.x][k] =
      k === "activa" ? e.target.checked : ["base", "proyecto"].includes(k) ? SC.up(e.target.value) : SC.norm(e.target.value);
    reaplicar();
  });
  $("#tExcl").addEventListener("click", e => {
    const q = e.target.dataset.quitarx;
    if (q !== undefined) {
      rc.exclusiones.splice(+q, 1);
      reaplicar();
      return;
    }
    const el = e.target.dataset.elegirx;
    if (el !== undefined) elegirDestinos(rc.exclusiones[+el], reaplicar);
  });
  $("#bAddX").onclick = () => {
    rc.exclusiones.push({ activa: true, base, proyecto: "", destinos: "", excepto: "", nota: "" });
    reaplicar();
  };
  $("#tNac").onchange = e => {
    rc.nacionales = e.target.value
      .split(/[,;\s]+/)
      .map(SC.up)
      .filter(Boolean);
    reaplicar();
  };
}

// Restablecer, exportar e importar las reglas.
function bindReglasArchivo(reaplicar) {
  $("#bResetR").onclick = async () => {
    const r = await dialogo(
      "Restablecer reglas",
      "<p>Los esquemas, los vuelos que no cuentan y los destinos nacionales vuelven a ser los de la macro. Lo que cambiaste se pierde. Los puestos fijos no se tocan.</p>",
      [{ t: "Cancelar" }, { t: "Restablecer", prim: true }]
    );
    if (r === 1) {
      Object.assign(APP.reglas, clon(SC.REGLAS_DEFECTO));
      reaplicar();
    } // solo esquemas, exclusiones, nacionales y fuente: personal, fijos y demás ajustes se conservan
  };
  $("#bExpR").onclick = () =>
    descargar(JSON.stringify({ tipo: "reglas-sorteo", reglas: APP.reglas }, null, 1), "REGLAS_SORTEO.json", "application/json");
  $("#bImpR").onclick = () => $("#fReglas").click();
}

// Dibuja la ficha de la base: resumen, índice y las nueve secciones.
function renderReglas(main) {
  const rc = APP.reglas,
    base = APP.rec.base;
  // U: base o grupo. Puestos fijos, reglas especiales y turnos son de U; esquemas, exclusiones y destinos, de la base.
  const U = unidad(),
    nU = nombreUnidad(U);
  const fb = APP.filtroBase ?? base;
  const usos = {};
  for (const l of Object.values(APP.rec.vuelos))
    for (const v of l) if (!v.excluido && v.reglaIdx >= 0) usos[v.reglaIdx] = (usos[v.reglaIdx] || 0) + 1;
  const bases = [...new Set(rc.reglas.map(r => SC.up(r.base)).concat(base))].sort();
  const est = APP.estReglas;
  const filasR = htmlFilasEsquemas(rc, fb, usos);
  const filasX = htmlFilasExclusiones(rc);
  const lf = fijosBase(U);
  const propia = usaPropios(U);
  const otrasGen = [...new Set((APP.claves || []).map(k => k.split("|")[0]))]
    .filter(b => b !== U && !usaPropios(b))
    .map(nombreUnidad);
  let { totPers, totHoras, filasF } = filasPuestosFijos(lf);
  main.innerHTML =
    `
  <div class="cab-dia"><h2>Ficha de ${esc(nU)}</h2>` +
    `<span class="sub">Aquí se ajusta cómo funciona ${U.includes("#") ? "este grupo" : "esta base"}. Arriba ves un resumen; haz clic en una tarjeta para ir a esa parte. Lo que cambies sirve para todos los meses.</span>
    <span class="guardar-reglas">` +
    `<span id="estReglas" class="est-reglas ${APP.reglasGuardadas ? "ok" : ""}">` +
    `${APP.reglasGuardadas ? "Guardado ✓ " + horaCorta(APP.reglasGuardadas) : "Cada cambio se guarda al salir del campo"}` +
    `</span>
    <button class="btn prim" id="bGuardarR" title="Guarda ahora todo lo de esta ficha">Guardar reglas</button>` +
    `</span></div>
  ${htmlResumenFicha(U)}
  <section class="ficha-sec" id="f-aero">
  <div class="arriba">
    <div class="panel"><h3>Aerolíneas de ${esc(base)} en este manning <span>${esc(nombreMes(APP.rec.mes))}` +
    `</span></h3>
      <table><thead><tr><th>Proyecto</th><th>Vuelos</th><th>Excluidos</th><th>Con esquema</th>` +
    `<th>Sin esquema (usa el manning)</th></tr></thead>
      <tbody>` +
    `${est
      .map(
        e =>
          `<tr><td>${esc(e.proyecto)}</td><td class="num">${e.vuelos}</td><td class="num">${e.excluidos}</td>` +
          `<td class="num">${e.conRegla}</td>
        <td class="num ${e.sinRegla ? "malo" : ""}">${e.sinRegla}</td></tr>`
      )
      .join("")}` +
    `</tbody></table></div>
    <div class="panel"><h3>¿De dónde sale cuántas personas lleva cada vuelo?</h3>
      <div style="padding:10px 12px">
        <label style="display:block;margin-bottom:6px">` +
    `<input type="radio" name="fuente" value="reglas" ${rc.fuente === "reglas" ? "checked" : ""}> De los esquemas de esta ficha (si una aerolínea no tiene esquema, se usa lo que trae el manning)</label>
        <label style="display:block">` +
    `<input type="radio" name="fuente" value="archivo" ${rc.fuente === "archivo" ? "checked" : ""}> De lo que trae el manning</label>
        <p class="sub" style="color:var(--suave);margin:10px 0 0">En la lista de vuelos de cada día, un * junto a las posiciones quiere decir que ese vuelo usa lo que trae el manning.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <button class="btn claro" id="bResetR">Volver a los esquemas de la macro</button>
          <button class="btn claro" id="bExpR">Guardar las reglas en un archivo</button>
          <button class="btn claro" id="bImpR">Cargar reglas desde un archivo</button>
        </div>` +
    `</div></div>
  </div>
  </section>
  <section class="ficha-sec" id="f-grp">
  ${htmlGrupos(base)}
  </section>
  <section class="ficha-sec" id="f-esq">
  <div class="panel" style="margin-bottom:14px"><h3>Esquemas <span>
      Ver: <select id="selBase">` +
    (`${["TODAS", ...bases].map(b => `<option ${b === fb ? "selected" : ""}>${b}</option>`).join("")}</select>` + `</span>`) +
    `</h3>
    <div class="desliza" style="max-height:none"><table class="t-reglas"><thead><tr><th>Base</th>` +
    `<th>Proyecto</th><th>Destino</th><th>ETD desde</th><th>ETD hasta</th>
      <th>Tramos (min antes del ETD : personas)</th><th>Qué significa</th><th>Vuelos del mes</th><th></th></tr>` +
    `</thead><tbody id="tReglas">${filasR}</tbody></table></div>
    <div style="padding:8px 12px">` +
    `<button class="btn claro" id="bAddR">Agregar regla</button>
      <button class="btn claro" id="bCompR" title="Compara cómo pinta cada esquema contra lo que trae el manning de la macro, vuelo por vuelo">Comparar con el manning</button>
      <span class="sub" style="color:var(--suave);margin-left:10px">Se escribe igual que en la macro. Ejemplo: 180-90:2|90-0:4 = 2 personas desde 3 h antes del cuadrito de la salida y 4 personas en la última 1 h 30, más el cuadrito de la salida. Con salida a las 13:08 se pinta de 10:00 a 13:00. La columna "Qué significa" lo dice en palabras.</span>` +
    `</div></div>
  </section>
  <section class="ficha-sec" id="f-esp">
  ${htmlEspeciales(U)}
  </section>
  <section class="ficha-sec" id="f-excl">
  <div class="arriba">
    <div class="panel"><h3>Destinos por aerolínea <span>qué vuelos de cada aerolínea cuenta esta base</span>` +
    `</h3>
      <p class="sub" style="padding:6px 12px 0">Por aerolínea: <b>No cuentan estos destinos</b> saca de la base los vuelos hacia esos destinos (vacío = todos los de la aerolínea). <b>Solo cuentan estos destinos</b> deja solo esos y saca los demás. "Excepto vuelos" siempre cuentan.</p>
      <div class="desliza">` +
    `<table><thead><tr><th>Activa</th><th>Base</th><th>Aerolínea</th><th>Cómo</th><th>Destinos</th>` +
    `<th>Excepto vuelos</th><th>Nota</th><th></th></tr></thead>
      <tbody id="tExcl">${filasX}</tbody></table></div>
      <datalist id="dlProyX">${proyectosBase()
        .map(p => `<option value="${esc(p)}">`)
        .join("")}</datalist>
      <div style="padding:8px 12px"><button class="btn claro" id="bAddX">Agregar aerolínea o destino</button>` +
    `</div></div>
    <div class="panel">` +
    `<h3>Destinos nacionales <span>los que no estén aquí cuentan como internacionales (ADZ va aparte)</span></h3>
      <div style="padding:10px 12px">` +
    `<textarea id="tNac" style="width:100%;min-height:110px;border:1px solid var(--linea);border-radius:4px;padding:6px">` +
    `${esc(rc.nacionales.join(", "))}</textarea></div></div>
  </div>
  </section>
  <section class="ficha-sec" id="f-fijos">
  <div class="panel" style="margin-bottom:14px"><h3>Puestos fijos de ${esc(nU)}: percnotas y carga <span>` +
    `${propia ? `solo para ${esc(nU)}` : "los mismos de las demás bases"}</span></h3>
    <div class="modo-fijos ${propia ? "propia" : ""}">` +
    `${
      propia
        ? `<b>Estos puestos son solo de ${esc(nU)}.</b> Lo que cambies aquí no afecta a otras bases.
         <button class="btn claro" id="bFijGeneral">Usar los mismos de las demás bases</button>
         <button class="btn claro" id="bFijComoGeneral">Pasar estos a las demás bases</button>`
        : `<b>${esc(nU)} usa los mismos puestos que otras bases.</b> Si los cambias aquí, cambian también para ${otrasGen.length ? esc(otrasGen.join(", ")) : "las demás"}.
         <button class="btn claro" id="bFijPropia">Tener puestos solo para ${esc(nU)}` + `</button>`
    }` +
    `</div>
    <div class="desliza" style="max-height:none"><table class="t-fijos"><thead><tr><th>Tipo</th>` +
    `<th>Texto en el sorteo</th><th>Aerolínea</th><th>Entrada</th><th>Salida</th><th>Personas</th>` +
    `<th>Días de la semana</th><th>Turno</th><th></th></tr></thead>
      <tbody id="tFijos">` +
    `${
      filasF ||
      `<tr><td colspan="9" style="color:var(--suave);padding:10px">Sin puestos fijos. Agrega las percnotas y la carga de ${esc(nU)}; quedan para todos los meses.</td>` +
        `</tr>`
    }` +
    `</tbody></table></div>
    <div style="padding:8px 12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">` +
    `<button class="btn claro" id="bAddPerc">Agregar percnota</button>` +
    `<button class="btn claro" id="bAddCarga">Agregar carga</button>` +
    `<button class="btn claro" id="bAddTerna">Agregar terna</button>` +
    `<button class="btn claro" id="bAddOtro" title="Un puesto fijo con el nombre que quieras; los vuelos se le ponen a mano">Agregar otro puesto fijo</button>
      <span class="sub" style="color:var(--suave)">` +
    `${lf.length ? `Este mes: ${totPers} turnos fijos, ${totHoras.toFixed(1)} h. ` : ""}Estos puestos aparecen solos todos los días que marques, con su horario. Cada puesto (percnota, carga o terna) recibe vuelos de la aerolínea que le escojas, o de todas. <b>La percnota, cuando sale su avión, recibe vuelos de cualquier aerolínea en el resto del turno.</b> En un día puntual del sorteo les puedes cambiar el horario o quitarlas.</span>` +
    `</div></div>
  </section>
  <section class="ficha-sec" id="f-pos">
  ${htmlPosiciones()}
  </section>
  <section class="ficha-sec" id="f-auto">
  ${htmlTurnosAuto(U)}
  </section>
  <section class="ficha-sec" id="f-cfg">
  ${htmlConfigGeneral()}
  </section>
  <section class="ficha-sec" id="f-pal">
  ${htmlPalabras()}
  </section>
  <section class="ficha-sec" id="f-col">
  ${htmlColores()}
  </section>
`;
  const reaplicar = () => {
    guardarReglas();
    aplicarReglas();
    guardar();
    render();
  };
  $("#bCompR").onclick = () => compararEsquemas(reaplicar);
  const reaplicarFijos = () => {
    guardarReglas();
    aplicarFijos();
    for (const d of diasDelMes()) sincronizarAnterior(d);
    APP.undo = [];
    guardar();
    render();
  };
  bindTurnosAuto(U);
  // Guardar: primero cierra el campo que se está editando (eso dispara su guardado) y luego guarda todo y lo confirma.
  // Se usa pointerdown porque al salir del campo la pantalla se redibuja y el clic ya no llegaría al botón.
  $("#bGuardarR").addEventListener("pointerdown", async ev => {
    ev.preventDefault();
    const act = document.activeElement;
    if (act && act !== document.body && act.blur) act.blur();
    const ok = await guardarReglas();
    toast(ok ? "Reglas guardadas en este equipo." : "No se pudieron guardar las reglas.");
  });
  bindPuestosFijos(base, U, nU, lf, reaplicarFijos);
  bindTablaEsquemas(main, rc, reaplicar);
  bindEspeciales(U, reaplicar);
  bindColores();
  bindConfigGeneral();
  bindPalabras();
  bindPosiciones();
  bindGrupos(base);
  bindExclusiones(rc, base, fb, reaplicar);
  bindReglasArchivo(reaplicar);
}

// Importa reglas desde un CONFIGURACION_VALIDADOR.json (por ejemplo, para pasarlas a otro computador).
// Por defecto solo trae las reglas (esquemas, puestos, turnos…): el personal, las restricciones, los modos de auditoría y los
// nombres decididos de este equipo se conservan. Si el archivo trae personal, se pregunta. Se puede deshacer.
const DEL_EQUIPO = ["personas", "restricciones", "aud", "aliasNombres", "misBases", "inicioHecho"];

// Carga las reglas exportadas de otro equipo, después de preguntar qué traer.
async function importarReglas(file) {
  let r;
  try {
    const j = JSON.parse(await file.text());
    r = j.reglas && j.reglas.reglas ? j.reglas : j;
    if (!Array.isArray(r.reglas)) throw new Error();
  } catch (e) {
    toast("El archivo no tiene reglas del validador.");
    return;
  }
  const nP = Object.values(r.personas || {}).reduce((n, l) => n + (l || []).length, 0);
  const q = await dialogo(
    "Importar reglas",
    `<p>Los esquemas y ajustes de <b>${esc(file.name)}` +
      `</b> reemplazan los de este equipo. Tu personal, sus restricciones y los modos de auditoría se conservan.</p>
    ${
      nP
        ? `<p>El archivo también trae <b>` +
          `${nP} personas</b>. Si las traes, las que ya tienes se actualizan y las nuevas se agregan; no se borra a nadie.</p>`
        : ""
    }` +
      `<p class="nota">Si no era lo que querías, usa Deshacer.</p>`,
    nP
      ? [{ t: "Cancelar" }, { t: "Reglas y personal" }, { t: "Solo las reglas", prim: true }]
      : [{ t: "Cancelar" }, { t: "Importar", prim: true }]
  );
  if (q < 1) return;
  const antes = clon(APP.reglas),
    conPersonal = nP && q === 1;
  APP.reglas = Object.assign(
    clon(APP.reglas),
    clon(SC.REGLAS_DEFECTO),
    Object.fromEntries(Object.entries(clon(r)).filter(([k]) => !DEL_EQUIPO.includes(k)))
  );
  if (!r.conteoA) migrarReglasA(APP.reglas); // archivo de reglas de antes del 30/11/2026
  if (conPersonal)
    for (const [U, l] of Object.entries(r.personas)) traerRestricciones(U, (r.restricciones || {})[U], traerPersonal(U, l));
  APP.undo.push({ reglas: antes, dia: APP.dia });
  guardarReglas();
  if (APP.rec) {
    aplicarReglas();
    aplicarFijos();
    for (const d of diasDelMes()) sincronizarAnterior(d);
    cacheVal = {};
    guardar();
  }
  render();
  toast(conPersonal ? "Reglas y personal importados." : "Reglas importadas. El personal quedó igual.");
}

// Revisión de esquemas: para cada esquema que usa este manning, cuántos vuelos se pintan igual que en el manning
// de la macro y, si no coinciden, qué esquema los dejaría iguales (el que más vuelos explica).
// Los vuelos que empiezan antes de las 00:00, los charter y los de reglas especiales no se cuentan.
async function compararEsquemas(reaplicar) {
  const rc = APP.reglas,
    filas = {};
  for (const [d, lista] of Object.entries(APP.rec.vuelos))
    for (const v of lista) {
      if (v.excluido || v.reglaIdx < 0 || v.especial || v.charter || v.etd === null || v.etd === undefined) continue;
      const tr = transitoDe(d, v);
      if (tr && tr.extra) continue;
      const mac = v.needArchivoManning || v.needArchivo;
      if (!mac || !mac.some(x => x > 0)) continue;
      const r = rc.reglas[v.reglaIdx],
        segs = SC.leerTramos(r.tramos).segs;
      if (!segs.length || SC.primeraFranja(v.etd, segs) < 0) continue;
      const f = (filas[v.reglaIdx] ||= { r, vuelos: 0, iguales: 0, sug: {}, distintos: [] });
      f.vuelos++;
      if (v.cambio ? false : v.need.every((x, s) => x === mac[s])) f.iguales++;
      else f.distintos.push(`${+d}/${+APP.rec.mes.slice(5)} ${v.codigo} ${v.etdTxt}`);
      const t = v.cambio ? null : SC.tramosDesdeNeed(v.etd, mac);
      if (t) f.sug[t] = (f.sug[t] || 0) + 1;
    }
  const lista = Object.entries(filas)
    .map(([i, f]) => {
      const [t, n] = Object.entries(f.sug).sort((a, b) => b[1] - a[1])[0] || [null, 0];
      return Object.assign(f, { i: +i, mejor: t, nMejor: n });
    })
    .sort((a, b) => (a.iguales === a.vuelos) - (b.iguales === b.vuelos) || a.r.proyecto.localeCompare(b.r.proyecto));
  if (!lista.length) {
    toast("Este manning no trae cuadritos de la macro para comparar, o ningún vuelo usa un esquema.");
    return;
  }
  const malos = lista.filter(f => f.iguales < f.vuelos && f.mejor && SC.norm(f.mejor) !== SC.norm(f.r.tramos));
  const html =
    `<p>Se pinta cada vuelo con el esquema de la ficha y se compara, cuadrito por cuadrito, con lo que trae el manning de la macro (${esc(nombreUnidad(APP.rec.clave))}, ${esc(nombreMes(APP.rec.mes))}). No se cuentan los vuelos con cambio de hora o cuadritos de tránsito, los charter, los de reglas especiales ni los que empiezan antes de las 00:00.</p>
    <div class="desliza" style="max-height:52vh">` +
    (`<table class="t-reglas"><thead><tr><th>Proyecto</th><th>Destino</th><th>Esquema de la ficha</th>` + `<th>Vuelos</th>`) +
    `<th>Iguales a la macro</th><th>Esquema que coincide con la macro</th><th></th></tr></thead>` +
    `<tbody>
    ${lista
      .map(f => {
        const ok = f.iguales === f.vuelos,
          distinto = f.mejor && SC.norm(f.mejor) !== SC.norm(f.r.tramos);
        return (
          `<tr><td>${esc(f.r.proyecto)}</td><td>` +
          `${esc(f.r.destino || "TODOS")}${f.r.etdDesde ? ` <small>${esc(f.r.etdDesde)}–${esc(f.r.etdHasta)}</small>` : ""}` +
          `</td><td class="num">${esc(f.r.tramos)}</td><td class="num">${f.vuelos}</td>
        <td class="num ${ok ? "tv-ok" : "tv-mal"}">${ok ? "✔ todos" : `${f.iguales} de ${f.vuelos}`}</td>
        <td>` +
          `${
            distinto
              ? `<b class="num">${esc(f.mejor)}</b> <small>(${f.nMejor} de ${f.vuelos} vuelos)</small><br><small>` +
                `${esc(SC.explicarTramos(f.mejor).texto)}</small>`
              : ok
                ? ""
                : `<small>El esquema está bien; en el manning ${f.distintos.length === 1 ? "este vuelo viene distinto" : "estos vuelos vienen distintos"}: ${esc(f.distintos.slice(0, 5).join(", "))}${f.distintos.length > 5 ? "…" : ""}` +
                  `</small>`
          }` +
          `</td>
        <td>${distinto ? `<button class="btn claro mini" data-usar="${f.i}">Usar</button>` : ""}</td></tr>`
        );
      })
      .join("")}` +
    `</tbody></table></div>`;
  const r = await dialogo("Comparar esquemas con el manning", html, [
    { t: "Cerrar" },
    ...(malos.length ? [{ t: `Usar los ${malos.length} sugeridos`, prim: true }] : [])
  ]);
  const usar = idx => {
    const f = lista.find(x => x.i === idx);
    if (f && f.mejor) rc.reglas[idx].tramos = f.mejor;
  };
  if (r === 1) {
    malos.forEach(f => usar(f.i));
    reaplicar();
    toast(`${malos.length} esquema(s) actualizados.`);
  } else if (APP.usarEsquema !== undefined) {
    usar(APP.usarEsquema);
    APP.usarEsquema = undefined;
    reaplicar();
    toast("Esquema actualizado.");
  }
}

document.addEventListener("click", e => {
  // botón "Usar" dentro del diálogo de comparar esquemas
  const b = e.target.closest("[data-usar]");
  if (!b) return;
  APP.usarEsquema = +b.dataset.usar;
  $("#dlg").close("");
});

// Lista de destinos de una aerolínea en el manning abierto (con cuántos vuelos tiene cada uno en el mes), para
// escoger con casillas los que cuentan o no cuentan en la base.
async function elegirDestinos(x, reaplicar) {
  if (!x.proyecto) {
    toast("Primero escribe la aerolínea.");
    return;
  }
  const cuenta = new Map(),
    pr = SC.up(x.proyecto).replace(/[\s\-_.]/g, "");
  for (const lista of Object.values(APP.rec.vuelos))
    for (const v of lista)
      if (
        SC.up(v.proyecto)
          .replace(/[\s\-_.]/g, "")
          .startsWith(pr) &&
        v.destino
      )
        cuenta.set(SC.up(v.destino), (cuenta.get(SC.up(v.destino)) || 0) + 1);
  const ya = String(x.destinos || "")
    .split(/[,;\s]+/)
    .map(SC.up)
    .filter(Boolean);
  for (const d of ya) if (!cuenta.has(d)) cuenta.set(d, 0);
  if (!cuenta.size) {
    toast(`No hay vuelos de ${x.proyecto} en el manning abierto.`);
    return;
  }
  const nac = new Set(APP.reglas.nacionales || []);
  const dests = [...cuenta.keys()].sort((a, b) => nac.has(b) - nac.has(a) || a.localeCompare(b));
  const html =
    `<p>${x.modo === "solo" ? "Marca los destinos que <b>sí cuentan</b> en la base; los demás de" : "Marca los destinos que <b>no cuentan</b> en la base de"} ${esc(x.proyecto)}.</p>
    <p class="sub">Entre paréntesis, los vuelos de ${esc(nombreMes(APP.rec.mes))} en el manning abierto. N = nacional.</p>
    <div class="dest-lista">` +
    `${dests
      .map(
        d =>
          `<label><input type="checkbox" value="${esc(d)}" ${ya.includes(d) ? "checked" : ""}> <b>${esc(d)}` +
          `</b> ${nac.has(d) ? "<small>N</small>" : ""} <small>(${cuenta.get(d)})</small></label>`
      )
      .join("")}` +
    `</div>`;
  const r = await dialogo(`Destinos de ${x.proyecto}`, html, [{ t: "Cancelar" }, { t: "Aceptar", prim: true }]);
  if (r !== 1) return;
  x.destinos = [...document.querySelectorAll("#dlgCuerpo .dest-lista input:checked")].map(c => c.value).join(", ");
  reaplicar();
}
