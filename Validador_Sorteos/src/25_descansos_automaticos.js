/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 25 · Descansos automáticos
   ──────────────────────────────────────────────────────────────────────────
   Pone los D del mes en la Programación, persona por persona, siguiendo el ciclo de su grupo:
     PERCNOTA 4 días trabajados y 2 de descanso; el resto 6 trabajados y 1 de descanso (configurable por grupo).
   Reglas (todas en Restricciones → Descansos automáticos, por base o grupo):
   - Punto de partida: el último D (o vacaciones) de la semana anterior al día 1. Quien no tiene, descansa el día 1.
   - Las vacaciones reinician el conteo. La incapacidad y las otras novedades no cuentan ni como descanso ni como
     trabajo, y la persona sale marcada para revisarla a mano.
   - Días en que un grupo no descansa (por ejemplo agente de vuelo ni miércoles ni domingo).
   - Personas con "No trabajar" ciertos días (pestaña Restricciones): esos días son su descanso fijo.
   - Cuántos pueden descansar el mismo día: personas del grupo disponibles − lo que pide la Cobertura ese día.
   - Si el día que le toca no se puede: primero adelantar (con al menos 5 días trabajados), si no, correr hasta el
     día 7 u 8. Si nada se puede, se escoge lo menos malo y el D sale en amarillo con el motivo.
   - Solo se escribe en casillas vacías. Los D que pone la herramienta llevan dAuto; los escritos a mano se respetan.
   - Si escribes un D a mano a alguien que tiene D automáticos, toda su fila se recalcula desde tus D.
   Usa:  Programación (14), Cobertura (21), Restricciones (22).
   Deja: ponerDescansos(), cfgDescansos(), recalcularFilasPendientes(), htmlConfigDescansos().
   ══════════════════════════════════════════════════════════════════════════ */

const DESC_DEF = {
  ciclos: { PERCNOTA: { trab: 4, desc: 2 }, OTROS: { trab: 6, desc: 1 } },
  prohibidos: { "AGENTE DE VUELO": [3, 0], CARGA: [3, 4] }, // dowISO: 0 domingo … 6 sábado
  minAdelantar: 5,
  maxSeguidos: 8
};

// Configuración de descansos de la base o grupo abierto (con lo que falte de la predeterminada)
function cfgDescansos(U = unidad()) {
  APP.reglas.descansos ||= {};
  const g = APP.reglas.descansos[U] || {};
  return {
    ciclos: Object.assign(clon(DESC_DEF.ciclos), g.ciclos || {}),
    prohibidos: g.prohibidos ? clon(g.prohibidos) : clon(DESC_DEF.prohibidos),
    minAdelantar: g.minAdelantar ?? DESC_DEF.minAdelantar,
    maxSeguidos: g.maxSeguidos ?? DESC_DEF.maxSeguidos
  };
}

// Guarda la configuración de descansos de la base o grupo.
function guardarCfgDescansos(c, U = unidad()) {
  APP.reglas.descansos ||= {};
  APP.reglas.descansos[U] = c;
  guardarReglas();
}

const cicloDe = (p, C) => (esPercP(p) ? C.ciclos.PERCNOTA : C.ciclos[grupoCob(p)] || C.ciclos.OTROS);
const prohibido = (p, iso, C) => (C.prohibidos[grupoCob(p)] || []).includes(dowISO(iso));
const esVac = t => /^VAC/.test(SC.up(t || ""));

// Qué es una casilla para contar el ciclo: D (descanso), VAC (reinicia), NEUTRO (incapacidad u otra novedad),
// TRABAJO (turno, horario, curso) o VACIO (se va a llenar con un turno: cuenta como trabajo si no es descanso).
function claseDesc(pid, iso) {
  const inf = infoCelda(pid, iso);
  if (inf.tipo === "D") return "D";
  if (inf.tipo === "novedad") return "NEUTRO";
  if (inf.tipo === "ausencia") return esVac(inf.texto) ? "VAC" : "NEUTRO";
  if (inf.tipo === "vacio" || inf.tipo === "roto") return "VACIO";
  return "TRABAJO";
}

// ¿Es un descanso que puso la herramienta? (los escritos a mano no se tocan)
const esDAuto = (pid, iso) => {
  const c = celda(pid, iso);
  return !!(c && c.dAuto);
};

// ¿Tiene esta persona descansos puestos por la herramienta?
const tieneDAuto = pid => Object.values((progRec().celdas || {})[pid] || {}).some(c => c && c.dAuto);

// De los días posibles, el primero que cumple todo; si ninguno, el menos malo, con su motivo.
function escogerDiaDescanso(mes, grupo, valido, cands) {
  let c = cands.find(j => valido(j)),
    motivo = null;
  if (c === undefined) {
    c = cands.find(j => valido(j, true));
    motivo =
      c !== undefined
        ? `Descanso con más personas del grupo descansando de las que permite la cobertura del ${+mes[c].slice(8)}.`
        : null;
  }
  if (c === undefined) {
    c = cands.find(j => valido(j, true, true));
    motivo = c !== undefined ? `Descanso en un día en que el grupo ${NOMBRE_GRUPO[grupo] || grupo} no debería descansar.` : null;
  }
  return { c, motivo };
}

// Recorre el mes de una persona y le pone sus descansos.
function descansosDePersona({ C, cols, mes, cupo, fijo, avisos, revisar, poner, p }) {
  const ci = cicloDe(p, C),
    grupo = grupoCob(p);
  if (mes.some(iso => claseDesc(p.id, iso) === "NEUTRO")) revisar.push(p.id);
  // días fijos de descanso (restricción "No trabajar")
  for (const iso of mes) if (fijo(p, iso) && claseDesc(p.id, iso) === "VACIO") poner(p, iso, null);
  // punto de partida: trabajados desde el último descanso de la semana anterior
  let k = null;
  for (const iso of cols.filter(i => !enMes(i))) {
    const cl = claseDesc(p.id, iso);
    if (cl === "D" || cl === "VAC") k = 0;
    else if (cl === "TRABAJO" && k !== null) k++;
  }
  const valido = (i, ignorarCupo, ignorarDia) => {
    // ¿se puede empezar un bloque de descanso el día mes[i]?
    for (let j = 0; j < ci.desc; j++) {
      const iso = mes[i + j];
      if (!iso) return j > 0; // el bloque puede seguir el mes siguiente
      if (claseDesc(p.id, iso) !== "VACIO") return false;
      if (!ignorarDia && prohibido(p, iso, C)) return false;
      if (!ignorarCupo && cupo(grupo, iso) <= 0) return false;
    }
    return true;
  };
  const ponerBloque = (i, motivo) => {
    for (let j = 0; j < ci.desc && mes[i + j]; j++)
      poner(p, mes[i + j], j === 0 ? motivo : motivo ? "Sigue el descanso anterior." : null);
  };
  let desde = 0;
  if (k === null) {
    // sin descanso en la semana anterior: descansa el día 1
    let i0 = 0;
    while (i0 < mes.length && !valido(i0)) i0++;
    if (i0 < mes.length)
      ponerBloque(
        i0,
        i0 > 0 ? `No tenía descanso la semana anterior y el día 1 no se podía: descansa el ${+mes[i0].slice(8)}.` : null
      );
    else
      avisos.push({
        pid: p.id,
        iso: mes[0],
        motivo: "No tenía descanso la semana anterior y no se encontró un día para ponerlo."
      });
    desde = i0 + ci.desc;
    k = 0;
  }
  const minAd = Math.min(C.minAdelantar, ci.trab - 1); // percnota (4 trabajados) puede adelantar con 3
  // recorrido del mes: kAt[i] = días trabajados antes del día i desde el último descanso
  const kAt = [];
  let i = desde;
  while (i < mes.length) {
    const cl = claseDesc(p.id, mes[i]);
    kAt[i] = k;
    if (cl === "D" || cl === "VAC") {
      k = 0;
      i++;
      continue;
    }
    if (cl === "NEUTRO") {
      i++;
      continue;
    }
    if (k < ci.trab) {
      k++;
      i++;
      continue;
    }
    // le toca descansar en mes[i]. Si más adelante, dentro de lo permitido, ya hay un D escrito a mano (o
    // vacaciones), ese es su descanso: no se pone otro.
    let yaHay = false;
    for (let j = i; j < mes.length && k + (j - i) <= C.maxSeguidos - 1; j++) {
      const cj = claseDesc(p.id, mes[j]);
      if (cj === "D" || cj === "VAC") {
        yaHay = true;
        break;
      }
    }
    if (yaHay) {
      k++;
      i++;
      continue;
    }
    // si no: el mismo día, o adelantar, o correr
    const cands = [i];
    for (let j = i - 1; j >= desde && kAt[j] !== undefined && kAt[j] >= minAd; j--) cands.push(j);
    for (let j = i + 1; j < mes.length && k + (j - i) <= C.maxSeguidos - 1; j++) cands.push(j);
    let { c, motivo } = escogerDiaDescanso(mes, grupo, valido, cands);
    if (c === undefined) {
      // nada sirve: se deja sin D y se avisa en el primer día posible
      avisos.push({ pid: p.id, iso: mes[i], motivo: "No se encontró un día para el descanso: revísalo a mano." });
      k++;
      i++;
      continue;
    }
    ponerBloque(c, motivo);
    // se sigue contando desde el final del bloque
    i = c + ci.desc;
    k = 0;
  }
}

// Pone (o vuelve a poner) los descansos automáticos de las personas `pids` (todas si no se dice).
// Devuelve { puestos, avisos: [{pid, iso, motivo}], revisar: [pid con incapacidad u otra novedad] }.
function calcularDescansos(pids) {
  const C = cfgDescansos(),
    cols = columnasProg(),
    mes = cols.filter(enMes);
  const todas = activas().filter(p => !tiposDe(p).includes("NO OPERATIVO"));
  const objetivo = pids ? todas.filter(p => pids.includes(p.id)) : todas;
  const prog = progRec();
  prog.avisosDesc ||= {};
  // 1. se quitan los D automáticos de esas personas (los demás quedan)
  for (const p of objetivo) {
    for (const iso of mes)
      if (esDAuto(p.id, iso)) {
        const c = celda(p.id, iso);
        ponerCelda(p.id, iso, c.nota ? { nota: c.nota } : null);
      }
    for (const k of Object.keys(prog.avisosDesc)) if (k.startsWith(p.id + "|")) delete prog.avisosDesc[k];
  }
  // 2. cuántos pueden descansar cada día por grupo: disponibles − requeridos (de la Cobertura)
  const V = validarProg(),
    cob = datosCobertura(V);
  const libres = {}; // "GRUPO|iso" -> cupos de descanso que quedan
  const cupo = (g, iso) => {
    const k = `${g}|${iso}`;
    if (libres[k] === undefined) {
      const x = (cob.porDia[iso] || {})[g];
      if (!x || x.req === null || x.req === undefined) libres[k] = Infinity;
      else {
        const disp = V.ps.filter(p => grupoCob(p) === g && ["VACIO", "TRABAJO"].includes(claseDesc(p.id, iso))).length;
        libres[k] = disp - x.req;
      }
    }
    return libres[k];
  };
  // personas con días fijos sin trabajar (restricción "No trabajar"): primero, luego percnotas, luego el resto
  const fijo = (p, iso) => restriccionesDe(p.id, iso).some(r => r.tipo === "noTrabaja");
  const orden = objetivo.slice().sort((a, b) => mes.some(i => fijo(b, i)) - mes.some(i => fijo(a, i)) || esPercP(b) - esPercP(a));
  const avisos = [],
    revisar = [];
  let puestos = 0;
  const poner = (p, iso, motivo) => {
    const c = celda(p.id, iso) || {};
    ponerCelda(p.id, iso, { t: "D", dAuto: true, nota: c.nota });
    const g = grupoCob(p);
    libres[`${g}|${iso}`] = cupo(g, iso) - 1;
    if (motivo) {
      prog.avisosDesc[`${p.id}|${iso}`] = motivo;
      avisos.push({ pid: p.id, iso, motivo });
    }
    puestos++;
  };
  for (const p of orden) {
    descansosDePersona({ C, cols, mes, cupo, fijo, avisos, revisar, poner, p });
  }
  return { puestos, avisos, revisar };
}

// Botón de la Programación: pone los descansos de todo el mes y muestra qué quedó por revisar.
async function ponerDescansos() {
  if (soloLectura()) return;
  const r0 = await dialogo(
    "Poner descansos automáticamente",
    `<p>Se ponen los D del mes en las casillas vacías, con el ciclo de cada grupo, desde el último descanso de la semana anterior. Los D que ya escribiste a mano se respetan; los que había puesto la herramienta se vuelven a calcular.</p>
    <p class="nota">Reglas en Restricciones → Descansos automáticos.</p>`,
    [{ t: "Cancelar" }, { t: "Poner descansos", prim: true }]
  );
  if (r0 !== 1) return;
  let res;
  cambioProg(() => {
    res = medir("poner descansos", () => calcularDescansos(null));
  });
  const nombre = pid => (personas().find(p => p.id === pid) || {}).nombre || pid;
  await dialogo(
    "Descansos puestos",
    `<p>${res.puestos} descanso(s) puestos.</p>
    ${
      res.avisos.length
        ? `<p class="aviso-am"><b>${res.avisos.length} fuera de regla</b> (salen en amarillo):</p><ul>${res.avisos
            .slice(0, 15)
            .map(a => `<li>${esc(nombre(a.pid))} · ${fechaDM(a.iso)}: ${esc(a.motivo)}</li>`)
            .join("")}${res.avisos.length > 15 ? "<li>…</li>" : ""}</ul>`
        : "<p>Todos cumplen las reglas.</p>"
    }
    ${res.revisar.length ? `<p class="aviso-am">Con incapacidad u otra novedad en el mes (revisa sus descansos a mano): ${esc(res.revisar.map(nombre).join(", "))}.</p>` : ""}`,
    [{ t: "Entendido", prim: true }]
  );
}

// Quita los descansos que puso la herramienta (los escritos a mano quedan)
function quitarDescansosAuto() {
  cambioProg(() => {
    for (const p of activas())
      for (const iso of columnasProg().filter(enMes))
        if (esDAuto(p.id, iso)) {
          const c = celda(p.id, iso);
          ponerCelda(p.id, iso, c.nota ? { nota: c.nota } : null);
        }
    progRec().avisosDesc = {};
  });
  toast("Se quitaron los descansos automáticos. Los D escritos a mano quedaron.");
}

// Las casillas del mes que llenó la herramienta: { turnos: [[pid, iso]], desc: [[pid, iso]] }. Lo que se puso, movió o
// escribió a mano no lleva la marca y no está aquí.
function casillasAuto() {
  const out = { turnos: [], desc: [] };
  for (const p of activas())
    for (const iso of columnasProg().filter(enMes)) {
      const c = celda(p.id, iso);
      if (c && (c.auto || c.dAuto)) out[c.fila ? "turnos" : "desc"].push([p.id, iso]);
    }
  return out;
}

// Borra solo lo automático (turnos y descansos). Lo hecho a mano y las notas quedan; el sorteo no se toca.
async function borrarAutomatico() {
  if (soloLectura()) {
    toast(APP.ver ? "Estás viendo el historial: es solo lectura." : AVISO_CONGELADA);
    return;
  }
  const { turnos, desc } = casillasAuto(),
    dice = enLista(
      [
        turnos.length ? cuantos(turnos.length, "turno", "turnos") : "",
        desc.length ? cuantos(desc.length, "descanso", "descansos") : ""
      ].filter(Boolean)
    );
  if (!dice) {
    toast("No hay nada puesto automáticamente este mes.");
    return;
  }
  const r = await dialogo(
    "Borrar lo automático",
    `<p>Se quitan <b>${dice}</b> que puso la app en ${esc(nombreMes(APP.rec.mes))}.</p>` +
      `<p>Lo que asignaste, moviste o escribiste tú se queda igual. El sorteo no cambia y puedes usar Deshacer.</p>`,
    [{ t: "Cancelar" }, { t: "Borrar lo automático", prim: true }]
  );
  if (r !== 1) return;
  cambioProg(() => {
    for (const [pid, iso] of [...turnos, ...desc]) {
      const { nota } = celda(pid, iso);
      ponerCelda(pid, iso, nota ? { nota } : null);
    }
    progRec().avisosDesc = {};
  });
  toast(`Se borraron ${dice}. Lo tuyo quedó igual.`);
}

// Se escribió un D a mano a alguien con descansos automáticos: se recalcula su fila desde ahí (dentro de cambioProg).
const filasARecalcular = new Set();

// Vuelve a poner los descansos de las personas a las que se les escribió un D a mano.
function recalcularFilasPendientes() {
  if (!filasARecalcular.size) return;
  const pids = [...filasARecalcular];
  filasARecalcular.clear();
  calcularDescansos(pids);
}

/* ---------------- configuración (pestaña Restricciones) ---------------- */
const DIAS_DESC = [
  ["L", 1],
  ["M", 2],
  ["X", 3],
  ["J", 4],
  ["V", 5],
  ["S", 6],
  ["D", 0]
];

// Restricciones → Descansos automáticos: ciclo y días sin descanso de cada grupo.
function htmlConfigDescansos() {
  const C = cfgDescansos();
  const grupos = GRUPOS_COB.filter(g => g !== "SUPERVISOR");
  const filas = grupos
    .map(g => {
      const ci = g === "PERCNOTA" ? C.ciclos.PERCNOTA : C.ciclos[g] || C.ciclos.OTROS;
      return (
        `<tr data-gdesc="${g}"><td><b>${esc(NOMBRE_GRUPO[g] || g)}</b></td>
      <td>` +
        `<input type="number" min="1" max="12" data-k="trab" value="${ci.trab}" style="width:52px"> trabajados</td>
      <td>` +
        `<input type="number" min="1" max="4" data-k="desc" value="${ci.desc}" style="width:52px"> de descanso</td>
      <td class="dias-desc">` +
        `${DIAS_DESC.map(
          ([l, n]) =>
            `<label title="${DSEM_L[n]}">` +
            `<input type="checkbox" data-dow="${n}" ${(C.prohibidos[g] || []).includes(n) ? "checked" : ""}>${l}</label>`
        ).join("")}` +
        `</td></tr>`
      );
    })
    .join("");
  return (
    `<div class="panel">` +
    `<h3>Descansos automáticos <span>reglas para el botón "Poner descansos" de la Programación</span></h3>
    <div class="desliza" style="max-height:none"><table class="t-reglas t-desc"><thead><tr><th>Grupo</th>` +
    `<th>Ciclo</th><th></th><th>Días en que NO descansa</th></tr></thead><tbody id="tDesc">${filas}</tbody></table>` +
    `</div>
    <div class="tr-filtros">` +
    `<label>Adelantar solo con al menos <input type="number" id="dMin" min="1" max="10" value="${C.minAdelantar}" style="width:52px"> días trabajados</label>
      <label>Correr hasta el día <input type="number" id="dMax" min="6" max="12" value="${C.maxSeguidos}" style="width:52px"> seguido como máximo</label>` +
    `</div>
    <p class="nota" style="padding:0 12px 10px">Cuántos descansan el mismo día sale de la Cobertura (personas del grupo menos lo que pide ese día). Un día fijo de una persona (por ejemplo, descansa todos los martes) se pone abajo con "No trabajar" en sus restricciones. Las vacaciones reinician el conteo; la incapacidad se revisa a mano.</p>` +
    `</div>`
  );
}

// Guarda lo que se cambie en la configuración de descansos.
function bindConfigDescansos() {
  const t = $("#tDesc");
  if (!t) return;
  const leer = () => {
    const C = cfgDescansos();
    t.querySelectorAll("tr[data-gdesc]").forEach(tr => {
      const g = tr.dataset.gdesc;
      const ci = {
        trab: Math.max(1, +tr.querySelector('[data-k="trab"]').value || 6),
        desc: Math.max(1, +tr.querySelector('[data-k="desc"]').value || 1)
      };
      if (g === "PERCNOTA") C.ciclos.PERCNOTA = ci;
      else C.ciclos[g] = ci;
      if (g === "TODO") C.ciclos.OTROS = ci;
      C.prohibidos[g] = [...tr.querySelectorAll("[data-dow]:checked")].map(x => +x.dataset.dow);
    });
    C.minAdelantar = Math.max(1, +$("#dMin").value || 5);
    C.maxSeguidos = Math.max(6, +$("#dMax").value || 8);
    guardarCfgDescansos(C);
    toast("Reglas de descansos guardadas.");
  };
  t.addEventListener("change", leer);
  $("#dMin").onchange = leer;
  $("#dMax").onchange = leer;
}
