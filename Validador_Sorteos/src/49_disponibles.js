/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 49 · Disponibles
   ──────────────────────────────────────────────────────────────────────────
   Pestaña "Disponibles" de la Programación: con cuántas personas se cuenta cada día para vuelos y carga. Del total de la base se
   restan percnotas, supervisores y no operativos; de las que quedan, las que no pueden ese día (restricción "No trabajar",
   vacaciones, incapacidad, otra novedad, curso o capacitación). Contra los turnos del sorteo, sin percnota, sale cuántas
   pueden descansar. Es la misma cuenta que usa "Poner descansos" (capítulo 25). No hay nada que escribir aquí.
   Usa:  infoCelda(), activas(), ubicableAuto(), esPercP() (14), restriccionesDe() (22), pedidoPorDia() (25), irADiaProg() (21).
   Deja: seCuenta(), porQueNoPuede(), datosDisponibles(), renderDisponibles().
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
  const motivos = new Map(cuentan.map(p => [p, mes.map(iso => porQueNoPuede(p, iso))]));
  const dias = mes.map((iso, i) => {
    const no = cuentan.filter(p => motivos.get(p)[i]),
      quedan = cuentan.length - no.length,
      turnos = pide[`TOTAL#${iso}`] || 0,
      nadie = cuentan.length > 0 && cuentan.every(p => prohibido(p, iso, C));
    return {
      iso,
      no,
      quedan,
      turnos,
      nadie,
      pueden: nadie ? Math.min(0, quedan - turnos) : quedan - turnos,
      puestos: cuentan.filter(p => !no.includes(p) && infoCelda(p.id, iso).tipo === "D").length
    };
  });
  // una línea por persona y motivo, con sus días
  const lista = [];
  for (const [p, l] of motivos)
    for (const m of new Set(l.filter(Boolean))) lista.push({ p, motivo: m, dias: mes.filter((_, i) => l[i] === m) });
  lista.sort((a, b) => a.p.nombre.localeCompare(b.p.nombre) || a.dias[0].localeCompare(b.dias[0]));
  return { total: todas.length, cuentan: cuentan.length, resta, dias, lista, mes };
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

// La primera tabla: del total de la base a las personas con las que se cuenta.
function htmlConQuienCuentas(D) {
  const fila = (t, l) =>
    `<tr title="${esc(l.map(p => p.nombre).join("\n"))}"><td>− ${t}</td><td class="num">${l.length}</td></tr>`;
  return (
    `<table class="t-disp-t"><tbody><tr><td>Total en la base</td><td class="num">${D.total}</td></tr>` +
    `${fila("Percnotas", D.resta.perc)}${fila("Supervisores", D.resta.super)}${fila("No operativos", D.resta.noOper)}` +
    `<tr class="suma"><td>Con las que cuentas</td><td class="num">${D.cuentan}</td></tr></tbody></table>`
  );
}

// La tabla del mes: una columna por día.
function htmlDisponiblesMes(D) {
  const cab = D.dias
    .map(
      x =>
        `<th data-dispdia="${x.iso}" title="${esc(`${diaLargo(x.iso)}. Clic: ir a ese día`)}">` +
        `<span>${DSEM_L[dowISO(x.iso)].slice(0, 1)}</span>${+x.iso.slice(8)}</th>`
    )
    .join("");
  const fila = (t, valor, clase = () => "", tit = () => "", cl = "") =>
    `<tr class="${cl}"><td class="cob-g">${t}</td>${D.dias
      .map(x => `<td class="${clase(x)}" title="${esc(tit(x))}">${valor(x)}</td>`)
      .join("")}</tr>`;
  return (
    `<table class="t-cobm t-disp"><thead><tr><th></th>${cab}</tr></thead><tbody>` +
    fila("Con las que cuentas", () => D.cuentan) +
    fila(
      "− No pueden ese día",
      x => x.no.length || "",
      () => "",
      x => x.no.map(p => `${p.nombre}: ${porQueNoPuede(p, x.iso).toLowerCase()}`).join("\n")
    ) +
    fila("Quedan", x => x.quedan, undefined, undefined, "suma") +
    fila("Turnos del sorteo", x => x.turnos) +
    fila(
      "Pueden descansar",
      x => (x.pueden < 0 ? `−${-x.pueden}` : x.pueden),
      x => (x.pueden < 0 ? "falta" : x.pueden ? "ok" : ""),
      x =>
        x.pueden < 0
          ? `${-x.pueden === 1 ? "Falta 1 persona" : `Faltan ${-x.pueden} personas`} aunque nadie descanse`
          : x.nadie
            ? "Día en que nadie descansa (Restricciones → Descansos automáticos)"
            : "",
      "suma"
    ) +
    fila(
      "Descansos puestos",
      x => x.puestos || "",
      x => (x.puestos > Math.max(0, x.pueden) ? "falta" : ""),
      x => (x.puestos > Math.max(0, x.pueden) ? `Descansan ${x.puestos} y solo podían ${Math.max(0, x.pueden)}` : "")
    ) +
    `</tbody></table>`
  );
}

// Pestaña Disponibles (APP.progVista === "disponibles").
function renderDisponibles(main) {
  if (!APP.rec.prog) APP.rec.prog = { celdas: {} };
  const V = validarProg(),
    D = datosDisponibles(),
    malos = D.dias.filter(x => x.pueden < 0),
    peor = Math.max(0, ...malos.map(x => -x.pueden));
  const dice = !D.total
    ? "Todavía no hay personas en esta base. Impórtalas en Programación."
    : malos.length
      ? `Aunque nadie descanse, falta gente en ${cuantos(malos.length, "día", "días")}; en el peor ${peor === 1 ? "falta 1" : `faltan ${peor}`}.`
      : "Si nadie descansa, alcanza la gente todos los días.";
  main.innerHTML =
    `${avisoHist()}${cabProg(V)}
  <div class="panel disp-p"><h3>Con quién cuentas</h3>${htmlConQuienCuentas(D)}
    <p class="cob-res ${malos.length || !D.total ? "malo" : ""}">${dice}</p></div>
  <div class="panel cob-mes">` +
    `<h3>Cada día <span>rojo = falta gente · clic en un día para ir a la programación</span></h3>
    <div class="desliza">${htmlDisponiblesMes(D)}` +
    `</div>
    <p class="nota">Pueden descansar = las que quedan menos los turnos del sorteo, sin contar los de percnota. Junta vuelos y carga: si un grupo solo hace carga, mira también Cobertura.</p>` +
    `</div>
  <div class="panel"><h3>Quién no puede <span>` +
    `${D.lista.length ? cuantos(new Set(D.lista.map(x => x.p)).size, "persona", "personas") : "nadie este mes"}` +
    `</span></h3>` +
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
    `</div>`;
  bindTabsProg();
  main.querySelectorAll("[data-dispdia]").forEach(th => (th.onclick = () => irADiaProg(th.dataset.dispdia)));
  main.querySelectorAll("[data-dispp]").forEach(tr => (tr.onclick = () => irACeldaProg(...tr.dataset.dispp.split("|"))));
}
