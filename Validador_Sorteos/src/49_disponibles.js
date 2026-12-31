/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 49 · Disponibilidad
   ──────────────────────────────────────────────────────────────────────────
   Pestaña "Disponibilidad" de la Programación: con cuántas personas se cuenta cada día para vuelos y para cada carga. Del total de la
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

// ¿Puede esta persona cubrir un turno de ese grupo? (sin mirar cursos ni horarios)
const cubreGrupo = (p, g) => {
  const t = tiposDe(p);
  if (t.includes("TODO")) return true;
  if (g === "VUELOS") return t.some(x => !["CARGA", "PERCNOTA"].includes(x));
  return t.includes("CARGA") && (g === "CARGA" || !cargasDe(p).length || cargasDe(p).includes(g.slice(6)));
};

// Si en un grupo falta gente y en otro sobra alguien que también lo puede hacer (TODO, carga general, vuelos y carga), lo cubre.
// La gente de una sola carga nunca pasa a otra ni a vuelos. w.g = los grupos del día; k = la cuenta que se ajusta.
function cubrirEntreGrupos(w, k, disponibles) {
  const usados = {};
  for (const [d, falta] of Object.entries(w.g))
    for (const [o, sobra] of Object.entries(w.g)) {
      if (d === o || falta[k] >= 0 || sobra[k] <= 0) continue;
      const pueden = disponibles.filter(p => grupoReparto(p) === o && cubreGrupo(p, d)).length - (usados[o] || 0),
        pasa = Math.max(0, Math.min(pueden, sobra[k], -falta[k]));
      usados[o] = (usados[o] || 0) + pasa;
      sobra[k] -= pasa;
      falta[k] += pasa;
    }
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
    grupos = ["VUELOS", ...cargasBase()].filter(
      g => g === "VUELOS" || g !== "CARGA" || cuentan.some(p => grupoReparto(p) === g) || mes.some(i => pide[`CARGA_SIN#${i}`])
    );
  const V = validarProg(),
    ubicado = mes.some(iso => filasSorteo(iso.slice(8)).length > V.pendientes[iso].length);
  const dias = mes.map((iso, i) => {
    const no = cuentan.filter(p => motivos.get(p)[i]),
      descansa = cuentan.filter(p => !motivos.get(p)[i] && infoCelda(p.id, iso).tipo === "D"),
      total = pide[`TOTAL#${iso}`] || 0,
      carga = pide[`CARGA#${iso}`] || 0;
    // los mismos números de la Programación: turnos del sorteo, los de percnota y los que están sin persona
    const filas = filasSorteo(iso.slice(8)),
      sorteo = {
        turnos: filas.length,
        perc: filas.filter(f => requisitos(iso.slice(8), f).tipo === "PERCNOTA").length,
        ojt: filas.filter(f => requisitos(iso.slice(8), f).tipo === "OJT").length,
        sin: V.pendientes[iso]
      };
    const w = {
      iso,
      no,
      g: {},
      sorteo,
      sin: sorteo.sin,
      turnos: total,
      quedan: cuentan.length - no.length,
      falta: 0,
      resta: 0,
      puestos: descansa.length
    };
    for (const g of grupos) {
      const de = p => grupoReparto(p) === g,
        turnos = g === "VUELOS" ? total - carga : pide[`${g === "CARGA" ? "CARGA_SIN" : g}#${iso}`] || 0,
        quedan = cuentan.filter(de).length - no.filter(de).length,
        puestos = descansa.filter(de).length;
      // sus turnos, quiénes no pueden, cuántos podrían descansar (libres), cuántos descansan y cuántos sobran con eso (resta)
      w.g[g] = {
        turnos,
        no: no.filter(de).map(p => [p, motivos.get(p)[i]]),
        libres: quedan - turnos,
        cerrado: sinDescanso(g, C).includes(dowISO(iso)),
        puestos,
        resta: quedan - puestos - turnos
      };
    }
    cubrirEntreGrupos(
      w,
      "libres",
      cuentan.filter(p => !no.includes(p))
    );
    cubrirEntreGrupos(
      w,
      "resta",
      cuentan.filter(p => !no.includes(p) && !descansa.includes(p))
    );
    for (const y of Object.values(w.g)) {
      y.falta = Math.max(0, -y.resta);
      w.falta += y.falta;
      w.resta += y.resta;
    }
    return w;
  });
  // una línea por persona y motivo, con sus días
  const lista = [];
  for (const [p, l] of motivos)
    for (const m of new Set(l.filter(Boolean))) lista.push({ p, motivo: m, dias: mes.filter((_, i) => l[i] === m) });
  lista.sort((a, b) => a.p.nombre.localeCompare(b.p.nombre) || a.dias[0].localeCompare(b.dias[0]));
  return {
    total: todas.length,
    cuentan: cuentan.length,
    grupos,
    personas: Object.fromEntries(grupos.map(g => [g, cuentan.filter(p => grupoReparto(p) === g).length])),
    resta,
    ubicado,
    dias,
    lista,
    mes
  };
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
  const puestos = D.dias.some(x => x.puestos),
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
      x => (x.g[g].libres < 0 ? falta(-x.g[g].libres) : x.g[g].cerrado ? 0 : x.g[g].libres),
      x => (x.g[g].libres < 0 ? "falta" : x.g[g].cerrado ? "cerrado" : x.g[g].libres ? "ok" : ""),
      x => (x.g[g].libres < 0 ? "Falta gente aunque nadie descanse" : x.g[g].cerrado ? "Este grupo no descansa este día" : ""),
      "suma"
    );
  const descansan = (t, g) =>
    fila(
      t,
      x => menos(x.g[g].puestos),
      x => (x.g[g].falta && x.g[g].puestos ? "falta" : x.g[g].cerrado ? "cerrado" : ""),
      x => (x.g[g].falta && x.g[g].puestos ? falta(x.g[g].falta) : "")
    );
  const noPueden = fila(
    "No pueden",
    x => menos(x.no.length),
    () => "",
    x => x.no.map(p => `${p.nombre}: ${porQueNoPuede(p, x.iso).toLowerCase()}`).join("\n")
  );
  const conPersona = fila("Con persona", x => x.sorteo.turnos - x.sin.length),
    sinPersona = fila(
      "Sin persona",
      x => x.sin.length || (x.sorteo.turnos ? "✓" : ""),
      x => (!x.sin.length ? "ok" : final || D.ubicado ? "falta" : ""),
      x => (x.sin.length ? x.sin.map(f => f.horario).join("\n") : ""),
      "suma"
    );
  const ambos = f => D.grupos.map(g => f(esc(nombreReparto(g)), g)).join("");
  return (
    `<table class="t-cobm t-disp"><thead><tr><th></th>${cab}</tr></thead><tbody>` +
    fila("Turnos en el sorteo", x => x.sorteo.turnos) +
    (D.dias.some(x => x.sorteo.perc) ? fila("De ellos, percnota", x => x.sorteo.perc || "") : "") +
    (D.dias.some(x => x.sorteo.ojt) ? fila("De ellos, OJT", x => x.sorteo.ojt || "") : "") +
    (final
      ? noPueden +
        ambos((t, g) => descansan(`Descansan, ${t}`, g)) +
        fila("Quedan", x => x.quedan - x.puestos, undefined, undefined, "suma")
      : fila("Personas", () => D.cuentan) +
        noPueden +
        fila("Disponibles", x => x.quedan, undefined, undefined, "suma") +
        ambos((t, g) => pueden(`Pueden descansar, ${t}`, g)) +
        (puestos ? ambos((t, g) => descansan(`Descansan, ${t}`, g)) : "")) +
    (final || D.ubicado ? conPersona : "") +
    sinPersona +
    `</tbody></table>`
  );
}

// Por qué un turno está sin persona. Se prueba el turno en cada persona de su grupo que tiene el día libre, con las mismas reglas
// de la Programación, y se dice lo que más se repite. Devuelve { resumen, texto }.
function motivoSinPersona(iso, f, V, X) {
  const d = iso.slice(8),
    req = requisitos(d, f),
    otra = a => !/^(No es del grupo|Es de carga)/.test(a[1]);
  if (req.tipo === "OJT") return { resumen: "son de capacitación (OJT): se asignan a mano", texto: "El OJT se asigna a mano." };
  const grupo = V.ps.filter(p => ubicableAuto(p) && evaluar(p, req).every(a => a[0] !== "rojo" || otra(a))),
    tipo = p => V.celdas[`${p.id}|${iso}`].inf.tipo,
    quien = req.tipo === "AGENTE DE VUELO" ? "vuelos" : nombreReq(req);
  if (!grupo.length) return { resumen: `no hay nadie de ${quien}`, texto: `No hay nadie de ${quien}.` };
  const libres = grupo.filter(p => tipo(p) === "vacio" && !porQueNoPuede(p, iso)),
    descansan = grupo.filter(p => tipo(p) === "D" && !porQueNoPuede(p, iso)).length;
  if (!libres.length)
    return {
      resumen: "por falta de gente",
      texto: descansan
        ? `Falta gente de ${quien}: ${cuantos(descansan, "descansa", "descansan")} y los demás trabajan o no pueden.`
        : `Falta gente de ${quien} y nadie descansa: necesitas apoyo o cambiar una novedad de fecha.`
    };
  const causas = {},
    dice = {
      restriccion: ["por restricciones de horario", "tienen una restricción"],
      curso: ["por falta de curso", `no tienen el curso ${(req.cursos || []).join(", ")}`],
      descanso: ["por horas de descanso", "no alcanzan a descansar entre turnos"],
      seguidos: ["por días o turnos seguidos", "pasarían los días o turnos seguidos"],
      otro: ["por otras reglas", "no cumplen otra regla"]
    };
  let puede = 0;
  for (const p of libres) {
    const malos = probarTurno(p, iso, f.id, V, X).filter(a => prohibeAuto([a[0], a[2].replace(/^El \S+ \d+: /, "")]));
    if (!malos.length) {
      puede++;
      continue;
    }
    const t = malos.map(a => a[2]),
      c = t.map(claseAlerta),
      k = t.some(x => /Restricción/.test(x))
        ? "restriccion"
        : ["curso", "descanso", "seguidos"].find(x => c.includes(x)) || "otro";
    causas[k] = (causas[k] || 0) + 1;
  }
  const n = cuantos(libres.length, "persona libre", "personas libres");
  if (puede)
    return {
      resumen: "que alguien libre sí puede tomar",
      texto: `Hay ${cuantos(puede, "persona libre que puede", "personas libres que pueden")}: ponlo a mano o vuelve a ubicar.`
    };
  const [k] = Object.entries(causas).sort((a, b) => b[1] - a[1])[0];
  return { resumen: dice[k][0], texto: `Hay ${n} de ${quien}, pero ${dice[k][1]}.` };
}

// Los motivos de todos los turnos sin persona de esos días: { iso: [motivo, …] }. Los turnos iguales de un día se miran una vez.
function motivosSinPersona(dias) {
  const V = validarProg(),
    X = contextoReglas(V.cols),
    out = {};
  for (const x of dias) {
    const ya = {};
    out[x.iso] = x.sin.map(f => {
      const r = requisitos(x.iso.slice(8), f);
      return (ya[[f.horario, r.tipo, r.carga, r.cursos]] ||= motivoSinPersona(x.iso, f, V, X));
    });
  }
  return out;
}

// El detalle de un día, con los mismos turnos del sorteo y de la Programación: por grupo, qué turnos están sin persona y por qué,
// quiénes no pueden y quiénes descansan.
async function verDiaDisp(iso) {
  const D = datosDisponibles(),
    x = D.dias.find(y => y.iso === iso),
    d = iso.slice(8),
    filas = filasSorteo(d).map(f => ({ f, req: requisitos(d, f), sin: x.sin.includes(f) })),
    todas = activas()
      .filter(p => seCuenta(p) || esPercP(p))
      .filter(p => !tiposDe(p).includes("NO OPERATIVO")),
    descansan = todas.filter(p => !porQueNoPuede(p, iso) && infoCelda(p.id, iso).tipo === "D"),
    no = todas.filter(p => porQueNoPuede(p, iso));
  const fila = (nombre, deTurno, dePersona, cl = "") => {
    const t = filas.filter(y => deTurno(y.req)),
      sin = t.filter(y => y.sin).length,
      ps = todas.filter(dePersona),
      n = no.filter(dePersona).length,
      desc = descansan.filter(dePersona).length;
    if (!ps.length && !t.length) return "";
    const celdas = [t.length || "", t.length ? t.length - sin : "", sin || "", ps.length || "", n || "", desc || ""];
    return (
      `<tr class="${cl}"><td>${esc(nombre)}</td>` +
      celdas.map((v, i) => `<td class="${i === 2 && sin && D.ubicado ? "falta" : ""}">${v}</td>`).join("") +
      `<td>${ps.length ? ps.length - n - desc : ""}</td></tr>`
    );
  };
  const cargas = D.grupos.filter(g => /^CARGA\|/.test(g)).map(g => g.slice(6)),
    motivos = D.ubicado ? motivosSinPersona([x])[iso] : [],
    dice = !D.ubicado
      ? "Todavía no se han ubicado los turnos de este mes."
      : x.sin.length
        ? `${cuantos(x.sin.length, "turno", "turnos")} sin persona de ${x.sorteo.turnos} en el sorteo`
        : "Todos los turnos tienen persona.";
  const html =
    `<p class="an-t ${D.ubicado && x.sin.length ? "malo" : ""}">${dice}</p>` +
    (`<div class="desliza"><table class="t-dia"><thead><tr><th>Grupo</th><th>Turnos</th><th>Con persona</th>` +
      `<th>Sin persona</th>` +
      `<th>Personas</th><th>No pueden</th><th>Descansan</th><th>Quedan</th></tr></thead><tbody>`) +
    ["AGENTE DE VUELO", "TERNA", "TODO", "CARGA"]
      .map(g =>
        fila(
          nombreGrupo(g),
          r => r.tipo === g,
          p => seCuenta(p) && grupoCob(p) === g
        )
      )
      .join("") +
    cargas
      .map(c =>
        fila(
          nombreGrupo(`CARGA|${c}`),
          r => r.carga === c,
          p => seCuenta(p) && grupoCob(p) === "CARGA" && cargasDe(p).includes(c),
          "cob-sub"
        )
      )
      .join("") +
    fila("Percnota", r => r.tipo === "PERCNOTA", esPercP) +
    fila(
      "Capacitación (OJT)",
      r => r.tipo === "OJT",
      () => false
    ) +
    fila(
      "Total",
      () => true,
      () => true,
      "suma"
    ) +
    `</tbody></table></div>` +
    (motivos.length
      ? `<p><b>Turnos sin persona</b></p>${x.sin
          .map((f, i) => `<p>${esc(f.horario)}: ${esc(motivos[i].texto)}</p>`)
          .filter((t, i, l) => l.indexOf(t) === i)
          .join("")}`
      : "") +
    `<div class="an-dos"><div><p><b>No pueden (${no.length})</b></p>` +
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
        `<p>${esc(enLista(D.grupos.map(g => `${D.personas[g]} de ${nombreReparto(g)}`)))}.</p>`
      : `<h2>Todavía no hay personas</h2><p>Impórtalas en la pestaña Programación.</p>`) +
    `</div><div class="panel">${htmlConfigDescansos()}</div></div>` +
    `<div class="panel cob-mes"><h3>Todo el mes <span>toca un día para ver el detalle</span></h3>` +
    `<div class="desliza">${htmlTablaDisp(D)}</div>` +
    (`<p class="nota"><i class="m-cerrado"></i> Ese grupo no descansa &nbsp; <i class="m-falta">` +
      `</i> Falta gente o hay turnos sin persona &nbsp; Los turnos son los del sorteo; las personas van sin percnotas.</p></div>`) +
    `<div class="disp-c dos">${htmlQuienNoPuede(D)}${htmlCasosDesc(V)}</div>`;
  bindTabsProg();
  bindConfigDescansos();
  bindCasosDesc(main);
  main.querySelectorAll("[data-dispdia]").forEach(th => (th.onclick = () => verDiaDisp(th.dataset.dispdia)));
  main.querySelectorAll("[data-dispp]").forEach(tr => (tr.onclick = () => irACeldaProg(...tr.dataset.dispp.split("|"))));
}
