/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 1 · El núcleo: leer el manning, aplicar reglas y validar un día
   ──────────────────────────────────────────────────────────────────────────
   Funciones puras, sin pantalla: se pueden probar con node (pruebas/test_core.js). Todo lo demás del
   libro las usa a través de SC.
   Usa:  —
   Deja: SC: leerManning, aplicarReglas, piezas, leerHorario, validarDia y compañía.
   ══════════════════════════════════════════════════════════════════════════ */

/* ==========================================================================
   NÚCLEO DEL VALIDADOR DE SORTEOS
   Funciones puras (sin DOM) para poder probarlas fuera del navegador.
   - Lee el manning (una hoja con FECHA, VUELO, PROYECTO, HORA ETD, ORIGEN,
     DESTINO y 96 franjas con las personas requeridas).
   - Arma las piezas (una por posición) de cada vuelo.
   - Lee los horarios del sorteo y valida el día completo.
   ========================================================================== */
const SC = (() => {
  const NF = 96; // franjas de 15 min

  /* ---------------- utilidades ---------------- */
  // Texto limpio: sin espacios dobles, sin espacios raros de Excel y sin espacios al inicio o al final.
  const norm = s =>
    String(s ?? "")
      .replace(/ /g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const up = s => norm(s).toUpperCase();

  // Minutos del día a hora escrita: 330 → "05:30". Vacío si no hay hora.
  const hhmm = m => {
    if (m === null || m === undefined || m === "") return "";
    m = ((Math.round(m) % 1440) + 1440) % 1440;
    return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  };

  const pad2 = n => String(n).padStart(2, "0");

  // Minutos del día desde un valor de celda: Date (ExcelJS), número (fracción de día) o texto "HH:MM"
  function aMinutos(v) {
    if (v === null || v === undefined || v === "") return null;
    if (v instanceof Date) return v.getUTCHours() * 60 + v.getUTCMinutes() + Math.round(v.getUTCSeconds() / 60);
    if (typeof v === "number") return Math.round((v - Math.floor(v)) * 1440) % 1440;
    if (typeof v === "object" && v.result !== undefined) return aMinutos(v.result);
    const m = a24(v).match(/(\d{1,2}):(\d{2})/);
    if (m) return (parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) % 1440;
    return null;
  }

  // Fecha "AAAA-MM-DD" desde Date, número de serie de Excel o texto dd/mm/aaaa
  function aFecha(v) {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "object" && !(v instanceof Date) && v.result !== undefined) v = v.result;
    if (v instanceof Date) return `${v.getUTCFullYear()}-${pad2(v.getUTCMonth() + 1)}-${pad2(v.getUTCDate())}`;
    if (typeof v === "number") {
      const d = new Date(Math.round((v - 25569) * 86400000));
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
    if (m) return `${m[3]}-${pad2(m[2])}-${pad2(m[1])}`;
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    return null;
  }

  // Lo que se ve en una celda de Excel, aunque sea una fórmula, un enlace o un texto con formato.
  const valorCelda = v =>
    v && typeof v === "object" && !(v instanceof Date)
      ? v.result !== undefined
        ? v.result
        : v.text !== undefined
          ? v.text
          : v.richText
            ? v.richText.map(t => t.text).join("")
            : v
      : v;

  /* ---------------- configuración por defecto ---------------- */
  const CONFIG_DEFECTO = {
    pintarSalida: false, // como la cuadrícula del Excel: "06:00 A 14:00" pinta de 06:00 a 13:45 (la franja de salida no)
    tolActiva: false, // tolerancia en los extremos de los vuelos largos (apagada salvo que la base la encienda)
    // cuántos minutos: 1 persona menos en ese tramo al comienzo y al final, y puesto hasta ese tiempo antes/después no es
    // error
    tolMin: 15,
    tolDesdeH: 3, //   solo en vuelos cuya posición dura al menos estas horas
    horasAlerta: 12, // turnos de estas horas o más: alerta de horas extras
    minHorasTurno: 7, // turnos armados por la ubicación automática: duran al menos esto (se alarga la salida)
    estados: ["D", "F", "CAP"], // textos que van en lugar de un horario
    filasPorDia: 30,
    prefijos: {
      COPA: "CM",
      WINGO: "P5",
      JETSMART: "JA",
      LATAM: "LA",
      AVIANCA: "AV",
      ARAJET: "DM",
      VIVA: "VB",
      EMIRATES: "EK",
      GOL: "G3",
      "Z-AIR": "Z8",
      ZAIR: "Z8",
      W2F: "W2F"
    }
  };

  /* ---------------- números de vuelo ---------------- */
  // Número de un código: después del último "-" o, sin guion, desde el primer dígito
  function numeroDe(seg) {
    const s = norm(seg);
    if (!s) return null;
    let t;
    if (s.includes("-")) t = s.slice(s.lastIndexOf("-") + 1).trim();
    else {
      const i = s.search(/\d/);
      if (i < 0) return null;
      t = s.slice(i);
    }
    return /^\d+$/.test(t) ? parseInt(t, 10) : null;
  }

  // Todos los números de vuelo de una celda (separados por "/" o "//")
  function numerosCelda(texto) {
    return norm(texto)
      .split("/")
      .map(numeroDe)
      .filter(n => n !== null && n >= 100);
  }

  // ¿la celda tiene dígitos pero algún segmento no se puede leer como vuelo?
  function segmentosRaros(texto) {
    return norm(texto)
      .split("/")
      .map(norm)
      .filter(s => s && /\d/.test(s) && numeroDe(s) === null);
  }

  // Código corto de un vuelo para el sorteo: "CM322" o 322 + proyecto COPA -> { num: 322, codigo: "CM-322" } (prefijo
  // según cfg.prefijos).
  function codigoVuelo(vuelo, proyecto, cfg) {
    const raw = norm(vuelo);
    const num = numeroDe(raw) ?? (/^\d+$/.test(raw) ? parseInt(raw, 10) : null);
    const letras = raw.match(/^[A-Za-z][A-Za-z0-9]?(?=-?\d)/);
    let pref = letras ? letras[0].toUpperCase() : null;
    if (!pref) {
      const p = up(proyecto);
      const k = Object.keys(cfg.prefijos).find(x => p.replace(/[\s-]/g, "").startsWith(x.replace(/[\s-]/g, "")));
      pref = k ? cfg.prefijos[k] : p.slice(0, 2);
    }
    return { num, codigo: num !== null ? `${pref}-${num}` : raw };
  }

  /* ---------------- lectura del manning ---------------- */
  // filas: arreglo de arreglos (valores crudos de la hoja). Devuelve { meses: { "AAAA-MM": { base: { dia: [vuelos] } } },
  // avisos }
  function leerManning(filas, cfg = CONFIG_DEFECTO) {
    const avisos = [];
    let h = -1,
      col = {};
    for (let r = 0; r < Math.min(filas.length, 30); r++) {
      const fila = (filas[r] || []).map(v => up(valorCelda(v)));
      if (fila.includes("VUELO") && fila.some(x => x === "FECHA")) {
        h = r;
        break;
      }
    }
    if (h < 0) throw new Error("No encontré la fila de encabezados (FECHA, VUELO, PROYECTO, HORA ETD, ORIGEN, DESTINO).");
    const enc = filas[h].map(valorCelda);
    enc.forEach((v, i) => {
      const t = up(v);
      if (t === "FECHA") col.fecha = i;
      else if (t === "VUELO") col.vuelo = i;
      else if (t === "PROYECTO") col.proyecto = i;
      else if (t.includes("ETD")) col.etd = i;
      else if (t === "ORIGEN") col.origen = i;
      else if (t === "DESTINO") col.destino = i;
    });
    for (const k of ["fecha", "vuelo", "proyecto", "etd", "origen", "destino"])
      if (col[k] === undefined) throw new Error(`Falta la columna ${k.toUpperCase()} en el manning.`);
    const franjas = []; // [índiceColumna, franja]
    enc.forEach((v, i) => {
      if (i <= col.destino) return;
      const m = aMinutos(v);
      if (m !== null) franjas.push([i, Math.floor(m / 15)]);
    });
    if (franjas.length < 90) avisos.push(`Solo encontré ${franjas.length} columnas de franjas en el encabezado.`);
    const meses = {};
    const vistos = {};
    let n = 0;
    for (let r = h + 1; r < filas.length; r++) {
      const f = (filas[r] || []).map(valorCelda);
      const vuelo = norm(f[col.vuelo]);
      if (!vuelo) continue;
      const fecha = aFecha(f[col.fecha]);
      if (!fecha) {
        avisos.push(`Fila ${r + 1}: fecha no válida, se omitió.`);
        continue;
      }
      const need = new Array(NF).fill(0);
      for (const [ci, s] of franjas) {
        const v = Number(f[ci]);
        if (Number.isFinite(v) && v > 0) need[s] = Math.round(v);
      }
      const base = up(f[col.origen]) || "SIN BASE";
      const mes = fecha.slice(0, 7),
        dia = fecha.slice(8, 10);
      const { num, codigo } = codigoVuelo(vuelo, f[col.proyecto], cfg);
      const etd = aMinutos(f[col.etd]);
      let id = `${dia}|${up(vuelo)}|${hhmm(etd)}`;
      vistos[id] = (vistos[id] || 0) + 1;
      if (vistos[id] > 1) id += `#${vistos[id]}`;
      n++;
      const fl = {
        id,
        fecha,
        vuelo,
        num,
        codigo,
        proyecto: up(f[col.proyecto]),
        etd,
        etdTxt: hhmm(etd),
        origen: base,
        destino: up(f[col.destino]),
        need
      };
      ((meses[mes] ||= {})[base] ||= {})[dia] ||= [];
      meses[mes][base][dia].push(fl);
    }
    if (!n) throw new Error("El manning no tiene vuelos.");
    return { meses, avisos };
  }

  // Vuelve a calcular num y codigo de todos los vuelos del mes (se usa cuando cambian los prefijos en Configuración).
  function recodificar(vuelosPorDia, cfg) {
    for (const lista of Object.values(vuelosPorDia))
      for (const v of lista) Object.assign(v, codigoVuelo(v.vuelo, v.proyecto, cfg));
  }

  /* ---------------- texto importado -> piezas ---------------- */
  // Convierte en piezas los tramos de texto que cubren exactamente las franjas de una posición
  // ini(v, k, texto): opcional; true si el texto trae la inicial del nombre de esa posición ("R5834")
  function convertirTextoEnPiezas(vuelos, dia, ini) {
    const porNum = {};
    vuelos.forEach(v => {
      if (v.num !== null) (porNum[v.num] ||= []).push(v);
    });
    const usadas = new Set();
    dia.filas.filter(f => !esOjt(f.horario)).forEach(f => (f.asig || []).forEach(a => usadas.add(`${a.fid}|${a.k}`)));
    let n = 0;
    for (const f of dia.filas) {
      f.asig ||= [];
      f.texto ||= {};
      const ojt = esOjt(f.horario); // sus posiciones acompañan: no se gastan
      const nums = new Set();
      Object.values(f.texto).forEach(t => numerosCelda(t).forEach(x => nums.add(x)));
      for (const num of nums)
        for (const v of porNum[num] || []) {
          // dos vuelos con el mismo número: cada uno por sus horas
          const slotsTxt = new Set(
            Object.entries(f.texto)
              .filter(([, t]) => numerosCelda(t).includes(num))
              .map(([s]) => +s)
          );
          const txt0 = ini ? Object.values(f.texto).find(t => numerosCelda(t).includes(num)) : "";
          // primero la que dura lo mismo (los Excel de antes traen otra letra en 2 largas + 2 cortas)
          const justa = p => +(p.slots.length === slotsTxt.size);
          for (const p of piezas(v).sort(
            (a, b) => justa(b) - justa(a) || (ini ? ini(v, b.k, txt0) - ini(v, a.k, txt0) : 0) || a.k - b.k
          )) {
            if (!ojt && usadas.has(`${v.id}|${p.k}`)) continue;
            if (!p.slots.every(s => slotsTxt.has(s))) continue;
            f.asig.push({ fid: v.id, k: p.k });
            if (!ojt) usadas.add(`${v.id}|${p.k}`);
            n++;
            for (const s of p.slots) {
              const resto = norm(f.texto[s])
                .split("/")
                .map(norm)
                .filter(x => x && numeroDe(x) !== num);
              if (resto.length) f.texto[s] = resto.join(" // ");
              else delete f.texto[s];
              slotsTxt.delete(s);
            }
            break; // una persona (fila) = una posición del mismo vuelo
          }
        }
    }
    return n;
  }

  /* ======================= REGLAS POR BASE ======================= */
  const NACIONALES = [
    "BOG",
    "MDE",
    "EOH",
    "CLO",
    "BAQ",
    "CTG",
    "BGA",
    "CUC",
    "PEI",
    "SMR",
    "MTR",
    "AXM",
    "MZL",
    "PSO",
    "NVA",
    "IBE",
    "VVC",
    "VUP",
    "RCH",
    "CZU",
    "EYP",
    "AUC",
    "UIB",
    "FLA",
    "LET",
    "PPN",
    "IPI",
    "TCO",
    "PUU",
    "MVP",
    "PCR",
    "APO",
    "EJA",
    "PVA",
    "ACD",
    "ACR",
    "VGZ"
  ];

  const W2F_T = "300-270:1|270-240:2|240-120:5|120-90:9|90-0:15";
  // Cases de la macro de manning, en el formato de la hoja REGLAS (TRAMOS = minutos antes del ETD : personas totales)
  const R = (base, proyecto, destino, tramos) => ({ base, proyecto, destino, etdDesde: "", etdHasta: "", tramos });

  // Esquemas en minutos antes de la salida (ver needDesdeTramos). Revisados vuelo por vuelo contra los manning de
  // la macro de CLO (octubre y noviembre 2026): 180 = 3 h antes + el cuadrito de la salida = 13 cuadritos.
  // Las demás bases no se han podido revisar contra un manning real de la macro.
  const REGLAS_MACRO = [
    R("CLO", "COPA", "TODOS", "180-0:4"),
    R("CLO", "WINGO", "NACIONAL", "60-0:1"),
    R("CLO", "WINGO", "INTERNACIONAL", "180-0:3"),
    R("CLO", "JETSMART", "NACIONAL", "60-0:2"),
    R("CLO", "JETSMART", "INTERNACIONAL", "180-90:2|90-0:4"),
    R("CLO", "LATAM", "NACIONAL", "60-0:1"),
    R("CLO", "LATAM", "INTERNACIONAL", "180-60:1|60-0:3"),
    R("CLO", "W2F", "TODOS", W2F_T),
    R("CTG", "ARAJET", "TODOS", "180-90:2|90-0:4"),
    R("CTG", "COPA", "TODOS", "180-0:3"),
    R("CTG", "WINGO", "NACIONAL", "60-0:1"),
    R("CTG", "WINGO", "INTERNACIONAL", "180-0:3"),
    R("CTG", "LATAM", "NACIONAL", "60-0:1"),
    R("CTG", "LATAM", "ADZ", "180-90:1|90-0:2"),
    R("CTG", "LATAM", "INTERNACIONAL", "240-0:3"),
    R("CTG", "JETSMART", "NACIONAL", "60-0:2"),
    R("CTG", "JETSMART", "INTERNACIONAL", "180-90:2|90-0:4"),
    R("CTG", "VIVA", "TODOS", "180-0:4"),
    R("CTG", "W2F", "TODOS", W2F_T),
    R("BAQ", "LATAM", "NACIONAL", "60-0:1"),
    R("BAQ", "LATAM", "ADZ", "120-0:2"),
    R("BAQ", "WINGO", "NACIONAL", "60-0:1"),
    R("BAQ", "WINGO", "INTERNACIONAL", "180-0:3"),
    R("BAQ", "JETSMART", "NACIONAL", "60-0:2"),
    R("BAQ", "COPA", "TODOS", "180-0:5"),
    R("BAQ", "ZAIR", "TODOS", "180-0:4"),
    ...["PEI", "CUC", "SMR"].flatMap(b => [
      R(b, "COPA", "TODOS", "180-0:4"),
      R(b, "JETSMART", "NACIONAL", "60-0:2"),
      R(b, "LATAM", "NACIONAL", "60-0:1")
    ]),
    R("SMR", "WINGO", "NACIONAL", "60-0:1"),
    R("BGA", "COPA", "TODOS", "180-0:4"),
    R("BGA", "LATAM", "TODOS", "60-0:1"),
    R("BGA", "JETSMART", "TODOS", "60-0:2"),
    R("BGA", "WINGO", "TODOS", "60-0:1"),
    R("BOG", "JETSMART", "NACIONAL", "90-0:2"),
    R("BOG", "JETSMART", "INTERNACIONAL", "180-90:2|90-0:4"),
    R("BOG", "VOLARIS", "TODOS", "180-105:2|105-0:5"),
    R("BOG", "GOL", "TODOS", "180-0:3"),
    R("BOG", "AEROLINEAS ARGENTINAS", "TODOS", "300-240:1|240-120:4|120-0:8"),
    R("BOG", "CARGUERO AMERIJET", "TODOS", "270-0:3"),
    R("BOG", "VIVA", "TODOS", "180-0:4"),
    R("BOG", "EMIRATES", "TODOS", "250-0:13"),
    R("BOG", "ARAJET", "TODOS", "180-90:2|90-0:4"),
    R("MDE", "JETSMART", "NACIONAL", "90-0:2"),
    R("MDE", "JETSMART", "INTERNACIONAL", "180-90:2|90-0:4"),
    R("MDE", "COPA", "TODOS", "180-0:3"),
    R("MDE", "WINGO", "NACIONAL", "60-0:1"),
    R("MDE", "WINGO", "INTERNACIONAL", "180-90:1|90-0:3"),
    R("MDE", "VIVA", "TODOS", "180-90:2|90-0:4"),
    R("MDE", "ARAJET", "TODOS", "180-90:2|90-0:4"),
    R("MDE", "EUROPA", "TODOS", "240-180:9|180-0:13")
  ];

  // Antes del 30/11/2026 el esquema contaba el cuadrito de la salida dentro de los minutos (180 = 12 cuadritos).
  // Estos tres no coincidían con la macro de ninguna de las dos formas: se corrigen al migrar (ver migrarTramos).
  // (BOG y MDE no se corrigen: el manning de BOG de las pruebas es una copia del de CLO, no sirve para revisarlos)
  const CORRECCIONES_A = { "CLO|LATAM|INTERNACIONAL": ["195-105:1|105-0:3", "180-60:1|60-0:3"] };

  const EXCLUSIONES_MACRO = [
    {
      activa: true,
      base: "CLO",
      proyecto: "LATAM",
      destinos: "",
      excepto: "4460",
      nota: "CLO no cuenta LATAM, salvo el vuelo 4460"
    },
    {
      activa: true,
      base: "BAQ",
      proyecto: "WINGO",
      destinos: "MDE, BOG",
      excepto: "",
      nota: "BAQ no cuenta WINGO hacia MDE ni BOG"
    }
  ];

  const REGLAS_DEFECTO = {
    fuente: "reglas",
    nacionales: NACIONALES,
    reglas: REGLAS_MACRO,
    exclusiones: EXCLUSIONES_MACRO,
    conteoA: true
  };

  const sinEsp = s => up(s).replace(/[\s\-_.]/g, "");

  // "CTG, SMR; bog" → ["CTG", "SMR", "BOG"].
  const lista = s =>
    String(s ?? "")
      .split(/[,;\s]+/)
      .map(up)
      .filter(Boolean);

  // "195-105:2|105-0:4" -> [{desde:195,hasta:105,p:2},{desde:105,hasta:0,p:4}]
  function leerTramos(txt) {
    const t = norm(txt);
    if (!t) return { segs: [], error: "Sin tramos." };
    const segs = [];
    for (const parte of t.split("|").map(norm).filter(Boolean)) {
      const m = parte.match(/^(\d+)\s*-\s*(\d+)\s*:\s*(\d+)$/);
      if (!m) return { segs, error: `"${parte}" no tiene el formato MIN-MIN:PERSONAS.` };
      const desde = +m[1],
        hasta = +m[2],
        p = +m[3];
      if (desde <= hasta) return { segs, error: `En "${parte}" el primer número debe ser mayor (minutos más lejos del vuelo).` };
      if (!p) return { segs, error: `En "${parte}" las personas deben ser más de 0.` };
      segs.push({ desde, hasta, p });
    }
    segs.sort((a, b) => b.desde - a.desde);
    let aviso = "";
    for (let i = 1; i < segs.length; i++) {
      if (segs[i].desde > segs[i - 1].hasta) aviso = "Hay tramos que se cruzan (en el cruce manda el más cercano al vuelo).";
      if (segs[i].desde < segs[i - 1].hasta) aviso = "Hay un hueco entre tramos.";
    }
    if (segs.length && segs[segs.length - 1].hasta !== 0) aviso = aviso || "El último tramo no llega hasta el ETD.";
    return { segs, error: "", aviso };
  }

  // Minutos a duración escrita: 90 → "1 h 30".
  const durTxt = m => {
    const h = Math.floor(m / 60),
      mi = m % 60;
    return h ? `${h} h${mi ? " " + mi : ""}` : `${mi} min`;
  };

  // Traduce un esquema "195-105:2|105-0:4" a una frase para la pantalla Reglas. Devuelve { ok, texto, aviso }.
  function explicarTramos(txt) {
    const { segs, error, aviso } = leerTramos(txt);
    if (error) return { ok: false, texto: error };
    const partes = segs.map(
      s =>
        `${s.p} persona${s.p > 1 ? "s" : ""} ${
          s.hasta === 0
            ? s === segs[0]
              ? `desde ${durTxt(s.desde)} antes del ETD`
              : `en ${s === segs[segs.length - 1] ? "la última" : ""} ${durTxt(s.desde)}`.replace("  ", " ")
            : `de ${durTxt(s.desde)} a ${durTxt(s.hasta)} antes`
        }`
    );
    const extra = segs.some(s => s.desde % 15 || s.hasta % 15)
      ? " (empieza en el cuadrito donde cae esa hora)"
      : ` (${segs[0].desde / 15} cuadritos antes del de la salida)`;
    return { ok: true, texto: partes.join("; ") + extra + (aviso ? ` · ${aviso}` : ""), aviso };
  }

  // Personas por franja desde los tramos (igual que la macro de manning):
  //  - E es la franja que contiene el ETD (10:07 cuenta como 10:00). La última franja pintada es E; si el ETD cae
  //    justo en el inicio de una franja, o 1 min después, es la anterior (salida 06:00 → última 05:45).
  //  - "D minutos" se cuentan hacia atrás desde el inicio de E: el tramo empieza en la franja E − D/15.
  //    COPA 180 con salida 15:10 → desde 12:00 (3 h antes de las 15:00) hasta 15:00: 13 franjas.
  //  - Un tramo "D-H" termina justo antes de la franja E − H/15, donde empieza el siguiente.
  //  Lo que cae antes de las 00:00 no se cuenta en este día.
  function needDesdeTramos(etd, segs) {
    const need = new Array(NF).fill(0);
    if (etd === null || etd === undefined) return need;
    const E = Math.floor(etd / 15); // franja que contiene el ETD
    const ultima = etd % 15 >= 2 ? E : E - 1;
    for (const g of segs) {
      // del más lejano al más cercano: en un cruce gana el más cercano
      // empieza en el cuadrito donde cae la hora "salida − D" (con D múltiplo de 15 es lo mismo que E − D/15;
      // con 70 min y salida 06:42, la hora es 05:32 y el cuadrito el de las 05:30)
      const ini = Math.floor((etd - g.desde) / 15);
      const fin = g.hasta === 0 ? ultima : Math.floor((etd - g.hasta) / 15) - 1;
      for (let s = Math.max(0, ini); s <= Math.min(NF - 1, fin); s++) need[s] = g.p;
    }
    return need;
  }

  // Primera franja que pinta un esquema (para saber si empieza el día anterior)
  const primeraFranja = (etd, segs) => Math.floor((etd - Math.max(...segs.map(s => s.desde))) / 15);

  // Pasa un esquema escrito con la forma de contar anterior a la de hoy. Si tiene números terminados en 15 o 45
  // (75, 105, 195…: se escribieron sumando el cuadrito de la salida), se les resta 15 a todos y el vuelo se pinta
  // igual que antes. Si no (180, 90, 300…: se escribieron con el tiempo real), se dejan: ahora pintan los 15 min
  // que antes les faltaban al inicio. `clave` = "BASE|PROYECTO|DESTINO" para las correcciones revisadas.
  function migrarTramos(txt, clave) {
    const t = norm(txt);
    if (!t) return t;
    if (clave && CORRECCIONES_A[clave] && t.replace(/\s/g, "") === CORRECCIONES_A[clave][0]) return CORRECCIONES_A[clave][1];
    const { segs, error } = leerTramos(t);
    if (error || !segs.length) return t;
    if (!segs.some(s => s.desde % 30 === 15 || (s.hasta && s.hasta % 30 === 15))) return t;
    return segs.map(s => `${Math.max(15, s.desde - 15)}-${s.hasta ? s.hasta - 15 : 0}:${s.p}`).join("|");
  }

  // Esquema que reproduce lo que pinta un manning (de la macro) para un vuelo: para revisar los esquemas.
  function tramosDesdeNeed(etd, need) {
    const E = Math.floor(etd / 15),
      ultima = etd % 15 >= 2 ? E : E - 1;
    const s0 = need.findIndex(x => x > 0);
    if (s0 < 0) return null;
    let s1 = need.length - 1;
    while (s1 >= 0 && !(need[s1] > 0)) s1--;
    if (s1 !== ultima || s0 === 0) return null; // no termina en la salida, o empieza antes de las 00:00
    const partes = [];
    for (let a = s0; a <= s1;) {
      let b = a;
      while (b + 1 <= s1 && need[b + 1] === need[a]) b++;
      if (!(need[a] > 0)) return null;
      partes.push(`${(E - a) * 15}-${b === s1 ? 0 : (E - b - 1) * 15}:${need[a]}`);
      a = b + 1;
    }
    return partes.join("|");
  }

  // Clasifica el destino: "ADZ" (San Andrés), "NACIONAL" si está en la lista de nacionales o "INTERNACIONAL".
  function tipoDestino(dest, nacionales) {
    const d = up(dest);
    if (d === "ADZ") return "ADZ";
    return (nacionales || NACIONALES).map(up).includes(d) ? "NACIONAL" : "INTERNACIONAL";
  }

  // Hora escrita a minutos, o null si está vacía o no se entiende.
  const aMin = v => {
    const m = aMinutos(v);
    return m === null ? null : m;
  };

  // Regla (esquema) que aplica a un vuelo en una base: mismo proyecto (por prefijo), ETD dentro del rango y destino
  // exacto; si no hay, ADZ cae en INTERNACIONAL y luego en TODOS. Devuelve la regla o null.
  /* Reglas especiales (rc.especiales): excepciones al esquema general de una aerolínea en una base.
     { id, activa, base, proyecto, vuelos: "1234, 5678" (vacío = todos), etdDesde, etdHasta (vacío = sin límite),
       modo: "posiciones" (mismas horas, otra cantidad) | "esquema" (tramos propios), posiciones, tramos,
       vigencia: "siempre" | "dias" (dias[0..6], 0 = domingo) | "fechas" (desde, hasta AAAA-MM-DD), nota }
     Filtros (todos opcionales y combinables; el vacío no filtra): vuelos (números), destinos ("CTG, SMR"), etdDesde/etdHasta.
     Alargar (opcional, con cualquier modo, o solo eso con modo "alargar"): antes / despues en minutos; se redondea hacia
     arriba a franjas de 15 min. Antes: cada posición empieza antes; después: las posiciones que llegan a la salida siguen después.
     Prioridad: la más específica (número de vuelo > destino > rango de horas); a igualdad, la primera de la lista. */
  const claveNumVuelo = v => {
    const s = up(String(v ?? "")).replace(/\s+/g, "");
    const m = s.match(/(\d{1,5})([A-Z]?)$/) || s.match(/(\d{2,5})([A-Z]?)/);
    return m ? String(+m[1]) + m[2] : s;
  };

  // ¿La regla especial e rige en esta fecha? (siempre, ciertos días de la semana o entre dos fechas)
  function vigenteEn(e, fecha) {
    if (!e.vigencia || e.vigencia === "siempre" || !fecha) return true;
    if (e.vigencia === "dias") {
      const w = new Date(fecha + "T00:00:00Z").getUTCDay();
      return !!(e.dias || [])[w];
    }
    if (e.vigencia === "fechas") return (!e.desde || fecha >= e.desde) && (!e.hasta || fecha <= e.hasta);
    return true;
  }

  // Regla especial que le toca a un vuelo: la más específica de las que lo cumplen (ver comentario de arriba).
  function buscarEspecial(fl, base, rc) {
    const pn = sinEsp(fl.proyecto),
      cv = claveNumVuelo(fl.vuelo ?? fl.num);
    const cand = (rc.especiales || [])
      .filter(e => e.activa !== false && up(e.base) === up(base) && sinEsp(e.proyecto) && pn.startsWith(sinEsp(e.proyecto)))
      .filter(e => {
        const vs = String(e.vuelos || "")
          .split(/[,;\s]+/)
          .filter(Boolean)
          .map(claveNumVuelo);
        return !vs.length || vs.includes(cv);
      })
      .filter(e => {
        const ds = lista(e.destinos);
        return !ds.length || ds.includes(up(fl.destino));
      })
      .filter(e => {
        const a = aMin(e.etdDesde),
          b = aMin(e.etdHasta);
        return (a === null || fl.etd >= a) && (b === null || fl.etd <= b);
      })
      .filter(e => vigenteEn(e, fl.fecha));
    const peso = e =>
      (String(e.vuelos || "").trim() ? 4 : 0) +
      (lista(e.destinos).length ? 2 : 0) +
      (aMin(e.etdDesde) !== null || aMin(e.etdHasta) !== null ? 1 : 0);
    return (
      cand
        .map((e, i) => ({ e, i, p: peso(e) }))
        .sort((a, b) => b.p - a.p || a.i - b.i)
        .map(x => x.e)[0] || null
    );
  }

  // Alarga la cobertura de un vuelo: "antes" franjas al comienzo de cada posición; "despues" franjas tras la última
  // franja del vuelo, para las posiciones que llegan hasta la salida. Cada franja nueva lleva la misma cantidad de personas.
  function alargarNeed(need, antesMin, despuesMin) {
    const n = need.slice(),
      A = Math.ceil((+antesMin || 0) / 15),
      D = Math.ceil((+despuesMin || 0) / 15);
    const max = Math.max(0, ...need);
    if (!max || (!A && !D)) return n;
    for (let k = 1; k <= max; k++) {
      const ini = need.findIndex(x => x >= k);
      for (let j = 1; j <= A && ini - j >= 0; j++) n[ini - j] = Math.max(n[ini - j], k);
    }
    let L = need.length - 1;
    while (L >= 0 && !need[L]) L--;
    for (let j = 1; j <= D && L + j < n.length; j++) n[L + j] = Math.max(n[L + j], need[L]);
    return n;
  }

  // Texto corto que queda en v.regla ("ESPECIAL vuelo 1234 · 5 posiciones") para la tarjeta y el Excel.
  function describirEspecial(e) {
    const vs = String(e.vuelos || "").trim(),
      a = norm(e.etdDesde),
      b = norm(e.etdHasta),
      ds = lista(e.destinos);
    const q = [
      vs ? `vuelo ${vs}` : "",
      ds.length ? `a ${ds.join(", ")}` : "",
      a || b ? `sale ${a ? "desde " + a : ""}${a && b ? " " : ""}${b ? "hasta " + b : ""}` : ""
    ].filter(Boolean);
    const quien = q.length ? q.join(" · ") : "todos";
    const alarga = [+e.antes > 0 ? `+${e.antes} min antes` : "", +e.despues > 0 ? `+${e.despues} min después` : ""]
      .filter(Boolean)
      .join(" ");
    const que = [e.modo === "esquema" ? e.tramos : e.modo === "alargar" ? "" : `${e.posiciones} posiciones`, alarga]
      .filter(Boolean)
      .join(" · ");
    const cuando =
      e.vigencia === "dias"
        ? ` · ${["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"].filter((x, i) => (e.dias || [])[i]).join(" ")}`
        : e.vigencia === "fechas"
          ? ` · ${e.desde || "…"} a ${e.hasta || "…"}`
          : "";
    return `${e.proyecto} ${quien}: ${que}${cuando}`;
  }

  // Esquema general que le toca a un vuelo: base + aerolínea + tipo de destino; la que tiene rango de ETD manda.
  // "LATAM CARGO" no es LATAM de pasajeros: un vuelo de carga solo toma el esquema de una regla que también diga carga.
  const mismaAero = (pn, rn) => pn.startsWith(rn) && (!/CARG/.test(pn) || /CARG/.test(rn));

  // Esquema que le toca a un vuelo: el de su base, aerolínea y tipo de destino. El que tiene rango de hora de salida manda.
  function buscarRegla(fl, base, rc) {
    const tipo = tipoDestino(fl.destino, rc.nacionales);
    const pn = sinEsp(fl.proyecto);
    const cand = (rc.reglas || [])
      .filter(r => up(r.base) === up(base) && sinEsp(r.proyecto) && mismaAero(pn, sinEsp(r.proyecto)))
      .filter(r => {
        const a = aMin(r.etdDesde),
          b = aMin(r.etdHasta);
        return (a === null || fl.etd >= a) && (b === null || fl.etd <= b);
      });
    // una regla con rango de hora de salida (etdDesde/etdHasta) manda sobre la que no lo tiene
    const conRango = r => aMin(r.etdDesde) !== null || aMin(r.etdHasta) !== null;
    cand.sort((a, b) => conRango(b) - conRango(a));
    const por = t => cand.find(r => up(r.destino || "TODOS") === t);
    return por(tipo) || (tipo === "ADZ" ? por("INTERNACIONAL") : null) || por("TODOS") || null;
  }

  // Exclusión activa que saca a un vuelo de la base (por proyecto y destino, salvo los números en "excepto"), o null.
  function excluidoPor(fl, base, rc) {
    return (
      (rc.exclusiones || []).find(
        x =>
          x.activa &&
          up(x.base) === up(base) &&
          sinEsp(x.proyecto) &&
          sinEsp(fl.proyecto).startsWith(sinEsp(x.proyecto)) &&
          // modo "solo": cuentan solo los destinos de la lista (se excluyen los demás); si no, se excluyen los de la lista
          (x.modo === "solo"
            ? lista(x.destinos).length > 0 && !lista(x.destinos).includes(up(fl.destino))
            : !lista(x.destinos).length || lista(x.destinos).includes(up(fl.destino))) &&
          !lista(x.excepto).some(e => String(fl.num) === e || up(fl.vuelo) === e)
      ) || null
    );
  }

  // Aplica fuente de demanda, reglas y exclusiones a todos los vuelos del mes
  function aplicarReglas(vuelosPorDia, base, rc) {
    const est = {};
    for (const lista_ of Object.values(vuelosPorDia))
      for (const v of lista_) {
        if (!v.needArchivo) v.needArchivo = v.need.slice();
        // vuelo charter: trae su propio esquema (tramos) y no le aplican las exclusiones de la base
        if (v.charter) {
          const segsC = leerTramos(v.tramos).segs;
          v.excluido = "";
          v.regla = `CHARTER · ${v.tramos}`;
          v.reglaIdx = -1;
          v.need = segsC.length ? needDesdeTramos(v.etd, segsC) : new Array(NF).fill(0);
          v.origenNeed = "charter";
          const kc = v.proyecto || "SIN PROYECTO";
          const ec = (est[kc] ||= { proyecto: kc, vuelos: 0, excluidos: 0, conRegla: 0, sinRegla: 0 });
          ec.vuelos++;
          if (segsC.length) ec.conRegla++;
          else ec.sinRegla++;
          continue;
        }
        const ex = excluidoPor(v, base, rc);
        v.excluido = ex ? ex.nota || `Excluido: ${ex.proyecto}` : "";
        const r = buscarRegla(v, base, rc);
        v.regla = r ? `${r.proyecto} ${r.destino || "TODOS"} · ${r.tramos}` : "";
        v.reglaIdx = r ? (rc.reglas || []).indexOf(r) : -1;
        const segs = r ? leerTramos(r.tramos).segs : [];
        if (rc.fuente === "reglas" && r && segs.length) {
          v.need = needDesdeTramos(v.etd, segs);
          v.origenNeed = "regla";
        } else {
          v.need = v.needArchivo.slice();
          v.origenNeed = rc.fuente === "reglas" ? "archivo (sin regla)" : "archivo";
        }
        // regla especial (por vuelo o por hora de salida, con vigencia): manda sobre el esquema general
        const esp = v.excluido ? null : buscarEspecial(v, base, rc);
        if (esp) {
          if (esp.modo === "esquema") {
            const sg = leerTramos(esp.tramos).segs;
            if (sg.length) v.need = needDesdeTramos(v.etd, sg);
          } else if (esp.modo !== "alargar" && +esp.posiciones > 0) {
            // mismas horas, otra cantidad: se suma la diferencia a cada franja
            const mx = Math.max(0, ...v.need),
              dlt = +esp.posiciones - mx;
            if (mx) v.need = v.need.map(x => (x > 0 ? Math.max(1, x + dlt) : 0));
          }
          if (+esp.antes > 0 || +esp.despues > 0) v.need = alargarNeed(v.need, esp.antes, esp.despues);
          v.especial = esp.id;
          v.origenNeed = "regla especial";
          v.regla = `ESPECIAL ${describirEspecial(esp)}${v.regla ? ` (en vez de ${v.regla})` : ""}`;
        } else delete v.especial;
        const k = v.proyecto || "SIN PROYECTO";
        const e = (est[k] ||= { proyecto: k, vuelos: 0, excluidos: 0, conRegla: 0, sinRegla: 0 });
        e.vuelos++;
        if (v.excluido) e.excluidos++;
        else if (r) e.conRegla++;
        else e.sinRegla++;
      }
    return Object.values(est).sort((a, b) => b.vuelos - a.vuelos);
  }

  /* ---------------- piezas (una por posición) ---------------- */
  // Cada posición k cubre las franjas donde el esquema pide k personas o más. Si el vuelo tiene cuadritos
  // ajustados por posición (fl.ajPiezas = { k: { antes, despues } }, en franjas; negativo = quitar), se parte
  // del esquema sin ajustar (fl.needBase) y cada posición se alarga o se recorta por su cuenta.
  function piezas(fl) {
    const base = fl.needBase || fl.need,
      aj = fl.ajPiezas || {};
    const max = Math.max(0, ...base);
    const out = [];
    for (let k = 1; k <= max; k++) {
      let slots = [];
      base.forEach((v, s) => {
        if (v >= k) slots.push(s);
      });
      const a = aj[k];
      if (slots.length && a && (a.antes || a.despues)) {
        const ini = Math.max(0, slots[0] - (a.antes || 0)),
          fin = Math.min(NF - 1, slots[slots.length - 1] + (a.despues || 0));
        slots = [];
        for (let s = ini; s <= fin; s++) slots.push(s);
        if (!slots.length) slots = [Math.min(NF - 1, Math.max(0, ini))];
      }
      if (slots.length) out.push({ fid: fl.id, k, slots, ini: slots[0], fin: slots[slots.length - 1] });
    }
    return out;
  }

  // Personas por franja que salen de las posiciones (con sus cuadritos ajustados)
  function needDePiezas(fl) {
    const n = new Array(NF).fill(0);
    for (const p of piezas(fl)) for (const s of p.slots) n[s]++;
    return n;
  }

  /* ---------------- horarios ---------------- */
  // Turno de capacitación (OJT): "OJT 05:00 A 15:00". Acompaña: solo recibe posiciones OJT, que no cuentan como cubiertas.
  const esOjt = texto => /\bOJT\b/.test(up(texto));

  // Horas escritas con AM o PM, pasadas a 24 horas: "8:00 a 5:00 pm" → "8:00 a 17:00". Lo demás queda igual.
  const a24 = texto =>
    String(texto ?? "").replace(/(\d{1,2})(?::(\d{2}))?\s*([AP])\.?\s?M\b\.?/gi, (todo, h, m, x) => {
      if (+h > 12) return `${h}:${m || "00"}`;
      return `${String((+h % 12) + (/p/i.test(x) ? 12 : 0)).padStart(2, "0")}:${m || "00"}`;
    });

  // Lee todas las horas HH:MM del texto (sirve para "05:30 A 07:00  15:00a22:00", "14:00 EK 17:00 // 17:00 UX 02:00")
  function leerHorario(texto, esAnterior, cfg) {
    const t = up(texto);
    const r = { texto: t, ojt: esOjt(t), vacio: !t, estado: false, valido: false, segs: [], dur: 0, horas: [] };
    if (!t) return r;
    if (cfg.estados.map(up).includes(t)) {
      r.estado = true;
      return r;
    }
    const horas = [...a24(t).matchAll(/(\d{1,2}):(\d{2})/g)].map(m => {
      const h = parseInt(m[1], 10),
        mi = parseInt(m[2], 10);
      return h > 24 || mi > 59 ? null : (h * 60 + mi) % 1440;
    });
    r.horas = horas;
    if (!(horas.length === 2 || horas.length === 4) || horas.some(x => x === null)) return r;
    const pares =
      horas.length === 2
        ? [[horas[0], horas[1]]]
        : [
            [horas[0], horas[1]],
            [horas[2], horas[3]]
          ];
    if (pares.some(([a, b]) => a === b)) return r;
    // horas en orden cronológico: si una hora es menor que la anterior, ya es del día siguiente
    // (05:30 A 07:00 15:00 A 22:00 · 14:00 EK 17:00 // 17:00 UX 02:00 · 18:00 A 22:00 01:00 A 05:00)
    const abs = [];
    let off = 0;
    horas.forEach((h, i) => {
      if (i && h + off < abs[i - 1]) off += 1440;
      abs.push(h + off);
    });
    const tramos =
      horas.length === 2
        ? [[abs[0], abs[1]]]
        : [
            [abs[0], abs[1]],
            [abs[2], abs[3]]
          ];
    const ajusteFin = cfg.pintarSalida ? 0 : 15;
    // ANTERIOR: solo pinta lo que queda después de medianoche. Si nada pasa de medianoche
    // (ej. alguien escribió solo "00:00 A 04:30"), se pinta tal cual está escrito.
    const pasa = esAnterior && tramos.some(([, b]) => b > 1440 || (b === 1440 && !ajusteFin));
    for (const [a, b] of tramos) {
      r.dur += b - a;
      if (pasa) {
        if (b < 1440 || (b === 1440 && ajusteFin)) continue;
        const ini = Math.max(0, a - 1440);
        r.segs.push([ini - (ini % 15), b - 1440 - ajusteFin]);
      } else if (a < 1440) r.segs.push([a - (a % 15), Math.min(b - ajusteFin, 1425)]);
    }
    r.valido = true;
    r.cruza = tramos.some(([, b]) => b > 1440 || (b === 1440 && !ajusteFin)); // termina a las 00:00: no pasa al día siguiente
    r.partido = tramos.length === 2;
    return r;
  }

  // "CM-342" → "OJT CM-342" (si ya lo dice, queda igual).
  const conOjt = t => (t && !esOjt(t) ? `OJT ${t}` : t);

  const enTurno = (h, s) => h.valido && h.segs.some(([a, b]) => s * 15 >= a && s * 15 <= b);
  // Los 15 minutos después del final: el cuadrito que sigue a la salida. Un vuelo que viene del turno puede terminar ahí
  // sin que el turno se alargue (alerta amarilla, no error). Antes de la entrada no hay margen.
  const pasaFinal = (h, s) => h.valido && !enTurno(h, s) && h.segs.some(([, b]) => s * 15 > b && s * 15 <= b + 15);
  // ¿la posición cabe en el turno? Completa, o con su último cuadrito en esos 15 minutos.
  const cabeTurno = (h, slots) => slots.every((s, i) => enTurno(h, s) || (i > 0 && i === slots.length - 1 && pasaFinal(h, s)));

  // ¿el puesto fijo puede llevar posiciones de este proyecto? fj.cubre = "COPA, WINGO"
  const cubreFijo = (fj, proyecto) =>
    /^\s*(\*|TODAS?)\s*$/i.test(String(fj.cubre || "")) ||
    String(fj.cubre || "")
      .split(/[,;]+/)
      .map(x =>
        norm(x)
          .toUpperCase()
          .replace(/[\s.\-]/g, "")
      )
      .filter(Boolean)
      .some(x =>
        up(proyecto)
          .replace(/[\s.\-]/g, "")
          .startsWith(x)
      );

  // Percnota de una aerolínea: hora (minutos) en que sale su avión, el primero de su aerolínea dentro del turno. Desde ahí
  // la persona queda libre y puede tomar vuelos de cualquier aerolínea. null si en ese turno no sale ningún avión suyo, o
  // si no es percnota.
  function salidaPercnota(fj, h, vuelos) {
    if (!fj || fj.tipo !== "PERC" || !h || !h.valido) return null;
    let m = null;
    for (const v of vuelos) {
      if (v.cancelado || v.excluido || v.etd === null || v.etd === undefined || !cubreFijo(fj, v.proyecto)) continue;
      if (enTurno(h, Math.min(NF - 1, Math.max(0, Math.ceil(v.etd / 15) - 1))) && (m === null || v.etd < m)) m = v.etd;
    }
    return m;
  }

  // ¿El puesto fijo puede llevar esta posición? Las de su aerolínea siempre; la percnota, además, las de cualquier otra
  // que empiecen después de que sale su avión y quepan en lo que le queda del turno.
  function puedeFijo(fj, fl, pieza, h, vuelos) {
    if (cubreFijo(fj, fl.proyecto)) return true;
    const m = salidaPercnota(fj, h, vuelos);
    return m !== null && !!pieza && pieza.ini * 15 >= m && (pieza.slots || [pieza.ini]).every(s => enTurno(h, s));
  }

  /* ---------------- validación de un día ---------------- */
  // Prepara la libreta del día (V): los vuelos por número, sus posiciones y las cuentas que van llenando los pasos.
  function libretaDelDia(vuelos, cfg) {
    const V = {
      vuelos,
      cfg,
      porId: Object.fromEntries(vuelos.map(v => [v.id, v])),
      porNum: {}, // número de vuelo -> vuelos con ese número
      pz: {}, // fid -> piezas
      asg: {}, // fid -> [96] personas asignadas
      encimado: new Set(), // vuelos con una persona que tiene otro vuelo al mismo tiempo
      fueraTurnoV: {}, // fid -> cuántas celdas quedaron fuera de turno
      fueraDet: {}, // fid -> [{ r: fila, s: cuadrito }] para explicar cuáles
      filas: [],
      alertasFila: [],
      avisos: [], // los mismos avisos de las filas, con su tipo (los usa el Resumen del día)
      infoV: {},
      alertasVuelo: [],
      n: { franjasTurno: 0, celdasAsignadas: 0, fijosPers: 0, fijosHoras: 0, tVuelo: 0, tCarga: 0, tPerc: 0, tOjt: 0 }
    };
    for (const v of vuelos) {
      if (v.num !== null) (V.porNum[v.num] ||= []).push(v);
      V.pz[v.id] = v.cancelado ? [] : piezas(v); // un vuelo cancelado no pide personas
      V.asg[v.id] = new Array(NF).fill(0);
    }
    return V;
  }

  // Los 96 cuadritos de una fila, con los vuelos y los textos que tiene encima. Cuenta también las piezas que ya no
  // existen (huerfanas) y las que están en un puesto fijo que no las puede llevar (enFijo).
  function celdasDeFila(V, fila, h, ant) {
    const { vuelos, porId, porNum, pz, encimado } = V,
      fj = fila.fijo || null;
    const celdas = [];
    for (let s = 0; s < NF; s++)
      celdas.push({ codigos: [], pos: [], texto: "", fids: [], fuera: false, raro: false, turno: enTurno(h, s) });
    // asignaciones hechas con piezas
    let huerfanas = 0,
      enFijo = 0;
    for (const a of fila.asig || []) {
      const fl = porId[a.fid];
      const p = (pz[a.fid] || []).find(x => x.k === a.k);
      if (!fj && !ant && !h.ojt && fl && p)
        for (const b of fila.asig) {
          // la misma persona en dos vuelos a la vez (más de un cuadrito)
          const q = b.fid !== a.fid && (pz[b.fid] || []).find(x => x.k === b.k);
          if (q && p.slots.filter(s => q.slots.includes(s)).length > 1) encimado.add(a.fid);
        }
      if (fj && fl && !puedeFijo(fj, fl, p, h, vuelos)) {
        enFijo++;
        continue;
      }
      if (!fl || !p) {
        huerfanas++;
        continue;
      }
      for (const s of p.slots) {
        celdas[s].codigos.push(fl.codigo);
        celdas[s].pos.push({ fid: fl.id, k: a.k });
        if (!h.ojt) celdas[s].fids.push(fl.id); // en un turno OJT acompaña: no cubre el vuelo
      }
    }
    // texto libre (PER CM, códigos escritos a mano o importados)
    for (const [sk, txt] of Object.entries(fila.texto || {})) {
      const s = +sk,
        t = norm(txt);
      if (!t) continue;
      celdas[s].texto = t;
      if (h.ojt || esOjt(t)) continue; // "OJT R342" acompaña al vuelo, no lo cubre
      for (const n of numerosCelda(t)) {
        const cands = porNum[n];
        if (cands)
          celdas[s].fids.push((cands.find(v => v.need[s] > 0) || cands[0]).id); // el que pide gente a esa hora
        else celdas[s].raro = true; // número que no está en el manning
      }
      if (segmentosRaros(t).length) celdas[s].raro = true; // ej. CM322A
    }
    return { celdas, huerfanas, enFijo };
  }

  // Escribe la etiqueta del puesto fijo en los cuadritos libres de su turno, y la devuelve. La percnota con posiciones de
  // vuelo encima se llama PERC- y los vuelos (ej. PERC-P5-7002/P5-7004).
  function etiquetarFijo(fj, celdas) {
    if (!fj) return "";
    let etiqueta = up(fj.etiqueta) || fj.tipo;
    if (fj.tipo === "PERC") {
      const cods = [...new Set(celdas.flatMap(c => c.codigos))];
      if (cods.length) etiqueta = "PERC-" + cods.join("/");
    }
    for (const c of celdas)
      if (c.turno && !c.texto && !c.codigos.length) {
        c.texto = etiqueta;
        c.fijo = true;
      }
    return etiqueta;
  }

  // Suma una persona a cada vuelo que tiene el cuadrito s.
  function sumarPersona(V, c, s) {
    c.fids.forEach(fid => {
      V.asg[fid][s]++;
    });
  }

  // Marca un cuadrito como fuera de turno y lo anota en sus vuelos. "cuenta" lleva cuántos van en la fila y el primero.
  function marcarFuera(V, c, r, s, cuenta) {
    c.fuera = true;
    cuenta.nFuera++;
    if (cuenta.primFuera === null) cuenta.primFuera = s;
    c.fids.forEach(fid => {
      V.fueraTurnoV[fid] = (V.fueraTurnoV[fid] || 0) + 1;
      (V.fueraDet[fid] ||= []).push({ r, s });
    });
  }

  // Un cuadrito de un puesto fijo: solo cuentan las posiciones de vuelo que tiene encima (ej. una de COPA en la percnota).
  function contarCeldaFija(V, c, r, s, cuenta) {
    if (c.turno) {
      // un puesto fijo trabaja todo su turno: no es grasa
      V.n.franjasTurno++;
      V.n.fijosHoras++;
      V.n.celdasAsignadas++;
    }
    if (!c.codigos.length) {
      // solo la etiqueta
      c.contenido = c.texto;
      c.fids = [];
      c.raro = false;
      return;
    }
    c.contenido = c.codigos.join(" // ");
    c.raro = false;
    c.texto = "";
    c.fids = c.fids.filter(fid => V.porId[fid]);
    if (!c.turno) V.n.celdasAsignadas++;
    sumarPersona(V, c, s);
    if (!c.turno) marcarFuera(V, c, r, s, cuenta);
  }

  // Un cuadrito de un turno OJT: está ocupado todo el turno, y lo que lleva dice OJT ("OJT CM-342").
  function contarCeldaOjt(V, c, s, cuenta) {
    const l = [...c.codigos, ...(c.texto ? [c.texto] : [])];
    c.ojt = true;
    c.contenido = conOjt(l.join(" // "));
    if (c.turno) {
      V.n.franjasTurno++;
      V.n.celdasAsignadas++;
    } else if (c.contenido) {
      c.fuera = true;
      cuenta.nFuera++;
      if (cuenta.primFuera === null) cuenta.primFuera = s;
    }
  }

  // Un cuadrito de un turno de vuelos: qué dice, a qué vuelos suma y si está dentro del turno.
  function contarCelda(V, celdas, h, ant, r, s, cuenta) {
    const c = celdas[s];
    c.contenido = [...c.codigos, ...(c.texto ? [c.texto] : [])].join(" // ");
    if (c.turno) V.n.franjasTurno++;
    if (!c.contenido) return;
    cuenta.nCont++;
    V.n.celdasAsignadas++;
    sumarPersona(V, c, s);
    // el vuelo viene del turno y termina 15 min después de la salida: se acepta, con alerta
    const viene = s > 0 && !c.texto && c.fids.length && c.fids.every(id => celdas[s - 1].fids.includes(id)),
      sigue = s < NF - 1 && !celdas[s + 1].turno && (celdas[s + 1].codigos.length || celdas[s + 1].texto);
    if (!ant && viene && !sigue && pasaFinal(h, s)) {
      c.pasa = true;
      cuenta.nPasa++;
    } else if (!ant && !c.turno) marcarFuera(V, c, r, s, cuenta);
  }

  // Avisos de una fila de puesto fijo. avisar(tipo, texto) los anota.
  function alertasFijo(fj, h, n, enFijo, { nFuera, primFuera }, avisar) {
    if (!h.valido) avisar("horMal", `Fila ${n} (${fj.tipo} ${fj.etiqueta}): no tiene un horario válido.`);
    if (enFijo)
      avisar(
        "enFijo",
        `Fila ${n} es un puesto fijo (${fj.etiqueta}): tiene ${enFijo} posición(es) de vuelos que ese puesto no puede llevar${fj.cubre ? ` (solo ${fj.cubre})` : ""}; no cuentan. Muévelas a otra fila.`
      );
    if (nFuera)
      avisar(
        "fuera",
        `Fila ${n} (${fj.etiqueta} ${h.texto}): hay una posición de vuelo a las ${hhmm(primFuera * 15)}, fuera del turno.`
      );
  }

  // Avisos del horario de una fila de turno. Devuelve { kError, largo }: si la fila va en negro y si es por durar
  // horasAlerta o más (negro aunque no tenga persona).
  function alertasTurno(h, ant, n, { nFuera, primFuera, nCont, nPasa }, cfg, avisar) {
    if (ant) {
      if (!h.valido) avisar("horMal", `Fila ${n} (ANTERIOR): no tiene un horario válido.`);
      return { kError: !h.valido, largo: false };
    }
    let kError = false,
      largo = false;
    if (!h.vacio && !h.estado && !h.valido) {
      avisar("horMal", `Fila ${n}: horario mal escrito (${h.texto}).`);
      kError = true;
    }
    if (h.estado && nCont) {
      avisar("estado", `Fila ${n}: está marcada ${h.texto} pero tiene asignaciones.`);
      kError = true;
    }
    if (h.vacio && nCont) avisar("sinHor", `Fila ${n}: tiene asignaciones pero no tiene horario.`);
    if (h.ojt) {
      if (nFuera && !ant)
        avisar("ojtFuera", `Fila ${n}: acompaña un vuelo a las ${hhmm(primFuera * 15)}, fuera de su turno OJT.`);
    } else if (h.valido && nFuera)
      avisar("fuera", `Fila ${n}: el turno dice ${h.texto} pero hay asignación a las ${hhmm(primFuera * 15)} (fuera del turno).`);
    if (nPasa) avisar("pasa", `Fila ${n}: un vuelo termina 15 min después del final del turno (${h.texto}).`);
    if (h.valido && h.dur >= cfg.horasAlerta * 60) {
      const dTxt = `${Math.floor(h.dur / 60)} h${h.dur % 60 ? " " + (h.dur % 60) + " min" : ""}`;
      avisar("largo", `Fila ${n}: turno de ${dTxt} (${h.texto}). Agregar horas extras y revisar manualmente.`);
      kError = true;
      largo = true;
    }
    return { kError, largo };
  }

  // Paso 1 · Una fila del sorteo: llena sus cuadritos, los suma a los vuelos y anota sus avisos.
  function revisarFila(V, fila, r) {
    const n = r + 1; // número de la fila en pantalla
    const ant = up(fila.marca) === "ANTERIOR";
    const h = leerHorario(fila.horario, ant, V.cfg);
    const fj = fila.fijo || null; // puesto fijo (percnota / carga): solo lleva vuelos de los proyectos en fj.cubre
    if (fj && !ant) V.n.fijosPers++;
    if (!ant && h.valido && h.segs.length) {
      // turnos que empiezan este día
      if (h.ojt) V.n.tOjt++;
      else if (!fj) V.n.tVuelo++;
      else if (fj.tipo === "CARGA") V.n.tCarga++;
      else V.n.tPerc++;
    }
    const { celdas, huerfanas, enFijo } = celdasDeFila(V, fila, h, ant);
    const etiquetaFijo = etiquetarFijo(fj, celdas);
    const cuenta = { nFuera: 0, primFuera: null, nCont: 0, nPasa: 0 };
    celdas.forEach((c, s) =>
      fj
        ? contarCeldaFija(V, c, r, s, cuenta)
        : h.ojt
          ? contarCeldaOjt(V, c, s, cuenta)
          : contarCelda(V, celdas, h, ant, r, s, cuenta)
    );

    const avisar = (t, txt) => {
      V.alertasFila.push(txt);
      V.avisos.push({ t, r, txt });
    };
    if (fj) {
      alertasFijo(fj, h, n, enFijo, cuenta, avisar);
      V.filas.push({ horario: h, celdas, kError: !h.valido, ant, nFuera: 0, fijo: fj, etiquetaFijo });
      return;
    }
    const { kError, largo } = alertasTurno(h, ant, n, cuenta, V.cfg, avisar);
    if (huerfanas) avisar("huerfanas", `Fila ${n}: ${huerfanas} pieza(s) de vuelos que ya no están en el manning (se ignoran).`);
    const raros = celdas.filter(c => c.raro).length;
    if (raros) avisar("raros", `Fila ${n}: ${raros} celda(s) con un código que no está en el manning.`);
    V.filas.push({ horario: h, celdas, kError, ant, nFuera: cuenta.nFuera, largo });
  }

  // Lo que pide un vuelo (need) contra las personas que tiene (a), cuadrito por cuadrito.
  function faltasDelVuelo(need, a, cfg) {
    const vent = need.map((x, s) => (x > 0 ? s : -1)).filter(s => s >= 0);
    const fw = vent[0],
      lw = vent[vent.length - 1];
    // tolerancia: k franjas en cada extremo, solo si está encendida y el vuelo dura lo suficiente
    const kTol =
      cfg.tolActiva && vent.length && (lw - fw + 1) * 15 >= (+cfg.tolDesdeH || 0) * 60
        ? Math.max(0, Math.round((+cfg.tolMin || 0) / 15))
        : 0;
    const x = { ventana: vent.length ? [fw, lw] : null, faltan: 0, primFalta: null, fueraHor: 0, primFueraHor: null, peorDef: 0 };
    for (let s = 0; s < NF; s++) {
      const def = need[s] - a[s];
      if (def > x.peorDef) x.peorDef = def;
      const tol = kTol && (s < fw + kTol || s > lw - kTol) && s >= fw && s <= lw ? 1 : 0;
      if (def - tol > 0) {
        x.faltan += def - tol;
        if (x.primFalta === null) x.primFalta = s;
      }
      if (need[s] === 0 && a[s] > 0) {
        const tolF = kTol && ((s >= fw - kTol && s < fw) || (s > lw && s <= lw + kTol));
        if (!tolF) {
          x.fueraHor++;
          if (x.primFueraHor === null) x.primFueraHor = s;
        }
      }
    }
    return x;
  }

  // "Fuera de turno" dice cuántas posiciones (filas) y cuántos cuadritos, y dónde: no todo el vuelo.
  function textoFuera(det, nc) {
    const fs = [...new Set(det.map(x => x.r + 1))].sort((x, y) => x - y),
      s0 = Math.min(...det.map(x => x.s)),
      np = fs.length;
    return `${np} ${np === 1 ? "posición" : "posiciones"}, ${nc} ${nc === 1 ? "cuadrito" : "cuadritos"} (${fs.length === 1 ? "fila" : "filas"} ${fs.join(", ")}, ${nc === 1 ? "a las" : "desde las"} ${hhmm(s0 * 15)})`;
  }

  // Paso 2 · Un vuelo: lo que pide contra lo que quedó asignado. Anota su estado y su aviso.
  function revisarVuelo(V, v) {
    const a = V.asg[v.id],
      total = a.reduce((x, y) => x + y, 0);
    if (v.cancelado) {
      // cancelado en una novedad: no es error que no esté en el sorteo
      V.infoV[v.id] = {
        asg: a,
        reqMax: 0,
        cob: 0,
        faltan: 0,
        total,
        ok: true,
        estado: "CANCELADO",
        ventana: null,
        cancelado: true
      };
      return;
    }
    const { ventana, faltan, primFalta, fueraHor, primFueraHor, peorDef } = faltasDelVuelo(v.need, a, V.cfg);
    const fueraTurno = V.fueraTurnoV[v.id] || 0,
      fueraTxt = fueraTurno ? textoFuera(V.fueraDet[v.id] || [], fueraTurno) : "";
    const reqMax = Math.max(0, ...v.need),
      cob = faltan ? reqMax - peorDef : reqMax,
      ok = total > 0 && !faltan && !fueraHor && !fueraTurno;
    let estado;
    if (!total) estado = "✖ NO ESTÁ EN EL SORTEO";
    else if (ok) estado = "✔ OK";
    else
      estado =
        "✖ " +
        [
          faltan ? `Faltan personas desde ${hhmm(primFalta * 15)}` : "",
          fueraHor ? `Fuera de horario desde ${hhmm(primFueraHor * 15)}` : "",
          fueraTurno ? `Fuera de turno: ${fueraTxt}` : ""
        ]
          .filter(Boolean)
          .join(" · ");
    V.infoV[v.id] = {
      asg: a,
      reqMax,
      cob,
      faltan,
      primFalta,
      fueraHor,
      primFueraHor,
      fueraTurno,
      fueraTxt,
      total,
      ok,
      estado,
      ventana
    };
    if (!total) V.alertasVuelo.push(`Vuelo ${v.codigo} (${v.etdTxt}): no aparece en el sorteo.`);
    else if (!ok) {
      const p = [];
      if (faltan) p.push(`faltan personas desde las ${hhmm(primFalta * 15)} (cubierto ${cob} de ${reqMax})`);
      if (fueraHor) p.push(`asignado fuera de horario desde las ${hhmm(primFueraHor * 15)}`);
      if (fueraTurno) p.push(`fuera del turno de la persona: ${fueraTxt}`);
      V.alertasVuelo.push(`Vuelo ${v.codigo} (${v.etdTxt}): ${p.join("; ")}.`);
    }
  }

  // Los vuelos con una persona que tiene otro vuelo al mismo tiempo no cuentan como completos.
  function avisarEncimados({ encimado, infoV, porId, alertasVuelo }) {
    encimado.forEach(id => {
      if (!infoV[id]) return;
      const i = infoV[id],
        t = "una de sus personas tiene otro vuelo al mismo tiempo";
      i.encimado = true;
      i.estado = i.ok ? `✖ ${t[0].toUpperCase()}${t.slice(1)}` : `${i.estado} · ${t}`;
      i.ok = false;
      const v = porId[id];
      alertasVuelo.push(
        `Vuelo ${v.codigo} (${v.etdTxt}): una de sus personas tiene otro vuelo al mismo tiempo; no cuenta como completo.`
      );
    });
  }

  // Paso 3 · Las posiciones que nadie tiene todavía. Una puesta sobre un puesto fijo cuenta como usada solo si ese puesto
  // puede llevar esa aerolínea (ej. COPA sobre la percnota).
  function posicionesPendientes({ vuelos, porId, pz, filas }, dia) {
    const usadas = new Set();
    dia.filas.forEach((f, i) => {
      if (filas[i].horario.ojt) return; // un OJT acompaña: la posición sigue por asignar
      for (const a of f.asig || []) {
        const fl = porId[a.fid],
          p = (pz[a.fid] || []).find(x => x.k === a.k);
        if (f.fijo && !(fl && puedeFijo(f.fijo, fl, p, filas[i].horario, vuelos))) continue;
        usadas.add(`${a.fid}|${a.k}`);
      }
    });
    return vuelos.flatMap(v => pz[v.id].filter(p => !usadas.has(`${v.id}|${p.k}`)));
  }

  // Paso 4 · Los contadores del día.
  function contadoresDelDia({ vuelos, infoV, n }, pendientes) {
    // los vuelos que cuentan: piden gente y no están cancelados. Completo = validación en OK: toda su gente, a su hora y
    // dentro del turno. Todas las pantallas y los Excel usan estos mismos números.
    const cuentan = vuelos.filter(v => !v.cancelado && infoV[v.id].reqMax);
    return {
      completas: cuentan.filter(v => infoV[v.id].ok).length,
      unaPos: vuelos.filter(v => infoV[v.id].reqMax === 1).length,
      noAparecen: cuentan.filter(v => !infoV[v.id].total).length,
      horasTurno: n.franjasTurno / 4,
      horasAsig: n.celdasAsignadas / 4,
      vuelos: cuentan.length,
      piezasPendientes: pendientes.length,
      fijos: n.fijosPers,
      turnosVuelo: n.tVuelo,
      turnosCarga: n.tCarga,
      turnosPerc: n.tPerc,
      turnosOjt: n.tOjt,
      horasFijos: n.fijosHoras / 4
    };
  }

  // vuelos: lista del manning del día. dia: { filas: [{id, marca, estado, horario, asig:[{fid,k}], texto:{s:txt}}] }
  // Se lee en orden: las filas, los vuelos, lo que falta por ubicar y los contadores.
  function validarDia(vuelos, dia, cfg = CONFIG_DEFECTO) {
    const V = libretaDelDia(vuelos, cfg);
    dia.filas.forEach((fila, r) => revisarFila(V, fila, r));
    vuelos.forEach(v => revisarVuelo(V, v));
    avisarEncimados(V);
    const pendientes = posicionesPendientes(V, dia);
    return {
      filas: V.filas,
      infoV: V.infoV,
      alertas: [...V.alertasFila, ...V.alertasVuelo],
      alertasFila: V.alertasFila,
      alertasVuelo: V.alertasVuelo,
      avisos: V.avisos,
      cont: contadoresDelDia(V, pendientes),
      pendientes,
      piezas: V.pz
    };
  }

  /* ---------------- turnos que pasan al día siguiente ---------------- */
  // Devuelve las filas ANTERIOR que debe tener el día siguiente según los turnos que cruzan medianoche
  function turnosQueCruzan(dia, cfg) {
    return dia.filas
      .filter(f => up(f.marca) !== "ANTERIOR")
      .filter(f => {
        const h = leerHorario(f.horario, false, cfg);
        return h.valido && h.cruza;
      })
      .map(f => ({ origen: f.id, horario: f.horario, fijo: f.fijo || null }));
  }

  /* ---------------- comparación proyección vs historial ---------------- */
  // Cuántas filas cambiaron entre dos versiones del mismo día (para el historial).
  function compararDias(a, b) {
    // cuenta filas cuyo horario o contenido cambió
    const firma = f =>
      JSON.stringify([
        up(f.marca),
        up(f.estado),
        up(f.horario),
        (f.asig || []).map(x => x.fid + "|" + x.k).sort(),
        Object.entries(f.texto || {})
          .filter(([, t]) => norm(t))
          .sort()
      ]);
    const fa = (a?.filas || []).map(firma),
      fb = (b?.filas || []).map(firma);
    const n = Math.max(fa.length, fb.length);
    let cambios = 0;
    for (let i = 0; i < n; i++) if (fa[i] !== fb[i]) cambios++;
    return cambios;
  }

  return {
    NF,
    norm,
    up,
    hhmm,
    aMinutos,
    aFecha,
    valorCelda,
    CONFIG_DEFECTO,
    numeroDe,
    numerosCelda,
    codigoVuelo,
    REGLAS_DEFECTO,
    leerTramos,
    explicarTramos,
    needDesdeTramos,
    migrarTramos,
    tramosDesdeNeed,
    primeraFranja,
    tipoDestino,
    buscarRegla,
    aplicarReglas,
    leerManning,
    recodificar,
    convertirTextoEnPiezas,
    piezas,
    needDePiezas,
    a24,
    leerHorario,
    esOjt,
    conOjt,
    enTurno,
    pasaFinal,
    cabeTurno,
    cubreFijo,
    salidaPercnota,
    puedeFijo,
    validarDia,
    turnosQueCruzan,
    compararDias
  };
})();
if (typeof module !== "undefined") module.exports = SC;
