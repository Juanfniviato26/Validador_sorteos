/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 26 · Resumen del día y turnos quitados solo en programación
   ──────────────────────────────────────────────────────────────────────────
   Dos cosas que ayudan a no dejar nada pendiente en el sorteo:
   - Resumen del día, en el botón fijo de abajo a la derecha: todo lo que está mal (rojo), las alertas (amarillo) y lo que está
     perfecto (verde). Cada problema sale una sola vez, con lo que hay que hacer y un botón "Ir". Es de vuelos y
     cobertura; de la programación solo dice los turnos sin persona. Sin nada en rojo, deja marcar el día revisado.
   - "Borrar solo en programación": quita a la persona de un turno del sorteo sin que el sorteo lo marque como
     sin asignar. El turno sigue en el sorteo, sin persona, en gris oscuro (el negro de 12 h o más manda), y deja
     de pedir persona: no sale en los pendientes, la asignación automática no lo vuelve a llenar y no cuenta en
     los requeridos de Cobertura. Se guarda en la programación del mes (APP.rec.prog.quitados["iso|filaId"]),
     así que Deshacer lo revierte; la marca se borra sola cuando el turno vuelve a tener persona.
   Usa:  val(), turnoSinPersona(), turnoQuitado() (capítulo 7), celda(), ponerCelda(), cambioProg(),
         enlacesManuales() (capítulo 14), irAVuelo()/irAPieza() (capítulo 6).
   Deja: esQuitado(), selLigadas(), borrarSoloProg(), htmlBotonResumen(), htmlResumenDia(), bindResumenDia().
   ══════════════════════════════════════════════════════════════════════════ */

/* ---------------- turnos quitados solo en programación ---------------- */
// ¿el turno (fila filaId del día d) se quitó a propósito en la programación?
function esQuitado(d, filaId) {
  const q = APP.rec && APP.rec.prog && APP.rec.prog.quitados;
  return !!(q && filaId && q[`${fechaISO(APP.rec.mes, d)}|${filaId}`]);
}

// Celdas seleccionadas que tienen un turno del sorteo: ligado ({fila}) o un horario escrito a mano que coincide con uno.
function selLigadas() {
  if (!APP.progSel) return [];
  const sel = selCeldas(),
    enl = enlacesManuales([...new Set(sel.map(x => x[1]))]);
  return sel
    .map(([pid, iso]) => {
      const c = celda(pid, iso) || {};
      const fila = c.fila || (enl.get(`${pid}|${iso}`) || {}).id;
      return fila && enMes(iso) ? { pid, iso, fila, nota: c.nota } : null;
    })
    .filter(Boolean);
}

// Quita a las personas seleccionadas de sus turnos del sorteo, sin que el sorteo los marque como sin asignar.
function borrarSoloProg() {
  const l = selLigadas();
  if (!l.length) return;
  cambioProg(() => {
    const q = (progRec().quitados ||= {});
    for (const x of l) {
      ponerCelda(x.pid, x.iso, x.nota ? { nota: x.nota } : null);
      q[`${x.iso}|${x.fila}`] = true;
    }
  });
  toast(
    `${l.length === 1 ? "Turno quitado" : `${l.length} turnos quitados`} solo en la programación: en el sorteo ${l.length === 1 ? "sigue" : "siguen"}, sin persona y en gris oscuro.`
  );
}

/* ---------------- resumen del día ---------------- */
// 1 vuelo, 3 vuelos: el número con su palabra.
const cuantos = (n, a, b) => `${n} ${n === 1 ? a : b}`;

// ["A", "B", "C"] → "A, B y C".
const enLista = l => (l.length > 1 ? `${l.slice(0, -1).join(", ")} y ${l[l.length - 1]}` : l[0] || "");

// Primer y último cuadrito → "05:30 a 07:00".
const deHoraAHora = x => `${SC.hhmm(x[0] * 15)} a ${SC.hhmm(((x[1] + 1) * 15) % 1440)}`;

// Ordena vuelos por hora de salida.
const porSalida = (a, b) => (a.etd ?? 0) - (b.etd ?? 0);

// Fila como se ve en pantalla (se cuenta desde 1).
const nombreFila = r => `Fila ${r + 1}`;

// Varias filas en corto: "Fila 4", "Filas 4–7" o "3 filas".
const rangoFilas = l =>
  l.length === 1
    ? nombreFila(l[0])
    : l[l.length - 1] - l[0] === l.length - 1
      ? `Filas ${l[0] + 1}–${l[l.length - 1] + 1}`
      : cuantos(l.length, "fila", "filas");

// Vuelos que no están, a los que les falta gente o que tienen gente fuera de su hora. Devuelve los que no están (fuera)
// y cuántos tienen algún problema de gente.
function revisarVuelosDelDia(rojo, inf, pide, pend) {
  // --- vuelos: no están, les falta gente o tienen gente fuera de su hora
  const fuera = pide.filter(x => !inf(x).total);
  if (fuera.length > 5)
    rojo.push({
      q: cuantos(fuera.length, "vuelo", "vuelos"),
      t: "No están en el sorteo",
      s: fuera.map(x => x.codigo).join(", "),
      fids: fuera.map(x => x.id)
    });
  else
    fuera.forEach(x =>
      rojo.push({
        q: x.codigo,
        t: "No está en el sorteo",
        s: `Pide ${cuantos(inf(x).reqMax, "persona", "personas")} de ${deHoraAHora(inf(x).ventana)}.`,
        fids: [x.id]
      })
    );
  let gente = 0;
  for (const x of pide) {
    const i = inf(x),
      pp = pend[x.id] || [];
    if (!i.total) {
      gente++;
      continue;
    }
    if (pp.length || i.faltan) {
      gente++;
      const a = Math.min(...pp.map(p => p.ini)),
        b = Math.max(...pp.map(p => p.fin)),
        nom = pp.map(p => nombrePos(x, p.k)).filter(Boolean);
      rojo.push(
        pp.length
          ? {
              q: x.codigo,
              t: `${pp.length === 1 ? "Falta" : "Faltan"} ${cuantos(pp.length, "persona", "personas")} de ${deHoraAHora([a, b])}`,
              s:
                nom.length === pp.length
                  ? `${pp.length === 1 ? "La posición" : "Las posiciones"} ${enLista(nom)} no ${pp.length === 1 ? "tiene" : "tienen"} turno.`
                  : `${cuantos(pp.length, "posición", "posiciones")} sin turno.`,
              fids: [x.id]
            }
          : {
              q: x.codigo,
              t: `Falta gente desde las ${SC.hhmm(i.primFalta * 15)}`,
              s: `En su peor momento tiene ${i.cob} de ${i.reqMax}.`,
              fids: [x.id]
            }
      );
    }
    if (i.fueraHor) {
      gente++;
      rojo.push({
        q: x.codigo,
        t: "Tiene gente fuera de su hora",
        s: `Desde las ${SC.hhmm(i.primFueraHor * 15)}, cuando el vuelo ya no la pide.`,
        fids: [x.id]
      });
    }
  }
  return { fuera, gente };
}

// Lo que avisa la validación de cada fila (capítulo 1), dicho con lo que hay que hacer.
function revisarFilasDelDia({ v, dia, rojo, ama, cod, inf, pide }) {
  // --- filas: lo que avisa la validación (capítulo 1), dicho con lo que hay que hacer
  const dichos = new Set(),
    F = r => dia.filas[r];
  for (const a of v.avisos) {
    const f = F(a.r),
      vf = v.filas[a.r],
      q = nombreFila(a.r),
      filas = [a.r];
    // sin un horario que sirva, sus vuelos quedan por fuera: es el mismo problema, no otro
    const sinTurno = ["horMal", "sinHor", "estado"].includes(a.t) ? [...new Set((f.asig || []).map(x => x.fid))] : [];
    sinTurno.forEach(id => dichos.add(id));
    const afecta = sinTurno.some(cod) ? ` Afecta a ${enLista(sinTurno.map(cod).filter(Boolean))}.` : "";
    if (a.t === "fuera") {
      const ss = [],
        ids = new Set();
      vf.celdas.forEach((c, s) => {
        if (c.fuera) {
          ss.push(s);
          c.fids.forEach(id => {
            ids.add(id);
            dichos.add(id);
          });
        }
      });
      const t = vf.horario.segs,
        ini = Math.min(...t.map(x => x[0])),
        fin = Math.max(...t.map(x => x[1])),
        an = ss.filter(s => s * 15 < ini),
        de_ = ss.filter(s => s * 15 >= fin);
      const H = SC.hhmm,
        tx =
          an.length && !de_.length
            ? `El turno empieza a las ${H(ini)}, pero tiene vuelos desde las ${H(an[0] * 15)}`
            : de_.length && !an.length
              ? `El turno termina a las ${H(fin % 1440)}, pero tiene vuelos hasta las ${H(((de_[de_.length - 1] + 1) * 15) % 1440)}`
              : `El turno es de ${f.horario}, pero tiene vuelos de ${deHoraAHora([ss[0], ss[ss.length - 1]])}`;
      rojo.push({
        q,
        t: tx,
        s: `Afecta a ${enLista([...ids].map(cod))}. Amplía el turno o mueve ${ids.size === 1 ? "el vuelo" : "los vuelos"}.`,
        filas
      });
    } else if (a.t === "horMal")
      rojo.push({
        q,
        t: SC.norm(f.horario || "") ? "El horario está mal escrito" : "No tiene horario",
        s: `${SC.norm(f.horario || "") ? `Dice "${f.horario}". ` : ""}Escríbelo como 05:00 A 13:00.${afecta}`,
        filas
      });
    else if (a.t === "sinHor")
      rojo.push({ q, t: "Tiene vuelos, pero no tiene horario", s: `Escribe el horario del turno.${afecta}`, filas });
    else if (a.t === "estado")
      rojo.push({
        q,
        t: `Está marcada ${vf.horario.texto}, pero tiene vuelos`,
        s: `Quita la marca o mueve los vuelos.${afecta}`,
        filas
      });
    else if (a.t === "enFijo")
      rojo.push({
        q,
        t: "Tiene vuelos que ese puesto no puede llevar",
        s: `Es ${f.fijo.etiqueta || TIPOS_FIJO[f.fijo.tipo]}. Mueve esos vuelos a otra fila.`,
        filas
      });
    else if (a.t === "huerfanas")
      rojo.push({ q, t: "Tiene vuelos que ya no están en el manning", s: "No cuentan. Quítalos de la fila.", filas });
    else if (a.t === "raros")
      rojo.push({ q, t: "Tiene un código que no está en el manning", s: "Revisa lo que está escrito en los cuadritos.", filas });
    else if (a.t === "pasa") {
      const ids = new Set();
      vf.celdas.forEach(c => {
        if (c.pasa) c.fids.forEach(id => ids.add(id));
      });
      ama.push({
        q,
        t: `El ${enLista([...ids].map(cod))} termina 15 min después del turno`,
        s: `El turno es ${f.horario} y no se alarga.`,
        filas
      });
    } else if (a.t === "largo")
      ama.push({ q, t: `Turno de ${hComa(vf.horario.dur / 60)} horas`, s: `${f.horario}. Revisa si lleva horas extras.`, filas });
    else rojo.push({ q, t: a.txt.replace(/^Fila \d+[^:]*: /, ""), s: "", filas });
  }
  pide
    .filter(x => inf(x).fueraTurno && !dichos.has(x.id))
    .forEach(x => rojo.push({ q: x.codigo, t: "Tiene gente fuera de su turno", s: inf(x).fueraTxt, fids: [x.id] }));
  return F;
}

// Personas con dos vuelos a la vez y vuelos cancelados que siguen en el sorteo.
function revisarChoques(d, v, vs, rojo, inf, pide) {
  const choques = choquesDia(d),
    enChoque = new Set(choques.flatMap(c => [c.a, c.b]));
  choques.forEach(c =>
    rojo.push({
      q: nombreFila(c.r),
      t: "Tiene dos vuelos a la vez",
      s: `${c.a} y ${c.b} se cruzan ${c.n * 15} minutos. Mueve uno.`,
      filas: [c.r]
    })
  );
  pide
    .filter(x => inf(x).encimado && !enChoque.has(x.codigo))
    .forEach(x =>
      rojo.push({ q: x.codigo, t: "Una de sus personas tiene otro vuelo a la vez", s: "Mueve uno de los dos.", fids: [x.id] })
    );
  const canc = vs.filter(x => x.cancelado && v.infoV[x.id] && v.infoV[x.id].total);
  canc.forEach(x =>
    rojo.push({ q: x.codigo, t: "Está cancelado, pero sigue en el sorteo", s: "Quítalo de la fila.", fids: [x.id] })
  );
  return { choques, canc };
}

// Turnos sin persona en la programación. Es lo único de la programación que va en este resumen.
function revisarSinPersona(d, dia, rojo, ama, F) {
  // --- turnos sin persona en la programación (es lo único de la programación que va aquí)
  const porHorario = l => {
    const g = new Map();
    l.forEach(r => {
      const h = SC.norm(F(r).horario);
      g.set(h, (g.get(h) || 0) + 1);
    });
    return enLista([...g].map(([h, n]) => (n > 1 || g.size > 1 ? `${n} de ${h}` : h)));
  };

  const sinP = [],
    quit = [];
  dia.filas.forEach((f, r) => {
    if (turnoSinPersona(d, f)) sinP.push(r);
    else if (turnoQuitado(d, f)) quit.push(r);
  });
  if (sinP.length)
    rojo.push({
      q: rangoFilas(sinP),
      t: cuantos(sinP.length, "turno sin persona", "turnos sin persona"),
      s: `${porHorario(sinP)}. Nadie ${sinP.length === 1 ? "lo" : "los"} tiene en la Programación.`,
      filas: sinP
    });
  if (quit.length)
    ama.push({
      q: rangoFilas(quit),
      t: cuantos(quit.length, "turno quitado a propósito", "turnos quitados a propósito"),
      s: `${porHorario(quit)}. Sin persona en la Programación.`,
      filas: quit
    });
  return sinP;
}

// Tránsitos aplicados que el archivo oficial cambió o ya no trae.
function alertasTransitos(d, vs, ama) {
  const tr = avisosTransitos(d);
  tr.forEach(a => {
    const x = vs.find(z => a.k.slice(3) === z.codigo || String(a.vuelo) === String(z.num) || a.vuelo === z.codigo);
    ama.push({
      q: x ? x.codigo : String(a.vuelo),
      t: a.tipo === "falta" ? "Ya no es tránsito" : "El tránsito cambió",
      s:
        a.tipo === "falta"
          ? `Lo aplicaste con ${durTxt(a.antes)} en tierra y el archivo oficial ya no lo trae.`
          : `Lo aplicaste con ${durTxt(a.antes)} en tierra; ahora tiene ${durTxt(a.ahora)}.`,
      fids: x ? [x.id] : null
    });
  });
  return tr;
}

// Vuelos nuevos, cancelados o con otra hora. Si son más de 5 de un tipo, salen juntos.
function alertasNovedades(vs, ama, inf) {
  const est = x =>
      x.excluido || !inf(x) || !inf(x).reqMax
        ? ""
        : inf(x).ok && !inf(x).encimado
          ? " Ya está cubierto."
          : " Todavía no está cubierto.",
    org = o => {
      const t = textoOrigen(o);
      return t ? ` ${t}` : "";
    };
  const nov = [
    [
      vs.filter(x => x.novedad === "NUEVO"),
      "Vuelo nuevo",
      "vuelos nuevos",
      x => `Sale a las ${x.etdTxt}.${est(x)}`,
      x => x.origenNov || { fuente: x.fuente }
    ],
    [vs.filter(x => x.cancelado), "Vuelo cancelado", "vuelos cancelados", x => `Salía a las ${x.etdTxt}.`, x => x.cancelado],
    [
      vs.filter(x => x.cambio && !x.cancelado),
      "Cambió de hora",
      "vuelos que cambiaron de hora",
      x => `Salía a las ${x.cambio.antes} y ahora sale a las ${x.etdTxt}.${est(x)}`,
      x => x.cambio
    ]
  ];
  for (const [l0, t, tt, s, o] of nov) {
    const l = l0.filter(x => !x.excluido).sort(porSalida);
    if (l.length > 5)
      ama.push({
        q: cuantos(l.length, "vuelo", "vuelos"),
        t: `${l.length} ${tt}`,
        s: l
          .map(x => (x.cambio && !x.cancelado ? `${x.codigo} (${x.cambio.antes} → ${x.etdTxt})` : `${x.codigo} (${x.etdTxt})`))
          .join(", "),
        fids: l.map(x => x.id)
      });
    else l.forEach(x => ama.push({ q: x.codigo, t, s: s(x), tit: org(o(x)).trim(), fids: [x.id] }));
  }
}

// Lo que está perfecto: solo lo que de verdad se pudo revisar.
function listaPerfecto({ d, v, dia, vs, ok, inf, pide, turnos, fuera, gente, choques, canc, sinP, tr }) {
  // --- lo que está perfecto: solo lo que de verdad se pudo revisar
  const hay = t => v.avisos.some(a => a.t === t),
    fijos = [
      ...new Set(
        dia.filas.filter(f => f.fijo && SC.up(f.marca) !== "ANTERIOR").map(f => TIPOS_FIJO[f.fijo.tipo] || "Otros puestos")
      )
    ];
  if (pide.length && !fuera.length)
    ok.push(pide.length === 1 ? "El vuelo está en el sorteo" : `Los ${pide.length} vuelos están en el sorteo`);
  if (pide.length && !gente) {
    const n = pide.reduce((a, x) => a + (v.piezas[x.id] || []).length, 0);
    ok.push(`${n === 1 ? "La posición tiene" : `Las ${n} posiciones tienen`} turno`);
  }
  if (turnos) {
    if (!hay("fuera") && !hay("pasa") && !hay("sinHor") && !hay("enFijo")) ok.push("Cada turno alcanza para sus vuelos");
    if (!choques.length && !pide.some(x => inf(x).encimado)) ok.push("Nadie tiene dos vuelos a la vez");
    if (!hay("horMal")) ok.push("Los horarios están bien escritos");
    if (!hay("largo")) ok.push(`Ningún turno llega a ${hComa(+cfg().horasAlerta)} horas`);
    if (hayNombresProg() && !sinP.length) ok.push("Todos los turnos tienen persona");
  }
  if (vs.some(x => x.cancelado) && !canc.length) ok.push("Ningún vuelo cancelado quedó en el sorteo");
  if (fijos.length && !(dia.fijosQuitados || []).length)
    ok.push(
      `${enLista(fijos.map((x, i) => (i ? x.toLowerCase() : x)))} ${fijos.length > 1 ? "tienen sus turnos" : "tiene su turno"}`
    );
  if (Object.keys(APP.rec.transitos || {}).some(k => k.startsWith(d)) && !tr.length)
    ok.push("Los tránsitos aplicados siguen vigentes");
}

// Todo lo que hay que decir del día d, cada cosa una sola vez:
//  rojo = está mal y hay que corregirlo · ama = alerta por revisar · ok = lo que se revisó y está perfecto
// Cada renglón: { q: vuelo o fila, t: qué pasa, s: detalle, fids / filas: a dónde lleva "Ir" }
function datosResumen(d) {
  const v = val(d),
    dia = diaDe(d),
    vs = APP.rec.vuelos[d] || [],
    rojo = [],
    ama = [],
    ok = [];

  const cod = id => (vs.find(x => x.id === id) || {}).codigo || "";
  const vuelos = vs.filter(x => !x.excluido && !x.cancelado && v.infoV[x.id]).sort(porSalida),
    inf = x => v.infoV[x.id];
  const pide = vuelos.filter(x => inf(x).reqMax),
    cubiertos = pide.filter(x => inf(x).ok && !inf(x).encimado).length;
  const pend = {};
  for (const p of v.pendientes) (pend[p.fid] ||= []).push(p);
  const turnos = dia.filas.filter(f => tiempos(f.horario || "")).length;
  let { fuera, gente } = revisarVuelosDelDia(rojo, inf, pide, pend);
  const F = revisarFilasDelDia({ v, dia, rojo, ama, cod, inf, pide });
  const { choques, canc } = revisarChoques(d, v, vs, rojo, inf, pide);
  const sinP = revisarSinPersona(d, dia, rojo, ama, F);
  // --- si en el contador falta gente y nada de lo anterior lo explica, también se dice
  if (!rojo.length) {
    const t = genteDia(d).tramos;
    if (t.length) rojo.push({ q: "Contador", t: "Falta gente", s: `${txtTramos(t)}.` });
  }
  // --- alertas
  if ((dia.fijosQuitados || []).length)
    ama.push({
      q: "Puestos",
      t: `Quitaste ${cuantos(dia.fijosQuitados.length, "puesto fijo", "puestos fijos")} solo este día`,
      s: "Puedes volver a ponerlo debajo del sorteo."
    });
  const tr = alertasTransitos(d, vs, ama);
  alertasNovedades(vs, ama, inf);
  listaPerfecto({ d, v, dia, vs, ok, inf, pide, turnos, fuera, gente, choques, canc, sinP, tr });
  return { rojo, ama, ok, vuelos: pide.length, cubiertos };
}

// Color y texto del botón Resumen: manda el rojo, luego el amarillo y, si no hay nada, el verde.
const tituloResumen = r =>
  r.rojo.length
    ? ["rojo", `${r.rojo.length} ${r.rojo.length === 1 ? "cosa" : "cosas"} por corregir`]
    : r.ama.length
      ? ["ama", `${r.ama.length} ${r.ama.length === 1 ? "alerta" : "alertas"} por revisar`]
      : ["ok", "✓ Todo está perfecto"];

// Botón fijo abajo a la derecha, siempre a la vista: toma el color de lo más grave.
function htmlBotonResumen(d) {
  const [c, t] = tituloResumen(datosResumen(d));
  return (
    `<button class="burbuja-res ${c}" id="bResumenDia" aria-expanded="${!!APP.verResumen}" title="Resumen del día: lo que está mal, las alertas y lo que está perfecto">Resumen · ${c === "ok" ? "todo está perfecto" : t}` +
    `</button>`
  );
}

// Panel del resumen.
function htmlResumenDia(d) {
  const r = datosResumen(d),
    [c, t] = tituloResumen(r),
    av = diaDe(d).avance || "",
    IC = { rojo: "✖", ama: "!", ok: "✓" };
  const sub = [
    r.rojo.length && r.ama.length ? `${r.ama.length} ${r.ama.length === 1 ? "alerta" : "alertas"}` : "",
    !r.vuelos
      ? "Sin vuelos que cubrir"
      : r.cubiertos === r.vuelos
        ? r.vuelos === 1
          ? "El vuelo está cubierto"
          : `Los ${r.vuelos} vuelos están cubiertos`
        : `${r.cubiertos} de ${r.vuelos} vuelos cubiertos`
  ]
    .filter(Boolean)
    .join(" · ");
  const ir = x => {
    const n = (x.fids || x.filas || []).length;
    return n
      ? `<button class="btn claro" ${x.fids ? `data-rfid="${esc(x.fids.join("~"))}"` : `data-rfila="${x.filas.join("~")}"`} aria-label="Ir a ${esc(x.q)}"${n > 1 ? ` title="Cada clic lleva al siguiente (${n})"` : ""}>Ir</button>`
      : "";
  };
  const grupo = (k, tt, l) =>
    l.length
      ? `<h4 class="pr-g ${k}">${tt} (${l.length})</h4>` +
        `${l
          .map(x =>
            k === "ok"
              ? `<div class="pr-i ok"><span class="pr-ic" aria-hidden="true">✓</span><span>${esc(x)}</span></div>`
              : `<div class="pr-i"${x.tit ? ` title="${esc(x.tit)}"` : ""}><span class="pr-ic ${k}" aria-hidden="true">${IC[k]}` +
                `</span><span class="pr-q">${esc(x.q)}</span><span class="pr-x"><b>${esc(x.t)}</b>` +
                `${x.s ? `<small>${esc(x.s)}</small>` : ""}</span>${ir(x)}</div>`
          )
          .join("")}`
      : "";
  const cam = htmlCambiosDia(d);
  return (
    `<div class="panel-res" id="panelResumen" role="region" aria-label="Resumen del día ${+d}">` +
    `<div class="pr-t ${c}"><div><b>${t}</b><span>${sub}</span>` +
    `</div>
      ${r.rojo.length || soloLectura() || !r.vuelos ? "" : av === "revisado" ? `<span>✓ Día revisado</span>` : `<button class="btn prim" id="bResRev">Marcar como revisado</button>`}` +
    `<button class="btn claro" id="bResumenX" title="Cerrar" aria-label="Cerrar">×</button></div>
    <div class="pr-cuerpo">` +
    `${grupo("rojo", "Por corregir", r.rojo)}${grupo("ama", "Alertas", r.ama)}${grupo("ok", "Perfecto", r.ok)}
      ${cam ? `<h4 class="pr-g">Cambios al armar el día</h4><div class="pr-cambios">${cam}</div>` : ""}</div>
    <div class="pr-pie">${txtGrasa(d)}</div></div>`
  );
}

const RES_IR = {}; // renglones que juntan varios: a cuál toca ir

// Abre y cierra el panel; clic en un vuelo o fila lleva a él.
function bindResumenDia(d) {
  const b = $("#bResumenDia");
  if (b)
    b.onclick = () => {
      APP.verResumen = !APP.verResumen;
      if (APP.verResumen) APP.verGrasa = false;
      guardarScroll();
      render();
    };
  const x = $("#bResumenX");
  if (x)
    x.onclick = () => {
      APP.verResumen = false;
      guardarScroll();
      render();
    };
  const m = $("#bResRev");
  if (m)
    m.onclick = () => {
      guardarScroll();
      marcarAvance(d, "revisado");
    };
  // si el renglón junta varios, cada clic lleva al siguiente
  const turno = (e, l) => {
    const k = d + "|" + l.join("~"),
      i = (RES_IR[k] || 0) % l.length;
    RES_IR[k] = i + 1;
    return l[i];
  };
  document.querySelectorAll("#panelResumen [data-rfid]").forEach(
    e =>
      (e.onclick = () => {
        const id = turno(e, e.dataset.rfid.split("~"));
        irAVuelo(d, id);
        setTimeout(() => irAPieza(id), 60);
      })
  );
  document.querySelectorAll("#panelResumen [data-rfila]").forEach(
    e =>
      (e.onclick = () => {
        const f = document.querySelector(`#tablero .fila[data-r="${turno(e, e.dataset.rfila.split("~"))}"]`);
        if (f) {
          f.scrollIntoView({ block: "center", behavior: "smooth" });
          f.classList.remove("destello");
          void f.offsetWidth;
          f.classList.add("destello");
        }
      })
  );
}
