/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 41 · Auditoría de las programaciones de las bases
   ──────────────────────────────────────────────────────────────────────────
   Cada base trabaja en un modo:
     1 · Completo: se proyectan sorteo y programación y se comparan con la operación (capítulos 33 a 40).
     2 · Sorteo + auditoría de programación: se proyecta el sorteo; la base hace su programación y se audita aparte.
     3 · Solo auditoría de programación: no hay sorteo; solo se audita la programación de la base.
   En los modos 2 y 3 la programación de la base se enlaza (mismo formato de CLO), se lee sin escribir nada y se
   revisa contra las reglas de la ficha de la base. El sorteo no se audita ni se cruza.
   Reglas por grupo de personal (columna GRUPO del Excel; el grupo corregido en la app manda):
     · todos: tope semanal, descanso entre turnos y descanso semanal (D);
     · todos menos percnotas: tope de turnos de 12 h seguidos;
     · vuelo y carga 6x1, supervisores 6x1 editable, percnotas ciclo 4 de trabajo y 2 de descanso.
   Lo único que la app escribe en el Excel de la base es la columna GRUPO, a pedido, con copia de respaldo antes.
   Usa:  leerProgOperacion (33), metricasProg (38), progCfg / AUD_CALC / limitesBase (14), promediosPorGrupo (35),
         titulosExcel / entregar (11), dialogo / toast (4).
   La misma auditoría se muestra en Programación → Operación (modos 1 y 2, sobre la copia de la operación del mes
   abierto: fuenteOperAud) y en Resumen del mes → Personal (modos 2 y 3). En los modos 2 y 3 Programación solo
   tiene la capa Operación.
   Deja: renderAuditoria(), datosAuditoria(B, D), htmlCuerpoAud() / bindCuerpoAud(), libroAuditoria(),
         escribirGruposAud(B, F), fuenteBaseAud() / fuenteOperAud() / fuenteProgOper(), modoBase(), baseRec().
   ══════════════════════════════════════════════════════════════════════════ */

const MODOS_AUD = { 1: "Completo", 2: "Sorteo + auditoría de programación", 3: "Solo auditoría de programación" };

const MODOS_AUD_TXT = {
  1: "Proyecto el sorteo y la programación y comparo con lo que hizo la operación.",
  2: "Proyecto el sorteo. La base hace su programación y yo la audito aparte, sin cruzarla con mi sorteo.",
  3: "No hago sorteo. Solo audito la programación que hace la base."
};

const GRUPOS_AUD = { vuelo: "Agente de vuelo", carga: "Carga", supervisor: "Supervisor", percnota: "Percnota" };
const GRUPO_EXCEL = { vuelo: "AGENTE DE VUELO", carga: "CARGA", supervisor: "SUPERVISOR", percnota: "PERCNOTA" };
const AUD = { base: null, h: {}, datos: {}, leyendo: {}, busca: "", solo: true, ficha: false };
const TIPO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// Si la base nunca se configuró, es el modo 1 (se proyecta todo); "Agregar base" pone el modo que se elija.
const cfgAud = B => ((APP.reglas.aud ||= {})[B] ||= { modo: 1, limites: {}, grupos: {} });
const basesAud = () => Object.keys(APP.reglas.aud || {}).sort();

// Grupo que dice un texto de la columna GRUPO (sin importar mayúsculas, tildes ni espacios): o null si no se entiende.
function grupoDeTexto(t) {
  const u = SC.up(SC.norm(t || ""));
  if (!u) return null;
  if (/PERC/.test(u)) return "percnota";
  if (/SUPERV/.test(u)) return "supervisor";
  if (/CARGA/.test(u)) return "carga";
  if (/VUELO|AGENTE/.test(u)) return "vuelo";
  return null;
}

// Llave de la persona para guardar su grupo de un mes a otro: la cédula o, si no hay, el nombre.
const llaveAud = f =>
  f.cedula && String(f.cedula).replace(/\D/g, "")
    ? "C" + String(f.cedula).replace(/\D/g, "")
    : "N" +
      SC.up(SC.norm(f.nombre || ""))
        .replace(/\s+/g, " ")
        .trim();

/* ---------------- archivos enlazados y lectura ---------------- */
// Recupera de este navegador el archivo enlazado de una base y lo último que se leyó de él.
async function cargarAud(B) {
  if (AUD.h[B] === undefined) {
    try {
      const r = await DB.get(`__aud__${B}`);
      AUD.h[B] = (r && r.h) || null;
    } catch (e) {
      AUD.h[B] = null;
    }
  }
  if (AUD.datos[B] === undefined) {
    try {
      const r = await DB.get(`__auddatos__${B}`);
      AUD.datos[B] = r && r.filas ? r : null;
    } catch (e) {
      AUD.datos[B] = null;
    }
  }
}

// Lee la programación enlazada de la base si cambió (o siempre, con forzar). Solo lee: nunca escribe aquí.
async function leerAud(B, forzar, silencioso) {
  await cargarAud(B);
  const h = AUD.h[B];
  if (!h || AUD.leyendo[B]) return false;
  AUD.leyendo[B] = true;
  try {
    let perm = "granted";
    try {
      perm = await h.queryPermission({ mode: "read" });
    } catch (e) {}
    if (perm !== "granted") {
      if (silencioso) return false;
      try {
        perm = await h.requestPermission({ mode: "read" });
      } catch (e) {
        perm = "denied";
      }
      if (perm !== "granted") {
        toast("Sin permiso para leer la programación de la base.");
        return false;
      }
    }
    const file = await h.getFile(),
      prev = AUD.datos[B];
    if (!forzar && prev && prev.mod === file.lastModified) return false;
    const datos = leerProgOperacion(await leerLibro(file));
    if (!datos) {
      if (!silencioso)
        toast("El archivo no tiene la hoja de la programación (APELLIDOS Y NOMBRE en la fila 2 y fechas en la fila 1).");
      return false;
    }
    AUD.datos[B] = Object.assign(
      { clave: `__auddatos__${B}`, base: B, archivo: file.name, mod: file.lastModified, leido: new Date().toISOString() },
      datos
    );
    await DB.put(AUD.datos[B]);
    const nErr = (datos.control.errores || []).length;
    if (!silencioso)
      toast(
        `Programación de ${B} leída a las ${horaOp(AUD.datos[B].leido)}: ${datos.filas.length} personas.${nErr ? ` Ojo: ${nErr} problema(s) de lectura.` : ""}`
      );
    return true;
  } catch (e) {
    console.error(e);
    if (!silencioso) toast(`No se pudo leer la programación de ${B}: ${e.message}`, 10000);
    return false;
  } finally {
    AUD.leyendo[B] = false;
  }
}

// Deja escoger el Excel de programación de una base y lo enlaza.
async function elegirArchivoAud(B) {
  if (!window.showOpenFilePicker) {
    toast("Este navegador no deja enlazar archivos: usa Edge o Chrome.");
    return;
  }
  let h;
  try {
    [h] = await window.showOpenFilePicker({
      id: "progBase",
      types: [{ description: "Excel", accept: { [TIPO_XLSX]: [".xlsx", ".xlsm"] } }]
    });
  } catch (e) {
    return;
  }
  AUD.h[B] = h;
  await DB.put({ clave: `__aud__${B}`, h });
  await leerAud(B, true, false);
  render();
}

// Quita el enlace de una base y lo leído de su archivo.
async function quitarArchivoAud(B) {
  AUD.h[B] = null;
  AUD.datos[B] = null;
  await DB.borrar(`__aud__${B}`).catch(() => {});
  await DB.borrar(`__auddatos__${B}`).catch(() => {});
  render();
}

/* ---------------- de dónde sale la programación que se audita ---------------- */
// Fuente = la programación leída (D), el archivo de donde sale (h) y cómo volver a leerlo.
//   · "Bases que audito": el archivo enlazado en la ficha de la base.
//   · Programación → Operación (modos 1 y 2): la copia de la operación del mes abierto (capítulo 33).
const fuenteBaseAud = B => ({
  id: "base",
  B,
  get D() {
    return AUD.datos[B];
  },
  get h() {
    return AUD.h[B];
  },
  releer: () => leerAud(B, true, true)
});

const baseRec = () => (APP.rec ? SC.up(APP.rec.base) : "");

// Fuente de Programación → Operación: la copia de la operación del mes abierto; en el modo 2, si no hay copia enlazada,
// el archivo enlazado en "Bases que audito" (es el mismo Excel de la base).
function fuenteProgOper() {
  const F = fuenteOperAud();
  if (!F) return null;
  if (!F.D && modoBase(F.B) === 2 && AUD.datos[F.B] && AUD.datos[F.B].mes === APP.rec.mes) return fuenteBaseAud(F.B);
  return F;
}

// Modo de la base sin darla de alta en la auditoría: si nunca se configuró, es el modo 1 (se proyecta todo).
const modoBase = (B = baseRec()) => +(((APP.reglas.aud || {})[B] || {}).modo || 1);

// La copia de la operación del mes abierto, con el grupo de cada persona, lista para auditar.
function fuenteOperAud() {
  if (!APP.rec) return null;
  return {
    id: "oper",
    B: baseRec(),
    get D() {
      const o = opRec().prog;
      if (!o || !o.filas) return null;
      const X = opProgPersonas(); // la persona del personal de ShiftLink de cada fila (mismo orden)
      const filas = o.filas.map((f, i) => {
        const p = X && X.filas[i] && X.filas[i].p;
        return Object.assign({}, f, { grupoPersonal: p ? grupoCob(p) : "" });
      });
      return {
        filas,
        cols: o.cols || [],
        mes: APP.rec.mes,
        hoja: o.hoja,
        colGrupo: o.colGrupo,
        archivo: o.archivo || "",
        mod: o.mod,
        leido: o.leido,
        control: o.control || {}
      };
    },
    get h() {
      return OPER.h.prog;
    },
    releer: () => leerCopia("prog", true, true)
  };
}

/* ---------------- reglas por persona ---------------- */
// Días de una persona que rompen una regla, con la etiqueta que se muestra en la celda.
function marcasAud(f, pc, isos) {
  const mk = {},
    suaves = new Set(),
    pon = (iso, t) => {
      if (iso && (!mk[iso] || suaves.has(iso))) {
        mk[iso] = t;
        suaves.delete(iso);
      }
    }; // suaves: aviso amarillo
  f.m.cortos.forEach(c => pon(c.iso, `<${pc.descansoMin} h`));
  f.m.dCortos.forEach(c => pon(c.iso, `D <${pc.descansoD} h`));
  f.m.corridos.forEach(c => {
    isos
      .filter(i => i >= c.desde && i <= c.hasta)
      .slice(f.limSeg)
      .forEach((i, n) => {
        if (!n && f.grupo !== "percnota") {
          if (!mk[i]) {
            mk[i] = `${f.limSeg + 1}.º día seguido`;
            suaves.add(i);
          }
        } else pon(i, "días seguidos");
      });
  });
  f.m.mal.forEach(c => pon(c.iso, /cruza/.test(c.txt) ? "curso cruzado" : "más de 12 h"));
  f.suaves = suaves;
  f.m.libresCortos.forEach(c => pon(c.vuelve, "ciclo 4x2"));
  if (f.aplica12) {
    let run = 0;
    isos.forEach(i => {
      if ((f.m.porIso[i] || 0) >= pc.largoHoras) {
        run++;
        if (run > pc.largosMax) pon(i, "12 h seguidos");
      } else run = 0;
    });
  }
  return mk;
}

// Todo lo de la auditoría de una base: personas con su grupo, métricas, semanas, marcas por día y lectura.
// D: la programación leída (por defecto la del archivo enlazado en "Bases que audito"; en Programación → Operación,
// la copia de la operación del mes abierto, fuenteOperAud).
function datosAuditoria(B, D = AUD.datos[B]) {
  if (!D || !D.filas) return null;
  const cfg = cfgAud(B);
  AUD_CALC = B;
  try {
    const pc = progCfg(),
      r1 = redondear1;
    const isos = (D.cols || []).filter(i => i.slice(0, 7) === D.mes),
      sem = periodosTope(isos, pc);
    const filas = D.filas.map((f, idx) => {
      const llave = llaveAud(f),
        delArchivo = grupoDeTexto(f.grupo),
        propio = cfg.grupos[llave] || null;
      // modo 1: el personal de ShiftLink
      const dePersonal = !delArchivo && f.grupoPersonal ? grupoDeTexto(f.grupoPersonal) : null;
      const grupo = propio || delArchivo || dePersonal || "vuelo";
      const x = {
        idx,
        r: f.r,
        llave,
        nombre: f.nombre,
        cedula: f.cedula,
        textoGrupo: f.grupo || "",
        delArchivo,
        dePersonal,
        grupo,
        sinGrupo: !propio && !delArchivo && !dePersonal,
        corregido: !!propio && propio !== delArchivo,
        celdas: f.celdas || {}
      };
      x.limSeg = limiteSeguidos(grupo);
      x.m = metricasProg(x.celdas, isos, optsMetricas(grupo));
      x.semanas = sem.map(s => ({
        ini: s.ini,
        mes: s.mes,
        tope: s.tope,
        h: s.dias.reduce((n, i) => n + (x.m.porIso[i] || 0), 0)
      }));
      x.sobre = x.semanas.filter(s => s.h > s.tope + 1e-6);
      x.sobreH = x.sobre.reduce((n, s) => n + s.h - s.tope, 0);
      x.promS = promSemana(
        x.semanas.reduce((n, s) => n + s.h, 0),
        isos.length
      ); // horas por semana, en promedio
      x.aplica12 = grupo !== "percnota";
      x.pasa12 = x.aplica12 && x.m.max12 > pc.largosMax;
      x.maxCorr = x.m.corridos.length ? Math.max(...x.m.corridos.map(c => c.dias)) : x.m.maxSeg;
      x.minDesc = x.m.cortos.length ? Math.min(...x.m.cortos.map(c => c.horas)) : null;
      x.marcas = marcasAud(x, pc, isos);
      return x;
    });
    const prom = promediosPorGrupo(
      filas.filter(f => f.m.turnos),
      { h: f => horasDisponible(f.m.horas, f.m.aus, isos.length) }
    );
    filas.forEach(f => {
      const p = prom[f.grupo];
      // sin contar vacaciones ni otras ausencias
      f.difH = p && p.h ? (horasDisponible(f.m.horas, f.m.aus, isos.length) - p.h) / p.h : 0;
      f.equidad = !f.m.turnos ? "Sin turnos" : f.difH > EQUIDAD_TOL ? "De más" : f.difH < -EQUIDAD_TOL ? "De menos" : "Parejo";
      const rojo = [],
        amar = [];
      if (f.sobre.length)
        rojo.push(
          !pc.porSemana
            ? sobreTxt(pc, f.sobreH, 1, f.promS)
            : `+${r1(f.sobreH)} h sobre el tope de ${pc.topeSemana} h (${f.sobre.length} ${f.sobre.length === 1 ? "semana" : "semanas"})`
        );
      if (f.m.cortos.length)
        rojo.push(
          `${f.m.cortos.length} de ${f.m.entre} descansos entre turnos de menos de ${pc.descansoMin} h (mín. ${r1(f.minDesc)} h)`
        );
      if (f.m.dCortos.length)
        rojo.push(`${f.m.dCortos.length} de ${f.m.dTot} descansos semanales (D) de menos de ${pc.descansoD} h`);
      if (f.m.corridosRojo.length) rojo.push(`${f.maxCorr} días seguidos de trabajo (máximo ${f.limSeg})`);
      else if (f.m.corridos.length) amar.push(`${f.maxCorr} días seguidos de trabajo (descanso corrido un día)`);
      if (f.m.mal.length)
        rojo.push(
          `${f.m.mal.length} ${f.m.mal.length === 1 ? "día" : "días"} con el curso mal programado (cruzado o más de 12 h)`
        );
      if (f.m.libresCortos.length)
        rojo.push(
          `${f.m.libresCortos.length === 1 ? "1 vez" : `${f.m.libresCortos.length} veces`} con menos de 2 días libres entre bloques (ciclo 4x2)`
        );
      if (f.pasa12) rojo.push(`${f.m.max12} turnos de ${pc.largoHoras} h seguidos (máximo ${pc.largosMax})`);
      if (f.equidad === "De más" || f.equidad === "De menos") amar.push(`${pctSigno(f.difH)} de horas frente a su grupo`);
      if (f.sinGrupo) amar.push("sin grupo: se auditó como agente de vuelo");
      f.rojo = rojo;
      f.amar = amar;
    });
    return { B, D, pc, isos, sem, filas, prom, cfg };
  } finally {
    AUD_CALC = null;
  }
}

// Grupos corregidos en la app que todavía no están escritos en la columna GRUPO del Excel de la base.
const pendientesAud = A => A.filas.filter(f => A.cfg.grupos[f.llave] && grupoDeTexto(f.textoGrupo) !== A.cfg.grupos[f.llave]);

// Resumen de hallazgos de una base (panel de bases y estado).
function resumenAud(A) {
  const F = A.filas,
    n = k => F.filter(k).length;
  const r = {
    sobre: n(f => f.sobre.length),
    cortos: F.reduce((s, f) => s + f.m.cortos.length, 0),
    dCortos: F.reduce((s, f) => s + f.m.dCortos.length, 0),
    corridos: n(f => f.m.corridosRojo.length),
    mal: n(f => f.m.mal.length),
    d12: n(f => f.pasa12),
    ciclo: n(f => f.m.libresCortos.length),
    equidad: n(f => f.equidad === "De más" || f.equidad === "De menos"),
    sinGrupo: n(f => f.sinGrupo)
  };
  r.rojo = n(f => f.rojo.length);
  r.amar = n(f => !f.rojo.length && f.amar.length);
  return r;
}

// Hallazgos de una base en una línea.
const txtResumenAud = r =>
  [
    r.sobre && `${r.sobre} sobre el tope`,
    r.cortos && `${r.cortos} descansos entre turnos cortos`,
    r.dCortos && `${r.dCortos} D cortos`,
    r.corridos && `${r.corridos} con días seguidos de más`,
    r.mal && `${r.mal} con cursos mal programados`,
    r.d12 && `${r.d12} con turnos de 12 h seguidos de más`,
    r.ciclo && `${r.ciclo} percnotas fuera del ciclo 4x2`,
    r.equidad && `${r.equidad} fuera de ±15 % de su grupo`,
    r.sinGrupo && `${r.sinGrupo} sin grupo`
  ]
    .filter(Boolean)
    .join(" · ") || "Sin hallazgos";

/* ---------------- escribir la columna GRUPO en el Excel de la base ---------------- */
// Solo cambia las celdas GRUPO de las personas corregidas. Antes: comprueba que el archivo no haya cambiado desde
// la última lectura y guarda una copia de respaldo del original (carpeta de trabajo o descarga).
async function escribirGruposAud(B, F = fuenteBaseAud(B)) {
  if (F.D && F.D.colGrupo === undefined) await F.releer(); // copia leída con una versión anterior: no sabía dónde está GRUPO
  const A = datosAuditoria(B, F.D),
    h = F.h;
  if (!A || !h) {
    if (A && !h) toast("No hay archivo enlazado en este computador para escribir los grupos.");
    return;
  }
  const D = A.D,
    pend = pendientesAud(A);
  if (!pend.length) {
    toast("No hay grupos corregidos por escribir.");
    return;
  }
  if (!D.colGrupo) {
    toast(
      "El Excel de la base no tiene la columna GRUPO en la fila 2: no hay dónde escribir. Los grupos siguen guardados en ShiftLink."
    );
    return;
  }
  if (/\.xlsm$/i.test(D.archivo)) {
    toast(
      "El archivo de la base tiene macros (.xlsm): ShiftLink no escribe en él para no dañarlas. Los grupos siguen guardados en ShiftLink."
    );
    return;
  }
  const lista = pend
    .map(f => `<li>${esc(f.nombre)}: ${esc(f.textoGrupo || "vacío")} → <b>${esc(GRUPO_EXCEL[A.cfg.grupos[f.llave]])}</b></li>`)
    .join("");
  const ok = await dialogo(
    "Escribir grupos en el Excel de la base",
    `<p>Se escribirá la columna GRUPO de <b>${pend.length} ${pend.length === 1 ? "persona" : "personas"}</b> en <b>` +
      `${esc(D.archivo)}</b>. No se toca nada más.</p>
     <ul class="aud-lista">${lista}` +
      `</ul>
     <p class="nota">Antes se guarda una copia de respaldo del archivo original. Si alguien de la base lo tiene abierto, es mejor esperar a que lo cierre.</p>`,
    [{ t: "Cancelar" }, { t: "Escribir", prim: true }]
  );
  if (ok !== 1) return;
  try {
    let perm = "denied";
    try {
      perm = await h.queryPermission({ mode: "readwrite" });
    } catch (e) {}
    if (perm !== "granted") {
      try {
        perm = await h.requestPermission({ mode: "readwrite" });
      } catch (e) {
        perm = "denied";
      }
    }
    if (perm !== "granted") {
      toast("Sin permiso para escribir en el Excel de la base.");
      return;
    }
    const file = await h.getFile();
    if (file.lastModified !== D.mod) {
      await F.releer();
      render();
      toast("El Excel de la base cambió desde la última lectura: se volvió a leer. Revisa los grupos y vuelve a escribir.", 9000);
      return;
    }
    const buf = await file.arrayBuffer();
    const sello = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    const donde = await entregar(buf, `RESPALDO_${sello}_${file.name}`, `${B}/AUDITORIA/RESPALDOS`, TIPO_XLSX, true);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.getWorksheet(D.hoja);
    if (!ws) {
      toast(`No se encontró la hoja "${D.hoja}" en el archivo.`);
      return;
    }
    for (const f of pend) {
      const c = ws.getRow(f.r).getCell(D.colGrupo);
      c.value = GRUPO_EXCEL[A.cfg.grupos[f.llave]];
    }
    const out = await wb.xlsx.writeBuffer();
    const w = await h.createWritable();
    await w.write(out);
    await w.close();
    await F.releer();
    render();
    toast(
      `Listo: ${pend.length} ${pend.length === 1 ? "grupo escrito" : "grupos escritos"} en ${D.archivo}. Respaldo ${donde === "carpeta" ? `en la carpeta ${B}/AUDITORIA/RESPALDOS` : "descargado"}.`,
      9000
    );
  } catch (e) {
    console.error(e);
    toast(
      `No se pudo escribir en el Excel de la base: ${e.message}. El archivo original no se tocó si el error fue antes de guardar.`,
      12000
    );
  }
}

/* ---------------- Excel de la auditoría (formato de la comparación de CLO, sin proyección) ---------------- */
// Libro de Excel de la auditoría de una base, o null si no hay nada leído.
async function libroAuditoria(B, D = AUD.datos[B]) {
  const A = datosAuditoria(B, D);
  if (!A) return null;
  const wb = new ExcelJS.Workbook();
  hojaAuditoria(wb, A);
  return wb.xlsx.writeBuffer();
}

// Títulos: la persona, los días y los resultados.
function encabezadoAuditoria(isos, ws, RES, c0, ultima) {
  const tit = ["#", "Persona", "Cédula", "Grupo", ...isos.map(i => `${DSEM_L[dowISO(i)].slice(0, 3)}\n${fechaDM(i)}`), ...RES];
  const r3 = ws.getRow(3);
  tit.forEach((t, j) => {
    const c = r3.getCell(j + 1);
    c.value = t;
    c.fill = relleno(j + 1 >= c0 ? C.azul : C.marino);
    c.font = { bold: true, color: { argb: C.blanco } };
    c.border = borde;
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
  r3.height = 60;
  [5, 34, 14, 18].forEach((w, j) => {
    ws.getColumn(j + 1).width = w;
  });
  isos.forEach((_, j) => {
    ws.getColumn(5 + j).width = 13;
  });
  RES.forEach((_, j) => {
    ws.getColumn(c0 + j).width = 12;
  });
  ws.getColumn(ultima).width = 64;
  ws.views = [{ state: "frozen", xSplit: 4, ySplit: 3 }];
}

// Resultados de una persona, en rojo los que rompen una regla, y su lectura al final.
function resultadosAuditoria({ pc, r1, c0, ultima, ROJO, AMAR, f, row }) {
  const v = [
    r1(f.m.horas),
    pc.porSemana ? `${f.sobre.length} de ${f.semanas.length}` : r1(f.promS),
    r1(f.sobreH),
    f.m.turnos,
    f.m.t12,
    f.aplica12 ? f.m.max12 : "No aplica",
    `${f.m.cortos.length} de ${f.m.entre}`,
    f.minDesc === null ? "" : f.minDesc,
    `${f.m.dCortos.length} de ${f.m.dTot}`,
    `${f.maxCorr} (límite ${f.limSeg})`,
    f.grupo === "percnota"
      ? f.m.libresCortos.length
        ? `${f.m.libresCortos.length} con menos de 2 libres`
        : "Bien"
      : "No aplica",
    f.m.turnos ? pctSigno(f.difH) : "",
    f.equidad,
    f.rojo.concat(f.amar).join(" · ") || (f.m.turnos ? "Sin hallazgos" : "Sin turnos en el mes")
  ];
  const rojoEn = new Set(
    [
      f.sobre.length && 1,
      f.sobre.length && 2,
      f.pasa12 && 5,
      f.m.cortos.length && 6,
      f.m.cortos.length && 7,
      f.m.dCortos.length && 8,
      f.m.corridosRojo.length && 9,
      f.m.libresCortos.length && 10
    ].filter(Boolean)
  );
  const amarEn = new Set(f.equidad === "De más" || f.equidad === "De menos" ? [11, 12] : []);
  v.forEach((x, j) => {
    const c = row.getCell(c0 + j);
    c.value = x;
    c.border = borde;
    c.alignment = { horizontal: j === v.length - 1 ? "left" : "center", vertical: "middle", wrapText: true };
    const est = rojoEn.has(j) ? ROJO : amarEn.has(j) ? AMAR : null;
    if (est) {
      c.fill = relleno(est.fill);
      c.font = { bold: true, color: { argb: est.font } };
    }
  });
  const lec = row.getCell(ultima);
  if (f.rojo.length) {
    lec.fill = relleno(ROJO.fill);
    lec.font = { color: { argb: ROJO.font } };
  } else if (f.amar.length) {
    lec.fill = relleno(AMAR.fill);
    lec.font = { color: { argb: AMAR.font } };
  }
}

// Notas de Excel con las fechas de cada problema.
function notasAuditoria(r1, c0, f, row) {
  // las fechas, en notas
  const nota = (j, l) => {
    if (l.length) row.getCell(c0 + j).note = l.join("\n");
  };
  nota(
    1,
    f.sobre.map(s => periodoTxt(s, s.h))
  );
  nota(
    6,
    f.m.cortos.map(c => `${fechaDM(c.iso)}: salió ${c.sale}, entró ${c.entra} → ${c.horas} h`)
  );
  nota(
    8,
    f.m.dCortos.map(c => `D del ${fechaDM(c.iso)}: salió ${c.sale}, entró ${c.entra} → ${c.horas} h`)
  );
  nota(
    9,
    f.m.corridos.map(c => `Del ${fechaDM(c.desde)} al ${fechaDM(c.hasta)}: ${c.dias} días seguidos`)
  );
  nota(
    10,
    f.m.libresCortos.map(c => `Desde el ${fechaDM(c.desde)}: ${c.dias} día(s) libre(s) y vuelve el ${fechaDM(c.vuelve)}`)
  );
}

// Fila TOTAL BASE.
function totalesAuditoria(A, filas, r1, ws, c0, ultima) {
  const R = resumenAud(A),
    rt = ws.getRow(4 + filas.length);
  rt.getCell(2).value = `TOTAL BASE (${filas.length} ${filas.length === 1 ? "persona" : "personas"})`;
  const tv = [
    r1(filas.reduce((n, f) => n + f.m.horas, 0)),
    `${R.sobre} personas`,
    r1(filas.reduce((n, f) => n + f.sobreH, 0)),
    filas.reduce((n, f) => n + f.m.turnos, 0),
    filas.reduce((n, f) => n + f.m.t12, 0),
    `${R.d12} personas`,
    `${R.cortos} de ${filas.reduce((n, f) => n + f.m.entre, 0)}`,
    "",
    `${R.dCortos} de ${filas.reduce((n, f) => n + f.m.dTot, 0)}`,
    `${R.corridos} personas`,
    `${R.ciclo} percnotas`,
    "",
    `${R.equidad} fuera de ±15 %`,
    `${R.rojo} ${R.rojo === 1 ? "persona rompe" : "personas rompen"} reglas · ${R.amar} para vigilar`
  ];
  tv.forEach((x, j) => {
    rt.getCell(c0 + j).value = x;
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

// Hoja de la auditoría: la programación con lo que rompe una regla en color y las cuentas de cada persona al final.
function hojaAuditoria(wb, A) {
  const { pc, isos, filas, D } = A,
    r1 = redondear1;
  const ws = wb.addWorksheet("AUDITORÍA PROGRAMACIÓN");
  const RES = [
    "Horas del mes",
    pc.porSemana ? `Semanas sobre ${pc.topeSemana} h` : `Promedio por semana (máx. ${pc.topeSemana} h)`,
    "Horas sobre el tope",
    "Turnos",
    `Turnos de ${pc.largoHoras} h`,
    `Máx. ${pc.largoHoras} h seguidos (límite ${pc.largosMax}, no percnotas)`,
    `Entre turnos de menos de ${pc.descansoMin} h`,
    "Menor descanso entre turnos (h)",
    `Descansos (D) de menos de ${pc.descansoD} h`,
    "Días seguidos máx. (límite del grupo)",
    "Ciclo 4x2 (percnotas)",
    "Horas frente a su grupo",
    "Resultado",
    "Qué encontró"
  ];
  const c0 = 5 + isos.length,
    ultima = c0 + RES.length - 1;
  ws.getRow(1).getCell(1).value =
    `AUDITORÍA DE LA PROGRAMACIÓN · ${A.B} · ${nombreMes(D.mes).toUpperCase()} · ${MODOS_AUD[A.cfg.modo] || ""}`;
  ws.getRow(1).getCell(1).font = { bold: true, size: 13, color: { argb: C.marino } };
  ws.getRow(2).getCell(1).value =
    `Auditado con: ${pc.porSemana ? `tope ${pc.topeSemana} h semanales` : topeTxt(pc)} · ${pc.descansoMin} h entre turnos · D de ${pc.descansoD} h · máx. ${pc.largosMax} turnos de ${pc.largoHoras} h seguidos (todos menos percnotas) · vuelo y carga 6x1 · supervisores ${pc.supDias}x1 · percnotas 4x2. Archivo: ${D.archivo}, leído ${new Date(D.leido).toLocaleString("es-CO")}.`;
  ws.getRow(2).getCell(1).font = { italic: true, color: { argb: "FF444444" } };
  encabezadoAuditoria(isos, ws, RES, c0, ultima);
  const ROJO = { fill: "FFF8D7DA", font: "FF9C0006" },
    AMAR = { fill: "FFFFEB9C", font: "FF7F6000" };
  filas.forEach((f, i) => {
    const row = ws.getRow(4 + i);
    row.getCell(1).value = i + 1;
    row.getCell(2).value = f.nombre;
    row.getCell(3).value = f.cedula || "";
    row.getCell(4).value = GRUPOS_AUD[f.grupo] + (f.sinGrupo ? " (sin grupo)" : f.corregido ? " (corregido)" : "");
    if (f.sinGrupo) {
      row.getCell(4).fill = relleno(AMAR.fill);
      row.getCell(4).font = { color: { argb: AMAR.font } };
    }
    isos.forEach((iso, j) => {
      const t = f.celdas[iso] || "",
        c = row.getCell(5 + j),
        mk = f.marcas[iso],
        cl = claseProg(t);
      c.value = mk
        ? {
            richText: [
              { text: (t || "—") + "\n", font: { bold: true } },
              { text: mk, font: { size: 8, color: { argb: f.suaves.has(iso) ? AMAR.font : ROJO.font } } }
            ]
          }
        : t;
      c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      c.border = borde;
      if (mk) c.fill = relleno(f.suaves.has(iso) ? AMAR.fill : ROJO.fill);
      else if (cl === "descanso") {
        c.fill = relleno("FFEAF4E0");
        c.font = { bold: true, color: { argb: "FF375623" } };
      } else if (cl === "ausencia") c.fill = relleno("FFFCE4E4");
    });
    resultadosAuditoria({ pc, r1, c0, ultima, ROJO, AMAR, f, row });
    notasAuditoria(r1, c0, f, row);
    row.height = 32;
    [1, 2, 3, 4].forEach(c => {
      const cl = row.getCell(c);
      cl.border = borde;
      cl.alignment = { vertical: "middle", wrapText: true, horizontal: c === 1 ? "center" : "left" };
    });
  });
  totalesAuditoria(A, filas, r1, ws, c0, ultima);
  return ws;
}

// Guarda o descarga el Excel de la auditoría.
async function descargarAuditoria(B, D = AUD.datos[B]) {
  const buf = await libroAuditoria(B, D);
  if (!buf) {
    toast(`${B}: no hay programación leída para auditar.`);
    return;
  }
  await entregar(
    buf,
    `AUDITORIA_PROGRAMACION_${B}_${String(nombreMes(D.mes)).toUpperCase().replace(/\s+/g, "_")}.xlsx`,
    `${B}/AUDITORIA`,
    TIPO_XLSX
  );
}

/* ---------------- cuerpo de la auditoría (Bases que audito y Programación → Operación) ---------------- */
// A: datosAuditoria · F: la fuente (archivo de la base o copia de la operación).
// opt.dias = false quita las columnas de días (Resumen del mes) · opt.solo: estado del filtro "solo con hallazgos".
function htmlCuerpoAud(A, F, opt = {}) {
  const D = A.D,
    pc = A.pc,
    dias = opt.dias !== false,
    solo = opt.solo !== undefined ? opt.solo : AUD.solo;
  const R = resumenAud(A),
    K = D.control || {},
    pend = pendientesAud(A),
    deOper = F.id === "oper";
  const q = SC.up(SC.norm(AUD.busca || ""))
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const vis = A.filas.filter(
    f =>
      (!solo || f.rojo.length || f.amar.length) &&
      (!q ||
        SC.up(f.nombre)
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .includes(q))
  );
  const chips = [
    [
      R.sobre,
      pc.porSemana
        ? `personas sobre el tope de ${pc.topeSemana} h`
        : `personas con promedio de más de ${pc.topeSemana} h por semana`,
      "rojo"
    ],
    [R.cortos, `descansos de menos de ${pc.descansoMin} h entre turnos`, "rojo"],
    [R.dCortos, `D de menos de ${pc.descansoD} h`, "rojo"],
    [R.corridos, "personas con días seguidos de más", "rojo"],
    [R.mal, "personas con el curso cruzado o más de 12 h en el día", "rojo"],
    [R.d12, `personas con más de ${pc.largosMax} turnos de ${pc.largoHoras} h seguidos`, "rojo"],
    [R.ciclo, "percnotas fuera del ciclo 4x2", "rojo"],
    [R.equidad, "personas fuera de ±15 % de horas de su grupo", "amar"],
    [R.sinGrupo, "personas sin grupo", "amar"]
  ];
  const opts = f =>
    Object.entries(GRUPOS_AUD)
      .map(([k, t]) => `<option value="${k}" ${f.grupo === k ? "selected" : ""}>${t}</option>`)
      .join("");
  const origen = f =>
    f.corregido
      ? `<small class="aud-azul">Corregido · el Excel dice ${esc(f.textoGrupo || "vacío")}</small>`
      : f.sinGrupo
        ? `<small class="aud-amar"><b>Sin grupo · revisar</b></small>`
        : f.dePersonal
          ? `<small>Del personal de ShiftLink · el Excel está vacío</small>`
          : `<small>Del Excel de la base</small>`;
  // opt.celda(f, iso) → { rev, origen }: lo que hay que revisar en la celda y de dónde salió (copia de la operación)
  const cel = (f, iso) => {
    const t = f.celdas[iso] || "",
      mk = f.marcas[iso],
      cl = claseProg(t),
      x = opt.celda ? opt.celda(f, iso) || {} : {};
    const tit = [t, mk ? "Regla: " + mk : "", x.rev ? "Revisar: " + x.rev : "", x.origen || ""].filter(Boolean).join("\n");
    const ti = tit ? ` title="${esc(tit)}"` : "",
      rv = x.rev ? REV_HTML : "";
    if (mk)
      return (
        `<td class="aud-mk${f.suaves.has(iso) ? " suave" : ""}" data-iso="${iso}"${ti}>${rv}<span>${esc(t || "—")}` +
        `</span><small>${esc(mk)}</small></td>`
      );
    return (
      `<td class="${cl === "descanso" ? "aud-D" : cl === "ausencia" ? "aud-aus" : ""}${x.rev ? " warn" : ""}" data-iso="${iso}"${ti}>` +
      `${rv}${esc(t)}</td>`
    );
  };
  const rc = (v, est, prim) => `<td class="aud-r ${est || ""} ${prim ? "aud-sep" : ""}">${esc(String(v))}</td>`;
  const filasHtml = vis
    .map(
      f =>
        `<tr data-fila="${f.idx}"><td class="aud-n">${f.idx + 1}</td><th scope="row" class="aud-per">${esc(f.nombre)}` +
        `</th>
    <td class="aud-g ${f.corregido ? "corr" : f.sinGrupo ? "sin" : ""}">` +
        `<select data-audgrupo="${esc(f.llave)}" aria-label="Grupo de ${esc(f.nombre)}">` +
        `${f.sinGrupo ? `<option value="" selected>Sin grupo</option>` : ""}${opts(f)}</select>${origen(f)}` +
        `</td>
    ${dias ? A.isos.map(i => cel(f, i)).join("") : ""}
    ${rc(redondear1(f.m.horas), "", true)}${rc(A.pc.porSemana ? `${f.sobre.length} de ${f.semanas.length}` : redondear1(f.promS), f.sobre.length ? "rojo" : "")}${rc(f.aplica12 ? f.m.max12 : "No aplica", f.pasa12 ? "rojo" : "")}
    ${rc(`${f.m.cortos.length} de ${f.m.entre}`, f.m.cortos.length ? "rojo" : "")}${rc(`${f.m.dCortos.length} de ${f.m.dTot}`, f.m.dCortos.length ? "rojo" : "")}
    ${rc(`${f.maxCorr} / ${f.limSeg}`, f.m.corridosRojo.length ? "rojo" : f.m.corridos.length ? "amar" : "")}${rc(f.grupo === "percnota" ? (f.m.libresCortos.length ? `${f.m.libresCortos.length} corto(s)` : "Bien") : "—", f.m.libresCortos.length ? "rojo" : "")}
    ${rc(f.m.turnos ? pctSigno(f.difH) : "—", f.equidad === "De más" || f.equidad === "De menos" ? "amar" : "")}
    <td class="aud-lec aud-sep ${f.rojo.length ? "aud-rojo" : f.amar.length ? "aud-amar" : "aud-verde"}">` +
        `${esc(f.rojo.concat(f.amar).join(" · ") || (f.m.turnos ? "Sin hallazgos" : "Sin turnos en el mes"))}</td></tr>`
    )
    .join("");
  const nCols = 12 + (dias ? A.isos.length : 0);
  return (
    `<div class="aud-recibo"><span class="aud-punto ${(K.errores || []).length ? "rojo" : "verde"}"></span><span>` +
    `<b>` +
    `${deOper ? "Copia de la programación de la operación" : "Programación de la base leída"}` +
    `</b> · ${esc(D.archivo)} · ${D.leido ? horaOp(D.leido) : "—"} · ${D.filas.length} personas · ${A.isos.length} días de ${esc(nombreMes(D.mes))}${(K.errores || []).length ? ` · <b class="aud-rojo">${K.errores.length} problema(s) de lectura</b>` : " · sin errores de lectura"}` +
    `</span>
      <span class="nota">Con las reglas de la ficha de ${esc(A.B)} · no se cruza con el sorteo</span>` +
    `<span class="aud-acc"><button class="btn claro" id="audLeer2">Leer ahora</button>` +
    `<button class="btn prim" id="audExcel">Descargar auditoría (Excel)</button></span>` +
    `</div>
    ${
      (K.errores || []).length || (K.avisos || []).length
        ? `<details class="aud-avisos">` +
          `<summary>Control de lectura: ${(K.errores || []).length} problema(s), ${(K.avisos || []).length} aviso(s)</summary>` +
          `<ul>${(K.errores || []).map(e => `<li class="aud-rojo">${esc(e.txt)}</li>`).join("")}${(K.avisos || []).map(e => `<li>${esc(e.txt)}</li>`).join("")}` +
          `</ul></details>`
        : ""
    }
    ${
      pend.length || R.sinGrupo
        ? `<div class="aud-grupos"><span>` +
          `${
            pend.length
              ? `<b>${pend.length} ${pend.length === 1 ? "grupo corregido" : "grupos corregidos"}` +
                `</b> que aún no ${pend.length === 1 ? "está" : "están"} en el Excel de la base`
              : ""
          }${pend.length && R.sinGrupo ? " · " : ""}${R.sinGrupo ? `<b>${R.sinGrupo} sin grupo</b> (auditadas como agente de vuelo)` : ""}` +
          `</span>
      <small>Solo se escribe la columna GRUPO de las personas corregidas. Antes se guarda una copia de respaldo del archivo.</small>` +
          `${pend.length ? `<button class="btn claro" id="audEscribir">Escribir grupos en el Excel de la base</button>` : ""}` +
          `</div>`
        : ""
    }
    <div class="aud-chips">` +
    `${chips.map(([n, t, k]) => `<div class="${n ? k : "cero"}"><b>${n}</b><span>${esc(t)}</span></div>`).join("")}` +
    `</div>
    <div class="aud-filtro">` +
    `<label>Buscar persona <input id="audBusca" value="${esc(AUD.busca)}" placeholder="Nombre…"></label><label>` +
    `<input type="checkbox" id="audSolo" ${solo ? "checked" : ""}> Solo personas con hallazgos (${A.filas.filter(f => f.rojo.length || f.amar.length).length} de ${A.filas.length})</label>
      <span class="nota">Rojo = rompe una regla · amarillo = vigilar · el grupo decide qué reglas se aplican</span>` +
    `</div>
    <div class="aud-scroll" id="audTabla"><table class="aud-p"><thead><tr><th>#</th><th>Persona</th>` +
    `<th>Grupo</th>` +
    (`${dias ? A.isos.map(i => `<th>${DSEM_L[dowISO(i)].slice(0, 3)}<br>${fechaDM(i)}</th>`).join("") : ""}
      <th class="aud-sep">Horas del mes</th><th>` +
      (`${pc.porSemana ? `Semanas sobre ${pc.topeSemana} h` : `Promedio por semana (máx. ${pc.topeSemana} h)`}</th>` + `<th>`)) +
    `${pc.largoHoras} h seguidos (máx. ${pc.largosMax})</th><th>Entre turnos &lt;${pc.descansoMin} h</th>` +
    `<th>D de &lt;${pc.descansoD} h</th><th>Días seguidos / límite</th><th>Ciclo 4x2</th><th>Horas vs su grupo</th>` +
    `<th class="aud-sep">Qué encontró</th></tr></thead>
      <tbody>` +
    `${filasHtml || `<tr><td colspan="${nCols}" class="nota">Nadie con hallazgos${AUD.busca ? " con ese nombre" : ""}.</td></tr>`}` +
    `</tbody></table></div>`
  );
}

// Eventos del cuerpo. repintar(): vuelve a dibujar la pantalla donde está · setSolo(v): guarda el filtro de esa pantalla.
function bindCuerpoAud(
  cont,
  A,
  F,
  repintar,
  setSolo = v => {
    AUD.solo = v;
  }
) {
  const B = A.B,
    cfg = cfgAud(B);
  const on = (id, fn) => {
    const b = cont.querySelector("#" + id);
    if (b) b.onclick = fn;
  };
  on("audLeer2", async () => {
    if (F.id === "oper") await leerCopia("prog", true, false);
    else await leerAud(B, true, false);
    render();
  });
  on("audExcel", () => descargarAuditoria(B, F.D));
  on("audEscribir", () => escribirGruposAud(B, F));
  const bq = cont.querySelector("#audBusca");
  if (bq)
    bq.oninput = () => {
      AUD.busca = bq.value;
      clearTimeout(bq._t);
      bq._t = setTimeout(() => {
        repintar();
        const n = $("#audBusca");
        if (n) {
          n.focus();
          n.setSelectionRange(n.value.length, n.value.length);
        }
      }, 250);
    };
  const so = cont.querySelector("#audSolo");
  if (so)
    so.onchange = () => {
      setSolo(so.checked);
      repintar();
    };
  cont.querySelectorAll("[data-audgrupo]").forEach(
    s =>
      (s.onchange = () => {
        const f = A.filas.find(x => x.llave === s.dataset.audgrupo),
          v = s.value;
        if (!v || (f && v === f.delArchivo)) delete cfg.grupos[s.dataset.audgrupo];
        else cfg.grupos[s.dataset.audgrupo] = v;
        guardarReglas();
        repintar();
      })
  );
}

/* ---------------- pantallas ---------------- */
// Pantalla Auditoría: primero dice que está cargando y luego se pinta sola.
function renderAuditoria(main) {
  main.innerHTML = `<section class="aud" id="audSec"><p class="nota">Cargando la auditoría…</p></section>`;
  pintarAuditoria().catch(e => {
    console.error(e);
    $("#audSec").innerHTML = `<p class="nota">No se pudo mostrar la auditoría: ${esc(e.message)}</p>`;
  });
}

// Lee los archivos enlazados y pinta el panel de bases o la base abierta.
async function pintarAuditoria() {
  const sec = $("#audSec");
  if (!sec) return;
  if (AUD.base && !basesAud().includes(AUD.base)) AUD.base = null;
  if (AUD.base) {
    await cargarAud(AUD.base);
    await leerAud(AUD.base, false, true);
    if ($("#audSec")) pintarBaseAud(AUD.base);
  } else {
    for (const B of basesAud()) {
      await cargarAud(B);
      await leerAud(B, false, true);
    }
    if ($("#audSec")) pintarPanelAud();
  }
}

const chipAud = (t, k) => `<span class="aud-chip ${k}">${esc(t)}</span>`;

// Cómo va una base: etiqueta de color, resumen y su auditoría.
function estadoAud(B) {
  const cfg = cfgAud(B);
  if (+cfg.modo === 1) return { chip: chipAud("Se compara en la proyección", "gris"), txt: "Programación → Comparar", A: null };
  if (!AUD.h[B]) return { chip: chipAud("Falta el archivo", "gris"), txt: "—", A: null };
  const A = datosAuditoria(B);
  if (!A) return { chip: chipAud("Sin leer", "gris"), txt: "—", A: null };
  const R = resumenAud(A);
  return {
    chip: R.rojo ? chipAud("Revisar", "rojo") : R.amar ? chipAud("Vigilar", "amar") : chipAud("Al día", "verde"),
    txt: txtResumenAud(R),
    R,
    A
  };
}

// Panel "Bases que audito": una fila por base con su modo, su archivo y su estado.
function pintarPanelAud() {
  const sec = $("#audSec"),
    bs = basesAud();
  const filas = bs
    .map(B => {
      const cfg = cfgAud(B),
        e = estadoAud(B),
        D = AUD.datos[B];
      const prog =
        +cfg.modo === 1
          ? "La proyecto yo"
          : !AUD.h[B]
            ? `<span class="aud-rojo">Sin enlazar</span>`
            : D
              ? `${esc(D.archivo)} · leída ${horaOp(D.leido)}`
              : "Enlazada, sin leer";
      return (
        `<tr><th scope="row">${esc(B)}</th><td>${cfg.modo} · ${esc(MODOS_AUD[cfg.modo])}</td><td>` +
        `${+cfg.modo === 3 ? "No aplica" : "Proyectado"}</td><td>${prog}</td><td>${e.chip}</td>
      <td class="${e.R && e.R.rojo ? "aud-rojo" : e.R && e.R.amar ? "aud-amar" : ""}">${esc(e.txt)}</td><td>` +
        `<button class="btn claro" data-audabrir="${esc(B)}">${!AUD.h[B] && +cfg.modo !== 1 ? "Enlazar" : "Abrir"}` +
        `</button></td></tr>`
      );
    })
    .join("");
  sec.innerHTML =
    `<div class="aud-cab"><div>` +
    `<h2>Auditoría de programaciones</h2>
      <p class="nota">Cada base trabaja en un modo. En los modos 2 y 3 se audita solo la programación que hace la base, contra los límites de su ficha. El sorteo no se audita ni se cruza. ShiftLink solo lee esos archivos; lo único que puede escribir, a pedido, es la columna GRUPO.</p>` +
    `</div>
      <div class="aud-acc"><button class="btn claro" id="audNueva">Agregar base</button>` +
    `<button class="btn prim" id="audTodas">Descargar auditorías del mes (Excel por base)</button></div></div>
    <div class="aud-modos">` +
    `${[1, 2, 3].map(m => `<div><b>Modo ${m} · ${esc(MODOS_AUD[m])}</b><span>${esc(MODOS_AUD_TXT[m])}</span></div>`).join("")}` +
    `</div>
    ${
      bs.length
        ? `<div class="aud-scroll"><table class="aud-t"><thead><tr><th>Base</th><th>Modo</th><th>Mi sorteo</th>` +
          `<th>Programación</th><th>Estado</th><th>Hallazgos del mes</th><th></th></tr></thead><tbody>${filas}</tbody>` +
          `</table></div>`
        : `<p class="nota">Todavía no hay bases. Usa "Agregar base" para dar de alta las bases que auditas (por ejemplo CTG, BAQ, SMR, BGA, PEI, CUC).</p>`
    }
    <p class="nota">Revisar = rompe una regla · Vigilar = equidad o personas sin grupo · Al día = sin hallazgos.</p>`;
  $("#audNueva").onclick = nuevaBaseAud;
  $("#audTodas").onclick = async () => {
    const con = bs.filter(B => +cfgAud(B).modo !== 1 && AUD.datos[B]);
    if (!con.length) {
      toast("No hay programaciones leídas para auditar.");
      return;
    }
    for (const B of con) await descargarAuditoria(B);
  };
  sec.querySelectorAll("[data-audabrir]").forEach(
    b =>
      (b.onclick = () => {
        AUD.base = b.dataset.audabrir;
        render();
      })
  );
}

// Agrega una base a la auditoría.
async function nuevaBaseAud() {
  const ok = await dialogo(
    "Agregar base a la auditoría",
    `<label class="fila-f">Sigla de la base <input id="audSigla" maxlength="6" placeholder="CTG" style="width:90px;text-transform:uppercase">` +
      `</label>
     <label class="fila-f">Modo <select id="audModo">` +
      `${[1, 2, 3].map(m => `<option value="${m}" ${m === 3 ? "selected" : ""}>${m} · ${esc(MODOS_AUD[m])}</option>`).join("")}` +
      `</select></label>`,
    [{ t: "Cancelar" }, { t: "Agregar", prim: true }]
  );
  if (ok !== 1) return;
  const B = SC.up(($("#audSigla").value || "").trim()).replace(/[^A-Z0-9]/g, ""),
    modo = +$("#audModo").value || 3;
  if (!B) {
    toast("Escribe la sigla de la base.");
    return;
  }
  cfgAud(B).modo = modo;
  guardarReglas();
  AUD.base = B;
  AUD.ficha = true;
  render();
}

// Casilla de número de los límites de la ficha.
const numAud = (id, v, lab, sub, unid) =>
  `<label class="aud-num"><span>${lab}</span><span>` +
  `<input type="number" min="1" max="200" step="0.5" id="${id}" value="${v}"> ${unid}</span><small>${sub}</small>` +
  `</label>`;

// Una base abierta: su ficha (modo, archivo y límites) y su auditoría.
function pintarBaseAud(B) {
  const sec = $("#audSec"),
    cfg = cfgAud(B),
    modo = +cfg.modo;
  AUD_CALC = B;
  const pc = progCfg();
  AUD_CALC = null;
  const D = AUD.datos[B],
    A = modo !== 1 ? datosAuditoria(B) : null;
  const ficha =
    `<details class="aud-ficha" ${AUD.ficha || !AUD.h[B] ? "open" : ""} id="audFicha">` +
    `<summary>Ficha de ${esc(B)} · modo, archivo y límites</summary>
    <div class="aud-bloque"><h3>¿Cómo trabajamos esta base?</h3><div class="aud-modos sel">` +
    `${[1, 2, 3]
      .map(
        m =>
          `<label class="${modo === m ? "act" : ""}">` +
          `<input type="radio" name="audModo" value="${m}" ${modo === m ? "checked" : ""}><b>${m} · ${esc(MODOS_AUD[m])}` +
          `</b><span>${esc(MODOS_AUD_TXT[m])}</span></label>`
      )
      .join("")}` +
    `</div></div>
    ${
      modo !== 1
        ? `<div class="aud-bloque"><h3>Archivo de la base</h3>` +
          `<p class="nota">La programación que hace la base, con la misma plantilla de CLO. Se lee cada minuto mientras ShiftLink esté abierto. ${AUD.h[B] ? `Enlazado: <b>${esc(AUD.h[B].name)}</b>.` : "Sin enlazar."}` +
          `</p>
      <label class="fila-f">Enlace de OneDrive (para tenerlo a mano) <input id="audLink" value="${esc(cfg.link || "")}" placeholder="https://…" style="width:420px">` +
          `</label>
      <div class="aud-acc"><button class="btn prim" id="audElegir">` +
          `${AUD.h[B] ? "Cambiar archivo…" : "Elegir el archivo en el computador…"}</button>` +
          `${
            AUD.h[B]
              ? `<button class="btn claro" id="audLeer">Leer ahora</button>` +
                `<button class="btn claro" id="audQuitar">Quitar</button>`
              : ""
          }` +
          `</div></div>`
        : `<div class="aud-bloque">` +
          `<p class="nota">En el modo 1 la programación la proyectas tú. La copia de la operación se revisa con estos límites en Programación → Operación (ahí también corriges el grupo) y se compara en Programación → Comparar.</p>` +
          `</div>`
    }
    <div class="aud-bloque">` +
    `<h3>Límites de la base</h3>` +
    `<div class="aud-nums">
      ${numAud("audTope", pc.topeSemana, pc.porSemana ? "Tope semanal" : "Promedio semanal máximo", pc.porSemana ? "Horas trabajadas en la semana. Todos los grupos." : "Horas del mes entre sus semanas. Todos los grupos.", "h")}
      ${numAud("audDesc", pc.descansoMin, "Descanso entre turnos", "De la salida de un turno a la entrada del siguiente. Todos.", "h")}
      ${numAud("audD", pc.descansoD, "Descanso semanal (D)", "De la salida antes de la D a la entrada siguiente. Todos.", "h")}
      ${numAud("audL12", pc.largosMax, `Turnos de ${pc.largoHoras} h seguidos`, "Máximo. Todos menos percnotas.", "")}
      ${numAud("audSup", pc.supDias, "Supervisores", "Días de trabajo antes del descanso (6 = 6x1).", "x1")}
    </div>` +
    (`<label class="fila-f">` +
      `<input type="checkbox" id="audPorSem" ${pc.porSemana ? "checked" : ""}> Revisar horas semana por semana (apagado: solo el promedio del mes)</label>`) +
    `<p class="nota">Agentes de vuelo y carga: 6x1 · Percnotas: ciclo de 4 días de trabajo y 2 de descanso, sin tope de turnos de 12 h. El grupo sale de la columna GRUPO del Excel de la base; si está vacío o no corresponde, lo corriges en la tabla (tu valor manda). Sin grupo, se audita como agente de vuelo.</p>` +
    `</div>
  </details>`;
  let cuerpo = "";
  if (modo !== 1 && D && A) {
    cuerpo = htmlCuerpoAud(A, fuenteBaseAud(B));
  } else if (modo !== 1)
    cuerpo =
      `<p class="nota">` +
      `${AUD.h[B] ? "El archivo está enlazado pero todavía no se pudo leer. Usa Leer ahora (puede pedir permiso)." : "Enlaza el archivo de programación de la base en la ficha de arriba para ver la auditoría."}` +
      `</p>`;
  sec.innerHTML =
    `<div class="aud-cab"><div><button class="btn claro" id="audVolver">← Bases que audito</button><h2>` +
    (`${esc(B)} · Auditoría de programación</h2><p class="nota">Modo ${modo} · ${esc(MODOS_AUD[modo])}</p></div>` + `</div>`) +
    `${ficha}${cuerpo}`;
  // eventos
  $("#audVolver").onclick = () => {
    AUD.base = null;
    AUD.ficha = false;
    render();
  };
  $("#audFicha").ontoggle = e => {
    AUD.ficha = e.target.open;
  };
  sec.querySelectorAll("[name=audModo]").forEach(
    r =>
      (r.onchange = () => {
        cfg.modo = +r.value;
        guardarReglas();
        render();
      })
  );
  const lim = (id, k) => {
    const i = $("#" + id);
    if (i)
      i.onchange = () => {
        const v = +i.value;
        if (v > 0) {
          cfg.limites[k] = v;
          guardarReglas();
          render();
        }
      };
  };
  lim("audTope", "topeSemana");
  $("#audPorSem").onchange = e => {
    cfg.limites.porSemana = e.target.checked;
    guardarReglas();
    render();
  };
  lim("audDesc", "descansoMin");
  lim("audD", "descansoD");
  lim("audL12", "largosMax");
  lim("audSup", "supDias");
  const link = $("#audLink");
  if (link)
    link.onchange = () => {
      cfg.link = link.value.trim();
      guardarReglas();
    };
  const on = (id, fn) => {
    const b = $("#" + id);
    if (b) b.onclick = fn;
  };
  on("audElegir", () => elegirArchivoAud(B));
  on("audLeer", async () => {
    await leerAud(B, true, false);
    render();
  });
  on("audQuitar", () => quitarArchivoAud(B));
  if (A && cuerpo) bindCuerpoAud(sec, A, fuenteBaseAud(B), () => pintarBaseAud(B));
}

// Lectura automática cada minuto de las bases que se están viendo (como las copias de la operación).
setInterval(async () => {
  if (APP.dia !== "AUD" || document.hidden) return;
  const bs = AUD.base ? [AUD.base] : basesAud();
  let algo = false;
  for (const B of bs) if (+cfgAud(B).modo !== 1 && (await leerAud(B, false, true))) algo = true;
  if (algo && APP.dia === "AUD") render();
}, 60000);
