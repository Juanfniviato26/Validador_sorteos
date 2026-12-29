/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 23 · Filtros, copiar y pegar en la Programación
   ──────────────────────────────────────────────────────────────────────────
   Lo que hace que la plantilla se trabaje como una hoja de Excel:
   - Selección de un rectángulo: clic en una celda y Mayús + clic en otra (varios días y varias personas).
   - Filtro por día (▾ en el encabezado): deja ver solo las personas que ese día tienen lo que marques
     (vacías, D, un turno, una novedad…). Varios días filtrados se combinan. No cambia datos y no se guarda.
   - Copiar, cortar y pegar (Ctrl+C, Ctrl+X, Ctrl+V) como texto separado por tabulaciones, igual que Excel:
     se puede copiar de la herramienta a un Excel y de un Excel a la herramienta. Supr vacía la selección.
   - Turnos borrados del sorteo: limpiar de una vez todas las celdas de un día (o del mes) que quedaron con un
     turno que ya no existe.
   Usa:  Programación (capítulo 14).
   Deja: selPids(), selCeldas(), pasaFiltros(), abrirFiltro(), copiarSel(), pegarTexto(), limpiarRotos(),
         celdasRotas(), PORTAPAPELES.
   ══════════════════════════════════════════════════════════════════════════ */

/* ---------------- selección en rectángulo ---------------- */
// Personas de la selección, en el orden en que se ven (respeta los filtros).
function selPids() {
  const sl = APP.progSel;
  if (!sl) return [];
  if (!sl.pidHasta || sl.pidHasta === sl.pid) return [sl.pid];
  const orden = APP.progOrden || activas().map(p => p.id);
  const a = orden.indexOf(sl.pid),
    b = orden.indexOf(sl.pidHasta);
  if (a < 0 || b < 0) return [sl.pid];
  return orden.slice(Math.min(a, b), Math.max(a, b) + 1);
}

// Todas las celdas seleccionadas: [[pid, iso], …], fila por fila.
function selCeldas() {
  const isos = seleccionadas();
  return selPids().flatMap(pid => isos.map(iso => [pid, iso]));
}

/* ---------------- filtros por día ---------------- */
// Lo que el filtro muestra de una celda (como el valor de una celda de Excel)
function valorFiltro(inf) {
  if (inf.tipo === "vacio") return "(Vacías)";
  if (inf.tipo === "roto") return "(Turno borrado)";
  return inf.texto || "(Vacías)";
}

// ¿La persona pasa los filtros de todos los días filtrados? (sin contar el día `salvo`)
// Nombre sin tildes ni mayúsculas, para buscar personas ("jose" encuentra "JOSÉ").
const sinTildes = s =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();

// ¿La persona cumple el buscador y los filtros por día? "salvo": el día que no se mira, para armar su propio filtro.
function pasaFiltros(p, celdas, salvo) {
  const q = sinTildes(APP.progBuscar || "").trim();
  // buscador por nombre
  if (q && !q.split(/\s+/).every(t => sinTildes(`${p.nombre} ${p.cedula || ""} ${p.posicion || ""}`).includes(t))) return false;
  const fil = APP.progFiltros || {};
  for (const [iso, valores] of Object.entries(fil)) {
    if (iso === salvo) continue;
    const x = celdas[`${p.id}|${iso}`];
    if (!x) continue;
    if (!valores.includes(valorFiltro(x.inf))) return false;
  }
  return true;
}

// Orden de la lista del filtro: vacías, D, turnos por hora de entrada, y lo demás en orden alfabético.
function ordenFiltro(a, b) {
  const rango = v => (v === "(Vacías)" ? 0 : v === "(Turno borrado)" ? 1 : v === "D" ? 2 : tiempos(v) ? 3 : 4);
  const ra = rango(a),
    rb = rango(b);
  if (ra !== rb) return ra - rb;
  if (ra === 3) return tiempos(a).ini - tiempos(b).ini || a.localeCompare(b);
  return a.localeCompare(b);
}

// Menú del filtro de un día, debajo de su encabezado (como el autofiltro de Excel).
function abrirFiltro(iso, boton) {
  document.querySelectorAll(".menu-fil,.menu-p").forEach(x => x.remove());
  const V = validarProg();
  const cuenta = new Map();
  for (const p of V.ps)
    if (pasaFiltros(p, V.celdas, iso)) {
      const v = valorFiltro(V.celdas[`${p.id}|${iso}`].inf);
      cuenta.set(v, (cuenta.get(v) || 0) + 1);
    }
  const actual = (APP.progFiltros || {})[iso];
  const valores = [...cuenta.keys()].sort(ordenFiltro);
  const [, m, d] = iso.split("-");
  const menu = document.createElement("div");
  menu.className = "menu-fil";
  menu.innerHTML =
    `<h4>Filtrar ${DSEM_L[dowISO(iso)].toLowerCase()} ${+d}/${+m}</h4>
    <input type="search" placeholder="Buscar" id="mfBusca">
    <div class="mf-lista"><label class="mf-todo">` +
    `<input type="checkbox" id="mfTodo"> (Seleccionar todo)</label>
      ${valores
        .map(
          v =>
            `<label data-v="${esc(SC.up(v))}">` +
            `<input type="checkbox" value="${esc(v)}" ${!actual || actual.includes(v) ? "checked" : ""}> ${esc(v)}<small>` +
            `${cuenta.get(v)}</small></label>`
        )
        .join("")}` +
    `</div>
    ${actual ? `<a href="#" class="mf-quitar" id="mfQuitar">Quitar el filtro de este día</a>` : ""}
    <div class="mf-pie"><button class="btn claro" id="mfCancelar">Cancelar</button>` +
    `<button class="btn prim" id="mfAceptar">Aceptar</button></div>`;
  document.body.appendChild(menu);
  const r = boton.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(r.left - 200, innerWidth - menu.offsetWidth - 8)) + "px";
  menu.style.top = Math.min(r.bottom + 4, innerHeight - menu.offsetHeight - 8) + "px";
  const cajas = () => [...menu.querySelectorAll(".mf-lista label[data-v] input")];
  const visibles = () => cajas().filter(c => !c.closest("label").hidden);
  const todo = menu.querySelector("#mfTodo");
  const pintarTodo = () => {
    const v = visibles();
    todo.checked = v.length > 0 && v.every(c => c.checked);
    todo.indeterminate = !todo.checked && v.some(c => c.checked);
  };
  pintarTodo();
  todo.onchange = () => {
    visibles().forEach(c => {
      c.checked = todo.checked;
    });
  };
  menu.querySelector(".mf-lista").addEventListener("change", e => {
    if (e.target !== todo) pintarTodo();
  });
  const busca = menu.querySelector("#mfBusca");
  busca.oninput = () => {
    // como en Excel: al buscar, quedan marcadas solo las que coinciden
    const q = SC.up(busca.value.trim());
    cajas().forEach(c => {
      const l = c.closest("label");
      l.hidden = !!q && !l.dataset.v.includes(q);
      c.checked = !l.hidden;
    });
    pintarTodo();
  };
  busca.focus();
  const cerrar = () => {
    menu.remove();
    document.removeEventListener("pointerdown", fuera);
  };
  const fuera = ev => {
    if (!menu.contains(ev.target)) cerrar();
  };
  setTimeout(() => document.addEventListener("pointerdown", fuera), 0);
  menu.querySelector("#mfCancelar").onclick = cerrar;
  const q = menu.querySelector("#mfQuitar");
  if (q)
    q.onclick = e => {
      e.preventDefault();
      cerrar();
      delete APP.progFiltros[iso];
      render();
    };
  menu.querySelector("#mfAceptar").onclick = () => {
    const marcadas = visibles()
      .filter(c => c.checked)
      .map(c => c.value);
    cerrar();
    APP.progFiltros ||= {};
    if (!marcadas.length) {
      toast("Marca al menos un valor para filtrar.");
      return;
    }
    if (marcadas.length === valores.length) delete APP.progFiltros[iso];
    else APP.progFiltros[iso] = marcadas;
    render();
  };
  menu.addEventListener("keydown", e => {
    if (e.key === "Enter") menu.querySelector("#mfAceptar").click();
    if (e.key === "Escape") cerrar();
  });
}

/* ---------------- turnos borrados del sorteo ---------------- */
// Personas que en ese día tienen un turno que ya no está en el sorteo
const celdasRotas = iso =>
  activas()
    .filter(p => infoCelda(p.id, iso).tipo === "roto")
    .map(p => p.id);

// Vacía esas celdas (la nota se conserva). Ofrece hacerlo solo en ese día o en todo el mes.
async function limpiarRotos(iso) {
  document.querySelectorAll(".menu-p").forEach(x => x.remove());
  const enDia = celdasRotas(iso);
  const mes = columnasProg().flatMap(x => celdasRotas(x).map(pid => [pid, x]));
  if (!enDia.length) {
    toast("Ese día no tiene turnos borrados del sorteo.");
    return;
  }
  const nombres = enDia.map(pid => (personas().find(p => p.id === pid) || {}).nombre || pid);
  const [, m, d] = iso.split("-");
  const r = await dialogo(
    "Limpiar turnos borrados del sorteo",
    `<p>${enDia.length} persona(s) tienen el ${+d}/${+m} un turno que ya no está en el sorteo: ${esc(nombres.slice(0, 8).join(", "))}${nombres.length > 8 ? "…" : ""}.</p>
     <p>Esas celdas quedan vacías (la nota de cada una se conserva) y la alerta desaparece.${mes.length > enDia.length ? ` En todo el mes hay ${mes.length}.` : ""}` +
      `</p>`,
    [
      { t: "Cancelar" },
      ...(mes.length > enDia.length ? [{ t: `Todo el mes (${mes.length})` }] : []),
      { t: `Limpiar este día (${enDia.length})`, prim: true }
    ]
  );
  if (r < 1) return;
  const todoMes = mes.length > enDia.length && r === 1;
  const lista = todoMes ? mes : enDia.map(pid => [pid, iso]);
  cambioProg(() => lista.forEach(([pid, x]) => ponerCelda(pid, x, { nota: (celda(pid, x) || {}).nota })));
  toast(`${lista.length} celda(s) limpiadas${todoMes ? " en todo el mes" : ""}.`);
}

/* ---------------- copiar, cortar y pegar ---------------- */
// texto: lo último copiado en la herramienta (sirve para el botón Pegar); marcas: celdas con el borde punteado
// cortadas: turnos del sorteo que se cortaron, para que al pegarlos el mismo día sigan siendo ese turno y no un texto
const PORTAPAPELES = { texto: null, marcas: new Set(), cortadas: [] };

// Texto de una celda tal como se escribiría a mano (un turno del sorteo se copia como su horario)
function textoCelda(pid, iso) {
  const inf = infoCelda(pid, iso);
  return inf.tipo === "vacio" || inf.tipo === "roto" ? "" : inf.texto || "";
}

// Formato de Excel: columnas separadas por tabulación y filas por salto de línea; comillas si hace falta.
const celdaTSV = t => (/[\t\n"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);

// Lee lo copiado de Excel (celdas separadas por tabulador, con o sin comillas) como filas y columnas.
function leerTSV(texto) {
  const filas = [];
  let fila = [],
    campo = "",
    comillas = false;
  const s = String(texto || "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (comillas) {
      if (ch === '"' && s[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (ch === '"') comillas = false;
      else campo += ch;
    } else if (ch === '"' && campo === "") comillas = true;
    else if (ch === "\t") {
      fila.push(campo);
      campo = "";
    } else if (ch === "\n") {
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = "";
    } else campo += ch;
  }
  if (campo !== "" || fila.length) {
    fila.push(campo);
    filas.push(fila);
  }
  return filas;
}

// Copia (o corta) la selección: al portapapeles del sistema y al de la herramienta.
function copiarSel(cortar, evento) {
  if (!APP.progSel) return false;
  const pids = selPids(),
    isos = seleccionadas();
  const texto = pids.map(pid => isos.map(iso => celdaTSV(textoCelda(pid, iso))).join("\t")).join("\r\n");
  PORTAPAPELES.texto = texto;
  PORTAPAPELES.cortadas = cortar
    ? pids.flatMap(pid => isos.map(iso => ({ iso, inf: infoCelda(pid, iso) }))).filter(x => x.inf.tipo === "turno")
    : [];
  PORTAPAPELES.marcas = new Set(cortar ? [] : pids.flatMap(pid => isos.map(iso => `${pid}|${iso}`)));
  if (evento && evento.clipboardData) {
    evento.clipboardData.setData("text/plain", texto);
    evento.preventDefault();
  } else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).catch(() => {});
  const n = pids.length * isos.length;
  if (cortar) {
    cambioProg(() => pids.forEach(pid => isos.forEach(iso => ponerCelda(pid, iso, { nota: (celda(pid, iso) || {}).nota }))));
    toast(`${n} celda(s) cortadas: ahora pégalas con Ctrl+V.`);
  } else {
    render();
    toast(`${n} celda(s) copiadas. Pégalas aquí o en un Excel con Ctrl+V.`);
  }
  return true;
}

// Pega un texto (de la herramienta o de Excel) desde la esquina superior izquierda de la selección.
// Si se copió una sola celda y hay varias seleccionadas, la repite en todas (como Excel).
function pegarTexto(texto) {
  if (!APP.progSel) {
    toast("Primero haz clic en la celda donde quieres pegar.");
    return;
  }
  if (texto === null || texto === undefined) {
    toast("No hay nada copiado.");
    return;
  }
  const m = leerTSV(texto);
  if (!m.length) {
    toast("Lo copiado está vacío.");
    return;
  }
  const orden = APP.progOrden || activas().map(p => p.id),
    cols = columnasProg();
  const sp = selPids(),
    si = seleccionadas();
  const destino = [];
  if (m.length === 1 && m[0].length === 1 && sp.length * si.length > 1)
    selCeldas().forEach(([pid, iso]) => destino.push([pid, iso, m[0][0]]));
  else {
    const f0 = Math.min(...sp.map(pid => orden.indexOf(pid)).filter(i => i >= 0)),
      c0 = cols.indexOf(si[0]);
    let fuera = 0;
    m.forEach((fila, r) =>
      fila.forEach((v, c) => {
        const pid = orden[f0 + r],
          iso = cols[c0 + c];
        if (pid && iso) destino.push([pid, iso, v]);
        else fuera++;
      })
    );
    if (fuera) setTimeout(() => toast(`${fuera} celda(s) no cupieron: se pasaban de la última persona o del último día.`), 3300);
  }
  if (!destino.length) return;
  const igual = x =>
      String(x || "")
        .replace(/\r\n?/g, "\n")
        .trim(),
    cortadas = igual(texto) === igual(PORTAPAPELES.texto) ? PORTAPAPELES.cortadas : [];
  cambioProg(() =>
    destino.forEach(([pid, iso, v]) => {
      const t = SC.norm(String(v || "")),
        nota = (celda(pid, iso) || {}).nota;
      // un turno del sorteo que se cortó y se pega el mismo día: se pasa de una persona a otra
      const i = cortadas.findIndex(x => x.iso === iso && SC.norm(x.inf.texto) === t);
      if (i >= 0) {
        ponerCelda(pid, iso, { fila: cortadas.splice(i, 1)[0].inf.fila.id, nota });
        return;
      }
      ponerCelda(pid, iso, t ? { t: SC.up(t) === "D" ? "D" : t, nota } : { nota });
    })
  );
  PORTAPAPELES.marcas = new Set();
  // la selección queda sobre lo pegado
  const pids = [...new Set(destino.map(x => x[0]))],
    isos = [...new Set(destino.map(x => x[1]))].sort();
  APP.progSel = { pid: pids[0], iso: isos[0], hasta: isos[isos.length - 1], pidHasta: pids[pids.length - 1] };
  render();
  toast(`${destino.length} celda(s) pegadas. Si una no te sirve, Deshacer (Ctrl+Z).`);
}

// ¿El teclado está trabajando sobre la plantilla? (no en un campo de texto ni con un diálogo abierto)
function plantillaActiva() {
  if (APP.dia !== "PROG" || (APP.progVista && APP.progVista !== "plantilla") || !APP.progSel || soloLectura()) return false;
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return false;
  if (document.querySelector("dialog[open]") || document.querySelector(".menu-fil")) return false;
  const s = window.getSelection && window.getSelection();
  return !(s && !s.isCollapsed && String(s).trim()); // si hay texto seleccionado a propósito, copia ese texto
}

document.addEventListener("copy", e => {
  if (plantillaActiva()) copiarSel(false, e);
});

document.addEventListener("cut", e => {
  if (plantillaActiva()) {
    copiarSel(true, e);
  }
});

document.addEventListener("paste", e => {
  if (!plantillaActiva()) return;
  e.preventDefault();
  const t = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
  pegarTexto(t !== "" ? t : PORTAPAPELES.texto);
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape" && PORTAPAPELES.marcas.size && APP.dia === "PROG") {
    PORTAPAPELES.marcas = new Set();
    render();
    return;
  }
  if ((e.key === "Delete" || e.key === "Supr") && plantillaActiva()) {
    e.preventDefault();
    document.querySelectorAll(".menu-p").forEach(x => x.remove());
    aplicarSel((pid, iso, c) => ponerCelda(pid, iso, { nota: c.nota }));
  }
});

// Botón Pegar del menú: intenta leer el portapapeles del sistema (por si copiaste en Excel); si no deja, usa lo
// último copiado en la herramienta.
async function pegarDesdeBoton() {
  let t = null;
  try {
    if (navigator.clipboard && navigator.clipboard.readText) t = await navigator.clipboard.readText();
  } catch (e) {}
  pegarTexto(t ? t : PORTAPAPELES.texto);
}
