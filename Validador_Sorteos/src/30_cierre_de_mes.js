/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 30 · Análisis de cierre del mes
   ──────────────────────────────────────────────────────────────────────────
   Al terminar el mes, un Excel para decidir qué turnos de vuelos conviene mantener el mes siguiente.
   Por cada turno de vuelos de cada día (una fila del sorteo = una persona):
   - Obligatorio: sus vuelos no caben en el tiempo libre de los demás turnos de ese día. Si se quita, quedan
     posiciones sin cubrir (dice cuál vuelo y de qué hora a qué hora).
   - Opcional: no tuvo vuelos, o todos sus vuelos caben en el tiempo libre de otros turnos del día (dice en cuáles).
     Se evalúa paso a paso: se quita primero el turno con menos trabajo; sus vuelos pasan a ocupar el tiempo libre de
     los otros y se vuelve a evaluar. Así los opcionales de un día se pueden quitar todos juntos sin dejar huecos.
   Los puestos fijos (percnota, carga, terna) no entran: cumplen una función todo su horario.
   Hojas del Excel: Resumen, TURNOS DEL PLAN (capítulo 40, lunes con lunes…), Detalle (turno por turno) y, con la
   copia de la base, PROY. VS OPER. (TURNOS) y las de proyección contra operación.
   Usa:  val(), diaDe(), tiempos() (capítulo 14), entregar(), relleno(), borde (capítulo 11), DSEM_L, esAnt.
   Deja: analizarDiaCierre(), datosCierre(), excelCierreMes().
   ══════════════════════════════════════════════════════════════════════════ */

const REVISAR_GRASA = 50; // % de tiempo sin vuelos desde el que un turno se marca "Revisar"

// Analiza los turnos de vuelos de un día. Devuelve una fila por turno con su clase y su motivo.
function analizarDiaCierre(d) {
  const v = val(d),
    dia = diaDe(d),
    vs = APP.rec.vuelos[d] || [];
  const porId = Object.fromEntries(vs.map(x => [x.id, x])),
    activos = new Set(vs.filter(x => !x.cancelado && !x.excluido).map(x => x.id));
  const hh = s => SC.hhmm(s * 15),
    rango = sl => `${hh(sl[0])} a ${hh(sl[sl.length - 1] + 1)}`;
  const turnos = [];
  dia.filas.forEach((f, r) => {
    if (f.fijo || esAnt(f) || SC.esOjt(f.horario) || !tiempos(f.horario || "")) return;
    const vf = v.filas[r];
    if (!vf) return;
    const enTurno = new Set(),
      porFid = {};
    vf.celdas.forEach((c, s) => {
      if (c.turno) enTurno.add(s);
      for (const id of new Set((c.fids || []).filter(x => activos.has(x)))) (porFid[id] ||= []).push(s);
    });
    // cada vuelo de la fila es un bloque de cuadritos que hay que poder pasar a otra persona
    const piezas = Object.entries(porFid)
      .map(([fid, sl]) => ({ fid, codigo: (porId[fid] || {}).codigo || fid, slots: sl.sort((a, b) => a - b) }))
      .sort((a, b) => a.slots[0] - b.slots[0]);
    const ocup = new Set(piezas.flatMap(p => p.slots));
    const conV = [...enTurno].filter(s => ocup.has(s)).length;
    turnos.push({
      r,
      fila: r + 1,
      horario: SC.norm(f.horario).toUpperCase(),
      enTurno,
      ocup,
      piezas,
      horas: enTurno.size / 4,
      horasV: conV / 4,
      grasa: enTurno.size ? Math.round(((enTurno.size - conV) / enTurno.size) * 100) : 0,
      vuelos: [...new Set(piezas.map(p => p.codigo))]
    });
  });
  // paso a paso: primero los turnos con menos trabajo (y más grasa)
  const orden = turnos.slice().sort((a, b) => a.horasV - b.horasV || b.grasa - a.grasa);
  const quitados = new Set();
  for (const t of orden) {
    if (!t.piezas.length) {
      t.clase = "Opcional";
      t.motivo = "No tuvo vuelos: todo su tiempo fue grasa.";
      quitados.add(t);
      continue;
    }
    const otros = turnos.filter(o => o !== t && !quitados.has(o));
    const tent = new Map(otros.map(o => [o, new Set(o.ocup)])),
      destino = [];
    let falla = null;
    for (const p of t.piezas) {
      const o = otros.find(o => p.slots.every(s => o.enTurno.has(s) && !tent.get(o).has(s)));
      if (!o) {
        falla = p;
        break;
      }
      p.slots.forEach(s => tent.get(o).add(s));
      destino.push(`${p.codigo} → fila ${o.fila}`);
    }
    if (falla) {
      t.clase = "Obligatorio";
      t.falla = falla.codigo;
      t.motivo = `Si se quita, el ${falla.codigo} queda sin cubrir de ${rango(falla.slots)}: ningún otro turno está libre a esa hora.`;
    } else {
      t.clase = "Opcional";
      t.motivo = `Sus vuelos caben en el tiempo libre de otros turnos (${destino.join("; ")}).${t.grasa >= REVISAR_GRASA ? ` ${t.grasa}% de su tiempo fue sin vuelos.` : ""}`;
      for (const [o, set] of tent) o.ocup = set; // sus vuelos pasan a esos turnos
      quitados.add(t);
    }
  }
  return turnos
    .map(t => {
      const oc = [...t.ocup].filter(x => t.enTurno.has(x)); // primera y última franja con vuelos de su propio turno
      const mio = t.piezas.flatMap(p => p.slots);
      return {
        d,
        iso: fechaISO(APP.rec.mes, d),
        dow: dowISO(fechaISO(APP.rec.mes, d)),
        fila: t.fila,
        horario: t.horario,
        horas: t.horas,
        horasV: t.horasV,
        grasa: t.grasa,
        vuelos: t.vuelos,
        clase: t.clase,
        motivo: t.motivo,
        falla: t.falla || null,
        vMin: mio.length ? Math.min(...mio) : null,
        vMax: mio.length ? Math.max(...mio) : null,
        oc: oc.length
      };
    })
    .sort((a, b) => a.fila - b.fila);
}

// Todo el mes: detalle y la comparación por día de la semana.
function datosCierre() {
  const dias = diasDelMes(),
    detalle = [];
  const diasPorDow = {};
  for (const d of dias) {
    const filas = analizarDiaCierre(d);
    if (!filas.length) continue;
    (diasPorDow[dowISO(fechaISO(APP.rec.mes, d))] ||= []).push(d);
    detalle.push(...filas);
  }
  const porDow = turnosDelPlan(detalle, diasPorDow);
  return { detalle, porDow, diasPorDow };
}

// Descarga (o guarda en la carpeta de la base) el Excel del análisis de cierre.
async function excelCierreMes() {
  if (!APP.rec) return;
  toast("Analizando los turnos del mes…");
  await new Promise(r => setTimeout(r, 30));
  const { detalle, porDow, diasPorDow } = datosCierre();
  if (!detalle.length) {
    toast("Este mes todavía no tiene turnos de vuelos para analizar.");
    return;
  }
  const wb = new ExcelJS.Workbook();
  const cab = (ws, cols) =>
    titulosExcel(
      ws,
      cols.map(c => c[0]),
      cols.map(c => c[1]),
      { alto: 30 }
    );
  const fila = (ws, vals) => {
    const r = ws.addRow(vals);
    r.eachCell({ includeEmpty: true }, c => {
      c.border = borde;
      c.alignment = { vertical: "top", wrapText: true };
    });
    return r;
  };
  const COL = { "Obligatorio": "FFE5F4E4", "Opcional": "FFFFF1C2" };
  const nomDow = nombreDia;
  const fecha = iso => `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  // Resumen
  const nObl = detalle.filter(x => x.clase === "Obligatorio").length,
    nOpc = detalle.length - nObl;
  const hT = detalle.reduce((n, x) => n + x.horas, 0),
    hV = detalle.reduce((n, x) => n + x.horasV, 0),
    hOpc = detalle.filter(x => x.clase === "Opcional").reduce((n, x) => n + x.horas, 0);
  const wr = wb.addWorksheet("Resumen");
  wr.columns = [{ width: 44 }, { width: 70 }];
  const titulo = wr.addRow([`Análisis de cierre · ${nombreUnidad(APP.rec.clave)} · ${nombreMes(APP.rec.mes)}`]);
  titulo.font = { bold: true, size: 14 };
  wr.addRow([]);
  [
    ["Días con turnos de vuelos", Object.values(diasPorDow).reduce((n, l) => n + l.length, 0)],
    ["Turnos de vuelos en el mes (una persona = un turno)", detalle.length],
    ["Obligatorios", nObl],
    ["Opcionales", nOpc],
    ["Horas en turnos de vuelos", +hT.toFixed(2)],
    ["Horas con vuelos", +hV.toFixed(2)],
    ["Horas grasa de turnos de vuelos", `${+(hT - hV).toFixed(2)} (${hT ? Math.round(((hT - hV) / hT) * 100) : 0}%)`],
    ["Horas de los turnos opcionales (lo que se podría ahorrar)", +hOpc.toFixed(2)]
  ].forEach(([a, b]) => {
    const r = wr.addRow([a, b]);
    r.getCell(1).font = { bold: true };
  });
  wr.addRow([]);
  [
    ["Cómo se lee", ""],
    [
      "Obligatorio",
      "Sus vuelos no caben en el tiempo libre de ningún otro turno de ese día: si se quita, quedan posiciones sin cubrir."
    ],
    [
      "Opcional",
      "No tuvo vuelos, o todos sus vuelos caben en el tiempo libre de otros turnos del mismo día. Se evalúa paso a paso (primero el de menos trabajo), así que los opcionales de un día se pueden quitar todos juntos."
    ],
    [
      "TURNOS DEL PLAN",
      "Por día de la semana y horario: en cuántos de esos días está, cuántas personas lo hacen normalmente, qué vuelos cubre siempre (en al menos el 75% de sus días) y qué hacer con él."
    ],
    ["Eliminar", "En el 75% o más de sus días, sus vuelos cupieron en el tiempo libre de otros turnos de ese día."],
    [
      "Sustituir por …",
      "Otro horario que ya existe ese día de la semana (en el plan o en la operación) cubre sus vuelos con menos horas."
    ],
    ["Acortar a …", "50% o más de su tiempo sin vuelos y al menos 1 hora libre al inicio o al final."],
    ["Mantener", "Sin él quedan vuelos sin cubrir (dice cuáles)."],
    [
      "PROY. VS OPER. (TURNOS)",
      "Con la copia de la base leída: horarios solo en la operación (Agregar al plan si la base los usó en la mitad o más de esos días; si no, Vigilar), solo en la proyección (con qué los cambió la base) y en los dos con distinta cantidad."
    ],
    ["No incluye", "Percnota, carga y terna: cumplen una función todo su horario y no son grasa."]
  ].forEach(([a, b], i) => {
    const r = wr.addRow([a, b]);
    r.getCell(1).font = { bold: true };
    r.getCell(2).alignment = { wrapText: true, vertical: "top" };
    if (i === 0) r.getCell(1).font = { bold: true, size: 12 };
  });
  // Turnos del plan por día de la semana (capítulo 40)
  hojaTurnosDelPlan(wb, cab, fila, nomDow, porDow);
  // Detalle
  const wt = wb.addWorksheet("Detalle");
  cab(wt, [
    ["Fecha", 11],
    ["Día", 11],
    ["Fila", 6],
    ["Horario", 16],
    ["Horas", 7],
    ["Horas con vuelos", 9],
    ["Grasa", 8],
    ["Vuelos que cubrió", 40],
    ["Clasificación", 13],
    ["Por qué", 70]
  ]);
  for (const x of detalle.slice().sort((a, b) => a.iso.localeCompare(b.iso) || a.fila - b.fila)) {
    const r = fila(wt, [
      fecha(x.iso),
      nomDow(x.dow),
      x.fila,
      x.horario,
      x.horas,
      x.horasV,
      x.grasa / 100,
      x.vuelos.join(", "),
      x.clase,
      x.motivo
    ]);
    r.getCell(7).numFmt = "0%";
    r.getCell(9).fill = relleno(COL[x.clase]);
    r.getCell(9).font = { bold: true };
  }
  wt.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1 + detalle.length, column: 10 } };
  hojaTurnosProyOper(wb, cab, fila, nomDow); // capítulo 40: horarios de la proyección contra los de la operación
  hojasProyVsOper(wb, cab, fila, nomDow);
  const buf = await wb.xlsx.writeBuffer();
  const [y] = APP.rec.mes.split("-");
  entregar(
    buf,
    `CIERRE_TURNOS_${SC.up(APP.rec.base)}_${nombreMes(APP.rec.mes).split(" ")[0].toUpperCase()}_${y}.xlsx`,
    APP.rec.base,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
}

// Con la copia de la operación leída (capítulos 33 y 34): proyección contra operación por día de la semana y los
// cambios que se repiten (el mismo cambio el mismo día de la semana dos veces o más = el plan está mal ese día).
function hojasProyVsOper(wb, cab, fila, nomDow) {
  const dias = diasDelMes()
    .map(d => ({ d, iso: fechaISO(APP.rec.mes, d), R: compararDia(d) }))
    .filter(x => x.R);
  if (!dias.length) return;
  const porDow = {},
    rep = {};
  for (const { iso, R } of dias) {
    const dw = dowISO(iso),
      a = (porDow[dw] ||= { n: 0, menos: 0, mas: 0, igual: 0, aus: 0, camb: 0, func: 0, apoyo: 0, fuera: 0 });
    a.n++;
    a.menos += R.vuelos.filter(x => x.res === "menos").length;
    a.mas += R.vuelos.filter(x => x.res === "mas").length;
    a.igual += R.vuelos.filter(x => x.igual).length;
    a.fuera += R.fuera.length;
    for (const x of R.personas) {
      if (a[x.tipo] !== undefined) a[x.tipo]++;
      if (x.tipo === "camb" || x.tipo === "func" || x.tipo === "apoyo") {
        const k = `${dw}|${x.tipo}|${x.proy}|${x.oper}`;
        rep[k] ||= { dw, que: x.que.split(" · ")[0], proy: x.proy, oper: x.oper, veces: 0, quienes: new Set() };
        rep[k].veces++;
        rep[k].quienes.add(x.nombre);
      }
    }
    for (const x of R.vuelos.filter(v => v.res === "menos")) {
      const k = `${dw}|vuelo|${x.v.codigo}`;
      rep[k] ||= { dw, que: "Vuelo con posiciones de menos", proy: x.v.codigo, oper: "", veces: 0, quienes: new Set() };
      rep[k].veces++;
    }
  }
  const ws = wb.addWorksheet("Proyección vs operación");
  cab(ws, [
    ["Día de la semana", 14],
    ["Días leídos", 9],
    ["Vuelos de menos", 10],
    ["Vuelos de más", 10],
    ["Vuelos iguales", 10],
    ["Fuera del manning", 10],
    ["Ausentes", 9],
    ["Horarios cambiados", 11],
    ["Otra función en vuelos", 11],
    ["Apoyo", 8]
  ]);
  for (const dw of [1, 2, 3, 4, 5, 6, 0]) {
    const a = porDow[dw];
    if (a) fila(ws, [nomDow(dw), a.n, a.menos, a.mas, a.igual, a.fuera, a.aus, a.camb, a.func, a.apoyo]);
  }
  const wr = wb.addWorksheet("Cambios que se repiten");
  cab(wr, [
    ["Día de la semana", 14],
    ["Qué pasó", 34],
    ["Proyección", 18],
    ["Operación", 18],
    ["Veces", 7],
    ["Quiénes", 50],
    ["Lectura", 50]
  ]);
  Object.values(rep)
    .filter(x => x.veces >= 2)
    .sort((a, b) => b.veces - a.veces)
    .forEach(x =>
      fila(wr, [
        nomDow(x.dw),
        x.que,
        x.proy,
        x.oper,
        x.veces,
        [...x.quienes].join(", "),
        x.que.startsWith("Vuelo")
          ? "Revisar el plan de turnos de ese día: el vuelo se queda corto seguido"
          : "Se repite: considerar llevarlo al plan de ese día de la semana"
      ])
    );
}
