/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 32 · Proyección congelada
   ──────────────────────────────────────────────────────────────────────────
   Cuando el sorteo y la programación del mes se copian a la carpeta compartida con la base, la proyección
   se congela: desde ahí lo que hace la operación vive en la copia de la base (capítulo 33) y la proyección
   queda como estaba para poder comparar.
   - Congelada no se edita a mano: ni el sorteo, ni el plan de turnos, ni la programación.
   - Las novedades y los tránsitos sí se siguen aplicando (van en la proyección y en la operación).
   - Se puede congelar "como está ahora" o desde una copia del historial (por ejemplo, la del día en que se
     compartió el libro). Antes de reemplazar con la copia se guarda lo actual en el historial.
   - Descongelar existe para corregir algo de la proyección; pide confirmación.
   Usa:  historial (13), rehacerVuelos (18), autoHorarios (19), guardar (4).
   Deja: proyeccionCongelada, soloHistorial, htmlCongelar, bindCongelar, congelarProyeccion, descongelarProyeccion.
   ══════════════════════════════════════════════════════════════════════════ */

const proyeccionCongelada = () => !!(APP.rec && APP.rec.congelada);
// Solo el historial bloquea novedades y tránsitos; la proyección congelada no.
const soloHistorial = () => !!APP.ver;
const AVISO_CONGELADA =
  "La proyección está congelada: lo de la operación se cambia en el Excel de la base. Para corregir la proyección, descongélala.";

// Franja con el estado y el botón (va en la cabecera del día y de la programación).
function htmlCongelar() {
  if (!APP.rec || APP.ver) return "";
  const c = APP.rec.congelada;
  if (!c) return ""; // el botón va en el encabezado (htmlBarraOper)
  return (
    `<div class="congelar-b on"><span class="cg-chip">` +
    `<svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">` +
    `<rect x="3" y="7" width="10" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/>` +
    `<path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>
    Proyección congelada el ${esc(fechaHora(c.fecha))}${c.origen ? ` · desde la copia "${esc(c.origen)}"` : ""}` +
    `</span>
    <span class="sub">solo cambia con novedades y tránsitos</span>` +
    `<button class="btn claro" id="bDescongelar">Descongelar</button></div>`
  );
}

// Botones de congelar y descongelar.
function bindCongelar() {
  const a = $("#bCongelar");
  if (a) a.onclick = congelarProyeccion;
  const b = $("#bDescongelar");
  if (b) b.onclick = descongelarProyeccion;
}

// Congela la proyección como está ahora o como estaba en una copia del historial.
async function congelarProyeccion() {
  if (!APP.rec || APP.ver) return;
  const hist = [...(APP.rec.hist || [])].reverse();
  const r = await dialogo(
    "Congelar la proyección",
    `<p>La proyección de ${esc(nombreUnidad(APP.rec.clave))} · ${esc(nombreMes(APP.rec.mes))} queda fija: el sorteo, el plan de turnos y la programación ya no se cambian a mano. Las novedades y los tránsitos sí se siguen aplicando.</p>
     <p>Lo que haga la operación se lee de la copia que la base edita en la carpeta compartida.</p>
     <label class="fila-f">` +
      `<input type="radio" name="cgDe" value="" checked> Congelar como está ahora</label>
     ${hist
       .map(
         h =>
           `<label class="fila-f"><input type="radio" name="cgDe" value="${esc(h.id)}"> Desde la copia del historial <b>` +
           `${esc(h.nota || "sin nota")}</b> <span class="sub">${esc(fechaHora(h.fecha))}</span></label>`
       )
       .join("")}
     ${hist.length ? `<p class="nota">Desde una copia: el sorteo vuelve a como estaba en esa copia y se le aplican las novedades y tránsitos de hoy. Lo de ahora queda guardado en el historial como "Antes de congelar". La programación queda como está ahora (el historial solo guarda el sorteo).</p>` : ""}`,
    [{ t: "Cancelar" }, { t: "Congelar", prim: true }]
  );
  if (r !== 1) return;
  const id = (document.querySelector('[name="cgDe"]:checked') || {}).value || "";
  const rec = APP.rec,
    copia = id ? rec.hist.find(h => h.id === id) : null;
  if (copia) {
    rec.hist.push({ id: uid(), fecha: new Date().toISOString(), nota: "Antes de congelar", dias: clon(rec.dias) });
    rec.dias = clon(copia.dias);
    prepararRegistro(rec);
    rehacerVuelos();
    for (const d of diasDelMes()) autoHorarios(d, diaDe(d, rec.dias));
  }
  rec.congelada = { fecha: new Date().toISOString(), origen: copia ? copia.nota || fechaHora(copia.fecha) : "" };
  APP.undo = [];
  cacheVal = {};
  await guardar(true);
  render();
  toast("Proyección congelada. Lo de la operación se cambia en el Excel de la base.");
}

// Quita el congelado, después de confirmar.
async function descongelarProyeccion() {
  if (!proyeccionCongelada()) return;
  const r = await dialogo(
    "Descongelar la proyección",
    `<p>Podrás volver a cambiar a mano el sorteo y la programación. Ojo: lo que cambies ya no estará en la copia que tiene la base, y la comparación lo mostrará como diferencia.</p>`,
    [{ t: "Cancelar" }, { t: "Descongelar", prim: true }]
  );
  if (r !== 1) return;
  delete APP.rec.congelada;
  await guardar(true);
  render();
}
