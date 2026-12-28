/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 16 · Vuelos charter
   ──────────────────────────────────────────────────────────────────────────
   Vuelos que no vienen en el manning y se agregan a mano, con su esquema.
   Usa:  aplicarReglas (2).
   Deja: rec.charters.
   ══════════════════════════════════════════════════════════════════════════ */

/* ===================== VUELOS CHARTER =====================
   Vuelos que no vienen en el manning. Se guardan en la proyección (rec.charters) y sobreviven a
   recargar el manning. Cada charter trae su propio esquema (tramos), que se propone desde Reglas
   pero se puede cambiar solo para ese vuelo, y, si tiene percnota, los turnos escritos a mano día
   por día; esos turnos se pintan como percnotas de la aerolínea del charter (ver aplicarFijos).
   Forma guardada: { id, dia: "05", vuelo, proyecto, destino, etd: "HH:MM", tramos, percnotas: [{ dia, horario }] } */

// Mete los charter en rec.vuelos como vuelos normales (marcados charter:true). Es idempotente:
// primero quita los charter que ya estaban y luego vuelve a poner los de rec.charters.
function aplicarCharters(rec) {
  rec.charters ||= [];
  if (!rec.conteoA) {
    for (const c of rec.charters) c.tramos = SC.migrarTramos(c.tramos);
    rec.conteoA = true;
  } // esquemas de antes del 30/11/2026
  for (const d of Object.keys(rec.vuelos)) rec.vuelos[d] = rec.vuelos[d].filter(v => !v.charter);
  for (const c of rec.charters) {
    if (!rec.vuelos[c.dia]) continue; // día fuera del mes del manning
    const etd = SC.aMinutos(c.etd);
    const { num, codigo } = SC.codigoVuelo(c.vuelo, c.proyecto, rec.cfg || SC.CONFIG_DEFECTO);
    rec.vuelos[c.dia].push({
      id: `${c.dia}|CH|${SC.up(c.vuelo)}|${SC.hhmm(etd)}`,
      fecha: `${rec.mes}-${c.dia}`,
      vuelo: c.vuelo,
      num,
      codigo,
      proyecto: SC.up(c.proyecto),
      etd,
      etdTxt: SC.hhmm(etd),
      origen: rec.base,
      destino: SC.up(c.destino),
      need: new Array(SC.NF).fill(0),
      charter: true,
      charterId: c.id,
      tramos: c.tramos
    });
  }
}

// Recalcula todo lo que depende de los charter después de crear, cambiar o borrar uno.
function reaplicarCharters() {
  aplicarCharters(APP.rec);
  aplicarReglas();
  aplicarFijos();
  for (const d of diasDelMes()) sincronizarAnterior(d);
  cacheVal = {};
  guardar();
  render();
}

// Franjas de los charter del día, para el encabezado de la vista del día
function htmlChartersDia(d) {
  const cs = (APP.rec.charters || []).filter(c => c.dia === d);
  const conPerc = (APP.rec.charters || []).filter(c => c.dia !== d && (c.percnotas || []).some(p => p.dia === d));
  if (!cs.length && !conPerc.length) return "";
  const item = c =>
    `<a href="#" data-charter="${esc(c.id)}" title="Clic para editar o quitar">` +
    `${esc(SC.up(c.vuelo))} ${esc(SC.up(c.proyecto))} ${esc(c.etd)}${(c.percnotas || []).length ? ` · ${c.percnotas.length} turno(s) de percnota` : ""}` +
    `</a>`;
  return (
    `<div class="charters-dia">` +
    `<b>Charter:</b> ${cs.map(item).join(" · ")}${conPerc.length ? `${cs.length ? " · " : ""}<span class="sub">percnota de ${conPerc.map(item).join(", ")}</span>` : ""}` +
    `</div>`
  );
}

// Formulario para crear (cid = null) o editar un charter
async function editarCharter(cid, d) {
  if (soloLectura()) return;
  const viejo = cid ? APP.rec.charters.find(c => c.id === cid) : null;
  const c = viejo ? clon(viejo) : { id: uid(), dia: d, vuelo: "", proyecto: "", destino: "", etd: "", tramos: "", percnotas: [] };
  const dias = diasDelMes();
  const filaPerc = (p, i) =>
    `<tr data-i="${i}"><td><select data-k="dia">` +
    `${dias.map(x => `<option value="${x}" ${x === p.dia ? "selected" : ""}>${diaSemana(APP.rec.mes, x)} ${+x}</option>`).join("")}` +
    `</select></td>
    <td><input data-k="horario" value="${esc(p.horario)}" placeholder="18:00 A 06:00" size="16"></td><td>` +
    `<button class="btn claro" data-quitarp="${i}" title="Quitar este turno">×</button></td></tr>`;
  const html =
    `<div class="form-ch">
    <label>Día <select id="chDia">` +
    `${dias.map(x => `<option value="${x}" ${x === c.dia ? "selected" : ""}>${diaSemana(APP.rec.mes, x)} ${+x}</option>`).join("")}` +
    `</select></label>
    <label>Vuelo <input id="chVuelo" value="${esc(c.vuelo)}" placeholder="CM9999" size="10">` +
    `</label>
    <label>Aerolínea <input id="chProy" value="${esc(c.proyecto)}" placeholder="Escríbela, aunque sea nueva" size="22" autocomplete="off">` +
    `</label>
    <label>Destino <input id="chDest" value="${esc(c.destino)}" placeholder="PTY" size="6"></label>
    <label>ETD <input id="chEtd" value="${esc(c.etd)}" placeholder="HH:MM" size="6" inputmode="numeric">` +
    `</label>
    <label class="ancho">Esquema del vuelo (minutos antes del ETD : personas) <input id="chTramos" value="${esc(c.tramos)}" placeholder="195-0:4" size="30">
      <small id="chExp" class="nota">` +
    `</small></label>
    <label class="ancho">` +
    `<input type="checkbox" id="chPerc" ${c.percnotas.length ? "checked" : ""}> Tiene percnota (escribe cada turno; se pinta como percnota de esta aerolínea en esos días)</label>
    <div id="chPercBox" ${c.percnotas.length ? "" : "hidden"} class="ancho">` +
    `<table class="tabla-mini"><tr><th>Día</th><th>Horario del turno</th><th></th></tr><tbody id="chPercT">` +
    `${c.percnotas.map(filaPerc).join("")}</tbody></table>
      <button class="btn claro" id="chAddP">+ Turno de percnota</button>` +
    `</div>
    <p class="nota ancho">Escribe la aerolínea aunque no esté en el manning. Si ya tiene esquema en ${esc(APP.rec.base)}, aparece solo; si este vuelo lleva otra cantidad de personas, cámbialo aquí. Escribe el vuelo con sus letras (por ejemplo XY1234).</p>` +
    `</div>`;
  const botones = viejo
    ? [{ t: "Cancelar" }, { t: "Quitar charter" }, { t: "Guardar", prim: true }]
    : [{ t: "Cancelar" }, { t: "Agregar", prim: true }];
  const p = dialogo(viejo ? `Vuelo charter ${SC.up(viejo.vuelo)}` : "Agregar vuelo charter", html, botones);
  // dentro del diálogo: propuesta de esquema, explicación y tabla de percnotas
  const leer = () => {
    c.dia = $("#chDia").value;
    c.vuelo = SC.norm($("#chVuelo").value).toUpperCase();
    c.proyecto = SC.up($("#chProy").value);
    c.destino = SC.up($("#chDest").value);
    const m = SC.aMinutos($("#chEtd").value.replace(/^(\d{1,2})(\d{2})$/, "$1:$2"));
    c.etd = m === null ? SC.norm($("#chEtd").value) : SC.hhmm(m);
    c.tramos = SC.norm($("#chTramos").value);
    c.percnotas = $("#chPerc").checked
      ? [...document.querySelectorAll("#chPercT tr")].map(tr => ({
          dia: tr.querySelector('[data-k="dia"]').value,
          horario: SC.norm(tr.querySelector('[data-k="horario"]').value).toUpperCase()
        }))
      : [];
  };
  const explicar = () => {
    const t = SC.norm($("#chTramos").value);
    const e = t ? SC.explicarTramos(t) : { texto: "Sin esquema: el vuelo no pedirá posiciones." };
    $("#chExp").textContent = e.texto;
    $("#chExp").className = e.ok === false ? "malo" : "nota";
  };
  const proponer = () => {
    if (SC.norm($("#chTramos").value) && $("#chTramos").dataset.tocado) return;
    const m = SC.aMinutos($("#chEtd").value);
    const r = SC.norm($("#chProy").value)
      ? SC.buscarRegla({ proyecto: $("#chProy").value, destino: $("#chDest").value, etd: m ?? 0 }, APP.rec.base, APP.reglas)
      : null;
    if (r) {
      $("#chTramos").value = r.tramos;
      explicar();
    } else if (SC.norm($("#chProy").value)) {
      $("#chTramos").value = "";
      $("#chExp").textContent =
        `${SC.up($("#chProy").value)} no tiene esquema en la Ficha de ${APP.rec.base}: escríbelo aquí (por ejemplo 195-0:4 = 4 personas desde 3 h 15 antes).`;
      $("#chExp").className = "aviso-am";
    }
  };
  ["#chProy", "#chDest", "#chEtd"].forEach(s => $(s).addEventListener("change", proponer));
  $("#chTramos").addEventListener("input", () => {
    $("#chTramos").dataset.tocado = "1";
    explicar();
  });
  if (c.tramos) $("#chTramos").dataset.tocado = "1";
  explicar();
  $("#chPerc").onchange = e => {
    $("#chPercBox").hidden = !e.target.checked;
    if (e.target.checked && !document.querySelector("#chPercT tr")) $("#chAddP").click();
  };
  $("#chAddP").onclick = ev => {
    ev.preventDefault();
    leer();
    const ult = c.percnotas[c.percnotas.length - 1];
    c.percnotas.push({ dia: ult ? dias[dias.indexOf(ult.dia) + 1] || ult.dia : c.dia, horario: "" });
    $("#chPercT").innerHTML = c.percnotas.map(filaPerc).join("");
  };
  $("#chPercT").onclick = ev => {
    const q = ev.target.dataset.quitarp;
    if (q === undefined) return;
    ev.preventDefault();
    leer();
    c.percnotas.splice(+q, 1);
    $("#chPercT").innerHTML = c.percnotas.map(filaPerc).join("");
  };
  // el diálogo se cierra al pulsar un botón: se leen los campos antes de que desaparezcan
  $("#dlgPie").addEventListener("click", leer, { capture: true, once: true });
  const r = await p;
  const accion = viejo ? (r === 2 ? "guardar" : r === 1 ? "quitar" : null) : r === 1 ? "guardar" : null;
  if (!accion) return;
  if (accion === "guardar") {
    const fallas = [];
    if (!c.vuelo) fallas.push("falta el número de vuelo");
    if (!c.proyecto) fallas.push("falta la aerolínea");
    if (SC.aMinutos(c.etd) === null) fallas.push("el ETD no es una hora HH:MM");
    if (c.tramos && SC.leerTramos(c.tramos).error) fallas.push(`el esquema no se entiende (${SC.leerTramos(c.tramos).error})`);
    c.percnotas.forEach((x, i) => {
      if (!SC.leerHorario(x.horario, false, cfg()).valido)
        fallas.push(`el turno de percnota ${i + 1} no tiene un horario válido`);
    });
    if (fallas.length) {
      toast(`No se guardó el charter: ${fallas.join("; ")}.`);
      return;
    }
  }
  APP.undo.push({
    todo: { charters: clon(APP.rec.charters || []), dias: clon(APP.rec.dias), dia: APP.dia },
    ajustes: clon(APP.rec.ajustes || {})
  });
  if (APP.undo.length > 60) APP.undo.shift();
  if (accion === "quitar") APP.rec.charters = APP.rec.charters.filter(x => x.id !== c.id);
  else if (viejo) Object.assign(viejo, c);
  else APP.rec.charters.push(c);
  reaplicarCharters();
  toast(
    accion === "quitar"
      ? `Charter ${c.vuelo} quitado.`
      : `Charter ${c.vuelo} ${viejo ? "actualizado" : "agregado"}${c.percnotas.length ? ` con ${c.percnotas.length} turno(s) de percnota` : ""}. Sus posiciones quedan por asignar.`
  );
}
