/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 18 · Novedades y tránsitos
   ──────────────────────────────────────────────────────────────────────────
   Comparar los archivos de Wingo y JetSMART con el sorteo (nuevos, cancelados, atrasos) y calcular los
   tránsitos largos y las pernoctas.
   Usa:  El sorteo y aplicarReglas.
   Deja: Las pestañas Novedades y Tránsitos.
   ══════════════════════════════════════════════════════════════════════════ */

/* ===================== NOVEDADES Y TRÁNSITOS =====================
   Compara una actualización de la aerolínea contra los vuelos del sorteo y aplica los cambios a la
   proyección abierta. Cuatro lectores independientes, uno por archivo:
     COPA    FECHA · Día de la semana · No. Vuelo · Origen · Destino · Hora salida · Hora llegada
     WINGO   encabezado DÍA · VUELO · ORIGEN · DESTINO · HOS (hora de salida)
     JS_EFF  JetSMART "tránsito largo": EFFECTIVE FROM · EFFECTIVE TO · ETD · ETA · FLIGHT · DOW · DEPARTURE · ARRIVAL · AC
     JS_DIA  JetSMART diario: DATE · Route · FLT · REG · DEP · ARR · STD · STA · PAX
   Comparación (igual que las macros Comparar_Wingo y Comparar_JetSmart): se empareja por fecha + número de vuelo,
   solo vuelos que salen de la base de la proyección y solo en las fechas que trae el archivo.
     hora distinta  -> ATRASO / ADELANTO (diferencia más corta, cruzando medianoche bien)
     solo en archivo -> NUEVO (verde; se agrega al sorteo con el esquema de Reglas y queda por asignar)
     solo en sorteo  -> CANCELADO (rojo; no se borra)
   Lo aplicado se guarda en rec.novedades y se vuelve a poner solo al abrir la proyección (aplicarNovedades), así
   sobrevive a recargar el manning y se puede desaplicar.
   Tránsitos (solo JetSMART, que trae matrícula y STA): filas del mismo avión ordenadas por matrícula, fecha y STD;
   tránsito = STD de un vuelo − STA del vuelo anterior del mismo avión. Se guardan para todas las bases en
   IndexedDB (__transitos__). El último archivo cargado es el oficial: reemplaza toda la tabla. Si cambia o ya no trae
   un tránsito que ya se aplicó al sorteo, solo se avisa (avisosTransitos), no se toca el sorteo. "Aplicar" marca el vuelo en dorado (rec.transitos) y permite alargar su cobertura
   de a 15 min hacia atrás en todas sus posiciones; "Guardar cambios" quita el dorado y deja lo alargado. */

const TRANSITO_LARGO = 63; // minutos: más de 1:03 es tránsito largo (como el archivo manual); se cambia en la pestaña Tránsitos
const TRANSITO_MAX = 360; // más de 6 h en tierra: sigue siendo tránsito largo, con nota "revisar manualmente"
const PERNOCTA_MIN = 180; // el avión cambia de día y pasa más de 3 h en tierra: PERNOCTA (no es tránsito)

// Minutos en tierra desde los que un tránsito es largo (1:03 si no se ha cambiado).
const umbralLargo = () => {
  const u = APP.reglas && APP.reglas.transitoLargo;
  return u >= 0 && u !== null && u !== "" ? +u : TRANSITO_LARGO;
};

const FUENTES = {
  WINGO: { nombre: "Wingo", aerolinea: "WINGO", ayuda: "El archivo de cambios que envía Wingo." },
  JS_EFF: {
    nombre: "JetSMART · tránsito largo",
    aerolinea: "JETSMART",
    ayuda: "El archivo de tránsitos largos de JetSMART (con fechas desde y hasta).",
    soloSusRutas: true
  },
  JS_DIA: {
    nombre: "JetSMART · programación diaria",
    aerolinea: "JETSMART",
    ayuda: "La programación del día que envía JetSMART.",
    soloSusRutas: true
  },
  COPA: {
    nombre: "COPA",
    aerolinea: "COPA",
    ayuda: "El archivo de itinerario de COPA (FECHA, No. Vuelo, Origen, Destino, Hora salida).",
    soloSusRutas: true
  }
};

const DIAS_EN = {
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
  SUNDAY: 7,
  LUNES: 1,
  MARTES: 2,
  MIERCOLES: 3,
  JUEVES: 4,
  VIERNES: 5,
  SABADO: 6,
  DOMINGO: 7
};

// Fecha del archivo de COPA. Si viene como texto 12/01/2026 puede ser 1 de diciembre (mes/día) o 12 de enero (día/mes):
// se escoge la que cae en el día de la semana de la columna "Día de la semana" (Tuesday → martes).
function fechaCopa(v, diaTxt) {
  const dow = DIAS_EN[sinEspC(diaTxt || "")] || 0;
  const cae = iso => !dow || ((new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7) + 1 === dow;
  const s = String(SC.valorCelda(v) ?? "").trim(),
    m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? "20" + m[3] : m[3],
      a = +m[1],
      b = +m[2];
    const iso = (mes, dia) => `${y}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
    // primero mes/día (inglés)
    const opciones = [a <= 12 && b <= 31 ? iso(a, b) : null, b <= 12 && a <= 31 ? iso(b, a) : null].filter(Boolean);
    return opciones.find(cae) || opciones[0] || null;
  }
  const f = fechaNov(v);
  return f;
}

// Texto sin tildes, espacios ni signos, para comparar encabezados.
const sinEspC = t =>
  SC.up(t)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]/g, ""); // "DÍA" -> "DIA"

const MESES_TXT = {
  JAN: 1,
  ENE: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  ABR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  AGO: 8,
  SEP: 9,
  SET: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12,
  DIC: 12
};

// Fecha AAAA-MM-DD desde lo que traen estos archivos: fecha de Excel, dd/mm/aaaa, aaaa/mm/dd o 1-Nov-26.
function fechaNov(v) {
  const f = SC.aFecha(v);
  if (f) return f;
  const s = String(SC.valorCelda(v) ?? "").trim();
  let m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[\s\-\/]([A-Za-zÁÉÍÓÚáéíóú]{3})[A-Za-z]*[\s\-\/](\d{2,4})/);
  if (m && MESES_TXT[SC.up(m[2]).slice(0, 3)]) {
    const y = m[3].length === 2 ? "20" + m[3] : m[3];
    return `${y}-${String(MESES_TXT[SC.up(m[2]).slice(0, 3)]).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return null;
}

// Identidad de un vuelo: número sin ceros a la izquierda + letra final si la tiene. "5991E" es otro vuelo distinto
// de "5991"; "JA5991E", "J6 5991E" y "5991E" son el mismo. El prefijo de la aerolínea no cuenta.
function claveVuelo(v) {
  const s = SC.up(String(SC.valorCelda(v) ?? "")).replace(/\s+/g, "");
  const m = s.match(/(\d{1,5})([A-Z]?)$/) || s.match(/(\d{2,5})([A-Z]?)/);
  return m ? String(+m[1]) + m[2] : s;
}

const claveV = v => claveVuelo(v.vuelo ?? v.num); // clave de un vuelo del sorteo
// Vuelo con E al final (5991E): posible vuelo ferry (traslado), distinto del vuelo normal 5991
const esFerry = v => /\d+E$/.test(claveVuelo(typeof v === "object" && v ? (v.vuelo ?? v.num) : v));

// Etiqueta "POSIBLE FERRY" de los vuelos con E al final.
const tagFerry = v =>
  esFerry(v)
    ? ` <span class="tag-nov ferry" title="Vuelo con E al final: posible vuelo ferry (traslado), distinto del vuelo normal">POSIBLE FERRY</span>`
    : "";

// 26:15, no se da la vuelta a las 24 h
const durTxt = m => `${m < 0 ? "−" : ""}${Math.floor(Math.abs(m) / 60)}:${String(Math.abs(m) % 60).padStart(2, "0")}`;

// Solo el número de un vuelo: "JA 5301" → 5301.
const numVuelo = v => {
  const s = SC.norm(String(SC.valorCelda(v) ?? ""));
  const n = SC.numeroDe(s);
  if (n !== null) return n;
  const m = s.match(/(\d{2,5})/);
  return m ? +m[1] : null;
}; // "5991E" -> 5991

// Diferencia más corta entre dos horas (min), con signo: positiva = más tarde (atraso)
const difHora = (antes, nueva) => {
  let d = (nueva - antes) % 1440;
  if (d > 720) d -= 1440;
  if (d <= -720) d += 1440;
  return d;
};

/* ---------------- lectores ---------------- */
// Busca en las primeras filas de las hojas la que tiene el encabezado pedido; devuelve { filas, h, col } con col: nombre
// -> índice.
function encontrarEncabezado(wb, buscar) {
  for (const ws of wb.worksheets) {
    const filas = filasDeHoja(ws);
    for (let r = 0; r < Math.min(filas.length, 25); r++) {
      const cab = (filas[r] || []).map(x => sinEspC(SC.valorCelda(x) ?? ""));
      const col = buscar(cab);
      if (col) return { filas, h: r, col };
    }
  }
  return null;
}

// Posición de la primera columna que coincide con alguno de los nombres pedidos, o −1.
const idx = (cab, ...pruebas) => {
  for (const p of pruebas) {
    const i = cab.findIndex(c => (p instanceof RegExp ? p.test(c) : c === p));
    if (i >= 0) return i;
  }
  return -1;
};

// Cada lector devuelve [{ fecha, num, vuelo, origen, destino, std, sta, reg }] (std/sta en minutos del día)
const LECTORES = {
  WINGO(wb) {
    const e = encontrarEncabezado(wb, cab => {
      const c = {
        fecha: idx(cab, "DIA", "FECHA", /^DIA/, /^FECHA/),
        vuelo: idx(cab, "VUELO", /^VUELO/),
        origen: idx(cab, "ORIGEN"),
        destino: idx(cab, "DESTINO"),
        std: idx(cab, "HOS", /^HOS/, /^ETD/)
      };
      return c.vuelo >= 0 && c.origen >= 0 && c.destino >= 0 ? c : null;
    });
    if (!e) throw new Error("No encontré el encabezado de Wingo (DÍA, VUELO, ORIGEN, DESTINO, HOS).");
    const c = Object.assign({ fecha: 0, std: 4 }, Object.fromEntries(Object.entries(e.col).filter(([, v]) => v >= 0)));
    return e.filas
      .slice(e.h + 1)
      .map(f => f || [])
      .map(f => ({
        fecha: fechaNov(f[c.fecha]),
        num: numVuelo(f[c.vuelo]),
        clave: claveVuelo(f[c.vuelo]),
        vuelo: SC.norm(String(SC.valorCelda(f[c.vuelo]) ?? "")),
        origen: SC.up(SC.valorCelda(f[c.origen]) ?? ""),
        destino: SC.up(SC.valorCelda(f[c.destino]) ?? ""),
        std: SC.aMinutos(SC.valorCelda(f[c.std])),
        sta: null,
        reg: ""
      }))
      .filter(x => x.fecha && x.num !== null);
  },
  JS_EFF(wb) {
    const e = encontrarEncabezado(wb, cab => {
      const ef = cab.map((x, i) => (x.startsWith("EFFECT") ? i : -1)).filter(i => i >= 0);
      const c = {
        desde: ef[0] ?? -1,
        hasta: ef[1] ?? -1,
        std: idx(cab, "ETD", "STD"),
        sta: idx(cab, "ETA", "STA"),
        vuelo: idx(cab, "FLIGHT", /^FLIGHT/, "FLT"),
        dow: idx(cab, "DOW", /^DOW/),
        origen: idx(cab, /^DEPART/, "DEP"),
        destino: idx(cab, /^ARRIV/, "ARR"),
        reg: idx(cab, "AC", "REG", /^AIRCRAFT/, /^MATRIC/),
        carrier: idx(cab, /^CARRIER/),
        material: idx(cab, "MATERIAL", /^EQUIP/)
      };
      return c.desde >= 0 && c.vuelo >= 0 && c.std >= 0 ? c : null;
    });
    if (!e) throw new Error("No encontré el encabezado de JetSMART (EFFECTIVE FROM, ETD, ETA, FLIGHT, DEPARTURE, ARRIVAL, AC).");
    const c = e.col,
      out = [];
    for (const f of e.filas.slice(e.h + 1).map(f => f || [])) {
      const desde = fechaNov(f[c.desde]);
      if (!desde) continue;
      const hasta = c.hasta >= 0 ? fechaNov(f[c.hasta]) || desde : desde;
      const dow = c.dow >= 0 ? String(SC.valorCelda(f[c.dow]) ?? "").replace(/[^1-7]/g, "") : "";
      const base = {
        num: numVuelo(f[c.vuelo]),
        clave: claveVuelo(f[c.vuelo]),
        vuelo: SC.norm(String(SC.valorCelda(f[c.vuelo]) ?? "")),
        origen: SC.up(SC.valorCelda(f[c.origen]) ?? ""),
        destino: SC.up(SC.valorCelda(f[c.destino]) ?? ""),
        std: SC.aMinutos(SC.valorCelda(f[c.std])),
        sta: c.sta >= 0 ? SC.aMinutos(SC.valorCelda(f[c.sta])) : null,
        reg: c.reg >= 0 ? SC.up(SC.valorCelda(f[c.reg]) ?? "") : "",
        carrier: c.carrier >= 0 ? SC.up(SC.valorCelda(f[c.carrier]) ?? "") : "",
        material: c.material >= 0 ? String(SC.valorCelda(f[c.material]) ?? "") : ""
      };
      if (base.num === null) continue;
      // una fila puede valer para varios días: se expande a cada fecha del rango cuyo día de la semana está en DOW (1 =
      // lunes … 7 = domingo)
      for (let iso = desde, n = 0; iso <= hasta && n < 400; iso = sumarDias(iso, 1), n++) {
        const w = ((new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7) + 1;
        if (!dow || dow.includes(String(w))) out.push(Object.assign({ fecha: iso }, base));
      }
    }
    return out;
  },
  COPA(wb) {
    const e = encontrarEncabezado(wb, cab => {
      const c = {
        fecha: idx(cab, "FECHA", "DATE", /^FECHA/),
        dow: idx(cab, /^DIADELASEMANA/, /^DIA$/, /^DAY/),
        vuelo: idx(cab, "NOVUELO", /VUELO/, /^FLIGHT/, "FLT"),
        origen: idx(cab, "ORIGEN", /^ORIG/, /^DEP/),
        destino: idx(cab, "DESTINO", /^DEST/, /^ARR/),
        std: idx(cab, "HORASALIDA", /^HORASAL/, /^SALIDA/, "STD", "ETD"),
        sta: idx(cab, "HORALLEGADA", /^HORALLEG/, /^LLEGADA/, "STA", "ETA")
      };
      return c.fecha >= 0 && c.vuelo >= 0 && c.origen >= 0 && c.destino >= 0 && c.std >= 0 ? c : null;
    });
    if (!e) throw new Error("No encontré el encabezado de COPA (FECHA, No. Vuelo, Origen, Destino, Hora salida).");
    const c = e.col;
    return e.filas
      .slice(e.h + 1)
      .map(f => f || [])
      .map(f => ({
        fecha: fechaCopa(f[c.fecha], c.dow >= 0 ? SC.valorCelda(f[c.dow]) : ""),
        num: numVuelo(f[c.vuelo]),
        clave: claveVuelo(f[c.vuelo]),
        vuelo: SC.norm(String(SC.valorCelda(f[c.vuelo]) ?? "")),
        origen: SC.up(SC.valorCelda(f[c.origen]) ?? ""),
        destino: SC.up(SC.valorCelda(f[c.destino]) ?? ""),
        std: SC.aMinutos(SC.valorCelda(f[c.std])),
        sta: c.sta >= 0 ? SC.aMinutos(SC.valorCelda(f[c.sta])) : null,
        reg: ""
      }))
      .filter(x => x.fecha && x.num !== null);
  },
  JS_DIA(wb) {
    const e = encontrarEncabezado(wb, cab => {
      const c = {
        fecha: idx(cab, "DATE", "FECHA"),
        vuelo: idx(cab, "FLT", "FLIGHT"),
        reg: idx(cab, "REG", "AC"),
        origen: idx(cab, "DEP", /^DEPART/),
        destino: idx(cab, "ARR", /^ARRIV/),
        std: idx(cab, "STD", "ETD"),
        sta: idx(cab, "STA", "ETA")
      };
      return c.fecha >= 0 && c.vuelo >= 0 && c.std >= 0 && c.origen >= 0 ? c : null;
    });
    if (!e) throw new Error("No encontré el encabezado de JetSMART diario (DATE, FLT, REG, DEP, ARR, STD, STA).");
    const c = e.col;
    return e.filas
      .slice(e.h + 1)
      .map(f => f || [])
      .map(f => ({
        fecha: fechaNov(f[c.fecha]),
        num: numVuelo(f[c.vuelo]),
        clave: claveVuelo(f[c.vuelo]),
        vuelo: SC.norm(String(SC.valorCelda(f[c.vuelo]) ?? "")),
        origen: SC.up(SC.valorCelda(f[c.origen]) ?? ""),
        destino: SC.up(SC.valorCelda(f[c.destino]) ?? ""),
        std: SC.aMinutos(SC.valorCelda(f[c.std])),
        sta: c.sta >= 0 ? SC.aMinutos(SC.valorCelda(f[c.sta])) : null,
        reg: c.reg >= 0 ? SC.up(SC.valorCelda(f[c.reg]) ?? "") : ""
      }))
      .filter(x => x.fecha && x.num !== null);
  }
};

/* ---------------- comparación ---------------- */
const esDeAerolinea = (v, aero) => sinEspC(v.proyecto).startsWith(sinEspC(aero));

// Lista de cambios del archivo frente a la proyección abierta (base y mes de APP.rec)
function compararNovedad(fuente, filas) {
  const rec = APP.rec,
    aero = FUENTES[fuente].aerolinea,
    base = SC.up(rec.base);
  // en una proyección por grupo, el archivo solo cuenta si su aerolínea es de ese grupo (si no, sus vuelos saldrían como nuevos)
  const deOtroGrupo = rec.grupo && grupoDe(rec.base, aero) !== rec.grupo;
  const delMes = deOtroGrupo ? [] : filas.filter(x => x.fecha.slice(0, 7) === rec.mes && x.origen === base && x.std !== null);
  const fechas = [...new Set(filas.filter(x => x.fecha.slice(0, 7) === rec.mes).map(x => x.fecha))].sort();
  const cambios = [];
  // El archivo de tránsitos de JetSMART trae solo los vuelos nacionales: un destino que no aparece en ninguna fila desde
  // esta base (SCL, ANF…) no lo cubre ese archivo, y sus vuelos no se dan por cancelados.
  const rutas = FUENTES[fuente].soloSusRutas ? new Set(filas.filter(x => x.origen === base).map(x => x.destino)) : null;
  const fueraArchivo = new Map();
  for (const iso of fechas) {
    const d = iso.slice(8),
      vs = (rec.vuelos[d] || []).filter(v => !v.charter && esDeAerolinea(v, aero));
    const nuevos = delMes.filter(x => x.fecha === iso);
    const usados = new Set();
    for (const x of nuevos) {
      const v = vs.find(y => claveV(y) === x.clave && !usados.has(y.id)); // 5991E no se confunde con 5991
      if (!v) {
        cambios.push({ tipo: "NUEVO", dia: d, vuelo: x.vuelo, num: x.num, destino: x.destino, etd: x.std, proyecto: aero });
        continue;
      }
      usados.add(v.id);
      if (v.cancelado) cambios.push({ tipo: "REAPARECE", dia: d, id: v.id, codigo: v.codigo, etd: x.std, antes: v.etd });
      const dm = difHora(v.etd, x.std);
      if (dm)
        cambios.push({
          tipo: dm > 0 ? "ATRASO" : "ADELANTO",
          dia: d,
          id: v.id,
          codigo: v.codigo,
          antes: v.etd,
          etd: x.std,
          min: Math.abs(dm)
        });
    }
    for (const v of vs)
      if (!usados.has(v.id) && !v.cancelado && !v.excluido) {
        if (rutas && rutas.size && !rutas.has(SC.up(v.destino))) {
          fueraArchivo.set(SC.up(v.destino), (fueraArchivo.get(SC.up(v.destino)) || 0) + 1);
          continue;
        }
        cambios.push({ tipo: "CANCELADO", dia: d, id: v.id, codigo: v.codigo, antes: v.etd });
      }
  }
  return { cambios, fechas, filasBase: delMes.length, otroGrupo: deOtroGrupo, fueraArchivo: [...fueraArchivo].sort() };
}

/* ---------------- aplicar a la proyección ---------------- */
// De qué archivo salió un cambio: se guarda en el vuelo (cancelado, cambio de hora o nuevo) para mostrarlo en el sorteo.
const origenDe = nv => ({ fuente: nv.fuente, archivo: nv.archivo || "", aplicado: nv.aplicado || "" });

// "según el archivo X de JetSMART · aplicado el 30 nov 15:10" (para avisos y la tarjeta del vuelo)
function textoOrigen(o) {
  if (!o) return "";
  const f = FUENTES[o.fuente] ? FUENTES[o.fuente].nombre : o.fuente || "";
  return [
    o.archivo ? `según el archivo ${o.archivo}` : f ? `según la actualización de ${f}` : "",
    o.archivo && f ? `(${f})` : "",
    o.aplicado ? `· aplicado ${fechaHora(o.aplicado)}` : ""
  ]
    .filter(Boolean)
    .join(" ");
}

// Vuelve a poner sobre rec.vuelos todas las novedades guardadas, en orden. Es idempotente: primero deja cada
// vuelo como venía en el manning (etdManning) y quita los vuelos nuevos, y luego aplica rec.novedades.
function aplicarNovedades(rec) {
  rec.novedades ||= [];
  rec.transitos ||= {};
  for (const d of Object.keys(rec.vuelos)) {
    rec.vuelos[d] = rec.vuelos[d].filter(v => v.novedad !== "NUEVO");
    for (const v of rec.vuelos[d]) {
      if (v.etdManning !== undefined) {
        v.etd = v.etdManning;
        v.etdTxt = SC.hhmm(v.etd);
        v.needArchivo = v.needArchivoManning.slice();
      }
      delete v.cambio;
      delete v.cancelado;
    }
  }
  for (const nv of rec.novedades)
    for (const c of nv.cambios) {
      const lista = rec.vuelos[c.dia];
      if (!lista) continue;
      if (c.tipo === "NUEVO") {
        const { num, codigo: cod0 } = SC.codigoVuelo(String(c.num ?? c.vuelo), c.proyecto, rec.cfg || SC.CONFIG_DEFECTO);
        const letra = (claveVuelo(c.vuelo).match(/[A-Z]$/) || [""])[0],
          codigo = cod0 + letra; // JA-5991E
        let id = `${c.dia}|NV|${SC.up(c.vuelo)}|${SC.hhmm(c.etd)}`;
        if (lista.some(v => v.id === id)) continue;
        lista.push({
          id,
          fecha: `${rec.mes}-${c.dia}`,
          vuelo: c.vuelo,
          num,
          codigo,
          proyecto: c.proyecto,
          etd: c.etd,
          etdTxt: SC.hhmm(c.etd),
          origen: rec.base,
          destino: c.destino,
          need: new Array(SC.NF).fill(0),
          needArchivo: new Array(SC.NF).fill(0),
          novedad: "NUEVO",
          fuente: nv.fuente,
          origenNov: origenDe(nv)
        });
        continue;
      }
      const v = lista.find(y => y.id === c.id);
      if (!v) continue;
      if (c.tipo === "CANCELADO") {
        v.cancelado = { fuente: nv.fuente, ...origenDe(nv) };
        continue;
      }
      if (c.tipo === "REAPARECE") delete v.cancelado;
      if (c.tipo === "ATRASO" || c.tipo === "ADELANTO" || c.tipo === "REAPARECE") {
        if (v.etdManning === undefined) {
          v.etdManning = v.etd;
          v.needArchivoManning = (v.needArchivo || v.need).slice();
        }
        const dm = difHora(v.etdManning, c.etd);
        v.etd = c.etd;
        v.etdTxt = SC.hhmm(c.etd);
        const corr = Math.round(dm / 15),
          na = new Array(SC.NF).fill(0); // las franjas del archivo se corren con la hora
        v.needArchivoManning.forEach((x, s) => {
          const t = s + corr;
          if (t >= 0 && t < SC.NF) na[t] = x;
        });
        v.needArchivo = na;
        if (dm)
          v.cambio = {
            tipo: dm > 0 ? "ATRASO" : "ADELANTO",
            min: Math.abs(dm),
            antes: SC.hhmm(v.etdManning),
            fuente: nv.fuente,
            ...origenDe(nv)
          };
      }
    }
}

// Alarga la cobertura de los vuelos con tránsito aplicado: cada cuadrito suma 15 min antes del inicio de cada posición.
function extenderTransitos(rec) {
  for (const [d, lista] of Object.entries(rec.vuelos))
    for (const v of lista) {
      const t = (rec.transitos || {})[`${d}|${claveV(v)}`];
      if (!t || !t.extra) continue;
      const need = v.need.slice();
      for (const p of SC.piezas(v))
        for (let j = 1; j <= t.extra; j++) {
          const s = p.ini - j;
          if (s >= 0) need[s] = Math.max(need[s], p.k);
        }
      v.need = need;
    }
}

// Saca de su fila las piezas de los vuelos tocados que ya no caben en el turno escrito a mano (vuelven a la bandeja).
// Las filas con horario automático se acomodan solas. Devuelve cuántas piezas volvieron a la bandeja.
function devolverPiezas(dias, ids) {
  let n = 0;
  for (const d of dias) {
    const dia = diaDe(d, APP.rec.dias),
      pz = {};
    for (const v of vuelosDia(d)) pz[v.id] = v.cancelado ? [] : SC.piezas(v); // un cancelado sale del sorteo
    for (const f of dia.filas) {
      const h = SC.leerHorario(f.horario, SC.up(f.marca) === "ANTERIOR", cfg());
      f.asig = (f.asig || []).filter(a => {
        if (!ids.has(a.fid)) return true;
        const p = (pz[a.fid] || []).find(x => x.k === a.k);
        const ojt = h.ojt ? 0 : 1; // un OJT no devuelve nada a la bandeja
        if (!p) {
          n += ojt;
          return false;
        } // la posición ya no existe
        if (f.horAuto || !h.valido) return true;
        const cabe = SC.cabeTurno(h, p.slots);
        if (!cabe) n += ojt;
        return cabe;
      });
    }
    autoHorarios(d, dia);
  }
  return n;
}

// Recalcula todo lo que depende de los vuelos después de aplicar o quitar novedades y tránsitos.
function rehacerVuelos() {
  aplicarNovedades(APP.rec);
  aplicarReglas();
  aplicarFijos();
  for (const d of diasDelMes()) sincronizarAnterior(d);
  cacheVal = {};
}

// Aplica una o varias comparaciones cargadas (por ejemplo Wingo y JetSMART a la vez); cada una queda como una
// novedad aparte en rec.novedades, para poder desaplicarla sola. Al terminar ofrece descargar el resumen en Excel.
async function aplicarNovedadArchivo(lista) {
  const rec = APP.rec;
  APP.undo.push({
    todo: { charters: clon(rec.charters || []), dias: clon(rec.dias), dia: APP.dia },
    ajustes: clon(APP.rec.ajustes || {}),
    novedades: clon(rec.novedades || []),
    transitos: clon(rec.transitos || {})
  });
  const nuevas = lista.map(p => ({
    id: uid(),
    fuente: p.fuente,
    archivo: p.archivo,
    aplicado: new Date().toISOString(),
    cambios: p.res.cambios
  }));
  rec.novedades.push(...nuevas);
  rehacerVuelos();
  const todos = nuevas.flatMap(n => n.cambios);
  const ids = new Set(todos.filter(c => c.id).map(c => c.id));
  const nCanc = todos.filter(c => c.tipo === "CANCELADO").length;
  const n = devolverPiezas([...new Set(todos.map(c => c.dia))], ids);
  for (const d of new Set(todos.map(c => c.dia))) {
    if (limpiarAjustes(d)) aplicarReglas();
    autoHorarios(d, diaDe(d, rec.dias));
  }
  // atrasos y adelantos no pueden quedar encima de otro vuelo (capítulo 31)
  const ch = resolverChoques([...new Set(todos.map(c => c.dia))], ids);
  cacheVal = {};
  guardar();
  render();
  await avisoChoques(ch);
  if (await guardarNovedadesMes()) {
    // con carpeta general: el resumen del mes se rehace solo
    await dialogo(
      "Cambios aplicados",
      `<p>${todos.length} cambio(s) aplicados al sorteo de ${esc(nombreUnidad(rec.clave))}${n ? `; ${n} posición(es) salieron de sus filas (las de vuelos cancelados se quitan del sorteo; las demás vuelven a la bandeja para reasignarlas)` : ""}.${nCanc ? ` Los ${nCanc} cancelados quedan en la lista de novedades de su día, en rojo.` : ""}` +
        `</p>
      <p>El resumen de todas las novedades aplicadas del mes quedó en <b>` +
        `${esc(carpetaNov(rec))}/${esc(nombreNov(rec))}</b>.</p>`,
      [{ t: "Entendido", prim: true }]
    );
    return;
  }
  const r = await dialogo(
    "Cambios aplicados",
    `<p>${todos.length} cambio(s) aplicados al sorteo de ${esc(nombreUnidad(rec.clave))}${n ? `; ${n} posición(es) salieron de sus filas (las de vuelos cancelados se quitan del sorteo; las demás vuelven a la bandeja para reasignarlas)` : ""}.${nCanc ? ` Los ${nCanc} cancelados quedan en la lista de novedades de su día, en rojo.` : ""}` +
      `</p>
    <p>¿Quieres descargar el resumen de los cambios en Excel?</p>`,
    [{ t: "Ahora no" }, { t: "Descargar resumen", prim: true }]
  );
  if (r === 1)
    excelNovedades(
      nuevas.map(x => ({ fuente: x.fuente, archivo: x.archivo, aplicado: x.aplicado, res: { cambios: x.cambios } })),
      nombreResumen(nuevas.length > 1 ? "APLICADAS" : nuevas[0].fuente)
    );
}

// Quita una novedad aplicada: los vuelos vuelven a como estaban en el manning.
function desaplicarNovedad(id) {
  const rec = APP.rec,
    nv = rec.novedades.find(x => x.id === id);
  if (!nv) return;
  APP.undo.push({
    todo: { charters: clon(rec.charters || []), dias: clon(rec.dias), dia: APP.dia },
    ajustes: clon(APP.rec.ajustes || {}),
    novedades: clon(rec.novedades),
    transitos: clon(rec.transitos || {})
  });
  const ids = new Set(nv.cambios.filter(c => c.id).map(c => c.id));
  // piezas de vuelos nuevos que se quitan: salen de sus filas
  const nuevos = new Set(
    Object.values(rec.vuelos)
      .flat()
      .filter(v => v.novedad === "NUEVO")
      .map(v => v.id)
  );
  rec.novedades = rec.novedades.filter(x => x.id !== id);
  rehacerVuelos();
  const vivos = new Set(
    Object.values(rec.vuelos)
      .flat()
      .map(v => v.id)
  );
  for (const d of diasDelMes())
    for (const f of diaDe(d, rec.dias).filas) f.asig = (f.asig || []).filter(a => !nuevos.has(a.fid) || vivos.has(a.fid));
  const n = devolverPiezas([...new Set(nv.cambios.map(c => c.dia))], ids);
  const ch = resolverChoques([...new Set(nv.cambios.map(c => c.dia))], ids);
  cacheVal = {};
  guardar();
  render();
  avisoChoques(ch);
  guardarNovedadesMes();
  toast(`Novedad desaplicada: los vuelos volvieron a como estaban${n ? `; ${n} posición(es) volvieron a la bandeja` : ""}.`);
}

// Con carpeta general: rehace NOVEDADES <BASE>/NOVEDADES_<UNIDAD>_<MES>.xlsx con todas las novedades aplicadas del mes.
async function guardarNovedadesMes() {
  const rec = APP.rec;
  if (!CARPETA.ok || !rec) return false;
  const lista = (rec.novedades || []).map(n => ({
    fuente: n.fuente,
    archivo: n.archivo,
    aplicado: n.aplicado,
    res: { cambios: n.cambios }
  }));
  return (await excelNovedades(lista, nombreNov(rec), carpetaNov(rec), true)) === "carpeta";
}

/* ---------------- tránsitos ---------------- */
// Pares de vuelos seguidos del mismo avión: ordenados por matrícula, fecha y STD (como la macro). Ninguno se descarta:
// si no conecta (el destino del anterior no es el origen del siguiente), si viene del día anterior o si pasa de 6 h,
// queda con su observación (obs, nota) para revisarlo a mano.
function calcularTransitos(filas) {
  const xs = filas
    .filter(x => x.reg && x.std !== null)
    .slice()
    .sort((a, b) => a.reg.localeCompare(b.reg) || a.fecha.localeCompare(b.fecha) || a.std - b.std);
  const abs = x => Date.UTC(+x.fecha.slice(0, 4), +x.fecha.slice(5, 7) - 1, +x.fecha.slice(8)) / 60000;
  const out = [];
  const filaDe = (b, a) => ({
    fecha: b.fecha,
    reg: b.reg,
    base: b.origen,
    llega: a ? a.vuelo : "",
    llegaDe: a ? a.origen : "",
    llegaA: a ? a.destino : "",
    num: b.num,
    clave: b.clave || claveVuelo(b.vuelo),
    vuelo: b.vuelo,
    sta: a ? a.sta : null,
    std: b.std,
    min: null,
    desde: a ? a.sta : null,
    destino: b.destino,
    obs: "",
    nota: "",
    eta: b.sta,
    carrier: b.carrier || "",
    material: b.material || ""
  });
  for (let i = 0; i < xs.length; i++) {
    const a = i ? xs[i - 1] : null,
      b = xs[i];
    // primer vuelo del avión en el archivo: no hay de dónde viene, es su pernocta
    if (!a || a.reg !== b.reg) {
      const f = filaDe(b, null);
      f.obs = "pernocta";
      f.nota = "PERNOCTA: primer vuelo del avión en el archivo.";
      out.push(f);
      continue;
    }
    if (a.sta === null) {
      out.push(filaDe(b, a));
      continue;
    } // el anterior no trae hora de llegada: sin tránsito
    let llega = abs(a) + a.sta;
    if (a.sta < a.std) llega += 1440; // el anterior aterriza después de medianoche
    const min = abs(b) + b.std - llega;
    const fila = filaDe(b, a);
    fila.min = min;
    // PERNOCTA (como el archivo manual): el avión cambia de día —el vuelo anterior salió otro día— y pasa más de 3 h en
    // tierra. Los vuelos nocturnos que llegan de madrugada y salen 1 h después (SCL, EZE) sí son tránsito.
    const pernocta = a.fecha !== b.fecha && min > PERNOCTA_MIN;
    const conecta = !(a.destino && b.origen && a.destino !== b.origen);
    if (pernocta) {
      fila.obs = "pernocta";
      fila.nota = conecta
        ? `PERNOCTA: el avión llega el día anterior (${a.vuelo} a las ${SC.hhmm(a.sta)}) y sale hoy.`
        : `PERNOCTA. Revisar: el vuelo anterior del avión, ${a.vuelo}, llega a ${a.destino} y este sale de ${b.origen}.`;
    } else if (!conecta) {
      fila.obs = "noConecta";
      fila.nota = `No se procesa: ${a.vuelo} llega a ${a.destino} y el siguiente vuelo del avión, ${b.vuelo}, sale de ${b.origen}. La llegada no concuerda con la siguiente salida.`;
    } else if (min < 0) {
      fila.obs = "revisar";
      fila.nota = "Las horas se cruzan (sale antes de llegar): revisar manualmente.";
    } else if (min > TRANSITO_MAX) {
      fila.obs = "mas6";
      fila.nota = "Más de 6 h en tierra: tránsito largo, revisar manualmente.";
    }
    out.push(fila);
  }
  return out;
}

let TRANSITOS = null; // { filas, archivo, cargado } guardado en IndexedDB (__transitos__)

// Tabla de tránsitos guardada en IndexedDB (una sola para todas las bases).
async function cargarTransitos() {
  if (TRANSITOS) return TRANSITOS;
  try {
    TRANSITOS = (await DB.get("__transitos__")) || { filas: [] };
  } catch (e) {
    TRANSITOS = { filas: [] };
  }
  return TRANSITOS;
}

// Guarda la tabla de tránsitos.
async function guardarTransitos(filas, archivo) {
  TRANSITOS = { clave: "__transitos__", filas, archivo, cargado: new Date().toISOString() };
  try {
    await DB.put(TRANSITOS);
  } catch (e) {}
}

const claveTr = t => `${t.fecha.slice(8)}|${t.clave || claveVuelo(t.vuelo)}`;

// Tránsitos ya aplicados al sorteo (rec.transitos) que el archivo oficial cambió o ya no trae. Solo es un aviso:
// el sorteo no se toca; el analista decide si lo quita o lo vuelve a aplicar. d = "05" para un día, vacío = todo el mes.
function avisosTransitos(d) {
  const rec = APP.rec,
    T = TRANSITOS;
  if (!rec || !T || !T.filas.length) return [];
  const out = [];
  for (const [k, ap] of Object.entries(rec.transitos || {})) {
    const dd = k.slice(0, 2);
    if (d && dd !== d) continue;
    const fecha = `${rec.mes}-${dd}`;
    const t = T.filas.find(x => x.fecha === fecha && x.base === SC.up(rec.base) && claveTr(x) === k);
    const vuelo = (t && t.vuelo) || k.slice(3),
      dia = +dd;
    if (!t || t.min === null || t.obs === "pernocta" || errorTr(t))
      out.push({
        k,
        d: dd,
        vuelo,
        tipo: "falta",
        antes: ap.min,
        txt: `Día ${dia} · ${vuelo}: lo aplicaste con ${durTxt(ap.min)} en tierra y el archivo oficial ya no lo trae como tránsito.`
      });
    else if (t.min !== ap.min || t.desde !== ap.desde)
      out.push({
        k,
        d: dd,
        vuelo,
        tipo: "cambio",
        antes: ap.min,
        ahora: t.min,
        txt: `Día ${dia} · ${vuelo}: lo aplicaste con ${durTxt(ap.min)} en tierra; el archivo oficial ahora dice ${durTxt(t.min)}.`
      });
  }
  return out.sort((a, b) => a.k.localeCompare(b.k));
}

// ¿el tránsito es de la proyección abierta y su vuelo está en el sorteo?
function vueloDeTransito(t) {
  const rec = APP.rec;
  if (!rec || t.fecha.slice(0, 7) !== rec.mes || t.base !== SC.up(rec.base)) return null;
  return (
    (rec.vuelos[t.fecha.slice(8)] || []).find(
      v => claveV(v) === (t.clave || claveVuelo(t.vuelo)) && esDeAerolinea(v, "JETSMART")
    ) || null
  );
}

// Aplica (o quita) un tránsito: el vuelo queda dorado en el sorteo hasta "Guardar cambios".
function aplicarTransito(t, si) {
  const rec = APP.rec,
    k = claveTr(t);
  APP.undo.push({
    todo: { charters: clon(rec.charters || []), dias: clon(rec.dias), dia: APP.dia },
    ajustes: clon(APP.rec.ajustes || {}),
    novedades: clon(rec.novedades || []),
    transitos: clon(rec.transitos || {})
  });
  if (si)
    rec.transitos[k] = {
      min: t.min,
      desde: t.desde,
      llega: t.llega,
      reg: t.reg,
      extra: 0,
      dorado: true,
      archivo: (TRANSITOS && TRANSITOS.archivo) || "",
      aplicado: new Date().toISOString()
    };
  else delete rec.transitos[k];
  rehacerVuelos();
  autoHorarios(t.fecha.slice(8), diaDe(t.fecha.slice(8), rec.dias));
  const v = vueloDeTransito(t),
    ch = v ? resolverChoques([t.fecha.slice(8)], new Set([v.id])) : null; // no puede quedar encima de otro vuelo (capítulo 31)
  guardar();
  render();
  if (ch) avisoChoques(ch);
}

// + / − un cuadrito de 15 min antes del inicio de todas las posiciones del vuelo
function cuadritoTransito(d, fid, delta) {
  const rec = APP.rec,
    v = (rec.vuelos[d] || []).find(x => x.id === fid);
  if (!v) return;
  const t = rec.transitos[`${d}|${claveV(v)}`];
  if (!t) return;
  APP.undo.push({
    todo: { charters: clon(rec.charters || []), dias: clon(rec.dias), dia: APP.dia },
    ajustes: clon(APP.rec.ajustes || {}),
    novedades: clon(rec.novedades || []),
    transitos: clon(rec.transitos)
  });
  t.extra = Math.max(0, (t.extra || 0) + delta);
  rehacerVuelos();
  autoHorarios(d, diaDe(d, rec.dias));
  guardar();
  render();
  if (delta > 0) avisarCruceManual(d, fid); // a mano: se permite, pero avisa
}

// "Guardar cambios": los vuelos dorados vuelven a su color normal; los cuadritos agregados se quedan.
function guardarCambiosTransitos() {
  const ts = Object.values(APP.rec.transitos || {}).filter(t => t.dorado);
  if (!ts.length) {
    toast("No hay vuelos en dorado pendientes.");
    return;
  }
  ts.forEach(t => {
    t.dorado = false;
  });
  guardar();
  render();
  toast(`Cambios guardados: ${ts.length} vuelo(s) con tránsito largo quedaron normales.`);
}

// ¿El vuelo tiene un tránsito aplicado que falta por guardar? (se pinta dorado)
const doradoDe = (d, v) => {
  const t = APP.rec && (APP.rec.transitos || {})[`${d}|${claveV(v)}`];
  return t && t.dorado ? t : null;
};

const transitoDe = (d, v) => (APP.rec && (APP.rec.transitos || {})[`${d}|${claveV(v)}`]) || null;

/* ---------------- pantallas ---------------- */
APP.novPrev = []; // [{ fuente, archivo, res, leidas }] comparaciones cargadas, sin aplicar (una por archivo)

// Lee un archivo de novedades con su lector y lo deja en vista previa para comparar.
async function cargarNovedad(fuente, file) {
  try {
    const filas = LECTORES[fuente](await leerLibro(file));
    if (!filas.length) {
      toast("El archivo no tiene vuelos que se puedan leer.");
      return;
    }
    if (fuente.startsWith("JS_")) {
      // los tránsitos (solo JetSMART trae matrícula): el último archivo es el oficial y reemplaza toda la tabla
      const tr = calcularTransitos(filas),
        antes = (await cargarTransitos()).filas.length;
      if (tr.length) {
        await guardarTransitos(tr, file.name);
        const av = avisosTransitos();
        toast(
          `Tránsitos: la tabla quedó con ${file.name} (${tr.length} vuelos)${antes ? " y reemplazó la anterior" : ""}.${av.length ? ` ${av.length} tránsito(s) que ya aplicaste cambiaron: revísalos en la pestaña Tránsitos.` : ""}`
        );
      }
    }
    // se puede cargar un archivo solo o uno de Wingo y uno de JetSMART a la vez: cada uno queda en su propia comparación
    APP.novPrev = (APP.novPrev || []).filter(x => x.fuente !== fuente);
    APP.novPrev.push({ fuente, archivo: file.name, res: compararNovedad(fuente, filas), leidas: filas.length });
    render();
  } catch (e) {
    console.error(e);
    toast("No se pudo leer: " + e.message);
  }
}

const ETQ = { NUEVO: "nuevo", CANCELADO: "cancelado", ATRASO: "atraso", ADELANTO: "adelanto", REAPARECE: "reaparece" };

// Una fila de la tabla de cambios (nuevo, cancelado, atraso o adelanto) con su botón.
function filaCambio(c) {
  const fl = c.id ? (APP.rec.vuelos[c.dia] || []).find(v => v.id === c.id) : null;
  const cod = c.codigo || (fl && fl.codigo) || c.vuelo;
  const det =
    c.tipo === "NUEVO"
      ? `ETD ${SC.hhmm(c.etd)} → ${esc(c.destino || "")}`
      : c.tipo === "CANCELADO"
        ? `ETD ${SC.hhmm(c.antes)}`
        : `${SC.hhmm(c.antes)} → ${SC.hhmm(c.etd)}${c.min ? ` (${c.tipo === "ATRASO" ? "+" : "−"}${c.min} min)` : ""}`;
  return (
    `<tr><td class="num">${+c.dia}</td><td><span class="tag-nov ${ETQ[c.tipo]}">${c.tipo}</span></td>` +
    `<td class="num">${esc(cod)}${tagFerry(c.vuelo || cod)}</td><td class="num">${det}</td></tr>`
  );
}

// Excel con el detalle de los cambios: una fila por cambio (fuente, archivo, fecha, tipo, vuelo, horas, diferencia)
// y una hoja RESUMEN con el conteo por archivo y tipo. Sirve para lo cargado sin aplicar y para lo ya aplicado.
async function excelNovedades(lista, nombre, sub, silencio) {
  const wb = new ExcelJS.Workbook(),
    rec = APP.rec;
  const ws = wb.addWorksheet("CAMBIOS", { views: [{ state: "frozen", ySplit: 1 }] });
  const enc = [
    "FUENTE",
    "ARCHIVO",
    "ESTADO",
    "FECHA",
    "TIPO",
    "VUELO",
    "DESTINO",
    "HORA ANTES",
    "HORA NUEVA",
    "DIFERENCIA (MIN)"
  ];
  const color = { NUEVO: "FFC6EFCE", CANCELADO: "FFFFC7CE", ATRASO: "FFFFEB9C", ADELANTO: "FFDDEBF7", REAPARECE: "FFEDEDED" };
  titulosExcel(ws, enc, [22, 34, 22, 12, 12, 12, 10, 12, 12, 16]);
  let r = 2;
  const cuenta = {};
  for (const n of lista)
    for (const c of n.res.cambios) {
      const fl = c.id ? (rec.vuelos[c.dia] || []).find(v => v.id === c.id) : null;
      const [y, m] = rec.mes.split("-").map(Number);
      const fila = [
        FUENTES[n.fuente] ? FUENTES[n.fuente].nombre : n.fuente,
        n.archivo,
        n.aplicado ? "Aplicado " + fechaHora(n.aplicado) : "Sin aplicar",
        new Date(Date.UTC(y, m - 1, +c.dia)),
        c.tipo,
        c.codigo || (fl && fl.codigo) || c.vuelo,
        c.destino || (fl && fl.destino) || "",
        c.antes !== undefined && c.antes !== null ? SC.hhmm(c.antes) : "",
        c.tipo !== "CANCELADO" && c.etd !== undefined ? SC.hhmm(c.etd) : "",
        c.min ?? ""
      ];
      fila.forEach((v, i) => {
        const cel = ws.getRow(r).getCell(i + 1);
        cel.value = v;
        cel.border = borde;
        if (i === 3) cel.numFmt = "dd/mm/yyyy";
        if (i === 4) {
          cel.fill = relleno(color[c.tipo] || "FFFFFFFF");
          cel.font = { bold: true };
        }
      });
      const k = `${fila[0]}|${n.archivo}|${c.tipo}`;
      cuenta[k] = (cuenta[k] || 0) + 1;
      r++;
    }
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, r - 1), column: enc.length } };
  const wr = wb.addWorksheet("RESUMEN");
  titulosExcel(wr, ["FUENTE", "ARCHIVO", "TIPO", "CANTIDAD"], [24, 40, 14, 12]);
  Object.entries(cuenta).forEach(([k, n], i) => {
    const [f, a, t] = k.split("|");
    [f, a, t, n].forEach((v, j) => {
      wr.getRow(2 + i).getCell(j + 1).value = v;
    });
  });
  wr.getRow(Object.keys(cuenta).length + 3).getCell(1).value =
    `${rec.base} · ${nombreMes(rec.mes)} · generado ${fechaHora(new Date().toISOString())}`;
  const buf = await wb.xlsx.writeBuffer();
  return entregar(
    buf,
    nombre,
    sub || carpetaNov(rec),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    silencio
  );
}

// Nombre del Excel de cambios, con fecha y hora.
const nombreResumen = sufijo =>
  `CAMBIOS_${sufijoUnidad()}_${APP.rec.mes}_${sufijo}_${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}.xlsx`;

// Pestaña Novedades: subir archivos, ver los cambios y aplicarlos.
function renderNov(main) {
  const rec = APP.rec,
    pvs = APP.novPrev || [];
  const tarjetas = Object.entries(FUENTES)
    .map(
      ([k, f]) =>
        `<div class="panel nov-fuente"><h3>` +
        `${esc(f.nombre)}${pvs.some(x => x.fuente === k) ? ' <span class="tag-nov nuevo">cargado</span>' : ""}</h3>
    <p class="sub">` +
        `${esc(f.ayuda)} Compara contra ${esc(nombreUnidad(rec.clave))}, solo las fechas que trae el archivo.</p>
    <button class="btn claro" data-nov="${k}">Cargar archivo</button></div>`
    )
    .join("");
  const prev = pvs
    .map((pv, ix) => {
      const r = pv.res,
        cuenta = t => r.cambios.filter(c => c.tipo === t).length;
      return (
        `<div class="panel" style="margin-bottom:14px"><h3>` +
        `${esc(FUENTES[pv.fuente].nombre)} · ${esc(pv.archivo)} <span>` +
        `${pv.leidas} vuelos leídos · ${r.filasBase} de ${esc(nombreUnidad(rec.clave))} en ${esc(nombreMes(rec.mes))} · fechas ${r.fechas.length ? `${+r.fechas[0].slice(8)} a ${+r.fechas[r.fechas.length - 1].slice(8)}` : "—"}` +
        `</span></h3>
      <div style="padding:8px 12px">` +
        `${r.otroGrupo ? `${esc(FUENTES[pv.fuente].aerolinea)} no es de ${esc(nombreUnidad(rec.clave))}: este archivo se aplica abriendo el sorteo de ese grupo. ` : ""}${
          r.cambios.length
            ? `<b>${cuenta("NUEVO")}</b> nuevos · <b>${cuenta("CANCELADO")}</b> cancelados · <b>${cuenta("ATRASO")}` +
              `</b> atrasos · <b>${cuenta("ADELANTO")}` +
              `</b> adelantos${cuenta("REAPARECE") ? ` · <b>${cuenta("REAPARECE")}</b> vuelven a aparecer` : ""}`
            : "Sin cambios: el sorteo ya coincide con este archivo."
        }${(r.fueraArchivo || []).length ? `<p class="sub" style="margin:6px 0 0">No se revisaron ${r.fueraArchivo.reduce((n, x) => n + x[1], 0)} vuelo(s) a ${esc(r.fueraArchivo.map(x => x[0]).join(", "))}: este archivo no trae ningún vuelo a esos destinos, así que no se marcan como cancelados.</p>` : ""}` +
        `</div>
      ${
        r.cambios.length
          ? `<div class="desliza"><table><thead><tr><th>Día</th><th>Cambio</th><th>Vuelo</th><th>Detalle</th></tr></thead>` +
            `<tbody>${r.cambios.map(filaCambio).join("")}</tbody></table></div>`
          : ""
      }
      <div style="padding:8px 12px;display:flex;gap:8px;flex-wrap:wrap">` +
        `${
          r.cambios.length
            ? `<button class="btn prim" data-aplnov="${ix}" ${soloHistorial() ? "disabled" : ""}>Aplicar ${r.cambios.length} cambio(s) al sorteo</button>
        <button class="btn claro" data-xlsnov="${ix}">Descargar resumen (Excel)</button>`
            : ""
        }` +
        `<button class="btn claro" data-descnov="${ix}">${r.cambios.length ? "Descartar" : "Cerrar"}</button></div>` +
        `</div>`
      );
    })
    .join("");
  const conCambios = pvs.filter(p => p.res.cambios.length);
  const todos =
    conCambios.length > 1
      ? `<div class="panel" style="margin-bottom:14px;padding:10px 12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <b>` +
        `${conCambios.length} archivos cargados</b> <button class="btn prim" id="bAplTodo" ${soloHistorial() ? "disabled" : ""}>Aplicar todo (${conCambios.reduce((n, p) => n + p.res.cambios.length, 0)} cambios)</button>
      <button class="btn claro" id="bXlsTodo">Descargar resumen de todo (Excel)</button>` +
        `</div>`
      : "";
  const ayudaPrev = pvs.length
    ? `<p class="sub" style="margin:0 0 10px">Al aplicar: los vuelos nuevos salen en verde y quedan por poner; los cancelados salen en rojo (no se borran); si un vuelo cambió de hora y ya no cabe en su turno, vuelve a la bandeja de arriba para ubicarlo otra vez.</p>`
    : "";
  const hechas = (rec.novedades || [])
    .slice()
    .reverse()
    .map(
      n =>
        `<tr><td>${esc(fechaHora(n.aplicado))}</td><td>${esc(FUENTES[n.fuente] ? FUENTES[n.fuente].nombre : n.fuente)}` +
        `</td><td>${esc(n.archivo)}</td>
    <td class="num">${n.cambios.length}</td><td>` +
        `<button class="btn claro" data-xlshecha="${esc(n.id)}">Excel</button> <button class="btn claro" data-desnov="${esc(n.id)}" ${soloHistorial() ? "disabled" : ""}>Desaplicar</button>` +
        `</td></tr>`
    )
    .join("");
  main.innerHTML =
    `${avisoHist()}<div class="cab-dia"><h2>Novedades de ${esc(nombreUnidad(rec.clave))}</h2>` +
    `<span class="sub">Carga la actualización de la aerolínea (un archivo, o uno de Wingo y uno de JetSMART) para ver qué se atrasó, adelantó, canceló o es nuevo, y aplícalo al sorteo.</span>` +
    `</div>
    <div class="nov-fuentes">${tarjetas}</div>${ayudaPrev}${todos}${prev}
    <div class="panel"><h3>Novedades aplicadas a esta proyección <span>` +
    `${(rec.novedades || []).length}${(rec.novedades || []).length ? ` · <a href="#" id="bXlsHechas">descargar resumen de todas (Excel)</a>` : ""}` +
    `</span></h3>
      ${
        hechas
          ? `<div class="desliza"><table><thead><tr><th>Aplicada</th><th>Archivo de</th><th>Nombre</th><th>Cambios</th><th>` +
            `</th></tr></thead><tbody>${hechas}</tbody></table></div>`
          : `<p class="sub" style="padding:8px 12px">Todavía no se ha aplicado ninguna.</p>`
      }` +
    `</div>
    <input type="file" id="fNov" accept=".xlsx" hidden>`;
  bindAvisoHist();
  let fuente = null;
  main.querySelectorAll("[data-nov]").forEach(
    b =>
      (b.onclick = () => {
        fuente = b.dataset.nov;
        $("#fNov").click();
      })
  );
  $("#fNov").onchange = e => {
    const f = e.target.files[0];
    e.target.value = "";
    if (f && fuente) cargarNovedad(fuente, f);
  };
  main.querySelectorAll("[data-aplnov]").forEach(
    b =>
      (b.onclick = () => {
        const p = pvs[+b.dataset.aplnov];
        APP.novPrev = pvs.filter(x => x !== p);
        aplicarNovedadArchivo([p]);
      })
  );
  main.querySelectorAll("[data-descnov]").forEach(
    b =>
      (b.onclick = () => {
        APP.novPrev = pvs.filter((x, i) => i !== +b.dataset.descnov);
        render();
      })
  );
  main.querySelectorAll("[data-xlsnov]").forEach(
    b =>
      (b.onclick = () => {
        const p = pvs[+b.dataset.xlsnov];
        excelNovedades([p], nombreResumen(p.fuente + "_SIN_APLICAR"));
      })
  );
  const bt = $("#bAplTodo");
  if (bt)
    bt.onclick = () => {
      APP.novPrev = pvs.filter(p => !p.res.cambios.length);
      aplicarNovedadArchivo(conCambios);
    };
  const bx = $("#bXlsTodo");
  if (bx) bx.onclick = () => excelNovedades(conCambios, nombreResumen("SIN_APLICAR"));
  const comoLista = n => ({ fuente: n.fuente, archivo: n.archivo, aplicado: n.aplicado, res: { cambios: n.cambios } });
  main.querySelectorAll("[data-xlshecha]").forEach(
    b =>
      (b.onclick = () => {
        const n = rec.novedades.find(x => x.id === b.dataset.xlshecha);
        excelNovedades([comoLista(n)], nombreResumen(n.fuente));
      })
  );
  const bh = $("#bXlsHechas");
  if (bh)
    bh.onclick = e => {
      e.preventDefault();
      excelNovedades(rec.novedades.map(comoLista), nombreNov(rec));
    };
  main.querySelectorAll("[data-desnov]").forEach(
    b =>
      (b.onclick = async () => {
        const r = await dialogo(
          "Desaplicar novedad",
          `<p>Los vuelos vuelven a la hora del manning, los nuevos se quitan del sorteo (con sus posiciones) y los cancelados vuelven a la normalidad.</p>`,
          [{ t: "Cancelar" }, { t: "Desaplicar", prim: true }]
        );
        if (r === 1) desaplicarNovedad(b.dataset.desnov);
      })
  );
}

APP.trOrden = { col: "min", asc: false };
APP.trBase = null;

// Pestaña Tránsitos: tabla de todas las bases, con filtro, orden, buscador y Aplicar.
// Pestaña Tránsitos: la tabla se ve como la hoja "Base" del archivo de JetSMART, con dos columnas más: Pernocta
// (dice PERNOCTA en el primer vuelo del avión después de pasar la noche en tierra) y Transito Largo (el tiempo en
// tierra antes de cada vuelo, de todos los aviones; el analista decide cuál ubicar). Las filas en gris oscuro tienen
// un error del archivo (el avión llega a una ciudad y sale de otra, o las horas se cruzan).
const COLS_TRA = [
  "EFFECTIVE FROM",
  "EFFECTIVE TO",
  "ROUTE",
  "ETD",
  "ETA",
  "FLIGHTNUMBER",
  "DOW",
  "DEPARTURESTATION",
  "ARRIVALSTATION",
  "CARRIERCODE",
  "AC",
  "MATERIAL",
  "Pernocta",
  "Transito Largo"
];

const errorTr = t => t.obs === "noConecta" || t.obs === "revisar";
const dowTr = iso => ((new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7) + 1; // 1 = lunes … 7 = domingo, como el archivo
const fechaTr = iso => iso.replace(/-/g, "/");
const tiempoTr = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:00`;

// Celdas de una fila, en el orden de COLS_TRA (texto para la pantalla)
function celdasTr(t) {
  return [
    fechaTr(t.fecha),
    fechaTr(t.fecha),
    `${t.base}${t.destino || ""}`,
    SC.hhmm(t.std) + ":00",
    t.eta === null || t.eta === undefined ? "" : SC.hhmm(t.eta) + ":00",
    t.vuelo,
    dowTr(t.fecha),
    t.base,
    t.destino || "",
    t.carrier || "",
    t.reg,
    t.material || "",
    t.obs === "pernocta" ? "PERNOCTA" : "",
    t.obs === "pernocta" || errorTr(t) || t.min === null ? "" : tiempoTr(t.min)
  ];
}

// Filtros por columna como en Excel: APP.trColF = { índice de COLS_TRA: [valores que se ven] }; sin entrada = todos.
APP.trColF = {};

// sinCol: columna que no se filtra (para armar la lista de valores de su propio filtro, como hace Excel)
function filasTraVisibles(T, sinCol = -1) {
  const cf = Object.entries(APP.trColF)
    .filter(([k]) => +k !== sinCol)
    .map(([k, v]) => [+k, new Set(v)]);
  const fc = APP.trCiudad || "TODAS",
    q = SC.up(APP.trBusca || "").replace(/\s+/g, ""),
    solo = APP.trSoloLargos;
  const desde = APP.trDesde || "",
    hasta = APP.trHasta || ""; // filtro de fechas (AAAA-MM-DD), vacío = sin límite
  return T.filas
    .filter(
      t =>
        (fc === "TODAS" || t.base === fc) &&
        (!desde || t.fecha >= desde) &&
        (!hasta || t.fecha <= hasta) &&
        (!q ||
          SC.up(t.vuelo + "|" + t.reg)
            .replace(/\s+/g, "")
            .includes(q)) &&
        (!solo || (t.min !== null && !t.obs && t.min > umbralLargo()) || t.obs === "mas6") &&
        (!cf.length || (c => cf.every(([k, set]) => set.has(String(c[k]))))(celdasTr(t)))
    )
    .slice()
    .sort((a, b) => a.reg.localeCompare(b.reg) || a.fecha.localeCompare(b.fecha) || a.std - b.std);
}

// Filas de la tabla de tránsitos.
function htmlFilasTransitos(rec, filas) {
  const filasH = filas
    .map((t, i) => {
      const v = vueloDeTransito(t),
        ap = (rec.transitos || {})[claveTr(t)];
      const accion =
        errorTr(t) || t.min === null || t.obs === "pernocta" || !v
          ? ""
          : ap
            ? `<button class="btn claro mini" data-trq="${i}">Quitar</button>` +
              `${ap.dorado ? ` <span class="tag-nov dorado">dorado</span>` : ""}${ap.extra ? ` <span class="sub">+${ap.extra * 15} min</span>` : ""}`
            : `<button class="btn claro mini" data-tra="${i}" ${soloHistorial() ? "disabled" : ""} title="Ubicar este tránsito en el sorteo de ${esc(t.base)}">Aplicar</button>`;
      return (
        `<tr class="${errorTr(t) ? "tr-error" : ""}" ${t.nota && t.obs !== "pernocta" ? `title="${esc(t.nota)}"` : ""}>` +
        `${celdasTr(t)
          .map((x, k) => `<td class="${k === 12 || k === 13 ? "tr-calc" : ""}">${esc(String(x))}</td>`)
          .join("")}<td class="tr-acc">${accion}</td></tr>`
      );
    })
    .join("");
  return filasH;
}

// Filtros y botones de la pestaña Tránsitos.
function bindTra(main, T, fMin, fMax, fc, filas) {
  const ut = $("#umbralTr");
  if (ut)
    ut.onchange = async () => {
      const m = String(ut.value).match(/^\s*(\d{1,2})(?::(\d{1,2}))?\s*$/);
      if (!m) {
        toast("Escribe el tiempo como h:mm, por ejemplo 1:03.");
        ut.value = durTxt(umbralLargo());
        return;
      }
      APP.reglas.transitoLargo = m[2] !== undefined ? +m[1] * 60 + +m[2] : +m[1];
      await guardarReglas();
      render();
    };
  const ck = $("#chkLargos");
  if (ck)
    ck.onchange = () => {
      APP.trSoloLargos = ck.checked;
      render();
    };
  const s = $("#selTrCiudad");
  if (s)
    s.onchange = () => {
      APP.trCiudad = s.value;
      render();
    };
  for (const [id, k] of [
    ["#trDesde", "trDesde"],
    ["#trHasta", "trHasta"]
  ]) {
    const el = $(id);
    if (el)
      el.onchange = () => {
        APP[k] = el.value || "";
        if (APP.trDesde && APP.trHasta && APP.trDesde > APP.trHasta) [APP.trDesde, APP.trHasta] = [APP.trHasta, APP.trDesde];
        render();
      };
  }
  const sf = $("#trSinFechas");
  if (sf)
    sf.onclick = e => {
      e.preventDefault();
      APP.trDesde = APP.trHasta = "";
      render();
    };
  const bq = $("#busqTr");
  if (bq) {
    bq.oninput = () => {
      APP.trBusca = bq.value;
      clearTimeout(APP.tBusca);
      APP.tBusca = setTimeout(() => {
        render();
        setTimeout(() => {
          const x = $("#busqTr");
          if (x) {
            x.focus();
            x.setSelectionRange(x.value.length, x.value.length);
          }
        }, 30);
      }, 250);
    };
  }
  main.querySelectorAll("[data-tra]").forEach(b => (b.onclick = () => aplicarTransito(filas[+b.dataset.tra], true)));
  main.querySelectorAll("[data-trq]").forEach(b => (b.onclick = () => aplicarTransito(filas[+b.dataset.trq], false)));
  const g = $("#bGuardarTr");
  if (g) g.onclick = guardarCambiosTransitos;
  const bx = $("#bExcelTr");
  if (bx)
    bx.onclick = () =>
      excelTransitos(
        filas,
        fc +
          (APP.trDesde || APP.trHasta
            ? `_${(APP.trDesde || fMin).replace(/-/g, "")}-${(APP.trHasta || fMax).replace(/-/g, "")}`
            : "")
      );
  const bb = $("#bBorrarTr");
  if (bb)
    bb.onclick = async () => {
      const r = await dialogo(
        "Borrar tabla de tránsitos",
        `<p>Se vacía la tabla de tránsitos (${T.filas.length} filas, de todas las ciudades). Los tránsitos que ya aplicaste al sorteo se quedan como están.</p>`,
        [{ t: "Cancelar" }, { t: "Borrar", prim: true }]
      );
      if (r === 1) {
        await guardarTransitos([], "");
        render();
        toast("Tabla de tránsitos vacía.");
      }
    };
  const ir = $("#irNov");
  if (ir)
    ir.onclick = e => {
      e.preventDefault();
      APP.dia = "NOV";
      render();
    };
  const sc = $("#trSinCol");
  if (sc)
    sc.onclick = e => {
      e.preventDefault();
      APP.trColF = {};
      render();
    };
  main.querySelectorAll("[data-fx]").forEach(
    b =>
      (b.onclick = e => {
        e.stopPropagation();
        abrirFiltroTr(+b.dataset.fx, b, T);
      })
  );
  main.querySelectorAll("[data-avd]").forEach(
    a =>
      (a.onclick = e => {
        e.preventDefault();
        APP.dia = a.dataset.avd;
        render();
        window.scrollTo(0, 0);
      })
  );
}

// Pestaña Tránsitos: carga del archivo oficial, filtros por columna y la tabla con su botón para aplicar.
async function renderTra(main) {
  cerrarFiltroTr();
  const T = await cargarTransitos(),
    rec = APP.rec;
  const av = avisosTransitos(),
    nColF = Object.keys(APP.trColF).length;
  const ciudades = [...new Set(T.filas.map(t => t.base))].sort();
  const fechas = T.filas.map(t => t.fecha).sort(),
    fMin = fechas[0] || "",
    fMax = fechas[fechas.length - 1] || "";
  const fc = APP.trCiudad || "TODAS";
  const filas = filasTraVisibles(T);
  const errores = filas.filter(errorTr).length,
    pern = filas.filter(t => t.obs === "pernocta").length;
  const dorados = Object.values(rec.transitos || {}).filter(t => t.dorado).length;
  const viejo = T.filas.length && T.filas.every(t => t.eta === undefined);
  const filasH = htmlFilasTransitos(rec, filas);
  main.innerHTML =
    `${avisoHist()}<div class="cab-dia"><h2>Tránsitos</h2><span class="sub">` +
    `${T.filas.length ? `De ${esc(T.archivo || "")} · cargado ${esc(fechaHora(T.cargado))}.` : ""}</span>
    <span class="guardar-reglas"><span class="sub">${dorados} vuelo(s) en dorado</span>` +
    `<button class="btn prim" id="bGuardarTr" ${dorados ? "" : "disabled"}>Guardar cambios</button>
      ${
        T.filas.length
          ? `<button class="btn claro" id="bExcelTr">Descargar Excel</button>` +
            `<button class="btn claro" id="bBorrarTr" title="Vacía la tabla de tránsitos (lo ya aplicado al sorteo se queda)">Borrar tabla</button>`
          : ""
      }` +
    `</span></div>
    ${
      T.filas.length
        ? `<div class="panel"><div class="tr-filtros">
        <label>Ciudad <select id="selTrCiudad">` +
          `${["TODAS", ...ciudades].map(b => `<option value="${b}" ${b === fc ? "selected" : ""}>${b === "TODAS" ? "Todas las ciudades" : b}</option>`).join("")}` +
          `</select></label>
        <label title="Solo los vuelos entre estas dos fechas (déjalas vacías para ver todas)">Desde <input type="date" id="trDesde" value="${esc(APP.trDesde || "")}" min="${fMin}" max="${fMax}">` +
          `</label>
        <label>hasta <input type="date" id="trHasta" value="${esc(APP.trHasta || "")}" min="${fMin}" max="${fMax}">` +
          `</label>
        ${APP.trDesde || APP.trHasta ? `<a href="#" id="trSinFechas">todas las fechas</a>` : ""}
        <input type="search" id="busqTr" class="buscador" placeholder="Buscar vuelo o avión (AC)" value="${esc(APP.trBusca || "")}">
        <label>` +
          `<input type="checkbox" id="chkLargos" ${APP.trSoloLargos ? "checked" : ""}> Solo tránsitos de más de <input type="text" id="umbralTr" value="${durTxt(umbralLargo())}" style="width:48px" title="Formato h:mm">` +
          `</label>
        ${nColF ? `<a href="#" id="trSinCol">quitar ${nColF === 1 ? "el filtro" : `los ${nColF} filtros`} de columna</a>` : ""}
        <span class="sub">` +
          `${filas.length} vuelos · ${pern} pernoctas${errores ? ` · <span class="tr-err-ley">${errores} con error del archivo</span>` : ""}` +
          `</span></div>
      ${
        av.length
          ? `<div class="aviso-tr"><b>` +
            `${av.length === 1 ? "Un tránsito que aplicaste cambió" : `${av.length} tránsitos que aplicaste cambiaron`} en el archivo oficial.</b> No se cambió nada en el sorteo: revisa cada uno y, si hace falta, quítalo o vuélvelo a aplicar.
        <ul>` +
            `${av.map(a => `<li><a href="#" data-avd="${a.d}">${esc(a.txt)}</a></li>`).join("")}</ul></div>`
          : ""
      }
      ${viejo ? `<p class="nota" style="padding:0 12px">Esta tabla se cargó con una versión anterior: vuelve a cargar el archivo de JetSMART en Novedades para ver ETA, CARRIERCODE y MATERIAL.</p>` : ""}
      <p class="nota" style="padding:0 12px">Pernocta: primer vuelo del avión después de pasar la noche en tierra. Transito Largo: tiempo que el avión estuvo en tierra antes de ese vuelo; tú decides cuál ubicar con <b>Aplicar</b> (el vuelo queda en dorado en el sorteo y le puedes sumar cuadritos de 15 min). Gris oscuro: el archivo tiene un error en esa fila (pasa el mouse para ver cuál).</p>
      <div class="desliza" style="max-height:none">` +
          `<table class="t-xls"><thead><tr>` +
          `${COLS_TRA.map(
            (c, i) =>
              `<th>${esc(c)}` +
              `<button type="button" class="fx-b ${APP.trColF[i] ? "act" : ""}" data-fx="${i}" title="${APP.trColF[i] ? `Filtrado: se ven ${APP.trColF[i].length} valor(es)` : "Filtrar esta columna"}">▾</button>` +
              `</th>`
          ).join("")}` +
          `<th></th></tr></thead><tbody>${filasH}</tbody></table></div></div>`
        : `<div class="panel">` +
          `<p style="padding:12px">Todavía no hay tránsitos. Carga el archivo de JetSMART en <a href="#" id="irNov">Novedades</a>: los tránsitos se calculan solos con el avión (AC) y las horas.</p>` +
          `</div>`
    }`;
  bindAvisoHist();
  bindTra(main, T, fMin, fMax, fc, filas);
}

// Ventana del filtro de una columna (como el autofiltro de Excel): buscar, (Seleccionar todo), lista de valores con
// su cantidad, Aceptar / Cancelar / Borrar filtro. La lista sale de las filas que dejan pasar los demás filtros.
function abrirFiltroTr(k, btn, T) {
  cerrarFiltroTr();
  const cuenta = new Map();
  for (const t of filasTraVisibles(T, k)) {
    const v = String(celdasTr(t)[k]);
    cuenta.set(v, (cuenta.get(v) || 0) + 1);
  }
  const vals = [...cuenta.keys()].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  const act = APP.trColF[k] ? new Set(APP.trColF[k]) : null;
  const pop = document.createElement("div");
  pop.className = "fx-pop";
  pop.id = "fxPop";
  pop.innerHTML =
    `<b>${esc(COLS_TRA[k])}</b><input type="search" class="buscador" id="fxBus" placeholder="Buscar">
    <label class="fx-todo"><input type="checkbox" id="fxTodo"> (Seleccionar todo)</label>
    <div class="fx-lista">` +
    `${
      vals
        .map(
          (v, i) =>
            `<label><input type="checkbox" data-fxv="${i}" ${!act || act.has(v) ? "checked" : ""}><span>` +
            `${v === "" ? "(Vacías)" : esc(v)}</span><small>${cuenta.get(v)}</small></label>`
        )
        .join("") || `<p class="sub">Sin valores con los otros filtros.</p>`
    }` +
    (`</div>
    <div class="fx-pie">` +
      `<button class="btn claro" id="fxLimpiar" ${act ? "" : "disabled"}>Borrar filtro</button>`) +
    `<span style="flex:1"></span><button class="btn claro" id="fxCancel">Cancelar</button>` +
    `<button class="btn prim" id="fxOk">Aceptar</button></div>`;
  document.body.appendChild(pop);
  const r = btn.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - 310)) + scrollX + "px";
  pop.style.top = r.bottom + scrollY + 4 + "px";
  const cajas = [...pop.querySelectorAll("[data-fxv]")],
    todo = pop.querySelector("#fxTodo");
  const visibles = () => cajas.filter(c => c.parentElement.style.display !== "none");
  const sync = () => {
    const v = visibles(),
      n = v.filter(c => c.checked).length;
    todo.checked = !!v.length && n === v.length;
    todo.indeterminate = n > 0 && n < v.length;
  };
  sync();
  todo.onchange = () => {
    visibles().forEach(c => {
      c.checked = todo.checked;
    });
    sync();
  };
  cajas.forEach(c => {
    c.onchange = sync;
  });
  pop.querySelector("#fxBus").oninput = e => {
    // como Excel: buscar deja marcados solo los que coinciden
    const q = SC.up(e.target.value).trim();
    cajas.forEach((c, i) => {
      const ok = !q || SC.up(vals[i]).includes(q);
      c.parentElement.style.display = ok ? "" : "none";
      c.checked = ok && (q ? true : !act || act.has(vals[i]));
    });
    sync();
  };
  pop.querySelector("#fxCancel").onclick = cerrarFiltroTr;
  pop.querySelector("#fxLimpiar").onclick = () => {
    delete APP.trColF[k];
    cerrarFiltroTr();
    render();
  };
  pop.querySelector("#fxOk").onclick = () => {
    const sel = visibles()
      .filter(c => c.checked)
      .map(c => vals[+c.dataset.fxv]);
    if (!sel.length) {
      toast("Marca al menos un valor.");
      return;
    }
    if (sel.length === vals.length) delete APP.trColF[k];
    else APP.trColF[k] = sel;
    cerrarFiltroTr();
    render();
  };
  pop._fuera = e => {
    if (!pop.contains(e.target)) cerrarFiltroTr();
  };
  pop._tecla = e => {
    if (e.key === "Escape") cerrarFiltroTr();
    if (e.key === "Enter" && pop.contains(document.activeElement)) pop.querySelector("#fxOk").click();
  };
  setTimeout(() => {
    document.addEventListener("mousedown", pop._fuera);
    document.addEventListener("keydown", pop._tecla);
  });
  pop.querySelector("#fxBus").focus();
}

// Cierra la ventanita del filtro de una columna.
function cerrarFiltroTr() {
  const p = document.getElementById("fxPop");
  if (!p) return;
  document.removeEventListener("mousedown", p._fuera);
  document.removeEventListener("keydown", p._tecla);
  p.remove();
}

// Descarga la tabla tal como se ve (con el filtro de ciudad y búsqueda) en una hoja "Base", igual al archivo.
async function excelTransitos(filas, ciudad) {
  const wb = new ExcelJS.Workbook(),
    ws = wb.addWorksheet("Base", { views: [{ state: "frozen", ySplit: 1 }] });
  [12, 12, 9, 9, 9, 13, 6, 17, 15, 13, 9, 10, 11, 14].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });
  COLS_TRA.forEach((c, i) => {
    const x = ws.getRow(1).getCell(i + 1);
    x.value = c;
    x.font = { bold: true, italic: i >= 12, underline: true };
    x.fill = relleno("FFE7E6E6");
  });
  const hora = m => (m === null || m === undefined ? null : new Date(Date.UTC(1899, 11, 30, 0, m)));
  filas.forEach((t, i) => {
    const r = ws.getRow(2 + i),
      f = new Date(t.fecha + "T00:00:00Z");
    const vals = [
      f,
      f,
      `${t.base}${t.destino || ""}`,
      hora(t.std),
      hora(t.eta),
      t.vuelo,
      dowTr(t.fecha),
      t.base,
      t.destino || "",
      t.carrier || "",
      t.reg,
      t.material || "",
      t.obs === "pernocta" ? "PERNOCTA" : null,
      t.obs === "pernocta" || errorTr(t) || t.min === null ? null : t.min / 1440
    ];
    vals.forEach((v, k) => {
      r.getCell(k + 1).value = v;
    });
    r.getCell(1).numFmt = r.getCell(2).numFmt = "yyyy/mm/dd";
    r.getCell(4).numFmt = r.getCell(5).numFmt = "hh:mm:ss";
    r.getCell(14).numFmt = "[h]:mm:ss";
    if (errorTr(t))
      r.eachCell({ includeEmpty: true }, c => {
        c.fill = relleno("FF595959");
        c.font = { color: { argb: "FFFFFFFF" } };
      });
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1 + filas.length, column: COLS_TRA.length } };
  const buf = await wb.xlsx.writeBuffer();
  // con carpeta general va a la carpeta de la base abierta (se reescribe si es el mismo filtro); si no, se descarga
  entregar(
    buf,
    `TRANSITOS_${ciudad === "TODAS" ? "TODAS" : ciudad}.xlsx`,
    APP.rec ? APP.rec.base : "",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
}
