/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 39 · Cruce sorteo–programación y detalle de una celda
   ──────────────────────────────────────────────────────────────────────────
   La cadena "nombre en la programación → persona ← nombre en el sorteo → fila → vuelos" se verifica con
   datos independientes, para que un nombre mal reconocido no pase en silencio:
     · Llave única de persona: id del personal (programación por cédula/código/nombre; sorteo por nombre
       con las reglas de nombres cortos). Sin personal: el nombre normalizado.
     · El horario confirma el nombre: la fila del sorteo debe tener el mismo horario que la programación
       de la base ese día. Si no, Revisar. También: persona con turno sin fila en el sorteo, persona en dos
       filas, persona en el sorteo con D o ausencia en la programación.
     · Vuelo por número Y hora: entre los vuelos del día con ese número, el que cubre la franja del cuadrito.
   Y al hacer clic en una celda de Comparar (programación): ventana con el turno y los vuelos proyectados
   contra el turno y los vuelos de la operación, con la marca del cruce.
   Usa:  interpretarDia (33), opProgPersonas (33), llavePer / vuelosFila (37), vuelosSorteoPorPersona,
         llaveProgFila, proyProgPorFila, claseProg (38), dialogo (04).
   Deja: elegirVuelo, cruceDia, cruceMes, cruceRevisar, abrirDetalleProg, bindDetalleProg.
   ══════════════════════════════════════════════════════════════════════════ */

// Entre varios vuelos con el mismo número, el que cubre la franja s; si ninguno, el más cercano.
function elegirVuelo(cands, s) {
  if (!cands || !cands.length) return null;
  if (cands.length === 1) return cands[0];
  let mejor = null,
    dist = Infinity;
  for (const v of cands) {
    const slots = [];
    SC.piezas(v).forEach(p => p.slots.forEach(x => slots.push(x)));
    if (slots.includes(s)) return v;
    const dd = slots.length ? Math.min(...slots.map(x => Math.abs(x - s))) : Infinity;
    if (dd < dist) {
      dist = dd;
      mejor = v;
    }
  }
  return mejor || cands[0];
}

// Mismo horario (inicio y fin) entre dos textos.
const mismoHorario = (a, b) => {
  const A = leerDia(a).curso ? leerDia(leerDia(a).turno).t : leerDia(a).t,
    B = leerDia(b).curso ? leerDia(leerDia(b).turno).t : leerDia(b).t;
  return !!(A && B && A.ini === B.ini && A.fin % 1440 === B.fin % 1440);
};

// Cruce de un día: { filas: { idx: { estado, txt } }, sinFila: [{ nombre, t }], n } (null si falta una copia).
function cruceDia(d) {
  const I = interpretarDia(d),
    X = opProgPersonas();
  if (!I || !X) return null;
  const iso = fechaISO(APP.rec.mes, d);
  const prog = new Map();
  X.filas.forEach(f => {
    const k = llaveProgFila(f);
    if (k) prog.set(k, { f, c: f.celdas[iso] || null });
  });
  const veces = new Map();
  I.filas.forEach((f, i) => {
    if (f.ant) return;
    const k = llavePer(f);
    if (k) (veces.get(k) || veces.set(k, []).get(k)).push(i);
  });
  const out = { filas: {}, sinFila: [], n: { confirmado: 0, distinto: 0, novedad: 0, repetido: 0, sinFila: 0, sinProg: 0 } };
  for (const [k, idxs] of veces) {
    const P = prog.get(k),
      t = P && P.c ? P.c.t : "",
      cl = claseProg(t);
    idxs.forEach(i => {
      const f = I.filas[i];
      let e;
      if (idxs.length > 1)
        e = {
          estado: "repetido",
          txt: `aparece ${idxs.length} veces en el sorteo (consecutivos ${idxs.map(j => I.filas[j].consec || j + 1).join(", ")}).`
        };
      else if (!P) e = { estado: "sinProg", txt: "no está en la programación de la base." };
      else if (cl === "turno")
        e = mismoHorario(f.horario, t)
          ? { estado: "confirmado", txt: "confirmado con la programación." }
          : { estado: "distinto", txt: `en el sorteo tiene ${f.horario || "sin horario"} y en la programación ${t}.` };
      else e = { estado: "novedad", txt: `está en el sorteo, pero en la programación tiene ${t || "la celda vacía"}.` };
      out.filas[i] = e;
      out.n[e.estado]++;
    });
  }
  for (const [k, P] of prog)
    if (P.c && claseProg(P.c.t) === "turno" && !veces.has(k)) {
      out.sinFila.push({ nombre: P.f.nombre, t: P.c.t });
      out.n.sinFila++;
    }
  return out;
}

// Suma del mes (días que están en las dos copias).
function cruceMes() {
  const op = opRec().sorteo;
  if (!op || !op.dias || !opProgPersonas()) return null;
  const n = { confirmado: 0, distinto: 0, novedad: 0, repetido: 0, sinFila: 0, sinProg: 0 };
  Object.keys(op.dias).forEach(d => {
    const C = cruceDia(d);
    if (C) for (const k in n) n[k] += C.n[k];
  });
  return n;
}

// Resumen en una línea del cruce entre el sorteo y la programación de la base.
const resumenCruce = n => {
  const tot = n.confirmado + n.distinto + n.novedad + n.repetido + n.sinFila;
  return `Cruce sorteo–programación: ${n.confirmado} de ${tot} turnos confirmados (${tot ? Math.round((n.confirmado / tot) * 100) : 0} %) · ${n.distinto} con horario distinto · ${n.sinFila} con turno y sin fila en el sorteo · ${n.novedad} en el sorteo con D, ausencia o vacío · ${n.repetido} filas repetidas`;
};

// Avisos del cruce para la burbuja de la operación del día.
function cruceRevisar(d) {
  const C = cruceDia(d),
    I = interpretarDia(d);
  if (!C || !I) return [];
  const out = [];
  for (const [i, e] of Object.entries(C.filas))
    if (e.estado !== "confirmado" && e.estado !== "sinProg") {
      const f = I.filas[+i];
      out.push({
        fila: +i,
        quien: `Fila ${f.consec || +i + 1} (${(f.per && f.per.p && f.per.p.nombre) || f.nombre})`,
        txt: `Cruce con la programación: ${e.txt}`
      });
    }
  C.sinFila.forEach(x =>
    out.push({ fila: "", quien: x.nombre, txt: `Cruce con la programación: tiene ${x.t} y no aparece en el sorteo de este día.` })
  );
  return out;
}

/* ---------------- ventana de detalle (Comparar de la programación) ---------------- */
// Ventana de detalle de una celda de Comparar: turno y vuelos proyectados contra los de la operación.
function abrirDetalleProg(i, iso) {
  const X = opProgPersonas(),
    f = X && X.filas[i];
  if (!f) return;
  const d = iso.slice(8),
    proyX = proyProgPorFila(),
    tp = (proyX && proyX[i] && proyX[i][iso]) || "",
    to = (f.celdas[iso] || {}).t || "";
  const vs = vuelosSorteoPorPersona(),
    V = vs(llaveProgFila(f), iso) || {};
  const porId = Object.fromEntries(vuelosDia(d).map(v => [v.id, v]));
  const idsP = (V.P && V.P.fids) || [],
    idsO = (V.O && V.O.fids) || [];
  const C = cruceDia(d),
    cr = V.O && C ? C.filas[V.O.idx] : null;
  const cambio =
    normCelda(tp) === normCelda(to)
      ? "Igual a la proyección"
      : {
          "cmp-aus": "Ausencia",
          "cmp-nuevo": "Trabajó sin estar proyectado",
          "cmp-desc": "Quedó en descanso o sin turno",
          "cmp-turno": "Cambió el turno"
        }[claseCambioProg(tp, to)];
  const fila = (fid, marca) => {
    const v = porId[fid] || {};
    return (
      `<tr><th scope="row">${esc(v.codigo || "?")}</th><td class="sub">${v.etdTxt ? `sale ${esc(v.etdTxt)}` : ""}` +
      `</td>` +
      `<td class="det-m ${marca[0]}">${marca[1]}</td></tr>`
    );
  };
  const lista = (ids, otros, lado) => {
    const e = lado === "P" ? V.P : V.O;
    if (e === undefined)
      return (
        `<p class="sub">` +
        `${lado === "P" ? "La proyección del sorteo todavía se está preparando." : "No hay copia del sorteo enlazada."}` +
        `</p>`
      );
    if (!e) return `<p class="sub">No aparece en el sorteo ${lado === "P" ? "proyectado" : "de la operación"} de ese día.</p>`;
    if (!ids.length) return `<p class="sub">Sin vuelos.</p>`;
    return (
      `<table class="det-v">` +
      `${ids.map(fid => fila(fid, lado === "P" ? (otros.includes(fid) ? ["ok", "✓ lo cubre"] : ["mal", "✖ ya no"]) : otros.includes(fid) ? ["", "igual"] : ["nuevo", "+ nuevo"])).join("")}` +
      `</table>`
    );
  };
  const mantuvo = idsP.filter(x => idsO.includes(x)).length,
    dejo = idsP.filter(x => !idsO.includes(x)),
    tomo = idsO.filter(x => !idsP.includes(x));
  const cod = ids =>
    ids
      .map(x => (porId[x] || {}).codigo)
      .filter(Boolean)
      .join(", ");
  const html =
    `<p class="sub" style="margin:-6px 0 10px">` +
    `${esc(`${DSEM_L[dowISO(iso)]} ${+d}/${+iso.slice(5, 7)}`)} · ${esc(f.p ? grupoCob(f.p) : "No está en el personal")} · ${esc(cambio)}` +
    `</p>
    ${
      cr
        ? `<p class="det-cruce ${cr.estado === "confirmado" ? "ok" : "mal"}">` +
          `${cr.estado === "confirmado" ? "✓ Confirmado con la programación" : `! Revisar: ${esc(cr.txt)}`}</p>`
        : ""
    }
    <div class="det-2">
      <div class="det-c">` +
    `<div class="det-l">Proyección</div><div class="det-t">` +
    `${esc(tp ? (claseProg(tp) === "turno" ? corto(tp) : tp) : "vacío")}</div>` +
    `<div class="det-s">Vuelos que debía cubrir</div>${lista(idsP, idsO, "P")}</div>
      <div class="det-c oper"><div class="det-l">Operación</div><div class="det-t">` +
    `${esc(to ? (claseProg(to) === "turno" ? corto(to) : to) : "vacío")}</div>` +
    `<div class="det-s">Vuelos que está cubriendo</div>${lista(idsO, idsP, "O")}` +
    `</div>
    </div>
    ${V.O || V.P ? `<p class="sub" style="margin:10px 0 0">Mantuvo ${mantuvo} · dejó ${dejo.length}${dejo.length ? ` (${esc(cod(dejo))})` : ""} · tomó ${tomo.length} ${tomo.length === 1 ? "nuevo" : "nuevos"}${tomo.length ? ` (${esc(cod(tomo))})` : ""}.</p>` : ""}`;
  const botones = V.O ? [{ t: "Ver en el sorteo del día" }, { t: "Cerrar", prim: true }] : [{ t: "Cerrar", prim: true }];
  dialogo(f.nombre || "Persona", html, botones).then(r => {
    if (V.O && r === 0) {
      APP.dia = d;
      APP.capa = "oper";
      render();
      setTimeout(() => irAFilaOper(V.O.idx), 80);
    }
  });
}

// Hace que cada celda de Comparar abra su detalle.
function bindDetalleProg(main) {
  main.querySelectorAll("#gridP tbody:first-of-type tr").forEach((tr, i) =>
    tr.querySelectorAll("td.pc[data-iso]").forEach(td => {
      td.style.cursor = "pointer";
      td.onclick = () => abrirDetalleProg(i, td.dataset.iso);
    })
  );
}
