/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 14 · Programación de personas
   ──────────────────────────────────────────────────────────────────────────
   Quién trabaja cada turno, día por día: las personas de la base, sus tipos y cursos, y las reglas de
   descanso.
   Usa:  El sorteo (capítulos 5 a 9).
   Deja: renderProg(), validarProg(), las personas.
   ══════════════════════════════════════════════════════════════════════════ */

/* ======================= PROGRAMACIÓN DE PERSONAS ======================= */
// Personas por base (APP.reglas.personas[BASE]) y, por mes, la celda de cada persona y día (APP.rec.prog).
// Una celda puede estar ligada a una fila del sorteo ({fila}) o tener texto libre ({t}): horario, D o novedad.
const TIPOS_P = ["AGENTE DE VUELO", "CARGA", "PERCNOTA", "TERNA", "SUPERVISOR"];
const TIPOS_TODOS = ["TODO", ...TIPOS_P, "NO OPERATIVO", "PART TIME"];
const ESPECIALES = ["TODO", "PART TIME", "NO OPERATIVO"];

const PROG_DEF = {
  ptMax: 6,
  descansoMin: 12,
  descansoD: 24,
  largosMax: 4,
  largoHoras: 12,
  topeSemana: 42,
  porSemana: false, // lo calcula progCfg: true si la base revisa el tope semana por semana
  supDias: 6,
  ausencias: [
    "N/A",
    "AUS",
    "INC",
    "VACACIONES",
    "VAC",
    "SANCION",
    "SANCIÓN",
    "LICENCIA",
    "CALAMIDAD",
    "PERMISO",
    "SUSPENSION",
    "SUSPENSIÓN",
    "LUTO",
    "CITA",
    "CUMPLE",
    "MATERNIDAD",
    "PATERNIDAD",
    "DIA DE LA FAMILIA",
    "DIA FAMILIA",
    "RENUNCIA",
    "RETIRO",
    "NO DISPONIBLE"
  ]
};

// Base que se está auditando (capítulo 41): mientras se calcula su auditoría, los límites y las palabras salen de ella.
let AUD_CALC = null;
const baseLimites = () => AUD_CALC || (APP.rec ? SC.up(APP.rec.base) : "");
// Límites propios de una base (Auditoría → ficha de la base): tope semanal, descansos, turnos de 12 h seguidos, días de
// supervisores.
const limitesBase = (B = baseLimites()) => ((APP.reglas.aud || {})[B] || {}).limites || {};

// Cómo se revisa el tope de horas en una base (se elige en su ficha): "semana" (de lunes a domingo), "promedio" (el del mes)
// o "apagado". Si no se ha elegido: apagado en las bases que proyectas tú y promedio en las que solo auditas.
const MODOS_TOPE = [
  ["semana", "Semana por semana"],
  ["promedio", "Promedio del mes"],
  ["apagado", "Apagado"]
];

// Las reglas de la programación: las de fábrica, las generales y las propias de la base.
function progCfg() {
  const B = baseLimites(),
    c = Object.assign({}, PROG_DEF, APP.reglas.progCfg || {}, limitesBase(B));
  c.tope = c.topeModo || (c.porSemana ? "semana" : B && modoBase(B) !== 1 ? "promedio" : "apagado");
  c.porSemana = c.tope === "semana";
  return c;
}

// El selector del tope de horas de una base y sus horas. Sale en la ficha de la base, en su auditoría y en Reglas.
const htmlTope = (id, c) =>
  `<label class="tope-h">Tope de horas <select id="${id}">` +
  (`${MODOS_TOPE.map(([k, t]) => `<option value="${k}" ${c.tope === k ? "selected" : ""}>${t}</option>`).join("")}` +
    `</select></label>`) +
  (c.tope === "apagado"
    ? ""
    : ` <label class="tope-h">máximo <input type="number" id="${id}H" min="1" max="84" step="0.5" value="${c.topeSemana}"> h por semana</label>`);

// Guarda lo que se elija en el selector del tope para la base B.
function bindTope(id, B) {
  const s = $(`#${id}`);
  if (!s) return;
  const L = () => cfgAud(B).limites, // se crea solo si se cambia algo
    listo = () => {
      guardarReglas();
      render();
    };
  s.onchange = () => {
    Object.assign(L(), { topeModo: s.value, porSemana: s.value === "semana" });
    listo();
  };
  const h = $(`#${id}H`);
  if (h)
    h.onchange = () => {
      if (+h.value > 0) L().topeSemana = +h.value;
      listo();
    };
}

// Colores para marcar a las personas en la programación (fondo del nombre). El color es de la persona: se ve en
// todos los meses, en Disponibilidad y en el Excel.
const COLORES_P = [
  ["", "Sin color"],
  ["#F8C9C4", "Rojo"],
  ["#FBD9B5", "Naranja"],
  ["#FCEBA4", "Amarillo"],
  ["#CDEBC9", "Verde"],
  ["#BFE3E6", "Turquesa"],
  ["#C6DBF5", "Azul"],
  ["#DCD0F5", "Morado"],
  ["#F6CDE6", "Rosado"],
  ["#D6D9DE", "Gris"]
];

const estiloColorP = p => (p && p.color ? ` style="background:${p.color}"` : "");

// Menú pequeño con los colores, junto al punto donde se hizo clic
function elegirColorP(pid, x, y) {
  const p = personas().find(q => q.id === pid);
  if (!p) return;
  document.querySelectorAll(".menu-color").forEach(m => m.remove());
  const m = document.createElement("div");
  m.className = "menu-color";
  m.innerHTML =
    `<div class="mc-tit">Color de ${esc(p.nombre)}</div>` +
    `${COLORES_P.map(
      ([c, n]) =>
        `<button data-c="${c}" title="${n}" class="${(p.color || "") === c ? "act" : ""}" style="background:${c || "#fff"}">` +
        `${c ? "" : "∅"}</button>`
    ).join("")}`;
  m.style.left = Math.min(x, innerWidth - 240) + "px";
  m.style.top = Math.min(y, innerHeight - 110) + "px";
  document.body.appendChild(m);
  m.onclick = e => {
    const b = e.target.closest("[data-c]");
    if (!b) return;
    if (b.dataset.c) p.color = b.dataset.c;
    else delete p.color;
    m.remove();
    guardarReglas();
    render();
  };
  setTimeout(
    () =>
      document.addEventListener(
        "pointerdown",
        function fuera(e) {
          if (!m.contains(e.target)) {
            m.remove();
            document.removeEventListener("pointerdown", fuera, true);
          }
        },
        true
      ),
    0
  );
}

// Glosario de la programación, por base o grupo (Ficha de la base → Glosario):
// novedad = la persona no está disponible ese día (vacaciones, incapacidad…); curso = capacitación con horario.
const CURSO_DEF = ["CURSO", "CAP", "CAPACITACION", "CAPACITACIÓN"];
const CURSO_DIA_DEF = ["CEA", "AVSEC", "MMP"]; // cursos de todo el día, sin horario escrito

// Palabras de la programación de una base: ausencias, cursos con horario y cursos de todo el día.
function palabrasProg(U = AUD_CALC || unidad()) {
  const g = (APP.reglas.palabrasProg || {})[U] || (APP.reglas.palabrasProg || {})[String(U).split("#")[0]] || {};
  return { novedad: g.novedad || progCfg().ausencias, curso: g.curso || CURSO_DEF, cursoDia: g.cursoDia || CURSO_DIA_DEF };
}

// ¿El texto tiene alguna de estas palabras completas? ("INC" no cuenta dentro de "INCLUIR").
const tienePalabra = (txt, lista) =>
  lista.some(w =>
    new RegExp(`(^|[^A-ZÁÉÍÓÚÑ0-9])${SC.up(w).replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}($|[^A-ZÁÉÍÓÚÑ0-9])`).test(SC.up(txt))
  );

// Horas escritas con o sin dos puntos: "8 A 13", "08:00 A 13:00", "8:30a13". Devuelve [[ini, fin], …] en minutos.
function paresHoras(txt) {
  const out = [];
  for (const m of SC.up(SC.a24(txt)).matchAll(/(?<![\d:])(\d{1,2})(?::(\d{2}))?\s*A\s*(\d{1,2})(?::(\d{2}))?(?![\d:])/g)) {
    const a = +m[1] * 60 + +(m[2] || 0),
      b = +m[3] * 60 + +(m[4] || 0);
    if (+m[1] <= 24 && +m[3] <= 24 && +(m[2] || 0) < 60 && +(m[4] || 0) < 60 && a !== b) out.push([a % 1440, b % 1440]);
  }
  return out;
}

// ---------- lector único de lo que se escribe en un día de la programación ----------
// Lo usan la Programación (infoCelda) y la Auditoría, Comparar y el Resumen (claseProg, metricasProg): así un mismo texto
// vale lo mismo en todas las pantallas. Devuelve { clase, t, turno, cruce, curso }:
//   clase: vacio · descanso · ausencia · curso (solo curso) · turno (con o sin curso al lado) · otro
//   t:     { ini, fin, dur, partido } de toda la jornada, en minutos (para horas y descansos); null si no hay horas
//   turno: texto de la parte que es turno, sin el curso ("05:00 A 13:00")
//   cruce: el curso se monta sobre el turno o sobre otro curso (es un error de programación)
// Los cursos con horario suman a la jornada. CEA, AVSEC y MMP son de todo el día: de 8 a 17, y cuentan 8 horas.
const DESCANSO_DEF = /^(D\.?|DL|DESCANSO( [A-ZÁÉÍÓÚÑ]+)*|D[IÍ]A (LIBRE|COMPENSATORIO|DE DESCANSO)|LIBRE|COMPENSATORIO)$/;
const DIA_CURSO = { a: 8 * 60, b: 17 * 60, dur: 8 * 60 };
const JORNADA_MAX = 12 * 60; // turno más curso, en un día
const memoDia = new Map();

// Horas de una parte: "8 A 13", "08:00 A 13:00" y también "13:00 17:00" (sin la A).
function horasParte(txt) {
  const p = paresHoras(txt);
  if (p.length) return p;
  const h = [...SC.up(txt).matchAll(/(?<![\d:])(\d{1,2}):(\d{2})(?![\d:])/g)].map(m => +m[1] * 60 + +m[2]);
  return (h.length === 2 || h.length === 4) && h.every(x => x <= 1440)
    ? h.reduce((o, x, i) => {
        if (i % 2) o.push([h[i - 1] % 1440, x % 1440]);
        return o;
      }, [])
    : [];
}

// Entrada del lector: descarta lo vacío y recuerda lo ya leído, para no leer dos veces el mismo texto.
function leerDia(txt) {
  const u = SC.up(SC.a24(txt).replace(/\s+/g, " ").trim());
  const nada = { clase: "vacio", t: null, turno: "", cruce: false, curso: false };
  if (!u || u === "SIN ASIGNAR") return nada;
  const P = palabrasProg(),
    k = `${u}|${P.novedad.join()}|${P.curso.join()}|${P.cursoDia.join()}`;
  if (memoDia.has(k)) return memoDia.get(k);
  const r = leerDiaTexto(u, P, nada);
  if (memoDia.size > 5000) memoDia.clear();
  memoDia.set(k, r);
  return r;
}

// Lee un texto que no está vacío: descanso, ausencia, curso, turno, o turno con curso al lado.
function leerDiaTexto(u, P, nada) {
  if (DESCANSO_DEF.test(u)) return Object.assign({}, nada, { clase: "descanso" });
  if (P.novedad.some(a => sinTilde(u).startsWith(sinTilde(a)))) return Object.assign({}, nada, { clase: "ausencia" });
  const deDia = x => tienePalabra(x, P.cursoDia),
    esCurso = x => tienePalabra(x, P.curso) || deDia(x);
  if (!esCurso(u)) {
    let t = tiempos(u);
    if (!t && /^\d{1,2}(:\d{2})?\s*A\s*\d{1,2}(:\d{2})?$/.test(u)) {
      // "6 A 14", sin los dos puntos
      const p = paresHoras(u)[0];
      if (p) {
        const f = p[1] <= p[0] ? p[1] + 1440 : p[1];
        t = { ini: p[0], fin: f, dur: f - p[0], partido: false };
      }
    }
    return Object.assign({}, nada, t ? { clase: "turno", t, turno: u } : { clase: "otro" });
  }
  const partes = u.split(/\s+[-–]\s+|\s*\/\/\s*|\s*\|\|?\s*/).filter(Boolean),
    tramos = [],
    deTurno = [];
  for (const parte of partes) {
    const curso = esCurso(parte),
      hs = horasParte(parte);
    if (!curso && hs.length) deTurno.push(parte);
    for (const [a, b] of hs) tramos.push({ a, b: b <= a ? b + 1440 : b, curso });
    if (!hs.length && deDia(parte)) tramos.push({ a: DIA_CURSO.a, b: DIA_CURSO.b, dur: DIA_CURSO.dur, curso: true });
  }
  if (!tramos.length) return Object.assign({}, nada, { clase: "curso", curso: true });
  tramos.sort((x, y) => x.a - y.a);
  let cruce = false,
    fin = tramos[0].b;
  for (const x of tramos.slice(1)) {
    if (x.a < fin) cruce = true;
    fin = Math.max(fin, x.b);
  }
  const t = { ini: tramos[0].a, fin, dur: tramos.reduce((n, x) => n + (x.dur ?? x.b - x.a), 0), partido: tramos.length > 1 };
  return {
    clase: deTurno.length ? "turno" : "curso",
    t,
    turno: deTurno.join(" "),
    cruce,
    curso: true,
    horasCurso: tramos.filter(x => x.curso).reduce((n, x) => n + (x.dur ?? x.b - x.a), 0) / 60
  };
}

// Lo que está mal en un día con curso, en palabras (vacío si está bien).
function malCurso(L) {
  if (!L.curso || !L.t) return "";
  if (L.cruce) return "El curso se cruza con el turno o con otro curso.";
  return L.t.dur > JORNADA_MAX
    ? `El turno más el curso suman ${hTxt(L.t.dur / 60)}: máximo ${JORNADA_MAX / 60} h en el día.`
    : "";
}

// Celda con curso (para la Programación): null si no tiene curso.
function leerCurso(t) {
  const L = leerDia(t);
  if (!L.curso) return null;
  return { soloCurso: L.clase === "curso", t: L.t, horasCurso: L.horasCurso || 0, turno: L.turno, mal: malCurso(L) };
}

// Días seguidos de trabajo permitidos: percnota 4 (ciclo 4x2), supervisores lo de la ficha, los demás 6 (6x1). El día
// siguiente al límite sale en amarillo; desde el segundo, en rojo.
const limiteSeguidos = g => (/^percnota$/i.test(g) ? 4 : /^supervisor$/i.test(g) ? Math.max(1, +progCfg().supDias || 6) : 6);
const optsMetricas = g => (/^percnota$/i.test(g) ? { limSeg: 4, minLibres: 2 } : { limSeg: limiteSeguidos(g) });

// Personas guardadas de una base (APP.reglas.personas[BASE]); migra las etiquetas del formato viejo a tipos y cursos.
function personas(base = unidad()) {
  APP.reglas.personas ||= {};
  const l = (APP.reglas.personas[SC.up(base)] ||= []);
  for (const p of l)
    if (p.tags) {
      // versión anterior: una sola lista de etiquetas
      const t = p.tags.map(SC.up);
      p.tipos = t.filter(x => TIPOS_TODOS.includes(x));
      p.cursos = t.filter(x => !TIPOS_TODOS.includes(x));
      if (!p.tipos.length) p.tipos = ["TODO"];
      delete p.tags;
    }
  return l;
}

// Grupo de personal de una persona. Si tiene un grupo concreto (CARGA, PERCNOTA…), "TODO" no cuenta: solo hace ese grupo.
const tiposDe = p => {
    const t = (p.tipos || []).map(SC.up);
    return t.some(x => TIPOS_P.includes(x)) ? t.filter(x => x !== "TODO") : t;
  },
  cursosDe = p => (p.cursos || []).map(SC.up),
  // aerolíneas de carga que puede hacer una persona del grupo CARGA; sin ninguna, puede hacer cualquier carga
  cargasDe = p => (tiposDe(p).includes("CARGA") ? (p.cargas || []).map(SC.up) : []);

// Los grupos de una persona como se leen: "CARGA COPA" en vez de "CARGA" si solo hace la de esa aerolínea.
const gruposTxt = p => {
  const c = cargasDe(p);
  return tiposDe(p).flatMap(t => (t === "CARGA" && c.length ? c.map(x => `CARGA ${x}`) : [t]));
};

// El grupo que pide un turno, en palabras: "carga copa", "agente de vuelo".
const nombreReq = r => `${r.tipo}${r.carga ? ` ${r.carga}` : ""}`.toLowerCase();

// ¿el validador puede ponerle turnos solo? Los supervisores (aunque tengan otro grupo) y los no operativos se programan a mano.
const ubicableAuto = p => !tiposDe(p).some(t => t === "SUPERVISOR" || t === "NO OPERATIVO");

// Personas que salen en la programación del mes abierto. prog.fuera: las que se quitaron de este mes con
// "Borrar programación del mes" pero siguen en la base porque tienen turnos en otros meses.
const fueraMes = id => !!(APP.rec && APP.rec.prog && (APP.rec.prog.fuera || []).includes(id));

// Orden: el de cada mes (prog.orden, el orden del último archivo cargado en ese mes); quien no está ahí va
// después, en el orden de la lista de la base. Un mes sin orden propio usa el de la lista de la base.
function activas() {
  const l = personas().filter(p => !p.baja && !fueraMes(p.id));
  const o = APP.rec && APP.rec.prog && APP.rec.prog.orden;
  if (!o || !o.length) return l;
  const pos = new Map(o.map((id, i) => [id, i]));
  return l
    .map((p, i) => [p, pos.has(p.id) ? pos.get(p.id) : 1e6 + i])
    .sort((a, b) => a[1] - b[1])
    .map(x => x[0]);
}

// Régimen de descansos: quien es solo del grupo PERCNOTA trabaja en tripleta 2 días, 2 noches, 2 libres (4x2);
// todos los demás van con 6x1 (el 7.º día seguido sale en amarillo y el 8.º en rojo) y 24 h libres después del último turno.
const esPercP = p => {
  const r = tiposDe(p).filter(x => TIPOS_P.includes(x));
  return !tiposDe(p).includes("TODO") && r.length === 1 && r[0] === "PERCNOTA";
};

const esNoche = t => t && t.ini % 1440 >= 12 * 60; // turno que entra desde el mediodía: noche
const progRec = () => (APP.rec.prog ||= { celdas: {} });
const celda = (pid, iso) => (progRec().celdas[pid] || {})[iso] || deMesAnterior(pid, iso);

// Lo que tenía la persona en los últimos 7 días del mes anterior, si ese mes está guardado (capítulo 43). Solo se lee: si
// se escribe o se importa algo en esos días, manda lo escrito.
const deMesAnterior = (pid, iso) => {
  const x = APP.progAntes;
  return (x && x.clave === APP.rec.clave && (x.celdas[pid] || {})[iso]) || null;
};

// Escribe (o borra si va vacía) la celda de una persona un día: { fila } turno del sorteo, { t } texto, nota, auto.
function ponerCelda(pid, iso, v) {
  if (soloLectura()) return; // historial o proyección congelada (capítulo 32)
  const c = progRec().celdas;
  // un D escrito a mano a quien tiene descansos automáticos: su fila se recalcula al terminar el cambio (capítulo 25)
  if (v && !v.dAuto && SC.up(v.t || "") === "D" && tieneDAuto(pid)) filasARecalcular.add(pid);
  c[pid] ||= {};
  // el turno vuelve a tener persona: ya no está quitado
  if (v && v.fila && progRec().quitados) delete progRec().quitados[`${iso}|${v.fila}`];
  if (!v || (!v.t && !v.fila && !v.nota)) delete c[pid][iso];
  else c[pid][iso] = v;
}

// columnas: los 7 últimos días del mes anterior y luego todo el mes. Esos 7 días se llenan al importar la
// programación (si el archivo los trae) o a mano, y cuentan para 12 h, 24 h, 6x1 y el ciclo de la percnota.
function columnasProg() {
  const ini = fechaISO(APP.rec.mes, "01");
  const desde = sumarDias(ini, -7);
  const out = [];
  for (let i = 0; ; i++) {
    const iso = sumarDias(desde, i);
    if (iso.slice(0, 7) > APP.rec.mes) break;
    out.push(iso);
  }
  return out;
}

const enMes = iso => iso.slice(0, 7) === APP.rec.mes;
const DSEM_L = ["DOMINGO", "LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO"];
const dowISO = iso => new Date(iso + "T00:00:00Z").getUTCDay();

// inicio y fin absolutos (minutos desde las 00:00 del día) de un horario; los turnos partidos cuentan de la primera
// entrada a la última salida
function tiempos(texto) {
  const h = SC.leerHorario(texto, false, cfg());
  if (!h.valido || !h.horas || h.horas.length < 2) return null;
  const abs = [];
  let off = 0;
  h.horas.forEach((x, i) => {
    if (i && x + off < abs[i - 1]) off += 1440;
    abs.push(x + off);
  });
  return { ini: abs[0], fin: abs[abs.length - 1], dur: h.dur, partido: h.horas.length === 4 };
}

// filas del sorteo de un día que necesitan persona: con horario y que no son ANTERIOR
function filasSorteo(d) {
  const dia = APP.rec.dias[d];
  if (!dia) return [];
  // los quitados a propósito en la programación ya no piden persona (capítulo 26)
  return dia.filas.filter(f => SC.up(f.marca) !== "ANTERIOR" && f.horario && tiempos(f.horario) && !esQuitado(d, f.id));
}

// Qué pide una fila del sorteo a quien la tome: tipo (vuelo, carga, percnota), cursos (prefijos de sus vuelos y de
// la aerolínea de la percnota) y horario absoluto.
function requisitos(d, f) {
  // percnota pide grupo PERCNOTA, terna pide TERNA, carga pide CARGA; "otro puesto" y los turnos de vuelo, agente de vuelo
  const tipo = f.fijo
    ? { CARGA: "CARGA", PERC: "PERCNOTA", TERNA: "TERNA" }[f.fijo.tipo] || "AGENTE DE VUELO"
    : "AGENTE DE VUELO";
  const vs = APP.rec.vuelos[d] || [];
  const cursos = new Set();
  for (const a of f.asig || []) {
    const v = vs.find(x => x.id === a.fid);
    if (v) cursos.add(SC.up(prefijoDe(v.proyecto)));
  }
  if (f.fijo && f.fijo.tipo !== "CARGA" && f.fijo.cubre && f.fijo.cubre !== "-" && !esTodas(f.fijo.cubre))
    cursos.add(SC.up(prefijoDe(f.fijo.cubre)));
  const t = tiempos(f.horario);
  const ojt = SC.esOjt(f.horario); // capacitación: la hace cualquier grupo y sin tener el curso
  return {
    tipo: ojt ? "OJT" : tipo,
    cursos: ojt ? [] : [...cursos],
    carga: !ojt && tipo === "CARGA" && f.fijo.cubre && f.fijo.cubre !== "-" && !esTodas(f.fijo.cubre) ? SC.up(f.fijo.cubre) : "",
    t,
    codigos: (f.asig || []).map(a => (vs.find(x => x.id === a.fid) || {}).codigo).filter(Boolean)
  };
}

const cursosConocidos = () => new Set(Object.values(cfg().prefijos || {}).map(SC.up));

// alertas de poner a esta persona en este turno: [["rojo"|"amarillo", texto], ...]
function evaluar(p, req) {
  const t = tiposDe(p),
    cursos = cursosDe(p),
    out = [],
    pc = progCfg();
  if (t.includes("PART TIME") && req.t && req.t.dur > pc.ptMax * 60)
    out.push(["rojo", `Es part time y el turno dura ${(req.t.dur / 60).toFixed(1)} h (máx. ${pc.ptMax} h).`]);
  if (t.includes("NO OPERATIVO")) out.push(["amarillo", "Persona NO OPERATIVA: revisa si puede hacer este turno."]);
  const reales = t.filter(x => TIPOS_P.includes(x));
  if (
    req.tipo &&
    req.tipo !== "OJT" &&
    !t.includes("TODO") &&
    reales.length &&
    !reales.includes(req.tipo) &&
    !reales.includes("SUPERVISOR")
  )
    out.push(["rojo", `No es del grupo ${req.tipo} (es ${reales.join(", ")}).`]);
  const cargas = cargasDe(p);
  if (req.carga && cargas.length && !t.includes("TODO") && !cargas.includes(req.carga))
    out.push(["rojo", `Es de carga ${cargas.join(", ")}; el turno es de carga ${req.carga}.`]);
  if (req.cursos && req.cursos.length) {
    if (!cursos.length) out.push(["amarillo", "No tiene cursos registrados: revisar cursos con el equipo de entrenamientos."]);
    else {
      const falta = req.cursos.filter(c => !cursos.includes(c));
      if (falta.length) out.push(["rojo", `No tiene el curso ${falta.join(", ")}.`]);
    }
  }
  return out;
}

// Primer motivo en rojo por el que la persona no puede hacer ese turno, o null si puede.
const noCumple = (p, req) => {
  const r = evaluar(p, req).find(a => a[0] === "rojo");
  return r ? r[1] : null;
};

// qué hay en la celda de una persona un día
function infoCelda(pid, iso) {
  const c = celda(pid, iso) || {};
  if (c.fila) {
    const d = iso.slice(8);
    const f = enMes(iso) && APP.rec.dias[d] ? APP.rec.dias[d].filas.find(x => x.id === c.fila) : null;
    if (!f || !tiempos(f.horario)) return { tipo: "roto", texto: "turno borrado del sorteo", c };
    return { tipo: "turno", texto: f.horario, t: tiempos(f.horario), fila: f, req: requisitos(d, f), c, trabaja: true };
  }
  const t = SC.norm(c.t || "");
  if (!t) return { tipo: "vacio", texto: "", c };
  const L = leerDia(t);
  if (L.clase === "descanso") return { tipo: "D", texto: SC.up(t) === "D" ? "D" : t, c };
  if (L.clase === "ausencia") return { tipo: "ausencia", texto: t, c, trabaja: false };
  const cu = leerCurso(t);
  if (cu)
    return {
      tipo: cu.soloCurso ? "curso" : "manual",
      texto: t,
      t: cu.t,
      tTurno: cu.soloCurso ? null : leerDia(cu.turno).t,
      mal: cu.mal,
      c,
      trabaja: true,
      curso: true
    };
  if (L.t) return { tipo: "manual", texto: t, t: L.t, c, trabaja: true };
  // no está en el glosario ni es un horario: no se cuenta como día trabajado y sale un aviso
  return { tipo: "novedad", texto: t, c, trabaja: false };
}

// Rojo si entre la salida del turno anterior y la entrada de este no hay las horas de descanso de la base (12).
function revisarEntreTurnos({ e, p, iso, ci, inf, al, casos, cols }) {
  // 12 horas entre la salida del turno anterior y la entrada de este
  if (inf.t && e.prev && e.prev.t) {
    const libre = 1440 + inf.t.ini - e.prev.t.fin;
    const minimo = progCfg().descansoMin;
    if (libre < minimo * 60) {
      al.push([
        "rojo",
        `Solo ${Math.max(0, libre / 60).toFixed(1)} h entre la salida del turno anterior (${e.prev.texto}) y la entrada de este; deben ser ${minimo} h.`
      ]);
      if (enMes(iso))
        casos.push({
          p,
          iso,
          desde: cols[ci - 1],
          tipo: "turnos",
          texto: "Entre turno y turno",
          antes: e.prev.texto,
          despues: inf.texto,
          horas: Math.max(0, libre / 60),
          debe: minimo
        });
    }
  }
}

// 6x1: rojo si, con un descanso de por medio, no quedaron las 24 h libres.
function revisarDescansoD({ e, p, iso, ci, inf, perc, al, casos, cols, pcV }) {
  // 6x1: después del descanso, 24 h libres entre la salida del último turno y la entrada del siguiente
  if (!perc && inf.t && e.ult && e.huboD) {
    const libre = (ci - e.ult.ci) * 1440 + inf.t.ini - e.ult.t.fin,
      dD = pcV.descansoD;
    if (libre < dD * 60) {
      al.push([
        "rojo",
        `Solo ${Math.max(0, libre / 60).toFixed(1)} h libres desde la salida del último turno antes del descanso (${e.ult.texto}); deben ser ${dD} h.`
      ]);
      if (enMes(iso))
        casos.push({
          p,
          iso,
          desde: cols[e.ult.ci],
          tipo: "descanso",
          texto: "Turno, descanso y turno",
          antes: e.ult.texto,
          despues: inf.texto,
          horas: Math.max(0, libre / 60),
          debe: dD
        });
    }
  }
}

// Percnota 4x2: amarillo si no descansó los 2 días o si volvió a turno de día después de una noche.
function revisarCicloPercnota(e, inf, perc, al) {
  // percnota 4x2: 2 días, 2 noches y 2 libres
  if (perc && inf.trabaja) {
    if (e.bloque.length === 0 && e.ult && e.libres < 2)
      al.push([
        "amarillo",
        `Percnota: solo ${e.libres} día libre antes de este bloque; el ciclo es 2 días, 2 noches y 2 libres.`
      ]);
    if (inf.t && e.bloque.length && esNoche(e.bloque[e.bloque.length - 1]) && !esNoche(inf.t))
      al.push(["amarillo", "Percnota: turno de día después de una noche; el ciclo es 2 días y luego 2 noches."]);
  }
}

// Deja anotado en "e" cómo queda la persona después de este día.
function anotarDia(e, ci, inf) {
  if (inf.trabaja) {
    e.bloque.push(inf.t);
    e.libres = 0;
  } else {
    if (e.bloque.length) e.bloque = [];
    if (inf.tipo === "D" || inf.tipo === "vacio") e.libres++;
  }
  // el automático cuida las 24 h libres también alrededor de un día que deja vacío
  if (inf.tipo === "D" || (e.vacioComoD && inf.tipo === "vacio")) e.huboD = true;
  if (inf.t) {
    e.ult = { ci, t: inf.t, texto: inf.texto };
    e.huboD = false;
  }
  e.racha = inf.trabaja ? e.racha + 1 : 0;
}

// Horas de la semana, de lunes a domingo: rojo desde el día en que pasa el tope. Según la ficha de la
// base se revisa por semana o por el promedio del mes; apagado, no avisa. Las percnotas no: su ciclo 4x2 lo pasa.
function revisarSemana({ e, p, iso, inf, perc, al, casos, semDe }) {
  // horas de la semana (lunes a domingo): se avisa el día en que se pasa del tope. Las percnotas no: su ciclo 4x2 lo pasa
  if (enMes(iso) && !semDe[iso].apagado) {
    const s = semDe[iso];
    if (s !== e.semAct) {
      e.semAct = s;
      e.hSem = 0;
      e.casoSem = null;
    }
    if (inf.t && !perc) {
      e.hSem += inf.t.dur / 60;
      if (e.hSem > s.tope + 1e-6) {
        al.push([
          "rojo",
          s.mes
            ? `Lleva ${hTxt(e.hSem)} en el mes: con más de ${hTxt(s.tope)} el promedio pasa de ${hTxt(progCfg().topeSemana)} por semana.`
            : `Lleva ${hTxt(e.hSem)} en la semana: el tope es ${hTxt(s.tope)}${s.dias.length < 7 ? ` (semana de ${s.dias.length} día${s.dias.length === 1 ? "" : "s"} en este mes)` : ""}.`
        ]);
        if (!e.casoSem) {
          e.casoSem = {
            p,
            iso,
            desde: s.dias[0],
            tipo: "semana",
            texto: s.mes ? "Promedio de horas por semana más alto que el tope" : "Más horas que el tope de la semana",
            horas: e.hSem,
            debe: s.tope
          };
          casos.push(e.casoSem);
        } else {
          e.casoSem.horas = e.hSem;
          e.casoSem.iso = iso;
        }
      }
    }
  }
}

// Días seguidos sin descanso: amarillo el primero por encima del límite y rojo desde el segundo.
function revisarSeguidos({ e, p, iso, ci, inf, perc, lim, al, casos, cols }) {
  if (!perc && e.racha > lim + 1 && enMes(iso)) {
    // desde el segundo día por encima del límite: un caso por racha, con su largo
    if (!e.casoRacha) {
      e.casoRacha = {
        p,
        iso,
        desde: cols[ci - e.racha + 1],
        tipo: "racha",
        texto: `Más de ${lim + 1} días seguidos sin descanso`,
        dias: e.racha,
        horas: 0,
        debe: lim + 1
      };
      casos.push(e.casoRacha);
    } else {
      e.casoRacha.dias = e.racha;
      e.casoRacha.iso = iso;
    }
  }
  if (!e.racha) e.casoRacha = null;
  if (perc && inf.trabaja && e.racha > 4)
    al.push(["amarillo", `Percnota: día ${e.racha} seguido; el ciclo es 4 de trabajo y 2 libres.`]);
  else if (!perc && inf.trabaja && e.racha > lim)
    al.push(
      e.racha === lim + 1
        ? ["amarillo", `Día ${e.racha} seguido sin descanso: descanso corrido.`]
        : ["rojo", `Día ${e.racha} seguido sin descanso: máximo ${lim + 1}.`]
    );
}

// Turnos largos (12 h) en días seguidos: rojo cuando pasan del máximo de la base (4).
function revisarLargos({ e, p, iso, ci, inf, al, casos, cols }) {
  // más de 4 turnos seguidos de 12 h (configurable): rojo
  const pcL = progCfg();
  if (inf.t && inf.t.dur >= pcL.largoHoras * 60) e.racha12++;
  else e.racha12 = 0;
  if (e.racha12 > pcL.largosMax) {
    al.push(["rojo", `Turno de ${pcL.largoHoras} h o más número ${e.racha12} seguido: máximo ${pcL.largosMax} seguidos.`]);
    if (enMes(iso)) {
      if (!e.caso12) {
        e.caso12 = {
          p,
          iso,
          desde: cols[ci - e.racha12 + 1],
          tipo: "largos",
          texto: `Más de ${pcL.largosMax} turnos seguidos de ${pcL.largoHoras} h`,
          dias: e.racha12,
          horas: 0,
          debe: 0
        };
        casos.push(e.caso12);
      } else {
        e.caso12.dias = e.racha12;
        e.caso12.iso = iso;
      }
    }
  } else if (!e.racha12) e.caso12 = null;
}

// Lo que avisa pero se permite: un descanso en un día en que su grupo no descansa y las restricciones de la persona.
function revisarReglasPropias(p, iso, inf, al, cfgD) {
  // D en un día en que su grupo no descansa (pestaña Disponibilidad)
  if (inf.tipo === "D" && enMes(iso) && prohibido(p, iso, cfgD))
    al.push([
      "amarillo",
      `${NOMBRE_GRUPO[grupoCob(p)] || "Su grupo"} no descansa los ${DSEM_L[dowISO(iso)].toLowerCase()}: revisa este descanso.`
    ]);
  // restricciones de la persona (se escriben al editarla): a mano se permiten, con aviso
  if (inf.trabaja && enMes(iso))
    for (const r of violaRestr(p, iso, inf.t, { trabaja: true, aeros: inf.fila ? aerolineasFila(iso.slice(8), inf.fila) : null }))
      al.push(["amarillo", `Restricción de ${p.nombre}: ${fraseRestr(r)}.`]);
}

// Rojo en las celdas de un mismo turno que tienen varias personas.
function avisarRepetidos(usadas, celdas) {
  for (const [k, l] of Object.entries(usadas))
    if (l.length > 1)
      l.forEach(p =>
        celdas[`${p.id}|${k.split("|")[0]}`].al.push([
          "rojo",
          `Este turno también lo tiene ${l
            .filter(x => x !== p)
            .map(x => x.nombre)
            .join(", ")}.`
        ])
      );
}

// Pasa una persona por todas sus reglas, día por día, y deja en X lo que encuentra. Sin X.porDia ni X.usadas solo revisa a
// la persona (así se prueba un turno antes de ponerlo: capítulo 48).
function revisarPersona(p, X) {
  const { cols, celdas, porDia, usadas, casos, cfgD, pcV, semDe } = X;
  // cómo viene la persona al llegar a cada día: días seguidos, último turno, horas de la semana y casos abiertos
  const e = {
    racha: 0,
    prev: null,
    ult: null,
    huboD: false,
    vacioComoD: !!X.vacioComoD,
    libres: 0,
    bloque: [],
    casoRacha: null,
    racha12: 0, // turnos largos (12 h o más) en días seguidos
    caso12: null,
    semAct: null,
    hSem: 0, // horas que lleva en la semana
    casoSem: null
  };
  const perc = esPercP(p),
    lim = perc ? 4 : limiteSeguidos(grupoCob(p));
  cols.forEach((iso, ci) => {
    const inf = infoCelda(p.id, iso);
    const al = [];
    if (inf.mal) al.push(["rojo", inf.mal]);
    if (inf.tipo === "novedad" && enMes(iso))
      al.push([
        "amarillo",
        `"${inf.texto}" no se entiende: no cuenta como turno. Si es una novedad, agrégala en Ficha → Glosario.`
      ]);
    const avD = inf.tipo === "D" && (progRec().avisosDesc || {})[`${p.id}|${iso}`];
    if (avD) al.push(["amarillo", "Descanso automático: " + avD]);
    const k = porDia ? porDia[iso] : {};
    if (inf.tipo === "turno" || inf.tipo === "manual" || inf.tipo === "curso") k.turno++;
    else if (inf.tipo === "vacio") k.disp++;
    else if (inf.tipo === "D") k.desc++;
    else k.nov++;
    if (inf.tipo === "roto") al.push(["rojo", "El turno que tenía ya no está en el sorteo de ese día."]);
    if (inf.tipo === "turno") {
      if (usadas) (usadas[`${iso}|${inf.fila.id}`] ||= []).push(p);
      al.push(...evaluar(p, inf.req));
    } else if (inf.tipo === "manual") al.push(...evaluar(p, { t: inf.t }));
    revisarEntreTurnos({ e, p, iso, ci, inf, al, casos, cols });
    revisarDescansoD({ e, p, iso, ci, inf, perc, al, casos, cols, pcV });
    revisarCicloPercnota(e, inf, perc, al);
    anotarDia(e, ci, inf);
    revisarSemana({ e, p, iso, inf, perc, al, casos, semDe });
    revisarSeguidos({ e, p, iso, ci, inf, perc, lim, al, casos, cols });
    revisarLargos({ e, p, iso, ci, inf, al, casos, cols });
    revisarReglasPropias(p, iso, inf, al, cfgD);
    celdas[`${p.id}|${iso}`] = { inf, al, racha: e.racha };
    e.prev = inf;
  });
}

// validación de toda la programación: alertas por celda y contadores por día
function validarProg() {
  const cols = columnasProg(),
    ps = activas();
  const celdas = {},
    porDia = {};
  const usadas = {}; // fila del sorteo -> personas
  for (const iso of cols) porDia[iso] = { total: ps.length, turno: 0, disp: 0, desc: 0, nov: 0, sinPersona: 0 };
  // casos de descanso insuficiente, para el resumen de Cobertura y la hoja DESCANSOS del Excel
  const casos = [];
  const cfgD = cfgDescansos(),
    pcV = progCfg();
  const semDe = {};
  for (const s of semanasMes()) for (const i of s.dias) semDe[i] = s; // semanas del mes con su tope
  for (const p of ps) revisarPersona(p, { cols, celdas, porDia, usadas, casos, cfgD, pcV, semDe });
  avisarRepetidos(usadas, celdas);
  const pendientes = {};
  for (const iso of cols)
    if (enMes(iso)) {
      const d = iso.slice(8);
      pendientes[iso] = filasSorteo(d).filter(f => !usadas[`${iso}|${f.id}`]);
      porDia[iso].sinPersona = pendientes[iso].length;
    }
  return { cols, ps, celdas, porDia, pendientes, casos };
}

// quién tiene cada fila del sorteo (para mostrarlo en el sorteo)
// Mientras se pinta la pantalla nada cambia, así que se arma una sola vez por día la lista fila → persona (PINTANDO).
function personaDeFila(d, filaId) {
  if (!APP.rec.prog) return null;
  if (PINTANDO) {
    let m = PINTANDO.get(d);
    if (!m) {
      const iso = fechaISO(APP.rec.mes, d),
        ps = personas();
      m = new Map();
      for (const p of ps) {
        const f = !p.baja && (celda(p.id, iso) || {}).fila;
        if (f && !m.has(f)) m.set(f, p);
      }
      PINTANDO.set(d, m);
    }
    return m.get(filaId) || null;
  }
  const iso = fechaISO(APP.rec.mes, d);
  return personas().find(p => !p.baja && (celda(p.id, iso) || {}).fila === filaId) || null;
}

// Personas que pasan el tope de alguna semana del mes en la programación (sin las percnotas).
function pasanTope(V = validarProg()) {
  return new Set(V.casos.filter(c => c.tipo === "semana").map(c => c.p.id)).size;
}

/* ---------- ubicación automática ---------- */
// Reparto rápido de los turnos sin persona, día por día. Es la referencia con la que se compara HiGHS (capítulo 17).
function ubicarPersonas() {
  const cols = columnasProg(),
    ps = activas(),
    auto = ps.filter(ubicableAuto),
    minimo = progCfg().descansoMin * 60;
  // se rehace solo lo que puso el validador
  for (const p of ps)
    for (const iso of cols)
      if (enMes(iso)) {
        const c = celda(p.id, iso);
        if (c && c.auto) ponerCelda(p.id, iso, c.nota ? { nota: c.nota } : null);
      }
  const racha = pid => {
    let n = 0;
    return idx => {
      n = 0;
      for (let i = idx - 1; i >= 0; i--) {
        if (infoCelda(pid, cols[i]).trabaja) n++;
        else break;
      }
      return n;
    };
  };
  const libre = (p, iso) => {
    const c = celda(p.id, iso);
    return !c || (!c.fila && !SC.norm(c.t || ""));
  };
  const semDe = {};
  for (const s of semanasMes()) for (const i of s.dias) semDe[i] = s;
  const horasSem = (p, iso) => semDe[iso].dias.reduce((n, i) => n + horasInf(infoCelda(p.id, i)), 0);
  cols.forEach((iso, idx) => {
    if (!enMes(iso)) return;
    const d = iso.slice(8);
    const ya = new Set(ps.map(p => (celda(p.id, iso) || {}).fila).filter(Boolean));
    const filas = filasSorteo(d)
      .filter(f => !ya.has(f.id) && !SC.esOjt(f.horario)) // el OJT se asigna a mano
      .map(f => ({ f, req: requisitos(d, f) }));
    const orden = x => (x.req.tipo === "PERCNOTA" ? 0 : x.req.tipo === "TERNA" ? 1 : x.req.tipo === "CARGA" ? 2 : 3);
    filas.sort((a, b) => orden(a) - orden(b) || a.req.t.ini - b.req.t.ini);
    const rachas = Object.fromEntries(ps.map(p => [p.id, racha(p.id)(idx)]));
    const ant = idx > 0 ? cols[idx - 1] : null,
      sig = cols[idx + 1];
    const doce = (p, t) => {
      const a = ant ? infoCelda(p.id, ant) : null;
      if (a && a.t && 1440 + t.ini - a.t.fin < minimo) return false;
      const s = sig ? infoCelda(p.id, sig) : null;
      if (s && s.t && 1440 + s.t.ini - t.fin < minimo) return false;
      return true;
    };
    const puntaje = (p, x) => {
      let s = 0;
      const a = ant ? infoCelda(p.id, ant) : null;
      if (a && a.t) {
        if (SC.up(a.texto).replace(/\s+/g, "") === SC.up(x.f.horario).replace(/\s+/g, "")) s += 100;
        if (a.req && a.req.tipo === x.req.tipo) s += 30;
        const dif = Math.abs(a.t.ini - x.req.t.ini);
        if (dif <= 60) s += 20;
        else if (dif <= 180) s += 10;
      }
      const t = tiposDe(p);
      if (t.includes(x.req.tipo)) s += 15; // primero los de ese grupo
      if (x.req.carga && cargasDe(p).length) s += 5; // y los que solo hacen esa carga
      if (t.includes("TODO")) s -= 2;
      if (evaluar(p, x.req).length) s -= 8; // con avisos (sin cursos registrados) solo si hace falta
      s -= rachas[p.id];
      return s;
    };
    for (const x of filas) {
      const aerosX = aerolineasFila(d, x.f);
      const pcL = progCfg(),
        largo = x.req.t.dur >= pcL.largoHoras * 60;
      const seguidos12 = p => {
        // turnos largos pegados antes y después de este día
        let n = 1;
        for (let i = idx - 1; i >= 0; i--) {
          const t = infoCelda(p.id, cols[i]).t;
          if (t && t.dur >= pcL.largoHoras * 60) n++;
          else break;
        }
        for (let i = idx + 1; i < cols.length; i++) {
          const t = infoCelda(p.id, cols[i]).t;
          if (t && t.dur >= pcL.largoHoras * 60) n++;
          else break;
        }
        return n;
      };
      let cand = auto.filter(
        p =>
          libre(p, iso) &&
          rachas[p.id] < 6 &&
          !noCumple(p, x.req) &&
          doce(p, x.req.t) &&
          !violaRestr(p, iso, x.req.t, { aeros: aerosX }).length &&
          (!largo || seguidos12(p) <= pcL.largosMax)
      );
      if (!cand.length) {
        // corre un descanso: hasta 7 días seguidos
        cand = auto.filter(p => {
          return (
            libre(p, iso) &&
            rachas[p.id] < 7 &&
            !noCumple(p, x.req) &&
            doce(p, x.req.t) &&
            !violaRestr(p, iso, x.req.t, { aeros: aerosX }).length &&
            (!largo || seguidos12(p) <= pcL.largosMax)
          );
        });
      }
      if (!cand.length) continue;
      cand.sort((a, b) => puntaje(b, x) - puntaje(a, x));
      // primero quien lleva menos horas de las que le tocan, para repartir parejo
      const dentro = cand.filter(p => esPercP(p) || horasSem(p, iso) + x.req.t.dur / 60 <= semDe[iso].tope + 1e-6);
      const p = (dentro.length ? dentro : cand)[0],
        nota = (celda(p.id, iso) || {}).nota;
      ponerCelda(p.id, iso, Object.assign({ fila: x.f.id, auto: true }, nota ? { nota } : {}));
    }
  });
  respetarReglas();
  emparejarDias();
  return Object.assign(cuentaAuto(), { sobreTope: pasanTope() });
}

/* ---------- pantalla ---------- */
// Días seleccionados en la plantilla, de la primera celda a la última.
function seleccionadas() {
  const sl = APP.progSel;
  if (!sl) return [];
  if (!sl.hasta) return [sl.iso];
  const cols = columnasProg(),
    a = cols.indexOf(sl.iso),
    b = cols.indexOf(sl.hasta);
  return cols.slice(Math.min(a, b), Math.max(a, b) + 1);
}

// Aplica una acción a todas las celdas seleccionadas de la programación.
function aplicarSel(fn) {
  cambioProg(() => selCeldas().forEach(([pid, iso]) => fn(pid, iso, celda(pid, iso) || {})));
}

// Menú al hacer clic en una celda: descanso, vaciar, escribir y nota.
function menuCelda() {
  document.querySelectorAll(".menu-p").forEach(x => x.remove());
  if (!APP.progMenu || !APP.progSel) return;
  APP.progMenu = false;
  const td = document.querySelector(`td.pc[data-p="${APP.progSel.pid}"][data-iso="${APP.progSel.hasta || APP.progSel.iso}"]`);
  if (!td) return;
  const n = selCeldas().length,
    np = selPids().length;
  const rotosDia = celdasRotas(APP.progSel.iso).length;
  const m = document.createElement("div");
  m.className = `menu-p ${soloLectura() ? "solo-ver" : ""}`;
  const p1 = personas().find(x => x.id === APP.progSel.pid),
    inf1 = infoCelda(APP.progSel.pid, APP.progSel.iso);
  const ligadas = selLigadas(),
    manual1 = n === 1 && !ligadas.length && inf1.tipo === "manual" && !inf1.curso;
  const filaN = inf1.fila ? diaDe(APP.progSel.iso.slice(8)).filas.indexOf(inf1.fila) + 1 : 0;
  const cab =
    n > 1
      ? `${n} celdas seleccionadas${np > 1 ? ` (${np} personas)` : ""}`
      : `${esc(p1 ? p1.nombre : "")} · ${DSEM_L[dowISO(APP.progSel.iso)].slice(0, 3).toLowerCase()} ${+APP.progSel.iso.slice(8)}${inf1.texto ? ` · <b>${esc(inf1.texto)}</b>` : ""}${ligadas.length ? ` · viene del sorteo${filaN ? ` (fila ${filaN})` : ""}` : manual1 ? " · escrito a mano" : ""}`;
  m.innerHTML =
    `<div class="menu-cab">${cab}</div>` +
    `${n === 1 && inf1.fila ? htmlVuelosTurno(APP.progSel.iso.slice(8), inf1.fila) : ""}
    <button data-m="D"><span class="m-tit">D · Descanso</span>${n > 1 ? ` (${n} celdas)` : ""}</button>
    <button data-m="vaciar"><span class="m-tit">${ligadas.length ? "Borrar" : "Vaciar"}</span>` +
    `<span class="m-sub">` +
    `${ligadas.length ? "El sorteo marca la fila como sin asignar para que la revises." : manual1 ? "No viene del sorteo: al borrarlo no se toca el sorteo." : "Deja la celda en blanco."}` +
    `</span></button>
    ${
      ligadas.length
        ? `<button data-m="soloProg" class="m-dest" title="El turno sigue en el sorteo, sin persona y en gris oscuro; no sale como turno sin asignar">` +
          `<span class="m-tit">Borrar solo en programación${ligadas.length > 1 ? ` (${ligadas.length})` : ""}</span>` +
          `<span class="m-sub">El turno sigue en el sorteo, sin persona y en gris oscuro. No sale alerta.</span></button>`
        : ""
    }
    <button data-m="escribir">` +
    `<span class="m-tit">Escribir…</span></button>
    <button data-m="copiar">Copiar <small>Ctrl+C</small></button>
    <button data-m="pegar">Pegar <small>Ctrl+V</small></button>
    <button data-m="nota"><span class="m-tit">Nota…</span>` +
    `</button>
    ${rotosDia ? `<button data-m="rotos" class="m-rojo">Limpiar los turnos borrados de este día (${rotosDia})</button>` : ""}
    <div class="menu-t">Mayús + clic en otra celda para elegir varios días o varias personas</div>`;
  document.body.appendChild(m);
  const r = td.getBoundingClientRect();
  m.style.left = Math.min(r.right + 4, innerWidth - m.offsetWidth - 8) + "px";
  m.style.top = Math.min(r.top, innerHeight - m.offsetHeight - 8) + "px";
  m.onclick = e => {
    const b = e.target.closest("[data-m]");
    if (!b) return;
    m.remove();
    if (b.dataset.m === "D") aplicarSel((pid, iso, c) => ponerCelda(pid, iso, { t: "D", nota: c.nota }));
    else if (b.dataset.m === "vaciar") aplicarSel((pid, iso, c) => ponerCelda(pid, iso, { nota: c.nota }));
    else if (b.dataset.m === "soloProg") borrarSoloProg();
    else if (b.dataset.m === "escribir") escribirCelda(APP.progSel.pid, APP.progSel.iso, true);
    else if (b.dataset.m === "copiar") copiarSel(false);
    else if (b.dataset.m === "pegar") pegarDesdeBoton();
    else if (b.dataset.m === "rotos") limpiarRotos(APP.progSel.iso);
    else {
      const t = $("#notaP");
      if (t) {
        t.focus();
        t.scrollIntoView({ block: "center" });
      }
    }
  };
  setTimeout(
    () =>
      document.addEventListener("pointerdown", function fuera(ev) {
        if (!m.contains(ev.target)) {
          m.remove();
          document.removeEventListener("pointerdown", fuera);
        }
      }),
    0
  );
}

document.addEventListener("keydown", e => {
  if (e.key === "Escape") document.querySelectorAll(".menu-p").forEach(x => x.remove());
});

// "05:30 A 07:00 15:00 A 22:00" -> "05:30–07:00 / 15:00–22:00"
function corto(texto) {
  const h = SC.leerHorario(texto, false, cfg());
  if (!h.valido || !h.horas) return texto;
  const hh = h.horas.map(m => SC.hhmm(m));
  const base = hh.length === 4 ? `${hh[0]}–${hh[1]} / ${hh[2]}–${hh[3]}` : `${hh[0]}–${hh[1]}`;
  const resto = SC.norm(
    SC.up(texto)
      .replace(/\d{1,2}[:.]\d{2}/g, "")
      .replace(/\b(A|Y|-|\/)+\b/g, " ")
      .replace(/[\/\-]+/g, " ")
  );
  if (h.ojt) return `OJT ${base}${resto.replace(/\bOJT\b/, "").trim() ? ` ${SC.norm(resto.replace(/\bOJT\b/, ""))}` : ""}`;
  return resto ? `${base} ${resto}` : base;
}

// Envuelve un cambio de la programación: guarda la copia para Deshacer, guarda y redibuja.
function cambioProg(fn) {
  if (soloLectura()) {
    toast(APP.ver ? "Estás viendo el historial: es solo lectura." : AVISO_CONGELADA);
    render();
    return;
  }
  APP.undo.push({ prog: clon(progRec()) });
  if (APP.undo.length > 60) APP.undo.shift();
  fn();
  recalcularFilasPendientes();
  guardar();
  render();
}

// Etiquetas (grupo o cursos) de una persona, con clic para quitar y [+] para agregar.
function htmlTags(p, campo) {
  const cg = cargasDe(p),
    l =
      campo === "tipos"
        ? (p.tipos || []).flatMap(t => (SC.up(t) === "CARGA" && cg.length ? cg.map(c => `CARGA|${c}`) : [t]))
        : p.cursos || [];
  return (
    l
      .map(
        t =>
          `<span class="tag-p ${campo === "cursos" ? "curso" : ESPECIALES.includes(SC.up(t)) ? "esp" : "tipo"}" title="Clic para quitar" data-quitartag="${esc(t)}" data-campo="${campo}">` +
          `${esc(t.replace("|", " "))}</span>`
      )
      .join("") +
    (campo === "cursos" && !l.length
      ? `<span class="sin-cursos" title="Puede hacer vuelos, con aviso: revisar cursos con el equipo de entrenamientos">sin cursos</span>`
      : "") +
    `<button class="tag-mas" data-mastag="${campo}" title="${campo === "tipos" ? "Agregar grupo de personal" : "Agregar curso"}">+</button>`
  );
}

// Grupo y cursos de una persona en un renglón, debajo del nombre.
function htmlGrupoCursos(p) {
  const g = gruposTxt(p)
      .map(t => t[0] + t.slice(1).toLowerCase())
      .join(", "),
    c = cursosDe(p);
  const r = restriccionesDe(p.id);
  return (
    `${esc(g || "Sin grupo")} · ${c.length ? esc(c.join(" ")) : `<i class="sin-c">sin cursos</i>`}` +
    (r.length
      ? ` · <span title="${esc(r.map(fraseRestr).join("\n"))}">${cuantos(r.length, "restricción", "restricciones")}` + `</span>`
      : "")
  );
}

// Encabezado de los días, con su filtro.
function cabeceraDias(cols, pendientes, fmt, rotos, fil) {
  const cab = cols
    .map(
      iso =>
        `<th class="pd ${enMes(iso) ? "" : "previa"} ${[0, 6].includes(dowISO(iso)) ? "finde" : ""} ${fil[iso] ? "filtrado" : ""}" data-iso="${iso}" title="${enMes(iso) ? "" : "Últimos 7 días del mes anterior: se llenan al importar la programación o a mano"}">
      <button class="fil-b ${fil[iso] ? "on" : ""}" data-fil="${iso}" title="${fil[iso] ? "Este día está filtrado: clic para cambiar el filtro" : "Filtrar por lo que hay este día"}">` +
        (`${fil[iso] ? "⧩" : "▾"}</button>
      <span class="dd">${DSEM_L[dowISO(iso)].slice(0, 3)}</span><b title="${fmt(iso)}">` +
          `${enMes(iso) ? +iso.slice(8) : fmt(iso)}</b>`) +
        `${enMes(iso) && pendientes[iso].length ? `<i class="pend" title="${pendientes[iso].length} turno(s) sin persona">${pendientes[iso].length}</i>` : ""}${
          rotos[iso]
            ? `<i class="rotos" data-rotos="${iso}" title="${rotos[iso]} persona(s) con un turno que ya no está en el sorteo. Clic para limpiar esas celdas.">⌫${rotos[iso]}` +
              `</i>`
            : ""
        }` +
        `</th>`
    )
    .join("");
  return cab;
}

// Texto de una celda: el horario parte la línea en el guion y los partidos van en dos renglones. Con todo el mes a la vista,
// los partidos se escriben sin los ":00" para que quepan (el horario completo sale al pasar el mouse).
function htmlTextoCelda(txt, partido, angosta) {
  if (!partido) return esc(txt).replace(/([–/])/g, "$1<wbr>");
  return esc(angosta ? txt.replace(/:00/g, "") : txt).replace(/\s*\/\s*/, " /<br>");
}

// Las celdas de una persona en la plantilla. Suma en cuenta las que tienen error o aviso.
function celdasDePersona({ cols, celdas, selP, cuenta, selIsos, restrDia, p, semana, angosta }) {
  const tds = cols
    .map(iso => {
      const x = celdas[`${p.id}|${iso}`],
        inf = x.inf,
        c = inf.c || {};
      const r = x.al.some(a => a[0] === "rojo"),
        am = !r && x.al.length;
      if (r) cuenta.rojos++;
      else if (am) cuenta.amarillos++;
      const tipoT =
        inf.tipo === "turno"
          ? inf.req.tipo === "CARGA"
            ? "tc"
            : inf.req.tipo === "PERCNOTA" || inf.req.tipo === "TERNA"
              ? "tp"
              : "tv"
          : "";
      const partido = /\d–\d.*\/.*\d–\d/.test(inf.texto) || (/\d A \d.*\d A \d/.test(inf.texto) && !inf.curso);
      const cls = [
        "pc",
        inf.tipo,
        inf.curso ? "curso" : "",
        inf.tipo === "ausencia" || inf.tipo === "novedad" ? claseNovedad(inf.texto) : "",
        tipoT,
        c.auto ? "auto" : "",
        r ? "err" : am ? (x.al.every(a => /^No tiene cursos registrados/.test(a[1])) ? "warn sin-c" : "warn") : "",
        APP.dzUlt === `${p.id}|${iso}` ? "pop" : "",
        partido ? "partido" : "",
        enMes(iso) ? "" : "previa",
        APP.progSel && selP.includes(p.id) && selIsos.includes(iso) ? "sel" : "",
        c.dAuto ? "d-auto" : "",
        PORTAPAPELES.marcas.has(`${p.id}|${iso}`) ? "copiada" : ""
      ].join(" ");
      const tit = [
        inf.tipo === "manual" ? "Escrito a mano: no ocupa ningún turno del sorteo" : "",
        inf.tipo === "turno"
          ? `${nombreReq(inf.req)} · ${inf.texto}${inf.req.codigos.length ? "\nVuelos: " + inf.req.codigos.join(", ") : ""}${c.auto ? "\nLo puso el validador" : ""}`
          : inf.texto,
        ...x.al.map(a => (a[0] === "rojo" ? "✖ " : "⚠ ") + a[1]),
        c.nota ? "Nota: " + c.nota : "",
        ...(restrDia[`${p.id}|${iso}`] || []).map(r => "Restricción: " + fraseRestr(r))
      ]
        .filter(Boolean)
        .join("\n");
      const vuelos = semana && inf.req ? inf.req.codigos.join(", ") : "";
      const txt = (inf.tipo === "turno" || (inf.tipo === "manual" && !inf.curso) ? corto(inf.texto) : inf.texto) + "";
      return (
        `<td class="${cls}" data-p="${p.id}" data-iso="${iso}" title="${esc(tit)}">` +
        `${htmlTextoCelda(txt, partido, angosta)}${inf.tipo === "manual" && !inf.curso ? `<span class="lapiz"> ✎</span>` : ""}${vuelos ? `<small>${esc(vuelos)}</small>` : ""}${c.nota ? `<i class="nota-i"></i>` : ""}${restrDia[`${p.id}|${iso}`] ? `<i class="restr-i"></i>` : ""}` +
        `</td>`
      );
    })
    .join("");
  return tds;
}

// Bandeja: los turnos del sorteo que aún no tienen persona, debajo de su día.
function htmlBandejaProg(cols, pendientes) {
  // bandeja: los turnos del sorteo de cada día que aún no tienen persona, debajo de su día
  const bandeja = cols
    .map(iso => {
      if (!enMes(iso)) return `<td class="bj previa"></td>`;
      const ord = rq => (rq.tipo === "PERCNOTA" ? 0 : rq.tipo === "TERNA" ? 1 : rq.tipo === "CARGA" ? 2 : 3);
      const chips = pendientes[iso]
        .map(f => ({ f, rq: requisitos(iso.slice(8), f) }))
        .sort((a, b) => ord(a.rq) - ord(b.rq) || a.rq.t.ini - b.rq.t.ini)
        .map(({ f, rq }) => {
          const k = rq.tipo === "CARGA" ? "tc" : rq.tipo === "PERCNOTA" || rq.tipo === "TERNA" ? "tp" : "tv";
          return (
            `<span class="chip-t ${k} ${rq.tipo === "OJT" ? "ojt" : ""} ${APP.dzFila === f.id ? "act" : ""}" data-fila="${f.id}" data-iso="${iso}" title="${esc(`${nombreReq(rq)} · ${f.horario}${rq.codigos.length ? "\nVuelos: " + rq.codigos.join(", ") : ""}\nTócalo para ver quién puede, o arrástralo a una persona de esta columna`)}">` +
            `${esc(corto(f.horario)).replace(/([–/])/g, "$1<wbr>")}</span>`
          );
        })
        .join("");
      return (
        `<td class="bj" data-iso="${iso}"><div class="bj-l">` +
        `${chips || `<span class="bj-ok" title="Todos los turnos de este día tienen persona">✓</span>`}</div>` +
        `</td>`
      );
    })
    .join("");
  return bandeja;
}

// Buscador por nombre de la plantilla.
function bindBuscadorProg() {
  const bq = $("#busqP"); // buscador por nombre: filtra las filas y deja el cursor donde estaba
  if (bq) {
    bq.onclick = e => e.stopPropagation();
    bq.oninput = () => {
      APP.progBuscar = bq.value;
      const pos = bq.selectionStart;
      render();
      const n = $("#busqP");
      if (n) {
        n.focus();
        try {
          n.setSelectionRange(pos, pos);
        } catch (e) {}
      }
    };
  }
}

// Pantalla Programación: encabezado, ajustes, detalle de la celda, plantilla con paneles fijos, contadores y bandeja.
function renderProg(main) {
  if (modoBase() !== 1) {
    APP.capaProg = "oper";
    return renderProgOperacion(main);
  } // modos 2 y 3: no hay proyección (capítulo 41)
  if (APP.progVista === "disponibles") return renderDisponibles(main);
  if (APP.capaProg === "oper" || APP.capaProg === "comp")
    // Operación y Comparar (capítulos 33 y 34)
    return APP.capaProg === "comp" && typeof renderProgComparar === "function"
      ? renderProgComparar(main)
      : renderProgOperacion(main);
  if (!APP.rec.prog) APP.rec.prog = { celdas: {} };
  const V = validarProg();
  const { cols, ps, celdas, porDia, pendientes } = V;
  pintarColoresCasilla();
  const D = turnoSenalado(V), // capítulo 48
    gc = vistaTabla().gc,
    semana = vistaTabla().dias === "7",
    ro = soloLectura(),
    dw = anchoDia(cols.filter(iso => APP.verPrevia || enMes(iso)).length),
    resumen = resumenProg(diasDelMes(), V);
  const fmt = fechaDM;
  const totPend = Object.values(pendientes).reduce((s, l) => s + l.length, 0);
  const rotos = {};
  for (const iso of cols) rotos[iso] = ps.filter(p => celdas[`${p.id}|${iso}`].inf.tipo === "roto").length;
  const fil = APP.progFiltros || {};
  const cab = cabeceraDias(cols, pendientes, fmt, rotos, fil);
  // filtros por día: solo se dibujan las personas que pasan todos los filtros (el número de fila no cambia)
  const psV = ps.filter(p => pasaFiltros(p, celdas));
  APP.progOrden = psV.map(p => p.id);
  const selP = selPids();
  const cuenta = { rojos: 0, amarillos: 0 };
  const selIsos = seleccionadas();
  const restrDia = {}; // restricciones que aplican en cada celda (marca y texto)
  for (const p of ps)
    for (const iso of cols) {
      const l = enMes(iso) ? restriccionesDe(p.id, iso) : [];
      if (l.length) restrDia[`${p.id}|${iso}`] = l;
    }
  const posP = new Map(ps.map((p, i) => [p, i]));
  const filas = psV
    .map(p => {
      const i = posP.get(p);
      const tds = celdasDePersona({ cols, celdas, selP, cuenta, selIsos, restrDia, p, semana, angosta: dw < 60 });
      return (
        `<tr><td class="pn num">${i + 1}</td>` +
        `<td class="pnom" data-editp="${p.id}" title="Clic para editar los datos de la persona"${estiloColorP(p)}>` +
        `<b class="p-color" data-colorp="${p.id}" title="Color de la persona"></b>${esc(p.nombre || "(sin nombre)")}` +
        (gc
          ? `<small>${esc([p.posicion, p.grupo].filter(Boolean).join(" · "))}</small></td>`
          : `<small class="gc-p" data-gcp="${p.id}" title="Clic para marcar el grupo y los cursos">${htmlGrupoCursos(p)}` +
            `</small></td>`) +
        (gc
          ? `<td class="ptipo" data-tagsp="${p.id}">${htmlTags(p, "tipos")}</td><td class="pcur" data-tagsp="${p.id}">` +
            `${htmlTags(p, "cursos")}</td>`
          : "") +
        `${tds}</tr>`
      );
    })
    .join("");
  const fila = (t, k, malo) =>
    `<tr class="cont-p"><td class="pn"></td><td class="pnom" colspan="${gc ? 3 : 1}">${t}</td>` +
    `${cols
      .map(
        iso =>
          `<td class="num ${malo && porDia[iso][k] ? "malo" : ""} ${enMes(iso) ? "" : "previa"}">` +
          `${k === "sinPersona" && !enMes(iso) ? "" : porDia[iso][k]}</td>`
      )
      .join("")}` +
    `</tr>`;
  const bandeja = htmlBandejaProg(cols, pendientes);
  const sel = APP.progSel && celdas[`${APP.progSel.pid}|${APP.progSel.iso}`];
  const pSel = sel && ps.find(p => p.id === APP.progSel.pid);
  const reglas =
    `<div class="cfg-p">Descanso mínimo entre turnos <input type="number" id="cfgDesc" min="0" max="24" step="0.5" value="${progCfg().descansoMin}"> h
    <span title="Más turnos largos seguidos que este número sale en rojo, y la asignación automática no los pone">· Máximo <input type="number" id="cfgLMax" min="1" max="14" step="1" value="${progCfg().largosMax}" style="width:46px"> turnos seguidos de <input type="number" id="cfgLH" min="6" max="16" step="0.5" value="${progCfg().largoHoras}" style="width:52px"> h o más</span>
    <span title="Horas máximas de un turno para las personas PART TIME">· Part time: máximo <input type="number" id="cfgPT" min="1" max="12" step="0.5" value="${progCfg().ptMax}"> h por turno</span>
    ${htmlTope("cfgTope", progCfg())}
    <a href="#" id="bPasos">` +
    `${APP.verPasos ? "Ocultar ayuda" : "¿Cómo funciona?"}</a></div>
  <ol class="pasos-p" ${APP.verPasos ? "" : "hidden"}>
    <li><b>Arma los turnos</b> en el sorteo de cada día.</li>
    <li>Aparecen abajo, sin persona, debajo de su día.</li>
    <li>` +
    `<b>Ubícalos automáticamente</b>, o toca uno: en verde queda quién puede. También puedes arrastrarlo a la persona.</li>
    <li>Ajusta: arrastra una celda a otra persona, devuélvela a la bandeja, o haz doble clic para escribir (D, INC, VAC…). Un curso se escribe así: <b>CURSO JA 8 A 13</b>; si después tuvo turno: <b>CURSO JA 8 A 13 - 13:00 A 17:00</b>.</li>
  </ol>
`;
  main.innerHTML =
    `${avisoHist()}
  ${htmlCabProg(V)}
  ${
    Object.keys(fil).length
      ? `<p class="fil-aviso">` +
        `<b class="filtro-on">Filtro en ${Object.keys(fil).length} día(s): ${psV.length} de ${ps.length} personas</b> <a href="#" id="bSinFiltros">Quitar filtros</a>` +
        `</p>`
      : ""
  }
  ${htmlBarraTabla({ V, D, ro, resumen, reglas: htmlReglasProg(reglas) })}
  <div class="leyenda-p" ${APP.verLeyenda ? "" : "hidden"}>` +
    `<span class="pc tv">Vuelo</span><span class="pc tc">Carga</span><span class="pc tp">Percnota</span>` +
    `<span class="pc tv auto">Puesto por el validador</span><span class="pc manual">Escrito a mano ✎</span>` +
    (`<span class="pc D">D Descanso</span><span class="pc curso">Curso</span>` +
      `<span class="pc n-inc">Incapacidad</span><span class="pc n-vac">Vacaciones</span>` +
      `<span class="pc n-nov">Otra novedad</span>`) +
    `<span class="pc warn">Aviso</span><span class="pc err">Error</span>` +
    `<span class="pc previa">7 días del mes anterior</span>` +
    `</div>
  ${ps.length ? "" : `<div class="panel" style="padding:16px;margin-bottom:12px">Primero agrega las personas de ${esc(nombreUnidad(APP.rec.clave))} con <b>Agregar persona</b>. Quedan guardadas para todos los meses.</div>`}
  <div class="grid-p tb ${APP.verPrevia ? "" : "sin-previa"} ${dw < 60 ? "angosta" : semana ? "semana" : ""} ${gc ? "con-gc" : ""}" id="gridP" style="--dw:${dw}px">` +
    `<table class="prog"><thead><tr><th class="pn">#</th>` +
    (`<th class="pnom">Persona</th>` +
      `${gc ? `<th class="ptipo">Grupo de personal</th><th class="pcur">Cursos</th>` : ""}${cab}</tr></thead>
    <tbody>${filas}</tbody>
    <tbody class="conts">`) +
    `${fila("Personas con turno", "turno")}${fila("Disponibles (sin asignar)", "disp")}${fila("Descansando (D)", "desc")}${fila("Con novedad", "nov")}${fila("Total de personas", "total")}` +
    `</tbody>
    <tfoot><tr class="bandeja" id="bandeja"><td class="pn"></td><td class="pnom" colspan="${gc ? 3 : 1}">` +
    `<b>${totPend ? `Sin persona: ${totPend}` : ps.length ? "Todos con persona" : "Sin personas"}</b>` +
    (`<small>${totPend ? "Toca uno para ver quién puede" : ""}` +
      `</small>
      <button class="btn prim" id="bUbicar" ${!ro && ps.length && totPend ? "" : "disabled"} title="Reparte los turnos sin persona de todo el mes">Ubicar automáticamente</button>`) +
    `<button class="btn claro" data-borrauto ${soloLectura() ? "disabled" : ""} title="Quita solo los turnos y descansos que puso la app. Lo que hiciste a mano se queda">Borrar lo automático</button>` +
    `</td>${bandeja}</tr></tfoot></table>` +
    `</div>
${
  sel
    ? `<div class="det-p panel abajo" id="detP"><div class="det-cuerpo">
       <div class="det-quien"><b>${selP.length > 1 ? `${selP.length} personas` : esc(pSel.nombre)}</b><span>` +
      `${selIsos.length > 1 ? `${fmt(selIsos[0])} a ${fmt(selIsos[selIsos.length - 1])} (${selIsos.length} días)` : `${DSEM_L[dowISO(APP.progSel.iso)][0]}${DSEM_L[dowISO(APP.progSel.iso)].slice(1).toLowerCase()} ${fmt(APP.progSel.iso)}`}${sel.racha ? ` · ${sel.racha} día(s) seguidos` : ""}` +
      `</span></div>
       <div class="det-info"><p>` +
      `${
        sel.inf.tipo === "turno"
          ? `Turno del sorteo <b>${esc(sel.inf.texto)}` +
            `</b> (${esc(nombreReq(sel.inf.req))}${sel.inf.req.codigos.length ? ": " + esc(sel.inf.req.codigos.join(", ")) : ""})${sel.inf.c.auto ? " · lo puso el validador" : ""}`
          : sel.inf.texto
            ? `<b>${esc(sel.inf.texto)}</b>`
            : "Sin asignar"
      }` +
      `</p>
       ${sel.al.map(a => `<p class="${a[0] === "rojo" ? "malo" : "aviso-am"}">${esc(a[1])}</p>`).join("")}
       ${
         sel.inf.tipo === "roto" && rotos[APP.progSel.iso]
           ? `<p><button class="btn claro" id="bRotosDet">Limpiar los turnos borrados de este día (${rotos[APP.progSel.iso]})</button>` +
             `</p>`
           : ""
       }` +
      `</div>
       <textarea id="notaP" rows="2" placeholder="Nota del día">${esc(sel.inf.c.nota || "")}</textarea>
       <div class="det-bot"><button class="btn claro" id="bPEditar">Cambiar turno</button>` +
      `<button class="btn claro" id="bPD">Poner descanso</button>` +
      `<button class="btn claro" id="bPVaciar">Vaciar</button>` +
      `<button class="btn claro" id="bPCopiar" title="Ctrl+C">Copiar</button>` +
      `<button class="btn claro" id="bPPegar" title="Ctrl+V">Pegar</button>` +
      `<button class="btn claro" id="bPCerrar" aria-label="Cerrar el detalle">×</button></div>
     </div></div>`
    : ""
}
`;
  bindProg();
  bindTabsProg();
  bindCabProg();
  bindResumenProg();
  bindColoresCasilla();
  bindGuiaTurno(D);
  $("#detReglas").ontoggle = e => {
    APP.verReglas = e.target.open;
    APP.arribaGrid = 0;
    ajustarAltoGrid();
  };
  if (APP.progDiaMarcado)
    document.querySelectorAll(`#gridP [data-iso="${APP.progDiaMarcado}"]`).forEach(x => x.classList.add("dia-marcado"));
  bindBuscadorProg();
  const g = $("#gridP");
  ajustarAltoGrid();
  if (APP.progScroll) {
    g.scrollLeft = APP.progScroll.x;
    g.scrollTop = APP.progScroll.y;
  }
  marcarFoco();
  pintarQuienPuede(D);
  APP.dzUlt = null;
  menuCelda();
}

/* la plantilla ocupa hasta el borde inferior de la ventana: así solo se desplaza la matriz
   y quedan quietos el encabezado de fechas, las columnas de nombre, grupo y cursos, y la bandeja */
// Medir dónde empieza la tabla obliga al navegador a calcular toda la página en ese momento (lento con muchas
// personas). Se usa la última medida y se corrige después de pintar, cuando medir ya no cuesta.
function ajustarAltoGrid() {
  const g = $("#gridP");
  if (!g) return;
  const poner = arriba => {
    g.style.height = Math.max(330, window.innerHeight - arriba - 16 - (($("#detP") || {}).offsetHeight || 0) - 8) + "px";
  }; // deja ver la franja de detalle de abajo
  if (APP.arribaGrid) poner(APP.arribaGrid);
  window.scrollTo(0, 0);
  requestAnimationFrame(() => {
    const x = $("#gridP");
    if (x !== g) return;
    const arriba = g.getBoundingClientRect().top + window.scrollY;
    if (!APP.arribaGrid || Math.abs(arriba - APP.arribaGrid) > 1) {
      APP.arribaGrid = arriba;
      poner(arriba);
    }
  });
}

let tAncho = null;

window.addEventListener("resize", () => {
  if (APP.dia === "PROG") {
    ajustarAltoGrid();
    clearTimeout(tAncho);
    tAncho = setTimeout(() => $("#gridP.tb") && !$("dialog[open]") && render(), 150); // los días se reparten el ancho nuevo
  }
});

/* celda de foco: fila y columna de la celda seleccionada resaltadas */
function marcarFoco() {
  const g = $("#gridP");
  if (!g) return;
  g.querySelectorAll(".foco-f,.foco-c,.foco-x").forEach(x => x.classList.remove("foco-f", "foco-c", "foco-x"));
  if (APP.focoP === false || !APP.progSel) return;
  const { pid, iso } = APP.progSel,
    hasta = APP.progSel.hasta || iso;
  const td = g.querySelector(`td.pc[data-p="${pid}"][data-iso="${iso}"]`);
  if (!td) return;
  td.parentElement.classList.add("foco-f");
  const [a, b] = [iso, hasta].sort();
  g.querySelectorAll("[data-iso]").forEach(x => {
    if (x.dataset.iso >= a && x.dataset.iso <= b && !x.classList.contains("chip-t")) x.classList.add("foco-c");
  });
  const sp = selPids();
  g.querySelectorAll("td.pc").forEach(x => {
    if (sp.includes(x.dataset.p) && x.dataset.iso >= a && x.dataset.iso <= b) x.classList.add("foco-x");
  });
}

// Botón Ubicar turnos: pregunta el método, reparte y cuenta cómo quedó.
async function ventanaRepartir() {
  const html =
    `<p>La herramienta reparte entre las personas los turnos que faltan de todo el mes. Respeta el tipo de personal, los cursos y el part time; deja 12 h de descanso entre un turno y el del día siguiente; y en percnota, el ciclo de 2 días, 2 noches y 2 libres.</p>
      <label class="fila-f">` +
    `<input type="radio" name="metodo" value="opt" checked> <b>Repartir lo mejor posible</b>: revisa muchas combinaciones de todo el mes. Tarda hasta
        <select id="optSeg">` +
    `<option value="30">30 s</option><option value="60" selected>1 min</option><option value="180">3 min</option>` +
    `</select></label>
      <label class="fila-f">` +
    `<input type="radio" name="metodo" value="rapido"> <b>Rápido</b>: decide día por día; no garantiza la mejor combinación.</label>
      <p class="nota">Lo que pusiste o moviste a mano no se toca. Lo que había puesto el validador antes se vuelve a calcular. Después puedes mover o escribir lo que necesites.</p>`;
  let metodo = "opt",
    seg = 60;
  const pr = dialogo("Ubicar turnos automáticamente", html, [{ t: "Cancelar" }, { t: "Ubicar", prim: true }]);
  document.querySelectorAll('input[name="metodo"]').forEach(
    x =>
      (x.onchange = () => {
        metodo = x.value;
      })
  );
  $("#optSeg").onchange = e => {
    seg = +e.target.value;
  };
  if ((await pr) !== 1) return;
  let r;
  if (metodo === "rapido") {
    cambioProg(() => {
      r = ubicarPersonas();
    });
  } else {
    const b = $("#bUbicar");
    b.disabled = true;
    b.textContent = `Calculando… (hasta ${seg} s)`;
    const antes = clon(progRec());
    try {
      r = await ubicarOptimo(seg, (i, n) => {
        b.textContent = `Calculando semana ${i} de ${n}…`;
      });
    } catch (e) {
      console.error(e);
      b.disabled = false;
      toast(`No se pudo repartir de la mejor forma (${e.message}). Prueba la opción rápida.`);
      render();
      return;
    }
    APP.undo.push({ prog: antes });
    if (APP.undo.length > 60) APP.undo.shift();
    guardar();
    render();
  }
  toast(
    `${r.puestos} turnos ubicados${r.corridos ? `, ${r.corridos} con descanso corrido` : ""}${r.sinPersona ? `; ${r.sinPersona} siguen sin persona disponible` : ""}${r.sobreTope ? `; ${r.sobreTope} persona(s) pasan de ${progCfg().topeSemana} h ${progCfg().porSemana ? "en alguna semana" : "por semana en promedio"} (en rojo)` : ""}${r.metodo ? ` · ${r.metodo === "HiGHS" ? "repartido lo mejor posible" : "se usó la opción rápida, que dio mejor resultado"} (${r.segundos} s)` : ""}.`
  );
}

// Clic en la plantilla: filtros, nombres, días, turnos de la bandeja y celdas.
function clicEnPlantilla(e) {
  const fb = e.target.closest("[data-fil]");
  if (fb) {
    e.stopPropagation();
    abrirFiltro(fb.dataset.fil, fb);
    return;
  }
  const ro = e.target.closest("[data-rotos]");
  if (ro) {
    e.stopPropagation();
    limpiarRotos(ro.dataset.rotos);
    return;
  }
  const co = e.target.closest("[data-colorp]");
  if (co) {
    e.stopPropagation();
    elegirColorP(co.dataset.colorp, e.clientX, e.clientY);
    return;
  }
  const gcp = e.target.closest("[data-gcp]");
  if (gcp) {
    agregarTag(gcp.dataset.gcp);
    return;
  }
  const ed = e.target.closest("[data-editp]");
  if (ed) {
    editarPersona(ed.dataset.editp);
    return;
  }
  const qt = e.target.closest("[data-quitartag]");
  if (qt) {
    const p = personas().find(x => x.id === qt.closest("[data-tagsp]").dataset.tagsp);
    const k = qt.dataset.campo,
      [t0, carga] = qt.dataset.quitartag.split("|");
    if (carga) p.cargas = cargasDe(p).filter(c => c !== carga);
    if (!carga || !p.cargas.length) p[k] = (p[k] || []).filter(t => t !== t0);
    if (k === "tipos" && !p.tipos.length) p.tipos = ["TODO"];
    guardarReglas();
    render();
    return;
  }
  const mt = e.target.closest("[data-mastag]");
  if (mt) {
    agregarTag(mt.closest("[data-tagsp]").dataset.tagsp, mt.dataset.mastag);
    return;
  }
}

// Pone un turno en una persona. origen: { iso, fila } si viene de la lista, o { iso, pid } si lo tenía otra persona (si las dos
// tienen algo ese día, se intercambian). Devuelve si se puso.
function ponerTurnoEn(origen, pid) {
  const iso = origen.iso;
  if (origen.pid === pid) return false;
  const dc = celda(pid, iso);
  if (!origen.pid && dc && (dc.fila || (SC.norm(dc.t || "") && !dc.auto))) {
    toast("Esa persona ya tiene algo ese día. Vacía la celda o suelta el turno en otra persona.");
    return false;
  }
  cambioProg(() => {
    const notaDst = (dc || {}).nota;
    if (origen.pid) {
      // mover / intercambiar entre personas
      const oc = celda(origen.pid, iso);
      ponerCelda(
        origen.pid,
        iso,
        dc && (dc.fila || dc.t) ? Object.assign({}, dc, { auto: false, dAuto: false, nota: oc.nota }) : { nota: oc.nota }
      );
      ponerCelda(pid, iso, Object.assign({}, oc, { auto: false, dAuto: false, nota: notaDst }));
    } else ponerCelda(pid, iso, { fila: origen.fila, auto: false, nota: notaDst });
  });
  const x = validarProg().celdas[`${pid}|${iso}`];
  const r = x && x.al.find(a => a[0] === "rojo");
  if (r) toast("Quedó con error: " + r[1]);
  return true;
}

// Arrastra un turno de la bandeja, o una celda, hasta la persona donde se suelta. Sin mover, solo selecciona.
function arrastrarTurno(g, guardaScroll, e) {
  const chip = e.target.closest(".chip-t"),
    td = e.target.closest("td.pc");
  if ((!chip && !td) || e.button !== 0) return;
  const origen = chip ? { fila: chip.dataset.fila, iso: chip.dataset.iso } : { pid: td.dataset.p, iso: td.dataset.iso };
  const x0 = e.clientX,
    y0 = e.clientY;
  let fant = null,
    senalado = null;
  const limpiar = () => document.querySelectorAll(".pc.sobre,.bj.sobre,.pd.sobre").forEach(x => x.classList.remove("sobre"));
  const mover = ev => {
    if (!fant && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
    if (!fant) {
      if (td && !celda(origen.pid, origen.iso)) {
        quitar();
        return;
      }
      fant = document.createElement("div");
      fant.className = "fant-p";
      fant.textContent = (chip || td).textContent.trim().slice(0, 40);
      document.body.appendChild(fant);
      const th = g.querySelector(`th.pd[data-iso="${origen.iso}"]`);
      if (th) th.classList.add("sobre");
      // mientras se arrastra se ve quién puede con ese turno
      const fila = chip ? origen.fila : (celda(origen.pid, origen.iso) || {}).fila;
      if (fila) {
        senalado = APP.dzFila;
        APP.dzFila = fila;
        pintarQuienPuede(datosArmarDia(origen.iso.slice(8)));
        APP.dzFila = senalado;
      }
    }
    fant.style.left = ev.clientX + 12 + "px";
    fant.style.top = ev.clientY - 10 + "px";
    document.querySelectorAll(".pc.sobre,.bj.sobre").forEach(x => x.classList.remove("sobre"));
    const bajo = document.elementFromPoint(ev.clientX, ev.clientY);
    const dst = bajo && (bajo.closest("td.pc") || bajo.closest("td.bj"));
    if (dst && dst.dataset.iso === origen.iso) dst.classList.add("sobre");
    // desplaza la tabla si el puntero está en el borde
    const r = g.getBoundingClientRect();
    if (ev.clientY < r.top + 40) g.scrollTop -= 18;
    else if (ev.clientY > r.bottom - 40) g.scrollTop += 18;
  };
  const quitar = () => {
    removeEventListener("pointermove", mover);
    removeEventListener("pointerup", soltar);
    if (fant) fant.remove();
    limpiar();
  };
  const soltar = ev => {
    const movio = !!fant;
    quitar();
    if (!movio) {
      if (chip) {
        guardaScroll();
        senalarTurno(origen.fila, origen.iso);
      } else if (td.classList.contains("puede") && !ev.shiftKey && !soloLectura()) {
        guardaScroll();
        asignarSenalado(turnoSenalado(validarProg()), td.dataset.p);
      } else if (td) {
        if (ev.shiftKey && APP.progSel)
          APP.progSel = { pid: APP.progSel.pid, iso: APP.progSel.iso, hasta: td.dataset.iso, pidHasta: td.dataset.p };
        else APP.progSel = { pid: td.dataset.p, iso: td.dataset.iso };
        APP.progMenu = true;
        guardaScroll();
        render();
      }
      return;
    }
    const bajo = document.elementFromPoint(ev.clientX, ev.clientY);
    const dst = bajo && bajo.closest("td.pc"),
      aBandeja = bajo && bajo.closest("#bandeja");
    if (aBandeja && td) {
      cambioProg(() => ponerCelda(origen.pid, origen.iso, { nota: (celda(origen.pid, origen.iso) || {}).nota }));
      return;
    }
    guardaScroll();
    if (dst && dst.dataset.iso !== origen.iso) toast("Ese turno es de otro día: suéltalo en la columna de su mismo día.");
    else if (dst && ponerTurnoEn(origen, dst.dataset.p)) return;
    render(); // quita las marcas de quién puede
  };
  addEventListener("pointermove", mover);
  addEventListener("pointerup", soltar);
}

// Botones y menús que son los mismos en la tabla, en el día y en el mes.
function bindAccionesProg() {
  $("#bAddPersona").onclick = () => editarPersona(null);
  $("#bAddTurno").onclick = () => agregarTurno();
  if ($("#bUbicar")) $("#bUbicar").onclick = () => ventanaRepartir();
  $("#bExpProg").onclick = exportarProg;
  $("#bDescAuto").onclick = ponerDescansos;
  $("#bDescQuitar").onclick = quitarDescansosAuto;
  $("#bImpProg").onclick = () => $("#fProg").click();
  $("#bBorrarProg").onclick = borrarProgMes;
  document.querySelectorAll("[data-borrauto]").forEach(b => (b.onclick = borrarAutomatico));
  $("#bPersonal").onclick = menuPersonal;
}

// Conecta los eventos de la Programación: ubicar, importar, exportar, clics en celdas y etiquetas, arrastre desde la bandeja.
function bindProg() {
  const g = $("#gridP");
  $("#cfgFoco").onchange = e => {
    APP.focoP = e.target.checked;
    marcarFoco();
  };
  document.querySelectorAll("[data-dias]").forEach(b => (b.onclick = () => ponerVistaTabla({ dias: b.dataset.dias })));
  $("#cfgGC").onchange = e => ponerVistaTabla({ gc: e.target.checked });
  $("#bTurnoDia").onclick = () => agregarTurno();
  $("#bPasos").onclick = ev => {
    ev.preventDefault();
    APP.verPasos = !APP.verPasos;
    render();
  };
  const guardaScroll = () => {
    APP.progScroll = { x: g.scrollLeft, y: g.scrollTop };
  };
  g.addEventListener("scroll", guardaScroll);
  bindAccionesProg();
  const cfgN = (k, el) =>
    (el.onchange = () => {
      const v = +el.value;
      if (!(v >= 0)) return;
      APP.reglas.progCfg = Object.assign({}, APP.reglas.progCfg || {}, { [k]: v });
      guardarReglas();
      render();
    });
  cfgN("descansoMin", $("#cfgDesc"));
  cfgN("ptMax", $("#cfgPT"));
  cfgN("largosMax", $("#cfgLMax"));
  cfgN("largoHoras", $("#cfgLH"));
  bindTope("cfgTope", baseLimites());

  const sf = $("#bSinFiltros");
  if (sf)
    sf.onclick = e => {
      e.preventDefault();
      APP.progFiltros = {};
      render();
    };
  if ($("#bRotosDet")) $("#bRotosDet").onclick = () => limpiarRotos(APP.progSel.iso);
  if ($("#bPCopiar")) $("#bPCopiar").onclick = () => copiarSel(false);
  if ($("#bPPegar")) $("#bPPegar").onclick = () => pegarDesdeBoton();
  g.addEventListener("click", e => {
    return clicEnPlantilla(e);
  });
  g.addEventListener("dblclick", e => {
    const td = e.target.closest("td.pc");
    if (td) escribirCelda(td.dataset.p, td.dataset.iso);
  });
  const nota = $("#notaP");
  if (nota)
    nota.onchange = () => {
      const { pid, iso } = APP.progSel;
      cambioProg(() => {
        ponerCelda(pid, iso, Object.assign({}, celda(pid, iso) || {}, { nota: SC.norm(nota.value) || undefined }));
      });
    };
  if ($("#bPD")) $("#bPD").onclick = () => aplicarSel((pid, iso, c) => ponerCelda(pid, iso, { t: "D", nota: c.nota }));
  if ($("#bPVaciar")) $("#bPVaciar").onclick = () => aplicarSel((pid, iso, c) => ponerCelda(pid, iso, { nota: c.nota }));
  if ($("#bPEditar")) $("#bPEditar").onclick = () => escribirCelda(APP.progSel.pid, APP.progSel.iso, true);
  if ($("#bPCerrar"))
    $("#bPCerrar").onclick = () => {
      APP.progSel = null;
      render();
    };
  // arrastrar: turnos de la bandeja y celdas
  g.addEventListener("pointerdown", e => {
    return arrastrarTurno(g, guardaScroll, e);
  });
}

// Pide un texto y lo escribe en la celda o celdas seleccionadas (D, VAC, un horario o una novedad).
async function escribirCelda(pid, iso, varios) {
  const c = celda(pid, iso) || {};
  const inf = infoCelda(pid, iso);
  const html = `<p>Escribe un horario (05:30 A 15:30, partido o con notas como PAX), <b>D</b> para descanso, o una novedad (INC, VACACIONES, CURSO…). Vacío = sin asignar.</p>
    <input id="txtP" style="width:100%;padding:6px" value="${esc(inf.tipo === "turno" ? "" : c.t || "")}" placeholder="${esc(inf.tipo === "turno" ? "Hoy tiene el turno " + inf.texto + " del sorteo" : "")}">`;
  if ((await dialogo("Escribir en la celda", html, [{ t: "Cancelar" }, { t: "Guardar", prim: true }])) !== 1) return;
  const t = SC.norm($("#txtP").value);
  const lista = varios ? selCeldas() : [[pid, iso]];
  cambioProg(() =>
    lista.forEach(([q, x]) => {
      const cx = celda(q, x) || {};
      const ix = infoCelda(q, x);
      ponerCelda(q, x, t ? { t: SC.up(t) === "D" ? "D" : t, nota: cx.nota } : ix.tipo === "turno" ? cx : { nota: cx.nota });
    })
  );
}

// Las casillas para marcar el grupo (con las aerolíneas de la carga) o los cursos de una persona. Salen en la ventana de
// grupo y cursos y en la de editar la persona.
function htmlMarcarGC(p, campo) {
  const caja = (que, t, si) =>
    `<label class="fila-f" style="display:inline-flex;margin:2px 10px 2px 0">` +
    `<input type="checkbox" data-gc="${que}" value="${esc(t)}" ${si ? "checked" : ""}> ${esc(t)}</label>`;
  if (campo === "tipos") {
    const T = tiposDe(p),
      cg = cargasDe(p);
    return (
      `<p><b>Grupo de personal</b><br>${TIPOS_TODOS.map(t => caja("tipos", t, T.includes(t))).join("")}</p>` +
      `<div id="gcCarga" ${T.includes("CARGA") ? "" : "hidden"}><p><b>¿De qué carga?</b><br>${aerolineasCarga()
        .map(c => caja("cargas", c, cg.includes(c)))
        .join("")}</p>` +
      (`<label>Agregar otra aerolínea <input id="cargaNueva" style="width:200px;padding:5px" placeholder="Ej. AEROMEXICO">` +
        `</label>`) +
      (`<p class="nota">Solo recibe turnos de carga de las que marques. Sin ninguna, puede hacer cualquier carga.</p>` +
        `</div>`) +
      `<p class="nota">TODO = puede hacer cualquier turno. Con CARGA, PERCNOTA o TERNA, la asignación automática solo le pone turnos de ese grupo (a mano se puede otro, y sale la observación). SUPERVISOR y NO OPERATIVO no reciben turnos automáticos. PART TIME = turnos de máximo ${progCfg().ptMax} h.</p>`
    );
  }
  const C = cursosDe(p),
    lista = [...new Set([...cursosConocidos(), ...personas().flatMap(cursosDe)])].sort();
  return (
    `<p><b>Cursos</b><br>${lista.map(t => caja("cursos", t, C.includes(t))).join("")}</p>` +
    `<label>Otro curso <input id="tagNueva" style="width:200px;padding:5px" placeholder="Ej. AEROMEXICO"></label>` +
    `<p class="nota">Sin cursos, la persona puede hacer vuelos, pero sale el aviso "revisar cursos con el equipo de entrenamientos".</p>`
  );
}

// Las aerolíneas de la carga se ven solo si está marcado CARGA.
function bindMarcarGC() {
  const c = $('#dlgCuerpo [data-gc="tipos"][value="CARGA"]');
  if (c) c.onchange = () => ($("#gcCarga").hidden = !c.checked);
}

// Pasa a la persona lo que se marcó en las casillas que estén en la ventana.
function leerMarcarGC(p) {
  const cu = $("#dlgCuerpo"),
    marcadas = q => [...cu.querySelectorAll(`[data-gc="${q}"]:checked`)].map(c => c.value),
    nuevas = id =>
      (cu.querySelector(id) ? SC.up(SC.norm(cu.querySelector(id).value)).split(/[,;]+/) : []).map(x => x.trim()).filter(Boolean);
  if (cu.querySelector('[data-gc="tipos"]')) {
    const t = marcadas("tipos");
    p.tipos = t.some(x => TIPOS_P.includes(x)) ? t.filter(x => x !== "TODO") : t.length ? t : ["TODO"];
    p.cargas = p.tipos.includes("CARGA") ? [...new Set([...marcadas("cargas"), ...nuevas("#cargaNueva")])] : [];
    if (!p.cargas.length) delete p.cargas;
  }
  if (cu.querySelector('[data-gc="cursos"]'))
    p.cursos = [...new Set([...marcadas("cursos"), ...nuevas("#tagNueva").flatMap(x => x.split("-").filter(Boolean))])];
}

// Ventana para marcar el grupo, los cursos o las dos cosas de una persona.
async function agregarTag(pid, campo) {
  const p = personas().find(x => x.id === pid),
    campos = campo ? [campo] : ["tipos", "cursos"];
  const r = dialogo(
    `${campo ? (campo === "tipos" ? "Grupo de personal" : "Cursos") : "Grupo y cursos"} de ${p.nombre || "la persona"}`,
    campos.map(c => htmlMarcarGC(p, c)).join(""),
    [{ t: "Cancelar" }, { t: "Guardar", prim: true }]
  );
  bindMarcarGC();
  if ((await r) !== 1) return;
  leerMarcarGC(p);
  guardarReglas();
  render();
}

// Pasa a la persona lo que está escrito en la ventana. Sin nombre no cambia nada y devuelve false.
function leerPersona(p) {
  const cu = $("#dlgCuerpo"),
    datos = Object.fromEntries([...cu.querySelectorAll("input[data-k]")].map(i => [i.dataset.k, SC.norm(i.value)]));
  if (!datos.nombre) return false;
  Object.assign(p, datos);
  const colP = cu.querySelector('[name="colP"]:checked');
  if (colP && colP.value) p.color = colP.value;
  else if (colP) delete p.color;
  leerMarcarGC(p);
  return true;
}

// Formulario para crear o editar una persona (datos, grupo, cursos, part time, baja).
async function editarPersona(pid) {
  const p = pid ? personas().find(x => x.id === pid) : { id: uid(), tipos: ["TODO"], cursos: [] };
  const campos = [
    ["codigo", "Código empresarial"],
    ["cedula", "Cédula"],
    ["nombre", "Apellidos y nombre"],
    ["ceco", "CECO"],
    ["obs", "Observaciones"],
    ["contrato", "Tipo de contrato"],
    ["grupo", "Grupo"],
    ["posicion", "Posición"]
  ];
  const html =
    campos
      .map(
        ([k, l]) =>
          `<label>${l}</label>` +
          `<input data-k="${k}" value="${esc(p[k] || "")}" style="width:100%;padding:5px;margin-bottom:6px">`
      )
      .join("") +
    (`<label>Color</label><div class="col-p">` +
      `${COLORES_P.map(
        ([c, n]) =>
          `<label title="${n}"><input type="radio" name="colP" value="${c}" ${(p.color || "") === c ? "checked" : ""}>` +
          `<span style="background:${c || "#fff"}">${c ? "" : "∅"}</span></label>`
      ).join("")}` +
      `</div>`) +
    htmlMarcarGC(p, "tipos") +
    htmlMarcarGC(p, "cursos") +
    (pid ? htmlRestrPersona(pid) : "");
  setTimeout(() => {
    bindMarcarGC();
    bindRestrPersona(pid, () => leerPersona(p));
  }, 0);
  const bot = pid
    ? [{ t: "Cancelar" }, { t: "Dar de baja" }, { t: "Guardar", prim: true }]
    : [{ t: "Cancelar" }, { t: "Agregar", prim: true }];
  const r = await dialogo(pid ? "Editar persona" : "Agregar persona", html, bot);
  if (r <= 0) return;
  if (pid && r === 1) {
    if (
      (await dialogo(
        "Dar de baja",
        `<p>${esc(p.nombre)} deja de aparecer en la programación de este y los próximos meses. Sus datos no se borran.</p>`,
        [{ t: "Cancelar" }, { t: "Dar de baja", prim: true }]
      )) !== 1
    )
      return;
    p.baja = new Date().toISOString();
    guardarReglas();
    render();
    return;
  }
  if (!leerPersona(p)) {
    toast("Falta el nombre.");
    return;
  }
  if (!pid) personas().push(p);
  guardarReglas();
  render();
}

// Exporta la programación del mes a Excel.
// Primero se escogen los días (todo el mes, una quincena o un rango); al terminar dice cuántos turnos del sorteo
// quedaron sin persona en esos días.
async function exportarProg() {
  const dias = diasDelMes(),
    n = dias.length;
  const html =
    `<p>¿Qué días quieres exportar?</p>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px">Desde el día <input type="number" id="exDesde" min="1" max="${n}" value="1" style="width:64px"> hasta el día <input type="number" id="exHasta" min="1" max="${n}" value="${n}" style="width:64px">` +
    `</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">` +
    `<button type="button" class="btn claro mini" data-exr="1-${n}">Todo el mes</button>` +
    `<button type="button" class="btn claro mini" data-exr="1-15">Primera quincena (1–15)</button>` +
    `<button type="button" class="btn claro mini" data-exr="16-${n}">Segunda quincena (16–${n})</button>` +
    `</div>
    <p class="nota">Si exportas todo el mes, el archivo trae también los últimos días del mes anterior, como hasta ahora.</p>`;
  const pr = dialogo("Exportar programación", html, [{ t: "Cancelar" }, { t: "Exportar", prim: true }]);
  setTimeout(
    () =>
      document.querySelectorAll("[data-exr]").forEach(
        b =>
          (b.onclick = () => {
            const [a, z] = b.dataset.exr.split("-");
            $("#exDesde").value = a;
            $("#exHasta").value = z;
          })
      ),
    0
  );
  if ((await pr) !== 1) return;
  let a = Math.min(n, Math.max(1, Math.round(+$("#exDesde").value || 1))),
    z = Math.min(n, Math.max(1, Math.round(+$("#exHasta").value || n)));
  if (z < a) [a, z] = [z, a];
  const todo = a === 1 && z === n;
  const rango = todo
    ? null
    : { desde: fechaISO(APP.rec.mes, String(a).padStart(2, "0")), hasta: fechaISO(APP.rec.mes, String(z).padStart(2, "0")) };
  const buf = await libroProg(rango);
  // un solo archivo por mes: queda con este rango y se rehace solo con cada cambio (carpeta PROYECCION PROGRAMACION)
  APP.rec.expProg = rango;
  guardar();
  await entregar(
    buf,
    nombreProg(APP.rec),
    carpetaProg(APP.rec),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
  // turnos del sorteo sin persona en los días exportados
  const V = validarProg();
  const isos = V.cols.filter(iso => enMes(iso) && (!rango || (iso >= rango.desde && iso <= rango.hasta)));
  const porDia = isos.map(iso => ({ iso, l: V.pendientes[iso] || [] })).filter(x => x.l.length);
  const total = porDia.reduce((s, x) => s + x.l.length, 0);
  const tipoDe = (iso, f) => (requisitos(iso.slice(8), f).tipo || "").toLowerCase().replace("agente de vuelo", "vuelo");
  const detalle = porDia
    .map(x => {
      const c = {};
      x.l.forEach(f => {
        const t = tipoDe(x.iso, f);
        c[t] = (c[t] || 0) + 1;
      });
      return (
        `<tr><td>${esc(DSEM_L[dowISO(x.iso)].slice(0, 3).toLowerCase())} ${+x.iso.slice(8)}</td><td class="num"><b>` +
        `${x.l.length}</b></td><td>${esc(
          Object.entries(c)
            .map(([t, k]) => `${k} de ${t}`)
            .join(", ")
        )}</td></tr>`
      );
    })
    .join("");
  await dialogo(
    "Programación exportada",
    `<p>Se exportó ${todo ? "todo el mes" : `del día ${a} al ${z}`} en <b>` +
      `${esc(CARPETA.ok ? carpetaProg(APP.rec) + "/" : "")}${esc(nombreProg(APP.rec))}` +
      `</b>. Ese mismo archivo se actualiza solo con cada cambio, con estos días.</p>
    ${
      total
        ? `<p class="rojo-t" style="font-size:15px">` +
          `<b>Quedaron ${total} turno(s) del sorteo sin persona</b> en ${porDia.length} día(s):</p>
      <div style="max-height:300px;overflow:auto"><table class="t-pend"><thead><tr><th>Día</th>` +
          `<th>Sin persona</th><th>De qué</th></tr></thead><tbody>${detalle}</tbody></table></div>`
        : `<p style="color:#1f5c37;font-size:15px"><b>Todos los turnos del sorteo de esos días tienen persona.</b></p>`
    }`,
    [{ t: "Entendido", prim: true }]
  );
}

// Libro ExcelJS de la programación: una fila por persona y una columna por día, con contadores y notas.
async function libroProg(rango = null) {
  const V0 = validarProg();
  // con un rango de días se exportan solo esas columnas (y la cobertura y los descansos de esos días)
  const V = rango
    ? Object.assign({}, V0, {
        cols: V0.cols.filter(iso => iso >= rango.desde && iso <= rango.hasta),
        casos: V0.casos.filter(c => c.iso >= rango.desde && c.iso <= rango.hasta)
      })
    : V0;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`PROG_${sufijoUnidad()}`.slice(0, 31), { views: [{ state: "frozen", xSplit: 9, ySplit: 2 }] });
  const enc = [
    "CODIGO EMPRESARIAL",
    "CEDULA",
    "APELLIDOS Y NOMBRE ",
    "CECO",
    "OBSERVACIONES",
    "TIPO DE CONTRATO",
    "GRUPO",
    "POSICIÓN",
    "HABILITACIONES/CURSOS"
  ];
  const anchos = [16, 13, 34, 16, 30, 14, 16, 18, 22];
  anchos.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });
  V.cols.forEach((iso, j) => {
    ws.getColumn(10 + j).width = 15;
    const c1 = ws.getRow(1).getCell(10 + j);
    c1.value = new Date(iso + "T00:00:00Z");
    c1.numFmt = "dd/mm/yyyy";
    ws.getRow(2).getCell(10 + j).value = DSEM_L[dowISO(iso)];
  });
  enc.forEach((t, i) => {
    ws.getRow(2).getCell(i + 1).value = t;
  });
  for (const r of [1, 2])
    ws.getRow(r).eachCell(c => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = relleno(C.marino);
      c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    });
  V.ps.forEach((p, i) => {
    const row = ws.getRow(3 + i);
    [
      p.codigo,
      p.cedula,
      p.nombre,
      p.ceco,
      p.obs,
      p.contrato,
      cargasDe(p).length ? gruposTxt(p).join("/") : p.grupo || (p.tipos || []).join("/"),
      p.posicion,
      (p.cursos || []).join("-")
    ].forEach((v, k) => {
      row.getCell(k + 1).value = v || null;
    });
    if (p.color)
      row.getCell(3).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF" + p.color.slice(1).toUpperCase() } };
    V.cols.forEach((iso, j) => {
      const x = V.celdas[`${p.id}|${iso}`],
        cel = row.getCell(10 + j);
      cel.value = x.inf.texto || null;
      cel.alignment = { horizontal: "center" };
      if (x.inf.tipo === "D") {
        cel.fill = relleno("FFFFC000");
        cel.font = { bold: true, color: { argb: "FF5A3D00" } };
      } // descanso: amarillo anaranjado
      const notas = [x.inf.c && x.inf.c.nota, ...x.al.filter(a => a[0] === "rojo").map(a => a[1])].filter(Boolean);
      if (notas.length) cel.note = notas.join("\n");
    });
  });
  const base = 3 + V.ps.length + 2;
  [
    ["TURNOS DISPONIBLES", "disp"],
    ["DESCANSOS DEL DÍA", "desc"],
    ["PERSONAS CON TURNO", "turno"],
    ["CON NOVEDAD", "nov"],
    ["TURNOS DEL SORTEO SIN PERSONA", "sinPersona"]
  ].forEach(([t, k], i) => {
    const row = ws.getRow(base + i);
    row.getCell(3).value = t;
    row.getCell(3).font = { bold: true };
    V.cols.forEach((iso, j) => {
      row.getCell(10 + j).value = k === "sinPersona" && !enMes(iso) ? null : V.porDia[iso][k];
      row.getCell(10 + j).alignment = { horizontal: "center" };
    });
  });
  hojasCoberturaExcel(wb, V); // hojas COBERTURA y DESCANSOS (capítulo 21)
  return bytesExcel(wb);
}

/* ---------- importar la programación actual (Excel) ---------- */
// Texto de la columna GRUPO → grupos de personal de la app. "PERNOCTA" y "PERCNOTA" son lo mismo.
function grupoATipos(g) {
  const u = SC.up(g || "");
  if (!u) return ["TODO"];
  const t = [];
  if (/PERNOCTA|PERCNOTA/.test(u)) t.push("PERCNOTA");
  if (/SUPERVISOR/.test(u)) t.push("SUPERVISOR");
  if (/CARGA/.test(u)) t.push("CARGA");
  if (/\bTERNAS?\b/.test(u)) t.push("TERNA");
  if (/NO OPERATIVO/.test(u)) t.push("NO OPERATIVO");
  if (/VUELO/.test(u) && !t.some(x => TIPOS_P.includes(x))) t.push("AGENTE DE VUELO");
  if (/\bTODO\b/.test(u) && !t.some(x => TIPOS_P.includes(x))) t.push("TODO");
  if (/PART ?TIME|MEDIO TIEMPO/.test(u)) t.push("PART TIME");
  return t.some(x => x !== "PART TIME") ? t : ["TODO", ...t];
}

// Aerolíneas de carga escritas en la columna GRUPO ("CARGA COPA/CARGA LATAM"). Si dice solo CARGA, quedan las que ya tenía.
function ponerCargas(p, g) {
  const u = ` ${SC.up(g || "")} `,
    conocidas = aerolineasCarga();
  const l = [...u.matchAll(/CARGA\s+([^\/,;]+)/g)].flatMap(m => conocidas.filter(c => ` ${m[1].trim()} `.includes(` ${c} `)));
  if (l.length) p.cargas = [...new Set(l)];
}

// Convierte el texto de HABILITACIONES/CURSOS ("JA-CM, W2F") en la lista de prefijos de curso.
function habilitacionesACursos(h) {
  const toks = SC.up(h || "")
    .split(/[\s,;\/\-]+/)
    .filter(Boolean);
  const out = [];
  toks.forEach((x, i) => {
    if (/^(PDTE|PENDIENTE|CEA|Y)$/.test(x)) return;
    if (/^(PDTE|PENDIENTE)$/.test(toks[i + 1] || "")) return; // "JA PDTE CEA": el curso aún no está
    if (/^[A-Z0-9]{2,12}$/.test(x)) out.push(x);
  });
  return [...new Set(out)];
}

// ¿La persona ya tenía asignado un turno del sorteo ese día y el archivo trae ese mismo horario? Entonces no se toca.
function sigueIgual(pid, iso, t) {
  const inf = infoCelda(pid, iso),
    junto = x => SC.up(x).replace(/\s+/g, "");
  if (inf.tipo !== "turno" || junto(inf.texto) !== junto(t || "")) return false;
  ponerCelda(pid, iso, { fila: inf.fila.id, nota: inf.c.nota });
  return true;
}

// Agrega o actualiza a cada persona del archivo y copia sus días.
function traerFilasProg({
  ws,
  K,
  fechas,
  usar,
  filas,
  conEtq,
  txt,
  nuevas,
  actualizadas,
  celdasN,
  lista,
  importadas,
  repetidas
}) {
  let conservadas = 0;
  for (const r of filas) {
    const row = ws.getRow(r),
      v = k => (K[k] ? txt(row.getCell(K[k]).value) : "");
    const datos = {
      codigo: v("codigo"),
      cedula: v("cedula"),
      nombre: v("nombre"),
      ceco: v("ceco"),
      obs: v("obs"),
      contrato: v("contrato"),
      grupo: v("grupo"),
      posicion: v("posicion")
    };
    const libre = x => !importadas.includes(x);
    let p =
      lista.find(x => libre(x) && soloLetras(x.nombre) === soloLetras(datos.nombre)) ||
      lista.find(
        x =>
          libre(x) &&
          ((datos.cedula && soloLetras(x.cedula) === soloLetras(datos.cedula)) ||
            (datos.codigo && soloLetras(x.codigo) === soloLetras(datos.codigo)))
      );
    const rep = importadas.find(
      x =>
        (datos.cedula && soloLetras(x.cedula) === soloLetras(datos.cedula)) ||
        (datos.codigo && soloLetras(x.codigo) === soloLetras(datos.codigo))
    );
    if (rep) repetidas.push(`${datos.nombre} y ${rep.nombre}`);
    if (!p) {
      p = { id: uid(), tipos: ["TODO"], cursos: [] };
      lista.push(p);
      nuevas++;
    } else actualizadas++;
    Object.assign(p, datos);
    delete p.baja;
    if (progRec().fuera) progRec().fuera = progRec().fuera.filter(x => x !== p.id); // vuelve a este mes
    if (conEtq) {
      p.tipos = grupoATipos(datos.grupo);
      ponerCargas(p, datos.grupo);
      p.cursos = habilitacionesACursos(v("hab"));
    }
    importadas.push(p);
    for (const iso of usar) {
      const t = txt(row.getCell(fechas[iso]).value);
      if (t) celdasN++;
      if (sigueIgual(p.id, iso, t)) {
        conservadas++;
        continue;
      }
      ponerCelda(p.id, iso, t ? { t: SC.up(t) === "D" ? "D" : t } : null);
    }
  }
  return { nuevas, actualizadas, celdasN, conservadas };
}

// Importa la programación actual desde Excel (filas 3 hasta el primer nombre vacío): personas, etiquetas y celdas;
// los horarios entran como escritos a mano: no se toman como turnos del sorteo.
async function importarProgExcel(file) {
  let wb;
  try {
    wb = await leerLibro(file);
  } catch (e) {
    toast("No pude abrir ese archivo. ¿Es un .xlsx?");
    return;
  }
  let ws = null,
    enc = {};
  for (const w of wb.worksheets) {
    const m = {};
    w.getRow(2).eachCell((c, i) => {
      const t = SC.up(SC.norm(SC.valorCelda(c.value)));
      if (t && !m[t]) m[t] = i;
    });
    if (Object.keys(m).some(t => t.startsWith("APELLIDOS"))) {
      ws = w;
      enc = m;
      break;
    }
  }
  if (!ws) {
    toast("No encontré una hoja con APELLIDOS Y NOMBRE en la fila 2.");
    return;
  }
  const col = pre => {
    const k = Object.keys(enc).find(t => t.startsWith(pre));
    return k ? enc[k] : null;
  };
  const K = {
    codigo: col("CODIGO"),
    cedula: col("CEDULA"),
    nombre: col("APELLIDOS"),
    ceco: col("CECO"),
    obs: col("OBSERVACION"),
    contrato: col("TIPO DE CONTRATO"),
    grupo: col("GRUPO"),
    posicion: col("POSICI"),
    hab: col("HABILITACION")
  };
  const fechas = {};
  ws.getRow(1).eachCell((c, i) => {
    const f = SC.aFecha(c.value);
    if (f && !fechas[f]) fechas[f] = i;
  });
  const usar = columnasProg().filter(iso => fechas[iso]);
  const filas = [];
  for (let r = 3; r <= ws.rowCount; r++) {
    if (!SC.norm(SC.valorCelda(ws.getRow(r).getCell(K.nombre).value))) break;
    filas.push(r);
  }
  if (!filas.length) {
    toast("No encontré personas desde la fila 3.");
    return;
  }
  const html =
    `<p>En <b>${esc(ws.name)}</b> encontré <b>` +
    `${filas.length} personas</b> (filas ${filas[0]} a ${filas[filas.length - 1]}; se detiene en la primera fila sin nombre) y <b>` +
    `${usar.length} días</b> de esta programación${usar.length ? ` (${usar[0].slice(8)}/${usar[0].slice(5, 7)} al ${usar[usar.length - 1].slice(8)}/${usar[usar.length - 1].slice(5, 7)})` : ""}.</p>
    <label class="fila-f">` +
    `<input type="checkbox" id="impEtq" checked> Tomar el grupo de personal (columna GRUPO) y los cursos (HABILITACIONES/CURSOS) del archivo</label>
    <p class="nota">Las personas que ya están (misma cédula, código o nombre) se actualizan, no se repiten. Lo que tengan en esos días se cambia por lo del archivo.</p>`;
  if ((await dialogo("Importar programación", html, [{ t: "Cancelar" }, { t: "Importar", prim: true }])) !== 1) return;
  const conEtq = $("#impEtq").checked;
  const txt = v => {
    if (v instanceof Date) return SC.hhmm(SC.aMinutos(v));
    return SC.norm(SC.valorCelda(v));
  };
  let nuevas = 0,
    actualizadas = 0,
    celdasN = 0,
    conservadas = 0;
  APP.undo.push({ prog: clon(progRec()) });
  const lista = personas();
  const importadas = [],
    repetidas = [];
  ({ nuevas, actualizadas, celdasN, conservadas } = traerFilasProg({
    ws,
    K,
    fechas,
    usar,
    filas,
    conEtq,
    txt,
    nuevas,
    actualizadas,
    celdasN,
    lista,
    importadas,
    repetidas
  }));
  progRec().orden = [...new Set(importadas.map(p => p.id))]; // el mes queda en el orden del archivo
  guardarReglas();
  guardar();
  render();
  toast(
    `${nuevas} personas nuevas y ${actualizadas} actualizadas; ${celdasN} celdas cargadas${conservadas ? `; ${conservadas} con el turno del sorteo que ya tenían` : ""}.`
  );
  if (repetidas.length)
    dialogo(
      "Cédula o código repetido en el archivo",
      `<p>Estas personas tienen la misma cédula o el mismo código en tu archivo. Se cargaron por separado, por su nombre; corrige el dato en la persona:</p>` +
        `<ul>${repetidas.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`,
      [{ t: "Entendido", prim: true }]
    );
}

// Borra la programación del mes abierto: celdas (turnos, D, novedades) y personas. Para cuando se importó el archivo
// equivocado. Solo afecta este mes: quien no tiene turnos en otros meses de la base se borra del personal; quien sí
// los tiene se queda en la base (para esos meses) y sale de este mes (prog.fuera). Antes: confirmación y respaldo en
// Excel con el formato de Importar programación; se puede deshacer (programación y personal).
async function borrarProgMes() {
  if (soloLectura()) return;
  const U = unidad(),
    ps = activas(),
    mes = nombreMes(APP.rec.mes);
  const n = Object.values(progRec().celdas || {}).reduce((k, c) => k + Object.values(c || {}).filter(Boolean).length, 0);
  if (!ps.length && !n) {
    toast("La programación de este mes ya está vacía.");
    return;
  }
  const otros = (await DB.lista()).filter(r => r.clave !== APP.rec.clave && unidad(r) === U);
  const usadas = new Set();
  otros.forEach(r =>
    Object.entries((r.prog || {}).celdas || {}).forEach(([pid, c]) => {
      if (Object.values(c || {}).some(Boolean)) usadas.add(pid);
    })
  );
  const quitar = ps.filter(p => !usadas.has(p.id)),
    quedan = ps.filter(p => usadas.has(p.id));
  const html =
    `<p>Se borra la programación de <b>${esc(mes)}</b> de ${esc(nombreUnidad(U))}: <b>` +
    `${n} celdas</b> (turnos, D y novedades) y las <b>${ps.length} personas</b> de este mes.</p>
    <ul>` +
    `${
      quitar.length
        ? `<li><b>${quitar.length}` +
          `</b> ${quitar.length === 1 ? "persona solo estaba" : "personas solo estaban"} en este mes: se ${quitar.length === 1 ? "borra" : "borran"} del personal de la base.</li>`
        : ""
    }
    ${
      quedan.length
        ? `<li><b>${quedan.length}` +
          `</b> ${quedan.length === 1 ? "persona tiene" : "personas tienen"} turnos en otros meses: se ${quedan.length === 1 ? "queda" : "quedan"} para esos meses, pero ya no ${quedan.length === 1 ? "sale" : "salen"} en este. Si la importas otra vez, vuelve.</li>`
        : ""
    }` +
    `</ul>
    <p>No se toca el sorteo, los vuelos, la copia de la operación, las otras bases ni los otros meses.</p>
    <p class="nota">Antes se guarda un respaldo en Excel con el formato de Importar programación, por si quieres volver a cargarlo. También se puede deshacer.</p>`;
  if ((await dialogo("Borrar programación del mes", html, [{ t: "Cancelar" }, { t: "Borrar", prim: true }])) !== 1) return;
  try {
    const sello = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    await entregar(
      await libroProg(),
      `RESPALDO_${sello}_PROGRAMACION_${U.replace("#", "_")}_${APP.rec.mes}.xlsx`,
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
  APP.undo.push({ prog: clon(APP.rec.prog), reglas: clon(APP.reglas) });
  if (APP.undo.length > 60) APP.undo.shift();
  const fuera = quitar.map(p => p.id),
    lista = personas();
  for (let i = lista.length - 1; i >= 0; i--) if (fuera.includes(lista[i].id)) lista.splice(i, 1);
  APP.rec.prog = { celdas: {}, fuera: quedan.map(p => p.id) };
  APP.progOrden = null;
  APP.sel = null;
  guardarReglas();
  guardar();
  render();
  toast(`Programación de ${mes} borrada: ${n} celdas y ${ps.length} personas. Respaldo guardado; también puedes deshacer.`, 8000);
}

/* ---------- listado maestro: el personal de todas las bases en un Excel (columna BASE) ---------- */
const COLS_PERSONAL = [
  ["BASE", 8],
  ["CODIGO", 10],
  ["CEDULA", 14],
  ["APELLIDOS Y NOMBRE", 38],
  ["GRUPO", 26],
  ["CURSOS", 26],
  ["TIPO DE CONTRATO", 16],
  ["CECO", 12],
  ["OBSERVACION", 30]
];

// Código de base (o de base y grupo) desde lo escrito en la columna BASE: "CLO", "clo", "CLO - CALI" -> "CLO";
// en una base con grupos, "BOG · COPA y WINGO" o "BOG JETSMART" -> "BOG#COPA-WINGO" / "BOG#JETSMART".
function codigoBase(v) {
  const u = SC.up(SC.norm(v || "")).trim();
  const m = u.match(/^([A-Z]{3})\b/);
  if (!m) return u;
  const resto = idGrupo(u.slice(3).replace(/^[\s·#\-]+/, "")),
    g = resto && gruposBase(m[1]).find(x => x.id === resto || x.id.startsWith(resto));
  return g ? `${m[1]}#${g.id}` : m[1];
}

// Bases que tienen al menos una persona activa guardada.
function basesConPersonal() {
  const b = new Set(Object.keys(APP.reglas.personas || {}).filter(k => (APP.reglas.personas[k] || []).some(p => !p.baja)));
  return [...b].sort();
}

// Diálogo "Personal de todas las bases": cargar el listado maestro o descargarlo.
async function menuPersonal() {
  const bs = basesConPersonal();
  const resumen = bs.length
    ? bs.map(b => `<b>${esc(nombreUnidad(b))}</b> ${personas(b).filter(p => !p.baja).length}`).join(" · ")
    : "todavía no hay personal guardado";
  const html = `<p>Carga un solo Excel con todo el personal y una columna <b>BASE</b> (en BOG y MDE, con el grupo: "BOG · COPA y WINGO"). Cada persona queda en su base o grupo y, al abrir el manning de una base, la programación muestra solo a su gente.</p>
    <p>Hoy: ${resumen}.</p>
    <p class="nota">Columnas que reconoce (fila de títulos en cualquiera de las primeras 10 filas): BASE y APELLIDOS Y NOMBRE (o NOMBRE) son obligatorias; CODIGO, CEDULA, GRUPO, CURSOS o HABILITACIONES, TIPO DE CONTRATO, CECO y OBSERVACION son opcionales. "Descargar listado" te da el archivo con ese formato y el personal actual, para editarlo en Excel y volverlo a cargar.</p>`;
  const r = await dialogo("Personal de todas las bases", html, [
    { t: "Cancelar" },
    { t: "Descargar listado" },
    { t: "Cargar archivo", prim: true }
  ]);
  if (r === 1) exportarPersonal();
  if (r === 2) $("#fPersonal").click();
}

// Descarga el listado maestro con el personal de todas las bases (mismo formato que se carga).
async function exportarPersonal() {
  const wb = new ExcelJS.Workbook(),
    ws = wb.addWorksheet("PERSONAL");
  ws.columns = COLS_PERSONAL.map(([h, w]) => ({ header: h, width: w }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (const b of basesConPersonal())
    for (const p of personas(b)
      .filter(x => !x.baja)
      .sort((a, c) => (a.nombre || "").localeCompare(c.nombre || ""))) {
      ws.addRow([
        nombreUnidad(b),
        p.codigo || "",
        p.cedula || "",
        p.nombre || "",
        (cargasDe(p).length ? gruposTxt(p) : p.tipos || []).join(", "),
        (p.cursos || []).join(", "),
        p.contrato || "",
        p.ceco || "",
        p.obs || ""
      ]);
    }
  ws.autoFilter = { from: "A1", to: { row: 1, column: COLS_PERSONAL.length } };
  await entregar(
    await wb.xlsx.writeBuffer(),
    "PERSONAL_TODAS_LAS_BASES.xlsx",
    "",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
}

// Busca, en todas las hojas, la fila que tiene los títulos del personal.
function buscarTitulosPersonal(wb) {
  // 1. buscar la hoja y la fila de títulos
  let ws = null,
    filaT = 0,
    enc = {};
  for (const w of wb.worksheets) {
    for (let r = 1; r <= Math.min(10, w.rowCount) && !ws; r++) {
      const m = {};
      w.getRow(r).eachCell((c, i) => {
        const t = SC.up(SC.norm(SC.valorCelda(c.value)));
        if (t && !m[t]) m[t] = i;
      });
      const ks = Object.keys(m);
      if (
        ks.some(t => t === "BASE" || t.startsWith("BASE ")) &&
        ks.some(t => t.startsWith("APELLIDOS") || t.startsWith("NOMBRE"))
      ) {
        ws = w;
        filaT = r;
        enc = m;
      }
    }
    if (ws) break;
  }
  return { ws, filaT, enc };
}

// En qué columna está cada dato.
function columnasPersonal(enc) {
  const col = (...pres) => {
    for (const pre of pres) {
      const k = Object.keys(enc).find(t => t.startsWith(pre));
      if (k) return enc[k];
    }
    return null;
  };
  const K = {
    base: col("BASE"),
    nombre: col("APELLIDOS", "NOMBRE"),
    codigo: col("CODIGO", "CÓDIGO"),
    cedula: col("CEDULA", "CÉDULA", "DOCUMENTO"),
    grupo: col("GRUPO", "TIPO DE PERSONAL", "CARGO"),
    cursos: col("CURSOS", "HABILITACION"),
    contrato: col("TIPO DE CONTRATO", "CONTRATO"),
    ceco: col("CECO"),
    obs: col("OBSERVACION")
  };
  return K;
}

// Lee las personas del archivo. Las que no traen base van aparte.
function filasPersonal(ws, filaT, K, txt) {
  // 2. leer filas
  const filas = [],
    sinBase = [];
  for (let r = filaT + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r),
      v = k => (K[k] ? txt(row.getCell(K[k]).value) : "");
    const nombre = v("nombre");
    if (!nombre) continue;
    const base = codigoBase(v("base"));
    if (!base) {
      sinBase.push(nombre);
      continue;
    }
    filas.push({
      base,
      nombre,
      codigo: v("codigo"),
      cedula: v("cedula"),
      grupo: v("grupo"),
      cursos: v("cursos"),
      contrato: v("contrato"),
      ceco: v("ceco"),
      obs: v("obs")
    });
  }
  return { filas, sinBase };
}

// Decide quién es quién: primero en su base (nombre, luego cédula o código) y, si no, en otra base (traslado).
function emparejarPersonal(filas) {
  // 3. emparejar: primero en su base (nombre, luego cédula/código); si no, en otra base (traslado)
  const mismo = (x, d) =>
    soloLetras(x.nombre) === soloLetras(d.nombre) ||
    (d.cedula && soloLetras(x.cedula) === soloLetras(d.cedula)) ||
    (d.codigo && soloLetras(x.codigo) === soloLetras(d.codigo));
  const plan = [],
    usados = new Set();
  for (const d of filas) {
    const enBase = personas(d.base).filter(x => !usados.has(x));
    let p = enBase.find(x => soloLetras(x.nombre) === soloLetras(d.nombre)) || enBase.find(x => mismo(x, d)),
      de = null;
    if (!p)
      for (const b of Object.keys(APP.reglas.personas || {})) {
        if (b === d.base) continue;
        const q = personas(b).find(
          x => !x.baja && !usados.has(x) && mismo(x, d) && !filas.some(f => f !== d && f.base === b && mismo(x, f))
        );
        if (q) {
          p = q;
          de = b;
          break;
        }
      }
    if (p) usados.add(p);
    plan.push({ d, p, de });
  }
  return { plan, usados };
}

// Lo que va a pasar al cargar el archivo, base por base.
function htmlRevisarPersonal(ws, filas, sinBase, plan, usados, bases) {
  const cuenta = b => {
    const l = plan.filter(x => x.d.base === b);
    return {
      total: l.length,
      nuevas: l.filter(x => !x.p).length,
      act: l.filter(x => x.p && !x.de).length,
      tras: l.filter(x => x.de).length,
      fuera: personas(b).filter(p => !p.baja && !usados.has(p)).length
    };
  };
  const conocidas = new Set([
    ...(APP.claves || []).map(k => k.split("|")[0]),
    ...(APP.reglas.misBases || []),
    ...Object.keys(APP.reglas.personas || {})
  ]);
  const tabla = bases
    .map(b => {
      const c = cuenta(b);
      return (
        `<tr><td><b>${esc(nombreUnidad(b))}</b>${conocidas.has(b) ? "" : ` <span class="nota">(base nueva)</span>`}` +
        `</td>` +
        `<td>${c.total}</td><td>${c.nuevas}</td><td>${c.act}</td><td>${c.tras}</td><td>${c.fuera}</td></tr>`
      );
    })
    .join("");
  const otrasFuera = Object.keys(APP.reglas.personas || {}).filter(b => !bases.includes(b) && personas(b).some(p => !p.baja));
  const html =
    `<p>En <b>${esc(ws.name)}</b> encontré <b>${filas.length} personas</b> en <b>${bases.length} bases</b>.</p>
    <table class="tabla-mini"><tr><th>Base</th><th>En el archivo</th><th>Nuevas</th><th>Se actualizan</th>` +
    `<th>Llegan de otra base</th><th>Guardadas que no están en el archivo</th></tr>${tabla}` +
    `</table>
    ${
      sinBase.length
        ? `<p class="malo">` +
          `${sinBase.length} filas sin base no se cargan: ${esc(sinBase.slice(0, 6).join(", "))}${sinBase.length > 6 ? "…" : ""}` +
          `</p>`
        : ""
    }
    <label class="fila-f">` +
    `<input type="checkbox" id="perEtq" checked> Tomar el grupo de personal y los cursos del archivo (si la celda está vacía, se deja lo que ya tenía)</label>
    <label class="fila-f">` +
    `<input type="checkbox" id="perBaja"> Dar de baja en esas bases a quien no está en el archivo (no se borra; deja de aparecer en la programación)</label>
    ${otrasFuera.length ? `<p class="nota">Las bases que no vienen en el archivo (${esc(otrasFuera.join(", "))}) no se tocan.</p>` : ""}
    <p class="nota">Quien cambia de base sale de la anterior (queda de baja allá, con nota del traslado) y conserva su historial de programación en los meses ya hechos.</p>`;
  return html;
}

// Agrega, actualiza y traslada personas.
function aplicarPersonal(plan, conEtq) {
  let nuevas = 0,
    act = 0,
    tras = 0,
    bajas = 0;
  const quedan = new Set(),
    U = APP.rec ? unidad() : "",
    ordenMes = [];
  for (const { d, p: p0, de } of plan) {
    let p = p0;
    if (de) {
      // traslado: queda una copia de baja en la base anterior
      const vieja = p;
      p = clon(vieja);
      vieja.baja = new Date().toISOString();
      vieja.trasladado = d.base;
      personas(d.base).push(p);
      tras++;
    } else if (!p) {
      p = { id: uid(), tipos: ["TODO"], cursos: [] };
      personas(d.base).push(p);
      nuevas++;
    } else act++;
    for (const k of ["nombre", "codigo", "cedula", "contrato", "ceco", "obs"]) if (d[k]) p[k] = d[k];
    if (d.grupo) p.grupo = d.grupo;
    if (conEtq) {
      if (d.grupo) {
        p.tipos = grupoATipos(d.grupo);
        ponerCargas(p, d.grupo);
      }
      if (d.cursos) p.cursos = habilitacionesACursos(d.cursos);
    }
    delete p.baja;
    delete p.trasladado;
    quedan.add(p);
    if (d.base === U) ordenMes.push(p.id);
  }
  return { nuevas, act, tras, bajas, quedan, ordenMes };
}

// Carga el listado maestro: reparte a cada persona en su base, actualiza a las que ya están, traslada a quien
// cambió de base y, si se pide, da de baja a quien no aparece. Muestra antes un resumen por base.
async function importarPersonal(file) {
  let wb;
  try {
    wb = await leerLibro(file);
  } catch (e) {
    toast("No pude abrir ese archivo. ¿Es un .xlsx?");
    return;
  }
  let { ws, filaT, enc } = buscarTitulosPersonal(wb);
  if (!ws) {
    toast("No encontré una fila de títulos con BASE y APELLIDOS Y NOMBRE (o NOMBRE).");
    return;
  }
  const K = columnasPersonal(enc);
  const txt = v => SC.norm(SC.valorCelda(v));
  const { filas, sinBase } = filasPersonal(ws, filaT, K, txt);
  if (!filas.length) {
    toast("El archivo no tiene personas con base.");
    return;
  }
  const { plan, usados } = emparejarPersonal(filas);
  const bases = [...new Set(filas.map(f => f.base))].sort();
  const html = htmlRevisarPersonal(ws, filas, sinBase, plan, usados, bases);
  if ((await dialogo("Cargar personal de todas las bases", html, [{ t: "Cancelar" }, { t: "Cargar", prim: true }])) !== 1) return;
  const conEtq = $("#perEtq").checked,
    conBaja = $("#perBaja").checked;
  APP.undo.push(APP.rec ? { prog: clon(progRec()), reglas: clon(APP.reglas) } : { reglas: clon(APP.reglas) });
  let { nuevas, act, tras, bajas, quedan, ordenMes } = aplicarPersonal(plan, conEtq);
  if (conBaja)
    for (const b of bases)
      for (const p of personas(b))
        if (!p.baja && !quedan.has(p)) {
          p.baja = new Date().toISOString();
          bajas++;
        }
  // el mes abierto queda en el orden del archivo (solo ese mes; los otros meses conservan el suyo)
  if (ordenMes.length) {
    progRec().orden = [...new Set(ordenMes)];
    APP.progOrden = null;
    guardar();
  }
  guardarReglas();
  render();
  toast(
    `Personal cargado: ${nuevas} nuevas, ${act} actualizadas${tras ? `, ${tras} trasladadas` : ""}${bajas ? `, ${bajas} de baja` : ""}.`
  );
}
