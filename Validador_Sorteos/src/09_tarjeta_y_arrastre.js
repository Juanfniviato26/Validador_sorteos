/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 9 · Tarjeta del vuelo y arrastre
   ──────────────────────────────────────────────────────────────────────────
   Lo que pasa al hacer clic o arrastrar: la tarjeta con los datos del vuelo, bajar piezas a una fila,
   moverlas, escribir horarios.
   Usa:  cambio() (4) y renderDia (7).
   Deja: La interacción del sorteo.
   ══════════════════════════════════════════════════════════════════════════ */

/* ------------------- cuadritos por posición ------------------- */
// Cada posición de un vuelo se puede alargar o recortar por su cuenta, de a 15 min antes o después, solo mientras
// esté ubicada en el sorteo. Se guarda en rec.ajustes["día|vuelo|posición"] = { antes, despues } (en cuadritos;
// negativo = quitar). Si la posición sale del sorteo, el ajuste se borra y vuelve a su esquema.
const claveAjuste = (d, v, k) => `${d}|${claveV(v)}|${k}`;
// ¿Esa posición está puesta en alguna fila del día?
const posEnSorteo = (d, fid, k) =>
  ((APP.rec.dias[d] || {}).filas || []).some(f => !SC.esOjt(f.horario) && (f.asig || []).some(a => a.fid === fid && a.k === k));

// Pone los ajustes en los vuelos: guarda el esquema sin ajustar (needBase) y recalcula las personas por franja.
function aplicarAjustesPosicion(rec) {
  const aj = rec.ajustes || {};
  for (const [d, lista] of Object.entries(rec.vuelos))
    for (const v of lista) {
      delete v.needBase;
      delete v.ajPiezas;
      const pref = `${d}|${claveV(v)}|`,
        mios = Object.entries(aj).filter(([k2]) => k2.startsWith(pref));
      if (!mios.length) continue;
      v.ajPiezas = Object.fromEntries(mios.map(([k2, a]) => [+k2.slice(pref.length), a]));
      v.needBase = v.need.slice();
      v.need = SC.needDePiezas(v);
    }
}

// Borra los ajustes de las posiciones del día d que ya no están en el sorteo. Devuelve true si borró alguno.
function limpiarAjustes(d) {
  const aj = APP.rec.ajustes;
  if (!aj) return false;
  let quito = false;
  for (const k2 of Object.keys(aj)) {
    if (!k2.startsWith(d + "|")) continue;
    const [, , k] = k2.split("|");
    const v = (APP.rec.vuelos[d] || []).find(x => k2 === claveAjuste(d, x, +k));
    if (!v || !posEnSorteo(d, v.id, +k)) {
      delete aj[k2];
      quito = true;
    }
  }
  return quito;
}

const txtCuad = n => (n ? `${n > 0 ? "+" : "−"}${Math.abs(n) * 15} min` : "0");

// Fila "Cuadritos" de la tarjeta: − / + antes y después de esta posición
// Cuadritos de todas las posiciones del vuelo, con su nombre, y una fila "Todas". Sin botones si solo se mira.
function htmlAjustePosicion(d, fl, k, ver = false) {
  const ps = SC.piezas(fl);
  if (!ps.length) return "";
  const aj = APP.rec.ajustes || {},
    puesta = q => posEnSorteo(d, fl.id, q),
    n = ps.filter(p => puesta(p.k)).length;
  const b = (q, lado, x, t) =>
    ver
      ? ""
      : `<button class="btn claro mini" data-aj="${q}|${lado}|${x}" title="${t}" aria-label="${t}">${x > 0 ? "+" : "−"}` +
        `</button>`;
  const cel = (q, lado, v, de) =>
    `<td class="tv-aj">${b(q, lado, -1, `Quitar 15 min ${lado === "antes" ? "al inicio" : "al final"} de ${de}`)}` +
    `<b class="num">${v}</b>` +
    `${b(q, lado, 1, `Agregar 15 min ${lado === "antes" ? "antes del inicio" : "después del final"} de ${de}`)}</td>`;
  const fila = p => {
    const a = aj[claveAjuste(d, fl, p.k)] || {},
      nom = etiquetaPos(fl, p.k);
    return (
      `<tr class="${p.k === k ? "esta" : ""}"><th scope="row">${esc(nom[0].toUpperCase() + nom.slice(1))}` +
      `<small class="num">${SC.hhmm(p.ini * 15)} a ${SC.hhmm(p.fin * 15)}</small>` +
      `</th>
      ${puesta(p.k) ? cel(p.k, "antes", txtCuad(a.antes || 0), esc(nom)) + cel(p.k, "despues", txtCuad(a.despues || 0), esc(nom)) : `<td colspan="2"><small>Por ubicar en el sorteo</small></td>`}` +
      `</tr>`
    );
  };
  const hay = ps.some(p => aj[claveAjuste(d, fl, p.k)]);
  return (
    `<div class="tv-pos"><table><thead><tr><th>Cuadritos</th><th>Antes</th><th>Después</th></tr></thead><tbody>` +
    `${ps.map(fila).join("")}
    ${
      !ver && n > 1
        ? `<tr class="todas"><th scope="row">Todas</th>` +
          `${cel("todas", "antes", "", "todas las posiciones")}${cel("todas", "despues", "", "todas las posiciones")}</tr>`
        : ""
    }` +
    `</tbody></table>
    ${!ver && hay ? `<a href="#" data-aj="todas|volver">Volver al esquema</a>` : ""}</div>`
  );
}

// Suma o resta un cuadrito a un lado de la posición (o la devuelve al esquema) y recalcula el turno de su fila.
// k: la posición, o "todas" (todas las que ya están en el sorteo, en un solo paso de Deshacer).
function ajustarPosicion(d, fid, k, que) {
  if (soloLectura()) return;
  const rec = APP.rec,
    v = (rec.vuelos[d] || []).find(x => x.id === fid);
  if (!v) return;
  const ks = (k === "todas" ? SC.piezas(v).map(p => p.k) : [k]).filter(q => posEnSorteo(d, fid, q));
  if (!ks.length) {
    toast("Primero ubica esta posición en el sorteo.");
    return;
  }
  rec.ajustes ||= {};
  const bases = SC.piezas(Object.assign({}, v, { ajPiezas: null })),
    nuevos = {};
  for (const q of ks) {
    const a = Object.assign({ antes: 0, despues: 0 }, rec.ajustes[claveAjuste(d, v, q)]);
    if (que === "volver") {
      a.antes = 0;
      a.despues = 0;
    } else {
      const [lado, n] = que.split("|"),
        base = bases.find(p => p.k === q);
      if (!base) return;
      const nuevo = (a[lado] || 0) + +n,
        otro = lado === "antes" ? a.despues : a.antes;
      if (base.fin - base.ini + 1 + nuevo + otro < 1) {
        toast("La posición no puede quedar sin cuadritos.");
        return;
      }
      if (lado === "antes" && base.ini - nuevo < 0) {
        toast("No se puede alargar antes de las 00:00.");
        return;
      }
      if (lado === "despues" && base.fin + nuevo > SC.NF - 1) {
        toast("No se puede alargar después de las 23:45.");
        return;
      }
      a[lado] = nuevo;
    }
    nuevos[claveAjuste(d, v, q)] = a;
  }
  APP.undo.push({
    todo: { charters: clon(rec.charters || []), dias: clon(rec.dias), dia: APP.dia },
    novedades: clon(rec.novedades || []),
    transitos: clon(rec.transitos || {}),
    ajustes: clon(rec.ajustes)
  });
  if (APP.undo.length > 60) APP.undo.shift();
  for (const [key, a] of Object.entries(nuevos))
    if (a.antes || a.despues) rec.ajustes[key] = a;
    else delete rec.ajustes[key];
  aplicarReglas();
  cacheVal = {};
  for (const q of ks) {
    const fila = diaDe(d, rec.dias).filas.find(f => !SC.esOjt(f.horario) && (f.asig || []).some(x => x.fid === fid && x.k === q));
    if (fila && fila.horario && !fila.horAuto && !fila.fijo) ampliarHorario(d, fila, fid, q);
  }
  autoHorarios(d, diaDe(d, rec.dias));
  if (siguiente(d)) sincronizarAnterior(siguiente(d));
  guardar();
  render();
  avisarCruceManual(d, fid); // a mano: se permite, pero avisa (capítulo 31)
}

/* ---------------------------- tarjeta del vuelo ---------------------------- */
// Cierra la ficha del vuelo.
function cerrarTarjeta() {
  document.querySelectorAll(".tarjeta-v").forEach(x => x.remove());
}

// Duración en palabras: 60 → "1 hora", 90 → "1 h 30 min", 180 → "3 horas", 70 → "1 h 10 min", 45 → "45 min"
const durPalabras = m => {
  const h = Math.floor(m / 60),
    mi = m % 60;
  return !h ? `${mi} min` : !mi ? `${h} hora${h > 1 ? "s" : ""}` : `${h} h ${mi} min`;
};

// "Regla CLO · COPA · todos los destinos" a partir de v.regla ("COPA TODOS · 180-0:4")
function nombreRegla(fl) {
  const pal = fl.regla.split("·")[0].trim().split(/\s+/),
    tipo = SC.up(pal[pal.length - 1]);
  const TIPOS = { TODOS: "todos los destinos", NACIONAL: "nacional", INTERNACIONAL: "internacional", ADZ: "San Andrés" };
  const quien = TIPOS[tipo] ? `${pal.slice(0, -1).join(" ")} · ${TIPOS[tipo]}` : pal.join(" ");
  return `Regla ${APP.rec.base} · ${quien}`;
}

// Esquema con las horas reales de este vuelo, corto:
//  antes: "1 hora antes"; lineas: ["1 persona de 14:00 a 15:00"]; punto: aviso si sale en punto (no se pinta ese cuadrito)
function esquemaEnHoras(fl, txt) {
  const segs = SC.leerTramos(txt).segs,
    etd = fl.etd;
  if (!segs.length || etd === null || etd === undefined) return null;
  const need = SC.needDesdeTramos(etd, segs),
    hh = s => SC.hhmm(s * 15),
    lineas = [];
  for (let s = 0; s < need.length;) {
    if (!need[s]) {
      s++;
      continue;
    }
    let e = s;
    while (e + 1 < need.length && need[e + 1] === need[s]) e++;
    lineas.push(`${need[s]} persona${need[s] > 1 ? "s" : ""} de ${hh(s)} a ${hh(e)}`);
    s = e + 1;
  }
  const D = Math.max(...segs.map(g => g.desde)),
    E = Math.floor(etd / 15);
  const punto = etd % 15 < 2 ? `Sale en punto: el cuadrito de las ${hh(E)} no se pinta.` : "";
  const ayer = etd - D < 0 ? "Empieza el día anterior: aquí se ve desde las 00:00." : "";
  return { antes: `${durPalabras(D)} antes`, lineas, nota: [punto, ayer].filter(Boolean).join(" ") };
}

// Tarjeta flotante con destino, ETD y esquema de un vuelo al hacer clic en su pieza.
// opts.oper = interpretación del día de la operación (capítulo 33): la validación dice cómo quedó el vuelo en la
// operación. Con la proyección congelada, el historial o la operación la tarjeta es solo para ver.
function tarjetaVuelo(d, fid, k, fila, x, y, opts = {}) {
  cerrarTarjeta();
  const fl = (APP.rec.vuelos[d] || []).find(v => v.id === fid);
  if (!fl) return;
  const info = val(d).infoV[fid] || {};
  const p = SC.piezas(fl).find(z => z.k === k);
  const tipo = SC.tipoDestino(fl.destino, APP.reglas.nacionales);
  const txtEsq = fl.regla ? fl.regla.split("·").pop().trim() : "";
  const ex = fl.origenNeed === "regla" && fl.regla ? esquemaEnHoras(fl, txtEsq) : null;
  const esquema =
    fl.origenNeed === "regla" && fl.regla
      ? `<b>${esc(txtEsq)}</b>` +
        `${
          ex
            ? ` · ${esc(ex.antes)}<br>` +
              `${ex.lineas.map(esc).join("<br>")}${ex.nota ? `<br><small>${esc(ex.nota)}</small>` : ""}`
            : ""
        }` +
        `<br><small>${esc(nombreRegla(fl))}</small>`
      : `<b>Franjas del manning</b><br><small>` +
        `${fl.regla ? "Hay regla pero está en uso la fuente del archivo" : `Sin regla para ${esc(fl.proyecto)} en ${esc(APP.rec.base)}`}` +
        `</small>`;
  const tr = transitoDe(d, fl);
  const t = document.createElement("div");
  t.className = "tarjeta-v";
  t.innerHTML =
    `<div class="tv-cab" style="background:${colorProyecto(fl.proyecto)}"><b>${esc(fl.codigo)}</b><span>` +
    `${esc(fl.proyecto)}</span><button title="Cerrar">×</button></div>
    <dl>
      <dt>Destino</dt><dd>` +
    `${esc(fl.destino || "—")} ${tipo === "ADZ" ? "" : `<small>${esc(tipo.toLowerCase())}</small>`}</dd>
      <dt>Hora de salida</dt><dd class="num">${esc(fl.etdTxt || "—")}</dd>
      <dt>Esquema</dt><dd>${esquema}` +
    `</dd>
      ${
        p
          ? (() => {
              const aj = (APP.rec.ajustes || {})[claveAjuste(d, fl, k)] || {};
              const cambios = [
                aj.antes ? `${txtCuad(aj.antes)} al inicio` : "",
                aj.despues ? `${txtCuad(aj.despues)} al final` : ""
              ]
                .filter(Boolean)
                .join(" y ");
              const n = p.fin - p.ini + 1;
              return (
                `<dt>Esta posición</dt><dd><b>${esc(etiquetaPos(fl, k))}` +
                `</b> <small>(${k} de ${info.reqMax ?? "—"})</small> · ${fila !== null && fila !== undefined ? `fila ${fila + 1}` : "sin asignar"}
        <br>` +
                `<span class="num">${SC.hhmm(p.ini * 15)} a ${SC.hhmm(p.fin * 15)}` +
                `</span> <small>(${n} cuadrito${n > 1 ? "s" : ""}${cambios ? `, ${cambios}` : ""})</small></dd>`
              );
            })()
          : ""
      }
      ${
        opts.oper
          ? htmlValidacionOper(fl, opts.oper)
          : `<dt>Validación</dt><dd class="${info.ok ? "tv-ok" : "tv-mal"}">` +
            `${esc(info.estado || "")}${info.reqMax && info.total ? ` <small class="num">(${info.cob} de ${info.reqMax})</small>` : ""}` +
            `</dd>`
      }
      ${
        fl.cambio
          ? `<dt>Novedad</dt><dd>${esc(fl.cambio.tipo)} ${fl.cambio.min} min (antes ${esc(fl.cambio.antes)})<br><small>` +
            `${esc(textoOrigen(fl.cambio))}</small></dd>`
          : fl.novedad === "NUEVO"
            ? `<dt>Novedad</dt><dd>Vuelo nuevo<br><small>${esc(textoOrigen(fl.origenNov || { fuente: fl.fuente }))}</small>` +
              `</dd>`
            : fl.cancelado
              ? `<dt>Novedad</dt><dd class="tv-mal">Cancelado<br><small>${esc(textoOrigen(fl.cancelado))}</small></dd>`
              : ""
      }
      ${htmlTransitoArchivo(d, fl)}
      ${
        tr
          ? `<dt>Tránsito aplicado</dt><dd>` +
            `${SC.hhmm(tr.min)} desde ${esc(tr.llega)} · llega ${SC.hhmm(tr.desde)}${tr.archivo ? `<br><small>Archivo: ${esc(tr.archivo)}</small>` : ""}` +
            `<br>
        <span class="tv-cuad">` +
            `${tr.extra ? `+${tr.extra * 15} min antes` : "sin cuadritos agregados"}
        ${
          soloLectura() || opts.oper
            ? ""
            : `<button class="btn claro" data-cuad="-1" ${tr.extra ? "" : "disabled"} title="Quitar un cuadrito de 15 min">−</button>` +
              `<button class="btn prim" data-cuad="1" title="Agregar un cuadrito de 15 min antes, en todas las posiciones">+ cuadrito</button>`
        }` +
            `</span></dd>`
          : ""
      }
    </dl>` +
    `${fl.cancelado ? "" : htmlAjustePosicion(d, fl, k, soloLectura() || !!opts.oper)}`;
  document.body.appendChild(t);
  const w = t.offsetWidth,
    h = t.offsetHeight;
  t.style.left = Math.max(8, Math.min(x + 12, innerWidth - w - 8)) + "px";
  t.style.top = Math.max(8, y + 14 + h > innerHeight ? y - h - 10 : y + 14) + "px";
  t.querySelector("button").onclick = cerrarTarjeta;
  t.querySelectorAll("[data-cuad]").forEach(
    b =>
      (b.onclick = () => {
        cerrarTarjeta();
        cuadritoTransito(d, fid, +b.dataset.cuad);
        tarjetaVuelo(d, fid, k, fila, x, y);
      })
  );
  t.querySelectorAll("[data-aj]").forEach(
    b =>
      (b.onclick = ev => {
        ev.preventDefault();
        cerrarTarjeta();
        const [q, ...que] = b.dataset.aj.split("|");
        ajustarPosicion(d, fid, q === "todas" ? q : +q, que.join("|"));
        tarjetaVuelo(d, fid, k, fila, x, y);
      })
  );
  setTimeout(
    () =>
      document.addEventListener("pointerdown", function fuera(ev) {
        if (!t.contains(ev.target)) {
          t.remove();
          document.removeEventListener("pointerdown", fuera);
        }
      }),
    0
  );
}

document.addEventListener("keydown", e => {
  if (e.key === "Escape") cerrarTarjeta();
});

/* ---------------------------- interacción del día ---------------------------- */
// Clics de la pantalla del día: tabla de vuelos, filas del sorteo, horarios, estados y piezas.
function bindDia(d) {
  $("#tVuelos").onclick = e => {
    const tr = e.target.closest("tr");
    if (!tr) return;
    APP.marcado = APP.marcado === tr.dataset.fid ? null : tr.dataset.fid;
    const fl = vuelosDia(d).find(x => x.id === APP.marcado);
    guardarScroll();
    render();
    // lleva hasta el vuelo en el sorteo (ahora el plan de turnos queda entre la tabla y el sorteo) y lo hace destellar
    if (fl) setTimeout(() => irAPieza(fl.id), 30);
  };
  document.querySelectorAll("[data-fidnov]").forEach(
    x =>
      (x.onclick = () => {
        // novedades del día: resalta el vuelo
        APP.marcado = x.dataset.fidnov;
        guardarScroll();
        render();
        const tr = document.querySelector(`#tVuelos tr[data-fid="${CSS.escape(x.dataset.fidnov)}"]`);
        if (tr) tr.scrollIntoView({ block: "nearest" });
      })
  );
  $("#bCharter").onclick = () => editarCharter(null, d);
  document.querySelectorAll("[data-charter]").forEach(
    b =>
      (b.onclick = ev => {
        ev.preventDefault();
        editarCharter(b.dataset.charter, d);
      })
  );
  if ($("#bMasFilas"))
    $("#bMasFilas").onclick = () =>
      cambio(d, dia => {
        dia.filasDia = dia.filas.length + 5;
        ordenarDia(dia);
      });
  $("#bLimpiar").onclick = async () => {
    const r = await dialogo(
      "Vaciar el día",
      "<p>Se borran los turnos y vuelos puestos en este día. Las percnotas y la carga se vuelven a poner solas. Si te equivocas, usa Deshacer.</p>",
      [{ t: "Cancelar" }, { t: "Vaciar", prim: true }]
    );
    if (r === 1)
      cambio(d, dia => {
        dia.filas = Array.from({ length: cfg().filasPorDia }, filaVacia);
        aplicarFijos();
        sincronizarAnterior(d);
      });
  };
  const tab = $("#tablero");
  tab.addEventListener("change", e => {
    const campo = e.target.dataset.campo;
    if (!campo) return;
    const r = +e.target.closest(".fila").dataset.r;
    guardarScroll();
    cambio(d, dia => {
      const f = dia.filas[r];
      if (campo === "horario" && f.fijo && SC.up(f.marca) !== "ANTERIOR") {
        // percnota o carga: el horario cambia solo en este día
        const v = SC.norm(e.target.value);
        if (v) {
          f.fijo.horarioDia = v;
          f.horario = v;
        } else {
          delete f.fijo.horarioDia;
          aplicarFijos();
        }
        ordenarDia(dia);
        return;
      }
      f[campo] = e.target.value;
      if (campo === "marca" && !e.target.value) delete f.enlace;
      if (campo === "horario") {
        delete f.horAuto;
        delete f.horMin;
        delete f.horPartido;
        delete f.porque;
        delete f.porqueFirma;
      } // escrito a mano: ya no se recalcula (si queda vacío, sí)
    });
  });
  tab.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.dataset.campo) {
      const r = +e.target.closest(".fila").dataset.r;
      APP.foco = { r: r + 1, campo: e.target.dataset.campo };
      e.target.blur();
      if (!APP.foco) return;
      const el = document.querySelector(`.fila[data-r="${r + 1}"] [data-campo="${e.target.dataset.campo}"]`);
      if (el) {
        el.focus();
        APP.foco = null;
      }
    }
  });
  tab.addEventListener("click", async e => {
    const pq = e.target.closest("[data-porque]"); // "?" de una fila armada por la máquina: por qué quedó así
    if (pq) {
      const f = APP.rec.dias[d].filas[+pq.dataset.porque];
      dialogo(`Por qué la máquina armó ${esc(f.horario)}`, `<p>${esc(f.porque)}</p>`, [{ t: "Entendido", prim: true }]);
      return;
    }
    const q = e.target.closest("[data-quitar]");
    if (!q) return;
    const r = +q.dataset.quitar,
      f0 = APP.rec.dias[d].filas[r];
    const nV = new Set(f0.asig.map(a => a.fid)).size,
      nT = Object.keys(f0.texto || {}).length;
    if (nV || nT) {
      const que = [nV ? `${nV} vuelo(s)` : "", nT ? `${nT} celda(s) escritas` : ""].filter(Boolean).join(" y ");
      if (
        (await dialogo(
          "Borrar fila",
          `<p>La fila ${r + 1}${f0.horario ? ` (${esc(f0.horario)})` : ""} tiene ${que}. Si la borras, esas posiciones vuelven a quedar sin asignar.</p>`,
          [{ t: "Cancelar" }, { t: "Borrar fila", prim: true }]
        )) !== 1
      )
        return;
    }
    guardarScroll();
    cambio(d, dia => {
      const f = dia.filas[r];
      if (f.fijo && SC.up(f.marca) !== "ANTERIOR") (dia.fijosQuitados ||= []).push(f.fijo.clave);
      else if (!f.enlace) dia.filasDia = Math.max(1, dia.filas.length - 1); // este día queda con una fila menos
      dia.filas.splice(r, 1);
      ordenarDia(dia);
    });
  });
  tab.addEventListener("dblclick", e => {
    const c = e.target.closest(".c.b");
    if (!c || soloLectura()) return;
    const r = +c.closest(".fila").dataset.r;
    quitarPieza(d, r, c.dataset.fid, +c.dataset.k);
  });
  tab.addEventListener("pointerdown", e => iniciarPuntero(e, d));
}

// Recuerda la posición del sorteo para restaurarla después de redibujar.
function guardarScroll() {
  const t = $("#tablero");
  if (t) APP.scroll = { x: t.scrollLeft, y: t.scrollTop };
}

// Devuelve una pieza a la bandeja (la quita de su fila).
function quitarPieza(d, r, fid, k) {
  guardarScroll();
  cambio(d, dia => {
    dia.filas[r].asig = dia.filas[r].asig.filter(a => !(a.fid === fid && a.k === k));
  });
  APP.sel = null;
}

// Validación del vuelo en la operación (sin OJT), para la tarjeta abierta desde la capa Operación.
function htmlValidacionOper(fl, I) {
  if (fl.cancelado) return `<dt>En la operación</dt><dd>Vuelo cancelado</dd>`;
  const need = fl.need || [],
    op = I.conteo[fl.id] || [],
    menos = tramos(s => (op[s] || 0) < (need[s] || 0));
  const req = Math.max(0, ...need),
    cob = need.reduce((m, n, s) => (n ? Math.min(m, Math.min(op[s] || 0, n)) : m), req);
  return (
    `<dt>En la operación</dt><dd class="${menos.length ? "tv-mal" : "tv-ok"}">` +
    `${menos.length ? `Faltan posiciones de ${menos.map(([a, b]) => rangoTxt(a, b)).join(", ")}` : "OK, cubierto"}${req ? ` <small class="num">(${cob} de ${req} en el momento más corto)</small>` : ""}` +
    `</dd>`
  );
}

/* arrastre de piezas y selección de celdas */
function iniciarPuntero(e, d) {
  if (e.button !== 0) return;
  if (soloLectura()) {
    // congelada o historial: el clic en un vuelo solo abre su ficha (sin arrastrar ni seleccionar)
    const el = e.target.closest(".pieza, .c.b");
    if (!el) return;
    const fila = el.classList.contains("pieza") ? null : +el.closest(".fila").dataset.r;
    tarjetaVuelo(d, el.dataset.fid, +el.dataset.k, fila, e.clientX, e.clientY);
    return;
  }
  const pieza = e.target.closest(".pieza");
  const celdaB = e.target.closest(".c.b");
  const celda = e.target.closest(".c");
  if (pieza || celdaB) {
    e.preventDefault();
    const el = pieza || celdaB;
    const origen = pieza ? null : +celdaB.closest(".fila").dataset.r;
    arrastrar(e, d, el.dataset.fid, +el.dataset.k, origen);
  } else if (celda) {
    e.preventDefault();
    seleccionarRango(e, d, +celda.closest(".fila").dataset.r, +celda.dataset.s);
  }
}

// Dónde caería la pieza: resalta la fila o la bandeja, y dice si encaja en el turno.
function marcarDestino({ k, fl, p, fantasma, destino, ultimaFila, tab, ev, fila, pool }) {
  if (fila) {
    fila.classList.add("sobre");
    destino = { r: +fila.dataset.r };
    // la pieza no se ubica donde sueltas: va a las franjas que le tocan por su ETD. El fantasma lo muestra.
    const c0 = fila.querySelector(`.c[data-s="${p.ini}"]`);
    if (c0) {
      const rc = c0.getBoundingClientRect(),
        rt = tab.getBoundingClientRect(),
        w = (p.fin - p.ini + 1) * rc.width;
      if (destino.r !== ultimaFila) {
        // que la ventana del vuelo quede a la vista
        ultimaFila = destino.r;
        const izq = tab.querySelector(".fila .izq").getBoundingClientRect().right;
        if (rc.left < izq || rc.left + w > rt.right) tab.scrollLeft += rc.left - izq - 60;
      }
      const r2 = c0.getBoundingClientRect();
      fantasma.style.left = r2.left + "px";
      fantasma.style.top = r2.top + 1 + "px";
      fantasma.style.width = w + "px";
      fantasma.textContent = `${fl.codigo} · ${etiquetaPos(fl, k)} · ${SC.hhmm(p.ini * 15)} a ${SC.hhmm(p.fin * 15)}`;
      fantasma.classList.add("encaja");
      const fuera =
        !fila.classList.contains("anterior") &&
        p.slots.some(s => {
          const c = fila.querySelector(`.c[data-s="${s}"]`);
          return c && !c.classList.contains("t");
        });
      fantasma.classList.toggle("fuera", fuera);
    }
  } else {
    ultimaFila = null;
    fantasma.style.left = ev.clientX + 10 + "px";
    fantasma.style.top = ev.clientY - 9 + "px";
    fantasma.style.width = Math.min(260, (p.fin - p.ini + 1) * ANCHO_CUADRITO) + "px";
    fantasma.textContent = `${fl.codigo} · ${etiquetaPos(fl, k)}`;
    if (pool) {
      pool.classList.add("sobre");
      destino = { pool: true };
    }
  }
  return { destino, ultimaFila };
}

// Arrastre de piezas: el fantasma se pega a las franjas del vuelo (por su ETD) y al soltar la pieza queda en la fila
// (si cabe en el turno, la fila puede llevar esa aerolínea y no tiene otra posición del mismo vuelo).
function arrastrar(e, d, fid, k, origen) {
  const fl = vuelosDia(d).find(x => x.id === fid);
  const p = SC.piezas(fl).find(x => x.k === k);
  const x0 = e.clientX,
    y0 = e.clientY;
  let fantasma = null,
    destino = null,
    movido = false,
    ultimaFila = null;
  const tab = $("#tablero");
  let auto = null;
  const limpiar = () => {
    document.querySelectorAll(".fila.sobre,.carriles.sobre").forEach(x => x.classList.remove("sobre"));
  };
  const mover = ev => {
    if (!movido && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
    if (!movido) {
      movido = true;
      fantasma = document.createElement("div");
      fantasma.className = "fantasma";
      fantasma.style.background = colorProyecto(fl.proyecto);
      fantasma.style.width = Math.min(260, (p.fin - p.ini + 1) * ANCHO_CUADRITO) + "px";
      fantasma.textContent = `${fl.codigo} · ${etiquetaPos(fl, k)}`;
      document.body.appendChild(fantasma);
    }
    limpiar();
    const bajo = document.elementFromPoint(ev.clientX, ev.clientY);
    const fila = bajo && bajo.closest(".fila");
    const pool = bajo && bajo.closest("#pool");
    destino = null;
    fantasma.classList.remove("encaja", "fuera");
    ({ destino, ultimaFila } = marcarDestino({ k, fl, p, fantasma, destino, ultimaFila, tab, ev, fila, pool }));
    // desplazamiento automático cerca de los bordes del tablero
    const rect = tab.getBoundingClientRect();
    clearInterval(auto);
    const dy = ev.clientY < rect.top + 40 ? -18 : ev.clientY > rect.bottom - 40 ? 18 : 0;
    if (dy)
      auto = setInterval(() => {
        tab.scrollTop += dy;
      }, 30);
  };
  const soltar = ev => {
    document.removeEventListener("pointermove", mover);
    document.removeEventListener("pointerup", soltar);
    clearInterval(auto);
    limpiar();
    if (fantasma) fantasma.remove();
    if (!movido) {
      // clic sin arrastrar: seleccionar el bloque (Supr para quitarlo) y mostrar la tarjeta del vuelo
      if (origen !== null) {
        APP.sel = { r: origen, fid, k };
        guardarScroll();
        render();
      }
      tarjetaVuelo(d, fid, k, origen, ev.clientX, ev.clientY);
      return;
    }
    if (!destino) return;
    guardarScroll();
    if (destino.pool) {
      if (origen !== null) quitarPieza(d, origen, fid, k);
      return;
    }
    if (destino.r === origen) return;
    const dia = diaDe(d);
    const fjD = dia.filas[destino.r].fijo;
    if (
      fjD &&
      !SC.puedeFijo(
        fjD,
        fl,
        SC.piezas(fl).find(x => x.k === k),
        SC.leerHorario(dia.filas[destino.r].horario, SC.up(dia.filas[destino.r].marca) === "ANTERIOR", cfg()),
        vuelosDia(d)
      )
    ) {
      toast(
        `La fila ${destino.r + 1} ${porQueNoFijo(fjD, dia.filas[destino.r], d)}. Cámbialo en Ficha de la base → Puestos fijos.`
      );
      return;
    }
    if (dia.filas[destino.r].asig.some(a => a.fid === fid)) {
      toast(`La fila ${destino.r + 1} ya tiene una posición del ${fl.codigo}.`);
      return;
    }
    const deOjt = origen !== null && SC.esOjt(dia.filas[origen].horario),
      aOjt = SC.esOjt(dia.filas[destino.r].horario);
    if (deOjt && !aOjt && posEnSorteo(d, fid, k)) {
      toast(`Otra fila ya tiene esa posición del ${fl.codigo}. El OJT la acompaña.`);
      return;
    }
    let ampliado = null;
    cambio(d, dd => {
      // a un turno OJT va como acompañante: la posición sigue donde estaba
      if (origen !== null && (deOjt || !aOjt))
        dd.filas[origen].asig = dd.filas[origen].asig.filter(a => !(a.fid === fid && a.k === k));
      dd.filas[destino.r].asig.push({ fid, k });
      ampliado = ampliarHorario(d, dd.filas[destino.r], fid, k);
    });
    APP.sel = null;
    if (aOjt) toast(`OJT ${fl.codigo} en la fila ${destino.r + 1}: acompaña, no cuenta como posición cubierta.`);
    else if (ampliado) toast(`El turno de la fila ${destino.r + 1} no alcanzaba a cubrir el ${fl.codigo}: quedó ${ampliado}.`);
    else if (!fjD) avisarCruceManual(d, fid); // a mano: se permite, pero avisa (capítulo 31)
  };
  document.addEventListener("pointermove", mover);
  document.addEventListener("pointerup", soltar);
}

// Selección de varias celdas de una fila con el mouse (para escribir o borrar de una vez).
function seleccionarRango(e, d, r, s0) {
  let s1 = s0;
  const filaEl = e.target.closest(".fila");
  const pintar = () =>
    filaEl.querySelectorAll(".c").forEach(c => {
      const s = +c.dataset.s;
      c.classList.toggle("sel", s >= Math.min(s0, s1) && s <= Math.max(s0, s1));
    });
  pintar();
  const mover = ev => {
    const bajo = document.elementFromPoint(ev.clientX, ev.clientY);
    const c = bajo && bajo.closest(".c");
    if (c && c.closest(".fila") === filaEl) {
      s1 = +c.dataset.s;
      pintar();
    }
  };
  const soltar = ev => {
    document.removeEventListener("pointermove", mover);
    document.removeEventListener("pointerup", soltar);
    abrirEditor(d, r, Math.min(s0, s1), Math.max(s0, s1), ev.clientX, ev.clientY);
  };
  document.addEventListener("pointermove", mover);
  document.addEventListener("pointerup", soltar);
}

// Por qué un puesto fijo no recibe un vuelo ("es PER CM: solo lleva vuelos de COPA hasta que sale su avión, a las 07:00…").
function porQueNoFijo(fj, fila, d) {
  if (fj.cubre === "-") return `es ${fj.etiqueta}: no recibe vuelos`;
  const base = `es ${fj.etiqueta}: solo lleva posiciones de ${fj.cubre || "ningún proyecto"}`;
  if (fj.tipo !== "PERC") return base;
  const m = SC.salidaPercnota(fj, SC.leerHorario(fila.horario, SC.up(fila.marca) === "ANTERIOR", cfg()), vuelosDia(d));
  return m === null
    ? `${base}; en este turno no sale ningún avión suyo`
    : `${base} hasta que sale su avión, a las ${SC.hhmm(m)}; desde ahí recibe vuelos de cualquier aerolínea que quepan en su turno`;
}

// La posición que acompaña un OJT: la de la inicial que se escribió ("OJT R342" → Rampa) o la primera.
function posicionOjt(fl, t) {
  const sin = SC.up(t).replace(/\bOJT\b/, ""),
    ps = SC.piezas(fl);
  return ps.find(p => esPosDe(fl, p.k, sin)) || ps[0];
}

// Si lo escrito es el código de un vuelo del día, se ubica la pieza en sus franjas (por su ETD), no donde se seleccionó.
function ubicarEscrito(d, r, t) {
  const nums = SC.numerosCelda(t);
  if (nums.length !== 1) return false;
  const vs = vuelosDia(d).filter(v => v.num === nums[0]);
  if (!vs.length) return false;
  const dia = diaDe(d),
    fila = dia.filas[r],
    enOjt = SC.esOjt(fila.horario);
  if (SC.esOjt(t) && !enOjt) return false; // "OJT R342" en un turno normal queda como texto: no ocupa la posición
  if (
    fila.fijo &&
    !vs.some(fl =>
      SC.piezas(fl).some(p =>
        SC.puedeFijo(fila.fijo, fl, p, SC.leerHorario(fila.horario, SC.up(fila.marca) === "ANTERIOR", cfg()), vuelosDia(d))
      )
    )
  ) {
    toast(`La fila ${r + 1} ${porQueNoFijo(fila.fijo, fila, d)}.`);
    return true;
  }
  const v = val(d);
  for (const fl of vs) {
    if (fila.asig.some(x => x.fid === fl.id)) continue;
    const p = enOjt ? posicionOjt(fl, t) : v.pendientes.find(x => x.fid === fl.id);
    if (!p) continue;
    cambio(d, dd => {
      dd.filas[r].asig.push({ fid: fl.id, k: p.k });
    });
    toast(
      `${enOjt ? "OJT " : ""}${fl.codigo} ${etiquetaPos(fl, p.k)} ubicada de ${SC.hhmm(p.ini * 15)} a ${SC.hhmm(p.fin * 15)} (sale a las ${fl.etdTxt}).`
    );
    return true;
  }
  toast(
    vs.some(fl => fila.asig.some(x => x.fid === fl.id))
      ? `La fila ${r + 1} ya tiene una posición del ${vs[0].codigo}.`
      : `Todas las posiciones del ${vs[0].codigo} ya están asignadas.`
  );
  return true;
}

// Editor en línea para escribir texto en una o varias celdas del sorteo.
function abrirEditor(d, r, a, b, x, y) {
  document.querySelectorAll(".editor").forEach(el => el.remove());
  const dia = diaDe(d);
  const actual = SC.norm(dia.filas[r].texto[a] || "");
  const ed = document.createElement("div");
  ed.className = "editor";
  ed.innerHTML =
    `<small class="num">Fila ${r + 1} · ${SC.hhmm(a * 15)}–${SC.hhmm(b * 15 + 15)}</small>
    <input value="${esc(actual)}" placeholder="Texto o número de vuelo (vacío = borrar)">` +
    `<button class="btn prim">Aplicar</button>`;
  ed.style.left = Math.min(x, innerWidth - 420) + "px";
  ed.style.top = Math.min(y + 12, innerHeight - 60) + "px";
  document.body.appendChild(ed);
  const inp = ed.querySelector("input");
  inp.focus();
  inp.select();
  const cerrar = () => {
    ed.remove();
    document.querySelectorAll(".c.sel").forEach(c => c.classList.remove("sel"));
  };
  const aplicar = () => {
    const t = SC.norm(inp.value);
    cerrar();
    guardarScroll();
    if (t && ubicarEscrito(d, r, t)) return;
    cambio(d, dd => {
      for (let s = a; s <= b; s++) {
        if (t) dd.filas[r].texto[s] = t;
        else delete dd.filas[r].texto[s];
      }
    });
  };
  ed.querySelector("button").onclick = aplicar;
  inp.onkeydown = ev => {
    if (ev.key === "Enter") aplicar();
    if (ev.key === "Escape") cerrar();
  };
  setTimeout(
    () =>
      document.addEventListener("pointerdown", function fuera(ev) {
        if (!ed.contains(ev.target)) {
          cerrar();
          document.removeEventListener("pointerdown", fuera);
        }
      }),
    0
  );
}

document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
    e.preventDefault();
    deshacer();
  }
  if (
    (e.key === "Delete" || e.key === "Backspace") &&
    APP.sel &&
    !/INPUT|TEXTAREA/.test(document.activeElement.tagName) &&
    /^\d+$/.test(APP.dia)
  ) {
    e.preventDefault();
    quitarPieza(APP.dia, APP.sel.r, APP.sel.fid, APP.sel.k);
  }
});
