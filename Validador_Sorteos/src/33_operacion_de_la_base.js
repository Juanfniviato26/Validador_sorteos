/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 33 · Operación de la base (el escáner)
   ──────────────────────────────────────────────────────────────────────────
   La base edita una COPIA del libro del sorteo y otra de la programación en una carpeta compartida de
   OneDrive. ShiftLink las enlaza (el link, para abrirlas en línea, y el mismo archivo en el PC, que OneDrive
   mantiene al día) y las lee como un escáner:
   - Solo lee: nunca escribe en esas copias.
   - Cada minuto mira si el archivo cambió (fecha de modificación) y, si cambió, lo vuelve a leer.
   - Copia tal cual el texto de cada celda (nombres, horarios, códigos), sin colores.
   - Del sorteo solo lee las hojas con nombre de número (1, 01, 11…).
   - Lo que no entiende queda marcado "Revisar" (cuadrito amarillo): horario mal escrito, nombre que no está
     en el personal, vuelo que no está en el manning, texto desconocido, vuelo fuera del turno.
   Lo leído queda en rec.operacion.{sorteo,prog}; los archivos enlazados (FileSystemFileHandle) en la base
   local con la clave "__copia__<clave>|<tipo>".
   Usa:  leerLibro (5), núcleo (1), personas (14), guardar (4).
   Deja: OPER, opRec, leerCopia, interpretarDia, opProgPersonas, htmlBarraOper, bindBarraOper,
         renderDiaOperacion, renderProgOperacion, abrirCopias.
   ══════════════════════════════════════════════════════════════════════════ */

const OPER = { h: {}, link: {}, cargado: null, sinPermiso: {}, leyendo: {} };
const TIPOS_COPIA = { sorteo: "Sorteo", prog: "Programación" };
const opRec = () => (APP.rec.operacion ||= {});
const claveCopia = tipo => `__copia__${APP.rec.clave}|${tipo}`;
let cacheOper = {};

// Recupera los archivos enlazados del mes abierto (una vez por mes abierto).
async function cargarCopias() {
  if (!APP.rec || OPER.cargado === APP.rec.clave) return;
  OPER.cargado = APP.rec.clave;
  OPER.h = {};
  OPER.sinPermiso = {};
  for (const t of Object.keys(TIPOS_COPIA)) {
    try {
      const r = await DB.get(claveCopia(t));
      OPER.h[t] = (r && r.h) || null;
    } catch (e) {
      OPER.h[t] = null;
    }
  }
}

// Guarda solo lo leído (sin reescribir los Excel de la proyección).
async function guardarOper() {
  try {
    await DB.put(APP.rec);
    respaldoCarpeta(APP.rec);
  } catch (e) {
    console.error(e);
  }
}

const horaOp = iso => (iso ? new Date(iso).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) : "");
const textoOp = v => (v instanceof Date ? SC.hhmm(SC.aMinutos(v)) : SC.norm(SC.valorCelda(v)));

/* ---------------- lectores (tal cual) con control de lectura ---------------- */
// Cada lector devuelve también un "control": qué leyó, qué dejó por fuera y por qué. Lo que no se puede leer
// con seguridad (columnas de horas borradas, fechas que faltan) NO se lee y queda en rojo, en vez de leerse corrido.
function colLetra(n) {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

// Hora de un encabezado de franja (00:00, 00:15…): número de Excel entre 0 y 1, hora de Excel o texto "hh:mm".
function minutosEnc(v) {
  if (v && typeof v === "object" && !(v instanceof Date) && v.result !== undefined) v = v.result;
  if (v instanceof Date) return SC.aMinutos(v);
  if (typeof v === "number") return v >= 0 && v < 1 ? Math.round(v * 1440) % 1440 : null;
  const m = String(SC.valorCelda(v) ?? "")
    .trim()
    .match(/^(\d{1,2}):(\d{2})(:\d{2})?$/);
  return m && +m[1] < 24 ? +m[1] * 60 + +m[2] : null;
}

const nuevoControl = () => ({ errores: [], avisos: [], ignoradas: [], filas: 0, celdas: 0 });

// Libro del sorteo: hojas con nombre de número; columnas CONCECUTIVO · NOMBRE · HORARIOS · 96 franjas.
// Las franjas se ubican por la HORA escrita en la fila 1 (no por la posición): si la base inserta una columna
// la lectura no se corre; si falta una hora, la hoja no se lee.
function leerSorteoOperacion(wb) {
  const dias = {},
    mapa = {},
    mes = diasDelMes(),
    K = nuevoControl();
  for (const ws of wb.worksheets) {
    const nombre = String(ws.name).trim();
    if (!/^\d{1,2}$/.test(nombre)) {
      if (SC.up(nombre) !== "RESUMEN") K.ignoradas.push({ hoja: nombre, motivo: "su nombre no es un número de día" });
      continue;
    }
    const d = nombre.padStart(2, "0");
    if (!mes.includes(d)) {
      K.ignoradas.push({ hoja: nombre, motivo: `el mes no tiene día ${+d}` });
      continue;
    }
    if (dias[d] || K.errores.some(e => e.dia === d)) {
      K.ignoradas.push({ hoja: nombre, motivo: `ya se leyó otra hoja del día ${+d}` });
      continue;
    }
    const err = txt => K.errores.push({ dia: d, hoja: nombre, txt });
    let rAct = 1; // fila que se está leyendo (para el mensaje si algo falla)
    try {
      const f1 = ws.getRow(1);
      let hc = null,
        cCon = null,
        cNom = null;
      f1.eachCell((c, i) => {
        if (!hc && SC.up(SC.valorCelda(c.value)) === "HORARIOS") hc = i;
      });
      if (!hc) {
        err("no tiene la columna HORARIOS en la fila 1. La hoja no se leyó.");
        continue;
      }
      f1.eachCell((c, i) => {
        const u = SC.up(SC.valorCelda(c.value));
        if (i < hc && /^CON[CS]ECUTIVO$/.test(u)) cCon = i;
        if (i < hc && u === "NOMBRE") cNom = i;
      });
      if (!cCon) {
        err("no tiene la columna CONCECUTIVO antes de HORARIOS. La hoja no se leyó.");
        continue;
      }
      if (cNom && cNom < cCon) cNom = null;
      if (!cNom && hc - cCon === 2) cNom = cCon + 1;
      if (!cNom && hc - cCon > 2)
        K.avisos.push({
          dia: d,
          hoja: nombre,
          txt: `hay ${hc - cCon - 1} columnas entre CONCECUTIVO y HORARIOS y ninguna se llama NOMBRE: no se leyeron nombres.`
        });
      // franjas por la hora del encabezado
      const cS = new Array(SC.NF).fill(null),
        dup = new Set(),
        sinHora = [];
      for (let c = hc + 1; c <= hc + SC.NF + 30; c++) {
        const v = f1.getCell(c).value,
          m = minutosEnc(v);
        if (m !== null && m % 15 === 0) {
          const s = m / 15;
          if (cS[s] !== null) dup.add(SC.hhmm(m));
          else cS[s] = c;
        } else sinHora.push(c);
      }
      const faltan = cS.map((c, s) => (c === null ? SC.hhmm(s * 15) : null)).filter(Boolean);
      if (faltan.length) {
        err(
          `en la fila 1 faltan ${faltan.length === SC.NF ? "todas las horas" : `las horas ${faltan.slice(0, 6).join(", ")}${faltan.length > 6 ? "…" : ""}`} (¿se borró una columna?). La hoja no se leyó para no correr los vuelos.`
        );
        continue;
      }
      if (dup.size) {
        err(`la hora ${[...dup].slice(0, 3).join(", ")} está dos veces en la fila 1. La hoja no se leyó.`);
        continue;
      }
      const ultima = Math.max(...cS),
        extra = sinHora.filter(c => c < ultima);
      const enOrden = cS.every((c, s) => c === hc + 1 + s);
      const filas = [],
        extraConDatos = new Set();
      for (let r = 2; r <= ws.rowCount; r++) {
        rAct = r;
        const row = ws.getRow(r),
          tx = c => textoOp(row.getCell(c).value);
        // el bloque "RESUMEN DEL DÍA" del final de la hoja no son filas de personas
        if (/^RESUMEN DEL D[IÍ]A/.test(SC.up(tx(1)))) break;
        // celdas combinadas que vienen de las columnas del manning (A:F) tampoco
        const c0 = row.getCell(cCon);
        if (c0.isMerged && c0.master && c0.master.col < cCon) continue;
        const consec = tx(cCon),
          nombreP = cNom ? tx(cNom) : "",
          horario = tx(hc),
          celdas = {};
        for (let s = 0; s < SC.NF; s++) {
          const t = tx(cS[s]);
          if (t) celdas[s] = t;
        }
        if (!consec && !nombreP && !horario && !Object.keys(celdas).length) continue;
        extra.forEach(c => {
          if (tx(c)) extraConDatos.add(colLetra(c));
        });
        filas.push({ r, consec, nombre: nombreP, horario, celdas });
        K.filas++;
        K.celdas += Object.keys(celdas).length;
      }
      if (!enOrden)
        K.avisos.push({
          dia: d,
          hoja: nombre,
          txt: extra.length
            ? `tiene ${extra.length === 1 ? "una columna agregada" : `${extra.length} columnas agregadas`} entre las horas (${extra.map(colLetra).join(", ")}). Se leyó por la hora de la fila 1, así que los vuelos quedan en su hora.${extraConDatos.size ? ` Lo escrito en ${[...extraConDatos].join(", ")} no se leyó.` : ""}`
            : "las columnas de horas están en otro orden. Se leyó por la hora de la fila 1."
        });
      dias[d] = filas;
      mapa[d] = { hoja: nombre, cS, cCon, cNom, cHor: hc };
    } catch (e) {
      console.error(e);
      err(`no se pudo leer (fila ${rAct}): ${e.message}. La hoja no se leyó; las demás sí.`);
    }
  }
  const sinHoja = mes.filter(d => !dias[d] && !K.errores.some(e => e.dia === d));
  if (sinHoja.length && sinHoja.length < mes.length)
    K.avisos.push({ txt: `no hay hoja para ${sinHoja.length === 1 ? "el día" : "los días"} ${sinHoja.map(Number).join(", ")}.` });
  return Object.keys(dias).length || K.errores.length ? { dias, mapa, control: K } : null;
}

// Libro de la programación: la hoja con "APELLIDOS Y NOMBRE" en la fila 2 y las fechas en la fila 1.
// La persona se ubica por cédula (luego código, luego nombre) y el día por la FECHA de la fila 1, no por la posición.
const FIN_PROG = [
  "TURNOS DISPONIBLES",
  "DESCANSOS DEL DÍA",
  "PERSONAS CON TURNO",
  "CON NOVEDAD",
  "TURNOS DEL SORTEO SIN PERSONA"
];

// mesFijo: el mes que se espera ("2026-12"); sin él, el de la proyección abierta o, si no hay, el que más fechas tiene.
function leerProgOperacion(wb, mesFijo) {
  let out = null;
  const K = nuevoControl();
  for (const ws of wb.worksheets) {
    const enc = {};
    ws.getRow(2).eachCell((c, i) => {
      enc[SC.up(SC.valorCelda(c.value))] = i;
    });
    const cNom = enc["APELLIDOS Y NOMBRE"];
    if (!cNom) continue;
    const cols = {},
      porIso = {},
      dupF = new Set();
    ws.getRow(1).eachCell((c, i) => {
      const v = c.value;
      let iso = null;
      if (v instanceof Date) iso = v.toISOString().slice(0, 10);
      else {
        const m = String(SC.valorCelda(v) || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
        if (m) iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
      }
      if (!iso) return;
      if (porIso[iso]) {
        dupF.add(iso);
        return;
      }
      porIso[iso] = i;
      cols[i] = iso;
    });
    if (!Object.keys(cols).length) continue;
    if (out) {
      K.avisos.push({ txt: `la hoja "${ws.name}" también parece una programación; se leyó solo "${out.hoja}".` });
      continue;
    }
    const filas = [],
      sinNom = [];
    let r = 3;
    for (; r <= ws.rowCount; r++) {
      const row = ws.getRow(r),
        tx = c => {
          try {
            return textoOp(row.getCell(c).value);
          } catch (e) {
            K.avisos.push({ txt: `fila ${r}, columna ${colLetra(c)}: no se pudo leer la celda (${e.message}); se tomó vacía.` });
            return "";
          }
        };
      const nombre = tx(cNom);
      if (FIN_PROG.includes(SC.up(nombre))) break;
      const celdas = {};
      for (const [c, iso] of Object.entries(cols)) {
        const t = tx(+c);
        if (t) celdas[iso] = t;
      }
      if (!nombre && !Object.keys(celdas).length) continue;
      const ced = enc["CEDULA"] ? tx(enc["CEDULA"]) : "",
        cod = enc["CODIGO EMPRESARIAL"] ? tx(enc["CODIGO EMPRESARIAL"]) : "";
      if (!nombre && !ced && !cod) {
        sinNom.push(r);
        continue;
      } // no es una persona: totales, otro encabezado…
      filas.push({
        r,
        codigo: enc["CODIGO EMPRESARIAL"] ? tx(enc["CODIGO EMPRESARIAL"]) : "",
        cedula: enc["CEDULA"] ? tx(enc["CEDULA"]) : "",
        nombre,
        grupo: enc["GRUPO"] ? tx(enc["GRUPO"]) : "",
        celdas
      });
      K.filas++;
      K.celdas += Object.keys(celdas).length;
    }
    if (sinNom.length)
      K.avisos.push({
        txt: `${sinNom.length === 1 ? "la fila" : "las filas"} ${sinNom.slice(0, 6).join(", ")}${sinNom.length > 6 ? "…" : ""} ${sinNom.length === 1 ? "tiene" : "tienen"} turnos o textos sin nombre, cédula ni código: no se ${sinNom.length === 1 ? "contó" : "contaron"} como persona.`
      });
    // debajo del resumen solo deben estar sus renglones: si alguien escribió ahí una persona, no se lee y se avisa
    const debajo = [];
    for (r++; r <= ws.rowCount; r++) {
      const nombre = textoOp(ws.getRow(r).getCell(cNom).value);
      if (nombre && !FIN_PROG.includes(SC.up(nombre))) debajo.push(`fila ${r} (${nombre})`);
    }
    if (debajo.length)
      K.avisos.push({
        txt: `debajo del resumen hay datos que no se leyeron: ${debajo.slice(0, 4).join(", ")}${debajo.length > 4 ? "…" : ""}. Las personas van arriba de "TURNOS DISPONIBLES".`
      });
    dupF.forEach(iso =>
      K.avisos.push({
        txt: `la fecha ${fechaDM(iso)} está en dos columnas de la fila 1; se leyó la primera (${colLetra(porIso[iso])}).`
      })
    );
    const cuenta = {};
    Object.keys(porIso).forEach(i => {
      cuenta[i.slice(0, 7)] = (cuenta[i.slice(0, 7)] || 0) + 1;
    });
    const mes = mesFijo || (APP.rec && APP.rec.mes) || Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a])[0];
    const nDias = new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)).getUTCDate();
    const diasMes =
      APP.rec && APP.rec.mes === mes ? diasDelMes() : Array.from({ length: nDias }, (_, i) => String(i + 1).padStart(2, "0"));
    const faltan = diasMes.filter(d => !porIso[`${mes}-${d}`]);
    if (faltan.length)
      K.errores.push({
        txt: `en la fila 1 falta la fecha ${faltan.length === 1 ? "del día" : "de los días"} ${faltan.map(Number).join(", ")}: ${faltan.length === 1 ? "ese día no se leyó" : "esos días no se leyeron"}.`
      });
    const vistas = {};
    filas.forEach(f => {
      if (f.cedula) (vistas[f.cedula] ||= []).push(f.r);
    });
    Object.entries(vistas)
      .filter(([, rs]) => rs.length > 1)
      .forEach(([c, rs]) =>
        K.avisos.push({ txt: `la cédula ${c} está en ${rs.length} filas (${rs.join(", ")}): se toman como la misma persona.` })
      );
    out = { hoja: ws.name, mes, cols: Object.values(cols).sort(), colsIdx: porIso, colGrupo: enc["GRUPO"] || 0, filas };
  }
  if (out) out.control = K;
  return out;
}

/* ---------------- leer una copia ---------------- */
// Lee la copia enlazada si cambió (o siempre, con forzar). silencioso: sin pedir permiso ni avisar.
async function leerCopia(tipo, forzar, silencioso) {
  await cargarCopias();
  const h = OPER.h[tipo];
  if (!h || OPER.leyendo[tipo]) return false;
  OPER.leyendo[tipo] = true;
  let leida = false;
  try {
    let perm = "granted";
    try {
      perm = await h.queryPermission({ mode: "read" });
    } catch (e) {}
    if (perm !== "granted") {
      if (silencioso) {
        OPER.sinPermiso[tipo] = true;
        return false;
      }
      try {
        perm = await h.requestPermission({ mode: "read" });
      } catch (e) {
        perm = "denied";
      }
      if (perm !== "granted") {
        toast("Sin permiso para leer la copia de la base.");
        return false;
      }
    }
    OPER.sinPermiso[tipo] = false;
    const file = await h.getFile();
    const o = (opRec()[tipo] ||= {});
    // sin control: lectura de una versión anterior
    if (!forzar && o.mod === file.lastModified && o.leido && o.control) return false;
    const datos = tipo === "sorteo" ? leerSorteoOperacion(await leerLibro(file)) : leerProgOperacion(await leerLibro(file));
    if (!datos) {
      if (!silencioso)
        toast(
          tipo === "sorteo"
            ? "La copia no tiene hojas de día (1, 2…) con la columna HORARIOS."
            : "La copia no tiene la hoja de la programación (APELLIDOS Y NOMBRE y fechas)."
        );
      return false;
    }
    const antes = tipo === "sorteo" ? diasConCambios() : null;
    if (tipo === "sorteo") {
      o.dias = datos.dias;
      o.mapa = datos.mapa;
    } else {
      o.hoja = datos.hoja;
      o.cols = datos.cols;
      o.colsIdx = datos.colsIdx;
      o.colGrupo = datos.colGrupo || 0;
      o.filas = datos.filas;
    }
    o.control = datos.control;
    Object.assign(o, { archivo: file.name, mod: file.lastModified, leido: new Date().toISOString() });
    cacheOper = {};
    // la copia perdió los cambios de la base (se reemplazó por el libro proyectado): avisar
    if (antes && antes.length >= 2 && !diasConCambios().length) o.alertaReemplazo = { fecha: o.leido, dias: antes };
    else if (tipo === "sorteo") delete o.alertaReemplazo;
    await guardarOper();
    // modo 2: la copia de la programación es el mismo Excel que se audita; si la base no tiene archivo en la auditoría, se
    // enlaza este
    if (tipo === "prog" && modoBase() === 2) {
      const B = baseRec();
      await cargarAud(B);
      if (!AUD.h[B]) {
        AUD.h[B] = h;
        await DB.put({ clave: `__aud__${B}`, h });
      }
    }
    const nErr = (o.control.errores || []).length;
    if (!silencioso)
      toast(
        `${TIPOS_COPIA[tipo]} de la operación leído a las ${horaOp(o.leido)}.${nErr ? ` Ojo: ${nErr === 1 ? "hay 1 problema" : `hay ${nErr} problemas`} de lectura (Copias de la operación).` : ""}`
      );
    leida = true;
  } catch (e) {
    console.error(e);
    if (!silencioso)
      toast(`No se pudo leer la copia (${TIPOS_COPIA[tipo].toLowerCase()}): ${e.message} [${dondeError(e)}]`, 12000);
    return false;
  } finally {
    OPER.leyendo[tipo] = false;
  }
  // la copia ya quedó leída y guardada; si algo falla al mostrarla, se dice aparte y la lectura no se pierde
  if (leida && (["PROG", "RES"].includes(APP.dia) || /^\d+$/.test(APP.dia || ""))) {
    try {
      render();
    } catch (e) {
      console.error(e);
      toast(
        `La copia se leyó bien, pero falló al mostrarla: ${e.message} [${dondeError(e)}]. Envía este mensaje para revisarlo.`,
        15000
      );
    }
  }
  return leida;
}

// Primera función propia de la app en la pila del error (para saber dónde falló sin abrir la consola).
function dondeError(e) {
  const l = String((e && e.stack) || "")
    .split("\n")
    .slice(1)
    .map(
      x =>
        x
          .trim()
          .replace(/^at\s+/, "")
          .split(" ")[0]
    )
    .filter(x => x && !/^(new|Array|Object|Map|Promise|async|<anonymous>|file:)/.test(x));
  return l.slice(0, 3).join(" ← ") || "sin detalle";
}

// Revisa cada minuto (con la página a la vista) si alguna copia cambió.
setInterval(() => {
  if (!APP.rec || APP.ver || document.hidden) return;
  for (const t of Object.keys(TIPOS_COPIA)) leerCopia(t, false, true);
}, 60000);

/* ---------------- interpretar ---------------- */
const ETIQUETAS_OP = /^(PER|PERC|CARGA|RELEVO|TERNA|DESCANSO|ALMUERZO|BREAK)\b/;

// Nombre normalizado: mayúsculas, sin tildes (la Ñ se conserva), sin el estado entre paréntesis ni signos.
const normNombre = s =>
  SC.up(s || "")
    .replace(/\([^)]*\)\s*$/, "")
    .replace(/Ñ/g, "\u0001")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0001/g, "Ñ")
    .replace(/[^A-ZÑ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Distancia de edición (para "JENNIFER" ≈ "JENIFER").
function distEdicion(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

// Una palabra escrita corresponde a una del nombre completo: igual, una letra de diferencia (palabras de 5+ letras) o una
// inicial.
const palabraIgual = (w, x) =>
  w === x || (w.length >= 5 && x.length >= 5 && distEdicion(w, x) <= 1) || (w.length === 1 && x.startsWith(w));

// ¿Todas las palabras escritas están en el nombre completo (cada una en una palabra distinta)?
function contenidoEn(ws, xs) {
  const usadas = new Set();
  return ws.every(w => {
    const i = xs.findIndex((x, k) => !usadas.has(k) && palabraIgual(w, x));
    if (i < 0) return false;
    usadas.add(i);
    return true;
  });
}

// Lo que decidió la persona sobre un nombre escrito corto: { "<NOMBRE ESCRITO>": id de la persona | "-" (no es nadie) }.
const aliasBase = () => ((APP.reglas.aliasNombres ||= {})[SC.up(unidad())] ||= {});

// Guarda la respuesta a "¿es esta persona?": pid si es ella, "-" si no se debe volver a preguntar.
function decidirNombre(escrito, pid) {
  const k = normNombre(escrito);
  if (!k) return;
  aliasBase()[k] = pid || "-";
  guardarReglas();
  cacheOper = {};
  render();
  toast(
    pid
      ? `Listo: "${escrito}" es ${(personas().find(p => p.id === pid) || {}).nombre || ""}. Se recuerda para los demás días.`
      : `Listo: no se vuelve a preguntar por "${escrito}".`
  );
}

// Busca a la persona por el nombre escrito en la copia:
// 1) lo que ya decidiste (Aceptar / Rechazar); 2) igual; 3) nombre corto: todas sus palabras (2 o más) están en el
//    nombre de UNA sola persona, aceptando una letra de diferencia o una inicial → se toma solo (auto);
// 4) parecido (2+ palabras en común, o una sola palabra que solo está en una persona) → sugerencia para Aceptar / Rechazar.
function buscarPersonaOp(nombre) {
  const n = normNombre(nombre);
  if (!n || n === "SIN ASIGNAR") return { vacio: true };
  const ps = personas();
  if (!ps.length) return { sinPersonal: true };
  const dec = aliasBase()[n];
  if (dec === "-") return { noEsta: true, rechazada: true };
  if (dec) {
    const p = ps.find(x => x.id === dec);
    if (p) return { p, alias: true };
  }
  const ws = n.split(" "),
    lista = ps.map(p => ({ p, xs: normNombre(p.nombre).split(" ").filter(Boolean) })).filter(x => x.xs.length);
  const exacto = lista.find(
    x => x.xs.join(" ") === n || (x.xs.length === ws.length && contenidoEn(ws, x.xs) && ws.every(w => x.xs.includes(w)))
  );
  if (exacto) return { p: exacto.p };
  const cont = lista.filter(x => contenidoEn(ws, x.xs));
  if (ws.length >= 2 && cont.length === 1) return { p: cont[0].p, auto: true };
  if (ws.length === 1 && cont.length === 1) return { sugerida: cont[0].p };
  if (cont.length > 1) return { sugerida: cont[0].p, varias: cont.length };
  let mejor = null,
    max = 0;
  for (const x of lista) {
    const c = ws.filter(w => x.xs.some(y => palabraIgual(w, y))).length;
    if (c > max) {
      max = c;
      mejor = x.p;
    }
  }
  return max >= 2 ? { sugerida: mejor } : { noEsta: true };
}

// Un día de la copia, interpretado: piezas por fila, conteo por vuelo y cuadrito, y lo que hay que revisar.
// La lectura guardada vale mientras no cambie la copia, el personal, los nombres decididos, las novedades o los tránsitos.
function firmaOper() {
  const o = APP.rec.operacion || {};
  return [
    o.sorteo && o.sorteo.leido,
    o.prog && o.prog.leido,
    personas().length,
    JSON.stringify(aliasBase()).length,
    (APP.rec.novedades || []).length,
    Object.keys(APP.rec.transitos || {}).length,
    APP.rec.mes
  ].join("|");
}

// Bota lo recordado de la operación cuando cambia la copia, el sorteo o el personal.
function cacheVigente() {
  const f = firmaOper();
  if (cacheOper.__firma !== f) cacheOper = { __firma: f };
}

// La hoja de un día de la copia, ya entendida: personas, turnos y vuelos. Se recuerda hasta que algo cambie.
function interpretarDia(d) {
  cacheVigente();
  const k = "d" + d;
  if (cacheOper[k]) return cacheOper[k];
  const op = opRec().sorteo,
    filasOp = op && op.dias && op.dias[d];
  if (!filasOp) return null;
  return (cacheOper[k] = interpretarFilas(d, filasOp));
}

// Interpreta filas leídas "tal cual" (de la copia o de la proyección leída con el mismo escáner, capítulo 36).
function interpretarFilas(d, filasOp) {
  const vs = vuelosDia(d).filter(v => !v.cancelado && !v.excluido);
  const porNum = {};
  vs.forEach(v => {
    if (v.num !== null) (porNum[v.num] ||= []).push(v);
  });
  const conteo = {};
  vs.forEach(v => {
    conteo[v.id] = new Array(SC.NF).fill(0);
  });
  const revisar = [],
    filas = [];
  filasOp.forEach((f, i) => {
    const ant = SC.up(f.consec) === "ANTERIOR";
    const h = SC.leerHorario(f.horario, ant, cfg());
    const rev = [];
    const horTxt = SC.up(f.horario);
    if (f.horario && !h.valido && !h.estado) rev.push(`El horario "${f.horario}" no se entiende.`);
    else if (h.valido && !ant && !/\d\s*A\s*\d/.test(horTxt))
      rev.push(`El horario "${f.horario}" no tiene la A entre las horas.`);
    const per = ant ? { vacio: true } : buscarPersonaOp(f.nombre);
    if (per.sugerida)
      rev.push({
        txt: `"${f.nombre}" no está así en el personal. ¿Es ${per.sugerida.nombre}?${per.varias ? ` (hay ${per.varias} parecidas)` : ""}`,
        escrito: f.nombre,
        pid: per.sugerida.id
      });
    else if (per.noEsta && !per.rechazada)
      rev.push({
        txt: `"${f.nombre}" no está en el personal de ${nombreUnidad(APP.rec.clave)}.`,
        escrito: f.nombre,
        ignorar: true
      });
    const piezas = [],
      fueraV = new Set(),
      raros = new Set(),
      noManning = new Set();
    for (const [sk, txt] of Object.entries(f.celdas)) {
      const s = +sk;
      for (const parte of txt
        .split("//")
        .map(x => x.trim())
        .filter(Boolean)) {
        const U = SC.up(parte),
          ojt = /^OJT\b/.test(U),
          resto = ojt ? U.replace(/^OJT\s*/, "") : U;
        if (!ojt && ETIQUETAS_OP.test(resto) && !SC.numerosCelda(resto).length) {
          piezas.push({ s, txt: parte, tipo: "etiqueta" });
          continue;
        }
        const nums = SC.numerosCelda(resto);
        if (!nums.length) {
          if (!ETIQUETAS_OP.test(resto)) raros.add(parte);
          piezas.push({ s, txt: parte, tipo: "raro" });
          continue;
        }
        for (const n of nums) {
          const v = elegirVuelo(porNum[n], s); // capítulo 39: número y hora (si hay dos con el mismo número)
          if (!v) {
            noManning.add(String(n));
            piezas.push({ s, txt: parte, tipo: "nomanning" });
            continue;
          }
          piezas.push({ s, txt: parte, tipo: ojt ? "ojt" : "vuelo", fid: v.id });
          if (!ojt) conteo[v.id][s]++;
          // 15 min después del final se aceptan
          if (h.valido && !ant && !SC.enTurno(h, s) && !(SC.pasaFinal(h, s) && !f.celdas[s + 1])) fueraV.add(v.codigo);
        }
      }
    }
    noManning.forEach(n => rev.push(`El vuelo "${n}" no está en el manning del día ${+d}.`));
    raros.forEach(t => rev.push(`"${t}" no se reconoce como vuelo ni como función.`));
    fueraV.forEach(c => rev.push(`Tiene el ${c} fuera de su horario (${f.horario}).`));
    const nombreFila = ant
      ? "Fila del día anterior"
      : f.nombre
        ? `Fila ${f.consec || i + 1} (${f.nombre})`
        : `Fila ${f.consec || i + 1}`;
    rev.forEach(t =>
      revisar.push(
        typeof t === "string" ? { fila: i, quien: nombreFila, txt: t } : Object.assign({ fila: i, quien: nombreFila }, t)
      )
    );
    filas.push(Object.assign({}, f, { ant, h, per, piezas, rev: rev.map(t => (typeof t === "string" ? t : t.txt)) }));
  });
  // novedades y tránsitos que la copia de la base todavía no tiene: el vuelo aparece fuera de su ventana actual
  const desfase = [];
  for (const v of vs) {
    const tr = transitoDe(d, v);
    if (!v.cambio && !tr) continue;
    const ventana = new Set();
    SC.piezas(v).forEach(p => p.slots.forEach(s => ventana.add(s)));
    const filasMal = new Set();
    filas.forEach((f, i) =>
      f.piezas.forEach(p => {
        if (p.fid === v.id && !ventana.has(p.s)) filasMal.add(f.consec || String(i + 1));
      })
    );
    if (filasMal.size)
      desfase.push({
        v,
        que: v.cambio
          ? `${v.cambio.tipo === "ATRASO" ? "se atrasó" : "se adelantó"} ${v.cambio.min} min`
          : `tiene tránsito largo (${durTxt(tr.min)})`,
        filas: [...filasMal]
      });
  }
  return { filas, conteo, revisar, desfase };
}

// Días cuya copia es distinta a la proyección (para detectar que la copia se reemplazó).
function diasConCambios() {
  const op = opRec().sorteo;
  if (!op || !op.dias) return [];
  return Object.keys(op.dias).filter(d => {
    const fp = diaDe(d, APP.rec.dias)
      .filas.filter(f => f.horario)
      .map(f => SC.up(f.horario))
      .sort()
      .join("|");
    const fo = op.dias[d]
      .filter(f => f.horario && SC.up(f.consec) !== "ANTERIOR")
      .map(f => SC.up(f.horario))
      .sort()
      .join("|");
    return fp !== fo;
  });
}

// Cómo se encontró a la persona de un nombre escrito (para el recibo de la lectura).
const viaPersona = b =>
  b.p
    ? b.auto || b.alias
      ? "auto"
      : "nombre"
    : b.sugerida
      ? "confirmar"
      : b.rechazada
        ? "rechazada"
        : b.noEsta
          ? "noesta"
          : "vacio";

// Programación de la operación: filas con su persona y lo que hay que revisar en cada celda.
function opProgPersonas() {
  cacheVigente();
  if (cacheOper.prog) return cacheOper.prog;
  const op = opRec().prog;
  if (!op || !op.filas) return null;
  const ps = personas();
  const filas = op.filas.map(f => {
    let per = null,
      via = "";
    if (f.cedula) {
      per = ps.find(p => soloLetras(p.cedula) === soloLetras(f.cedula)) || null;
      if (per) via = "cedula";
    }
    if (!per && f.codigo) {
      per = ps.find(p => String(p.codigo || "").trim() === String(f.codigo).trim()) || null;
      if (per) via = "codigo";
    }
    const b = per ? { p: per } : buscarPersonaOp(f.nombre);
    via ||= viaPersona(b);
    const celdas = {};
    for (const [iso, t] of Object.entries(f.celdas)) {
      const cl = claseProg(t),
        tipo = { descanso: "D", ausencia: "ausencia", curso: "curso", turno: "turno" }[cl] || "texto";
      const rev = malCurso(leerDia(t))
        ? malCurso(leerDia(t))
        : cl === "turno"
          ? /\d\s*A\s*\d/.test(SC.up(t))
            ? ""
            : `"${t}" no tiene la A entre las horas.`
          : tipo === "texto"
            ? `"${t}" no se entiende.`
            : "";
      celdas[iso] = { t, tipo, rev, ti: tipo === "turno" || tipo === "curso" ? leerDia(t).t : null };
    }
    const rev = b.sugerida
      ? `"${f.nombre}" no está así en el personal. ¿Es ${b.sugerida.nombre}?`
      : b.noEsta && !b.rechazada
        ? `"${f.nombre}" no está en el personal.`
        : "";
    return Object.assign({}, f, { p: b.p || null, auto: !!(b.auto || b.alias), sugerida: b.sugerida || null, rev, celdas, via });
  });
  return (cacheOper.prog = { filas, cols: op.cols || [] });
}

/* ---------------- control de lectura (recibo) ---------------- */
// Resume qué se leyó de cada copia y qué no, para confiar en la lectura de un vistazo.
const milesOp = n => Number(n || 0).toLocaleString("es-CO");

// Resumen de cómo se reconoció a las personas de la copia (cédula, código, nombre…).
function conteoVias(vias) {
  const n = { cedula: 0, codigo: 0, nombre: 0, auto: 0, confirmar: 0, noesta: 0, rechazada: 0 };
  vias.forEach(v => {
    if (v in n) n[v]++;
  });
  const t = [
    ["cedula", "por cédula"],
    ["codigo", "por código"],
    ["nombre", "por nombre exacto"],
    ["auto", "por nombre corto (automático)"],
    ["confirmar", "por confirmar"],
    ["noesta", "no están en el personal"],
    ["rechazada", "marcadas como de fuera"]
  ];
  return {
    n,
    txt:
      t
        .filter(([k]) => n[k])
        .map(([k, l]) => `${n[k]} ${l}`)
        .join(" · ") || "no hay personal de la base cargado para reconocerlas"
  };
}

// { nivel: ok | aviso | error, corto, html } de la última lectura de una copia
function reciboLectura(tipo) {
  const o = opRec()[tipo];
  if (!o || !o.leido) return null;
  const K = o.control;
  if (!K)
    return {
      nivel: "aviso",
      corto: "Vuelve a leer la copia",
      html: `<p class="sub">Esta lectura es de una versión anterior de ShiftLink. Clic en "Leer ahora" para ver el control de lectura.</p>`
    };
  const li = [];
  const mes = diasDelMes().length;
  if (tipo === "sorteo") {
    const leidas = Object.keys(o.dias || {}).length;
    li.push(
      `<li class="${leidas === mes ? "ok" : "aviso"}">` +
        `${leidas} de ${mes} hojas de día leídas · ${milesOp(K.filas)} filas · ${milesOp(K.celdas)} cuadritos con texto</li>`
    );
    const nombres = new Map();
    Object.values(o.dias || {}).forEach(fs =>
      fs.forEach(f => {
        if (f.nombre && SC.up(f.consec) !== "ANTERIOR" && SC.up(f.nombre) !== "SIN ASIGNAR")
          nombres.set(normNombre(f.nombre), f.nombre);
      })
    );
    if (nombres.size) {
      const c = conteoVias([...nombres.values()].map(n => viaPersona(buscarPersonaOp(n))));
      li.push(`<li class="${c.n.confirmar || c.n.noesta ? "aviso" : "ok"}">${nombres.size} nombres distintos: ${c.txt}</li>`);
    } else li.push(`<li class="sub">La copia no trae nombres de personas (columna NOMBRE vacía).</li>`);
  } else {
    const X = opProgPersonas(),
      conFecha = diasDelMes().filter(d => (o.colsIdx || {})[`${APP.rec.mes}-${d}`]).length;
    li.push(
      `<li class="${conFecha === mes ? "ok" : "aviso"}">Hoja "${esc(o.hoja || "")}" · ${conFecha} de ${mes} días con fecha · ${milesOp(K.filas)} personas · ${milesOp(K.celdas)} celdas con texto</li>`
    );
    if (X) {
      const c = conteoVias(X.filas.map(f => f.via));
      li.push(`<li class="${c.n.confirmar || c.n.noesta ? "aviso" : "ok"}">Personas encontradas: ${c.txt}</li>`);
    }
  }
  const CM = cruceMes(); // capítulo 39: el horario confirma el nombre
  if (CM)
    li.push(
      `<li class="${CM.distinto || CM.sinFila || CM.repetido || CM.novedad ? "aviso" : "ok"}">` +
        `${esc(resumenCruce(CM))}` +
        `</li>`
    );
  const D = parejasListas(tipo); // capítulo 36: celda por celda contra la proyección
  if (D) li.push(`<li class="ok">Contra la proyección: ${esc(resumenParejas(D.n))}</li>`);
  const linea = e => (e.hoja ? `Hoja ${esc(e.hoja)}: ${esc(e.txt)}` : esc(e.txt.charAt(0).toUpperCase() + e.txt.slice(1)));
  (K.errores || []).forEach(e => li.push(`<li class="error">${linea(e)}</li>`));
  (K.avisos || []).forEach(e => li.push(`<li class="aviso">${linea(e)}</li>`));
  if ((K.ignoradas || []).length)
    li.push(`<li class="sub">No se leyeron: ${K.ignoradas.map(x => `"${esc(x.hoja)}" (${esc(x.motivo)})`).join(", ")}</li>`);
  const nE = (K.errores || []).length,
    nA = (K.avisos || []).length;
  const nivel = nE ? "error" : nA ? "aviso" : "ok";
  const corto = nE
    ? `${nE === 1 ? "1 problema" : `${nE} problemas`} de lectura`
    : nA
      ? `Lectura con ${nA === 1 ? "1 aviso" : `${nA} avisos`}`
      : "Lectura completa";
  return { nivel, corto, html: `<ul class="op-recibo">${li.join("")}</ul>` };
}

// Señal en la barra: verde, amarilla o roja; clic abre las copias con el recibo completo.
function htmlSenalLectura(tipo) {
  const R = reciboLectura(tipo);
  if (!R) return "";
  const ic = { ok: "✓", aviso: "!", error: "✖" }[R.nivel];
  return (
    `<button class="op-ctl ${R.nivel}" data-copias="1" title="Control de lectura de la copia: clic para ver el detalle">` +
    `${ic} ${esc(R.corto)}</button>`
  );
}

/* ---------------- barra de capas y ventana de copias ---------------- */
const REV_HTML = `<span class="op-rev" title="Revisar">!</span>`;

// Proyección | Operación | Comparar, la hora de la última lectura y el botón de las copias.
// Con título, es el encabezado completo de la pantalla en un renglón (capítulo 45): título, capas, copia y acciones.
function htmlBarraOper(tipo, titulo = "", acciones = "", medio = "") {
  const h2 = titulo ? `<h2>${titulo}</h2>` : "";
  if (!APP.rec || APP.ver)
    return (
      (titulo || medio ? `<div class="cab-dia cab-c">${h2}${medio}<span class="der">${acciones}</span></div>` : "") +
      htmlCongelar()
    );
  const capa = (tipo === "prog" ? APP.capaProg : APP.capa) || "proy";
  const o = opRec()[tipo === "prog" ? "prog" : "sorteo"];
  const b = (k, t) =>
    tipo === "prog" && modoBase() !== 1 && k !== "oper"
      ? ""
      : `<button data-capa="${k}" data-capat="${tipo}" class="${capa === k ? "act" : ""}">${t}</button>`;
  const estado = o && o.leido ? `Copia de la base leída a las <b>${horaOp(o.leido)}</b>` : "Enlazar la copia de la base";
  const rep =
    tipo !== "prog" && o && o.alertaReemplazo
      ? `<div class="aviso-tr">` +
        `<b>La copia de la base perdió sus cambios</b> (se leyó a las ${horaOp(o.alertaReemplazo.fecha)} igual a la proyección en todos los días). ¿Se reemplazó el archivo? Revisa la carpeta compartida.</div>`
      : "";
  const cong = APP.rec.congelada
    ? ""
    : `<button class="btn claro" id="bCongelar" title="Cuando copies el libro a la carpeta compartida con la base, congela la proyección: queda fija para comparar.">Congelar proyección</button>`;
  return (
    `<div class="${titulo || medio ? "cab-dia cab-c" : "op-barra"}">${h2}<span class="op-capas">` +
    `${b("proy", "Proyección")}${b("oper", "Operación")}${b("comp", "Comparar")}` +
    `</span>${medio}
    <button type="button" class="copia" data-copias="1" title="Copias de la operación: enlazar, leer y revisar la lectura">` +
    `${estado}</button>` +
    `${htmlSenalLectura(tipo === "prog" ? "prog" : "sorteo")}
    ${o && o.link ? `<a class="btn claro" href="${esc(o.link)}" target="_blank" rel="noopener">Abrir en Excel en línea</a>` : ""}` +
    `<span class="der">${acciones}${cong}</span></div>${rep}${htmlCongelar()}`
  );
}

// Pestañas Proyección, Operación y Comparar, y el botón de las copias.
function bindBarraOper() {
  document.querySelectorAll("[data-capa]").forEach(
    b =>
      (b.onclick = () => {
        if (b.dataset.capat === "prog") APP.capaProg = b.dataset.capa;
        else APP.capa = b.dataset.capa;
        if (b.dataset.capa !== "proy")
          cargarCopias().then(() => {
            for (const t of Object.keys(TIPOS_COPIA)) leerCopia(t, false, true);
          });
        render();
      })
  );
  document.querySelectorAll("[data-copias]").forEach(b => (b.onclick = abrirCopias));
  bindCongelar();
}

// Ventana para enlazar las dos copias: link de OneDrive y el mismo archivo en el PC.
async function abrirCopias() {
  if (!APP.rec) return;
  await cargarCopias();
  const card = t => {
    const o = opRec()[t] || {},
      h = OPER.h[t];
    return (
      `<div class="op-card"><b>${TIPOS_COPIA[t]}` +
      `</b>
      <label class="fila-f" style="flex-direction:column;align-items:stretch">Link de OneDrive (para abrirla en línea)
        <input type="url" data-oplink="${t}" value="${esc(o.link || "")}" placeholder="Pega aquí el link de la copia que edita la base">` +
      `</label>
      <div class="sub">El mismo archivo en tu PC (para leerlo): <b>${h ? esc(h.name) : "sin elegir"}</b></div>
      <div>` +
      `${OPER.sinPermiso[t] ? `<span class="malo">Hay que permitir la lectura (clic en Leer ahora).</span><br>` : ""}${o.leido ? `Leída a las ${horaOp(o.leido)} · ${esc(o.archivo || "")}` : "Todavía no se ha leído."}` +
      `</div>
      ${(R => (R ? `<div class="op-ctl-caja ${R.nivel}"><b>Control de lectura · ${esc(R.corto)}</b>${R.html}</div>` : ""))(reciboLectura(t))}
      <div class="gen-bot">` +
      `<button class="btn claro" data-opelegir="${t}">${h ? "Cambiar archivo" : "Elegir archivo"}</button>
        <button class="btn claro" data-opleer="${t}" ${h ? "" : "disabled"}>Leer ahora</button>
        ${h ? `<button class="btn claro" data-opquitar="${t}">Quitar enlace</button>` : ""}</div></div>`
    );
  };
  const p = dialogo(
    `Copias de la operación · ${esc(nombreUnidad(APP.rec.clave))} · ${esc(nombreMes(APP.rec.mes))}`,
    `<p class="nota">Las copias que la base edita en la carpeta compartida. ShiftLink solo las lee (nunca escribe en ellas) y cada minuto mira si cambiaron. La carpeta compartida tiene que estar sincronizada en tu PC con OneDrive.</p>
     <div class="op-cards">` + `${card("sorteo")}${card("prog")}</div>`,
    [{ t: "Cerrar", prim: true }]
  );
  const cuerpo = $("#dlgCuerpo");
  cuerpo.querySelectorAll("[data-oplink]").forEach(
    i =>
      (i.onchange = () => {
        opRec()[i.dataset.oplink] ||= {};
        opRec()[i.dataset.oplink].link = i.value.trim();
        guardarOper();
      })
  );
  cuerpo.querySelectorAll("[data-opelegir]").forEach(
    b =>
      (b.onclick = async () => {
        const t = b.dataset.opelegir;
        if (!window.showOpenFilePicker) {
          toast("Este navegador no deja enlazar archivos: usa Edge o Chrome.");
          return;
        }
        let h;
        try {
          [h] = await window.showOpenFilePicker({
            id: "copiaBase",
            types: [
              {
                description: "Excel",
                accept: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx", ".xlsm"] }
              }
            ]
          });
        } catch (e) {
          return;
        }
        OPER.h[t] = h;
        await DB.put({ clave: claveCopia(t), h });
        opRec()[t] ||= {};
        delete opRec()[t].mod;
        await leerCopia(t, true, false);
        $("#dlgPie button").click();
        abrirCopias();
      })
  );
  cuerpo.querySelectorAll("[data-opleer]").forEach(
    b =>
      (b.onclick = async () => {
        await leerCopia(b.dataset.opleer, true, false);
        $("#dlgPie button").click();
        abrirCopias();
      })
  );
  cuerpo.querySelectorAll("[data-opquitar]").forEach(
    b =>
      (b.onclick = async () => {
        const t = b.dataset.opquitar;
        OPER.h[t] = null;
        await DB.borrar(claveCopia(t)).catch(() => {});
        $("#dlgPie button").click();
        abrirCopias();
      })
  );
  await p;
  render();
}

/* ---------------- pantallas ---------------- */
// Tablero de la operación con el mismo diseño del sorteo (eje de horas, filas, cuadritos de colores), solo para ver.
function htmlTableroOperacion(d, I) {
  const porId = Object.fromEntries(vuelosDia(d).map(x => [x.id, x]));
  const conNombres = I.filas.some(f => !f.ant && f.nombre); // la copia trae la columna NOMBRE con algo
  const M = ((opRec().sorteo || {}).mapa || {})[d]; // de dónde salió cada cuadrito (hoja, fila, columna)
  const origen = (r, c, extra) =>
    M && r && c ? `\nCopia: hoja ${M.hoja} · fila ${r} · columna ${colLetra(c)}${extra || ""}` : "";
  let eje =
    `<div class="eje"><div class="izq"><span style="width:34px">#</span>` +
    `${conNombres ? `<span style="width:236px">Persona</span>` : ""}<span style="width:72px">Consec.</span>` +
    `<span style="width:44px">Est.</span><span>Horario</span></div>`;
  for (let s = 0; s < SC.NF; s++) eje += `<div class="h num">${SC.hhmm(s * 15)}</div>`;
  eje += `</div>`;
  let filas = "";
  I.filas.forEach((f, r) => {
    const porS = {};
    f.piezas.forEach(p => (porS[p.s] ||= []).push(p));
    let celdas = "",
      prev = null;
    for (let s = 0; s < SC.NF; s++) {
      const ps = porS[s] || [],
        txt = f.celdas[s] || "",
        cls = ["c"];
      let estilo = "",
        datos = "";
      if (f.h.valido && SC.enTurno(f.h, s)) cls.push("t");
      const pv = ps.find(p => p.tipo === "vuelo");
      if (pv) {
        const fl = porId[pv.fid];
        cls.push("b");
        estilo = `background:${colorProyecto(fl.proyecto)}`;
        datos = ` data-fid="${esc(pv.fid)}"`;
        if (APP.marcado === pv.fid) cls.push("marcada");
      } else if (ps.some(p => p.tipo === "ojt")) cls.push("x", "op-ojt");
      else if (ps.some(p => p.tipo === "etiqueta")) cls.push("fj");
      else if (txt) cls.push("x");
      if (
        ps.some(p => p.tipo === "nomanning" || p.tipo === "raro") ||
        (pv && !f.ant && f.h.valido && !SC.enTurno(f.h, s) && !(SC.pasaFinal(f.h, s) && !f.celdas[s + 1]))
      )
        cls.push("err");
      else if (pv && !f.ant && f.h.valido && !SC.enTurno(f.h, s)) cls.push("pasa");
      const etiqueta = txt && txt !== prev ? `<span>${esc(txt)}</span>` : "";
      prev = txt;
      celdas +=
        `<div class="${cls.join(" ")}" data-s="${s}"${datos}${estilo ? ` style="${estilo}"` : ""}${txt ? ` title="${esc(txt + origen(f.r, M && M.cS[s], ` (${SC.hhmm(s * 15)})`))}"` : ""}>` +
        `${etiqueta}</div>`;
    }
    const nom = f.ant ? "" : f.nombre || "";
    const sinA = SC.up(nom) === "SIN ASIGNAR" || (conNombres && !f.ant && !nom && f.horario);
    const revNom = f.per && (f.per.sugerida || f.per.noEsta),
      revHor = f.rev.some(t => t.startsWith("El horario"));
    filas +=
      `<div class="fila ${f.ant ? "anterior" : ""} ${f.rev.length ? "op-con-rev" : ""}" data-r="${r}" data-opfila="${r}">` +
      `<div class="izq">
      <span class="n num">${r + 1}` +
      `</span>
      ${
        conNombres
          ? `<span class="quien ${sinA ? "sin-asig" : ""}" title="${esc((nom || (f.ant ? "Turno del día anterior" : "Sin nombre en la copia")) + (f.per && f.per.p && SC.up(f.per.p.nombre) !== SC.up(nom) ? `\nSe tomó como ${f.per.p.nombre}` : "") + origen(f.r, M && M.cNom))}">` +
            `${revNom ? REV_HTML : ""}${esc(sinA && !nom ? "SIN ASIGNAR" : nom)}</span>`
          : ""
      }
      <select disabled title="Consecutivo (tal cual)">` +
      `<option>${esc(f.consec || "")}</option>` +
      `</select>
      <input class="est" value="" disabled title="Estado">
      <input class="hor ${revHor ? "kerr" : sinA ? "sin-asig" : ""}" value="${esc(f.horario || "")}" disabled title="${esc((f.horario || "") + origen(f.r, M && M.cHor))}">` +
      `${revHor ? REV_HTML : ""}</div>
      <div style="display:flex">${celdas}</div></div>`;
  });
  return `<div class="cab-t">${eje}</div>${filas}`;
}

// Vuelos del día contra lo que cubrió la operación (misma tabla que en la proyección).
function htmlVuelosOperacion(d, I) {
  const filas = vuelosDia(d)
    .filter(x => !x.excluido)
    .sort((a, b) => (a.etd ?? 0) - (b.etd ?? 0))
    .map(x => {
      if (x.cancelado)
        return (
          `<tr class="vuelo v-cancelado" data-fid="${esc(x.id)}"><td class="marca num">${esc(x.codigo)}</td><td>` +
          `${esc(x.proyecto)}</td><td class="num">${esc(x.etdTxt)}</td><td>${esc(x.destino)}</td>` +
          `<td class="marca num">—</td><td class="marca">CANCELADO</td></tr>`
        );
      const need = x.need || [],
        op = I.conteo[x.id] || [],
        req = Math.max(0, ...need);
      const menos = [];
      let a = null;
      for (let s = 0; s <= SC.NF; s++) {
        const f = s < SC.NF && (op[s] || 0) < (need[s] || 0);
        if (f && a === null) a = s;
        if (!f && a !== null) {
          menos.push([a, s - 1]);
          a = null;
        }
      }
      const cob = need.reduce((m, n, s) => (n ? Math.min(m, Math.min(op[s] || 0, n)) : m), req);
      const ok = !menos.length;
      const est = ok
        ? "✓ OK"
        : `✖ Faltan posiciones de ${menos.map(([i, j]) => `${SC.hhmm(i * 15)} a ${SC.hhmm(((j + 1) * 15) % 1440)}`).join(", ")}`;
      return (
        `<tr class="vuelo ${ok ? "" : "mal"}" data-fid="${esc(x.id)}"><td class="marca num">` +
        `${esc(x.codigo)}${
          x.cambio
            ? ` <span class="tag-nov ${x.cambio.tipo === "ATRASO" ? "atraso" : "adelanto"}">` +
              `${x.cambio.tipo} ${x.cambio.min}′</span>`
            : ""
        }` +
        `</td><td>${esc(x.proyecto)}</td><td class="num">${esc(x.etdTxt)}</td><td>${esc(x.destino)}</td>` +
        `<td class="marca num">${req ? `${cob}/${req}` : "—"}</td><td class="marca ${ok ? "est-ok" : ""}">${esc(est)}` +
        `</td></tr>`
      );
    })
    .join("");
  return (
    `<div class="arriba solo"><div class="panel">` +
    `<h3>Vuelos del manning <span>lo que cubrió la operación (sin OJT) · clic en un vuelo para verlo en el sorteo</span>` +
    `</h3>
    <div class="desliza v-dia"><table class="t-vdia"><thead><tr><th>Vuelo</th><th>Proyecto</th><th>ETD</th>` +
    `<th>Destino</th><th>Posiciones</th><th>Validación del vuelo</th></tr></thead><tbody id="tVuelosOp">${filas}` +
    `</tbody></table></div></div></div>`
  );
}

// Burbuja de novedades de la operación: lo que hay que revisar y las novedades que la base aún no aplica.
function htmlBurbujaOper(I) {
  const n = I.revisar.length + I.desfase.length;
  return (
    `<div class="burbujas">` +
    `<button class="burbuja-res ${n ? "" : "ok"}" id="bOpNov" title="Lo que el escáner no entiende y las novedades que la base aún no aplica">` +
    `${n ? `Novedades de la operación · ${n}` : "Operación · todo claro"}</button></div>`
  );
}

// Panel "Revisar" de la Operación del día: lo que no se entendió de la copia.
function htmlPanelOper(I) {
  const rev =
    I.revisar
      .map(
        x =>
          `<div class="pr-item" data-opir="${x.fila}">${REV_HTML}<b>${esc(x.quien)}</b><span>${esc(x.txt)}</span>` +
          `${x.pid ? botonesNombre(x.escrito, x.pid) : x.ignorar ? botonIgnorar(x.escrito) : ""}</div>`
      )
      .join("") || `<div class="pr-vacio">Nada para revisar: todo lo de la copia se entiende.</div>`;
  const des =
    I.desfase
      .map(
        x =>
          `<div class="pr-item" data-opfid="${esc(x.v.id)}"><b>${esc(x.v.codigo)}</b><span>` +
          `${esc(x.que)}: en la copia sigue con el horario anterior en ${x.filas.length === 1 ? "la fila" : "las filas"} ${esc(x.filas.join(", "))}` +
          `</span></div>`
      )
      .join("") || `<div class="pr-vacio">La copia ya tiene todas las novedades y tránsitos de este día.</div>`;
  return (
    `<div class="panel-res" id="panelOper"><div class="pg-cab"><b>Novedades de la operación</b>` +
    `<button class="btn claro" id="bOpNovX" title="Cerrar">×</button></div>
    <div class="pr-cuerpo">
      <h4>Para revisar <small>${I.revisar.length} · lo que el escáner copió pero no entiende</small></h4>${rev}
      <h4>Novedades y tránsitos que la base aún no aplica <small>` +
    `${I.desfase.length} · en Proyección la app mueve los vuelos; aquí solo avisa</small></h4>${des}
      <p class="sub" style="margin:12px 0 0">Clic en una línea para ir a esa fila del sorteo.</p>
    </div></div>`
  );
}

// Aceptar / Rechazar una sugerencia de nombre (se recuerda por base para todos los días y meses).
const botonesNombre = (escrito, pid) =>
  `<span class="op-sino">` +
  `<button class="btn claro mini" data-nomsi="${esc(escrito)}" data-pid="${esc(pid)}">Sí, es</button>` +
  `<button class="btn claro mini" data-nomno="${esc(escrito)}">No</button></span>`;

// Botón para no volver a preguntar por un nombre que no está en el personal.
const botonIgnorar = escrito =>
  `<span class="op-sino">` +
  `<button class="btn claro mini" data-nomno="${esc(escrito)}" title="Por ejemplo, personal de apoyo que no está en la lista. No se vuelve a preguntar.">No preguntar más</button>` +
  `</span>`;

// Botones Sí, No e Ignorar de los nombres por confirmar.
function bindBotonesNombre(raiz) {
  raiz.querySelectorAll("[data-nomsi]").forEach(
    b =>
      (b.onclick = e => {
        e.stopPropagation();
        decidirNombre(b.dataset.nomsi, b.dataset.pid);
      })
  );
  raiz.querySelectorAll("[data-nomno]").forEach(
    b =>
      (b.onclick = e => {
        e.stopPropagation();
        decidirNombre(b.dataset.nomno, null);
      })
  );
}

// Lleva hasta una fila de la Operación y la hace destellar.
function irAFilaOper(r) {
  const f = document.querySelector(`#tablero .fila[data-opfila="${r}"]`);
  if (f) {
    f.scrollIntoView({ block: "center", behavior: "smooth" });
    f.classList.remove("destello");
    void f.offsetWidth;
    f.classList.add("destello");
  }
}

// Pestaña Operación de un día: la copia de la base con el mismo diseño del sorteo, solo para ver.
function renderDiaOperacion(main, d, titulo) {
  const I = interpretarDia(d);
  const cab =
    `${avisoHist()}<div class="cab-dia"><h2>${esc(titulo)}</h2>` +
    `<span class="sub">Operación: espejo de la copia que edita la base (solo lectura)</span></div>` +
    `${htmlBarraOper("dia")}`;
  if (!I) {
    main.innerHTML =
      `${cab}<div class="panel" style="padding:16px"><p>` +
      `${(e => (e ? `<span class="malo">La hoja ${esc(e.hoja)} de la copia no se pudo leer:</span> ${esc(e.txt)}` : opRec().sorteo && opRec().sorteo.leido ? `La copia de la base no tiene la hoja del día ${+d}.` : "Todavía no hay una copia de la base enlazada."))(((opRec().sorteo || {}).control || { errores: [] }).errores.find(x => x.dia === d))}` +
      `</p><button class="btn prim" data-copias="1">Copias de la operación</button></div>`;
    bindBarraOper();
    return;
  }
  main.innerHTML =
    `${cab}
  ${htmlVuelosOperacion(d, I)}
  <div class="tablero-cab"><h3>Sorteo de la operación</h3>` +
    `<span class="ayuda">Tal cual está en la copia de la base. Se cambia en el Excel (botón "Abrir en Excel en línea"). ${REV_HTML} = Revisar · borde punteado = OJT (acompaña, no cuenta).</span>` +
    `</div>
  <div class="tablero ${I.filas.some(f => !f.ant && f.nombre) ? "con-nombres" : ""}" id="tablero">` +
    `${htmlTableroOperacion(d, I)}` +
    `</div>
  ${(J => htmlBurbujaOper(J) + (APP.verOpNov ? htmlPanelOper(J) : ""))(Object.assign({}, I, { revisar: [...I.revisar, ...cruceRevisar(d)] }))}`;
  bindBarraOper();
  $("#bOpNov").onclick = () => {
    APP.verOpNov = !APP.verOpNov;
    render();
  };
  const x = $("#bOpNovX");
  if (x)
    x.onclick = () => {
      APP.verOpNov = false;
      render();
    };
  main.querySelectorAll("[data-opir]").forEach(e => (e.onclick = () => irAFilaOper(e.dataset.opir)));
  bindBotonesNombre(main);
  main.querySelectorAll("[data-opfid]").forEach(
    e =>
      (e.onclick = () => {
        APP.marcado = e.dataset.opfid;
        render();
        setTimeout(() => irAPieza(e.dataset.opfid), 40);
      })
  );
  // clic en un vuelo del tablero: su ficha, con la validación de la operación (solo para ver)
  $("#tablero").addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    const c = e.target.closest(".c.b[data-fid]");
    if (!c) return;
    tarjetaVuelo(d, c.dataset.fid, null, +c.closest(".fila").dataset.r, e.clientX, e.clientY, { oper: I });
  });
  $("#tVuelosOp").onclick = e => {
    const tr = e.target.closest("tr[data-fid]");
    if (!tr) return;
    APP.marcado = APP.marcado === tr.dataset.fid ? null : tr.dataset.fid;
    render();
    if (APP.marcado) setTimeout(() => irAPieza(APP.marcado), 40);
  };
}

// Programación de la operación con el mismo diseño de la programación (tabla de personas por día), solo para ver.
// modo "oper": la copia tal cual · modo "comp": cada celda distinta muestra la proyección tachada y la operación.
function htmlGridProgOper(X, modo) {
  const cols = X.cols.filter(enMes),
    fmt = fechaDM;
  const OP = opRec().prog || {},
    colI = OP.colsIdx || {}; // de dónde salió cada celda (hoja, fila, columna)
  const cab = cols
    .map(
      iso =>
        `<th class="pd" data-iso="${iso}"><span class="dd">${DSEM_L[dowISO(iso)].slice(0, 3)}</span><b>${fmt(iso)}</b>` + `</th>`
    )
    .join("");
  const cuenta = Object.fromEntries(cols.map(iso => [iso, { turno: 0, D: 0, nov: 0 }]));
  const vsS = modo === "comp" ? vuelosSorteoPorPersona() : null; // capítulo 38: vuelos de la persona en el sorteo del día
  const proyX = modo === "comp" ? proyProgPorFila() : null; // capítulo 38: la proyección leída con el mismo escáner, por fila
  const filas = X.filas
    .map((f, i) => {
      const tds = cols
        .map(iso => {
          const c = f.celdas[iso];
          const inf = modo === "comp" && f.p ? infoCelda(f.p.id, iso) : null;
          const tp = proyX ? (proyX[i] ? proyX[i][iso] || "" : "") : inf ? inf.texto || "" : "";
          const cambia = modo === "comp" && (proyX || f.p) && normCelda(tp) !== normCelda(c ? c.t : "");
          if (c) {
            if (c.tipo === "turno" || c.tipo === "curso") cuenta[iso].turno++;
            else if (c.tipo === "D") cuenta[iso].D++;
            else if (c.tipo === "ausencia") cuenta[iso].nov++;
          }
          const tipoCmp = cambia ? claseCambioProg(tp, c ? c.t : "") : "";
          const cls = [
            "pc",
            c ? { turno: "turno tv", D: "D", ausencia: "novedad", curso: "curso", texto: "warn" }[c.tipo] || "" : "vacio",
            c && c.rev ? "warn" : "",
            cambia ? "op-cambia " + tipoCmp : ""
          ].join(" ");
          const V = cambia && vsS ? vsS(llaveProgFila(f), iso) : null;
          const tit =
            modo === "comp"
              ? [
                  cambia ? `Proyección ${tp || "vacío"} → Operación ${c ? c.t : "vacío"}` : c ? c.t : "",
                  c && c.rev ? "Revisar: " + c.rev : "",
                  "Clic para ver el turno y los vuelos"
                ]
                  .filter(Boolean)
                  .join("\n")
              : [
                  c ? c.t : "",
                  c && c.rev ? "Revisar: " + c.rev : "",
                  c && f.r && colI[iso] ? `Copia: hoja ${OP.hoja} · fila ${f.r} · columna ${colLetra(colI[iso])}` : ""
                ]
                  .filter(Boolean)
                  .join("\n");
          const txt = c ? (c.tipo === "turno" ? corto(c.t) : c.t) : "";
          const tpC = tp ? (tiempos(tp) && claseProg(tp) === "turno" ? corto(tp) : tp) : "vacío";
          const contenido = cambia
            ? `<span class="pp">P: ${esc(tpC)}</span><span class="po">O: ${esc(txt || "vacío")}</span>` +
              `${V && V.O && V.O.vuelos.length ? `<span class="pv">✈ ${V.O.vuelos.length} ${V.O.vuelos.length === 1 ? "vuelo" : "vuelos"}</span>` : ""}`
            : esc(txt);
          return `<td class="${cls}" data-iso="${iso}" title="${esc(tit)}">${c && c.rev ? REV_HTML : ""}${contenido}</td>`;
        })
        .join("");
      const p = f.p,
        sub = p
          ? [p.posicion, p.grupo].filter(Boolean).join(" · ")
          : f.sugerida
            ? `¿${f.sugerida.nombre}?`
            : "no está en el personal";
      return (
        `<tr><td class="pn num">${i + 1}</td><td class="pnom"${p ? estiloColorP(p) : ""}>` +
        `${f.rev ? REV_HTML : ""}${esc(f.nombre || "(sin nombre)")}<small>${esc(sub)}</small></td>
      <td class="ptipo">${p ? esc(tiposDe(p).join(", ")) : ""}</td><td class="pcur">` +
        `${p ? esc(cursosDe(p).join(", ")) : ""}</td>${tds}</tr>`
      );
    })
    .join("");
  const fila = (t, k) =>
    `<tr class="cont-p"><td class="pn"></td><td class="pnom" colspan="3">${t}</td>` +
    `${cols.map(iso => `<td class="num">${cuenta[iso][k]}</td>`).join("")}</tr>`;
  return (
    `<div class="grid-p" id="gridP"><table class="prog${modo === "comp" ? " prog-cmp" : ""}"><thead><tr>` +
    `<th class="pn">#</th><th class="pnom">Persona (tal cual)</th><th class="ptipo">Grupo de personal</th>` +
    `<th class="pcur">Cursos</th>${cab}</tr></thead>
    <tbody>${filas}</tbody>
    <tbody class="conts">` +
    `${fila("Personas con turno", "turno")}${fila("Descansando (D)", "D")}${fila("Con novedad", "nov")}</tbody>` +
    `</table></div>`
  );
}

// Programación → Operación: la copia de la programación que hace la base, auditada con las reglas de la ficha de la base
// (capítulo 41): marcas en rojo, resultados por persona, selector de grupo y "Escribir grupos en el Excel de la base".
// En los modos 2 y 3 es la única vista de Programación (no hay proyección).
function renderProgOperacion(main) {
  const B = baseRec(),
    modo = modoBase(B),
    F = fuenteProgOper(),
    D = F && F.D;
  const A = D ? datosAuditoria(B, D) : null;
  const sub =
    modo === 1
      ? "Operación: la copia que edita la base, revisada con las reglas de la ficha. Solo se puede escribir la columna GRUPO."
      : `Modo ${modo} · ${MODOS_AUD[modo]}: la base hace su programación y aquí se audita con las reglas de la ficha de ${B}.`;
  const cab =
    `${avisoHist()}<div class="cab-dia"><h2>Programación de ${esc(nombreMes(APP.rec.mes))}</h2><span class="sub">` +
    `${esc(sub)}</span></div>${htmlBarraOper("prog")}${htmlBorrarProy()}`;
  if (!A) {
    main.innerHTML =
      `${cab}<div class="panel" style="padding:16px">` +
      `<p>Todavía no hay una copia de la programación de la base enlazada.</p>` +
      `<button class="btn prim" data-copias="1">Copias de la operación</button></div>`;
    bindBarraOper();
    bindBorrarProy();
    return;
  }
  const X = F.id === "oper" ? opProgPersonas() : null;
  const OP = opRec().prog || {},
    colI = OP.colsIdx || {};
  const celda = X
    ? (f, iso) => {
        const c = (X.filas[f.idx] || {}).celdas,
          k = c && c[iso];
        return {
          rev: k && k.rev,
          origen: k && f.r && colI[iso] ? `Copia: hoja ${OP.hoja} · fila ${f.r} · columna ${colLetra(colI[iso])}` : ""
        };
      }
    : null;
  main.innerHTML =
    `${cab}<div id="audOp">${htmlCuerpoAud(A, F, { solo: !!APP.audSoloOp, celda })}</div>` + `${X ? htmlBurbujaProgOper(X) : ""}`;
  bindBarraOper();
  bindBorrarProy();
  bindCuerpoAud(
    main,
    A,
    F,
    () => render(),
    v => {
      APP.audSoloOp = v;
    }
  );
  if (X) bindBurbujaProgOper(main);
}

// Celdas con algo en la programación proyectada del mes abierto.
const celdasProy = () =>
  Object.values((APP.rec && APP.rec.prog && APP.rec.prog.celdas) || {}).reduce(
    (n, c) => n + Object.values(c || {}).filter(Boolean).length,
    0
  );

// Modos 2 y 3: la programación proyectada no se usa. Si quedó una de antes, se ofrece borrarla (solo la del mes abierto).
function htmlBorrarProy() {
  if (modoBase() === 1) return "";
  const n = celdasProy();
  if (!n) return "";
  return (
    `<div class="aviso-tr" id="avBorrarProy">` +
    `<b>Esta base está en el modo ${modoBase()}: la programación la hace la base.</b> Quedó una programación proyectada de ${esc(nombreMes(APP.rec.mes))} (${n} celdas) que ya no se usa.
    <button class="btn claro" id="bBorrarProy">Borrar la programación proyectada de ${esc(nombreMes(APP.rec.mes))}` +
    `</button></div>`
  );
}

// Botón para borrar la programación proyectada del mes.
function bindBorrarProy() {
  const b = $("#bBorrarProy");
  if (b) b.onclick = borrarProyMes;
}

// Borra la programación proyectada del mes abierto (no toca el sorteo, el personal ni otros meses).
// Antes: confirmación y respaldo en Excel; además se puede deshacer.
async function borrarProyMes() {
  const n = celdasProy();
  if (!n) return;
  const mes = nombreMes(APP.rec.mes);
  const ok = await dialogo(
    "Borrar la programación proyectada",
    `<p>Se borran las <b>${n} celdas</b> de la programación proyectada de <b>${esc(mes)}` +
      `</b> de ${esc(baseRec())}.</p>
     <p>No se toca el sorteo, el personal, la copia de la operación ni los otros meses.</p>
     <p class="nota">Antes se guarda un respaldo en Excel de esa programación. También se puede deshacer.</p>`,
    [{ t: "Cancelar" }, { t: "Borrar", prim: true }]
  );
  if (ok !== 1) return;
  try {
    const buf = await libroProg();
    const sello = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    await entregar(
      buf,
      `RESPALDO_${sello}_PROGRAMACION_PROYECTADA_${baseRec()}_${APP.rec.mes}.xlsx`,
      `${APP.rec.base}/RESPALDOS`,
      TIPO_XLSX,
      true
    );
  } catch (e) {
    console.error(e);
    if (
      (await dialogo(
        "No se pudo guardar el respaldo",
        `<p>${esc(e.message)}</p><p>¿Borrar de todas formas? Se puede deshacer mientras ShiftLink siga abierto.</p>`,
        [{ t: "Cancelar" }, { t: "Borrar igual", prim: true }]
      )) !== 1
    )
      return;
  }
  APP.undo.push({ prog: clon(APP.rec.prog) });
  if (APP.undo.length > 60) APP.undo.shift();
  APP.rec.prog = { celdas: {} };
  cacheOper = {};
  guardar();
  render();
  toast(`Programación proyectada de ${mes} borrada. Respaldo guardado; también puedes deshacer.`, 8000);
}

// Burbuja de la programación de la operación: nombres por confirmar (Sí / No) y celdas que no se entienden.
function revisarProg(X) {
  const out = [];
  X.filas.forEach((f, i) => {
    if (f.rev)
      out.push({
        fila: i,
        quien: f.nombre,
        txt: f.rev,
        escrito: f.nombre,
        pid: f.sugerida ? f.sugerida.id : "",
        ignorar: !f.sugerida && !f.p
      });
    for (const [iso, c] of Object.entries(f.celdas))
      if (c.rev && enMes(iso)) out.push({ fila: i, quien: `${f.nombre} · ${fechaDM(iso)}`, txt: c.rev, iso });
  });
  return out;
}

// Burbuja "Revisar" de la programación de la operación.
function htmlBurbujaProgOper(X) {
  const R = revisarProg(X),
    n = R.length;
  const items =
    R.map(
      x =>
        `<div class="pr-item" data-opirp="${x.fila}"${x.iso ? ` data-iso="${x.iso}"` : ""}>${REV_HTML}<b>` +
        `${esc(x.quien)}` +
        `</b><span>${esc(x.txt)}</span>` +
        `${x.pid ? botonesNombre(x.escrito, x.pid) : x.ignorar ? botonIgnorar(x.escrito) : ""}</div>`
    ).join("") || `<div class="pr-vacio">Nada para revisar: todo lo de la copia se entiende.</div>`;
  return (
    `<div class="burbujas"><button class="burbuja-res ${n ? "" : "ok"}" id="bOpNovP">` +
    `${n ? `Novedades de la operación · ${n}` : "Operación · todo claro"}</button>` +
    `</div>
    ${
      APP.verOpNov
        ? `<div class="panel-res" id="panelOperP"><div class="pg-cab"><b>Novedades de la operación · programación</b>` +
          `<button class="btn claro" id="bOpNovPX" title="Cerrar">×</button></div>
      <div class="pr-cuerpo"><h4>Para revisar <small>` +
          `${n} · nombres por confirmar y celdas que no se entienden</small></h4>` +
          `${items}
      <p class="sub" style="margin:12px 0 0">"Sí, es" y "No" se recuerdan para los demás días y meses de la base. Clic en una línea para ir a esa persona.</p>` +
          `</div></div>`
        : ""
    }`
  );
}

// Abre y cierra la burbuja, y lleva a la celda de cada aviso.
function bindBurbujaProgOper(main) {
  const b = $("#bOpNovP");
  if (b)
    b.onclick = () => {
      APP.verOpNov = !APP.verOpNov;
      render();
    };
  const x = $("#bOpNovPX");
  if (x)
    x.onclick = () => {
      APP.verOpNov = false;
      render();
    };
  bindBotonesNombre(main);
  main.querySelectorAll("[data-opirp]").forEach(
    e =>
      (e.onclick = () => {
        const busca = () =>
          document.querySelector(`#audTabla tr[data-fila="${e.dataset.opirp}"]`) ||
          document.querySelectorAll("#gridP tbody:first-of-type tr")[+e.dataset.opirp];
        let tr = busca();
        if (!tr && $("#audTabla")) {
          APP.audSoloOp = false;
          AUD.busca = "";
          render();
          tr = busca();
        }
        if (!tr) return;
        const c = e.dataset.iso ? tr.querySelector(`td[data-iso="${e.dataset.iso}"]`) : tr;
        (c || tr).scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
        (c || tr).classList.remove("destello");
        void (c || tr).offsetWidth;
        (c || tr).classList.add("destello");
      })
  );
}
