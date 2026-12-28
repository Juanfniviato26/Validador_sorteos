/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 37 · Comparar contado: qué pasó con cada turno
   ──────────────────────────────────────────────────────────────────────────
   Sorteo contra sorteo y programación contra programación, en lenguaje de operación:
     · Sorteo, en pantalla y en el Excel: por persona (personasDia). Quién no vino, quién tomó el turno de quién
       (quedó en el consecutivo que la proyección le daba a otra), cadenas e intercambios, y vuelos que quedaron
       cortos con quién los tenía. contarDia (por consecutivo) queda para quien lo necesite.
       "Proyección: X · 05:00 A 13:00 · cubría A, B, C → Operación: Y · 05:30 A 13:00.
        A lo cubrió Y ✓ · B lo cubrieron Z y W ✖ faltó 1 de 05:30 a 06:45 · C nadie. ¿Y X? Pasó al
        consecutivo 15 / no aparece este día (AUS …)".
     · Programación: por persona y día. En la operación la base cambia el horario al que hizo realmente;
       "su turno lo hizo" = quien ese día quedó con un turno que se cruza con el proyectado y no lo tenía.
   La proyección se interpreta con las mismas reglas que la copia (interpretarFilas sobre la proyección
   leída con el mismo escáner), así se compara igual con igual.
   Usa:  PAREJAS / pedirParejas / filasComunes / normCelda (36), interpretarDia / interpretarFilas (33),
         tiempos (14), vuelosDia, tramos, rangoTxt (34).
   Deja: htmlContadoDia, bindContado, quienesProy, personasDia, contarDia, nombreBonito.
   ══════════════════════════════════════════════════════════════════════════ */

// La proyección leída (capítulo 36) si ya está lista para la versión actual; si no, la pide.
function proyLista(tipo) {
  const c = PAREJAS.proy[tipo];
  if (c && c.firma === firmaProy()) return c.datos;
  pedirParejas(tipo);
  return null;
}

const nomFila = f =>
  f.ant
    ? "fila del día anterior"
    : f.per && f.per.p
      ? f.per.p.nombre
      : f.nombre && SC.up(f.nombre) !== "SIN ASIGNAR"
        ? f.nombre
        : `consecutivo ${f.consec || "?"}`;

const llavePer = f =>
  f.per && f.per.p ? "P:" + f.per.p.id : f.nombre && SC.up(f.nombre) !== "SIN ASIGNAR" ? "N:" + normNombre(f.nombre) : "";
const vuelosFila = f => [...new Set(f.piezas.filter(p => p.tipo === "vuelo").map(p => p.fid))];

// Quiénes cubrían cada vuelo en la proyección (para la tabla Por vuelo): { fid: [nombres] } o null si no está lista.
function quienesProy(d) {
  const P = proyLista("sorteo");
  if (!P || !P.dias || !P.dias[d]) return null;
  const IP = interpretarFilas(d, P.dias[d]),
    out = {};
  IP.filas.forEach(f => vuelosFila(f).forEach(fid => (out[fid] ||= new Set()).add(nomFila(f))));
  for (const k in out) out[k] = [...out[k]];
  return out;
}

// Lo común a contar un día por fila (contarDia) y por persona (personasDia): proyección e interpretación de las
// dos copias, estado de cada vuelo en la operación, dónde quedó cada persona y su novedad de la programación.
function baseCmpDia(d) {
  const P = proyLista("sorteo");
  const I = interpretarDia(d);
  if (!P || !I || !P.dias || !P.dias[d]) return null;
  const B = { P, I };
  const IP = interpretarFilas(d, P.dias[d]);
  const vs = vuelosDia(d).filter(x => !x.cancelado && !x.excluido),
    porId = Object.fromEntries(vs.map(v => [v.id, v]));
  // cobertura en la operación por vuelo (sin OJT) y quiénes lo cubrieron
  const cubren = {};
  I.filas.forEach(f => vuelosFila(f).forEach(fid => (cubren[fid] ||= new Set()).add(nomFila(f))));
  const estadoV = fid => {
    const v = porId[fid];
    if (!v) return { ok: true, det: "" };
    const need = v.need || [],
      op = I.conteo[fid] || [],
      menos = tramos(s => (op[s] || 0) < (need[s] || 0));
    if (!menos.length) return { ok: true, det: "completo", faltas: [] };
    const faltas = menos.map(([a, b]) => ({
      n: Math.max(...need.slice(a, b + 1)) - Math.min(...op.slice(a, b + 1)),
      rango: rangoTxt(a, b)
    }));
    return { ok: false, det: faltas.map(x => `faltó ${x.n} de ${x.rango}`).join(" · "), faltas };
  };
  const vueloTxt = fid => {
    const e = estadoV(fid),
      q = [...(cubren[fid] || [])];
    return {
      codigo: (porId[fid] || {}).codigo || "?",
      quien: q.length ? q.join(", ") : "nadie",
      ok: e.ok && q.length > 0,
      det: q.length ? e.det : "quedó sin cubrir"
    };
  };
  // dónde quedó cada persona en la operación
  const enOper = new Map();
  I.filas.forEach((f, i) => {
    const k = llavePer(f);
    if (k && !f.ant) enOper.set(k, { f, i });
  });
  const progOp = opProgPersonas(),
    iso = fechaISO(APP.rec.mes, d);
  const novedadDe = f => {
    if (!progOp || !f.per || !f.per.p) return "";
    const x = progOp.filas.find(r => r.p && r.p.id === f.per.p.id);
    const c = x && x.celdas[iso];
    return c ? c.t : "";
  };
  const kP = filasComunes("sorteo", P.dias[d]),
    kO = filasComunes("sorteo", opRec().sorteo.dias[d]);
  return Object.assign(B, { IP, porId, cubren, estadoV, vueloTxt, enOper, novedadDe, kP, kO });
}

// Historias del sorteo de un día, por fila: [{ tipo, titulo, proy, oper, vuelos:[{codigo, quien, ok, det}], extra, donde, idx }]
function contarDia(d) {
  const X = baseCmpDia(d);
  if (!X) return null;
  const { P, I, IP, porId, vueloTxt, enOper, novedadDe } = X;
  // parejas por consecutivo (mismas llaves del capítulo 36)
  const { kP, kO } = X;
  const mapO = new Map(kO.map(x => [x.llave, x.idx])),
    vistas = new Set(),
    out = [];
  const lado = f => ({
    quien: f.per && f.per.p ? f.per.p.nombre : f.nombre && SC.up(f.nombre) !== "SIN ASIGNAR" ? f.nombre : "sin nombre",
    horario: f.horario || "sin horario",
    vuelos: vuelosFila(f)
      .map(fid => (porId[fid] || {}).codigo)
      .filter(Boolean)
  });
  for (const kp of kP) {
    const fp = IP.filas[kp.idx];
    if (fp.ant) continue;
    const oi = mapO.get(kp.llave);
    const fo = oi === undefined ? null : I.filas[oi];
    if (oi !== undefined) vistas.add(kp.llave);
    const vP = vuelosFila(fp);
    if (!fo) {
      if (!fp.horario) continue;
      out.push({
        tipo: "quitada",
        titulo: `Consecutivo ${fp.consec}`,
        proy: lado(fp),
        oper: null,
        vuelos: vP.map(vueloTxt),
        extra: [],
        idx: null
      });
      continue;
    }
    const cambiaPer = llavePer(fp) !== llavePer(fo),
      cambiaTur = normCelda(fp.horario) !== normCelda(fo.horario);
    const vO = vuelosFila(fo),
      cambiaV = vP.length !== vO.length || vP.some(x => !vO.includes(x));
    if (!cambiaPer && !cambiaTur && !cambiaV) continue;
    const tipo = cambiaPer && cambiaTur ? "ambos" : cambiaPer ? "persona" : cambiaTur ? "turno" : "vuelos";
    const titulo = `Consecutivo ${fp.consec}`;
    const extra = [];
    const nuevos = vO
      .filter(x => !vP.includes(x))
      .map(fid => (porId[fid] || {}).codigo)
      .filter(Boolean);
    if (nuevos.length) extra.push(`En la operación además cubrió ${nuevos.join(", ")}.`);
    if (cambiaPer && llavePer(fp)) {
      const e = enOper.get(llavePer(fp));
      if (e)
        extra.push(`¿Y ${nomFila(fp)}? Pasó al consecutivo ${e.f.consec || e.i + 1}, turno ${e.f.horario || "sin horario"}.`);
      else {
        const nv = novedadDe(fp);
        extra.push(`¿Y ${nomFila(fp)}? No aparece en la operación de este día${nv ? ` (programación: ${nv})` : ""}.`);
      }
    }
    out.push({ tipo, titulo, proy: lado(fp), oper: lado(fo), vuelos: vP.map(vueloTxt), extra, idx: oi });
  }
  for (const ko of kO) {
    if (vistas.has(ko.llave)) continue;
    const fo = I.filas[ko.idx];
    if (fo.ant || (!fo.horario && !fo.piezas.length)) continue;
    out.push({
      tipo: "nueva",
      titulo: fo.consec ? `Consecutivo ${fo.consec}` : "Fila sin consecutivo",
      proy: null,
      oper: lado(fo),
      vuelos: [],
      extra: [],
      idx: ko.idx
    });
  }
  return out;
}

// Nombre en mayúscula inicial ("ANA MARIA PEREZ RUIZ" → "Ana Maria Perez Ruiz"). No se acorta: el personal
// trae los nombres en distinto orden (nombre-apellido o apellido-nombre) y acortar podría dejar el apellido equivocado.
const nombreBonito = n =>
  String(n || "")
    .toLowerCase()
    .replace(/(^|[\s-])(\S)/g, (m, a, c) => a + c.toUpperCase());

// Cambios del sorteo de un día, por persona (la relación por nombres, no por consecutivo):
//   personas: [{ llave, nombre, proy, oper, que, tomo, loHizo, novedad, efecto:[{txt, malo}], idx }] (solo las que cambiaron)
//   cadenas:  [{ tipo: "cadena" | "intercambio" | "rotacion", llaves:[A, B, C] }]  → B tomó el turno de A, C el de B
//   cortos:   [{ codigo, faltas:[{n, rango}], tenian:[nombres], sinCubrir }]
// "Tomó el turno de": en la operación quedó en el consecutivo que la proyección le daba a otra persona.
function personasDia(d, X = baseCmpDia(d)) {
  // X: para las pruebas, una base ya armada
  if (!X) return null;
  const { I, IP, porId, estadoV, cubren, novedadDe, kP, kO } = X;
  const mapO = new Map(kO.map(x => [x.llave, x.idx])),
    cod = fid => (porId[fid] || {}).codigo || "?";
  const gente = new Map();
  // una fila sin nombre se sigue por su consecutivo, para no perderla ("Sin nombre · consecutivo 7")
  const llaveDe = f => llavePer(f) || (f.consec ? "F:" + SC.up(f.consec) : "");
  const per = f => {
    const k = llaveDe(f);
    if (!k || f.ant) return null;
    if (!gente.has(k))
      gente.set(k, {
        llave: k,
        nombre: k.startsWith("F:") ? `Sin nombre · consecutivo ${f.consec}` : nombreBonito(nomFila(f)),
        sinNombre: k.startsWith("F:")
      });
    return gente.get(k);
  };
  const lado = (f, i) => ({
    horario: f.horario || "sin horario",
    vuelos: vuelosFila(f),
    consec: SC.up(f.consec || ""),
    idx: i,
    f
  });
  IP.filas.forEach((f, i) => {
    const p = per(f);
    if (p && !p.proy) p.proy = lado(f, i);
  });
  I.filas.forEach((f, i) => {
    const p = per(f);
    if (p && !p.oper) p.oper = lado(f, i);
  });
  const tomo = new Map(),
    loHizo = new Map();
  for (const kp of kP) {
    const fp = IP.filas[kp.idx];
    if (fp.ant) continue;
    const oi = mapO.get(kp.llave);
    if (oi === undefined) continue;
    const a = llavePer(fp),
      b = llavePer(I.filas[oi]); // solo entre personas con nombre
    if (a && b && a !== b) {
      loHizo.set(a, b);
      tomo.set(b, a);
    }
  }
  const nom = k => (gente.get(k) || {}).nombre || "otra persona";
  const corto = fid => {
    const e = estadoV(fid);
    return !e.ok || !(cubren[fid] && cubren[fid].size);
  };
  const personas = [];
  for (const p of gente.values()) {
    const { proy: P, oper: O } = p,
      efecto = [];
    p.tomo = tomo.get(p.llave) || null;
    p.loHizo = loHizo.get(p.llave) || null;
    p.novedad = P && !O ? novedadDe(P.f) : "";
    const vP = P ? P.vuelos : [],
      vO = O ? O.vuelos : [];
    if (P && O && !p.tomo && !p.loHizo && P.consec === O.consec) {
      const cambiaH = normCelda(P.horario) !== normCelda(O.horario),
        cambiaV = vP.length !== vO.length || vP.some(x => !vO.includes(x));
      if (!cambiaH && !cambiaV) continue; // hizo lo proyectado
      p.que = cambiaH ? "Cambió el horario" : "Cambiaron sus vuelos";
    } else if (P && O) p.que = p.tomo ? `Tomó el turno de ${nom(p.tomo)}` : "Pasó a otro turno";
    else if (P) p.que = p.sinNombre ? "La base quitó la fila" : "No trabajó";
    else
      p.que = p.sinNombre
        ? "Fila nueva en la operación"
        : p.tomo
          ? `No estaba proyectado · tomó el turno de ${nom(p.tomo)}`
          : "No estaba proyectado";
    // efecto en vuelos: lo que dejó, lo que no cubrió del turno que tomó, lo que sumó
    vP.filter(f => !vO.includes(f)).forEach(f =>
      efecto.push(corto(f) ? { txt: `Dejó ${cod(f)} y quedó corto`, malo: true } : { txt: `Dejó ${cod(f)}; lo cubrieron otros` })
    );
    if (p.tomo) {
      const dueño = gente.get(p.tomo),
        vD = dueño && dueño.proy ? dueño.proy.vuelos : [];
      vD.filter(f => !vP.includes(f)).forEach(f =>
        efecto.push(
          vO.includes(f)
            ? { txt: `Cubrió ${cod(f)}` }
            : corto(f)
              ? { txt: `No cubrió ${cod(f)} y quedó corto`, malo: true }
              : { txt: `No cubrió ${cod(f)}; lo cubrieron otros` }
        )
      );
    }
    vO.filter(f => !vP.includes(f) && !(p.tomo && ((gente.get(p.tomo) || {}).proy || { vuelos: [] }).vuelos.includes(f))).forEach(
      f => efecto.push({ txt: `Sumó ${cod(f)}` })
    );
    p.efecto = efecto;
    p.idx = O ? O.idx : null;
    personas.push(p);
  }
  // cadenas: empiezan en quien dejó su turno sin tomar el de otro; lo que queda son intercambios o rotaciones
  const cadenas = [],
    visto = new Set();
  for (const a of loHizo.keys()) {
    if (tomo.has(a)) continue;
    const ll = [a];
    let x = a;
    visto.add(a);
    while (loHizo.has(x) && !visto.has(loHizo.get(x))) {
      x = loHizo.get(x);
      ll.push(x);
      visto.add(x);
    }
    cadenas.push({ tipo: "cadena", llaves: ll });
  }
  for (const a of loHizo.keys()) {
    if (visto.has(a)) continue;
    const ll = [a];
    let x = a;
    visto.add(a);
    while (loHizo.has(x) && !visto.has(loHizo.get(x))) {
      x = loHizo.get(x);
      ll.push(x);
      visto.add(x);
    }
    cadenas.push({ tipo: ll.length === 2 ? "intercambio" : "rotacion", llaves: ll });
  }
  // vuelos de la proyección que quedaron cortos en la operación, con quién los tenía
  const tenian = {};
  IP.filas.forEach(f => {
    if (f.ant) return;
    vuelosFila(f).forEach(fid => (tenian[fid] ||= []).push(f));
  });
  const cortos = Object.keys(tenian)
    .filter(corto)
    .map(fid => {
      const quienes = tenian[fid]
        .filter(f => {
          const g = gente.get(llaveDe(f));
          return g && !(g.oper && g.oper.vuelos.includes(fid));
        })
        .map(f => {
          const g = gente.get(llaveDe(f));
          return g.sinNombre ? `el consecutivo ${f.consec}` : g.nombre;
        });
      const e = estadoV(fid);
      return {
        codigo: cod(fid),
        faltas: e.faltas || [],
        tenian: [...new Set(quienes)],
        sinCubrir: !(cubren[fid] && cubren[fid].size)
      };
    })
    .sort((a, b) => a.codigo.localeCompare(b.codigo));
  const orden = p =>
    p.que === "No trabajó" ? 0 : p.tomo ? 1 : p.que.startsWith("No estaba") ? 2 : p.que === "Pasó a otro turno" ? 3 : 4;
  personas.sort(
    (a, b) => a.sinNombre - b.sinNombre || orden(a) - orden(b) || a.nombre.localeCompare(b.nombre, "es", { numeric: true })
  );
  return { personas, cadenas, cortos, gente };
}

// Cambios de la programación: por persona y día. [{ iso, nombre, proy, oper, que, idx }] (solo proyección → operación)
function contarProg() {
  const P = proyLista("prog"),
    op = opRec().prog;
  if (!P || !op || !op.filas) return null;
  const clase = t => {
    const L = leerDia(t);
    return L.clase === "curso" ? (L.t ? "turno" : "otro") : L.clase;
  }; // aquí un curso con horas cuenta como turno
  const kP = filasComunes("prog", P.filas),
    kO = filasComunes("prog", op.filas),
    mapP = new Map(kP.map(x => [x.llave, x]));
  const pares = kO.map(o => ({ o, p: mapP.get(o.llave) || null }));
  const out = [];
  for (const iso of diasDelMes().map(d => fechaISO(APP.rec.mes, d))) {
    const dia = pares
      .map(({ o, p }) => ({
        nombre: o.nombre || o.etq,
        idx: o.idx,
        tp: p ? p.celdas["d" + iso] || "" : "",
        to: o.celdas["d" + iso] || ""
      }))
      .map(x => Object.assign(x, { cp: clase(x.tp), co: clase(x.to), Tp: leerDia(x.tp).t, To: leerDia(x.to).t }));
    const cambiados = dia.filter(x => normCelda(x.tp) !== normCelda(x.to));
    for (const x of cambiados) {
      const que =
        x.co === "ausencia"
          ? "Ausencia"
          : x.cp === "turno" && x.co === "turno"
            ? "Cambió de turno"
            : x.cp === "ausencia" && x.co === "turno"
              ? "Trabajó (tenía novedad en la proyección)"
              : x.cp !== "turno" && x.co === "turno"
                ? "Trabajó (no estaba proyectado)"
                : x.cp === "turno" && x.co === "descanso"
                  ? "Quedó en descanso"
                  : x.cp === "turno" && x.co === "vacio"
                    ? "Sin turno en la operación"
                    : "Cambió";
      out.push({
        iso,
        nombre: x.nombre,
        proy: x.tp || "vacío",
        oper: x.to || "vacío",
        que,
        idx: x.idx,
        llave: pares.find(z => z.o.idx === x.idx).o,
        sinPareja: !pares.find(z => z.o.idx === x.idx).p
      });
    }
  }
  return out;
}

/* ---------------- pantalla ---------------- */
// Pantalla: quién reemplazó a quién, detalle por persona y vuelos que quedaron cortos.
function htmlContadoDia(d, X) {
  // X: solo para pruebas (personasDia)
  const tit =
    `<h3>Qué pasó con cada persona <span>lo proyectado contra lo que hizo la operación: quién no vino, quién tomó el turno de quién y qué vuelos quedaron cortos</span>` +
    `</h3>`;
  const H = personasDia(d, X);
  if (!H)
    return (
      `<div class="panel">${tit}<p class="nota" style="margin:8px 12px">` +
      `${opRec().sorteo && opRec().sorteo.dias && opRec().sorteo.dias[d] ? "Preparando la comparación…" : "La copia no tiene este día."}` +
      `</p></div>`
    );
  if (!H.personas.length && !H.cortos.length)
    return (
      `<div class="panel">${tit}<p class="nota" style="margin:8px 12px">` +
      `${chipC("completo", "Igual")} Cada persona hizo el turno proyectado.</p></div>`
    );
  const g = k => H.gente.get(k) || { nombre: "?" };
  const hor = l => (l ? esc(l.horario.replace(/\s*A\s*/i, "–")) : "");
  const nodo = (k, i, ll, ciclo) => {
    const p = g(k),
      prev = i ? g(ll[i - 1]) : ciclo ? g(ll[ll.length - 1]) : null; // en un intercambio el primero tomó el turno del último
    const abajo = !p.oper
      ? `<span class="cad-mal">No aparece en la operación${p.novedad ? ` · ${esc(p.novedad)}` : ""}</span>`
      : prev
        ? `Trabajó <b>${hor(p.oper)}</b>, el turno de ${esc(prev.nombre)}`
        : `Trabajó <b>${hor(p.oper)}</b>`;
    return (
      `<div class="cad-n"${p.idx !== null && p.idx !== undefined ? ` data-contidx="${p.idx}" tabindex="0" role="button"` : ""}>` +
      `<b class="cad-nom">${esc(p.nombre)}</b>
      <span>${p.proy ? `Proyectado ${hor(p.proy)}` : "No estaba proyectado este día"}</span><span>${abajo}` +
      `</span></div>`
    );
  };
  const flecha =
    `<span class="cad-f" aria-hidden="true">` +
    `<svg width="28" height="16" viewBox="0 0 28 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M26 8H2M8 2L2 8l6 6"/></svg></span>`;
  const frase = c => {
    const ll = c.llaves.map(g);
    if (c.tipo === "intercambio") return `${esc(ll[0].nombre)} y ${esc(ll[1].nombre)} se cambiaron el turno.`;
    if (c.tipo === "rotacion") return `${ll.map(x => esc(x.nombre)).join(", ")} rotaron sus turnos.`;
    const f0 = ll[0].oper ? `${esc(ll[0].nombre)} pasó a otro turno.` : `${esc(ll[0].nombre)} no trabajó.`;
    return [f0, ...ll.slice(1).map((x, i) => `${esc(x.nombre)} tomó el turno de ${esc(ll[i].nombre)}.`)].join(" ");
  };
  const cadenas = H.cadenas
    .map(
      c =>
        `<div class="cad"><p>${frase(c)}</p><div class="cad-fila">` +
        `${c.llaves.map((k, i, ll) => (i ? flecha : "") + nodo(k, i, ll, c.tipo !== "cadena")).join("")}</div></div>`
    )
    .join("");
  const filas = H.personas
    .map(
      p =>
        `<tr><th scope="row">` +
        `${p.idx !== null && p.idx !== undefined ? `<a href="#" data-contidx="${p.idx}">${esc(p.nombre)}</a>` : esc(p.nombre)}` +
        `</th>
      <td>` +
        `${p.proy ? `${hor(p.proy)}<br><small>${esc(vuelosTxt(d, p.proy.vuelos))}</small>` : `<span class="sub">No proyectado</span>`}` +
        `</td>
      <td>` +
        `${
          p.oper
            ? `<b>${hor(p.oper)}</b><br><small>${esc(vuelosTxt(d, p.oper.vuelos))}</small>`
            : `<span class="cad-mal">${p.sinNombre ? "Ya no está" : "No trabajó"}${p.novedad ? ` · ${esc(p.novedad)}` : ""}` +
              `</span>`
        }` +
        `</td>
      <td>${esc(p.que)}</td>
      <td>` +
        `${p.efecto.length ? p.efecto.map(e => `<div class="${e.malo ? "cad-mal" : ""}">${esc(e.txt)}</div>`).join("") : `<span class="sub">Sin cambio en vuelos</span>`}` +
        `</td></tr>`
    )
    .join("");
  const cortos = H.cortos
    .map(
      c =>
        `<li><b>${esc(c.codigo)}` +
        `</b> · ${c.sinCubrir ? "quedó sin cubrir" : c.faltas.map(f => `${f.n} ${f.n === 1 ? "persona" : "personas"} menos de ${f.rango}`).join(" · ")}${c.tenian.length ? ` · lo tenía ${esc(c.tenian.join(" y "))}` : ""}` +
        `</li>`
    )
    .join("");
  const resumen = [
    `${H.personas.length} ${H.personas.length === 1 ? "persona con cambios" : "personas con cambios"}`,
    H.cortos.length
      ? `${H.cortos.length} ${H.cortos.length === 1 ? "vuelo quedó corto" : "vuelos quedaron cortos"}`
      : "vuelos cubiertos"
  ].join(" · ");
  return (
    `<div class="panel cad-panel">${tit}<p class="nota" style="margin:6px 12px">` +
    `${H.cortos.length ? chipC("menos", resumen) : chipC("completo", resumen)} · clic en un nombre para verlo en Operación.</p>
    ${
      cadenas
        ? `<h4 class="cad-h">Quién reemplazó a quién</h4><div class="cad-lista">${cadenas}</div>` +
          `<p class="nota cad-nota">La flecha se lee "tomó el turno de".</p>`
        : ""
    }
    ${
      filas
        ? `<h4 class="cad-h">Detalle por persona</h4><div class="desliza" style="max-height:none">` +
          `<table class="t-cmp cad-t"><thead><tr><th>Persona</th><th>Proyección</th><th>Operación</th><th>Qué pasó</th>` +
          `<th>Efecto en vuelos</th></tr></thead><tbody>${filas}</tbody></table></div>`
        : ""
    }
    ${cortos ? `<div class="cad-cortos"><h4>Vuelos que quedaron cortos</h4><ul>${cortos}</ul></div>` : ""}` +
    `</div>`
  );
}

// Códigos de vuelo de una lista de ids de un día.
function vuelosTxt(d, fids) {
  const vs = vuelosDia(d),
    c = fids.map(f => (vs.find(v => v.id === f) || {}).codigo).filter(Boolean);
  return c.length ? c.join(", ") : "sin vuelos";
}

function bindContado(main, tipo) {
  main.querySelectorAll("[data-contidx]").forEach(c => {
    const ir = e => {
      if (e) e.preventDefault();
      const i = +c.dataset.contidx;
      APP.capa = "oper";
      render();
      setTimeout(() => irAFilaOper(i), 60);
    };
    c.onclick = ir;
    if (c.getAttribute("role") === "button")
      c.onkeydown = e => {
        if (e.key === "Enter" || e.key === " ") ir(e);
      };
  });
  main.querySelectorAll("[data-contp]").forEach(
    c =>
      (c.onclick = () => {
        const i = +c.dataset.contp,
          iso = c.dataset.contiso;
        APP.capaProg = "oper";
        render();
        setTimeout(() => {
          const f = document.querySelectorAll("#gridP tbody:first-of-type tr")[i];
          const td = f && (f.querySelector(`td[data-iso="${iso}"]`) || f);
          if (td) {
            td.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
            td.classList.remove("destello");
            void td.offsetWidth;
            td.classList.add("destello");
          }
        }, 60);
      })
  );
}

// Hoja del Excel de la comparación con las historias (después de hojaCambiosCelda, que deja lista la proyección leída).
function hojaContado(wb, hoja) {
  const ws = hoja(
    "QUÉ PASÓ",
    [
      "COPIA",
      "DÍA",
      "PERSONA / VUELO",
      "QUÉ PASÓ",
      "PROYECCIÓN",
      "OPERACIÓN",
      "EFECTO EN VUELOS / VUELOS (OPERACIÓN)",
      "QUIÉN TOMÓ QUÉ TURNO / NOTAS"
    ],
    [13, 8, 30, 26, 44, 44, 60, 50]
  );
  // sorteo: por persona (quién tomó el turno de quién) y, al final de cada día, los vuelos que quedaron cortos
  const ladoP = (d, l) => (l ? `${l.horario} · ${vuelosTxt(d, l.vuelos)}` : "—");
  for (const d of diasDelMes()) {
    const H = personasDia(d);
    if (!H) continue;
    const nom = k => (H.gente.get(k) || {}).nombre || "";
    H.personas.forEach(p =>
      ws.addRow([
        "Sorteo",
        +d,
        p.nombre,
        p.que,
        ladoP(d, p.proy),
        p.oper ? ladoP(d, p.oper) : `${p.sinNombre ? "Ya no está" : "No trabajó"}${p.novedad ? ` (${p.novedad})` : ""}`,
        p.efecto.map(e => e.txt).join(" · ") || "Sin cambio en vuelos",
        [p.tomo ? `Tomó el turno de ${nom(p.tomo)}` : "", p.loHizo ? `Su turno lo hizo ${nom(p.loHizo)}` : ""]
          .filter(Boolean)
          .join(" · ")
      ])
    );
    H.cortos.forEach(c =>
      ws.addRow([
        "Sorteo",
        +d,
        c.codigo,
        "Vuelo quedó corto",
        "",
        "",
        c.sinCubrir ? "Quedó sin cubrir" : c.faltas.map(f => `${f.n} menos de ${f.rango}`).join(" · "),
        c.tenian.length ? `Lo tenía ${c.tenian.join(" y ")}` : ""
      ])
    );
  }
  const vs = vuelosSorteoPorPersona();
  [...(contarProg() || [])]
    .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.iso.localeCompare(b.iso))
    .forEach(x => ws.addRow(["Programación", +x.iso.slice(8), x.nombre, x.que, x.proy, x.oper, ...vuelosCambioProg(x, vs)]));
}
