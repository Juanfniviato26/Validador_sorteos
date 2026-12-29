/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 38 · Programación de la operación: celdas grandes y resumen en Excel
   ──────────────────────────────────────────────────────────────────────────
   1. Comparar de la programación: la misma grilla con celdas grandes. Si el turno es igual se ve una vez;
      si cambió, "P:" (proyección) arriba y "O:" (operación) abajo, con color por tipo de cambio, y los
      vuelos que esa persona cubrió ese día según el sorteo (operación y proyección). Sin deducciones.
   2. Excel de la comparativa: el resumen del mes calculado sobre lo que hizo la operación, con la
      proyección al lado: tope semanal, turnos de 12 h (más y menos), descanso corrido (regla 6x1: 7 o más
      días seguidos trabajando), descanso corto entre turnos, equidad (de más y de menos) por grupo.
   Las dos versiones se leen igual (proyección leída con el mismo escáner, capítulo 36) y se emparejan por
   cédula, código o nombre (filasComunes).
   Usa:  PAREJAS / proyLista / filasComunes / normCelda / contarProg (36-37), tiempos (14), semanasMes (34).
   Deja: claseCambioProg, vuelosSorteoPorPersona, LEYENDA_CMP_PROG, datosOperProg, hojasOperProg.
   ══════════════════════════════════════════════════════════════════════════ */

// Clase de un texto de programación: vacio, descanso, ausencia, curso, turno u otro.
// Es el único clasificador de textos de la programación: lo usan la lectura de la copia (33), Comparar (37 y 38),
// el cruce (39) y el cierre (40). Usa las palabras de novedad y de curso de la ficha de la base.
function claseProg(t) {
  return leerDia(t).clase; // el lector único (capítulo 14)
}

// Tipo de cambio de una celda (para el color en Comparar).
function claseCambioProg(tp, to) {
  const cp = claseProg(tp),
    co = claseProg(to);
  if (co === "ausencia") return "cmp-aus";
  if (co === "turno" && cp !== "turno") return "cmp-nuevo";
  if (cp === "turno" && (co === "descanso" || co === "vacio")) return "cmp-desc";
  return "cmp-turno";
}

const LEYENDA_CMP_PROG =
  `<div class="leyenda-p"><span class="pc turno tv">Igual a la proyección</span>` +
  `<span class="pc op-cambia cmp-turno"><span class="pp">P: proyección</span>` +
  `<span class="po">O: cambió el turno</span></span><span class="pc op-cambia cmp-aus">Ausencia</span>` +
  `<span class="pc op-cambia cmp-nuevo">Trabajó sin estar proyectado</span>` +
  `<span class="pc op-cambia cmp-desc">Quedó en descanso o sin turno</span></div>`;

// Vuelos de cada persona en el sorteo de un día, en la operación (O) y en la proyección (P), por llave de persona
// (id del personal o nombre). El sorteo se interpreta con las mismas reglas en los dos lados (capítulos 33 y 37).
function vuelosSorteoPorPersona() {
  const cache = {};
  const porDia = (d, lado) => {
    const k = lado + d;
    if (k in cache) return cache[k];
    let I = null;
    if (lado === "O") I = interpretarDia(d);
    else {
      const P = proyLista("sorteo");
      I = P && P.dias && P.dias[d] ? interpretarFilas(d, P.dias[d]) : null;
    }
    if (!I) return (cache[k] = null);
    const cod = Object.fromEntries(vuelosDia(d).map(v => [v.id, v.codigo])),
      m = new Map();
    I.filas.forEach(f => {
      const kk = !f.ant && llavePer(f);
      if (!kk) return;
      const e = m.get(kk) || { consec: f.consec, horario: f.horario, vuelos: [], fids: [], idx: I.filas.indexOf(f) };
      vuelosFila(f).forEach(fid => {
        const c = cod[fid];
        if (c && !e.vuelos.includes(c)) {
          e.vuelos.push(c);
          e.fids.push(fid);
        }
      });
      m.set(kk, e);
    });
    return (cache[k] = m);
  };
  // undefined = no hay sorteo de ese lado; null = la persona no aparece en ese sorteo
  return (llave, iso) => {
    if (!llave || !enMes(iso)) return null;
    const d = iso.slice(8),
      o = porDia(d, "O"),
      p = porDia(d, "P");
    return { O: o ? o.get(llave) || null : undefined, P: p ? p.get(llave) || null : undefined };
  };
}

const llaveProgFila = f => (f.p ? "P:" + f.p.id : f.nombre ? "N:" + normNombre(f.nombre) : "");

// Para el Excel: [vuelos en la operación, vuelos proyectados] de un cambio de la programación.
function vuelosCambioProg(x, vs) {
  const X = opProgPersonas(),
    f = X && X.filas[x.idx],
    V = f && vs(llaveProgFila(f), x.iso);
  if (!V) return ["", ""];
  const t = e => (e === undefined ? "" : e ? e.vuelos.join(", ") || "sin vuelos" : "no aparece en el sorteo");
  return [t(V.O), t(V.P)];
}

// Textos de la proyección por fila de la copia (índice → { fecha: texto }), emparejados por cédula / código / nombre.
function proyProgPorFila() {
  const P = proyLista("prog"),
    op = opRec().prog;
  if (!P || !op || !op.filas) return null;
  const mapP = new Map(filasComunes("prog", P.filas).map(x => [x.llave, x.idx])),
    out = {};
  filasComunes("prog", op.filas).forEach(o => {
    const pi = mapP.get(o.llave);
    out[o.idx] = pi === undefined ? {} : P.filas[pi].celdas || {};
  });
  return out;
}

/* ---------------- métricas por persona (proyección y operación, con las mismas reglas) ---------------- */
// El día siguiente a una fecha.
const diaSig = iso => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

// opts.limSeg: días seguidos de trabajo permitidos (6 = regla 6x1; se marca desde el 7.º). opts.minLibres: días
// libres mínimos entre dos bloques de trabajo (percnotas: 2, ciclo 4x2).
function metricasProg(textos, isosMes, opts = {}) {
  // incluye los días anteriores al mes que traiga el libro, para los días seguidos que vienen del mes pasado
  const pc = progCfg(),
    enMesSet = new Set(isosMes),
    isos = [...new Set([...Object.keys(textos), ...isosMes])].sort();
  const limSeg = opts.limSeg || 6,
    minLibres = opts.minLibres || 0;
  const m = {
    horas: 0,
    turnos: 0,
    t12: 0,
    max12: 0,
    D: 0,
    aus: 0,
    maxSeg: 0,
    corridos: [],
    corridosRojo: [],
    mal: [],
    cortos: [],
    porIso: {},
    entre: 0,
    dTot: 0,
    dCortos: [],
    libresCortos: [],
    bloques: 0
  };
  let seg = 0,
    ini = null,
    r12 = 0,
    prev = null,
    ultT = null,
    dPend = null; // último turno y primer D desde él
  let libres = 0,
    iniLibre = null,
    huboTrabajo = false; // días libres seguidos (ciclo de percnota)
  const cerrar = fin => {
    if (seg > limSeg && isos.filter(i => i >= ini && i <= fin).some(i => enMesSet.has(i))) {
      const c = { desde: ini, hasta: fin, dias: seg };
      m.corridos.push(c);
      if (minLibres || seg > limSeg + 1) m.corridosRojo.push(c);
    }
  };
  isos.forEach((iso, k) => {
    const t = textos[iso] || "",
      L = leerDia(t),
      cl = L.clase,
      trabaja = cl === "turno" || cl === "curso",
      T = trabaja ? L.t : null;
    if (enMesSet.has(iso) && malCurso(L)) m.mal.push({ iso, txt: malCurso(L) });
    if (enMesSet.has(iso)) {
      if (T) {
        m.horas += T.dur / 60;
        if (cl === "turno") m.turnos++;
        m.porIso[iso] = T.dur / 60;
        if (T.dur >= pc.largoHoras * 60) {
          m.t12++;
          r12++;
          m.max12 = Math.max(m.max12, r12);
        } else r12 = 0;
      } else r12 = 0;
      if (cl === "descanso") m.D++;
      if (cl === "ausencia") m.aus++;
    }
    // días seguidos trabajando (regla 6x1: el 7.º día debe ser descanso)
    if (trabaja) {
      if (minLibres && huboTrabajo && libres && libres < minLibres && enMesSet.has(iso))
        m.libresCortos.push({ desde: iniLibre, dias: libres, vuelve: iso });
      if (!seg) {
        ini = iso;
        m.bloques++;
      }
      seg++;
      m.maxSeg = Math.max(m.maxSeg, seg);
      huboTrabajo = true;
      libres = 0;
    } else {
      if (seg) cerrar(isos[k - 1]);
      seg = 0;
      if (!libres) iniLibre = iso;
      libres++;
    }
    // descanso entre turnos (días seguidos): menos de las horas mínimas entre la salida y la siguiente entrada
    if (T && prev && prev.T && diaSig(prev.iso) === iso && enMesSet.has(iso)) {
      const libre = (T.ini + 1440 - prev.T.fin) / 60;
      m.entre++;
      if (libre < pc.descansoMin)
        m.cortos.push({
          iso,
          sale: SC.hhmm(prev.T.fin % 1440),
          entra: SC.hhmm(T.ini % 1440),
          horas: Math.round(libre * 10) / 10
        });
    }
    // descanso semanal (D): desde la salida del último turno antes del D hasta la entrada siguiente, mínimo 24 h
    if (cl === "descanso" && !dPend) dPend = iso;
    if (T) {
      if (dPend && ultT && enMesSet.has(dPend)) {
        const dias = Math.round((Date.parse(iso + "T12:00:00Z") - Date.parse(ultT.iso + "T12:00:00Z")) / 864e5);
        const libre = (dias * 1440 + T.ini - ultT.T.fin) / 60;
        m.dTot++;
        if (libre < pc.descansoD)
          m.dCortos.push({
            iso: dPend,
            sale: (isoS => `${SC.hhmm(ultT.T.fin % 1440)} del ${fechaDM(isoS)}`)(
              ultT.T.fin >= 1440 ? diaSig(ultT.iso) : ultT.iso
            ),
            entra: `${SC.hhmm(T.ini % 1440)} del ${fechaDM(iso)}`,
            horas: Math.round(libre * 10) / 10
          });
      }
      dPend = null;
      ultT = { iso, T };
    }
    prev = { iso, T };
  });
  if (seg) cerrar(isos[isos.length - 1]);
  return m;
}

// Personas de la copia emparejadas con la proyección, con métricas de las dos versiones.
async function datosOperProg() {
  const op = opRec().prog;
  if (!op || !op.filas) return null;
  await parejas("prog");
  const P = proyLista("prog");
  if (!P) return null;
  const isosMes = diasDelMes().map(d => fechaISO(APP.rec.mes, d)),
    sem = semanasMes();
  const kP = filasComunes("prog", P.filas),
    mapP = new Map(kP.map(x => [x.llave, x]));
  const X = opProgPersonas(),
    porIdx = new Map((X ? X.filas : []).map((f, i) => [i, f]));

  const filas = filasComunes("prog", op.filas).map(o => {
    const p = mapP.get(o.llave),
      fx = porIdx.get(o.idx),
      per = fx && fx.p;
    const tO = op.filas[o.idx].celdas || {},
      tP = p ? P.filas[p.idx].celdas || {} : {};
    const om = optsMetricas(per ? grupoCob(per) : ""),
      mo = metricasProg(tO, isosMes, om),
      mp = metricasProg(tP, isosMes, om);
    const semanas = sem.map(s => ({
      ini: s.ini,
      mes: s.mes,
      dias: s.dias.length,
      tope: s.tope,
      hp: s.dias.reduce((n, i) => n + (mp.porIso[i] || 0), 0),
      ho: s.dias.reduce((n, i) => n + (mo.porIso[i] || 0), 0)
    }));
    const cambios = isosMes.filter(i => normCelda(tO[i]) !== normCelda(tP[i])).length;
    return {
      idx: o.idx,
      nombre: o.nombre || o.etq,
      grupo: per ? grupoCob(per) : "Sin personal",
      mo,
      mp,
      semanas,
      sobreO: semanas.filter(s => s.ho > s.tope + 1e-6).length,
      sobreP: semanas.filter(s => s.hp > s.tope + 1e-6).length,
      cambios,
      enProy: !!p
    };
  });
  // equidad por grupo (solo quien trabajó algo en la operación)
  const prom = promediosPorGrupo(
    filas.filter(f => f.mo.turnos),
    {
      h: f => horasDisponible(f.mo.horas, f.mo.aus, isosMes.length),
      t: f => horasDisponible(f.mo.turnos, f.mo.aus, isosMes.length)
    }
  );
  filas.forEach(f => {
    const m = prom[f.grupo];
    const disp = x => horasDisponible(x, f.mo.aus, isosMes.length); // sin contar vacaciones ni otras ausencias
    f.difH = m && m.h ? (disp(f.mo.horas) - m.h) / m.h : 0;
    f.difT = m && m.t ? (disp(f.mo.turnos) - m.t) / m.t : 0;
    f.equidad = !f.mo.turnos
      ? "Sin turnos en la operación"
      : f.difH > EQUIDAD_TOL
        ? "Trabajó de más"
        : f.difH < -EQUIDAD_TOL
          ? "Trabajó de menos"
          : "Parejo";
  });
  return { filas, sem, prom };
}

/* ---------------- hojas del Excel de la comparativa ---------------- */
// Hojas de la programación de la operación en el Excel de la comparación. Devuelve false si no hay copia leída.
async function hojasOperProg(wb, hoja) {
  const D = await datosOperProg();
  if (!D) return false;
  hojaComparacionProg(wb, D); // la tabla de la pantalla + resultados por persona
  const r1 = redondear1,
    F = D.filas;
  const suma = (f, k) => F.reduce((n, x) => n + f(x)[k], 0);
  const wr = hoja(
    "RESUMEN OPERACIÓN",
    ["INDICADOR (PROGRAMACIÓN DEL MES)", "PROYECCIÓN", "OPERACIÓN", "DIFERENCIA"],
    [52, 14, 14, 14]
  );
  const fila = (t, p, o) => wr.addRow([t, p, o, typeof p === "number" && typeof o === "number" ? r1(o - p) : ""]);
  fila("Personas", F.filter(x => x.enProy).length, F.length);
  fila("Horas trabajadas", r1(suma(x => x.mp, "horas")), r1(suma(x => x.mo, "horas")));
  fila(
    "Turnos",
    suma(x => x.mp, "turnos"),
    suma(x => x.mo, "turnos")
  );
  fila(
    `Turnos de ${progCfg().largoHoras} h o más`,
    suma(x => x.mp, "t12"),
    suma(x => x.mo, "t12")
  );
  fila(
    progCfg().porSemana
      ? "Personas que pasan el tope alguna semana"
      : `Personas con promedio de más de ${progCfg().topeSemana} h por semana`,
    F.filter(x => x.sobreP).length,
    F.filter(x => x.sobreO).length
  );
  fila(
    "Personas con descanso corrido (7 o más días seguidos)",
    F.filter(x => x.mp.corridos.length).length,
    F.filter(x => x.mo.corridos.length).length
  );
  fila(
    `Descansos cortos (menos de ${progCfg().descansoMin} h entre turnos)`,
    F.reduce((n, x) => n + x.mp.cortos.length, 0),
    F.reduce((n, x) => n + x.mo.cortos.length, 0)
  );
  fila(
    "Ausencias (días)",
    suma(x => x.mp, "aus"),
    suma(x => x.mo, "aus")
  );
  fila(
    "Celdas cambiadas por la base",
    "",
    F.reduce((n, x) => n + x.cambios, 0)
  );
  fila("Personas que trabajaron de más (más de 15 % sobre su grupo)", "", F.filter(x => x.equidad === "Trabajó de más").length);
  fila(
    "Personas que trabajaron de menos (más de 15 % bajo su grupo)",
    "",
    F.filter(x => x.equidad === "Trabajó de menos").length
  );

  return true;
}

/* ---------------- hoja COMPARACIÓN PROGRAMACIÓN ----------------
   La misma tabla de Comparar (P tachada / O en negrita / vuelos, con el color del tipo de cambio)
   y, al final de cada fila, los resultados del mes de esa persona. Fila de totales al final. */
const COLOR_CMP_XL = { "cmp-turno": "FFFFF2CC", "cmp-aus": "FFF8D7DA", "cmp-nuevo": "FFDCE8F7", "cmp-desc": "FFE2F0D9" };
const XL_ROJO = { fill: "FFF8D7DA", font: "FF9C0006" },
  XL_AMAR = { fill: "FFFFEB9C", font: "FF7F6000" };
const personasTxt = n => `${n} ${n === 1 ? "persona" : "personas"}`;

// Columnas de resultados al final de cada fila, por tema.
function columnasResultado(pc) {
  const GRUPOS = [
    [
      "HORAS",
      [
        "Horas proy.",
        "Horas oper.",
        "Diferencia (h)",
        pc.porSemana ? `Semanas sobre ${pc.topeSemana} h` : `Promedio por semana (máx. ${pc.topeSemana} h)`,
        "Horas sobre el tope"
      ]
    ],
    [
      "TURNOS",
      [
        "Turnos proy.",
        "Turnos oper.",
        `Turnos de ${pc.largoHoras} h (mes)`,
        `Máx. ${pc.largoHoras} h seguidos (límite ${pc.largosMax})`
      ]
    ],
    [
      "DESCANSOS",
      [
        `Entre turnos de menos de ${pc.descansoMin} h`,
        "Menor descanso entre turnos (h)",
        "Semanales (D) de menos de 24 h",
        "Días D en el mes",
        "Días seguidos máx. (7 o más = falta el descanso)"
      ]
    ],
    [
      "CAMBIOS DE LA OPERACIÓN",
      [
        "Celdas cambiadas",
        "Cambió el turno",
        "Ausencias",
        "Trabajó sin estar proyectado",
        "Quedó en descanso o sin turno",
        "Vuelos en turnos cambiados"
      ]
    ],
    ["EQUIDAD", ["Horas frente a su grupo", "Resultado"]],
    ["LECTURA", ["Qué encontró"]]
  ];
  return GRUPOS;
}

// Encabezado en dos niveles: datos de la persona, los días del mes y los resultados.
function encabezadoComparacion(cols, ws, GRUPOS, c0, ultima, marino) {
  const nota = ws.getRow(1).getCell(c0);
  nota.value =
    "Resultados: rojo = rompe una regla · amarillo = vigilar. Pasa el mouse por las celdas con triángulo rojo para ver las fechas.";
  ws.mergeCells(1, c0, 1, ultima);
  nota.alignment = { vertical: "middle" };
  nota.font = { italic: true };
  ws.getRow(1).height = 42;
  // filas 2 y 3: encabezado en dos niveles
  const r2 = ws.getRow(2),
    r3 = ws.getRow(3);
  r2.getCell(1).value = "PERSONA";
  ws.mergeCells(2, 1, 2, 4);
  r2.getCell(5).value = "PROGRAMACIÓN DEL MES (P = proyección · O = operación)";
  if (cols.length > 1) ws.mergeCells(2, 5, 2, c0 - 1);
  let k = c0;
  GRUPOS.forEach(([g, l]) => {
    r2.getCell(k).value = g;
    if (l.length > 1) ws.mergeCells(2, k, 2, k + l.length - 1);
    l.forEach((t, j) => {
      r3.getCell(k + j).value = t;
    });
    k += l.length;
  });
  ["#", "Persona", "Grupo de personal", "Cursos"].forEach((t, j) => {
    r3.getCell(1 + j).value = t;
  });
  cols.forEach((iso, j) => {
    r3.getCell(5 + j).value = `${DSEM_L[dowISO(iso)].slice(0, 3)}\n${fechaDM(iso)}`;
  });
  for (let c = 1; c <= ultima; c++) {
    marino(r2.getCell(c));
    marino(r3.getCell(c));
  }
  for (let c = c0; c <= ultima; c++) {
    r2.getCell(c).fill = relleno(C.azul);
    r3.getCell(c).fill = relleno(C.azul);
  }
  r2.height = 20;
  r3.height = 74;
  [5, 34, 18, 16].forEach((w, j) => {
    ws.getColumn(1 + j).width = w;
  });
  cols.forEach((_, j) => {
    ws.getColumn(5 + j).width = 14;
  });
  GRUPOS.flatMap(g => g[1]).forEach((_, j) => {
    ws.getColumn(c0 + j).width = 12;
  });
  ws.getColumn(ultima).width = 60;
  ws.views = [{ state: "frozen", xSplit: 4, ySplit: 3 }];
}

// Las celdas de los días de una persona: igual, o P (proyección) y O (operación) con el color del cambio.
function celdasComparacion({ cols, vs, pinta, f, row, tp0, cuenta, vuelos, hayCambio, conVuelos }) {
  cols.forEach((iso, j) => {
    const c = f.celdas[iso],
      to = c ? c.t : "",
      tp = tp0[iso] || "",
      cel = row.getCell(5 + j);
    const corto2 = t => (t && claseProg(t) === "turno" ? corto(t) : t);
    cel.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cel.border = borde;
    if (normCelda(tp) !== normCelda(to)) {
      hayCambio = true;
      const tipo = claseCambioProg(tp, to);
      cuenta[tipo]++;
      const V = vs(llaveProgFila(f), iso),
        nv = V && V.O ? V.O.vuelos.length : 0;
      vuelos += nv;
      if (nv) conVuelos = true;
      cel.value = {
        richText: [
          { text: `P: ${corto2(tp) || "vacío"}\n`, font: { strike: true, size: 8, color: { argb: "FF7F7F7F" } } },
          { text: `O: ${corto2(to) || "vacío"}`, font: { bold: true } },
          ...(nv ? [{ text: `\n✈ ${nv} ${nv === 1 ? "vuelo" : "vuelos"}`, font: { size: 8, color: { argb: "FF595959" } } }] : [])
        ]
      };
      cel.fill = relleno(COLOR_CMP_XL[tipo]);
    } else {
      cel.value = corto2(to);
      if (claseProg(to) === "descanso") pinta(cel, "FFEAF4E0", true, "FF375623");
      else if (claseProg(to) === "ausencia") pinta(cel, "FFFCE4E4");
    }
  });
  return { vuelos, hayCambio, conVuelos };
}

// Notas de Excel con las fechas de cada problema.
function notasConFechas(r1, c0, row, x, mo) {
  // fechas en notas (lo que antes eran hojas sueltas)
  const fm = fechaDM,
    notaEn = (j, l) => {
      if (l.length) row.getCell(c0 + j).note = l.join("\n");
    };
  notaEn(
    3,
    x.semanas.filter(s => s.ho > s.tope + 1e-6).map(s => periodoTxt(s, s.ho))
  );
  notaEn(
    9,
    mo.cortos.map(c => `${fm(c.iso)}: salió ${c.sale}, entró ${c.entra} → ${c.horas} h`)
  );
  notaEn(
    11,
    mo.dCortos.map(c => `D del ${fm(c.iso)}: salió ${c.sale}, entró ${c.entra} → ${c.horas} h`)
  );
  notaEn(
    13,
    mo.corridos.map(c => `Del ${fm(c.desde)} al ${fm(c.hasta)}: ${c.dias} días seguidos`)
  );
}

// Horas por semana, en promedio, que hizo una persona en la operación.
const promedioDe = x =>
  promSemana(
    x.semanas.reduce((n, s) => n + s.ho, 0),
    x.semanas.reduce((n, s) => n + s.dias, 0)
  );

// Última columna: los problemas de la persona en una frase.
function lecturaPersona({ pc, r1, ultima, row, x, mo, sobreH, minDesc, maxCorr, equi }) {
  // lectura
  const partes = [];
  if (x.sobreO) partes.push(sobreTxt(pc, sobreH, x.sobreO, promedioDe(x)));
  if (mo.cortos.length)
    partes.push(
      `${mo.cortos.length} de ${mo.entre} descansos entre turnos de menos de ${pc.descansoMin} h (mín. ${r1(minDesc)} h)`
    );
  if (mo.dCortos.length) partes.push(`${mo.dCortos.length} de ${mo.dTot} descansos semanales de menos de 24 h`);
  if (maxCorr >= 7) partes.push(`${maxCorr} días seguidos sin descanso`);
  if (mo.max12 > pc.largosMax) partes.push(`${mo.max12} turnos de ${pc.largoHoras} h seguidos`);
  const grave = partes.length > 0;
  if (equi) partes.push(`${pctSigno(x.difH)} horas frente a su grupo`);
  const lec = row.getCell(ultima);
  lec.value = partes.length ? partes.join(" · ") : mo.turnos ? "Sin problemas" : "Sin turnos en la operación";
  lec.alignment = { vertical: "middle", wrapText: true };
  lec.border = borde;
  if (grave) {
    lec.fill = relleno(XL_ROJO.fill);
    lec.font = { color: { argb: XL_ROJO.font } };
  } else if (partes.length) {
    lec.fill = relleno(XL_AMAR.fill);
    lec.font = { color: { argb: XL_AMAR.font } };
  }
  return { partes, grave };
}

// Resultados del mes de una persona, con el color de la regla que rompe, y la suma a los totales.
function resultadosPersona({ pc, r1, c0, ultima, T, row, x, cuenta, vuelos }) {
  // resultados del mes
  const mo = x.mo,
    mp = x.mp;
  const sobreH = x.semanas.reduce((n, s) => n + Math.max(0, s.ho - s.tope), 0);
  const minDesc = mo.cortos.length ? Math.min(...mo.cortos.map(c => c.horas)) : null;
  const maxCorr = mo.corridos.length ? Math.max(...mo.corridos.map(c => c.dias)) : mo.maxSeg;
  const nCambios = Object.values(cuenta).reduce((a, b) => a + b, 0);
  const vals = [
    r1(mp.horas),
    r1(mo.horas),
    r1(mo.horas - mp.horas),
    pc.porSemana ? `${x.sobreO} de ${x.semanas.length}` : r1(promedioDe(x)),
    r1(sobreH),
    mp.turnos,
    mo.turnos,
    mo.t12,
    mo.max12,
    `${mo.cortos.length} de ${mo.entre}`,
    minDesc === null ? "" : minDesc,
    `${mo.dCortos.length} de ${mo.dTot}`,
    mo.D,
    maxCorr,
    nCambios,
    cuenta["cmp-turno"],
    cuenta["cmp-aus"],
    cuenta["cmp-nuevo"],
    cuenta["cmp-desc"],
    vuelos,
    mo.turnos ? pctSigno(x.difH) : "",
    x.equidad.replace("Trabajó de más", "De más").replace("Trabajó de menos", "De menos")
  ];
  // posición del valor → rompe una regla (rojo) o hay que vigilarlo (amarillo)
  const equi = /de más|de menos/i.test(x.equidad);
  const rojo = {
    3: x.sobreO > 0,
    4: sobreH > 0,
    8: mo.max12 > pc.largosMax,
    9: mo.cortos.length > 0,
    10: mo.cortos.length > 0,
    11: mo.dCortos.length > 0,
    13: maxCorr >= 7
  };
  const amar = {
    2: Math.abs(mo.horas - mp.horas) >= 12,
    8: mo.max12 === pc.largosMax,
    16: cuenta["cmp-aus"] > 0,
    20: equi,
    21: equi
  };
  vals.forEach((v, j) => {
    const cl = row.getCell(c0 + j);
    cl.value = v;
    cl.border = borde;
    cl.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    const est = rojo[j] ? XL_ROJO : amar[j] ? XL_AMAR : null;
    if (est) {
      cl.fill = relleno(est.fill);
      cl.font = { bold: true, color: { argb: est.font } };
    }
  });
  notasConFechas(r1, c0, row, x, mo);
  const { partes, grave } = lecturaPersona({ pc, r1, ultima, row, x, mo, sobreH, minDesc, maxCorr, equi });
  // totales
  Object.assign(T, {
    hp: T.hp + mp.horas,
    ho: T.ho + mo.horas,
    sobreS: T.sobreS + (x.sobreO ? 1 : 0),
    sobreH: T.sobreH + sobreH,
    tp: T.tp + mp.turnos,
    to: T.to + mo.turnos,
    t12: T.t12 + mo.t12,
    cortos: T.cortos + mo.cortos.length,
    entre: T.entre + mo.entre,
    dCortos: T.dCortos + mo.dCortos.length,
    dTot: T.dTot + mo.dTot,
    D: T.D + mo.D,
    corridos: T.corridos + (maxCorr >= 7 ? 1 : 0),
    celdas: T.celdas + nCambios,
    turno: T.turno + cuenta["cmp-turno"],
    aus: T.aus + cuenta["cmp-aus"],
    nuevo: T.nuevo + cuenta["cmp-nuevo"],
    desc: T.desc + cuenta["cmp-desc"],
    vuelos: T.vuelos + vuelos,
    rompe: T.rompe + (grave ? 1 : 0),
    vigilar: T.vigilar + (!grave && partes.length ? 1 : 0),
    mas: T.mas + (/de más/i.test(x.equidad) ? 1 : 0),
    menos: T.menos + (/de menos/i.test(x.equidad) ? 1 : 0),
    minDesc: minDesc === null ? T.minDesc : T.minDesc === null ? minDesc : Math.min(T.minDesc, minDesc)
  });
}

// Fila TOTAL BASE.
function filaTotales(X, r1, ws, c0, ultima, T) {
  // fila de totales
  const rt = ws.getRow(4 + X.filas.length);
  rt.getCell(2).value = `TOTAL BASE (${X.filas.length} personas)`;
  const tv = [
    r1(T.hp),
    r1(T.ho),
    r1(T.ho - T.hp),
    personasTxt(T.sobreS),
    r1(T.sobreH),
    T.tp,
    T.to,
    T.t12,
    "",
    `${T.cortos} de ${T.entre}`,
    T.minDesc === null ? "" : T.minDesc,
    `${T.dCortos} de ${T.dTot}`,
    T.D,
    personasTxt(T.corridos),
    T.celdas,
    T.turno,
    T.aus,
    T.nuevo,
    T.desc,
    T.vuelos,
    "",
    `${T.mas} de más · ${T.menos} de menos`,
    `${T.rompe} ${T.rompe === 1 ? "persona rompe" : "personas rompen"} reglas · ${T.vigilar} para vigilar`
  ];
  tv.forEach((v, j) => {
    rt.getCell(c0 + j).value = v;
  });
  for (let c = 1; c <= ultima; c++) {
    const cl = rt.getCell(c);
    cl.fill = relleno("FFD9E1F2");
    cl.font = { bold: true };
    cl.border = borde;
    cl.alignment = { horizontal: c === ultima || c === 2 ? "left" : "center", vertical: "middle", wrapText: true };
  }
  rt.height = 30;
}

// Hoja COMPARACIÓN PROGRAMACIÓN: la misma tabla P/O de la pantalla, con las cuentas de cada persona al final de su fila.
function hojaComparacionProg(wb, D) {
  const X = opProgPersonas();
  if (!X) return;
  const pc = progCfg(),
    r1 = redondear1,
    cols = X.cols.filter(enMes),
    vs = vuelosSorteoPorPersona(),
    proyX = proyProgPorFila() || {};
  const porIdx = new Map(D.filas.map(x => [x.idx, x]));
  const ws = wb.addWorksheet("COMPARACIÓN PROGRAMACIÓN");
  const GRUPOS = columnasResultado(pc);
  const c0 = 5 + cols.length; // primera columna de resultados
  const nRes = GRUPOS.reduce((n, g) => n + g[1].length, 0),
    ultima = c0 + nRes - 1;
  const pinta = (c, f, bold, color) => {
    if (f) c.fill = relleno(f);
    if (bold || color) c.font = { bold: !!bold, ...(color ? { color: { argb: color } } : {}) };
  };
  const marino = c => {
    c.fill = relleno(C.marino);
    c.font = { bold: true, color: { argb: C.blanco } };
    c.border = borde;
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  };
  // fila 1: leyenda
  [
    ["Igual a la proyección", null],
    ["P tachada / O: cambió el turno", COLOR_CMP_XL["cmp-turno"]],
    ["Ausencia", COLOR_CMP_XL["cmp-aus"]],
    ["Trabajó sin estar proyectado", COLOR_CMP_XL["cmp-nuevo"]],
    ["Quedó en descanso o sin turno", COLOR_CMP_XL["cmp-desc"]]
  ].forEach(([t, f], i) => {
    const c = ws.getRow(1).getCell(2 + i);
    c.value = t;
    c.border = borde;
    c.alignment = { wrapText: true, vertical: "middle", horizontal: "center" };
    if (f) c.fill = relleno(f);
  });
  encabezadoComparacion(cols, ws, GRUPOS, c0, ultima, marino);
  // filas de personas
  const T = {
    hp: 0,
    ho: 0,
    sobreS: 0,
    semN: 0,
    sobreH: 0,
    tp: 0,
    to: 0,
    t12: 0,
    cortos: 0,
    entre: 0,
    dCortos: 0,
    dTot: 0,
    D: 0,
    corridos: 0,
    celdas: 0,
    turno: 0,
    aus: 0,
    nuevo: 0,
    desc: 0,
    vuelos: 0,
    rompe: 0,
    vigilar: 0,
    mas: 0,
    menos: 0,
    minDesc: null
  };
  X.filas.forEach((f, i) => {
    const row = ws.getRow(4 + i),
      x = porIdx.get(i),
      tp0 = proyX[i] || {};
    const p = f.p,
      sub = p ? [p.posicion, p.grupo].filter(Boolean).join(" · ") : "no está en el personal";
    row.getCell(1).value = i + 1;
    row.getCell(2).value = {
      richText: [
        { text: f.nombre || "(sin nombre)", font: { bold: true } },
        { text: "\n" + sub, font: { size: 8, color: { argb: "FF666666" } } }
      ]
    };
    row.getCell(3).value = p ? tiposDe(p).join(", ") : "";
    row.getCell(4).value = p ? cursosDe(p).join(", ") : "";
    const cuenta = { "cmp-turno": 0, "cmp-aus": 0, "cmp-nuevo": 0, "cmp-desc": 0 };
    let vuelos = 0,
      hayCambio = false,
      conVuelos = false;
    ({ vuelos, hayCambio, conVuelos } = celdasComparacion({
      cols,
      vs,
      pinta,
      f,
      row,
      tp0,
      cuenta,
      vuelos,
      hayCambio,
      conVuelos
    }));
    row.height = conVuelos ? 58 : hayCambio ? 44 : 30;
    [1, 2, 3, 4].forEach(c => {
      const cl = row.getCell(c);
      cl.border = borde;
      cl.alignment = { vertical: "middle", wrapText: true, horizontal: c === 1 ? "center" : "left" };
    });
    if (!x) {
      row.getCell(c0).value = "Sin datos de la operación para esta fila.";
      return;
    }
    resultadosPersona({ pc, r1, c0, ultima, T, row, x, cuenta, vuelos });
  });
  filaTotales(X, r1, ws, c0, ultima, T);
}
