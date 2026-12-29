/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 13 · Importar, historial y respaldo
   ──────────────────────────────────────────────────────────────────────────
   Traer un sorteo ya hecho en Excel, congelar versiones (historial), la configuración general y el
   respaldo descargable.
   Usa:  Casi todo lo anterior.
   Deja: importarSorteo(), congelar(), respaldo().
   ══════════════════════════════════════════════════════════════════════════ */

/* ===================== IMPORTAR UN SORTEO DESDE EXCEL ===================== */
// Trae un sorteo hecho en Excel: lee cada hoja de día y convierte los textos en posiciones de vuelos.
async function importarSorteo(file) {
  if (!APP.rec) {
    toast("Primero carga el manning del mes.");
    return;
  }
  if (soloLectura()) {
    toast(APP.ver ? "Estás viendo el historial: es solo lectura." : AVISO_CONGELADA);
    return;
  }
  let wb;
  try {
    wb = await leerLibro(file);
  } catch (e) {
    toast("No pude abrir el archivo.");
    return;
  }
  const encontrados = {};
  for (const ws of wb.worksheets) {
    const nombre = ws.name.trim();
    if (!/^\d{1,2}$/.test(nombre)) continue;
    const d = nombre.padStart(2, "0");
    if (!APP.rec.vuelos[d]) continue;
    // ubicar la columna HORARIOS en la fila 1
    let hc = null;
    ws.getRow(1).eachCell((cel, c) => {
      if (SC.up(SC.valorCelda(cel.value)) === "HORARIOS") hc = c;
    });
    if (!hc) continue;
    // si la columna anterior a HORARIOS es NOMBRE (exportado con la programación), el estado va entre paréntesis al final
    const colNombre = SC.up(SC.valorCelda(ws.getRow(1).getCell(hc - 1).value) || "") === "NOMBRE";
    const filas = [];
    let vacias = 0;
    for (let r = 2; r <= ws.rowCount && vacias < 2; r++) {
      const row = ws.getRow(r);
      const txt = c => SC.norm(SC.valorCelda(row.getCell(c).value));
      const consec = txt(hc - 2),
        estado = colNombre ? (txt(hc - 1).match(/\(([^()]*)\)\s*$/) || [])[1] || "" : txt(hc - 1);
      let horario = row.getCell(hc).value;
      horario = horario instanceof Date || typeof horario === "number" ? SC.hhmm(SC.aMinutos(horario)) : txt(hc);
      const texto = {};
      for (let s = 0; s < NF; s++) {
        const t = txt(hc + 1 + s);
        if (t) texto[s] = t;
      }
      if (!consec && !estado && !horario && !Object.keys(texto).length) {
        vacias++;
        continue;
      }
      vacias = 0;
      filas.push(Object.assign(filaVacia(), { marca: SC.up(consec) === "ANTERIOR" ? "ANTERIOR" : "", estado, horario, texto }));
    }
    while (filas.length < cfg().filasPorDia) filas.push(filaVacia());
    encontrados[d] = filas;
  }
  const dias = Object.keys(encontrados).sort();
  if (!dias.length) {
    toast("El archivo no tiene hojas de día (01, 02…) con la columna HORARIOS.");
    return;
  }
  const r = await dialogo(
    "Importar sorteo",
    `<p>Se encontraron ${dias.length} día(s) en <b>${esc(file.name)}` +
      `</b>: ${dias.map(d => +d).join(", ")}.</p>
     <p class="nota">Lo que tienes en esos días se cambia por lo del Excel. Los vuelos que coincidan se ponen como vuelos del sorteo; lo demás queda como texto. Si no era lo que querías, usa Deshacer.</p>`,
    [{ t: "Cancelar" }, { t: "Importar", prim: true }]
  );
  if (r !== 1) return;
  APP.undo.push({
    todo: { charters: clon(APP.rec.charters || []), dias: clon(APP.rec.dias), dia: APP.dia },
    ajustes: clon(APP.rec.ajustes || {})
  });
  let piezasConv = 0;
  let copiasFijos = 0;
  for (const d of dias) {
    const usados = {};
    for (const f of encontrados[d]) {
      const x = fijoDeFilaImportada(f, d);
      if (!x) continue;
      const n = (usados[x.id] = (usados[x.id] ?? -1) + 1);
      if (n >= x.cantidad) continue;
      const et = (SC.up(x.etiqueta) || x.tipo).replace(/\s+/g, "");
      // la etiqueta se vuelve a pintar sola
      for (const [sk, t] of Object.entries(f.texto)) if (SC.up(t).replace(/\s+/g, "") === et) delete f.texto[sk];
      f.fijo = {
        clave: `${x.id}#${n}`,
        id: x.id,
        tipo: x.tipo,
        etiqueta: SC.up(x.etiqueta) || x.tipo,
        cubre: SC.up(x.cubre || "")
      };
      if (SC.up(f.horario).replace(/\s+/g, "") !== horarioFijo(x).replace(/\s+/g, "")) f.fijo.horarioDia = f.horario;
      copiasFijos++;
    }
    APP.rec.dias[d] = { filas: encontrados[d] };
    piezasConv += SC.convertirTextoEnPiezas(vuelosDia(d), APP.rec.dias[d], esPosDe);
  }
  aplicarFijos();
  for (const d of diasDelMes()) sincronizarAnterior(d);
  cacheVal = {};
  guardar(true);
  render();
  toast(
    `Importados ${dias.length} día(s); ${piezasConv} vuelos reconocidos${copiasFijos ? `; ${copiasFijos} filas reconocidas como puestos fijos` : ""}.`
  );
}

/* ============================== HISTORIAL ============================== */
// Guarda en el historial una foto del sorteo de hoy.
async function congelar() {
  if (!APP.rec) return;
  const r = await dialogo(
    "Guardar copia en el historial",
    `<p>Se guarda una foto del sorteo tal como está ahora. Esa foto no cambia aunque sigas trabajando, y sirve para comparar después.</p>
     <label for="notaH">Nota (opcional)</label>` +
      `<input type="text" id="notaH" placeholder="Ej. versión enviada al Drive el lunes">`,
    [{ t: "Cancelar" }, { t: "Guardar copia", prim: true }]
  );
  if (r !== 1) return;
  APP.rec.hist.push({
    id: uid(),
    fecha: new Date().toISOString(),
    nota: SC.norm(document.getElementById("notaH").value),
    dias: clon(APP.rec.dias)
  });
  await guardar(true);
  toast("Copia guardada en el historial.");
}

// Lista las copias del historial para verlas, compararlas con la proyección o eliminarlas.
async function verHistorial() {
  if (!APP.rec) return;
  const h = [...APP.rec.hist].reverse();
  const html = h.length
    ? `<ul class="lista-h">` +
      `${h
        .map(
          x =>
            `<li><span><b>${esc(x.nota || "Sin nota")}</b><br><small>${esc(fechaHora(x.fecha))}</small></span>
      <span>` +
            `<button type="button" class="btn claro" data-ver="${x.id}">Ver</button> <button type="button" class="btn claro" data-cmp="${x.id}">Comparar</button>
      <button type="button" class="btn claro" data-del="${x.id}">Eliminar</button>` +
            `</span></li>`
        )
        .join("")}` +
      `</ul>`
    : `<p>Todavía no hay copias. Usa "Guardar copia en el historial" cada vez que envíes el sorteo, para poder comparar después.</p>`;
  const p = dialogo("Historial", html, [{ t: "Cerrar" }]);
  $("#dlgCuerpo").onclick = async e => {
    const b = e.target.closest("button");
    if (!b) return;
    const id = b.dataset.ver || b.dataset.cmp || b.dataset.del;
    const x = APP.rec.hist.find(y => y.id === id);
    if (b.dataset.ver) {
      APP.ver = x;
      $("#dlg").close();
      APP.dia = "RES";
      render();
    }
    if (b.dataset.cmp) {
      APP.comparar = x;
      APP.ver = null;
      $("#dlg").close();
      APP.dia = "RES";
      render();
    }
    if (b.dataset.del) {
      APP.rec.hist = APP.rec.hist.filter(y => y.id !== id);
      await guardar(true);
      $("#dlg").close();
      verHistorial();
    }
  };
  await p;
}

/* ============================== RESPALDO ============================== */
// Descarga la copia de seguridad del mes.
function respaldo() {
  if (!APP.rec) return;
  descargar(jsonRespaldo(APP.rec), `RESPALDO_SORTEO_${sufijoUnidad()}_${APP.rec.mes}.json`, "application/json");
}

// Carga un respaldo .json de proyección (reemplaza la del mismo mes y base después de confirmar).
async function restaurar(file) {
  let rec;
  try {
    rec = JSON.parse(await file.text());
  } catch (e) {
    toast("El respaldo no es un archivo válido.");
    return;
  }
  if (!rec.clave || !rec.vuelos) {
    toast("El archivo no es un respaldo del validador.");
    return;
  }
  const previo = await DB.get(rec.clave);
  if (previo) {
    const r = await dialogo(
      "Restaurar respaldo",
      `<p>Ya hay una proyección de <b>${esc(rec.clave.replace("|", " · "))}` +
        `</b> en este equipo (actualizada ${esc(fechaHora(previo.actualizado))}). El respaldo la reemplaza${previo.congelada ? ", aunque está congelada" : ""}. Si no era lo que querías, usa Deshacer.</p>`,
      [{ t: "Cancelar" }, { t: "Reemplazar", prim: true }]
    );
    if (r !== 1) return;
  }
  const eq = rec.equipo;
  delete rec.equipo; // personal y restricciones (capítulo 43)
  const U = unidad(rec);
  if (eq) {
    const mapa = traerPersonal(U, eq.personas);
    cambiarPids(rec, mapa);
    traerRestricciones(U, eq.restricciones, mapa);
    await guardarReglas();
  }
  const sin = Object.entries((rec.prog || {}).celdas || {}).filter(
    ([id, c]) => Object.keys(c || {}).length && !personas(U).some(p => p.id === id)
  ).length;
  await DB.put(rec);
  abrirRegistro(rec);
  if (previo) APP.undo.push({ rec: previo });
  render();
  if (sin)
    await dialogo(
      "Falta el personal",
      `<p>El respaldo trae la programación de <b>` +
        `${sin} persona(s)</b> que no están en este equipo. Es de una versión anterior, que no guardaba el personal.</p>` +
        `<p>En el otro equipo, haz un respaldo nuevo con esta versión y restáuralo aquí.</p>`,
      [{ t: "Entendido", prim: true }]
    );
  else toast("Respaldo restaurado.");
}
