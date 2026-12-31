/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 49 · Disponibilidad
   ──────────────────────────────────────────────────────────────────────────
   Pestaña "Disponibilidad" de la Programación: con cuántas personas se cuenta cada día para vuelos y para carga. Del total de la
   base se restan percnotas, supervisores y no operativos; de las que quedan, las que no pueden ese día (restricción "No
   trabajar", vacaciones, incapacidad, otra novedad, curso o capacitación). Contra los turnos del sorteo sale cuántas pueden
   descansar en cada grupo. Arriba se marcan los días en que nadie descansa y se calculan los descansos (capítulo 25), que
   usan esta misma cuenta. Al tocar un día sale el detalle por grupo; debajo, quién no puede y lo que hay por revisar.
   Usa:  infoCelda(), activas(), ubicableAuto(), esPercP() (14), datosCobertura(), htmlCasosDesc() (21), restriccionesDe() (22),
         pedidoPorDia(), htmlConfigDescansos() (25).
   Deja: seCuenta(), porQueNoPuede(), datosDisponibles(), htmlTablaDisp(), renderDisponibles().
   ══════════════════════════════════════════════════════════════════════════ */

// ¿Se cuenta con esta persona para vuelos y carga? Percnotas, supervisores y no operativos no.
const seCuenta = p => ubicableAuto(p) && !esPercP(p);

// Por qué una persona no puede trabajar un día, o null si puede. Un descanso no es un motivo: se decide después.
function porQueNoPuede(p, iso) {
  const inf = infoCelda(p.id, iso);
  if (inf.tipo === "ausencia" || inf.tipo === "novedad") return SC.up(inf.texto);
  if (inf.tipo === "curso") return "CURSO";
  if (inf.tipo === "turno" && inf.req.tipo === "OJT") return "CAPACITACIÓN";
  if (inf.trabaja) return null;
  return restriccionesDe(p.id, iso).some(r => r.tipo === "noTrabaja") ? "RESTRICCIÓN: NO TRABAJAR" : null;
}

// Las cuentas del mes: el total de la base y lo que se resta, cada día y las personas que no pueden algún día.
function datosDisponibles() {
  const mes = columnasProg().filter(enMes),
    todas = activas(),
    cuentan = todas.filter(seCuenta),
    pide = pedidoPorDia(mes),
    C = cfgDescansos();
  // cada persona se resta una sola vez, aunque tenga dos de esas marcas
  const resta = { noOper: [], super: [], perc: [] };
  for (const p of todas.filter(p => !seCuenta(p)))
    resta[tiposDe(p).includes("NO OPERATIVO") ? "noOper" : tiposDe(p).includes("SUPERVISOR") ? "super" : "perc"].push(p);
  const motivos = new Map(cuentan.map(p => [p, mes.map(iso => porQueNoPuede(p, iso))])),
    deCarga = p => grupoCob(p) === "CARGA";
  const dias = mes.map((iso, i) => {
    const no = cuentan.filter(p => motivos.get(p)[i]),
      descansa = cuentan.filter(p => !motivos.get(p)[i] && infoCelda(p.id, iso).tipo === "D"),
      total = pide[`TOTAL#${iso}`] || 0,
      carga = pide[`CARGA#${iso}`] || 0;
    // lo de un grupo: sus turnos, quiénes no pueden, cuántos podrían descansar y cuántos descansan
    const grupo = (de, turnos, cerrado) => {
      const quedan = cuentan.filter(de).length - no.filter(de).length,
        puestos = descansa.filter(de).length;
      return {
        turnos,
        no: no.filter(de).map(p => [p, motivos.get(p)[i]]),
        libres: quedan - turnos,
        cerrado,
        puestos,
        resta: quedan - puestos - turnos,
        falta: 0
      };
    };
    const v = grupo(p => !deCarga(p), total - carga, C.prohibidos.VUELOS.includes(dowISO(iso))),
      c = grupo(deCarga, carga, C.prohibidos.CARGA.includes(dowISO(iso)));
    // quien no tiene grupo (TODO) o hace las dos cosas cubre la carga que falte, si sobra en vuelos
    const comodines = cuentan.filter(
      p => !deCarga(p) && !no.includes(p) && !descansa.includes(p) && tiposDe(p).some(t => ["TODO", "CARGA"].includes(t))
    ).length;
    for (const k of ["libres", "resta"]) {
      const pasa = Math.max(0, Math.min(comodines, v[k], -c[k]));
      v[k] -= pasa;
      c[k] += pasa;
    }
    for (const g of [v, c]) g.falta = Math.max(0, -g.resta);
    return { iso, no, v, c, turnos: total, quedan: cuentan.length - no.length };
  });
  // una línea por persona y motivo, con sus días
  const lista = [];
  for (const [p, l] of motivos)
    for (const m of new Set(l.filter(Boolean))) lista.push({ p, motivo: m, dias: mes.filter((_, i) => l[i] === m) });
  lista.sort((a, b) => a.p.nombre.localeCompare(b.p.nombre) || a.dias[0].localeCompare(b.dias[0]));
  return { total: todas.length, cuentan: cuentan.length, deCarga: cuentan.filter(deCarga).length, resta, dias, lista, mes };
}

// Unos días en palabras: "Todos los martes", "Del 3 al 7", "5, 12 y del 20 al 22".
function diasEnPalabras(dias, mes) {
  const w = dowISO(dias[0]);
  if (dias.length > 2 && dias.length === mes.filter(i => dowISO(i) === w).length && dias.every(i => dowISO(i) === w))
    return `Todos los ${DSEM_L[w].toLowerCase().replace(/([^s])$/, "$1s")}`;
  if (dias.length === mes.length) return "Todo el mes";
  const tramos = [];
  for (const n of dias.map(i => +i.slice(8))) {
    const u = tramos[tramos.length - 1];
    if (u && u[1] === n - 1) u[1] = n;
    else tramos.push([n, n]);
  }
  if (dias.length === 1) return `El ${tramos[0][0]}`;
  const t = enLista(tramos.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a} y ${b}` : `del ${a} al ${b}`)));
  return t[0].toUpperCase() + t.slice(1);
}

// La tabla del mes: una columna por día. Con los descansos propuestos (final) dice cómo queda cada día; si no, cuántos
// pueden descansar.
function htmlTablaDisp(D, final = false) {
  const hayC = D.deCarga || D.dias.some(x => x.c.turnos),
    puestos = D.dias.some(x => x.v.puestos + x.c.puestos),
    menos = n => (n ? `−${n}` : ""),
    falta = n => `Falta${n > 1 ? "n" : ""} ${n}`;
  const cab = D.dias
    .map(
      x =>
        `<th ${final ? "" : `data-dispdia="${x.iso}"`} title="${esc(diaLargo(x.iso))}">` +
        `<span>${DIAS_DESC.find(([, n]) => n === dowISO(x.iso))[0]}</span>${+x.iso.slice(8)}</th>`
    )
    .join("");
  const fila = (t, valor, clase = () => "", tit = () => "", cl = "") =>
    `<tr class="${cl}"><td class="cob-g">${t}</td>` +
    `${D.dias
      .map(x => `<td ${final ? "" : `data-dispdia="${x.iso}"`} class="${clase(x)}" title="${esc(tit(x))}">${valor(x)}</td>`)
      .join("")}` +
    `</tr>`;
  const pueden = (t, g) =>
    fila(
      t,
      x => (x[g].libres < 0 ? falta(-x[g].libres) : x[g].cerrado ? 0 : x[g].libres),
      x => (x[g].libres < 0 ? "falta" : x[g].cerrado ? "cerrado" : x[g].libres ? "ok" : ""),
      x => (x[g].libres < 0 ? "Falta gente aunque nadie descanse" : x[g].cerrado ? "Este grupo no descansa este día" : ""),
      "suma"
    );
  const descansan = (t, g) =>
    fila(
      t,
      x => menos(x[g].puestos),
      x => (x[g].falta && x[g].puestos ? "falta" : x[g].cerrado ? "cerrado" : ""),
      x => (x[g].falta && x[g].puestos ? falta(x[g].falta) : "")
    );
  const noPueden = fila(
    "No pueden",
    x => menos(x.no.length),
    () => "",
    x => x.no.map(p => `${p.nombre}: ${porQueNoPuede(p, x.iso).toLowerCase()}`).join("\n")
  );
  const resultado = fila(
    "Resultado",
    x => (x.v.falta + x.c.falta ? falta(x.v.falta + x.c.falta) : x.v.resta + x.c.resta ? `+${x.v.resta + x.c.resta}` : "✓"),
    x => (x.v.falta + x.c.falta ? "falta" : "ok"),
    x =>
      enLista(
        [x.v.falta ? `${falta(x.v.falta)} de vuelos` : "", x.c.falta ? `${falta(x.c.falta)} de carga` : ""].filter(Boolean)
      ),
    "suma"
  );
  const ambos = f => f("vuelos", "v") + (hayC ? f("carga", "c") : "");
  return (
    `<table class="t-cobm t-disp"><thead><tr><th></th>${cab}</tr></thead><tbody>` +
    fila("Turnos en el sorteo", x => x.turnos) +
    (final
      ? noPueden +
        ambos((t, g) => descansan(`Descansan, ${t}`, g)) +
        fila("Quedan", x => x.quedan - x.v.puestos - x.c.puestos, undefined, undefined, "suma") +
        resultado
      : fila("Personas", () => D.cuentan) +
        noPueden +
        fila("Disponibles", x => x.quedan, undefined, undefined, "suma") +
        ambos((t, g) => pueden(`Pueden descansar, ${t}`, g)) +
        (puestos ? ambos((t, g) => descansan(`Descansan, ${t}`, g)) + resultado : "")) +
    `</tbody></table>`
  );
}

// El detalle de un día: por grupo (con cada carga y las percnotas), quiénes no pueden y quiénes descansan.
async function verDiaDisp(iso) {
  const C = datosCobertura().porDia[iso],
    x = datosDisponibles().dias.find(y => y.iso === iso),
    todas = activas().filter(p => !tiposDe(p).includes("NO OPERATIVO") && !tiposDe(p).includes("SUPERVISOR"));
  const fila = (nombre, de, g, cl = "") => {
    const ps = todas.filter(de),
      no = ps.filter(p => porQueNoPuede(p, iso)).length,
      desc = ps.filter(p => !porQueNoPuede(p, iso) && infoCelda(p.id, iso).tipo === "D").length,
      quedan = ps.length - no - desc,
      req = g === "TOTAL" ? x.turnos : (C[g] || {}).req || 0,
      turno = g === "TOTAL" ? null : (C[g] || {}).turno || 0;
    if (!ps.length && !req) return "";
    const dif = quedan - req;
    return (
      `<tr class="${cl}"><td>${esc(nombre)}</td>` +
      `${[req || "", ps.length, no || "", desc || "", quedan, turno ?? ""].map(n => `<td>${n}</td>`).join("")}` +
      (`<td class="${g === "TODO" ? "" : dif < 0 ? "falta" : "ok"}">` +
        `${g === "TODO" ? "Comodines" : dif < 0 ? txtDif(dif) : dif ? txtDif(dif) : "Justo"}</td></tr>`)
    );
  };
  const cargas = Object.keys(C).filter(g => /^CARGA\|/.test(g)),
    descansan = todas.filter(p => !porQueNoPuede(p, iso) && infoCelda(p.id, iso).tipo === "D"),
    no = todas.filter(p => porQueNoPuede(p, iso)),
    malo = x.v.falta + x.c.falta;
  const html =
    `<p class="an-t ${malo ? "malo" : ""}">` +
    `${esc(malo ? porQueFalta(x) : x.v.resta + x.c.resta ? "Alcanza la gente." : "Alcanza justo: si alguien falta, no hay reemplazo.")}` +
    `</p>` +
    (`<div class="desliza"><table class="t-dia"><thead><tr><th>Grupo</th><th>Turnos</th><th>Personas</th>` +
      `<th>No pueden</th><th>Descansan</th><th>Quedan</th><th>Con turno</th><th>Resultado</th></tr></thead><tbody>`) +
    ["AGENTE DE VUELO", "TERNA", "TODO", "CARGA"]
      .map(g => fila(nombreGrupo(g), p => seCuenta(p) && grupoCob(p) === g, g))
      .join("") +
    cargas.map(g => fila(nombreGrupo(g), p => seCuenta(p) && cargasDe(p).includes(g.slice(6)), g, "cob-sub")).join("") +
    fila("Total, sin percnotas", seCuenta, "TOTAL", "suma") +
    fila("Percnota", esPercP, "PERCNOTA") +
    `</tbody></table></div><div class="an-dos"><div><p><b>No pueden (${no.length})</b></p>` +
    (no.map(p => `<p>${esc(p.nombre)}: ${esc(porQueNoPuede(p, iso).toLowerCase())}</p>`).join("") ||
      `<p class="sub">Nadie.</p>`) +
    `</div><div><p><b>Descansan (${descansan.length})</b></p>` +
    (descansan.map(p => `<p>${esc(p.nombre)}</p>`).join("") || `<p class="sub">Nadie.</p>`) +
    `</div></div>`;
  const dlg = $("#dlg"),
    pr = dialogo(diaLargo(iso), html, [{ t: "Ver en Programación" }, { t: "Cerrar", prim: true }]);
  dlg.classList.add("medio");
  const r = await pr;
  dlg.classList.remove("medio");
  if (r === 0) irADiaProg(iso);
}

// Quién no puede algún día del mes y por qué.
function htmlQuienNoPuede(D) {
  return (
    `<div class="panel"><h3>Quién no puede <span>` +
    `${D.lista.length ? cuantos(new Set(D.lista.map(x => x.p)).size, "persona", "personas") : "nadie este mes"}</span></h3>` +
    (D.lista.length
      ? `<div class="desliza"><table class="t-casos t-quien"><thead><tr><th>Persona</th><th>Días</th><th>Motivo</th>` +
        `</tr></thead><tbody>` +
        `${D.lista
          .map(
            x =>
              `<tr data-dispp="${x.p.id}|${x.dias[0]}"><td${estiloColorP(x.p)}>${esc(x.p.nombre)}<small>` +
              `${esc(gruposTxt(x.p).join(", "))}</small></td>` +
              (`<td>${esc(diasEnPalabras(x.dias, D.mes))}</td><td>${esc(x.motivo[0] + x.motivo.slice(1).toLowerCase())}</td>` +
                `</tr>`)
          )
          .join("")}` +
        `</tbody></table></div>`
      : `<p style="padding:10px 12px">Aquí salen las vacaciones, incapacidades, cursos y restricciones de no trabajar.</p>`) +
    `</div>`
  );
}

// Pestaña Disponibilidad (APP.progVista === "disponibles").
function renderDisponibles(main) {
  if (!APP.rec.prog) APP.rec.prog = { celdas: {} };
  const V = validarProg(),
    D = datosDisponibles(),
    resta = [
      [D.resta.perc, "percnota", "percnotas"],
      [D.resta.super, "supervisor", "supervisores"],
      [D.resta.noOper, "no operativo", "no operativos"]
    ].filter(([l]) => l.length);
  const nombres = l => l.map(p => p.nombre).join("\n");
  main.innerHTML =
    `${avisoHist()}${cabProg(V)}<div class="disp-c"><div class="panel disp-n">` +
    (D.total
      ? `<h2>Cuentas con ${cuantos(D.cuentan, "persona", "personas")}</h2><p>${D.total} en la base` +
        `${resta.length ? `, menos ${enLista(resta.map(([l, u, v]) => `<span title="${esc(nombres(l))}">${cuantos(l.length, u, v)}</span>`))}` : ""}.</p>` +
        `<p>${D.cuentan - D.deCarga} de vuelos y ${D.deCarga} de carga.</p>`
      : `<h2>Todavía no hay personas</h2><p>Impórtalas en la pestaña Programación.</p>`) +
    `</div><div class="panel">${htmlConfigDescansos()}</div></div>` +
    `<div class="panel cob-mes"><h3>Todo el mes <span>toca un día para ver el detalle</span></h3>` +
    `<div class="desliza">${htmlTablaDisp(D)}</div>` +
    (`<p class="nota"><i class="m-cerrado"></i> Ese grupo no descansa &nbsp; <i class="m-falta">` +
      `</i> Falta gente &nbsp; Sin percnotas ni sus turnos.</p></div>`) +
    `<div class="disp-c dos">${htmlQuienNoPuede(D)}${htmlCasosDesc(V)}</div>`;
  bindTabsProg();
  bindConfigDescansos();
  bindCasosDesc(main);
  main.querySelectorAll("[data-dispdia]").forEach(th => (th.onclick = () => verDiaDisp(th.dataset.dispdia)));
  main.querySelectorAll("[data-dispp]").forEach(tr => (tr.onclick = () => irACeldaProg(...tr.dataset.dispp.split("|"))));
}
