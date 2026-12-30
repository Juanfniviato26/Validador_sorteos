/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 3 · Puestos fijos
   ──────────────────────────────────────────────────────────────────────────
   Percnota, terna, carga y otros puestos que existen todos los días con un horario por día de la
   semana. Aquí se crean sus filas en cada día del mes.
   Usa:  APP y las reglas (capítulo 2).
   Deja: aplicarFijos(), fijosBase().
   ══════════════════════════════════════════════════════════════════════════ */

/* ---------------- puestos fijos: percnotas y carga ---------------- */
// Se configuran una vez por base o por grupo (APP.reglas.fijos[UNIDAD], ver unidad() en el capítulo 2) y se generan en
// cada día del mes según el día de la semana.
const DSEM = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

// "05:30" → 330 minutos, o null.
const aMin = t => {
  const m = /^(\d{1,2}):(\d{2})/.exec(SC.norm(SC.a24(t)));
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
};

const horarioFijo = f => `${SC.hhmm(aMin(f.inicio))} A ${SC.hhmm(aMin(f.fin))}`;
// Puestos fijos: hay una configuración GENERAL que usan todas las bases; una base puede tener la suya propia.
const GENERAL = "__GENERAL__";

// Pone al día la forma guardada de los puestos fijos (versiones viejas guardaban una lista por base sin la general).
function migrarFijos() {
  APP.reglas.fijos ||= {};
  if (!APP.reglas.fijosPropios) {
    // versiones anteriores: cada base con lista guardada queda como propia
    APP.reglas.fijosPropios = {};
    for (const [b, l] of Object.entries(APP.reglas.fijos)) if (b !== GENERAL && l.length) APP.reglas.fijosPropios[b] = true;
  }
  APP.reglas.fijos[GENERAL] ||= [];
}

// ¿La base tiene sus propios puestos fijos? Si no, usa los generales.
const usaPropios = base => {
  migrarFijos();
  return !!APP.reglas.fijosPropios[SC.up(base)];
};

// Lista de puestos fijos que usa una base: la propia si la personalizó, si no la general. Normaliza "cubre".
function fijosBase(base) {
  migrarFijos();
  const clave = usaPropios(base) ? SC.up(base) : GENERAL;
  const l = (APP.reglas.fijos[clave] ||= []);
  l.forEach(f => {
    if (f.cubre === undefined)
      f.cubre = f.tipo === "CARGA" ? "*" : "COPA"; // la carga, si no se dijo, lleva vuelos de cualquier aerolínea
    else if (esTodas(f.cubre))
      f.cubre = "*"; // percnota, terna u otro puesto de todas las aerolíneas
    else f.cubre = String(f.cubre).split(/[,;]+/)[0].trim(); // o de una sola
  });
  return l;
}

// Tipos de puesto fijo: percnota, terna y otro puesto llevan vuelos de su aerolínea o de todas ("*");
// la carga lleva de todas. La ubicación automática llena percnotas y ternas; la carga y "otro puesto" solo se llenan a mano.
const TIPOS_FIJO = { PERC: "Percnota", TERNA: "Terna", CARGA: "Carga", OTRO: "Otro puesto" };
const nombreFijo = fj => (fj.tipo === "OTRO" ? SC.up(fj.etiqueta) || "OTRO PUESTO" : fj.tipo === "PERC" ? "PERC" : fj.tipo);
const esTodas = c => /^\s*(\*|TODAS?)\s*$/i.test(String(c || ""));
const fijoValido = f => aMin(f.inicio) !== null && aMin(f.fin) !== null && aMin(f.inicio) !== aMin(f.fin) && f.cantidad > 0;
const esFijoHoy = x => x.fijo && SC.up(x.marca) !== "ANTERIOR";

// Proyectos (aerolíneas) que aparecen en el manning abierto o en las reglas de la base, para listas desplegables.
function proyectosBase() {
  const s = new Set();
  if (APP.rec)
    Object.values(APP.rec.vuelos)
      .flat()
      .forEach(v => v.proyecto && s.add(SC.up(v.proyecto)));
  ((APP.reglas || {}).reglas || [])
    .filter(r => !APP.rec || SC.up(r.base) === SC.up(APP.rec.base))
    .forEach(r => r.proyecto && s.add(SC.up(r.proyecto)));
  return [...s].sort();
}

// Prefijo de una aerolínea en el sorteo: JETSMART → JA.
const prefijoDe = proy => {
  const p = cfg().prefijos || {};
  const k = Object.keys(p).find(x => SC.up(proy).replace(/[\s-]/g, "").startsWith(x.replace(/[\s-]/g, "")));
  return k ? p[k] : SC.up(proy).slice(0, 2);
};

// Aerolíneas que se pueden escoger para la carga: las de la base y las que se agregaron a mano (en un puesto de carga o en una
// persona). Una puede tener carga sin tener vuelos: Aeromexico en CLO.
function aerolineasCarga() {
  const s = new Set(proyectosBase());
  if (APP.rec) {
    for (const f of fijosBase(unidad())) if (f.tipo === "CARGA" && !esTodas(f.cubre) && f.cubre !== "-") s.add(SC.up(f.cubre));
    for (const p of personas()) cargasDe(p).forEach(c => s.add(c));
  }
  return [...s].filter(Boolean).sort();
}

// Lo que se escribe en el sorteo para una carga: CARGA CM; si la aerolínea no tiene código, su nombre (CARGA AEROMEXICO).
const textoCarga = c =>
  esTodas(c)
    ? "CARGA"
    : `CARGA ${Object.keys(cfg().prefijos || {}).some(x => SC.up(c).replace(/[\s-]/g, "").startsWith(x.replace(/[\s-]/g, ""))) ? prefijoDe(c) : SC.up(c)}`;

// Crea, actualiza o quita en cada día del mes las filas de percnotas y carga según la configuración,
// los ajustes de un solo día (horarioDia, fijosQuitados) y las percnotas de los vuelos charter. Luego ordena el día.
function aplicarFijos(rec = APP.rec) {
  const lista = fijosBase(unidad(rec)).filter(fijoValido);
  const [y, m] = rec.mes.split("-").map(Number);
  const primerDia = Object.keys(rec.vuelos).sort()[0];
  for (const d of Object.keys(rec.vuelos).sort()) {
    const dia = (rec.dias[d] ||= { filas: Array.from({ length: rec.cfg.filasPorDia }, filaVacia) });
    const ds = new Date(Date.UTC(y, m - 1, +d)).getUTCDay();
    const quiero = [];
    const quitados = dia.fijosQuitados || []; // cargas quitadas solo en este día
    for (const f of lista)
      if (f.dias[ds])
        for (let n = 0; n < f.cantidad; n++) if (!quitados.includes(`${f.id}#${n}`)) quiero.push({ clave: `${f.id}#${n}`, f });
    // percnotas de los vuelos charter: turnos escritos a mano para este día
    for (const c of rec.charters || [])
      (c.percnotas || []).forEach((p, i) => {
        if (p.dia !== d || !SC.leerHorario(p.horario, false, rec.cfg).valido) return;
        const clave = `ch:${c.id}#${i}`;
        if (!quitados.includes(clave))
          quiero.push({
            clave,
            horario: SC.norm(p.horario).toUpperCase(),
            f: { id: `ch:${c.id}`, tipo: "PERC", etiqueta: `PER ${prefijoDe(c.proyecto)} CH`, cubre: c.proyecto, charter: c.id }
          });
      });
    dia.filas = dia.filas.filter(x => !esFijoHoy(x) || quiero.some(q => q.clave === x.fijo.clave));
    for (const q of quiero) {
      const fj = {
        clave: q.clave,
        id: q.f.id,
        tipo: q.f.tipo,
        etiqueta: SC.up(q.f.etiqueta) || q.f.tipo,
        cubre: SC.up(q.f.cubre || "")
      };
      if (q.f.charter) fj.charter = q.f.charter;
      const horario = q.horario || horarioFijo(q.f);
      let fila = dia.filas.find(x => esFijoHoy(x) && x.fijo.clave === q.clave);
      if (fila) {
        const propio = fila.fijo.horarioDia; // horario cambiado solo en este día (carga o percnota)
        if (propio) fj.horarioDia = fila.fijo.horarioDia;
        fila.horario = propio || horario;
        fila.fijo = fj;
        fila.estado = "";
        continue;
      }
      fila = Object.assign(filaVacia(), { horario, fijo: fj });
      let pos = 0; // después de las filas ANTERIOR y de los puestos fijos ya puestos
      while (pos < dia.filas.length && (SC.up(dia.filas[pos].marca) === "ANTERIOR" || dia.filas[pos].fijo)) pos++;
      dia.filas.splice(pos, 0, fila);
    }
    // primer día del mes: no hay día anterior en el archivo, así que las percnotas/carga que cruzan
    // medianoche desde el último día del mes anterior se crean desde la configuración
    if (d === primerDia) {
      const dsAnt = (ds + 6) % 7;
      const quiereAnt = [];
      for (const f of lista)
        if (aMin(f.fin) < aMin(f.inicio) && f.dias[dsAnt])
          for (let n = 0; n < f.cantidad; n++) quiereAnt.push({ clave: `ant:${f.id}#${n}`, f });
      const esAntCfg = x => x.fijo && SC.up(x.marca) === "ANTERIOR" && String(x.fijo.clave).startsWith("ant:");
      dia.filas = dia.filas.filter(x => !esAntCfg(x) || quiereAnt.some(q => q.clave === x.fijo.clave));
      for (const q of quiereAnt) {
        const fj = {
          clave: q.clave,
          id: q.f.id,
          tipo: q.f.tipo,
          etiqueta: SC.up(q.f.etiqueta) || q.f.tipo,
          cubre: SC.up(q.f.cubre || "")
        };
        const fila = dia.filas.find(x => esAntCfg(x) && x.fijo.clave === q.clave);
        if (fila) {
          fila.horario = horarioFijo(q.f);
          fila.fijo = fj;
        } else dia.filas.unshift(Object.assign(filaVacia(), { marca: "ANTERIOR", horario: horarioFijo(q.f), fijo: fj }));
      }
    }
    ordenarDia(dia, rec.cfg.filasPorDia);
  }
}

// ¿la fila importada es la copia en Excel de un puesto fijo? (mismo horario; lleva la etiqueta y, si acaso, códigos de vuelo)
function fijoDeFilaImportada(f, d) {
  if (SC.up(f.marca) === "ANTERIOR") return null;
  const [y, m] = APP.rec.mes.split("-").map(Number);
  const ds = new Date(Date.UTC(y, m - 1, +d)).getUTCDay();
  const h = SC.leerHorario(f.horario, false, cfg());
  if (!h.valido) return null;
  const sin = t => SC.up(t).replace(/\s+/g, "");
  const etq = x => sin(SC.up(x.etiqueta) || x.tipo);
  const soloEtqYVuelos = x =>
    Object.values(f.texto).some(t => sin(t) === etq(x)) &&
    Object.values(f.texto).every(t => sin(t) === etq(x) || SC.numerosCelda(t).length);
  const carga = fijosBase(unidad())
    .filter(fijoValido)
    .find(x => x.tipo === "CARGA" && x.dias[ds] && soloEtqYVuelos(x));
  if (h.horas.length !== 2) return carga || null;
  return (
    fijosBase(unidad())
      .filter(fijoValido)
      .find(
        x =>
          x.dias[ds] &&
          aMin(x.inicio) === h.horas[0] &&
          aMin(x.fin) === h.horas[1] &&
          Object.values(f.texto).some(t => sin(t) === sin(SC.up(x.etiqueta) || x.tipo)) &&
          Object.values(f.texto).every(t => sin(t) === sin(SC.up(x.etiqueta) || x.tipo) || SC.numerosCelda(t).length)
      ) ||
    carga ||
    null
  );
}

// ¿La fila no tiene horario, estado, vuelos ni textos?
const esFilaVacia = f =>
  !SC.norm(f.horario) &&
  !SC.norm(f.estado) &&
  !SC.norm(f.marca) &&
  !f.asig.length &&
  !Object.values(f.texto).some(t => SC.norm(t));
