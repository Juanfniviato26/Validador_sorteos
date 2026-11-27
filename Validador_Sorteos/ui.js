/* ==========================================================================
   INTERFAZ DEL VALIDADOR DE SORTEOS
   ========================================================================== */
(() => {
const NF = SC.NF;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clon = o => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 10);
const DIAS_SEM = ["D", "L", "M", "X", "J", "V", "S"];
const COLORES = { COPA: "#2b6cb0", WINGO: "#7b3fa0", JETSMART: "#0f7f7a", LATAM: "#c0581b", W2F: "#5b6573",
                  AVIANCA: "#b3263a", ARAJET: "#2f7d4f", VIVA: "#3b8a2e", EMIRATES: "#8a6d1f", GOL: "#c47d12" };
const colorProyecto = p => {
  const k = Object.keys(COLORES).find(x => String(p).replace(/[\s-]/g, "").startsWith(x));
  if (k) return COLORES[k];
  let h = 0; for (const ch of String(p)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 45% 38%)`;
};

/* ---------------- almacenamiento (IndexedDB) ---------------- */
const DB = {
  db: null,
  abrir() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((ok, mal) => {
      const r = indexedDB.open("validador-sorteos", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("registros", { keyPath: "clave" });
      r.onsuccess = () => { this.db = r.result; ok(this.db); };
      r.onerror = () => mal(r.error);
    });
  },
  async op(modo, fn) {
    const db = await this.abrir();
    return new Promise((ok, mal) => {
      const tx = db.transaction("registros", modo);
      const req = fn(tx.objectStore("registros"));
      tx.oncomplete = () => ok(req && req.result);
      tx.onerror = () => mal(tx.error);
    });
  },
  get(k) { return this.op("readonly", s => s.get(k)); },
  put(v) { return this.op("readwrite", s => s.put(v)); },
  borrar(k) { return this.op("readwrite", s => s.delete(k)); },
  lista() { return this.op("readonly", s => s.getAll()).then(l => l.filter(r => !String(r.clave).startsWith("__"))); },
  claves() { return this.op("readonly", s => s.getAllKeys()).then(l => l.map(String).filter(k => !k.startsWith("__"))); },
};

/* ---------------- estado ---------------- */
const APP = {
  rec: null,          // registro: { clave, base, mes, cfg, vuelos:{dia:[...]}, dias:{dia:{filas}}, hist:[...] }
  dia: null,          // "01".."31" o "RES"
  ver: null,          // copia del historial que se está viendo (solo lectura)
  comparar: null,     // copia del historial contra la que se compara
  undo: [],
  marcado: null,      // vuelo resaltado
  sel: null,          // bloque seleccionado {r,fid,k}
  foco: null,
};
const cfg = () => APP.rec.cfg;
APP.reglas = JSON.parse(JSON.stringify(SC.REGLAS_DEFECTO));
APP.estReglas = [];
// Lee de IndexedDB las reglas guardadas (__config__) y las mezcla con los valores de fábrica, para que un campo nuevo tenga valor.
async function cargarReglas() {
  try { const r = await DB.get("__config__"); if (r && r.reglas) APP.reglas = Object.assign(clon(SC.REGLAS_DEFECTO), r.reglas); } catch (e) {}
}
let tCfgCarpeta = null;
// Guarda APP.reglas en IndexedDB y, 3 s después, una copia en la carpeta de trabajo (CONFIGURACION_VALIDADOR.json).
function guardarReglas() {
  const p = DB.put({ clave: "__config__", reglas: APP.reglas }).then(() => {
    APP.reglasGuardadas = new Date();
    const el = $("#estReglas"); if (el) { el.textContent = "Guardado ✓ " + horaCorta(APP.reglasGuardadas); el.className = "est-reglas ok"; }
    return true;
  }).catch(() => { const el = $("#estReglas"); if (el) { el.textContent = "No se pudo guardar"; el.className = "est-reglas malo"; } return false; });
  // copia de reglas, puestos fijos y personas en la carpeta de trabajo
  clearTimeout(tCfgCarpeta);
  tCfgCarpeta = setTimeout(() => { if (CARPETA.ok) escribirEnCarpeta("", "CONFIGURACION_VALIDADOR.json", JSON.stringify(APP.reglas)); }, 3000);
  return p;
}
const horaCorta = t => t.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
// Aplica esquemas y exclusiones a los vuelos de la proyección abierta (envoltorio de SC.aplicarReglas).
function aplicarReglas() {
  if (!APP.rec) return;
  APP.estReglas = SC.aplicarReglas(APP.rec.vuelos, APP.rec.base, APP.reglas);
  extenderTransitos(APP.rec);                                  // cuadritos de 15 min sumados a vuelos con tránsito largo
}
const fuenteDias = () => (APP.ver ? APP.ver.dias : APP.rec.dias);
const soloLectura = () => !!APP.ver;
const diasDelMes = () => Object.keys(APP.rec.vuelos).sort();
const vuelosDia = d => (APP.rec.vuelos[d] || []).filter(v => !v.excluido);
const excluidosDia = d => (APP.rec.vuelos[d] || []).filter(v => v.excluido);

// Fila nueva del sorteo, sin horario, piezas ni textos.
function filaVacia() { return { id: uid(), marca: "", estado: "", horario: "", asig: [], texto: {} }; }
// Devuelve el día d de la fuente (la proyección o la copia del historial que se está viendo), creándolo vacío si no existe.
function diaDe(d, fuente = fuenteDias()) {
  if (!fuente[d]) fuente[d] = { filas: Array.from({ length: cfg().filasPorDia }, filaVacia) };
  return fuente[d];
}

/* turnos que cruzan medianoche -> filas ANTERIOR del día siguiente */
function sincronizarAnterior(d) {
  const dias = diasDelMes();
  const i = dias.indexOf(d);
  if (i <= 0) return;
  const previo = APP.rec.dias[dias[i - 1]];
  const dia = diaDe(d, APP.rec.dias);
  const cruzan = previo ? SC.turnosQueCruzan(previo, cfg()) : [];
  const enlazadas = dia.filas.filter(f => f.enlace);
  for (const c of cruzan) {
    let f = enlazadas.find(x => x.enlace === c.origen);
    if (!f) {   // fila ANTERIOR escrita a mano o importada con el mismo horario: se enlaza en vez de duplicarla
      f = dia.filas.find(x => !x.enlace && SC.up(x.marca) === "ANTERIOR" && SC.up(x.horario).replace(/\s+/g, "") === SC.up(c.horario).replace(/\s+/g, ""));
      if (f) { f.enlace = c.origen; enlazadas.push(f); }
    }
    if (f) { f.horario = c.horario; if (c.fijo) f.fijo = c.fijo; else delete f.fijo; }
    else {
      const nueva = Object.assign(filaVacia(), { marca: "ANTERIOR", horario: c.horario, enlace: c.origen }, c.fijo ? { fijo: c.fijo } : {});
      const pos = dia.filas.findIndex(x => SC.up(x.marca) !== "ANTERIOR");
      dia.filas.splice(pos < 0 ? dia.filas.length : pos, 0, nueva);
      // quitar una fila vacía del final para no crecer sin límite
      const k = dia.filas.length - 1;
      if (dia.filas.length > (dia.filasDia || cfg().filasPorDia) && esFilaVacia(dia.filas[k])) dia.filas.splice(k, 1);
    }
  }
  // filas enlazadas cuyo turno de origen ya no cruza: se quitan si están vacías
  dia.filas = dia.filas.filter(f => !f.enlace || cruzan.some(c => c.origen === f.enlace) ||
    (f.asig.length || Object.keys(f.texto).length ? (delete f.enlace, delete f.fijo, true) : false));
  ordenarDia(dia);
}

/* Orden del sorteo: percnotas ANTERIOR · otros turnos ANTERIOR · turnos del día · carga · percnotas que empiezan hoy */
function ordenarDia(dia, filasPorDia = cfg().filasPorDia) {
  if (dia.filasDia) filasPorDia = dia.filasDia;          // este día tiene su propio número de filas
  const ant = x => SC.up(x.marca) === "ANTERIOR";
  const g = { antP: [], antO: [], dia: [], carga: [], perc: [] };
  for (const f of dia.filas) {
    if (ant(f)) (f.fijo ? g.antP : g.antO).push(f);
    else if (f.fijo) (f.fijo.tipo === "CARGA" ? g.carga : g.perc).push(f);     // terna y otro puesto van con las percnotas
    else g.dia.push(f);
  }
  // dentro de cada bloque: por hora de entrada y luego por el orden de la configuración
  const ord = APP.rec ? fijosBase(APP.rec.base).map(f => f.id) : [];
  const clave = f => [aMin(f.horario) ?? 9999, ord.indexOf(f.fijo.id), +String(f.fijo.clave).split("#")[1] || 0];
  const cmp = (a, b) => { const x = clave(a), y = clave(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
  g.antP.sort((a, b) => (a.fijo.tipo === "CARGA") - (b.fijo.tipo === "CARGA") || cmp(a, b));
  g.carga.sort(cmp); g.perc.sort(cmp);
  const total = () => g.antP.length + g.antO.length + g.dia.length + g.carga.length + g.perc.length;
  while (total() < filasPorDia) g.dia.push(filaVacia());
  while (total() > filasPorDia && g.dia.length && esFilaVacia(g.dia[g.dia.length - 1])) g.dia.pop();
  dia.filas = [...g.antP, ...g.antO, ...g.dia, ...g.carga, ...g.perc];
}

/* ---------------- puestos fijos: percnotas y carga ---------------- */
// Se configuran una vez por base (APP.reglas.fijos[BASE]) y se generan en cada día del mes según el día de la semana.
const DSEM = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const aMin = t => { const m = /^(\d{1,2}):(\d{2})/.exec(SC.norm(t)); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
const horarioFijo = f => `${SC.hhmm(aMin(f.inicio))} A ${SC.hhmm(aMin(f.fin))}`;
// Puestos fijos: hay una configuración GENERAL que usan todas las bases; una base puede tener la suya propia.
const GENERAL = "__GENERAL__";
// Pone al día la forma guardada de los puestos fijos (versiones viejas guardaban una lista por base sin la general).
function migrarFijos() {
  APP.reglas.fijos ||= {};
  if (!APP.reglas.fijosPropios) {          // versiones anteriores: cada base con lista guardada queda como propia
    APP.reglas.fijosPropios = {};
    for (const [b, l] of Object.entries(APP.reglas.fijos)) if (b !== GENERAL && l.length) APP.reglas.fijosPropios[b] = true;
  }
  APP.reglas.fijos[GENERAL] ||= [];
}
const usaPropios = base => { migrarFijos(); return !!APP.reglas.fijosPropios[SC.up(base)]; };
// Lista de puestos fijos que usa una base: la propia si la personalizó, si no la general. Normaliza "cubre".
function fijosBase(base) {
  migrarFijos();
  const clave = usaPropios(base) ? SC.up(base) : GENERAL;
  const l = (APP.reglas.fijos[clave] ||= []);
  l.forEach(f => {
    if (f.tipo === "CARGA") f.cubre = "*";                       // la carga lleva vuelos de cualquier aerolínea
    else if (f.cubre === undefined) f.cubre = "COPA";
    else if (esTodas(f.cubre)) f.cubre = "*";                     // percnota, terna u otro puesto de todas las aerolíneas
    else f.cubre = String(f.cubre).split(/[,;]+/)[0].trim();      // o de una sola
  });
  return l;
}
// Tipos de puesto fijo: percnota, terna y otro puesto llevan vuelos de su aerolínea o de todas ("*");
// la carga lleva de todas. El optimizador llena percnotas, ternas y carga; "otro puesto" solo se llena a mano.
const TIPOS_FIJO = { PERC: "Percnota", TERNA: "Terna", CARGA: "Carga", OTRO: "Otro puesto" };
const nombreFijo = fj => (fj.tipo === "OTRO" ? (SC.up(fj.etiqueta) || "OTRO PUESTO") : fj.tipo === "PERC" ? "PERC" : fj.tipo);
const esTodas = c => /^\s*(\*|TODAS?)\s*$/i.test(String(c || ""));
const fijoValido = f => aMin(f.inicio) !== null && aMin(f.fin) !== null && aMin(f.inicio) !== aMin(f.fin) && f.cantidad > 0;
const esFijoHoy = x => x.fijo && SC.up(x.marca) !== "ANTERIOR";
// Proyectos (aerolíneas) que aparecen en el manning abierto o en las reglas de la base, para listas desplegables.
function proyectosBase() {
  const s = new Set();
  if (APP.rec) Object.values(APP.rec.vuelos).flat().forEach(v => v.proyecto && s.add(SC.up(v.proyecto)));
  ((APP.reglas || {}).reglas || []).filter(r => !APP.rec || SC.up(r.base) === SC.up(APP.rec.base)).forEach(r => r.proyecto && s.add(SC.up(r.proyecto)));
  return [...s].sort();
}
const prefijoDe = proy => { const p = cfg().prefijos || {}; const k = Object.keys(p).find(x => SC.up(proy).replace(/[\s-]/g, "").startsWith(x.replace(/[\s-]/g, ""))); return k ? p[k] : SC.up(proy).slice(0, 2); };
// Crea, actualiza o quita en cada día del mes las filas de percnotas y carga según la configuración,
// los ajustes de un solo día (horarioDia, fijosQuitados) y las percnotas de los vuelos charter. Luego ordena el día.
function aplicarFijos(rec = APP.rec) {
  const lista = fijosBase(rec.base).filter(fijoValido);
  const [y, m] = rec.mes.split("-").map(Number);
  const primerDia = Object.keys(rec.vuelos).sort()[0];
  for (const d of Object.keys(rec.vuelos).sort()) {
    const dia = rec.dias[d] ||= { filas: Array.from({ length: rec.cfg.filasPorDia }, filaVacia) };
    const ds = new Date(Date.UTC(y, m - 1, +d)).getUTCDay();
    const quiero = [];
    const quitados = dia.fijosQuitados || [];                       // cargas quitadas solo en este día
    for (const f of lista) if (f.dias[ds]) for (let n = 0; n < f.cantidad; n++) if (!quitados.includes(`${f.id}#${n}`)) quiero.push({ clave: `${f.id}#${n}`, f });
    // percnotas de los vuelos charter: turnos escritos a mano para este día
    for (const c of rec.charters || []) (c.percnotas || []).forEach((p, i) => {
      if (p.dia !== d || !SC.leerHorario(p.horario, false, rec.cfg).valido) return;
      const clave = `ch:${c.id}#${i}`;
      if (!quitados.includes(clave)) quiero.push({ clave, horario: SC.norm(p.horario).toUpperCase(), f: { id: `ch:${c.id}`, tipo: "PERC", etiqueta: `PER ${prefijoDe(c.proyecto)} CH`, cubre: c.proyecto, charter: c.id } });
    });
    dia.filas = dia.filas.filter(x => !esFijoHoy(x) || quiero.some(q => q.clave === x.fijo.clave));
    for (const q of quiero) {
      const fj = { clave: q.clave, id: q.f.id, tipo: q.f.tipo, etiqueta: SC.up(q.f.etiqueta) || q.f.tipo, cubre: SC.up(q.f.cubre || "") };
      if (q.f.charter) fj.charter = q.f.charter;
      const horario = q.horario || horarioFijo(q.f);
      let fila = dia.filas.find(x => esFijoHoy(x) && x.fijo.clave === q.clave);
      if (fila) {
        const propio = fila.fijo.horarioDia;   // horario cambiado solo en este día (carga o percnota)
        if (propio) fj.horarioDia = fila.fijo.horarioDia;
        fila.horario = propio || horario; fila.fijo = fj; fila.estado = ""; continue;
      }
      fila = Object.assign(filaVacia(), { horario, fijo: fj });
      let pos = 0;   // después de las filas ANTERIOR y de los puestos fijos ya puestos
      while (pos < dia.filas.length && (SC.up(dia.filas[pos].marca) === "ANTERIOR" || dia.filas[pos].fijo)) pos++;
      dia.filas.splice(pos, 0, fila);
    }
    // primer día del mes: no hay día anterior en el archivo, así que las percnotas/carga que cruzan
    // medianoche desde el último día del mes anterior se crean desde la configuración
    if (d === primerDia) {
      const dsAnt = (ds + 6) % 7;
      const quiereAnt = [];
      for (const f of lista) if (aMin(f.fin) < aMin(f.inicio) && f.dias[dsAnt]) for (let n = 0; n < f.cantidad; n++) quiereAnt.push({ clave: `ant:${f.id}#${n}`, f });
      const esAntCfg = x => x.fijo && SC.up(x.marca) === "ANTERIOR" && String(x.fijo.clave).startsWith("ant:");
      dia.filas = dia.filas.filter(x => !esAntCfg(x) || quiereAnt.some(q => q.clave === x.fijo.clave));
      for (const q of quiereAnt) {
        const fj = { clave: q.clave, id: q.f.id, tipo: q.f.tipo, etiqueta: SC.up(q.f.etiqueta) || q.f.tipo, cubre: SC.up(q.f.cubre || "") };
        const fila = dia.filas.find(x => esAntCfg(x) && x.fijo.clave === q.clave);
        if (fila) { fila.horario = horarioFijo(q.f); fila.fijo = fj; }
        else dia.filas.unshift(Object.assign(filaVacia(), { marca: "ANTERIOR", horario: horarioFijo(q.f), fijo: fj }));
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
  const soloEtqYVuelos = x => Object.values(f.texto).some(t => sin(t) === etq(x)) && Object.values(f.texto).every(t => sin(t) === etq(x) || SC.numerosCelda(t).length);
  const carga = fijosBase(APP.rec.base).filter(fijoValido).find(x => x.tipo === "CARGA" && x.dias[ds] && soloEtqYVuelos(x));
  if (h.horas.length !== 2) return carga || null;
  return fijosBase(APP.rec.base).filter(fijoValido).find(x => x.dias[ds] && aMin(x.inicio) === h.horas[0] && aMin(x.fin) === h.horas[1] &&
    Object.values(f.texto).some(t => sin(t) === sin(SC.up(x.etiqueta) || x.tipo)) &&
    Object.values(f.texto).every(t => sin(t) === sin(SC.up(x.etiqueta) || x.tipo) || SC.numerosCelda(t).length)) || carga || null;
}
const esFilaVacia = f => !SC.norm(f.horario) && !SC.norm(f.estado) && !SC.norm(f.marca) && !f.asig.length && !Object.values(f.texto).some(t => SC.norm(t));

/* ---------------- guardado ---------------- */
let tGuardar = null;
// Guarda la proyección en IndexedDB (0,7 s después del último cambio, o ya si inmediato) y programa las copias en la carpeta.
function guardar(inmediato) {
  if (!APP.rec) return;
  clearTimeout(tGuardar);
  const f = async () => {
    APP.rec.actualizado = new Date().toISOString();
    try { await DB.put(APP.rec); $("#guardado").textContent = "Proyección guardada " + new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }); respaldoCarpeta(APP.rec); autoExcel(APP.rec); if (!(APP.claves || []).includes(APP.rec.clave)) refrescarClaves(); }
    catch (e) { $("#guardado").textContent = "No se pudo guardar"; console.error(e); }
  };
  if (inmediato) { tGuardar = null; return f(); }
  $("#guardado").textContent = "Guardando…";
  tGuardar = setTimeout(() => { tGuardar = null; f(); }, 700);
}

/* ---------------- cambios con deshacer ---------------- */
function cambio(d, fn) {
  if (soloLectura()) { toast("Estás viendo el historial: es solo lectura."); return; }
  APP.undo.push({ d, dia: clon(diaDe(d, APP.rec.dias)), sig: siguiente(d) ? clon(diaDe(siguiente(d), APP.rec.dias)) : null });
  if (APP.undo.length > 60) APP.undo.shift();
  fn(diaDe(d, APP.rec.dias));
  autoHorarios(d, diaDe(d, APP.rec.dias));
  if (siguiente(d)) sincronizarAnterior(siguiente(d));
  guardar(); render();
}
// Entrada del turno: la media hora o la hora en punto ANTERIOR al inicio del vuelo, nunca justa
// (vuelo desde las 06:00 → 05:30; 01:30 → 01:00; 00:40 o 00:45 → 00:30). No baja de las 00:00 del día.
const entradaTurno = m => Math.max(0, Math.floor((m - 1) / 30) * 30);
// Horario automático: una fila de turno sin horario escrito a mano toma su horario de las piezas que tiene.
// Entra en la hora en punto o la media hora anterior al primer vuelo (con margen: entradaTurno) y sale en la siguiente después del último
// (si el último termina a las 12:45, sale a las 13:00). Los turnos que armó la máquina no bajan de cfg().minHorasTurno. Si escribes el horario a mano, esa fila ya no cambia
// sola (f.horAuto = false); si lo borras, vuelve a calcularse. Percnotas, carga y filas ANTERIOR no se tocan.
function autoHorarios(d, dia) {
  const pz = {};
  for (const v of vuelosDia(d)) pz[v.id] = SC.piezas(v);
  const redondo = (a, b, minimo) => {                       // franjas a..b -> [entrada, salida] en minutos, a :00/:30
    let ini = entradaTurno(a * 15), fin = Math.ceil((b + 1) * 15 / 30) * 30;
    if (minimo && fin - ini < minimo) { if (ini + minimo <= 1440) fin = ini + minimo; else { fin = Math.max(fin, 1440); ini = Math.max(0, fin - minimo); } }
    return [ini, fin];
  };
  const txt = ([a, b]) => `${SC.hhmm(a)} A ${SC.hhmm(b % 1440)}`;
  for (const f of dia.filas) {
    if (f.fijo || SC.up(f.marca) === "ANTERIOR") continue;
    if (SC.norm(f.horario || "") && !f.horAuto) continue;            // escrito a mano
    const ps = (f.asig || []).map(x => (pz[x.fid] || []).find(y => y.k === x.k)).filter(Boolean).sort((a, b) => a.ini - b.ini);
    if (!ps.length) { if (f.horAuto) { f.horario = ""; delete f.horAuto; delete f.horMin; delete f.horPartido; } continue; }
    // mínimo de horas solo en filas que armó la ubicación automática (f.horMin, en minutos); a mano no hay mínimo
    const minimo = f.horMin === true ? (cfg().minHorasTurno ?? 7) * 60 : (f.horMin || 0);
    let partido = null;
    if (f.horPartido) {                                             // turno partido: se corta en la pausa más larga
      let k = -1, g = -1;
      for (let i = 1; i < ps.length; i++) { const gap = ps[i].ini - (Math.max(...ps.slice(0, i).map(p => p.fin)) + 1); if (gap > g) { g = gap; k = i; } }
      if (k > 0 && g * 15 >= (f.horPartido.pausaMin || 0)) partido = [ps.slice(0, k), ps.slice(k)];
    }
    if (partido) {
      const [t1, t2] = partido.map(l => redondo(l[0].ini, Math.max(...l.map(p => p.fin)), f.horPartido.minTramo));
      if (t2[0] < t1[1]) t2[0] = t1[1];                              // que el segundo tramo no empiece antes de que termine el primero
      f.horario = `${txt(t1)} ${txt(t2)}`;
    } else f.horario = txt(redondo(ps[0].ini, Math.max(...ps.map(p => p.fin)), minimo));
    f.horAuto = true;
  }
}
// Deshace el último cambio guardado en APP.undo (un día del sorteo, la programación, las reglas o los charter).
function deshacer() {
  const u = APP.undo.pop();
  if (!u) return;
  if (u.prog) { APP.rec.prog = u.prog; APP.dia = "PROG"; guardar(); render(); return; }
  if (u.reglas) { APP.reglas = u.reglas; APP.dia = "PROG"; guardarReglas(); render(); return; }
  if (u.todo) { APP.rec.charters = u.todo.charters; APP.rec.dias = u.todo.dias; if (u.novedades) APP.rec.novedades = u.novedades; if (u.transitos) APP.rec.transitos = u.transitos; prepararRegistro(APP.rec); APP.dia = u.todo.dia; cacheVal = {}; guardar(); render(); return; }
  APP.rec.dias[u.d] = u.dia;
  if (u.sig && siguiente(u.d)) APP.rec.dias[siguiente(u.d)] = u.sig;
  APP.dia = u.d; guardar(); render();
}
const siguiente = d => { const ds = diasDelMes(); const i = ds.indexOf(d); return i >= 0 && i < ds.length - 1 ? ds[i + 1] : null; };

/* ---------------- avisos y diálogos ---------------- */
function toast(t) {
  const el = document.createElement("div"); el.className = "toast"; el.textContent = t;
  document.body.appendChild(el); setTimeout(() => el.remove(), 3200);
}
// Cuadro de diálogo: muestra el HTML y los botones; devuelve una promesa con el índice del botón (−1 si se cerró).
function dialogo(titulo, html, botones) {
  return new Promise(ok => {
    const dlg = $("#dlg");
    $("#dlgCuerpo").innerHTML = `<h3>${esc(titulo)}</h3>${html}`;
    $("#dlgPie").innerHTML = botones.map((b, i) => `<button class="btn ${b.prim ? "prim" : "claro"}" value="${i}">${esc(b.t)}</button>`).join("");
    dlg.onclose = () => ok(dlg.returnValue === "" ? -1 : +dlg.returnValue);
    dlg.returnValue = "";
    dlg.showModal();
    const primero = dlg.querySelector("input,textarea,select"); if (primero) primero.focus();
  });
}
// Descarga un archivo generado en memoria (Excel, JSON) con el nombre dado.
function descargar(datos, nombre, tipo) {
  const url = URL.createObjectURL(new Blob([datos], { type: tipo }));
  const a = document.createElement("a"); a.href = url; a.download = nombre; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500);
}

/* ---------------- carga del manning ---------------- */
async function leerLibro(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  return wb;
}
// Convierte una hoja de ExcelJS en una matriz de valores planos (filas x columnas), la entrada de SC.leerManning.
function filasDeHoja(ws) {
  const filas = [];
  ws.eachRow({ includeEmpty: true }, (row, r) => { filas[r - 1] = row.values.slice(1); });
  return filas;
}
// Carga uno o varios manning a la vez (uno por base o uno nacional con varias bases).
async function cargarManning(entrada) {
  const files = [...(entrada instanceof File ? [entrada] : entrada)];
  if (!files.length) return;
  const porClave = {}, avisos = [], fallidos = [];
  for (const file of files) {
    let wb;
    try { wb = await leerLibro(file); } catch (e) { fallidos.push(`${file.name} (no es un .xlsx)`); continue; }
    let datos = null, error = null;
    for (const ws of wb.worksheets) {
      try { datos = SC.leerManning(filasDeHoja(ws), SC.CONFIG_DEFECTO); break; } catch (e) { error = e; }
    }
    if (!datos) { fallidos.push(`${file.name} (${error ? error.message : "sin manning"})`); continue; }
    avisos.push(...datos.avisos);
    for (const [mes, bases] of Object.entries(datos.meses))
      for (const [base, dias] of Object.entries(bases)) porClave[`${base}|${mes}`] = { mes, base, dias, archivo: file.name };
  }
  if (fallidos.length) toast(`No pude leer: ${fallidos.join(", ")}`);
  const opciones = Object.values(porClave);
  if (!opciones.length) return;
  opciones.sort((a, b) => a.mes.localeCompare(b.mes) || a.base.localeCompare(b.base));
  let elegidos = [opciones[0]];
  const mias = new Set((APP.reglas.misBases || []).map(SC.up));
  if (opciones.length > 1) {
    const ya = new Set(APP.claves || []);
    const marcar = o => APP.marcarTodas ? true : mias.size ? mias.has(SC.up(o.base)) : (ya.has(`${o.base}|${o.mes}`) || (APP.rec && APP.rec.base === o.base));
    const html = `<p>${files.length > 1 ? `Los ${files.length} archivos traen` : "El manning trae"} ${opciones.length} bases${new Set(opciones.map(o => o.mes)).size > 1 ? " o meses" : ""}. Marca las que te corresponden: cada una queda como una proyección aparte, las trabajas al tiempo cambiando de pestaña arriba y cada una se exporta en su propio Excel.</p>
      <label class="fila-f" style="margin-bottom:6px"><input type="checkbox" id="opTodas"> <b>Marcar todas</b></label>
      <div id="opLista" style="max-height:300px;overflow:auto;border:1px solid var(--linea);border-radius:4px;padding:6px 8px">${opciones.map((o, i) =>
        `<label class="fila-f" style="padding:2px 0"><input type="checkbox" data-op="${i}" ${marcar(o) ? "checked" : ""}> <b style="min-width:44px">${esc(o.base)}</b> ${esc(nombreMes(o.mes))}
         <small style="color:var(--suave)">${Object.values(o.dias).flat().length} vuelos${files.length > 1 ? ` · ${esc(o.archivo)}` : ""}${ya.has(`${o.base}|${o.mes}`) ? " · ya tiene proyección" : ""}</small></label>`).join("")}</div>
      <label class="fila-f" style="margin-top:10px"><input type="checkbox" id="opRecordar" checked> Recordar las marcadas como mis bases (vendrán marcadas la próxima vez)</label>`;
    const p = dialogo("Escoger bases", html, [{ t: "Cancelar" }, { t: "Abrir las marcadas", prim: true }]);
    $("#opTodas").onchange = e => $("#opLista").querySelectorAll("input").forEach(c => { c.checked = e.target.checked; });
    if (await p !== 1) return;
    const marcadas = [...$("#opLista").querySelectorAll("input:checked")].map(c => opciones[+c.dataset.op]);
    if (!marcadas.length) { toast("No marcaste ninguna base."); return; }
    elegidos = marcadas;
    if ($("#opRecordar").checked) { APP.reglas.misBases = [...new Set(marcadas.map(o => SC.up(o.base)))]; guardarReglas(); }
  }
  if (opciones.length === 1 && (APP.reglas.misBases || []).length && !mias.has(SC.up(opciones[0].base))) {
    APP.reglas.misBases = [...APP.reglas.misBases, SC.up(opciones[0].base)]; guardarReglas();
  }
  if (APP.rec) { clearTimeout(tGuardar); await guardar(true); }   // lo que estabas haciendo queda guardado antes de abrir la otra base
  const previos = await Promise.all(elegidos.map(o => DB.get(`${o.base}|${o.mes}`)));
  let conservar = true;
  if (previos.some(Boolean)) {
    const nombres = elegidos.filter((o, i) => previos[i]).map(o => `<b>${esc(o.base)}</b> · ${esc(nombreMes(o.mes))}`).join(", ");
    const r = await dialogo("Ya hay proyecciones guardadas",
      `<p>Ya existe una proyección de ${nombres}.</p>
       <p class="nota">Si las conservas, se actualizan los vuelos con este manning y se mantienen los turnos y asignaciones. Las piezas de vuelos que ya no estén en el manning aparecerán como alerta.</p>`,
      [{ t: "Cancelar" }, { t: "Empezar de cero" }, { t: "Conservar asignaciones", prim: true }]);
    if (r <= 0) return;
    conservar = r === 2;
  }
  const recs = elegidos.map((o, i) => {
    const rec = (conservar && previos[i]) || { clave: `${o.base}|${o.mes}`, base: o.base, mes: o.mes, cfg: clon(SC.CONFIG_DEFECTO), dias: {}, hist: [] };
    if (!conservar && previos[i]) rec.hist = previos[i].hist || [];      // el historial no se pierde al empezar de cero
    rec.vuelos = o.dias;
    rec.manning = { archivo: o.archivo, cargado: new Date().toISOString() };
    rec.cfg = Object.assign(clon(SC.CONFIG_DEFECTO), rec.cfg || {});
    SC.recodificar(rec.vuelos, rec.cfg);
    return rec;
  });
  for (const rec of recs.slice(1)) { rec.actualizado = new Date().toISOString(); await DB.put(rec); }
  abrirRegistro(recs[0]);
  await guardar(true);
  if (recs.length > 1) toast(`${recs.length} bases cargadas: ${recs.map(r => r.base).join(", ")}. Cambia de base en las pestañas de arriba.`);
  else if (avisos.length) toast(avisos[0]);
}
// Deja lista una proyección al abrirla: valores por defecto y migraciones, charter, reglas, días, puestos fijos y filas ANTERIOR.
function prepararRegistro(rec) {
  rec.cfg = Object.assign(clon(SC.CONFIG_DEFECTO), rec.cfg || {});
  if (!rec.cfg.filasV2) { if (rec.cfg.filasPorDia === 40) rec.cfg.filasPorDia = 30; rec.cfg.filasV2 = true; }   // el valor por defecto pasó de 40 a 30
  rec.hist ||= []; rec.dias ||= {};
  APP.rec = rec; APP.ver = null; APP.comparar = null;
  aplicarCharters(rec);
  aplicarNovedades(rec);
  aplicarReglas();
  for (const d of diasDelMes()) { diaDe(d, rec.dias); }
  aplicarFijos(rec);
  for (const d of diasDelMes()) sincronizarAnterior(d);
}
// Abre una proyección en pantalla (limpia deshacer y selección) y la dibuja.
function abrirRegistro(rec, dia = "RES") {
  prepararRegistro(rec);
  APP.undo = []; APP.marcado = null; APP.sel = null;
  APP.dia = /^\d+$/.test(dia) && !rec.vuelos[dia] ? "RES" : dia;
  render();
  refrescarClaves();
}
/* ---------------- varias bases: selector de la barra ---------------- */
async function refrescarClaves() {
  try { APP.claves = (await DB.claves()).sort(); } catch (e) { APP.claves = []; }
  pintarCtx();
}
const mesCorto = m => { const [y, mm] = m.split("-"); return new Date(Date.UTC(+y, +mm - 1, 15)).toLocaleDateString("es-CO", { month: "short", year: "numeric", timeZone: "UTC" }); };
// Barra superior: base y mes abiertos, modo (proyección o historial) y pestañas de las otras proyecciones guardadas.
function pintarCtx() {
  const ctx = $("#ctx");
  if (!APP.rec) { ctx.textContent = "Sin manning cargado"; return; }
  const todas = [...new Set([...(APP.claves || []), APP.rec.clave])].sort((a, b) => a.split("|")[1].localeCompare(b.split("|")[1]) || a.localeCompare(b));
  const variosMeses = new Set(todas.map(k => k.split("|")[1])).size > 1;
  const etq = k => { const [b, m] = k.split("|"); return variosMeses ? `${b} · ${mesCorto(m)}` : b; };
  const modo = APP.ver ? "viendo historial" : "proyección";
  const mismoMes = todas.filter(k => k.endsWith("|" + APP.rec.mes));
  if (mismoMes.length > 1 && mismoMes.length <= 10) {
    ctx.innerHTML = `<span class="pest-bases">${mismoMes.map(k => `<button class="${k === APP.rec.clave ? "act" : ""}" data-rec="${esc(k)}">${esc(k.split("|")[0])}</button>`).join("")}</span>
      ${variosMeses ? `<select id="selRec" title="Otros meses">${todas.map(k => `<option value="${esc(k)}" ${k === APP.rec.clave ? "selected" : ""}>${esc(etq(k))}</option>`).join("")}</select>` : ""} ${esc(nombreMes(APP.rec.mes))} · ${modo}`;
    ctx.querySelectorAll("[data-rec]").forEach(b => b.onclick = () => cambiarRegistro(b.dataset.rec));
  } else ctx.innerHTML = todas.length > 1
    ? `<select id="selRec" title="Cambiar de base">${todas.map(k => `<option value="${esc(k)}" ${k === APP.rec.clave ? "selected" : ""}>${esc(etq(k))}</option>`).join("")}</select> · ${esc(nombreMes(APP.rec.mes))} · ${modo}`
    : `<b>${esc(APP.rec.base)}</b> · ${esc(nombreMes(APP.rec.mes))} · ${modo}`;
  const sel = $("#selRec");
  if (sel) sel.onchange = e => cambiarRegistro(e.target.value);
}
// Guarda la proyección actual y abre otra (clic en la pestaña de otra base).
async function cambiarRegistro(clave) {
  if (APP.rec && clave === APP.rec.clave) return;
  const dia = APP.dia;
  clearTimeout(tGuardar); await guardar(true);
  const r = await DB.get(clave);
  if (r) abrirRegistro(r, dia); else { toast("No encontré esa proyección."); refrescarClaves(); }
}
const nombreMes = m => { const [y, mm] = m.split("-"); return new Date(Date.UTC(+y, +mm - 1, 15)).toLocaleDateString("es-CO", { month: "long", year: "numeric", timeZone: "UTC" }); };
const fechaHora = iso => iso ? new Date(iso).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" }) : "—";
const diaSemana = (mes, d) => { const [y, m] = mes.split("-"); return DIAS_SEM[new Date(Date.UTC(+y, +m - 1, +d)).getUTCDay()]; };

/* ---------------- validación con caché por render ---------------- */
let cacheVal = {};
// Validación del día d con caché: se calcula una vez por render con SC.validarDia.
function val(d) {
  if (!cacheVal[d]) cacheVal[d] = SC.validarDia(vuelosDia(d), diaDe(d), cfg());
  return cacheVal[d];
}

/* ================================ RENDER ================================ */
// La última base y día abiertos se guardan para volver a abrirlos solos la próxima vez.
let tSesion = null, ultSesion = "";
// Anota qué proyección y qué día están abiertos, para reabrirlos al volver a abrir el archivo.
function recordarSesion() {
  const v = APP.rec && !APP.ver ? `${APP.rec.clave}|${APP.dia}` : "";
  if (v === ultSesion) return;
  ultSesion = v; clearTimeout(tSesion);
  tSesion = setTimeout(() => {
    (APP.rec && !APP.ver ? DB.put({ clave: "__sesion__", rec: APP.rec.clave, dia: APP.dia }) : DB.borrar("__sesion__")).catch(() => {});
  }, 300);
}
// Al arrancar: reabre la última proyección y día de la sesión anterior (o la más reciente); si no hay, muestra el inicio.
async function abrirUltimo() {
  try {
    const ses = await DB.get("__sesion__");
    let r = ses && ses.rec ? await DB.get(ses.rec) : null;
    if (!r && (APP.claves || []).length) {          // sin sesión guardada: la proyección modificada más recientemente
      const l = await DB.lista();
      l.sort((a, b) => String(b.actualizado || "").localeCompare(String(a.actualizado || "")));
      r = l[0] || null;
    }
    if (r) { abrirRegistro(r, ses && ses.rec === r.clave ? ses.dia : "RES"); return; }
  } catch (e) { console.error(e); }
  render();
}
// Redibuja toda la pantalla según APP.dia: inicio, Generar manning, Resumen, Reglas, Programación o un día.
function render() {
  cacheVal = {};
  recordarSesion();
  const main = $("#main");
  $("#bDeshacer").disabled = !APP.undo.length || soloLectura();
  if (APP.dia === "GEN") { pintarCtx(); if (APP.rec) renderDias(); renderGen(main); return; }
  if (!APP.rec) { $("#dias").classList.add("oculto"); pintarCtx(); renderInicio(); return; }
  pintarCtx();
  renderDias();
  if (APP.dia === "RES") renderResumen(main); else if (APP.dia === "REG") renderReglas(main); else if (APP.dia === "PROG") renderProg(main); else if (APP.dia === "NOV") renderNov(main); else if (APP.dia === "ITI") renderItinerario(main); else if (APP.dia === "TRA") renderTra(main); else renderDia(main);
}

// Pantalla de inicio: cargar manning, generar manning y lista de proyecciones guardadas en el navegador.
function renderInicio() {
  const main = $("#main");
  main.innerHTML = `<section class="inicio">
    <h2>Valida el sorteo contra el manning</h2>
    <p>Carga el manning del mes de una base. Se crean todos los días del mes con sus vuelos; en cada día escribes los turnos y arrastras las posiciones de cada vuelo a la fila de la persona que lo cubre.</p>
    <div class="soltar" id="soltar"><p style="margin:0 0 10px;color:var(--texto)">Arrastra aquí el manning (.xlsx). Puedes soltar varios a la vez, uno por base.</p>
      <button class="btn prim" id="bCargarIni">Escoger archivo</button></div>
    <p style="margin:12px 0 0">¿Todavía no tienes el manning? <button class="btn claro" id="bGenIni">Generar manning desde el consolidado de vuelos</button></p>
    <h3 style="font-size:16px;margin:24px 0 6px">Proyecciones guardadas en este navegador</h3>
    <p class="sub" style="color:var(--suave);margin:0 0 6px">Se guardan solas en este navegador y siguen aquí al cerrar el archivo o apagar el equipo. Se pierden si borras los datos de navegación, usas otro navegador o la ventana de incógnito. Para tener copia en OneDrive, usa Archivo → Carpeta de trabajo.</p>
    <ul class="guardados" id="lGuardados"><li style="color:var(--suave)">Buscando…</li></ul>
  </section>`;
  $("#bCargarIni").onclick = () => $("#fManning").click();
  $("#bGenIni").onclick = () => { APP.dia = "GEN"; render(); };
  const z = $("#soltar");
  z.ondragover = e => { e.preventDefault(); z.classList.add("sobre"); };
  z.ondragleave = () => z.classList.remove("sobre");
  z.ondrop = e => { e.preventDefault(); z.classList.remove("sobre"); if (e.dataTransfer.files.length) cargarManning(e.dataTransfer.files); };
  DB.lista().then(lista => {
    const ul = $("#lGuardados"); if (!ul) return;
    lista.sort((a, b) => String(b.actualizado).localeCompare(String(a.actualizado)));
    ul.innerHTML = lista.length ? lista.map(r => `<li><span><b>${esc(r.base)}</b> · ${esc(nombreMes(r.mes))}
        <small style="color:var(--suave)"> · actualizado ${esc(fechaHora(r.actualizado))} · ${r.hist?.length || 0} copia(s) en historial</small></span>
        <span><button class="btn claro" data-abrir="${esc(r.clave)}">Abrir</button>
        <button class="btn claro" data-borrar="${esc(r.clave)}">Eliminar</button></span></li>`).join("")
      : `<li style="color:var(--suave)">Todavía no hay proyecciones. Carga un manning para empezar.</li>`;
    ul.onclick = async e => {
      const a = e.target.dataset.abrir, b = e.target.dataset.borrar;
      if (a) abrirRegistro(await DB.get(a));
      if (b) {
        const r = await dialogo("Eliminar proyección", `<p>Se borra la proyección <b>${esc(b.replace("|", " · "))}</b> y su historial de este equipo. Esto no se puede deshacer.</p>`, [{ t: "Cancelar" }, { t: "Eliminar", prim: true }]);
        if (r === 1) { await DB.borrar(b); refrescarClaves(); renderInicio(); }
      }
    };
  }).catch(() => { $("#lGuardados").innerHTML = `<li>Este navegador no permite guardar datos locales. Usa "Descargar respaldo" para no perder el trabajo.</li>`; });
}

// Barra de pestañas: Resumen, Reglas, Programación, Generar manning y un botón por día (verde u rojo según alertas).
function renderDias() {
  const nav = $("#dias"); nav.classList.remove("oculto");
  const html = [`<button class="dia-t res ${APP.dia === "RES" ? "act" : ""}" data-dia="RES">Resumen del mes</button>`,
                `<button class="dia-t res ${APP.dia === "REG" ? "act" : ""}" data-dia="REG">Reglas de ${esc(APP.rec.base)}</button>`,
                `<button class="dia-t res ${APP.dia === "PROG" ? "act" : ""}" data-dia="PROG">Programación</button>`,
                `<button class="dia-t res ${APP.dia === "GEN" ? "act" : ""}" data-dia="GEN" title="Crear el manning desde el consolidado de vuelos">Generar manning</button>`,
                `<button class="dia-t res ${APP.dia === "ITI" ? "act" : ""}" data-dia="ITI" title="Todos los vuelos del mes, con buscador">Itinerario</button>`,
                `<button class="dia-t res ${APP.dia === "NOV" ? "act" : ""}" data-dia="NOV" title="Comparar con la actualización de Wingo o JetSMART">Novedades${(APP.rec.novedades || []).length ? ` (${APP.rec.novedades.length})` : ""}</button>`,
                `<button class="dia-t res ${APP.dia === "TRA" ? "act" : ""} ${Object.values(APP.rec.transitos || {}).some(t => t.dorado) ? "dorado" : ""}" data-dia="TRA" title="Tránsitos largos de JetSMART">Tránsitos</button>`];
  for (const d of diasDelMes()) {
    const v = val(d);
    const n = v.alertas.length;
    html.push(`<button class="dia-t ${n ? "mal" : "ok"} ${APP.dia === d ? "act" : ""}" data-dia="${d}" title="${n} alerta(s)">
      <span class="s">${diaSemana(APP.rec.mes, d)}</span><span class="d num">${+d}</span><span class="e"></span></button>`);
  }
  nav.innerHTML = html.join("");
}

/* ---------------- buscador del sorteo: busca un vuelo en todos los días y lleva hasta él ---------------- */
// Dónde está cada vuelo que coincide: día, fila (o bandeja si tiene posiciones por asignar) y el vuelo.
function buscarEnSorteo(q) {
  const t = SC.up(q || "").replace(/[\s-]+/g, ""); if (t.length < 2) return [];
  const out = [];
  for (const d of diasDelMes()) {
    const v = val(d), dia = diaDe(d);
    for (const x of vuelosDia(d)) {
      if (!SC.up(`${x.codigo}|${x.vuelo}|${x.num}`).replace(/[\s-]+/g, "").includes(t)) continue;
      const filas = dia.filas.map((f, r) => ((f.asig || []).some(a => a.fid === x.id) ? r : -1)).filter(r => r >= 0);
      const pend = v.pendientes.filter(p => p.fid === x.id).length;
      out.push({ d, fid: x.id, codigo: x.codigo, etd: x.etdTxt, proyecto: x.proyecto, filas, pend });
    }
  }
  return out;
}
// Abre el día del vuelo y lo señala: se desplaza hasta su primera celda en el sorteo o, si no está ubicado, hasta la bandeja.
function irAVuelo(d, fid) {
  APP.marcado = fid; APP.flash = fid;
  if (APP.dia !== d) { APP.dia = d; render(); window.scrollTo(0, 0); } else render();
}
function irAPieza(fid) {
  const sel = `[data-fid="${CSS.escape(fid)}"]`;
  const el = document.querySelector(`#tablero .fila ${sel}`) || document.querySelector(`.pieza${sel}`) || document.querySelector(`#tVuelos tr${sel}`);
  if (!el) return;
  el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
  document.querySelectorAll(`#tablero ${sel}, .pieza${sel}`).forEach(x => { x.classList.remove("destello"); void x.offsetWidth; x.classList.add("destello"); });
}
function bindBuscaSorteo() {
  const inp = $("#busqS"), res = $("#resS"); if (!inp) return;
  let lista = [];
  const pintar = () => {
    lista = buscarEnSorteo(inp.value);
    if (!SC.norm(inp.value)) { res.hidden = true; return; }
    res.hidden = false;
    res.innerHTML = lista.length ? lista.slice(0, 40).map((x, i) => `<button type="button" data-ir="${i}"><b>${esc(x.codigo)}</b> · día ${+x.d} · ETD ${esc(x.etd)}
        <small>${x.filas.length ? `fila ${x.filas.map(r => r + 1).join(", ")}` : ""}${x.filas.length && x.pend ? " · " : ""}${x.pend ? `${x.pend} por asignar (bandeja)` : ""}</small></button>`).join("") + (lista.length > 40 ? `<small>… y ${lista.length - 40} más</small>` : "")
      : `<small>Ningún vuelo con "${esc(inp.value)}" en este mes.</small>`;
  };
  inp.oninput = () => { APP.busqS = inp.value; pintar(); };
  inp.onfocus = () => { if (SC.norm(inp.value)) pintar(); };
  inp.onkeydown = e => {
    if (e.key === "Enter") { const aqui = lista.find(x => x.d === APP.dia) || lista[0]; if (aqui) { res.hidden = true; irAVuelo(aqui.d, aqui.fid); } }
    if (e.key === "Escape") { res.hidden = true; }
  };
  res.onclick = e => { const b = e.target.closest("[data-ir]"); if (!b) return; const x = lista[+b.dataset.ir]; res.hidden = true; irAVuelo(x.d, x.fid); };
  document.addEventListener("pointerdown", function fuera(ev) { if (!ev.target.closest(".busca-s")) { res.hidden = true; document.removeEventListener("pointerdown", fuera); } });
}

/* ---------------- horas grasa: tiempo de turno sin vuelos asignados ---------------- */
// Por cada fila con horario, en este día: franjas del turno, franjas con al menos un vuelo y la diferencia (grasa).
// Las filas ANTERIOR cuentan solo su parte de este día. Se filtra por tipo de turno (vuelos, percnota, carga, terna, otros).
const TIPOS_GRASA = { VUELO: "Turnos de vuelos", PERC: "Percnota", CARGA: "Carga", TERNA: "Terna", OTRO: "Otros puestos fijos" };
function horasGrasa(d) {
  const v = val(d), dia = diaDe(d), sel = APP.grasaTipos || Object.fromEntries(Object.keys(TIPOS_GRASA).map(k => [k, true]));
  const filas = []; let tot = 0, cub = 0;
  dia.filas.forEach((f, r) => {
    const tipo = f.fijo ? (TIPOS_GRASA[f.fijo.tipo] ? f.fijo.tipo : "PERC") : "VUELO";
    const vf = v.filas[r]; if (!vf || !sel[tipo]) return;
    const turno = vf.celdas.filter(c => c.turno).length; if (!turno) return;
    const conV = vf.celdas.filter(c => c.turno && c.codigos.length).length;
    filas.push({ r, tipo, horario: f.horario, ant: SC.up(f.marca) === "ANTERIOR", h: turno / 4, hv: conV / 4, g: (turno - conV) / 4 });
    tot += turno; cub += conV;
  });
  return { filas, total: tot / 4, conVuelos: cub / 4, grasa: (tot - cub) / 4, pct: tot ? (tot - cub) / tot * 100 : 0 };
}
function htmlGrasa(d) {
  const g = horasGrasa(d), sel = APP.grasaTipos || Object.fromEntries(Object.keys(TIPOS_GRASA).map(k => [k, true]));
  const hf = x => x.toFixed(2).replace(/\.?0+$/, "");
  return `<div class="panel-grasa" id="panelGrasa"><div class="pg-cab"><b>Horas grasa del día ${+d}</b><button class="btn claro" id="bGrasaX" title="Cerrar">×</button></div>
    <div class="pg-tipos">${Object.entries(TIPOS_GRASA).map(([k, n]) => `<label><input type="checkbox" data-gt="${k}" ${sel[k] ? "checked" : ""}> ${n}</label>`).join("")}</div>
    <div class="pg-total"><span class="pg-pct ${g.pct > 40 ? "malo" : ""}">${g.pct.toFixed(1)}%</span> de grasa · ${hf(g.grasa)} h sin vuelos de ${hf(g.total)} h de turno (${hf(g.conVuelos)} h con vuelos)</div>
    <div class="pg-lista"><table><thead><tr><th>Fila</th><th>Turno</th><th>Tipo</th><th>Horas</th><th>Con vuelos</th><th>Grasa</th></tr></thead><tbody>
    ${g.filas.map(x => `<tr data-gr="${x.r}"><td class="num">${x.r + 1}</td><td class="num">${esc(x.horario)}${x.ant ? " <small>(anterior)</small>" : ""}</td><td>${esc(TIPOS_GRASA[x.tipo])}</td><td class="num">${hf(x.h)}</td><td class="num">${hf(x.hv)}</td>
      <td class="num ${x.h && x.g / x.h > 0.5 ? "malo" : ""}"><b>${hf(x.g)} h</b> <small>${x.h ? (x.g / x.h * 100).toFixed(0) : 0}%</small></td></tr>`).join("") || `<tr><td colspan="6" class="sub">No hay turnos de los tipos marcados.</td></tr>`}
    </tbody></table></div></div>`;
}
function bindGrasa(d) {
  $("#bGrasa").onclick = () => { APP.verGrasa = !APP.verGrasa; guardarScroll(); render(); };
  const x = $("#bGrasaX"); if (x) x.onclick = () => { APP.verGrasa = false; guardarScroll(); render(); };
  document.querySelectorAll("[data-gt]").forEach(c => c.onchange = () => {
    APP.grasaTipos = Object.fromEntries([...document.querySelectorAll("[data-gt]")].map(e => [e.dataset.gt, e.checked])); guardarScroll(); render(); });
  document.querySelectorAll("[data-gr]").forEach(tr => tr.onclick = () => { const f = document.querySelector(`#tablero .fila[data-r="${tr.dataset.gr}"]`); if (f) { f.scrollIntoView({ block: "center", behavior: "smooth" }); f.classList.remove("destello"); void f.offsetWidth; f.classList.add("destello"); } });
}
// Pantalla Itinerario: todos los vuelos del mes en una tabla, con buscador por número de vuelo, proyecto o fecha.
// Clic en un vuelo: abre su día con el vuelo resaltado.
function renderItinerario(main) {
  const [y, m] = APP.rec.mes.split("-").map(Number);
  const filas = [];
  for (const d of diasDelMes()) {
    const v = val(d), fecha = new Date(Date.UTC(y, m - 1, +d));
    for (const x of [...(APP.rec.vuelos[d] || [])].sort((a, b) => (a.etd ?? 0) - (b.etd ?? 0))) {
      const i = v.infoV[x.id];
      const nov = x.novedad === "NUEVO" ? `<span class="tag-nov nuevo">NUEVO</span>` : x.cancelado ? `<span class="tag-nov cancelado">CANCELADO</span>`
        : x.cambio ? `<span class="tag-nov ${x.cambio.tipo === "ATRASO" ? "atraso" : "adelanto"}">${x.cambio.tipo} ${x.cambio.min}′</span>` : "";
      const tr = transitoDe(d, x);
      const buscar = [x.codigo, x.vuelo, x.proyecto, `${+d}/${m}`, `${d}/${String(m).padStart(2, "0")}`, `${d}/${String(m).padStart(2, "0")}/${y}`, `${y}-${String(m).padStart(2, "0")}-${d}`, DSEM[fecha.getUTCDay()]].join("|");
      filas.push(`<tr class="vuelo ${x.excluido ? "v-excl" : ""}" data-dia="${d}" data-fid="${esc(x.id)}" data-b="${esc("|" + SC.up(buscar).replace(/[\s-]+/g, "") + "|")}">
        <td class="num">${DSEM[fecha.getUTCDay()]} ${d}/${String(m).padStart(2, "0")}</td><td class="num">${esc(x.codigo)}${tagFerry(x)}</td><td>${esc(x.proyecto)}</td><td class="num">${esc(x.etdTxt)}</td>
        <td>${esc(x.origen)}</td><td>${esc(x.destino)}</td><td class="num">${x.excluido ? "—" : i ? (i.reqMax ? `${i.cob}/${i.reqMax}` : "—") : ""}</td>
        <td>${x.excluido ? `<span class="sub">excluido</span>` : i ? esc(i.estado) : ""}</td><td>${x.charter ? `<span class="tag-ch">CHARTER</span>` : ""}${nov}${tr ? ` <span class="tag-nov ${tr.dorado ? "dorado" : "tr"}">TR ${durTxt(tr.min)}</span>` : ""}</td></tr>`);
    }
  }
  main.innerHTML = `${avisoHist()}<div class="cab-dia"><h2>Itinerario de ${esc(APP.rec.base)} · ${esc(nombreMes(APP.rec.mes))}</h2><span class="sub">Todos los vuelos del mes, con sus novedades. Clic en un vuelo para abrir su día.</span></div>
    <div class="panel"><h3><input type="search" id="busqI" class="buscador ancho" placeholder="Buscar por número de vuelo, proyecto o fecha (ej. 5301, JETSMART, 26/11, Lun)" value="${esc(APP.busqI || "")}"> <span id="cuentaI"></span></h3>
      <div class="desliza" style="max-height:none"><table class="t-iti"><thead><tr><th>Fecha</th><th>Vuelo</th><th>Proyecto</th><th>ETD</th><th>Origen</th><th>Destino</th><th>Posiciones</th><th>Validación</th><th>Novedad</th></tr></thead>
      <tbody id="tIti">${filas.join("")}</tbody></table></div></div>`;
  bindAvisoHist();
  const filtrar = () => {
    const ts = SC.up(APP.busqI || "").split(/\s+/).map(t => t.replace(/-/g, "")).filter(Boolean); let n = 0;
    // una fecha (con /) tiene que coincidir completa: 5/10 no trae el 15/10 ni el 25/10
    document.querySelectorAll("#tIti tr").forEach(tr => { const ok = ts.every(t => (t.includes("/") ? tr.dataset.b.includes("|" + t + "|") : tr.dataset.b.includes(t))); tr.style.display = ok ? "" : "none"; if (ok) n++; });
    $("#cuentaI").textContent = `${n} de ${filas.length} vuelos`;
  };
  filtrar();
  $("#busqI").oninput = e => { APP.busqI = e.target.value; filtrar(); };
  $("#tIti").onclick = e => { const tr = e.target.closest("tr[data-dia]"); if (!tr) return; APP.dia = tr.dataset.dia; APP.marcado = tr.dataset.fid; render(); window.scrollTo(0, 0); };
}
// Pantalla Resumen del mes: estado y contadores de cada día, y comparación contra el historial si está activa.
function renderResumen(main) {
  const cmp = APP.comparar;
  let filas = "", tot = { v: 0, c: 0, u: 0, n: 0, p: 0, ht: 0, ha: 0, a: 0, ch: 0 };
  for (const d of diasDelMes()) {
    const v = val(d), c = v.cont;
    const ch = cmp ? SC.compararDias(diaDe(d), cmp.dias[d]) : 0;
    tot.v += c.vuelos; tot.c += c.completas; tot.u += c.unaPos; tot.n += c.noAparecen; tot.p += c.piezasPendientes;
    tot.ht += c.horasTurno; tot.ha += c.horasAsig; tot.tv = (tot.tv || 0) + c.turnosVuelo; tot.tc = (tot.tc || 0) + c.turnosCarga; tot.tp = (tot.tp || 0) + c.turnosPerc; tot.a += v.alertas.length; tot.ch += ch;
    filas += `<tr data-dia="${d}"><td>${diaSemana(APP.rec.mes, d)} ${+d}</td><td class="num">${c.vuelos}</td><td class="num">${c.completas}</td>
      <td class="num">${c.unaPos}</td><td class="num ${c.noAparecen ? "malo" : ""}">${c.noAparecen}</td>
      <td class="num ${c.piezasPendientes ? "malo" : ""}">${c.piezasPendientes}</td><td class="num">${c.horasTurno.toFixed(2)}</td>
      <td class="num">${c.horasAsig.toFixed(2)}</td><td class="num">${c.turnosVuelo}</td><td class="num">${c.turnosCarga}</td><td class="num">${c.turnosPerc}</td><td class="num ${v.alertas.length ? "malo" : ""}">${v.alertas.length}</td>
      ${cmp ? `<td class="num">${ch}</td>` : ""}</tr>`;
  }
  main.innerHTML = `${avisoHist()}
    <div class="cab-dia"><h2>Resumen de ${esc(nombreMes(APP.rec.mes))}</h2>
      <span class="sub">${esc(APP.rec.base)} · manning: ${esc(APP.rec.manning?.archivo || "—")}</span></div>
    ${htmlCambiosMes()}
    ${cmp ? `<p class="sub" style="color:var(--suave);margin:0 0 8px">Comparando con la copia del historial "${esc(cmp.nota || "sin nota")}" (${esc(fechaHora(cmp.fecha))}). <button class="btn claro" id="bQuitarCmp">Quitar comparación</button></p>` : ""}
    <div class="panel"><div class="desliza" style="max-height:none"><table class="resumen">
      <thead><tr><th>Día</th><th>Vuelos</th><th>Posiciones completas</th><th>Una sola posición</th><th>No aparecen</th>
      <th>Piezas sin asignar</th><th>Horas en turno</th><th>Horas asignadas</th><th>Turnos de vuelo</th><th>Turnos de carga</th><th>Turnos de percnota</th><th>Alertas</th>${cmp ? "<th>Filas cambiadas</th>" : ""}</tr></thead>
      <tbody>${filas}</tbody>
      <tfoot><tr style="font-weight:600"><td>Total</td><td class="num">${tot.v}</td><td class="num">${tot.c}</td><td class="num">${tot.u}</td>
      <td class="num">${tot.n}</td><td class="num">${tot.p}</td><td class="num">${tot.ht.toFixed(2)}</td><td class="num">${tot.ha.toFixed(2)}</td>
      <td class="num">${tot.tv}</td><td class="num">${tot.tc}</td><td class="num">${tot.tp}</td><td class="num">${tot.a}</td>${cmp ? `<td class="num">${tot.ch}</td>` : ""}</tr></tfoot></table></div></div>`;
  main.querySelectorAll("tbody").forEach(tb => tb.onclick = e => { const tr = e.target.closest("tr[data-dia]"); if (tr) { APP.dia = tr.dataset.dia; render(); } });
  const bdA = $("#bDeshacerArmado"); if (bdA) bdA.onclick = deshacerArmado;
  const boC = $("#bOcultarCambios"); if (boC) boC.onclick = () => { delete APP.rec.armado; APP.antesArmado = null; guardar(); render(); };
  const q = $("#bQuitarCmp"); if (q) q.onclick = () => { APP.comparar = null; render(); };
  bindAvisoHist();
}
// Franja de aviso cuando se está viendo una copia del historial (solo lectura).
function avisoHist() {
  if (!APP.ver) return "";
  return `<div class="aviso-hist"><span>Estás viendo la copia del historial <b>"${esc(APP.ver.nota || "sin nota")}"</b> del ${esc(fechaHora(APP.ver.fecha))}. Es solo lectura.</span>
    <button class="btn claro" id="bVolverProy">Volver a la proyección</button></div>`;
}
// Conecta el botón "Volver a la proyección" de la franja de historial.
function bindAvisoHist() { const b = $("#bVolverProy"); if (b) b.onclick = () => { APP.ver = null; render(); }; }

/* ---------------------------- vista del día ---------------------------- */
function renderDia(main) {
  const d = APP.dia, vuelos = vuelosDia(d), v = val(d), dia = diaDe(d);
  const fecha = new Date(Date.UTC(+APP.rec.mes.slice(0, 4), +APP.rec.mes.slice(5) - 1, +d));
  const titulo = fecha.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const cmpTxt = APP.comparar ? ` · ${SC.compararDias(dia, APP.comparar.dias[d])} fila(s) distintas a la copia del historial` : "";

  const vOrden = [...vuelos].sort((a, b) => (a.etd ?? 0) - (b.etd ?? 0));
  const pendPorV = {};
  v.pendientes.forEach(p => { pendPorV[p.fid] = (pendPorV[p.fid] || 0) + 1; });
  const arm = APP.rec.armado && APP.rec.armado.dias[d];
  const marcaArm = x => { if (!arm) return "";
    if (arm.nuevos.includes(x.codigo)) return ` <span class="tag-arm nuevo" title="No estaba en el día del que se armó">nuevo</span>`;
    const h = arm.hora.find(y => y[0] === x.codigo); return h ? ` <span class="tag-arm" title="Hora en el día del que se armó: ${h[1]}">antes ${h[1]}</span>` : ""; };
  const filasV = vOrden.map(x => {
    const i = v.infoV[x.id];
    const tr = transitoDe(d, x), nov = x.novedad === "NUEVO" ? `<span class="tag-nov nuevo" title="Nuevo: vino en la actualización y no estaba en el manning">NUEVO</span>`
      : x.cancelado ? `<span class="tag-nov cancelado" title="No vino en la última actualización: se dejó en el sorteo">CANCELADO</span>`
      : x.cambio ? `<span class="tag-nov ${x.cambio.tipo === "ATRASO" ? "atraso" : "adelanto"}" title="Antes ${esc(x.cambio.antes)}">${x.cambio.tipo} ${x.cambio.tipo === "ATRASO" ? "+" : "−"}${x.cambio.min}′</span>` : "";
    const tTr = tr ? ` <span class="tag-nov ${tr.dorado ? "dorado" : "tr"}" title="Tránsito ${SC.hhmm(tr.min)} desde ${esc(tr.llega)} (${esc(tr.reg)}), llega ${SC.hhmm(tr.desde)}">TR ${SC.hhmm(tr.min)}${tr.extra ? ` +${tr.extra * 15}′` : ""}</span>` : "";
    return `<tr class="vuelo ${i.ok ? "" : "mal"} ${x.novedad === "NUEVO" ? "v-nuevo" : ""} ${x.cancelado ? "v-cancelado" : ""} ${tr && tr.dorado ? "v-dorado" : ""}" data-fid="${esc(x.id)}"><td class="marca num">${esc(x.codigo)}${tagFerry(x)}${marcaArm(x)}${x.charter ? ` <span class="tag-ch" title="Vuelo charter: no viene en el manning">CHARTER</span>` : ""} ${nov}${tTr}</td><td>${esc(x.proyecto)}</td>
      <td class="num">${esc(x.etdTxt)}</td><td>${esc(x.destino)}</td><td class="marca num" title="${esc(x.regla ? "Regla: " + x.regla : "Sin regla: franjas del archivo")}">${i.reqMax ? `${i.cob}/${i.reqMax}` : "—"}${x.origenNeed !== "regla" ? " *" : ""}</td>
      <td class="marca ${i.ok ? "est-ok" : ""}">${esc(i.estado)}</td><td class="num" style="color:var(--suave)">${pendPorV[x.id] ? pendPorV[x.id] + " sin asignar" : ""}</td></tr>`;
  }).join("");

  const c = v.cont;
  main.innerHTML = `${avisoHist()}
  <div class="cab-dia"><h2>${esc(titulo[0].toUpperCase() + titulo.slice(1))}</h2>
    <span class="sub">${(dia.fijosQuitados || []).length ? `<a href="#" id="bRestCarga" title="Volver a poner las percnotas y cargas quitadas en este día">${dia.fijosQuitados.length} puesto(s) fijo(s) quitado(s) este día · restaurar</a> · ` : ""}${dia.filasDia ? `<a href="#" id="bRestFilas" title="Volver al número de filas de la configuración (${cfg().filasPorDia}); solo se quitan filas vacías">${dia.filas.length} filas en este día · volver a ${cfg().filasPorDia}</a> · ` : ""}${vuelos.length} vuelos · ${c.piezasPendientes} posiciones sin asignar${excluidosDia(d).length ? ` · ${excluidosDia(d).length} vuelos excluidos por las reglas de ${esc(APP.rec.base)}` : ""}${cmpTxt}</span></div>
  ${htmlChartersDia(d)}
  <div class="arriba">
    <div class="panel"><h3>Vuelos del manning <input type="search" id="busqV" class="buscador" placeholder="Buscar vuelo o proyecto" value="${esc(APP.busqV || "")}"> <span>clic para ubicar sus piezas</span></h3>
      <div class="desliza"><table><thead><tr><th>Vuelo</th><th>Proyecto</th><th>ETD</th><th>Destino</th><th>Posiciones</th><th>Validación del vuelo</th><th></th></tr></thead>
      <tbody id="tVuelos">${filasV}</tbody></table></div></div>
    <div class="panel">
      <div class="cont">
        <div><b class="num">${c.completas}</b><small>vuelos con posiciones completas</small></div>
        <div><b class="num">${c.unaPos}</b><small>vuelos con una sola posición</small></div>
        <div><b class="num ${c.noAparecen ? "malo" : ""}">${c.noAparecen}</b><small>vuelos que no aparecen en el sorteo</small></div>
        <div><b class="num">${c.horasTurno.toFixed(2)}</b><small>horas en turno</small></div>
        <div><b class="num">${c.horasAsig.toFixed(2)}</b><small>horas asignadas</small></div>
        <div><b class="num">${c.turnosVuelo}</b><small>turnos de vuelo</small></div>
        <div><b class="num">${c.turnosCarga}</b><small>turnos de carga</small></div>
        <div><b class="num">${c.turnosPerc}</b><small>turnos de percnota</small></div>
      </div>
      ${htmlCambiosDia(d)}
      <h3>Alertas y comentarios <span>${v.alertas.length}</span></h3>
      <ol class="alertas">${v.alertas.length ? v.alertas.map((a, i) => `<li><b class="num">${i + 1}</b>${esc(a)}</li>`).join("")
        : `<li class="sin" style="display:block">Sin alertas: turnos y vuelos cuadran con el manning.</li>`}</ol>
    </div>
  </div>
  <div class="tablero-cab"><h3>Sorteo</h3>
    <span class="busca-s"><input type="search" id="busqS" class="buscador" placeholder="Buscar vuelo en el sorteo (todos los días)" autocomplete="off" value="${esc(APP.busqS || "")}"><div id="resS" class="res-busca" hidden></div></span>
    <span class="ayuda">Escribe el horario de cada fila. Arrastra las piezas a la fila de la persona: cada pieza cae sola en las franjas que le tocan por su ETD, no importa en qué hora la sueltes. Si escribes el número de un vuelo en una celda, también se ubica en su ventana.</span>
    ${Object.values(APP.rec.transitos || {}).some(t => t.dorado) ? `<button class="btn prim" id="bGuardarTrD" title="Quita el dorado de los vuelos con tránsito largo y deja los cuadritos agregados">Guardar cambios de tránsitos</button>` : ""}
    <button class="btn prim" id="bAutoV" ${soloLectura() || !v.pendientes.length ? "disabled" : ""} title="Arma turnos con las posiciones por asignar (8 a 10 h, máximo 12)">Ubicar vuelos automáticamente</button>
    <button class="btn claro" id="bCharter" ${soloLectura() ? "disabled" : ""} title="Un vuelo que no está en el manning, con su propio esquema y, si aplica, su percnota">+ Vuelo charter</button>
    <button class="btn claro" id="bMasFilas" ${soloLectura() ? "disabled" : ""}>Agregar 5 filas</button>
    <button class="btn claro" id="bLimpiar" ${soloLectura() ? "disabled" : ""}>Vaciar el día</button></div>
  <div class="tablero" id="tablero">${htmlTablero(d, v, dia)}</div>
  <button class="burbuja-grasa" id="bGrasa" title="Horas grasa: tiempo de turno sin vuelos asignados">${(() => { const g = horasGrasa(d); return g.total ? `Horas grasa ${g.pct.toFixed(0)}%` : "Horas grasa"; })()}</button>
  ${APP.verGrasa ? htmlGrasa(d) : ""}
  ${soloLectura() ? "" : `<div class="pie-tablero"><button class="btn claro" id="bAddFila" title="Agrega una fila de turno solo en este día">+ Agregar fila</button><span class="sub">Para quitar una fila usa la × de la izquierda. ${dia.filasDia ? "Este día tiene su propio número de filas." : `Todos los días empiezan con ${cfg().filasPorDia} filas (Archivo → Configuración).`}</span></div>`}`;
  bindAvisoHist();
  bindDia(d);
  // buscador del día: filtra la lista de vuelos por número o proyecto (y resalta sus piezas si queda uno solo)
  const filtrarV = () => {
    const q = SC.up(APP.busqV || "").replace(/[\s-]+/g, ""); let vis = [];
    document.querySelectorAll("#tVuelos tr.vuelo").forEach(tr => {
      const ok = !q || SC.up(tr.textContent).replace(/[\s-]+/g, "").includes(q); tr.style.display = ok ? "" : "none"; if (ok) vis.push(tr.dataset.fid); });
    return vis;
  };
  filtrarV();
  $("#busqV").oninput = e => { APP.busqV = e.target.value; const vis = filtrarV(); if (vis.length === 1 && APP.marcado !== vis[0]) { APP.marcado = vis[0]; guardarScroll(); APP.foco = null; render(); setTimeout(() => { const x = $("#busqV"); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, 0); } };
  const bgt = $("#bGuardarTrD"); if (bgt) bgt.onclick = guardarCambiosTransitos;
  $("#bAutoV").onclick = () => ubicarVuelosAuto(d);
  bindBuscaSorteo(); bindGrasa(d);
  if (APP.flash) { const fid = APP.flash; APP.flash = null; setTimeout(() => irAPieza(fid), 30); }
  const brc = $("#bRestCarga");
  if (brc) brc.onclick = ev => { ev.preventDefault(); cambio(d, dd => { delete dd.fijosQuitados; aplicarFijos(); sincronizarAnterior(d); }); };
  const brf = $("#bRestFilas");
  if (brf) brf.onclick = ev => { ev.preventDefault(); cambio(d, dd => { delete dd.filasDia; ordenarDia(dd); }); };
  const baf = $("#bAddFila");
  if (baf) baf.onclick = () => { guardarScroll(); cambio(d, dd => { dd.filasDia = dd.filas.length + 1; const k = dd.filas.findIndex(f => f.fijo && SC.up(f.marca) !== "ANTERIOR"); dd.filas.splice(k < 0 ? dd.filas.length : k, 0, filaVacia()); ordenarDia(dd); }); };
  if (APP.foco) {
    const el = main.querySelector(`.fila[data-r="${APP.foco.r}"] [data-campo="${APP.foco.campo}"]`);
    if (el) { el.focus(); if (el.select) el.select(); }
    APP.foco = null;
  }
  if (APP.scroll) { const t = $("#tablero"); t.scrollLeft = APP.scroll.x; t.scrollTop = APP.scroll.y; APP.scroll = null; }
}

// Marca visual de un vuelo por novedad: dorado (tránsito largo sin guardar), nuevo (verde) o cancelado (rojo).
const claseNov = (d, fl) => !fl ? "" : doradoDe(d, fl) ? "nv-dorado" : fl.novedad === "NUEVO" ? "nv-nuevo" : fl.cancelado ? "nv-cancelado" : "";
// HTML del sorteo de un día: barra de horas, bandeja de piezas por asignar (fijas arriba) y las filas con sus celdas.
function htmlTablero(d, v, dia) {
  const cw = 22;
  // eje de horas
  let eje = `<div class="eje"><div class="izq"><span style="width:34px">#</span><span style="width:72px">Consec.</span><span style="width:44px">Est.</span><span>Horario</span></div>`;
  for (let h = 0; h < 24; h++) eje += `<div class="h num">${String(h).padStart(2, "0")}:00</div>`;
  eje += `</div>`;
  // piezas pendientes, acomodadas en carriles
  const pend = [...v.pendientes].sort((a, b) => a.ini - b.ini || b.fin - a.fin);
  const carriles = [];
  for (const p of pend) {
    let c = carriles.find(cr => cr.fin < p.ini);
    if (!c) { c = { fin: -1, piezas: [] }; carriles.push(c); }
    c.piezas.push(p); c.fin = p.fin;
  }
  const porId = Object.fromEntries(vuelosDia(d).map(x => [x.id, x]));
  let pool = `<div class="carriles" id="pool">`;
  if (!carriles.length) pool += `<div class="carril"><div class="izq">Todas las posiciones están asignadas</div><div class="pista"></div></div>`;
  carriles.forEach((cr, i) => {
    pool += `<div class="carril"><div class="izq">${i === 0 ? `Por asignar (${pend.length})` : ""}</div><div class="pista">`;
    for (const p of cr.piezas) {
      const fl = porId[p.fid];
      pool += `<div class="pieza ${APP.marcado === p.fid ? "marcada" : ""} ${claseNov(d, fl)}" data-fid="${esc(p.fid)}" data-k="${p.k}"
        style="left:${p.ini * cw + 1}px;width:${(p.fin - p.ini + 1) * cw - 2}px;background:${colorProyecto(fl.proyecto)}"
        title="${esc(fl.codigo)} · ${esc(fl.proyecto)} · ETD ${esc(fl.etdTxt)} · posición ${p.k} · ${SC.hhmm(p.ini * 15)}–${SC.hhmm(p.fin * 15 + 15)}">${esc(fl.codigo)} · ${p.k}</div>`;
    }
    pool += `</div></div>`;
  });
  pool += `</div>`;
  // filas
  let nConsec = 0, filas = "";
  dia.filas.forEach((f, r) => {
    const vf = v.filas[r];
    const ant = SC.up(f.marca) === "ANTERIOR";
    const fj = f.fijo;
    if (!ant) nConsec++;
    // mapa franja -> pieza (para arrastrar desde la fila)
    const pzSlot = {};
    for (const a of f.asig) {
      const p = (v.piezas[a.fid] || []).find(x => x.k === a.k);
      if (p) p.slots.forEach(s => { (pzSlot[s] ||= []).push(a); });
    }
    let celdas = "", prev = null;
    for (let s = 0; s < NF; s++) {
      const c = vf.celdas[s];
      const cls = ["c"];
      let estilo = "";
      if (c.turno) cls.push("t");
      const tienePieza = !!pzSlot[s];
      if (tienePieza) {
        cls.push("b");
        const fl = porId[pzSlot[s][0].fid];
        estilo = `background:${colorProyecto(fl.proyecto)}`;
        const cn = claseNov(d, fl); if (cn) cls.push(cn);
        if (APP.marcado && pzSlot[s].some(a => a.fid === APP.marcado)) cls.push("marcada");
        if (APP.sel && APP.sel.r === r && pzSlot[s].some(a => a.fid === APP.sel.fid && a.k === APP.sel.k)) cls.push("sel");
      } else if (c.fijo) cls.push("fj");
      else if (c.texto) cls.push("x");
      if (c.fuera || c.raro) cls.push("err");
      const etiqueta = c.contenido && c.contenido !== prev ? `<span>${esc(c.contenido)}</span>` : "";
      prev = c.contenido;
      const datos = tienePieza ? ` data-fid="${esc(pzSlot[s][0].fid)}" data-k="${pzSlot[s][0].k}"` : "";
      celdas += `<div class="${cls.join(" ")}" data-s="${s}"${datos}${estilo ? ` style="${estilo}"` : ""}${c.contenido ? ` title="${esc(c.contenido)}"` : ""}>${etiqueta}</div>`;
    }
    const ro = soloLectura() ? "disabled" : "";
    const cargaHoy = fj && !ant;   // percnota o carga de hoy: horario y quitar solo en este día
    const quien = !ant && !APP.ver ? personaDeFila(d, f.id) : null;
    const roF = soloLectura() || (fj && !cargaHoy) ? "disabled" : "";
    const tFijo = !fj ? "" : cargaHoy
      ? `${TIPOS_FIJO[fj.tipo] || "Puesto fijo"} ${fj.etiqueta}${fj.horarioDia ? " (horario cambiado solo este día; bórralo para volver al configurado)" : ""}. Puedes cambiar el horario o quitarlo solo en este día. ${esTodas(fj.cubre) ? "Lleva vuelos de cualquier aerolínea." : `Solo lleva vuelos de ${fj.cubre || "su aerolínea"}.`}${fj.tipo === "OTRO" ? " La ubicación automática no le pone vuelos." : ""}`
      : `${TIPOS_FIJO[fj.tipo] || "Puesto fijo"} ${fj.etiqueta}${esTodas(fj.cubre) ? " (todas las aerolíneas)" : ` (solo ${fj.cubre || "ninguna aerolínea"})`}: se cambia en Reglas de ${APP.rec.base} → Puestos fijos`;
    filas += `<div class="fila ${ant ? "anterior" : ""} ${fj ? "fijo" : ""}" data-r="${r}"><div class="izq">
      <span class="n num">${r + 1}</span>
      <select data-campo="marca" ${fj ? "disabled" : roF} title="${fj ? esc(tFijo) : "Consecutivo"}"><option value="">${ant ? "" : nConsec}</option><option value="ANTERIOR" ${ant ? "selected" : ""}>ANTERIOR</option></select>
      ${fj ? `<span class="tag-fijo" title="${esc((vf.etiquetaFijo && vf.etiquetaFijo.startsWith("PERC-") ? vf.etiquetaFijo + "\n" : "") + tFijo)}">${fj.tipo === "PERC" ? esc(vf.etiquetaFijo && vf.etiquetaFijo.startsWith("PERC-") ? vf.etiquetaFijo : "PERC") : esc(nombreFijo(fj))}</span>` : `<input class="est" data-campo="estado" value="${esc(f.estado)}" ${ro} title="Estado" maxlength="6">`}
      <input class="hor ${vf.kError ? "kerr" : ""}" data-campo="horario" value="${esc(f.horario)}" ${roF} placeholder="${ant ? "ANTERIOR sin horario" : "HH:MM A HH:MM"}" title="${esc((fj ? tFijo : f.horario) + (quien ? "\nPersona: " + quien.nombre : ""))}">
      ${quien ? `<span class="quien" title="${esc(quien.nombre)}">${esc(quien.nombre.split(/\s+/).slice(0, 2).join(" "))}</span>` : ""}
      <button class="quitar" data-quitar="${r}" title="${cargaHoy ? `Quitar este puesto (${(TIPOS_FIJO[fj.tipo] || "fijo").toLowerCase()}) solo en este día` : fj ? "Los puestos fijos se quitan en Reglas" : "Quitar fila"}" ${roF}>×</button></div>
      <div style="display:flex">${celdas}</div></div>`;
  });
  // la barra de horas y las piezas por asignar quedan fijas arriba: solo se desplazan las filas
  return `<div class="cab-t">${eje}${pool}</div>` + filas;
}


/* ======================= ARMAR EL MES DESDE LA SEMANA ANTERIOR ======================= */
// Cada día toma el sorteo del mismo día de la semana anterior (el 9 toma el 2; del 1 al 7 se toma la
// última semana del mes anterior). Se copian horarios y posiciones; los estados no se copian.
// Lo nuevo queda "por asignar" para ubicarlo a mano.
const fechaISO = (mes, d) => `${mes}-${String(d).padStart(2, "0")}`;
// Suma n días a una fecha ISO "AAAA-MM-DD".
function sumarDias(iso, n) { const t = new Date(iso + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
const mesAnterior = mes => sumarDias(mes + "-01", -1).slice(0, 7);
const normH = h => SC.up(h).replace(/\s+/g, "");
const numS = n => String(n);

// "Plantilla" de un día: filas con su horario, sus vuelos (por número) y sus textos sin vuelos.
function plantillaDeRegistro(rec, d) {
  const dia = rec.dias && rec.dias[d];
  if (!dia) return null;
  const vs = rec.vuelos[d] || [];
  const porId = Object.fromEntries(vs.map(v => [v.id, v]));
  const fj = fijosBase(rec.base);
  const filas = dia.filas.map(f => {
    const ant = SC.up(f.marca) === "ANTERIOR", vuelos = [], textos = {};
    const etq = f.fijo ? normH(f.fijo.etiqueta) : null;
    for (const a of f.asig || []) { const v = porId[a.fid]; if (v) vuelos.push({ num: numS(v.num), etd: v.etd, k: a.k, codigo: v.codigo }); }
    for (const [sk, t] of Object.entries(f.texto || {})) {
      const nums = SC.numerosCelda(t);
      if (!nums.length) { if (normH(t) !== etq) textos[sk] = t; continue; }
      for (const n of nums) if (!vuelos.some(x => x.num === numS(n))) {
        const v = vs.find(x => numS(x.num) === numS(n));
        vuelos.push({ num: numS(n), etd: v ? v.etd : null, k: null, codigo: v ? v.codigo : numS(n) });
      }
    }
    return { ant, horario: f.horario || "", fijoClave: f.fijo && !ant ? f.fijo.clave : null, horarioDia: f.fijo && !ant ? f.fijo.horarioDia || null : null, vuelos, textos };
  });
  return { quitados: (dia.fijosQuitados || []).slice(), filasDia: dia.filasDia || null, filas, vuelos: vs.filter(v => !v.excluido).map(v => ({ num: numS(v.num), etd: v.etd, codigo: v.codigo })) };
}
// Lee un Excel de sorteo (hojas 01, 02…, columna HORARIOS en la fila 1, manning en A:F) → { "AAAA-MM-DD": plantilla }
async function plantillasDeExcel(file, mesSupuesto) {
  const wb = await leerLibro(file);
  const out = {};
  const fj = fijosBase(APP.rec.base).filter(fijoValido);
  for (const ws of wb.worksheets) {
    const nombre = ws.name.trim();
    if (!/^\d{1,2}$/.test(nombre)) continue;
    let hc = null;
    ws.getRow(1).eachCell((cel, c) => { if (SC.up(SC.valorCelda(cel.value)) === "HORARIOS") hc = c; });
    if (!hc) continue;
    let iso = null;
    const vuelos = [], filas = [];
    let vacias = 0;
    for (let r = 2; r <= ws.rowCount && vacias < 3; r++) {
      const row = ws.getRow(r);
      const txt = c => SC.norm(SC.valorCelda(row.getCell(c).value));
      // manning de la hoja (A:F)
      const fv = row.getCell(1).value, nv = txt(2);
      if (nv) {
        const n = SC.numeroDe(nv) ?? (/^\d+$/.test(nv) ? parseInt(nv, 10) : null);
        if (n !== null) vuelos.push({ num: numS(n), etd: SC.aMinutos(row.getCell(4).value), codigo: nv });
        if (!iso && fv) { const f = SC.aFecha(fv); if (f) iso = f; }
      }
      // sorteo
      const consec = txt(hc - 2);
      let horario = row.getCell(hc).value;
      horario = horario instanceof Date || typeof horario === "number" ? SC.hhmm(SC.aMinutos(horario)) : txt(hc);
      const texto = {};
      for (let s = 0; s < NF; s++) { const t = txt(hc + 1 + s); if (t) texto[s] = t; }
      if (!nv && !consec && !horario && !Object.keys(texto).length) { vacias++; continue; }
      vacias = 0;
      if (!consec && !horario && !Object.keys(texto).length) continue;
      const ant = SC.up(consec) === "ANTERIOR";
      const vs = [], textos = {};
      let fijoClave = null;
      const h = SC.leerHorario(horario, false, cfg());
      const tieneEtq = z => Object.values(texto).some(t => normH(t) === normH(SC.up(z.etiqueta) || z.tipo));
      const x = ant || !h.valido ? null : (fj.find(z => h.horas.length === 2 && aMin(z.inicio) === h.horas[0] && aMin(z.fin) === h.horas[1] && tieneEtq(z))
        || fj.find(z => z.tipo === "CARGA" && tieneEtq(z)) || null);
      for (const [sk, t] of Object.entries(texto)) {
        const nums = SC.numerosCelda(t);
        if (!nums.length) { if (!fj.some(z => normH(t) === normH(SC.up(z.etiqueta) || z.tipo))) textos[sk] = t; continue; }
        for (const n of nums) if (!vs.some(y => y.num === numS(n))) vs.push({ num: numS(n), etd: null, k: null, codigo: t });
      }
      if (x) { const usados = filas.filter(f => f.fijoId === x.id).length; fijoClave = `${x.id}#${usados}`; }
      const horarioDia = x && normH(horario) !== normH(horarioFijo(x)) ? horario : null;
      filas.push({ ant, horario, fijoClave, fijoId: x ? x.id : null, horarioDia, vuelos: vs, textos });
    }
    const pl = { filas, vuelos };
    pl.filas.forEach(f => f.vuelos.forEach(y => { const v = vuelos.find(z => z.num === y.num); if (v) { y.etd = v.etd; y.codigo = v.codigo; } }));
    out[iso || fechaISO(mesSupuesto, nombre)] = pl;
  }
  return out;
}
const diaSinTrabajo = dia => !dia.filas.some(f => SC.up(f.marca) !== "ANTERIOR" && !f.fijo && (f.horario || f.asig.length || Object.keys(f.texto).length));

// Arma el mes copiando cada día del mismo día de la semana anterior (d−7); primero la semana 1 desde el mes anterior.
async function armarMes() {
  if (!APP.rec || soloLectura()) return;
  const mesAnt = mesAnterior(APP.rec.mes);
  const prev = await DB.get(`${APP.rec.base}|${mesAnt}`);
  const html = `<p>Cada día se arma con el sorteo del mismo día de la semana anterior: el 9 toma el 2, el 16 toma el 9… Del 1 al 7 se toma la última semana de ${esc(nombreMes(mesAnt))}.</p>
    <p><b>Sorteo de ${esc(nombreMes(mesAnt))} para la primera semana</b></p>
    ${prev ? `<label class="fila-f"><input type="radio" name="fte" value="rec" checked> La proyección de ${esc(nombreMes(mesAnt))} guardada aquí</label>` : ""}
    <label class="fila-f"><input type="radio" name="fte" value="xls" ${prev ? "" : "checked"}> El Excel del sorteo de ${esc(nombreMes(mesAnt))}: <input type="file" id="fArmarXls" accept=".xlsx,.xlsm" style="max-width:240px"></label>
    <p style="margin-top:12px"><b>Qué días armar</b></p>
    <label class="fila-f"><input type="radio" name="cuales" value="semana" checked> Solo la primera semana (del 1 al 7)</label>
    <label class="fila-f"><input type="radio" name="cuales" value="vacios"> Todos los días que no tienen turnos</label>
    <label class="fila-f"><input type="radio" name="cuales" value="todos"> Todos los días (reemplaza lo que haya)</label>
    <p class="nota">Recomendado: arma la primera semana, corrígela y después arma "todos los días que no tienen turnos". Así cada semana sale de una semana ya corregida y los errores no se repiten en todo el mes.</p>
    <p class="nota">Se copian los horarios y las posiciones de cada vuelo que sigue en el manning; cada posición cae en las franjas de su ETD nuevo. Los vuelos nuevos y las posiciones que ya no caben en el turno quedan por asignar, para que los ubiques a mano. Los estados no se copian. Las percnotas, la carga y las filas ANTERIOR se crean como siempre.</p>`;
  if (await dialogo(`Armar ${nombreMes(APP.rec.mes)} desde la semana anterior`, html, [{ t: "Cancelar" }, { t: "Armar el mes", prim: true }]) !== 1) return;
  const usarRec = prev && document.querySelector('input[name="fte"]:checked').value === "rec";
  const cuales = document.querySelector('input[name="cuales"]:checked').value, todos = cuales === "todos";
  let fuente = {}, desc;
  if (usarRec) {
    prepararFuenteRegistro(prev, fuente);
    desc = `proyección de ${nombreMes(mesAnt)}`;
  } else {
    const file = $("#fArmarXls").files[0];
    const faltaSemana1 = diasDelMes().slice(0, 7).some(d => todos || diaSinTrabajo(diaDe(d)));
    if (!file && faltaSemana1) { toast("Para la primera semana escoge el Excel del sorteo del mes anterior."); return; }
    if (!file) { fuente = {}; desc = "la semana anterior de este mes"; }
    else try { fuente = await plantillasDeExcel(file, mesAnt); } catch (e) { console.error(e); toast("No pude leer ese Excel."); return; }
    if (file && !Object.keys(fuente).length) { toast("Ese Excel no tiene hojas de día (01, 02…) con la columna HORARIOS."); return; }
    if (file) desc = file.name;
  }
  toast("Armando el mes…");
  await new Promise(r => setTimeout(r, 30));
  APP.antesArmado = { dias: clon(APP.rec.dias), armado: APP.rec.armado ? clon(APP.rec.armado) : null };
  const informe = {};
  const lista = diasDelMes();
  for (const d of lista) {
    if (cuales === "semana" && lista.indexOf(d) > 6) break;
    if (!todos && !diaSinTrabajo(diaDe(d))) continue;
    informe[d] = armarDia(d, fuente);
  }
  aplicarFijos();
  for (const d of lista) sincronizarAnterior(d);
  APP.rec.armado = { fuente: desc, fecha: new Date().toISOString(), dias: Object.assign(APP.rec.armado && !todos ? APP.rec.armado.dias : {}, informe) };
  APP.undo = []; cacheVal = {};
  await guardar(true);
  APP.dia = "RES"; render();
  const n = Object.keys(informe).length;
  toast(n ? `Armados ${n} días desde ${desc}. Revisa la tabla de cambios en el resumen.` : "No había días vacíos para armar.");
}
// Convierte cada día de la proyección guardada del mes anterior en plantilla (la fuente para armar la semana 1).
function prepararFuenteRegistro(prev, fuente) {
  // la proyección guardada del mes anterior, con sus fijos y reglas como están hoy
  for (const d of Object.keys(prev.vuelos || {})) { const pl = plantillaDeRegistro(prev, d); if (pl) fuente[fechaISO(prev.mes, d)] = pl; }
}
// Arma un día desde la plantilla de d−7: copia filas, empareja vuelos por número y ETD más cercano, y anota
// nuevos, retirados, cambios de hora y piezas que no caben.
function armarDia(d, fuente) {
  const iso = fechaISO(APP.rec.mes, d), isoSrc = sumarDias(iso, -7);
  const src = isoSrc.slice(0, 7) === APP.rec.mes ? plantillaDeRegistro(APP.rec, isoSrc.slice(8)) : fuente[isoSrc];
  const inf = { desde: isoSrc, nuevos: [], retirados: [], hora: [], noCaben: [] };
  if (!src) { inf.sinFuente = true; return inf; }
  const dia = diaDe(d);
  // 1. turnos del día (sin ANTERIOR ni puestos fijos, que se generan solos)
  const pares = [];
  dia.filas = [];
  if (src.quitados && src.quitados.length) dia.fijosQuitados = src.quitados.slice(); else delete dia.fijosQuitados;
  if (src.filasDia) dia.filasDia = src.filasDia; else delete dia.filasDia;
  for (const sf of src.filas) {
    if (sf.ant || sf.fijoClave) continue;
    if (!sf.horario && !sf.vuelos.length && !Object.keys(sf.textos).length) continue;
    const f = Object.assign(filaVacia(), { horario: sf.horario, texto: { ...sf.textos } });
    dia.filas.push(f); pares.push([sf, f]);
  }
  aplicarFijos();
  // día 1: los turnos del último día del mes anterior que pasan medianoche
  if (isoSrc.slice(0, 7) !== APP.rec.mes && d === diasDelMes()[0]) {
    const ayer = fuente[sumarDias(iso, -1)];
    if (ayer) for (const sf of ayer.filas) {
      if (sf.ant || sf.fijoClave || !sf.horario) continue;
      if (SC.leerHorario(sf.horario, false, cfg()).cruza) dia.filas.unshift(Object.assign(filaVacia(), { marca: "ANTERIOR", horario: sf.horario }));
    }
  }
  sincronizarAnterior(d);
  // 2. emparejar puestos fijos y filas ANTERIOR
  for (const sf of src.filas) if (!sf.ant && sf.fijoClave) {
    const f = dia.filas.find(x => x.fijo && SC.up(x.marca) !== "ANTERIOR" && x.fijo.clave === sf.fijoClave);
    if (f && sf.horarioDia) { f.fijo.horarioDia = sf.horarioDia; f.horario = sf.horarioDia; }
    if (f) pares.push([sf, f]); else sf.vuelos.forEach(y => inf.noCaben.push({ codigo: y.codigo, motivo: "su puesto fijo ya no está configurado" }));
  }
  const usadasAnt = new Set();
  for (const sf of src.filas) if (sf.ant && (sf.vuelos.length || Object.keys(sf.textos).length)) {
    const f = dia.filas.find(x => SC.up(x.marca) === "ANTERIOR" && !usadasAnt.has(x) && normH(x.horario) === normH(sf.horario));
    if (f) { usadasAnt.add(f); if (!f.fijo) Object.assign(f.texto, sf.textos); pares.push([sf, f]); }
    else sf.vuelos.forEach(y => inf.noCaben.push({ codigo: y.codigo, motivo: `la fila ANTERIOR ${sf.horario} ya no existe` }));
  }
  // 3. posiciones: cada vuelo que sigue en el manning cae en las franjas de su ETD nuevo
  const vs = vuelosDia(d), usadas = new Set();
  for (const [sf, f] of pares) {
    const ant = SC.up(f.marca) === "ANTERIOR";
    const h = SC.leerHorario(f.horario, ant, cfg());
    for (const y of sf.vuelos) {
      const cand = vs.filter(v => numS(v.num) === y.num && !f.asig.some(a => a.fid === v.id))
        .sort((a, b) => Math.abs((a.etd ?? 0) - (y.etd ?? 0)) - Math.abs((b.etd ?? 0) - (y.etd ?? 0)));
      const fl = cand[0];
      if (!fl) continue;                                   // vuelo retirado: se informa abajo
      if (f.fijo && !SC.cubreFijo(f.fijo, fl.proyecto)) { inf.noCaben.push({ codigo: fl.codigo, motivo: `${f.fijo.etiqueta} no lleva ${fl.proyecto}` }); continue; }
      const libres = SC.piezas(fl).filter(p => !usadas.has(`${fl.id}|${p.k}`)).sort((a, b) => (b.k === y.k) - (a.k === y.k));
      if (!libres.length) continue;                        // el esquema pide menos personas: la posición sobra
      const p = libres.find(p => h.valido && p.slots.every(s => SC.enTurno(h, s)));
      if (!p) { inf.noCaben.push({ codigo: fl.codigo, motivo: `ya no cabe en el turno ${f.horario || "sin horario"}` }); continue; }
      // con el cambio de hora no puede quedar encima de otro vuelo de la misma fila
      const choca = f.asig.map(a => { const o = vs.find(v => v.id === a.fid); const q = o && SC.piezas(o).find(z => z.k === a.k); return q ? [o, q] : null; })
        .find(x => x && !(x[1].fin < p.ini || x[1].ini > p.fin));
      if (choca) { inf.noCaben.push({ codigo: fl.codigo, motivo: `se cruza con ${choca[0].codigo} en el turno ${f.horario}` }); continue; }
      f.asig.push({ fid: fl.id, k: p.k }); usadas.add(`${fl.id}|${p.k}`);
    }
  }
  ordenarDia(dia);
  // 4. qué cambió frente al día fuente
  const antes = new Map(src.vuelos.map(v => [v.num, v]));
  const ahora = new Map(vs.map(v => [numS(v.num), v]));
  for (const [n, v] of ahora) {
    if (!antes.has(n)) inf.nuevos.push(v.codigo);
    else { const a = antes.get(n); if (a.etd !== null && v.etd !== null && a.etd !== v.etd) inf.hora.push([v.codigo, SC.hhmm(a.etd), SC.hhmm(v.etd)]); }
  }
  for (const [n, a] of antes) if (!ahora.has(n)) inf.retirados.push(a.codigo || n);
  return inf;
}
// Devuelve los días a como estaban antes del último armado (APP.antesArmado).
async function deshacerArmado() {
  if (!APP.antesArmado) return;
  if (await dialogo("Deshacer el armado", "<p>Los días vuelven a como estaban antes de armar el mes.</p>", [{ t: "Cancelar" }, { t: "Deshacer", prim: true }]) !== 1) return;
  APP.rec.dias = APP.antesArmado.dias; APP.rec.armado = APP.antesArmado.armado; APP.antesArmado = null;
  for (const d of diasDelMes()) sincronizarAnterior(d);
  APP.undo = []; cacheVal = {}; await guardar(true); render(); toast("Armado deshecho.");
}
// Informe del armado de todo el mes (por día: nuevos, retirados, cambios de hora, no caben).
function htmlCambiosMes() {
  const a = APP.rec.armado;
  if (!a) return "";
  const ds = Object.keys(a.dias).sort();
  const fmt = iso => { const t = new Date(iso + "T00:00:00Z"); return t.toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }); };
  const filas = ds.map(d => { const x = a.dias[d];
    return `<tr data-dia="${d}"><td>${diaSemana(APP.rec.mes, d)} ${+d}</td><td>${x.sinFuente ? `<span class="malo">sin sorteo del ${esc(fmt(x.desde))}</span>` : esc(fmt(x.desde))}</td>
      <td class="num">${x.nuevos.length || ""}</td><td class="num">${x.retirados.length || ""}</td><td class="num">${x.hora.length || ""}</td><td class="num ${x.noCaben.length ? "malo" : ""}">${x.noCaben.length || ""}</td></tr>`; }).join("");
  return `<div class="panel" style="margin-bottom:14px"><h3>Cambios al armar el mes <span>desde ${esc(a.fuente)} · ${esc(fechaHora(a.fecha))}</span></h3>
    <div class="desliza" style="max-height:340px"><table class="resumen" id="tCambiosMes"><thead><tr><th>Día</th><th>Tomado de</th><th>Vuelos nuevos</th><th>Retirados</th><th>Cambio de hora</th><th>Posiciones que no cupieron</th></tr></thead>
    <tbody>${filas || `<tr><td colspan="6" style="color:var(--suave)">No se armó ningún día.</td></tr>`}</tbody></table></div>
    <div style="padding:8px 12px;display:flex;gap:8px">${APP.antesArmado ? `<button class="btn claro" id="bDeshacerArmado">Deshacer el armado</button>` : ""}<button class="btn claro" id="bOcultarCambios">Ocultar esta tabla</button></div></div>`;
}
// Informe del armado del día abierto, en la vista del día.
function htmlCambiosDia(d) {
  const x = APP.rec.armado && APP.rec.armado.dias[d];
  if (!x || x.sinFuente) return "";
  const li = [];
  if (x.retirados.length) li.push(`<b>Ya no están en el manning:</b> ${esc(x.retirados.join(", "))}. Sus posiciones se quitaron.`);
  if (x.noCaben.length) {
    const g = new Map(); x.noCaben.forEach(n => { const k = n.codigo + "|" + n.motivo; g.set(k, (g.get(k) || 0) + 1); });
    li.push(`<b>No cupieron:</b> ${[...g].map(([k, n]) => { const [c, m] = k.split("|"); return `${esc(c)}${n > 1 ? ` ×${n}` : ""} (${esc(m)})`; }).join("; ")}. Quedaron por asignar.`);
  }
  if (x.nuevos.length) li.push(`<b>Vuelos nuevos:</b> ${esc(x.nuevos.join(", "))}. Quedaron por asignar.`);
  if (x.hora.length) li.push(`<b>Cambio de hora:</b> ${x.hora.map(h => `${esc(h[0])} ${h[1]}→${h[2]}`).join(", ")}.`);
  if (!li.length) li.push("Sin cambios de vuelos frente a ese día.");
  return `<div class="cambios-dia"><b>Armado desde el ${esc(x.desde.slice(8))}/${esc(x.desde.slice(5, 7))}</b><ul>${li.map(t => `<li>${t}</li>`).join("")}</ul></div>`;
}

/* ---------------------------- tarjeta del vuelo ---------------------------- */
function cerrarTarjeta() { document.querySelectorAll(".tarjeta-v").forEach(x => x.remove()); }
// Tarjeta flotante con destino, ETD y esquema de un vuelo al hacer clic en su pieza.
function tarjetaVuelo(d, fid, k, fila, x, y) {
  cerrarTarjeta();
  const fl = (APP.rec.vuelos[d] || []).find(v => v.id === fid);
  if (!fl) return;
  const info = val(d).infoV[fid] || {};
  const p = SC.piezas(fl).find(z => z.k === k);
  const tipo = SC.tipoDestino(fl.destino, APP.reglas.nacionales);
  const ex = fl.regla ? SC.explicarTramos(fl.regla.split("·").pop().trim()) : null;
  const esquema = fl.origenNeed === "regla" && fl.regla
    ? `<b>${esc(fl.regla.split("·").pop().trim())}</b><br><span>${esc(ex && ex.ok ? ex.texto : "")}</span><br><small>Regla ${esc(APP.rec.base)} · ${esc(fl.regla.split("·")[0].trim())}</small>`
    : `<b>Franjas del manning</b><br><small>${fl.regla ? "Hay regla pero está en uso la fuente del archivo" : `Sin regla para ${esc(fl.proyecto)} en ${esc(APP.rec.base)}`}</small>`;
  const tr = transitoDe(d, fl);
  const t = document.createElement("div");
  t.className = "tarjeta-v";
  t.innerHTML = `<div class="tv-cab" style="background:${colorProyecto(fl.proyecto)}"><b>${esc(fl.codigo)}</b><span>${esc(fl.proyecto)}</span><button title="Cerrar">×</button></div>
    <dl>
      <dt>Destino</dt><dd>${esc(fl.destino || "—")} <small>${esc(tipo === "ADZ" ? "ADZ" : tipo.toLowerCase())}</small></dd>
      <dt>Hora de salida</dt><dd class="num">${esc(fl.etdTxt || "—")}</dd>
      <dt>Esquema</dt><dd>${esquema}</dd>
      ${p ? `<dt>Esta posición</dt><dd class="num">${k} de ${info.reqMax ?? "—"} · ${SC.hhmm(p.ini * 15)}–${SC.hhmm(p.fin * 15 + 15)}${fila !== null && fila !== undefined ? ` · fila ${fila + 1}` : " · sin asignar"}</dd>` : ""}
      <dt>Validación</dt><dd class="${info.ok ? "tv-ok" : "tv-mal"}">${esc(info.estado || "")}${info.reqMax ? ` <small class="num">(${info.cob}/${info.reqMax})</small>` : ""}</dd>
      ${fl.cambio ? `<dt>Novedad</dt><dd>${esc(fl.cambio.tipo)} ${fl.cambio.min} min (antes ${esc(fl.cambio.antes)})</dd>` : fl.novedad === "NUEVO" ? `<dt>Novedad</dt><dd>Vuelo nuevo de la actualización</dd>` : fl.cancelado ? `<dt>Novedad</dt><dd class="tv-mal">Cancelado en la actualización</dd>` : ""}
      ${tr ? `<dt>Tránsito</dt><dd>${SC.hhmm(tr.min)} desde ${esc(tr.llega)} · llega ${SC.hhmm(tr.desde)}<br>
        <span class="tv-cuad">${tr.extra ? `+${tr.extra * 15} min antes` : "sin cuadritos agregados"}
        ${soloLectura() ? "" : `<button class="btn claro" data-cuad="-1" ${tr.extra ? "" : "disabled"} title="Quitar un cuadrito de 15 min">−</button><button class="btn prim" data-cuad="1" title="Agregar un cuadrito de 15 min antes, en todas las posiciones">+ cuadrito</button>`}</span></dd>` : ""}
    </dl>`;
  document.body.appendChild(t);
  const w = t.offsetWidth, h = t.offsetHeight;
  t.style.left = Math.max(8, Math.min(x + 12, innerWidth - w - 8)) + "px";
  t.style.top = Math.max(8, y + 14 + h > innerHeight ? y - h - 10 : y + 14) + "px";
  t.querySelector("button").onclick = cerrarTarjeta;
  t.querySelectorAll("[data-cuad]").forEach(b => b.onclick = () => { cerrarTarjeta(); cuadritoTransito(d, fid, +b.dataset.cuad); tarjetaVuelo(d, fid, k, fila, x, y); });
  setTimeout(() => document.addEventListener("pointerdown", function fuera(ev) {
    if (!t.contains(ev.target)) { t.remove(); document.removeEventListener("pointerdown", fuera); }
  }), 0);
}
document.addEventListener("keydown", e => { if (e.key === "Escape") cerrarTarjeta(); });

/* ---------------------------- interacción del día ---------------------------- */
function bindDia(d) {
  $("#tVuelos").onclick = e => {
    const tr = e.target.closest("tr"); if (!tr) return;
    APP.marcado = APP.marcado === tr.dataset.fid ? null : tr.dataset.fid;
    const fl = vuelosDia(d).find(x => x.id === APP.marcado);
    guardarScroll(); render();
    if (fl) { const p = SC.piezas(fl)[0]; if (p) $("#tablero").scrollLeft = Math.max(0, p.ini * 22 - 200); }
  };
  $("#bCharter").onclick = () => editarCharter(null, d);
  document.querySelectorAll("[data-charter]").forEach(b => b.onclick = ev => { ev.preventDefault(); editarCharter(b.dataset.charter, d); });
  $("#bMasFilas").onclick = () => cambio(d, dia => { dia.filasDia = dia.filas.length + 5; ordenarDia(dia); });
  $("#bLimpiar").onclick = async () => {
    const r = await dialogo("Vaciar el día", "<p>Se borran los horarios, piezas y textos de este día. Las filas ANTERIOR y los puestos fijos se vuelven a crear. Puedes deshacerlo con Deshacer.</p>", [{ t: "Cancelar" }, { t: "Vaciar", prim: true }]);
    if (r === 1) cambio(d, dia => { dia.filas = Array.from({ length: cfg().filasPorDia }, filaVacia); aplicarFijos(); sincronizarAnterior(d); });
  };
  const tab = $("#tablero");
  tab.addEventListener("change", e => {
    const campo = e.target.dataset.campo; if (!campo) return;
    const r = +e.target.closest(".fila").dataset.r;
    guardarScroll();
    cambio(d, dia => {
      const f = dia.filas[r];
      if (campo === "horario" && f.fijo && SC.up(f.marca) !== "ANTERIOR") {       // percnota o carga: el horario cambia solo en este día
        const v = SC.norm(e.target.value);
        if (v) { f.fijo.horarioDia = v; f.horario = v; } else { delete f.fijo.horarioDia; aplicarFijos(); }
        ordenarDia(dia);
        return;
      }
      f[campo] = e.target.value; if (campo === "marca" && !e.target.value) delete f.enlace;
      if (campo === "horario") { delete f.horAuto; delete f.horMin; delete f.horPartido; }                             // escrito a mano: ya no se recalcula (si queda vacío, sí)
    });
  });
  tab.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.dataset.campo) {
      const r = +e.target.closest(".fila").dataset.r;
      APP.foco = { r: r + 1, campo: e.target.dataset.campo };
      e.target.blur();
      if (!APP.foco) return;
      const el = document.querySelector(`.fila[data-r="${r + 1}"] [data-campo="${e.target.dataset.campo}"]`);
      if (el) { el.focus(); APP.foco = null; }
    }
  });
  tab.addEventListener("click", async e => {
    const q = e.target.closest("[data-quitar]"); if (!q) return;
    const r = +q.dataset.quitar, f0 = APP.rec.dias[d].filas[r];
    const nV = new Set(f0.asig.map(a => a.fid)).size, nT = Object.keys(f0.texto || {}).length;
    if (nV || nT) {
      const que = [nV ? `${nV} vuelo(s)` : "", nT ? `${nT} celda(s) escritas` : ""].filter(Boolean).join(" y ");
      if (await dialogo("Borrar fila", `<p>La fila ${r + 1}${f0.horario ? ` (${esc(f0.horario)})` : ""} tiene ${que}. Si la borras, esas posiciones vuelven a quedar sin asignar.</p>`, [{ t: "Cancelar" }, { t: "Borrar fila", prim: true }]) !== 1) return;
    }
    guardarScroll();
    cambio(d, dia => {
      const f = dia.filas[r];
      if (f.fijo && SC.up(f.marca) !== "ANTERIOR") (dia.fijosQuitados ||= []).push(f.fijo.clave);
      else if (!f.enlace) dia.filasDia = Math.max(1, dia.filas.length - 1);   // este día queda con una fila menos
      dia.filas.splice(r, 1); ordenarDia(dia);
    });
  });
  tab.addEventListener("dblclick", e => {
    const c = e.target.closest(".c.b"); if (!c || soloLectura()) return;
    const r = +c.closest(".fila").dataset.r;
    quitarPieza(d, r, c.dataset.fid, +c.dataset.k);
  });
  tab.addEventListener("pointerdown", e => iniciarPuntero(e, d));
}
// Recuerda la posición del sorteo para restaurarla después de redibujar.
function guardarScroll() { const t = $("#tablero"); if (t) APP.scroll = { x: t.scrollLeft, y: t.scrollTop }; }
// Devuelve una pieza a la bandeja (la quita de su fila).
function quitarPieza(d, r, fid, k) {
  guardarScroll();
  cambio(d, dia => { dia.filas[r].asig = dia.filas[r].asig.filter(a => !(a.fid === fid && a.k === k)); });
  APP.sel = null;
}

/* arrastre de piezas y selección de celdas */
function iniciarPuntero(e, d) {
  if (e.button !== 0 || soloLectura()) return;
  const pieza = e.target.closest(".pieza");
  const celdaB = e.target.closest(".c.b");
  const celda = e.target.closest(".c");
  if (pieza || celdaB) {
    e.preventDefault();
    const el = pieza || celdaB;
    const origen = pieza ? null : +celdaB.closest(".fila").dataset.r;
    arrastrar(e, d, el.dataset.fid, +el.dataset.k, origen);
  } else if (celda) {
    e.preventDefault();
    seleccionarRango(e, d, +celda.closest(".fila").dataset.r, +celda.dataset.s);
  }
}

// Arrastre de piezas: el fantasma se pega a las franjas del vuelo (por su ETD) y al soltar la pieza queda en la fila
// (si cabe en el turno, la fila puede llevar esa aerolínea y no tiene otra posición del mismo vuelo).
function arrastrar(e, d, fid, k, origen) {
  const fl = vuelosDia(d).find(x => x.id === fid);
  const p = SC.piezas(fl).find(x => x.k === k);
  const x0 = e.clientX, y0 = e.clientY;
  let fantasma = null, destino = null, movido = false, ultimaFila = null;
  const tab = $("#tablero");
  let auto = null;
  const limpiar = () => { document.querySelectorAll(".fila.sobre,.carriles.sobre").forEach(x => x.classList.remove("sobre")); };
  const mover = ev => {
    if (!movido && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
    if (!movido) {
      movido = true;
      fantasma = document.createElement("div"); fantasma.className = "fantasma";
      fantasma.style.background = colorProyecto(fl.proyecto);
      fantasma.style.width = Math.min(260, (p.fin - p.ini + 1) * 22) + "px";
      fantasma.textContent = `${fl.codigo} · ${k}`;
      document.body.appendChild(fantasma);
    }
    limpiar();
    const bajo = document.elementFromPoint(ev.clientX, ev.clientY);
    const fila = bajo && bajo.closest(".fila");
    const pool = bajo && bajo.closest("#pool");
    destino = null;
    fantasma.classList.remove("encaja", "fuera");
    if (fila) {
      fila.classList.add("sobre"); destino = { r: +fila.dataset.r };
      // la pieza no se ubica donde sueltas: va a las franjas que le tocan por su ETD. El fantasma lo muestra.
      const c0 = fila.querySelector(`.c[data-s="${p.ini}"]`);
      if (c0) {
        const rc = c0.getBoundingClientRect(), rt = tab.getBoundingClientRect(), w = (p.fin - p.ini + 1) * rc.width;
        if (destino.r !== ultimaFila) {        // que la ventana del vuelo quede a la vista
          ultimaFila = destino.r;
          const izq = tab.querySelector(".fila .izq").getBoundingClientRect().right;
          if (rc.left < izq || rc.left + w > rt.right) tab.scrollLeft += rc.left - izq - 60;
        }
        const r2 = c0.getBoundingClientRect();
        fantasma.style.left = r2.left + "px"; fantasma.style.top = r2.top + 1 + "px"; fantasma.style.width = w + "px";
        fantasma.textContent = `${fl.codigo} · ${k} · ${SC.hhmm(p.ini * 15)}–${SC.hhmm(p.fin * 15 + 15)}`;
        fantasma.classList.add("encaja");
        const fuera = !fila.classList.contains("anterior") && p.slots.some(s => { const c = fila.querySelector(`.c[data-s="${s}"]`); return c && !c.classList.contains("t"); });
        fantasma.classList.toggle("fuera", fuera);
      }
    } else {
      ultimaFila = null;
      fantasma.style.left = ev.clientX + 10 + "px"; fantasma.style.top = ev.clientY - 9 + "px";
      fantasma.style.width = Math.min(260, (p.fin - p.ini + 1) * 22) + "px";
      fantasma.textContent = `${fl.codigo} · ${k}`;
      if (pool) { pool.classList.add("sobre"); destino = { pool: true }; }
    }
    // desplazamiento automático cerca de los bordes del tablero
    const rect = tab.getBoundingClientRect();
    clearInterval(auto);
    const dy = ev.clientY < rect.top + 40 ? -18 : ev.clientY > rect.bottom - 40 ? 18 : 0;
    if (dy) auto = setInterval(() => { tab.scrollTop += dy; }, 30);
  };
  const soltar = ev => {
    document.removeEventListener("pointermove", mover);
    document.removeEventListener("pointerup", soltar);
    clearInterval(auto); limpiar();
    if (fantasma) fantasma.remove();
    if (!movido) {           // clic sin arrastrar: seleccionar el bloque (Supr para quitarlo) y mostrar la tarjeta del vuelo
      if (origen !== null) { APP.sel = { r: origen, fid, k }; guardarScroll(); render(); }
      tarjetaVuelo(d, fid, k, origen, ev.clientX, ev.clientY);
      return;
    }
    if (!destino) return;
    guardarScroll();
    if (destino.pool) { if (origen !== null) quitarPieza(d, origen, fid, k); return; }
    if (destino.r === origen) return;
    const dia = diaDe(d);
    const fjD = dia.filas[destino.r].fijo;
    if (fjD && !SC.cubreFijo(fjD, fl.proyecto)) { toast(`La fila ${destino.r + 1} es ${fjD.etiqueta}: solo lleva posiciones de ${fjD.cubre || "ningún proyecto"}. Cámbialo en Reglas → Puestos fijos.`); return; }
    if (dia.filas[destino.r].asig.some(a => a.fid === fid)) { toast(`La fila ${destino.r + 1} ya tiene una posición del ${fl.codigo}.`); return; }
    cambio(d, dd => {
      if (origen !== null) dd.filas[origen].asig = dd.filas[origen].asig.filter(a => !(a.fid === fid && a.k === k));
      dd.filas[destino.r].asig.push({ fid, k });
    });
    APP.sel = null;
  };
  document.addEventListener("pointermove", mover);
  document.addEventListener("pointerup", soltar);
}

// Selección de varias celdas de una fila con el mouse (para escribir o borrar de una vez).
function seleccionarRango(e, d, r, s0) {
  let s1 = s0;
  const filaEl = e.target.closest(".fila");
  const pintar = () => filaEl.querySelectorAll(".c").forEach(c => {
    const s = +c.dataset.s; c.classList.toggle("sel", s >= Math.min(s0, s1) && s <= Math.max(s0, s1));
  });
  pintar();
  const mover = ev => {
    const bajo = document.elementFromPoint(ev.clientX, ev.clientY);
    const c = bajo && bajo.closest(".c");
    if (c && c.closest(".fila") === filaEl) { s1 = +c.dataset.s; pintar(); }
  };
  const soltar = ev => {
    document.removeEventListener("pointermove", mover);
    document.removeEventListener("pointerup", soltar);
    abrirEditor(d, r, Math.min(s0, s1), Math.max(s0, s1), ev.clientX, ev.clientY);
  };
  document.addEventListener("pointermove", mover);
  document.addEventListener("pointerup", soltar);
}
// Si lo escrito es el código de un vuelo del día, se ubica la pieza en sus franjas (por su ETD), no donde se seleccionó.
function ubicarEscrito(d, r, t) {
  const nums = SC.numerosCelda(t);
  if (nums.length !== 1) return false;
  const vs = vuelosDia(d).filter(v => v.num === nums[0]);
  if (!vs.length) return false;
  const dia = diaDe(d), fila = dia.filas[r];
  if (fila.fijo && !SC.cubreFijo(fila.fijo, vs[0].proyecto)) { toast(`La fila ${r + 1} es ${fila.fijo.etiqueta}: solo lleva posiciones de ${fila.fijo.cubre || "ningún proyecto"}.`); return true; }
  const v = val(d);
  for (const fl of vs) {
    if (fila.asig.some(x => x.fid === fl.id)) continue;
    const p = v.pendientes.find(x => x.fid === fl.id);
    if (!p) continue;
    cambio(d, dd => { dd.filas[r].asig.push({ fid: fl.id, k: p.k }); });
    toast(`${fl.codigo} ubicado en su ventana: ${SC.hhmm(p.ini * 15)}–${SC.hhmm(p.fin * 15 + 15)} (posición ${p.k}, ETD ${fl.etdTxt}).`);
    return true;
  }
  toast(vs.some(fl => fila.asig.some(x => x.fid === fl.id)) ? `La fila ${r + 1} ya tiene una posición del ${vs[0].codigo}.` : `Todas las posiciones del ${vs[0].codigo} ya están asignadas.`);
  return true;
}
// Editor en línea para escribir texto en una o varias celdas del sorteo.
function abrirEditor(d, r, a, b, x, y) {
  document.querySelectorAll(".editor").forEach(el => el.remove());
  const dia = diaDe(d);
  const actual = SC.norm(dia.filas[r].texto[a] || "");
  const ed = document.createElement("div"); ed.className = "editor";
  ed.innerHTML = `<small class="num">Fila ${r + 1} · ${SC.hhmm(a * 15)}–${SC.hhmm(b * 15 + 15)}</small>
    <input value="${esc(actual)}" placeholder="Texto o número de vuelo (vacío = borrar)"><button class="btn prim">Aplicar</button>`;
  ed.style.left = Math.min(x, innerWidth - 420) + "px"; ed.style.top = Math.min(y + 12, innerHeight - 60) + "px";
  document.body.appendChild(ed);
  const inp = ed.querySelector("input"); inp.focus(); inp.select();
  const cerrar = () => { ed.remove(); document.querySelectorAll(".c.sel").forEach(c => c.classList.remove("sel")); };
  const aplicar = () => {
    const t = SC.norm(inp.value);
    cerrar(); guardarScroll();
    if (t && ubicarEscrito(d, r, t)) return;
    cambio(d, dd => { for (let s = a; s <= b; s++) { if (t) dd.filas[r].texto[s] = t; else delete dd.filas[r].texto[s]; } });
  };
  ed.querySelector("button").onclick = aplicar;
  inp.onkeydown = ev => { if (ev.key === "Enter") aplicar(); if (ev.key === "Escape") cerrar(); };
  setTimeout(() => document.addEventListener("pointerdown", function fuera(ev) {
    if (!ed.contains(ev.target)) { cerrar(); document.removeEventListener("pointerdown", fuera); }
  }), 0);
}

document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); deshacer(); }
  if ((e.key === "Delete" || e.key === "Backspace") && APP.sel && !/INPUT|TEXTAREA/.test(document.activeElement.tagName) && /^\d+$/.test(APP.dia)) {
    e.preventDefault(); quitarPieza(APP.dia, APP.sel.r, APP.sel.fid, APP.sel.k);
  }
});


/* ============================ REGLAS DE LA BASE ============================ */
APP.filtroBase = null;
// Panel "Colores del Excel" (Reglas): se guarda al instante en APP.reglas.colores, para todas las bases.
function htmlColores() {
  const c = coloresConf(), actual = Object.entries(PALETAS).find(([, l]) => l.every((x, i) => !c.turnos[i] || SC.up(x) === SC.up(c.turnos[i])));
  const fijo = (id, n, v) => `<label class="col-fijo"><input type="color" data-colf="${id}" value="${v}"> ${n}</label>`;
  return `<div class="panel" id="panelColores" style="margin-bottom:14px"><h3>Colores del Excel <span>así se pinta cada turno al exportar el sorteo; aplica a todas las bases y se guarda al instante</span></h3>
    <div class="colores-p">
      <div><b>Paleta de los turnos</b> <span class="sub">${actual ? `en uso: ${esc(actual[0])}` : "personalizada"}</span>
        <div class="paletas">${Object.entries(PALETAS).map(([n, l]) => `<button type="button" class="pal-op ${actual && actual[0] === n ? "act" : ""}" data-pal="${esc(n)}"><span>${l.slice(0, 10).map(x => `<i style="background:${x}"></i>`).join("")}</span>${esc(n)}</button>`).join("")}</div></div>
      <div><b>Cada color de turno</b> <span class="sub">(el primero es el horario que entra más temprano; clic en uno para cambiarlo)</span>
        <div class="colores-cf">${c.turnos.map((x, i) => `<input type="color" data-colt="${i}" value="${x}" title="Color ${i + 1}">`).join("")}</div></div>
      <div><b>Puestos fijos</b><div class="colores-cf">${fijo("perc", "Percnota", c.perc)}${fijo("carga", "Carga", c.carga)}${fijo("terna", "Terna", c.terna)}${fijo("otro", "Otros puestos fijos", c.otro)}
        <button type="button" class="btn claro" id="bColFab">Volver a los colores de fábrica</button></div></div>
    </div></div>`;
}
function bindColores() {
  const guardarC = l => { APP.reglas.colores = Object.assign({}, coloresConf(), l); guardarReglas(); };
  document.querySelectorAll("#panelColores [data-pal]").forEach(b => b.onclick = () => { guardarC({ turnos: PALETAS[b.dataset.pal].slice() }); guardarScroll(); render(); toast(`Paleta ${b.dataset.pal} para los turnos.`); });
  document.querySelectorAll("#panelColores [data-colt]").forEach(x => x.onchange = () => { const t = coloresConf().turnos.slice(); t[+x.dataset.colt] = x.value; guardarC({ turnos: t }); guardarScroll(); render(); });
  document.querySelectorAll("#panelColores [data-colf]").forEach(x => x.onchange = () => { guardarC({ [x.dataset.colf]: x.value }); });
  $("#bColFab").onclick = () => { APP.reglas.colores = {}; guardarReglas(); guardarScroll(); render(); toast("Colores de fábrica."); };
}
// Panel "Reglas especiales": excepciones al esquema general. Cada fila se lee como una frase:
// "<aerolínea> · <a qué vuelos> · <qué cambia> · <cuándo>", y al final dice en palabras lo que hace.
//   A qué vuelos (e.alcance): "vuelo" un vuelo específico (e.vuelos = número, ej. 1234),
//                             "horario" los vuelos que despegan entre dos horas (e.etdDesde, e.etdHasta),
//                             "todos" todos los vuelos de esa aerolínea en la base.
const alcanceDe = e => e.alcance || (String(e.vuelos || "").trim() ? "vuelo" : (SC.norm(e.etdDesde) || SC.norm(e.etdHasta)) ? "horario" : "todos");
function fraseEspecial(e) {
  const al = alcanceDe(e), a = SC.up(e.proyecto) || "(escoge la aerolínea)";
  const quien = al === "vuelo" ? (SC.norm(e.vuelos) ? `El vuelo ${a} ${SC.norm(e.vuelos)}` : `El vuelo de ${a} (falta el número)`)
    : al === "horario" ? `Los vuelos de ${a} que despegan ${SC.norm(e.etdDesde) ? "desde las " + SC.norm(e.etdDesde) : ""}${SC.norm(e.etdDesde) && SC.norm(e.etdHasta) ? " " : ""}${SC.norm(e.etdHasta) ? "hasta las " + SC.norm(e.etdHasta) : ""}${!SC.norm(e.etdDesde) && !SC.norm(e.etdHasta) ? "(faltan las horas)" : ""}`
    : `Todos los vuelos de ${a}`;
  const que = e.modo === "esquema" ? (SC.norm(e.tramos) ? `el esquema ${SC.norm(e.tramos)} (${SC.explicarTramos(e.tramos).texto})` : "otro esquema (faltan los tramos)")
    : (+e.posiciones > 0 ? `${+e.posiciones} personas, en las mismas horas de su esquema` : "otra cantidad de personas (falta el número)");
  const cuando = e.vigencia === "dias" ? `solo los ${[1, 2, 3, 4, 5, 6, 0].filter(x => (e.dias || [])[x]).map(x => DSEM[x]).join(", ") || "(ningún día marcado)"}`
    : e.vigencia === "fechas" ? `del ${e.desde || "…"} al ${e.hasta || "…"}` : "siempre";
  const uno = al === "vuelo" && !/[,; ]/.test(SC.norm(e.vuelos));
  const verbo = e.modo === "esquema" ? (uno ? "usa" : "usan") : (uno ? "lleva" : "llevan");
  return `${quien} ${verbo} ${que}, ${cuando}.`;
}
function htmlEspeciales(base) {
  const B = SC.up(base), lista = (APP.reglas.especiales ||= []);
  const usos = {};
  for (const l of Object.values(APP.rec.vuelos)) for (const v of l) if (v.especial) usos[v.especial] = (usos[v.especial] || 0) + 1;
  const aerolineas = proyectosBase();
  const filas = lista.map((e, i) => ({ e, i })).filter(x => SC.up(x.e.base) === B).map(({ e, i }) => {
    const al = alcanceDe(e);
    return `<tr data-e="${i}">
      <td style="text-align:center"><input type="checkbox" data-ke="activa" ${e.activa !== false ? "checked" : ""} title="Desmárcala para dejarla guardada pero sin aplicar"></td>
      <td><select data-ke="proyecto"><option value="">— Aerolínea —</option>${[...new Set([...aerolineas, SC.up(e.proyecto)].filter(Boolean))].sort().map(x => `<option ${SC.up(e.proyecto) === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></td>
      <td><select data-ke="alcance"><option value="vuelo" ${al === "vuelo" ? "selected" : ""}>Un vuelo específico</option><option value="horario" ${al === "horario" ? "selected" : ""}>Los que despegan en un horario</option><option value="todos" ${al === "todos" ? "selected" : ""}>Todos sus vuelos</option></select>
        <div class="esp-det">${al === "vuelo" ? `Número de vuelo <input data-ke="vuelos" value="${esc(e.vuelos || "")}" size="10" placeholder="ej. 1234" title="Solo el número, sin el código de la aerolínea. Varios: 1234, 1236">`
          : al === "horario" ? `Despegan desde <input data-ke="etdDesde" value="${esc(e.etdDesde || "")}" size="5" placeholder="00:00"> hasta <input data-ke="etdHasta" value="${esc(e.etdHasta || "")}" size="5" placeholder="23:59" title="Hora de salida (ETD) del vuelo">` : ""}</div></td>
      <td><select data-ke="modo"><option value="posiciones" ${e.modo !== "esquema" ? "selected" : ""}>Cambiar cuántas personas</option><option value="esquema" ${e.modo === "esquema" ? "selected" : ""}>Usar otro esquema</option></select>
        <div class="esp-det">${e.modo === "esquema" ? `Tramos <input data-ke="tramos" value="${esc(e.tramos || "")}" size="16" placeholder="ej. 180-0:5" title="Mismo formato de la tabla de esquemas">`
          : `Personas <input type="number" data-ke="posiciones" value="${esc(e.posiciones ?? "")}" min="1" max="30" style="width:56px" placeholder="5">`}</div></td>
      <td><select data-ke="vigencia"><option value="siempre" ${!e.vigencia || e.vigencia === "siempre" ? "selected" : ""}>Siempre</option><option value="dias" ${e.vigencia === "dias" ? "selected" : ""}>Solo ciertos días</option><option value="fechas" ${e.vigencia === "fechas" ? "selected" : ""}>Entre dos fechas</option></select>
        <div class="esp-det">${e.vigencia === "dias" ? `<span class="dsem">${[1, 2, 3, 4, 5, 6, 0].map(x => `<label><input type="checkbox" data-edia="${x}" ${(e.dias || [])[x] ? "checked" : ""}>${DSEM[x]}</label>`).join("")}</span>` : ""}
        ${e.vigencia === "fechas" ? `<input type="date" data-ke="desde" value="${esc(e.desde || "")}"> a <input type="date" data-ke="hasta" value="${esc(e.hasta || "")}">` : ""}</div></td>
      <td class="esp-frase">${esc(fraseEspecial(e))}<br><small>${usos[e.id] ? `Este mes aplica a ${usos[e.id]} vuelo(s).` : e.activa === false ? "Desactivada." : "Este mes no aplica a ningún vuelo."}</small>
        <input data-ke="nota" value="${esc(e.nota || "")}" size="22" placeholder="Nota (opcional)"></td>
      <td><button class="quitar-r" data-quitare="${i}" title="Quitar">×</button></td></tr>`;
  }).join("");
  return `<div class="panel" style="margin-bottom:14px"><h3>Reglas especiales de ${esc(B)} <span>cambian el esquema solo para algunos vuelos; el resto sigue con la tabla de esquemas</span></h3>
    ${filas ? `<div class="desliza" style="max-height:none"><table class="t-reglas t-esp"><thead><tr><th>Activa</th><th>1. Aerolínea</th><th>2. ¿A qué vuelos?</th><th>3. ¿Qué cambia?</th><th>4. ¿Cuándo?</th><th>Así queda</th><th></th></tr></thead>
      <tbody id="tEsp">${filas}</tbody></table></div>` : ""}
    <div style="padding:8px 12px"><button class="btn claro" id="bAddE">Agregar regla especial</button>
      <div class="sub" style="color:var(--suave);margin-top:6px;line-height:1.5">Ejemplos: <b>CTG · COPA · Un vuelo específico 1234 · Cambiar cuántas personas 5 · Siempre</b> → el 1234 lleva 5 personas en las mismas horas del esquema de COPA.
        <b>BOG · WINGO · Los que despegan en un horario desde 00:00 hasta 09:59 · Usar otro esquema 180-0:3</b> → los WINGO que salen antes de las 10:00 usan ese esquema; los demás siguen igual.
        Si un vuelo cumple dos reglas, manda la de vuelo específico.</div></div></div>`;
}
function bindEspeciales(base, reaplicar) {
  const lista = APP.reglas.especiales;
  const t = $("#tEsp");
  const hora = v => { const x = v.replace(/^(\d{1,2})(\d{2})$/, "$1:$2"); return aMin(x) === null ? SC.norm(v) : SC.hhmm(aMin(x)); };
  if (t) {
    t.addEventListener("change", ev => {
      const tr = ev.target.closest("tr[data-e]"); if (!tr) return; const e = lista[+tr.dataset.e];
      if (ev.target.dataset.edia !== undefined) { e.dias ||= [false, false, false, false, false, false, false]; e.dias[+ev.target.dataset.edia] = ev.target.checked; }
      else { const k = ev.target.dataset.ke; if (!k) return;
        const val = ev.target.value;
        e[k] = k === "activa" ? ev.target.checked : k === "proyecto" ? SC.up(val) : k === "posiciones" ? Math.max(0, Math.round(+val || 0))
          : k === "etdDesde" || k === "etdHasta" ? hora(val) : k === "vuelos" ? SC.up(val).replace(/[^0-9A-Z,; ]/g, "").replace(/\b[A-Z]{2}(?=\d)/g, "") : SC.norm(val);
        if (k === "alcance") { if (e.alcance !== "vuelo") e.vuelos = ""; if (e.alcance !== "horario") { e.etdDesde = ""; e.etdHasta = ""; } }
        if (k === "vigencia" && e.vigencia === "dias" && !e.dias) e.dias = [true, true, true, true, true, true, true]; }
      reaplicar();
    });
    t.addEventListener("click", ev => { const q = ev.target.dataset.quitare; if (q !== undefined) { lista.splice(+q, 1); reaplicar(); } });
  }
  $("#bAddE").onclick = () => { lista.push({ id: uid(), activa: true, base: SC.up(base), proyecto: "", alcance: "vuelo", vuelos: "", etdDesde: "", etdHasta: "", modo: "posiciones", posiciones: "", tramos: "", vigencia: "siempre", nota: "" }); reaplicar(); };
}
// Pantalla Reglas de la base: esquemas, exclusiones, destinos nacionales, fuente de demanda y puestos fijos.
function renderReglas(main) {
  const rc = APP.reglas, base = APP.rec.base;
  const fb = APP.filtroBase ?? base;
  const usos = {};
  for (const l of Object.values(APP.rec.vuelos)) for (const v of l) if (!v.excluido && v.reglaIdx >= 0) usos[v.reglaIdx] = (usos[v.reglaIdx] || 0) + 1;
  const bases = [...new Set(rc.reglas.map(r => SC.up(r.base)).concat(base))].sort();
  const est = APP.estReglas;
  const filasR = rc.reglas.map((r, i) => ({ r, i })).filter(x => fb === "TODAS" || SC.up(x.r.base) === fb).map(({ r, i }) => {
    const ex = SC.explicarTramos(r.tramos);
    const n = usos[i] || 0;
    return `<tr data-i="${i}">
      <td><input data-k="base" value="${esc(r.base)}" size="4"></td>
      <td><input data-k="proyecto" value="${esc(r.proyecto)}" size="16"></td>
      <td><select data-k="destino">${["TODOS", "NACIONAL", "INTERNACIONAL", "ADZ"].map(t => `<option ${SC.up(r.destino || "TODOS") === t ? "selected" : ""}>${t}</option>`).join("")}</select></td>
      <td><input data-k="etdDesde" value="${esc(r.etdDesde)}" size="5" placeholder="—"></td>
      <td><input data-k="etdHasta" value="${esc(r.etdHasta)}" size="5" placeholder="—"></td>
      <td><input data-k="tramos" value="${esc(r.tramos)}" size="30"></td>
      <td style="white-space:normal;min-width:260px;${ex.ok ? (ex.aviso ? "color:#8a5a00" : "") : "color:var(--rojo);font-weight:600"}">${esc(ex.texto)}</td>
      <td class="num" style="text-align:right">${n || ""}</td>
      <td><button class="quitar-r" data-quitar="${i}" title="Quitar regla">×</button></td></tr>`;
  }).join("");
  const filasX = rc.exclusiones.map((x, i) => `<tr data-x="${i}">
      <td style="text-align:center"><input type="checkbox" data-k="activa" ${x.activa ? "checked" : ""}></td>
      <td><input data-k="base" value="${esc(x.base)}" size="4"></td>
      <td><input data-k="proyecto" value="${esc(x.proyecto)}" size="14"></td>
      <td><input data-k="destinos" value="${esc(x.destinos)}" size="14" placeholder="todos"></td>
      <td><input data-k="excepto" value="${esc(x.excepto)}" size="10" placeholder="ninguno"></td>
      <td><input data-k="nota" value="${esc(x.nota)}" size="38"></td>
      <td><button class="quitar-r" data-quitarx="${i}" title="Quitar exclusión">×</button></td></tr>`).join("");
  const lf = fijosBase(base);
  const propia = usaPropios(base);
  const otrasGen = [...new Set((APP.claves || []).map(k => k.split("|")[0]))].filter(b => b !== SC.up(base) && !usaPropios(b));
  const [ya, ma] = APP.rec.mes.split("-").map(Number);
  const dsMes = diasDelMes().map(d => new Date(Date.UTC(ya, ma - 1, +d)).getUTCDay());
  let totPers = 0, totHoras = 0;
  const filasF = lf.map((f, i) => {
    const ok = fijoValido(f);
    const dur = ok ? ((aMin(f.fin) - aMin(f.inicio)) % 1440 + 1440) % 1440 : 0;
    const nd = dsMes.filter(x => f.dias[x]).length;
    if (ok) { totPers += f.cantidad * nd; totHoras += f.cantidad * nd * dur / 60; }
    return `<tr data-f="${i}">
      <td><select data-k="tipo">${Object.entries(TIPOS_FIJO).map(([k, n]) => `<option value="${k}" ${f.tipo === k ? "selected" : ""}>${n}</option>`).join("")}</select></td>
      <td><input data-k="etiqueta" value="${esc(f.etiqueta)}" size="14" placeholder="${f.tipo === "CARGA" ? "CARGA" : f.tipo === "TERNA" ? "TERNA CM" : f.tipo === "OTRO" ? "Nombre del puesto" : "PER CM"}" ${f.tipo === "OTRO" && !f.etiqueta ? 'style="border-color:var(--rojo)"' : ""}></td>
      <td>${f.tipo !== "CARGA"
        ? `<select data-k="cubre" title="Vuelos que se pueden poner sobre este puesto: una aerolínea o todas"><option value="*" ${esTodas(f.cubre) ? "selected" : ""}>Todas las aerolíneas</option>${[...new Set([...proyectosBase(), esTodas(f.cubre) ? "" : SC.up(f.cubre)].filter(Boolean))].sort().map(x => `<option ${SC.up(f.cubre) === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`
        : `<span style="color:var(--suave)">Todas</span>`}</td>
      <td><input data-k="inicio" value="${esc(f.inicio)}" size="5" placeholder="HH:MM" inputmode="numeric"></td>
      <td><input data-k="fin" value="${esc(f.fin)}" size="5" placeholder="HH:MM" inputmode="numeric"></td>
      <td><input type="number" data-k="cantidad" value="${f.cantidad}" min="1" max="30" style="width:56px"></td>
      <td class="dsem">${[1, 2, 3, 4, 5, 6, 0].map(x => `<label><input type="checkbox" data-dsem="${x}" ${f.dias[x] ? "checked" : ""}>${DSEM[x]}</label>`).join("")}</td>
      <td class="num" style="${ok ? "" : "color:var(--rojo);font-weight:600"}">${ok ? `${(dur / 60).toFixed(dur % 60 ? 2 : 0)} h · ${nd} días` : "Falta inicio, fin o cantidad"}</td>
      <td><button class="quitar-r" data-quitarf="${i}" title="Quitar">×</button></td></tr>`;
  }).join("");
  main.innerHTML = `
  <div class="cab-dia"><h2>Reglas de ${esc(base)}</h2><span class="sub">Definen qué aerolíneas cuentan en la base y cuántas personas necesita cada vuelo. Se guardan en este equipo y aplican a todos los meses.</span>
    <span class="guardar-reglas"><span id="estReglas" class="est-reglas ${APP.reglasGuardadas ? "ok" : ""}">${APP.reglasGuardadas ? "Guardado ✓ " + horaCorta(APP.reglasGuardadas) : "Cada cambio se guarda al salir del campo"}</span>
    <button class="btn prim" id="bGuardarR" title="Guarda ahora todas las reglas, puestos fijos y exclusiones">Guardar reglas</button></span></div>
  <div class="arriba">
    <div class="panel"><h3>Aerolíneas de ${esc(base)} en este manning <span>${esc(nombreMes(APP.rec.mes))}</span></h3>
      <table><thead><tr><th>Proyecto</th><th>Vuelos</th><th>Excluidos</th><th>Con regla</th><th>Sin regla (usa el archivo)</th></tr></thead>
      <tbody>${est.map(e => `<tr><td>${esc(e.proyecto)}</td><td class="num">${e.vuelos}</td><td class="num">${e.excluidos}</td><td class="num">${e.conRegla}</td>
        <td class="num ${e.sinRegla ? "malo" : ""}">${e.sinRegla}</td></tr>`).join("")}</tbody></table></div>
    <div class="panel"><h3>De dónde sale la necesidad de personas</h3>
      <div style="padding:10px 12px">
        <label style="display:block;margin-bottom:6px"><input type="radio" name="fuente" value="reglas" ${rc.fuente === "reglas" ? "checked" : ""}> De las reglas (si un vuelo no tiene regla, se usan las franjas del archivo)</label>
        <label style="display:block"><input type="radio" name="fuente" value="archivo" ${rc.fuente === "archivo" ? "checked" : ""}> De las franjas que trae el manning</label>
        <p class="sub" style="color:var(--suave);margin:10px 0 0">Las exclusiones aplican en los dos casos. En la tabla de vuelos de cada día, un * en Posiciones indica que ese vuelo usa las franjas del archivo.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <button class="btn claro" id="bResetR">Restablecer los cases de la macro</button>
          <button class="btn claro" id="bExpR">Exportar reglas (.json)</button>
          <button class="btn claro" id="bImpR">Importar reglas (.json)</button>
        </div></div></div>
  </div>
  <div class="panel" style="margin-bottom:14px"><h3>Puestos fijos de ${esc(base)}: percnotas y carga <span>${propia ? `configuración propia de ${esc(base)}` : "configuración general (la usan todas las bases que no tienen la suya)"}</span></h3>
    <div class="modo-fijos ${propia ? "propia" : ""}">${propia
      ? `<b>${esc(base)} tiene su propia configuración.</b> Los cambios aquí solo afectan a ${esc(base)}.
         <button class="btn claro" id="bFijGeneral">Volver a la configuración general</button>
         <button class="btn claro" id="bFijComoGeneral">Usar la de ${esc(base)} como general</button>`
      : `<b>${esc(base)} usa la configuración general.</b> Si la cambias aquí, cambia para todas las bases que la usan${otrasGen.length ? ` (${esc(otrasGen.join(", "))})` : ""}.
         <button class="btn claro" id="bFijPropia">Personalizar solo para ${esc(base)}</button>`}</div>
    <div class="desliza" style="max-height:none"><table class="t-fijos"><thead><tr><th>Tipo</th><th>Texto en el sorteo</th><th>Aerolínea</th><th>Entrada</th><th>Salida</th><th>Personas</th><th>Días de la semana</th><th>Turno</th><th></th></tr></thead>
      <tbody id="tFijos">${filasF || `<tr><td colspan="9" style="color:var(--suave);padding:10px">Sin puestos fijos. Agrega las percnotas y la carga de ${esc(base)}; quedan para todos los meses.</td></tr>`}</tbody></table></div>
    <div style="padding:8px 12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn claro" id="bAddPerc">Agregar percnota</button><button class="btn claro" id="bAddCarga">Agregar carga</button><button class="btn claro" id="bAddTerna">Agregar terna</button><button class="btn claro" id="bAddOtro" title="Puesto fijo con nombre libre; los vuelos se le ponen solo a mano">Agregar otro puesto fijo</button>
      <span class="sub" style="color:var(--suave)">${lf.length ? `Este mes: ${totPers} turnos fijos, ${totHoras.toFixed(1)} h. ` : ""}Cada día lleva las percnotas que vienen del día anterior (ANTERIOR) y las que empiezan ese día. Percnotas y cargas llevan la entrada y la salida que pongas (la percnota nueva sugiere 12 horas; al mover la entrada se conserva la duración). Sobre cada percnota solo se pueden poner vuelos de su aerolínea; la carga lleva vuelos de cualquier aerolínea. A las dos, en cada día del sorteo, les puedes cambiar el horario o quitarlas solo ese día. Esas posiciones sí cuentan para el vuelo.</span></div></div>
  ${htmlTurnosAuto(base)}
  ${htmlColores()}
  <div class="panel" style="margin-bottom:14px"><h3>Esquemas <span>
      Ver: <select id="selBase">${["TODAS", ...bases].map(b => `<option ${b === fb ? "selected" : ""}>${b}</option>`).join("")}</select></span></h3>
    <div class="desliza" style="max-height:none"><table class="t-reglas"><thead><tr><th>Base</th><th>Proyecto</th><th>Destino</th><th>ETD desde</th><th>ETD hasta</th>
      <th>Tramos (min antes del ETD : personas)</th><th>Qué significa</th><th>Vuelos del mes</th><th></th></tr></thead><tbody id="tReglas">${filasR}</tbody></table></div>
    <div style="padding:8px 12px"><button class="btn claro" id="bAddR">Agregar regla</button>
      <span class="sub" style="color:var(--suave);margin-left:10px">Formato de tramos como en la hoja REGLAS de la macro: 195-105:2|105-0:4 = 2 personas de 3 h 15 a 1 h 45 antes, 4 en la última 1 h 45. Si dos reglas sirven para un vuelo, manda la que tiene ETD desde/hasta.</span></div></div>
  ${htmlEspeciales(base)}
  <div class="arriba">
    <div class="panel"><h3>Exclusiones <span>vuelos que no cuentan en la base</span></h3>
      <div class="desliza"><table><thead><tr><th>Activa</th><th>Base</th><th>Proyecto</th><th>Hacia (destinos)</th><th>Excepto vuelos</th><th>Nota</th><th></th></tr></thead>
      <tbody id="tExcl">${filasX}</tbody></table></div>
      <div style="padding:8px 12px"><button class="btn claro" id="bAddX">Agregar exclusión</button></div></div>
    <div class="panel"><h3>Destinos nacionales <span>ADZ va aparte; lo demás es internacional</span></h3>
      <div style="padding:10px 12px"><textarea id="tNac" style="width:100%;min-height:110px;border:1px solid var(--linea);border-radius:4px;padding:6px">${esc(rc.nacionales.join(", "))}</textarea></div></div>
  </div>`;
  const reaplicar = () => { guardarReglas(); aplicarReglas(); guardar(); render(); };
  const reaplicarFijos = () => {
    guardarReglas(); aplicarFijos(); for (const d of diasDelMes()) sincronizarAnterior(d);
    APP.undo = []; guardar(); render();
  };
  bindTurnosAuto(base);
  // Guardar: primero cierra el campo que se está editando (eso dispara su guardado) y luego guarda todo y lo confirma.
  // Se usa pointerdown porque al salir del campo la pantalla se redibuja y el clic ya no llegaría al botón.
  $("#bGuardarR").addEventListener("pointerdown", async ev => {
    ev.preventDefault();
    const act = document.activeElement; if (act && act !== document.body && act.blur) act.blur();
    const ok = await guardarReglas();
    toast(ok ? "Reglas guardadas en este equipo." : "No se pudieron guardar las reglas.");
  });
  const tf = $("#tFijos");
  tf.addEventListener("change", e => {
    const tr = e.target.closest("tr[data-f]"); if (!tr) return;
    const f = lf[+tr.dataset.f], k = e.target.dataset.k;
    if (e.target.dataset.dsem !== undefined) f.dias[+e.target.dataset.dsem] = e.target.checked;
    else if (k === "cantidad") f.cantidad = Math.max(0, Math.min(30, Math.round(+e.target.value || 0)));
    else if (k === "cubre") {             // al cambiar la aerolínea, el texto sugerido cambia con ella (PER CM, TERNA JA, PER TODAS…)
      const pre = f.tipo === "TERNA" ? "TERNA" : "PER", suf = c => (esTodas(c) ? "TODAS" : prefijoDe(c));
      const antes = `${pre} ${suf(f.cubre)}`;
      f.cubre = esTodas(e.target.value) ? "*" : SC.up(e.target.value);
      if (f.tipo !== "OTRO" && (!f.etiqueta || SC.up(f.etiqueta) === antes)) f.etiqueta = `${pre} ${suf(f.cubre)}`;
    }
    else if (k === "tipo") {
      f.tipo = e.target.value;
      if (f.tipo === "CARGA") { f.cubre = "*"; f.etiqueta = "CARGA"; }
      else if (f.tipo === "OTRO") { if (/^(PER|TERNA|CARGA)\b/.test(SC.up(f.etiqueta))) f.etiqueta = ""; if (!f.cubre) f.cubre = "*"; }
      else { if (esTodas(f.cubre) && f.tipo !== "PERC") f.cubre = f.cubre || "*"; f.etiqueta = `${f.tipo === "TERNA" ? "TERNA" : "PER"} ${esTodas(f.cubre) ? "TODAS" : prefijoDe(f.cubre)}`; }
    }
    else if (k === "etiqueta") f[k] = SC.up(e.target.value);
    else if (k === "inicio" || k === "fin") {
      const durAntes = aMin(f.inicio) !== null && aMin(f.fin) !== null ? (aMin(f.fin) - aMin(f.inicio) + 1440) % 1440 : null;
      const m = aMin(e.target.value.replace(/^(\d{1,2})(\d{2})$/, "$1:$2")); f[k] = m === null ? SC.norm(e.target.value) : SC.hhmm(m);
      // al mover la entrada de una percnota se conserva su duración (12 h u otra); la salida se puede escribir libre
      if (k === "inicio" && (f.tipo === "PERC" || f.tipo === "TERNA") && m !== null) f.fin = SC.hhmm((m + (durAntes || 720)) % 1440);
    }
    else if (k) f[k] = e.target.value;
    reaplicarFijos();
  });
  tf.addEventListener("click", e => { const q = e.target.dataset.quitarf; if (q !== undefined) { lf.splice(+q, 1); reaplicarFijos(); } });
  const nuevoFijo = tipo => { lf.push({ id: uid(), tipo, etiqueta: { PERC: "PER CM", TERNA: "TERNA CM", CARGA: "CARGA", OTRO: "" }[tipo], cubre: { PERC: "COPA", TERNA: "COPA" }[tipo] || "*",
    inicio: tipo === "PERC" || tipo === "TERNA" ? "06:00" : "08:00", fin: tipo === "PERC" || tipo === "TERNA" ? "18:00" : "16:00", cantidad: 1, dias: [true, true, true, true, true, true, true] }); reaplicarFijos(); };
  $("#bAddPerc").onclick = () => nuevoFijo("PERC");
  $("#bAddCarga").onclick = () => nuevoFijo("CARGA");
  $("#bAddTerna").onclick = () => nuevoFijo("TERNA");
  $("#bAddOtro").onclick = () => nuevoFijo("OTRO");
  const copiaFijos = l => l.map(f => Object.assign(clon(f), { id: uid() }));
  if ($("#bFijPropia")) $("#bFijPropia").onclick = () => {
    APP.reglas.fijos[SC.up(base)] = copiaFijos(APP.reglas.fijos[GENERAL]); APP.reglas.fijosPropios[SC.up(base)] = true;
    reaplicarFijos(); toast(`${base} ahora tiene su propia configuración (copiada de la general).`);
  };
  if ($("#bFijGeneral")) $("#bFijGeneral").onclick = async () => {
    if (await dialogo("Volver a la configuración general", `<p>${esc(base)} deja su configuración propia y usa la general. Los puestos propios de ${esc(base)} se borran.</p>`, [{ t: "Cancelar" }, { t: "Volver a la general", prim: true }]) !== 1) return;
    delete APP.reglas.fijos[SC.up(base)]; delete APP.reglas.fijosPropios[SC.up(base)]; reaplicarFijos();
  };
  if ($("#bFijComoGeneral")) $("#bFijComoGeneral").onclick = async () => {
    if (await dialogo("Usar como configuración general", `<p>La configuración de ${esc(base)} pasa a ser la general: la usarán todas las bases que no tienen la suya.</p>`, [{ t: "Cancelar" }, { t: "Usar como general", prim: true }]) !== 1) return;
    APP.reglas.fijos[GENERAL] = copiaFijos(APP.reglas.fijos[SC.up(base)]);
    delete APP.reglas.fijos[SC.up(base)]; delete APP.reglas.fijosPropios[SC.up(base)];
    reaplicarFijos(); toast(`Los puestos fijos de ${base} quedaron como configuración general.`);
  };
  main.querySelectorAll('input[name="fuente"]').forEach(r => r.onchange = () => { rc.fuente = r.value; reaplicar(); });
  $("#selBase").onchange = e => { APP.filtroBase = e.target.value; render(); };
  $("#tReglas").addEventListener("change", e => {
    const tr = e.target.closest("tr"); const k = e.target.dataset.k; if (!tr || !k) return;
    rc.reglas[+tr.dataset.i][k] = ["base", "proyecto"].includes(k) ? SC.up(e.target.value) : SC.norm(e.target.value);
    reaplicar();
  });
  $("#tReglas").addEventListener("click", e => { const q = e.target.dataset.quitar; if (q !== undefined) { rc.reglas.splice(+q, 1); reaplicar(); } });
  bindEspeciales(base, reaplicar);
  bindColores();
  $("#bAddR").onclick = () => { rc.reglas.push({ base: fb === "TODAS" ? base : fb, proyecto: "", destino: "TODOS", etdDesde: "", etdHasta: "", tramos: "" }); reaplicar(); };
  $("#tExcl").addEventListener("change", e => {
    const tr = e.target.closest("tr"); const k = e.target.dataset.k; if (!tr || !k) return;
    rc.exclusiones[+tr.dataset.x][k] = k === "activa" ? e.target.checked : (["base", "proyecto"].includes(k) ? SC.up(e.target.value) : SC.norm(e.target.value));
    reaplicar();
  });
  $("#tExcl").addEventListener("click", e => { const q = e.target.dataset.quitarx; if (q !== undefined) { rc.exclusiones.splice(+q, 1); reaplicar(); } });
  $("#bAddX").onclick = () => { rc.exclusiones.push({ activa: true, base, proyecto: "", destinos: "", excepto: "", nota: "" }); reaplicar(); };
  $("#tNac").onchange = e => { rc.nacionales = e.target.value.split(/[,;\s]+/).map(SC.up).filter(Boolean); reaplicar(); };
  $("#bResetR").onclick = async () => {
    const r = await dialogo("Restablecer reglas", "<p>Se reemplazan los esquemas, exclusiones y destinos nacionales por los cases de la macro de manning. Los cambios que hiciste se pierden. Los puestos fijos se conservan.</p>", [{ t: "Cancelar" }, { t: "Restablecer", prim: true }]);
    if (r === 1) { Object.assign(APP.reglas, clon(SC.REGLAS_DEFECTO)); reaplicar(); }   // solo esquemas, exclusiones, nacionales y fuente: personal, fijos y demás ajustes se conservan
  };
  $("#bExpR").onclick = () => descargar(JSON.stringify({ tipo: "reglas-sorteo", reglas: APP.reglas }, null, 1), "REGLAS_SORTEO.json", "application/json");
  $("#bImpR").onclick = () => $("#fReglas").click();
}
// Importa reglas desde un CONFIGURACION_VALIDADOR.json (por ejemplo, para pasarlas a otro computador).
async function importarReglas(file) {
  try {
    const j = JSON.parse(await file.text());
    const r = j.reglas && j.reglas.reglas ? j.reglas : j;
    if (!Array.isArray(r.reglas)) throw new Error();
    const fj = APP.reglas.fijos, fjp = APP.reglas.fijosPropios;
    APP.reglas = Object.assign(clon(SC.REGLAS_DEFECTO), r);
    if (!r.fijos) { APP.reglas.fijos = fj; APP.reglas.fijosPropios = fjp; }
    guardarReglas(); aplicarReglas();
    if (APP.rec) { aplicarFijos(); for (const d of diasDelMes()) sincronizarAnterior(d); }
    guardar(); render(); toast("Reglas importadas.");
  } catch (e) { toast("El archivo no tiene reglas del validador."); }
}

/* ============================ EXPORTAR A EXCEL ============================ */
const C = { fijo: "FFE2EAD0", marino: "FF1B365D", azul: "FF366092", turno: "FFBDD7EE", negro: "FF000000", blanco: "FFFFFFFF", rojo: "FFC00000" };
const relleno = c => ({ type: "pattern", pattern: "solid", fgColor: { argb: c } });
const borde = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
// Colores de turno al exportar: pasteles de intensidad media. El mismo horario lleva el mismo color en todo el libro.
const COLORES_DEF = { perc: "#D9C2F0", carga: "#C6EFCE", terna: "#BDD7EE", otro: "#F8CBAD" };   // percnota morado claro, carga verde claro, terna azul claro, otro puesto durazno
// Paletas para escoger en Configuración (los mismos 18 huecos; el primer color es el del primer horario del día)
const PALETAS = {
  "Pastel medio": ["#F4A6A6", "#F7C59F", "#F3E08A", "#B5DE8C", "#8FD3C1", "#8EC5E8", "#A9B8F0", "#C9A7EB", "#EDA5D3", "#F2B880", "#D4C88B", "#9ED6A0", "#7FC8D6", "#B3A2D9", "#E8A0A0", "#C5D98A", "#9FB7D9", "#E6B3CC"],
  "Vivos": ["#FF6B6B", "#FFA94D", "#FFD43B", "#69DB7C", "#38D9A9", "#4DABF7", "#748FFC", "#9775FA", "#F783AC", "#FF922B", "#A9E34B", "#3BC9DB", "#DA77F2", "#FCC419", "#20C997", "#5C7CFA", "#E599F7", "#FF8787"],
  "Tierra": ["#D9A47C", "#C8B07A", "#A8B57E", "#8FAE8B", "#B79A82", "#D4B483", "#9C8F6F", "#C1A57B", "#A3B18A", "#CDB79E", "#B08968", "#BFA37C", "#8E9F7A", "#D6C29A", "#A98467", "#C9B18A", "#9AAE8E", "#C7A27C"],
  "Fríos": ["#9AD0EC", "#8EC3D9", "#A0C4FF", "#BDB2FF", "#9BF6FF", "#7FB7BE", "#A8DADC", "#90BEDE", "#B8C0FF", "#87CEEB", "#99C1DE", "#A2D2FF", "#B5EAD7", "#8ECAE6", "#C3B1E1", "#9FD8CB", "#AEC6CF", "#B0C4DE"],
  "Cálidos": ["#FFB4A2", "#FFCDB2", "#FFD6A5", "#FDFFB6", "#FFC6FF", "#F9C74F", "#F9844A", "#F8961E", "#F3722C", "#FFADAD", "#FFC09F", "#FFEE93", "#FCF5C7", "#F4A261", "#E9C46A", "#F6BD60", "#F28482", "#F5CAC3"],
  "Alto contraste": ["#E6194B", "#3CB44B", "#FFE119", "#4363D8", "#F58231", "#911EB4", "#42D4F4", "#F032E6", "#BFEF45", "#FABED4", "#469990", "#DCBEFF", "#9A6324", "#FFFAC8", "#AAFFC3", "#808000", "#FFD8B1", "#A9A9A9"],
};
const PALETA_DEF = ["FFF4A6A6", "FFF7C59F", "FFF3E08A", "FFB5DE8C", "FF8FD3C1", "FF8EC5E8", "FFA9B8F0", "FFC9A7EB", "FFEDA5D3",
  "FFF2B880", "FFD4C88B", "FF9ED6A0", "FF7FC8D6", "FFB3A2D9", "FFE8A0A0", "FFC5D98A", "FF9FB7D9", "FFE6B3CC"];
const claveHorario = t => SC.up(t || "").replace(/\s+/g, " ").trim();
// Colores elegidos en Configuración (o los de fábrica); en ExcelJS van como ARGB "FFRRGGBB"
const aArgb = h => "FF" + String(h || "").replace("#", "").toUpperCase().padStart(6, "0").slice(-6);
const coloresConf = () => { let c = APP.reglas.colores || {};
  if (SC.up(c.perc) === "#C6EFCE" && SC.up(c.carga) === "#4B2A7B") c = Object.assign({}, c, { perc: null, carga: null });   // los de fábrica anteriores
  return { perc: c.perc || COLORES_DEF.perc, carga: c.carga || COLORES_DEF.carga, terna: c.terna || COLORES_DEF.terna, otro: c.otro || COLORES_DEF.otro,
  turnos: (c.turnos && c.turnos.length ? c.turnos : PALETA_DEF.map(x => "#" + x.slice(2))) }; };
const PALETA_TURNOS = () => coloresConf().turnos.map(aArgb);
// ¿texto blanco sobre este color? (fondos oscuros como el morado de la carga)
const oscuro = argb => { const n = parseInt(argb.slice(2), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return 0.299 * r + 0.587 * g + 0.114 * b < 140; };
// Mapa horario -> color para los días que se exportan: horarios ordenados por hora de entrada, un color cada uno.
function coloresTurnos(dias) {
  const hs = new Map();
  for (const d of dias) for (const f of diaDe(d).filas) {
    const k = claveHorario(f.horario); if (!k || hs.has(k)) continue;
    const h = SC.leerHorario(f.horario, false, cfg());
    if (h.valido) hs.set(k, h.horas[0]);
  }
  const orden = [...hs.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  const pal = PALETA_TURNOS();
  return Object.fromEntries(orden.map(([k], i) => [k, pal[i % pal.length]]));
}

// Hoja de Excel de un día con el formato del sorteo actual (manning A:F, CONCECUTIVO, HORARIOS, 96 franjas) y su resumen.
function hojaDia(wb, d, colores = coloresTurnos([d])) {
  // Formato del archivo de sorteo: A:F manning · I CONCECUTIVO · J (sin título) · K HORARIOS · L:DC franjas.
  // Con "incluir la validación": I POSICIONES · J VALIDACIÓN · L CONCECUTIVO · M · N HORARIOS · O:DF franjas, más contadores y alertas.
  const conVal = !!cfg().exportarValidacion;
  const K = conVal ? { con: 12, est: 13, hor: 14, s0: 15 } : { con: 9, est: 10, hor: 11, s0: 12 };
  const ws = wb.addWorksheet(d, { views: [{ state: "frozen", xSplit: K.hor, ySplit: 1 }] });
  const vuelos = [...vuelosDia(d)].sort((a, b) => (a.etd ?? 0) - (b.etd ?? 0));
  const dia = diaDe(d), v = val(d);
  const anchos = conVal ? [12, 10, 14, 10, 8, 9, 3, 3, 12, 50, 3, 13, 7, 30] : [12, 10, 14, 10, 8, 9, 3, 3, 13, 7, 30];
  anchos.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  for (let s = 0; s < NF; s++) ws.getColumn(K.s0 + s).width = 9;
  // encabezados
  const enc = { 1: "FECHA", 2: "VUELO", 3: "PROYECTO", 4: "HORA ETD", 5: "ORIGEN", 6: "DESTINO", [K.con]: "CONCECUTIVO", [K.est]: "", [K.hor]: "HORARIOS" };
  if (conVal) Object.assign(enc, { 9: "POSICIONES", 10: "VALIDACIÓN DEL VUELO" });
  const f1 = ws.getRow(1); f1.height = 20;
  for (const [c, t] of Object.entries(enc)) {
    const cel = f1.getCell(+c); cel.value = t;
    cel.fill = relleno(+c <= (conVal ? 10 : 6) ? C.marino : C.azul); cel.font = { bold: true, color: { argb: C.blanco } };
    cel.alignment = { horizontal: "center", vertical: "middle" }; cel.border = borde;
  }
  for (let s = 0; s < NF; s++) {
    const cel = f1.getCell(K.s0 + s); cel.value = s * 15 / 1440; cel.numFmt = "hh:mm";
    cel.fill = relleno(C.azul); cel.font = { bold: true, color: { argb: C.blanco } }; cel.alignment = { horizontal: "center" }; cel.border = borde;
  }
  // vuelos
  vuelos.forEach((fl, i) => {
    const row = ws.getRow(2 + i), info = v.infoV[fl.id];
    const [y, m, dd] = fl.fecha.split("-").map(Number);
    row.getCell(1).value = new Date(Date.UTC(y, m - 1, dd)); row.getCell(1).numFmt = "dd/mm/yyyy";
    row.getCell(2).value = /^\d+$/.test(fl.vuelo) ? +fl.vuelo : fl.vuelo;
    row.getCell(3).value = fl.proyecto;
    if (fl.etd !== null) { row.getCell(4).value = fl.etd / 1440; row.getCell(4).numFmt = "hh:mm"; }
    row.getCell(5).value = fl.origen; row.getCell(6).value = fl.destino;
    if (conVal) { row.getCell(9).value = info.reqMax ? `${info.cob}/${info.reqMax}` : "—"; row.getCell(10).value = info.estado; }
    for (const c of conVal ? [1, 2, 3, 4, 5, 6, 9, 10] : [1, 2, 3, 4, 5, 6]) {
      const cel = row.getCell(c); cel.border = borde; cel.alignment = { horizontal: c === 10 ? "left" : "center", vertical: "middle" };
      if (conVal && !info.ok && [2, 9, 10].includes(c)) { cel.fill = relleno(C.negro); cel.font = { bold: true, color: { argb: C.blanco } }; }
    }
  });
  // sorteo
  let nConsec = 0;
  dia.filas.forEach((f, r) => {
    const row = ws.getRow(2 + r), vf = v.filas[r];
    const ant = SC.up(f.marca) === "ANTERIOR";
    if (!ant) nConsec++;
    row.getCell(K.con).value = ant ? "ANTERIOR" : nConsec;
    row.getCell(K.est).value = f.estado || null;
    row.getCell(K.hor).value = f.horario || null;
    for (const c of [K.con, K.est, K.hor]) { const cel = row.getCell(c); cel.border = borde; cel.alignment = { horizontal: "center", vertical: "middle" }; }
    // la franja del turno se pinta: percnota y carga con su color fijo; los demás turnos, con el color de su horario
    const cc = coloresConf();
    const colorFila = f.fijo ? aArgb({ CARGA: cc.carga, TERNA: cc.terna, OTRO: cc.otro }[f.fijo.tipo] || cc.perc) : (colores[claveHorario(f.horario)] || null);
    if (colorFila) { row.getCell(K.hor).fill = relleno(colorFila); if (oscuro(colorFila)) row.getCell(K.hor).font = { color: { argb: C.blanco } }; }
    if (conVal && vf.kError) { row.getCell(K.hor).fill = relleno(C.negro); row.getCell(K.hor).font = { bold: true, color: { argb: C.blanco } }; }
    for (let s = 0; s < NF; s++) {
      const c = vf.celdas[s], cel = row.getCell(K.s0 + s);
      if (c.contenido) cel.value = c.contenido;
      cel.border = borde; cel.alignment = { horizontal: "center", vertical: "middle" };
      if (conVal && (c.fuera || c.raro)) { cel.fill = relleno(C.negro); cel.font = { bold: true, color: { argb: C.blanco } }; }
      else if (c.turno && colorFila) { cel.fill = relleno(colorFila); if (oscuro(colorFila)) cel.font = { color: { argb: C.blanco } }; }
      else if (c.fijo) cel.fill = relleno(C.fijo);
      else if (c.turno) cel.fill = relleno(C.turno);
    }
  });
  escribirResumenDia(ws, d, v, ws.lastRow ? ws.lastRow.number + 2 : 4, K.s0 + 24);
  if (!conVal) return;
  // contadores y alertas debajo
  const base = 2 + Math.max(vuelos.length, dia.filas.length) + 2;
  const cab = (r, c, t) => { const cel = ws.getRow(r).getCell(c); cel.value = t; cel.fill = relleno(C.marino); cel.font = { bold: true, color: { argb: C.blanco } }; cel.border = borde; cel.alignment = { horizontal: "center" }; };
  cab(base, 9, "VALOR"); cab(base, 10, "CONTADOR");
  const cont = v.cont;
  [[cont.completas, "VUELOS CON POSICIONES COMPLETAS"], [cont.unaPos, "VUELOS CON UNA SOLA POSICIÓN"], [cont.noAparecen, "VUELOS QUE NO APARECEN EN EL SORTEO"],
   [cont.horasTurno, "HORAS EN TURNO"], [cont.horasAsig, "HORAS ASIGNADAS"], [cont.fijos, "PUESTOS FIJOS (PERCNOTAS Y CARGA)"]].forEach(([val_, lab], i) => {
    const row = ws.getRow(base + 1 + i);
    row.getCell(9).value = val_; row.getCell(10).value = lab;
    row.getCell(9).font = { bold: true }; row.getCell(10).font = { bold: true, color: { argb: C.marino } };
    row.getCell(9).alignment = { horizontal: "center" };
    row.getCell(9).border = borde; row.getCell(10).border = borde;
  });
  const ba = base + 8;
  cab(ba, 9, "N°");
  ws.mergeCells(ba, 10, ba, 14);
  cab(ba, 10, `ALERTAS Y COMENTARIOS: ${v.alertas.length ? v.alertas.length : "✔ SIN ALERTAS"}`);
  ws.getRow(ba).getCell(10).alignment = { horizontal: "left" };
  v.alertas.forEach((a, i) => {
    const r = ba + 1 + i;
    ws.mergeCells(r, 10, r, 14);
    const row = ws.getRow(r);
    row.getCell(9).value = i + 1; row.getCell(10).value = a;
    row.getCell(9).font = { bold: true, color: { argb: C.rojo } }; row.getCell(10).font = { color: { argb: C.rojo } };
    row.getCell(9).alignment = { horizontal: "center" };
    for (let c = 9; c <= 14; c++) row.getCell(c).border = borde;
  });
}
// Resumen en palabras de lo que dice el sorteo de un día: qué está bien y qué hay que revisar.
function resumenDia(d, v = val(d)) {
  const vs = vuelosDia(d), c = v.cont, info = id => v.infoV[id];
  const [y, m] = APP.rec.mes.split("-").map(Number);
  const fecha = new Date(Date.UTC(y, m - 1, +d)).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const faltan = vs.filter(x => info(x.id).total && info(x.id).faltan);
  const noEstan = vs.filter(x => !info(x.id).total);
  const fuera = vs.filter(x => info(x.id).total && (info(x.id).fueraTurno || info(x.id).fueraHor));
  const pend = {};
  for (const p of v.pendientes) (pend[p.fid] ||= []).push(p);
  const nPend = v.pendientes.length;
  const ok = !v.alertas.length && !nPend;
  const secciones = [];
  const pct = c.horasTurno ? Math.round(100 * c.horasAsig / c.horasTurno) : 0;
  secciones.push(["", [
    `${vs.length} vuelos en el manning: ${c.completas} con las posiciones completas${faltan.length ? `, ${faltan.length} con posiciones faltantes` : ""}${noEstan.length ? `, ${noEstan.length} que no aparecen en el sorteo` : ""}.`,
    `Turnos que empiezan este día: ${c.turnosVuelo} de vuelo, ${c.turnosCarga} de carga y ${c.turnosPerc} de percnota. Horas en turno: ${c.horasTurno.toFixed(2)}; horas asignadas a vuelos: ${c.horasAsig.toFixed(2)} (${pct}%).`,
    ...(excluidosDia(d).length ? [`${excluidosDia(d).length} vuelo(s) excluidos por las reglas de ${APP.rec.base}: no se validan.`] : []),
  ], false]);
  if (ok) secciones.push(["", ["Todo en orden: cada vuelo tiene sus posiciones completas, dentro de su horario y del turno de la persona, y no quedan posiciones por ubicar."], false]);
  if (faltan.length) secciones.push(["Vuelos con posiciones faltantes", faltan.map(x => { const i = info(x.id); return `${x.codigo} (ETD ${x.etdTxt}): faltan personas desde las ${SC.hhmm(i.primFalta * 15)}; cubierto ${i.cob} de ${i.reqMax}.`; }), true]);
  if (noEstan.length) secciones.push([`Vuelos que no aparecen en el sorteo (${noEstan.length})`, noEstan.slice().sort((a, b) => a.etd - b.etd).map(x => { const ps = pend[x.id] || [];
    return `${x.codigo} (ETD ${x.etdTxt}): necesita ${info(x.id).reqMax} persona(s) y no tiene ninguna${ps.length ? `; ${ps.length} posición(es) por ubicar desde las ${SC.hhmm(Math.min(...ps.map(p => p.ini)) * 15)}` : ""}.`; }), true]);
  // posiciones por ubicar de vuelos que sí están en el sorteo (los que no aparecen ya se listan arriba)
  const parciales = Object.entries(pend).filter(([fid]) => !noEstan.some(x => x.id === fid));
  if (parciales.length) secciones.push([`Posiciones sin asignar de vuelos que ya están en el sorteo (${parciales.reduce((n, [, ps]) => n + ps.length, 0)})`, parciales.map(([fid, ps]) => {
    const x = vs.find(z => z.id === fid), g = {};
    ps.forEach(p => { const k = `${SC.hhmm(p.ini * 15)}–${SC.hhmm(p.fin * 15 + 15)}`; g[k] = (g[k] || 0) + 1; });
    return `${x ? x.codigo : fid}: ${ps.length} posición(es) por ubicar (${Object.entries(g).map(([k, n]) => n > 1 ? `${n} × ${k}` : k).join(", ")}).`; }), true]);
  if (fuera.length) secciones.push(["Posiciones fuera de turno o de horario", fuera.map(x => { const i = info(x.id);
    return `${x.codigo} (ETD ${x.etdTxt}): ${[i.fueraTurno ? `${i.fueraTurno} franja(s) fuera del turno de la persona` : "", i.fueraHor ? `asignado fuera de su horario desde las ${SC.hhmm(i.primFueraHor * 15)}` : ""].filter(Boolean).join("; ")}.`; }), true]);
  if (v.alertasFila.length) secciones.push(["Turnos con observaciones", v.alertasFila.slice(), true]);
  const nRev = faltan.length + noEstan.length + (nPend ? 1 : 0) + fuera.length + v.alertasFila.length;
  return { ok, fecha, titulo: `RESUMEN DEL DÍA · ${fecha.toUpperCase()} · ${ok ? "TODO EN ORDEN" : `REVISAR (${nRev} punto${nRev === 1 ? "" : "s"})`}`, secciones,
    corto: ok ? "OK" : [faltan.length ? `${faltan.length} vuelo(s) con faltantes` : "", noEstan.length ? `${noEstan.length} sin sorteo` : "", nPend ? `${nPend} posiciones sin asignar` : "",
      fuera.length ? `${fuera.length} fuera de turno/horario` : "", v.alertasFila.length ? `${v.alertasFila.length} observación(es) de turnos` : ""].filter(Boolean).join(" · ") };
}
// Escribe en la hoja el RESUMEN DEL DÍA (texto de resumenDia) dos filas debajo del sorteo.
function escribirResumenDia(ws, d, v, fila, hastaCol) {
  const R = resumenDia(d, v);
  const linea = (texto, estilo) => {
    ws.mergeCells(fila, 1, fila, hastaCol);
    const cel = ws.getRow(fila).getCell(1);
    cel.value = texto; Object.assign(cel, estilo || {});
    cel.alignment = { horizontal: "left", vertical: "middle", wrapText: false };
    fila++;
  };
  linea(R.titulo, { fill: relleno(R.ok ? "FF2E7D4F" : C.rojo), font: { bold: true, size: 12, color: { argb: C.blanco } } });
  for (const [t, ls, malo] of R.secciones) {
    if (t) linea(t, { font: { bold: true, color: { argb: malo ? C.rojo : C.marino } } });
    for (const l of ls) linea(`  • ${l}`, { font: { color: { argb: malo ? C.rojo : "FF222222" } } });
  }
}
// Hoja RESUMEN del libro: un renglón por día con contadores y ESTADO DEL DÍA.
function hojaResumen(wb, dias) {
  const ws = wb.addWorksheet("RESUMEN");
  const enc = ["DÍA", "VUELOS", "POSICIONES COMPLETAS", "UNA SOLA POSICIÓN", "NO APARECEN", "PIEZAS SIN ASIGNAR", "HORAS EN TURNO", "HORAS ASIGNADAS", "TURNOS DE VUELO", "TURNOS DE CARGA", "TURNOS DE PERCNOTA", "ALERTAS", "ESTADO DEL DÍA"];
  enc.forEach((t, i) => {
    const cel = ws.getRow(1).getCell(i + 1); cel.value = t; cel.fill = relleno(C.marino);
    cel.font = { bold: true, color: { argb: C.blanco } }; cel.border = borde; cel.alignment = { horizontal: "center", wrapText: true };
    ws.getColumn(i + 1).width = i ? 14 : 10;
  });
  ws.getRow(1).height = 32;
  dias.forEach((d, i) => {
    const v = val(d), c = v.cont, row = ws.getRow(2 + i);
    [+d, c.vuelos, c.completas, c.unaPos, c.noAparecen, c.piezasPendientes, c.horasTurno, c.horasAsig, c.turnosVuelo, c.turnosCarga, c.turnosPerc, v.alertas.length]
      .forEach((x, j) => { const cel = row.getCell(j + 1); cel.value = x; cel.border = borde; cel.alignment = { horizontal: "center" }; });
    if (v.alertas.length) row.getCell(12).font = { bold: true, color: { argb: C.rojo } };
    const est = row.getCell(13), R = resumenDia(d, v);
    est.value = R.ok ? "✔ Todo en orden" : "Revisar: " + R.corto; est.border = borde;
    est.font = { bold: !R.ok, color: { argb: R.ok ? "FF2E7D4F" : C.rojo } };
  });
  ws.getColumn(13).width = 70;
}
// Exporta el día abierto o el mes completo de la proyección a Excel (carpeta de trabajo o descarga).
async function exportar(todos) {
  if (!APP.rec) return;
  const lista = Array.isArray(todos) ? todos : null;                 // exportarDias pasa la lista de días elegidos
  if (lista && lista.length === diasDelMes().length) todos = true;
  const dias = lista && todos !== true ? lista : todos ? diasDelMes() : (/^\d+$/.test(APP.dia) ? [APP.dia] : null);
  if (!dias) { toast("Abre un día para exportarlo, o exporta el mes completo."); return; }
  toast("Generando el Excel…");
  await new Promise(r => setTimeout(r, 30));
  const buf = await libroSorteo(dias, todos === true || dias.length > 1);
  const tipo = APP.ver ? "HISTORIAL" : "PROYECCION";
  const sufijo = todos === true ? "" : dias.length === 1 ? "_dia" + dias[0] : `_dias${dias[0]}-${dias[dias.length - 1]}_${dias.length}d`;
  const nombre = `SORTEO_${APP.rec.base}_${APP.rec.mes}${sufijo}_${tipo}.xlsx`;
  return entregar(buf, nombre, APP.rec.base, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
// Exporta solo los días que elijas (casillas, todos/ninguno o un rango). El RESUMEN incluye solo esos días.
async function exportarDias() {
  if (!APP.rec) return;
  const ds = diasDelMes(), [y, m] = APP.rec.mes.split("-").map(Number);
  const marcados = new Set(APP.diasExp && APP.diasExp.mes === APP.rec.clave ? APP.diasExp.dias : ds);
  const casillas = ds.map(d => { const w = new Date(Date.UTC(y, m - 1, +d)).getUTCDay();
    return `<label class="dia-exp"><input type="checkbox" data-dexp="${d}" ${marcados.has(d) ? "checked" : ""}> ${DSEM[w]} ${+d}</label>`; }).join("");
  const r = dialogo("Exportar días", `<p class="sub">Marca los días que quieres en el Excel. El resumen solo incluye esos días.</p>
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:8px 0">
      <button type="button" class="btn claro" id="dxTodos">Todos</button><button type="button" class="btn claro" id="dxNinguno">Ninguno</button>
      <span style="margin-left:8px">Del <input id="dxDesde" type="number" min="1" max="${ds.length}" style="width:52px"> al <input id="dxHasta" type="number" min="1" max="${ds.length}" style="width:52px"></span>
      <button type="button" class="btn claro" id="dxRango">Marcar solo ese rango</button></div>
    <div class="dias-exp">${casillas}</div>`, [{ t: "Cancelar" }, { t: "Exportar", prim: true }]);
  const cb = () => [...document.querySelectorAll("[data-dexp]")];
  $("#dxTodos").onclick = () => cb().forEach(x => { x.checked = true; });
  $("#dxNinguno").onclick = () => cb().forEach(x => { x.checked = false; });
  $("#dxRango").onclick = () => { const a = +$("#dxDesde").value, b = +$("#dxHasta").value || a; if (!a) return;
    cb().forEach(x => { const n = +x.dataset.dexp; x.checked = n >= Math.min(a, b) && n <= Math.max(a, b); }); };
  const res = await r;
  const elegidos = cb().filter(x => x.checked).map(x => x.dataset.dexp);
  if (res !== 1) return;
  if (!elegidos.length) { toast("No marcaste ningún día."); return; }
  APP.diasExp = { mes: APP.rec.clave, dias: elegidos };
  return exportar(elegidos);
}
// Libro ExcelJS con la hoja RESUMEN y una hoja por cada día pedido.
async function libroSorteo(dias, conResumen) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Validador de sorteos";
  if (conResumen) hojaResumen(wb, dias);
  const colores = coloresTurnos(dias);
  for (const d of dias) hojaDia(wb, d, colores);
  return wb.xlsx.writeBuffer();
}
// guarda en la carpeta de trabajo (BASE/archivo) o, si no hay carpeta, descarga
async function entregar(datos, nombre, sub, tipo, silencio) {
  if (await escribirEnCarpeta(sub, nombre, datos)) { if (!silencio) toast(`Guardado en ${CARPETA.h.name}/${sub}/${nombre}`); return "carpeta"; }
  descargar(datos, nombre, tipo);
  return "descarga";
}
// Exporta el mes de varias bases a la vez: un libro por base.
async function exportarBases() {
  if (!APP.rec) return;
  await refrescarClaves();
  const mes = APP.rec.mes;
  const claves = [...new Set([...(APP.claves || []), APP.rec.clave])].filter(k => k.endsWith("|" + mes)).sort();
  const html = `<p>Se genera un Excel aparte por base con el mes completo de ${esc(nombreMes(mes))} (resumen + una hoja por día), sin fórmulas.</p>
    <div id="expLista" style="border:1px solid var(--linea);border-radius:4px;padding:6px 8px;max-height:260px;overflow:auto">${claves.map(k =>
      `<label class="fila-f" style="padding:2px 0"><input type="checkbox" value="${esc(k)}" checked> <b>${esc(k.split("|")[0])}</b></label>`).join("")}</div>
    <p class="nota">${CARPETA.ok ? `Se guardan en la carpeta <b>${esc(CARPETA.h.name)}</b>, una subcarpeta por base.` : "Se descargan uno por uno; el navegador puede pedirte permiso para descargar varios archivos. Con una carpeta de trabajo se guardan directo, una subcarpeta por base."}</p>`;
  if (await dialogo("Exportar el mes de varias bases", html, [{ t: "Cancelar" }, { t: "Exportar", prim: true }]) !== 1) return;
  const elegidas = [...$("#expLista").querySelectorAll("input:checked")].map(c => c.value);
  if (!elegidas.length) { toast("No marcaste ninguna base."); return; }
  clearTimeout(tGuardar); await guardar(true);
  const actual = APP.rec, estado = { dia: APP.dia, ver: APP.ver, comparar: APP.comparar, estReglas: APP.estReglas };
  const hechos = [];
  try {
    for (const k of elegidas) {
      const rec = k === actual.clave ? actual : await DB.get(k);
      if (!rec) continue;
      toast(`Generando ${rec.base}…`);
      prepararRegistro(rec); cacheVal = {};
      const como = await exportar(true);
      hechos.push(rec.base);
      if (como === "descarga") await new Promise(r => setTimeout(r, 400));   // los navegadores bloquean descargas muy seguidas
      if (k !== actual.clave) await DB.put(rec);
    }
  } finally {
    APP.rec = actual; Object.assign(APP, estado); cacheVal = {};
    render();
  }
  toast(`Exportadas ${hechos.length} base(s): ${hechos.join(", ")}.`);
}

/* ======================= CARPETA DE TRABAJO (OneDrive) ======================= */
const CARPETA = { h: null, ok: false };
// Al arrancar, recupera la carpeta de trabajo guardada y su permiso (si no hay permiso, lo pide al primer clic).
async function cargarCarpeta() {
  try {
    const r = await DB.get("__carpeta__");
    if (r && r.h) { CARPETA.h = r.h; CARPETA.ok = (await r.h.queryPermission({ mode: "readwrite" })) === "granted"; }
  } catch (e) { CARPETA.ok = false; }
  pintarCarpeta();
  // el navegador solo deja pedir el permiso tras un clic: se pide con el primero que hagas en la página
  if (CARPETA.h && !CARPETA.ok) {
    const f = ev => {
      document.removeEventListener("pointerdown", f, true);
      if (!CARPETA.ok && !(ev.target.closest && ev.target.closest("#bCarpeta"))) pedirPermiso();
    };
    document.addEventListener("pointerdown", f, true);
  }
}
// Pinta el botón de la carpeta: conectada, sin permiso (rojo) o con un archivo ocupado.
function pintarCarpeta() {
  const b = $("#bCarpeta");
  if (!CARPETA.h) { b.classList.add("oculto"); return; }
  b.classList.remove("oculto");
  b.textContent = !CARPETA.ok ? `⚠ Carpeta ${CARPETA.h.name} sin conectar: clic aquí` : CARPETA.ocupado ? `✓ ${CARPETA.h.name} · un archivo ocupado` : `✓ Guardando en ${CARPETA.h.name}`;
  b.classList.toggle("prim", !CARPETA.ok);
  b.classList.toggle("alerta-carpeta", !CARPETA.ok);
  b.title = CARPETA.ok
    ? [CARPETA.ocupado ? `⚠ ${CARPETA.ocupado.nombre} estaba ocupado a las ${CARPETA.ocupado.hora} (abierto en Excel o sincronizando). Se reintenta solo.` : "", CARPETA.ultimoJson, CARPETA.ultimo, "Se guardan solos: el respaldo cada 15 s y los Excel del sorteo y la programación 30 s después del último cambio. Clic para cambiar la carpeta."].filter(Boolean).join("\n")
    : "El navegador pide confirmar el permiso de la carpeta al abrir el archivo. Haz clic (aquí o en cualquier parte) y acepta; si te ofrece \"Permitir en cada visita\", escógelo para no volver a confirmarlo.";
}
// Pide al navegador el permiso de escritura de la carpeta (necesita un clic del usuario).
async function pedirPermiso() {
  try { CARPETA.ok = (await CARPETA.h.requestPermission({ mode: "readwrite" })) === "granted"; } catch (e) { CARPETA.ok = false; }
  pintarCarpeta();
  if (CARPETA.ok) { toast("Carpeta reconectada: se guarda sola otra vez."); if (APP.rec) { respaldoCarpeta(APP.rec, true); autoExcel(APP.rec); } guardarReglas(); }
}
// Deja escoger la carpeta de trabajo (o desconectarla) y empieza a guardar ahí respaldo, Excel y configuración.
async function elegirCarpeta() {
  if (!window.showDirectoryPicker) {
    await dialogo("Carpeta de trabajo", "<p>Este navegador no deja escoger una carpeta. Abre el archivo con Chrome o Edge.</p><p class=\"nota\">Mientras tanto, los Excel se descargan y puedes usar Archivo → Descargar respaldo.</p>", [{ t: "Entendido", prim: true }]);
    return;
  }
  const html = `<p>Escoge una carpeta, por ejemplo una de OneDrive. El validador guarda ahí, en una subcarpeta por base:</p>
    <ul style="margin:6px 0 10px 18px;padding:0"><li>los Excel que exportes (proyección o historial),</li><li>un respaldo automático <b>RESPALDO_SORTEO_BASE_MES.json</b> cada vez que cambias algo (como mucho cada 15 segundos).</li></ul>
    <p class="nota">Con ese respaldo puedes seguir en otro equipo: Archivo → Cargar respaldo. Cada vez que abras el archivo, el navegador te pide confirmar el permiso con un clic en "Reconectar carpeta".</p>
    ${CARPETA.h ? `<p>Carpeta actual: <b>${esc(CARPETA.h.name)}</b></p>` : ""}`;
  const bot = [{ t: "Cancelar" }, ...(CARPETA.h ? [{ t: "Dejar de usar la carpeta" }] : []), { t: "Escoger carpeta", prim: true }];
  const r = await dialogo("Carpeta de trabajo", html, bot);
  if (r <= 0) return;
  if (CARPETA.h && r === 1) { CARPETA.h = null; CARPETA.ok = false; await DB.borrar("__carpeta__").catch(() => {}); pintarCarpeta(); toast("Los Excel se volverán a descargar."); return; }
  try {
    const h = await window.showDirectoryPicker({ id: "sorteos", mode: "readwrite" });
    CARPETA.h = h; CARPETA.ok = true;
    await DB.put({ clave: "__carpeta__", h });
  } catch (e) { if (e.name !== "AbortError") toast("No se pudo usar esa carpeta."); return; }
  pintarCarpeta();
  if (APP.rec) { respaldoCarpeta(APP.rec, true); autoExcel(APP.rec); }
  guardarReglas();
  toast(`Carpeta de trabajo: ${CARPETA.h.name}. Desde ahora se guarda sola.`);
}
// Escribe un archivo en la carpeta de trabajo. Si falla, distingue: sin permiso o carpeta movida -> desconecta;
// archivo ocupado (abierto en Excel, OneDrive) -> sigue conectada, avisa y se reintenta. Devuelve true si escribió.
async function escribirEnCarpeta(sub, nombre, datos) {
  if (!CARPETA.h || !CARPETA.ok) return false;
  let w = null;
  try {
    const dir = sub ? await CARPETA.h.getDirectoryHandle(sub, { create: true }) : CARPETA.h;
    const fh = await dir.getFileHandle(nombre, { create: true });
    w = await fh.createWritable(); await w.write(datos); await w.close();
    if (CARPETA.ocupado && CARPETA.ocupado.nombre === nombre) { CARPETA.ocupado = null; pintarCarpeta(); }
    return true;
  } catch (e) {
    console.error(e);
    if (w) try { await w.abort(); } catch (e2) {}
    // ¿se perdió el permiso o la carpeta, o solo ese archivo está ocupado (abierto en Excel, OneDrive sincronizando)?
    let perm = "denied";
    try { perm = await CARPETA.h.queryPermission({ mode: "readwrite" }); } catch (e2) {}
    if (perm === "granted" && e.name === "NotFoundError") {
      try { for await (const _ of CARPETA.h.keys()) break; } catch (e3) { perm = "perdida"; }
    }
    if (perm !== "granted") {
      CARPETA.ok = false; pintarCarpeta();
      toast(perm === "perdida" ? "La carpeta de trabajo ya no está donde estaba (¿la movieron o borraron?). Escógela de nuevo." : "El navegador quitó el permiso de la carpeta. Haz clic en el botón rojo para reconectarla.");
      return false;
    }
    const hora = new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
    const yaAvisado = CARPETA.ocupado && CARPETA.ocupado.nombre === nombre && Date.now() - CARPETA.ocupado.t < 5 * 60000;
    CARPETA.ocupado = { nombre, hora, t: yaAvisado ? CARPETA.ocupado.t : Date.now() };
    pintarCarpeta();
    if (!yaAvisado) toast(`No pude actualizar ${nombre}: está abierto en Excel o lo está sincronizando OneDrive. Ciérralo; lo intento de nuevo en un minuto. La carpeta sigue conectada.`);
    return false;
  }
}
const tResp = {}, ultResp = {}, tExcel = {};
// cada vez que hay cambios, a los 30 s se rehacen en la carpeta el Excel del sorteo del mes y el de la programación
function autoExcel(rec) {
  if (!CARPETA.ok || !rec) return;
  clearTimeout(tExcel[rec.clave]);
  tExcel[rec.clave] = setTimeout(async () => {
    if (APP.rec !== rec || APP.ver) return;
    try {
      const hora = () => new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
      const ok1 = await escribirEnCarpeta(rec.base, `SORTEO_${rec.base}_${rec.mes}_PROYECCION.xlsx`, await libroSorteo(diasDelMes(), true));
      let ok2 = true;
      if (rec.prog && personas(rec.base).length) ok2 = await escribirEnCarpeta(rec.base, `PROG_${rec.base}_${rec.mes}.xlsx`, await libroProg());
      if (ok1 && ok2) { CARPETA.ultimo = `Excel guardados en ${CARPETA.h.name}/${rec.base} a las ${hora()}`; pintarCarpeta(); }
      else if (CARPETA.ok) setTimeout(() => autoExcel(rec), 30000);   // archivo ocupado: otro intento en ~1 min
    } catch (e) { console.error(e); }
  }, 30000);
}
// Escribe el respaldo JSON de la proyección en la carpeta, como mucho cada 15 s (ya = sin esperar).
function respaldoCarpeta(rec, ya) {
  if (!CARPETA.ok || !rec) return;
  clearTimeout(tResp[rec.clave]);
  const espera = ya ? 0 : Math.max(0, 15000 - (Date.now() - (ultResp[rec.clave] || 0)));
  tResp[rec.clave] = setTimeout(async () => {
    ultResp[rec.clave] = Date.now();
    if (await escribirEnCarpeta(rec.base, `RESPALDO_SORTEO_${rec.base}_${rec.mes}.json`, JSON.stringify(rec)))
      { CARPETA.ultimoJson = `Respaldo en ${CARPETA.h.name}/${rec.base} a las ${new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}`; pintarCarpeta(); }
    else if (CARPETA.ok) { ultResp[rec.clave] = Date.now() + 45000; respaldoCarpeta(rec); }   // ocupado: otro intento en ~1 min
  }, espera);
}

/* ===================== IMPORTAR UN SORTEO DESDE EXCEL ===================== */
async function importarSorteo(file) {
  if (!APP.rec) { toast("Primero carga el manning del mes."); return; }
  let wb;
  try { wb = await leerLibro(file); } catch (e) { toast("No pude abrir el archivo."); return; }
  const encontrados = {};
  for (const ws of wb.worksheets) {
    const nombre = ws.name.trim();
    if (!/^\d{1,2}$/.test(nombre)) continue;
    const d = nombre.padStart(2, "0");
    if (!APP.rec.vuelos[d]) continue;
    // ubicar la columna HORARIOS en la fila 1
    let hc = null;
    ws.getRow(1).eachCell((cel, c) => { if (SC.up(SC.valorCelda(cel.value)) === "HORARIOS") hc = c; });
    if (!hc) continue;
    const filas = [];
    let vacias = 0;
    for (let r = 2; r <= ws.rowCount && vacias < 2; r++) {
      const row = ws.getRow(r);
      const txt = c => SC.norm(SC.valorCelda(row.getCell(c).value));
      const consec = txt(hc - 2), estado = txt(hc - 1);
      let horario = row.getCell(hc).value;
      horario = horario instanceof Date || typeof horario === "number" ? SC.hhmm(SC.aMinutos(horario)) : txt(hc);
      const texto = {};
      for (let s = 0; s < NF; s++) { const t = txt(hc + 1 + s); if (t) texto[s] = t; }
      if (!consec && !estado && !horario && !Object.keys(texto).length) { vacias++; continue; }
      vacias = 0;
      filas.push(Object.assign(filaVacia(), { marca: SC.up(consec) === "ANTERIOR" ? "ANTERIOR" : "", estado, horario, texto }));
    }
    while (filas.length < cfg().filasPorDia) filas.push(filaVacia());
    encontrados[d] = filas;
  }
  const dias = Object.keys(encontrados).sort();
  if (!dias.length) { toast("El archivo no tiene hojas de día (01, 02…) con la columna HORARIOS."); return; }
  const r = await dialogo("Importar sorteo",
    `<p>Se encontraron ${dias.length} día(s) en <b>${esc(file.name)}</b>: ${dias.map(d => +d).join(", ")}.</p>
     <p class="nota">Se reemplaza el contenido de esos días en la proyección. Los códigos que coincidan con una posición completa de un vuelo se convierten en piezas; el resto queda como texto. Si quieres conservar la versión actual, guarda antes una copia en el historial.</p>`,
    [{ t: "Cancelar" }, { t: "Importar", prim: true }]);
  if (r !== 1) return;
  let piezasConv = 0;
  let copiasFijos = 0;
  for (const d of dias) {
    const usados = {};
    for (const f of encontrados[d]) {
      const x = fijoDeFilaImportada(f, d); if (!x) continue;
      const n = usados[x.id] = (usados[x.id] ?? -1) + 1;
      if (n >= x.cantidad) continue;
      const et = (SC.up(x.etiqueta) || x.tipo).replace(/\s+/g, "");
      for (const [sk, t] of Object.entries(f.texto)) if (SC.up(t).replace(/\s+/g, "") === et) delete f.texto[sk];   // la etiqueta se vuelve a pintar sola
      f.fijo = { clave: `${x.id}#${n}`, id: x.id, tipo: x.tipo, etiqueta: SC.up(x.etiqueta) || x.tipo, cubre: SC.up(x.cubre || "") };
      if (SC.up(f.horario).replace(/\s+/g, "") !== horarioFijo(x).replace(/\s+/g, "")) f.fijo.horarioDia = f.horario;
      copiasFijos++;
    }
    APP.rec.dias[d] = { filas: encontrados[d] };
    piezasConv += SC.convertirTextoEnPiezas(vuelosDia(d), APP.rec.dias[d]);
  }
  aplicarFijos();
  for (const d of diasDelMes()) sincronizarAnterior(d);
  APP.undo = [];
  guardar(true); render();
  toast(`Importados ${dias.length} día(s); ${piezasConv} posiciones reconocidas como piezas${copiasFijos ? `; ${copiasFijos} filas reconocidas como puestos fijos` : ""}.`);
}

/* ============================== HISTORIAL ============================== */
async function congelar() {
  if (!APP.rec) return;
  const r = await dialogo("Guardar copia en el historial",
    `<p>Se guarda una foto de la proyección tal como está ahora. Esa copia no cambia aunque después modifiques la proyección, y sirve para comparar.</p>
     <label for="notaH">Nota (opcional)</label><input type="text" id="notaH" placeholder="Ej. versión enviada al Drive el lunes">`,
    [{ t: "Cancelar" }, { t: "Guardar copia", prim: true }]);
  if (r !== 1) return;
  APP.rec.hist.push({ id: uid(), fecha: new Date().toISOString(), nota: SC.norm(document.getElementById("notaH").value), dias: clon(APP.rec.dias) });
  await guardar(true);
  toast("Copia guardada en el historial.");
}
// Lista las copias del historial para verlas, compararlas con la proyección o eliminarlas.
async function verHistorial() {
  if (!APP.rec) return;
  const h = [...APP.rec.hist].reverse();
  const html = h.length ? `<ul class="lista-h">${h.map(x => `<li><span><b>${esc(x.nota || "Sin nota")}</b><br><small>${esc(fechaHora(x.fecha))}</small></span>
      <span><button type="button" class="btn claro" data-ver="${x.id}">Ver</button> <button type="button" class="btn claro" data-cmp="${x.id}">Comparar</button>
      <button type="button" class="btn claro" data-del="${x.id}">Eliminar</button></span></li>`).join("")}</ul>`
    : `<p>Todavía no hay copias. Usa "Guardar copia en el historial" cuando subas la proyección al Drive.</p>`;
  const p = dialogo("Historial", html, [{ t: "Cerrar" }]);
  $("#dlgCuerpo").onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    const id = b.dataset.ver || b.dataset.cmp || b.dataset.del;
    const x = APP.rec.hist.find(y => y.id === id);
    if (b.dataset.ver) { APP.ver = x; $("#dlg").close(); APP.dia = "RES"; render(); }
    if (b.dataset.cmp) { APP.comparar = x; APP.ver = null; $("#dlg").close(); APP.dia = "RES"; render(); }
    if (b.dataset.del) { APP.rec.hist = APP.rec.hist.filter(y => y.id !== id); await guardar(true); $("#dlg").close(); verHistorial(); }
  };
  await p;
}

/* ============================ CONFIGURACIÓN ============================ */
async function configurar() {
  if (!APP.rec) return;
  const c = cfg();
  const pref = Object.entries(c.prefijos).map(([k, v]) => `${k}=${v}`).join("\n");
  const html = `
    <label><input type="checkbox" id="cfSalida" ${c.pintarSalida ? "checked" : ""}> Pintar también la franja de la hora de salida del turno</label>
    <p class="nota">Con esta opción, "01:00 A 12:00" pinta hasta la franja de las 12:00.</p>
    <label><input type="checkbox" id="cfTol" ${c.tolerancia ? "checked" : ""}> Tolerancia en los extremos de cada vuelo</label>
    <p class="nota">En la primera y la última franja de la ventana se acepta 1 persona menos, y una asignación 1 franja antes o después no cuenta como fuera de horario.</p>
    <label for="cfHoras">Horas de turno desde las que sale la alerta de horas extras</label><input type="number" id="cfHoras" min="1" max="24" value="${c.horasAlerta}">
    <label for="cfEst">Estados que van en lugar de un horario (separados por coma)</label><input type="text" id="cfEst" value="${esc(c.estados.join(", "))}">
    <label><input type="checkbox" id="cfVal" ${c.exportarValidacion ? "checked" : ""}> Incluir la validación en el Excel exportado</label>
    <p class="nota">Apagado (recomendado): el Excel sale con el formato del archivo de sorteo (I CONCECUTIVO, K HORARIOS, franjas de L a DC), sin columnas de posiciones ni validación. Encendido: agrega posiciones, validación, contadores y alertas, y corre el sorteo 3 columnas.</p>
    <label for="cfFilas" title="Cada día puede tener más o menos con + Agregar fila y × en cada fila">Filas de turno por día</label><input type="number" id="cfFilas" min="5" max="200" value="${c.filasPorDia}">
    <label for="cfPref">Prefijo del código de vuelo por proyecto (uno por línea, PROYECTO=PREFIJO)</label><textarea id="cfPref">${esc(pref)}</textarea>
    <p class="nota">Se usa cuando el manning trae solo el número (247 → CM-247). Si el manning trae el código con letras (LA4460), se usa ese.</p>
    <p class="nota">Los colores del Excel exportado se escogen en <b>Reglas → Colores del Excel</b>.</p>`;
  const r = await dialogo("Configuración de " + APP.rec.base, html, [{ t: "Cancelar" }, { t: "Guardar", prim: true }]);
  if (r !== 1) return;
  c.pintarSalida = $("#cfSalida").checked;
  c.tolerancia = $("#cfTol").checked;
  c.exportarValidacion = $("#cfVal").checked;
  c.horasAlerta = Math.max(1, +$("#cfHoras").value || 12);
  c.estados = $("#cfEst").value.split(",").map(SC.up).filter(Boolean);
  c.filasPorDia = Math.max(5, +$("#cfFilas").value || 30);
  const np = {};
  $("#cfPref").value.split("\n").forEach(l => { const [k, v] = l.split("="); if (SC.norm(k) && SC.norm(v)) np[SC.up(k)] = SC.up(v); });
  c.prefijos = np;
  SC.recodificar(APP.rec.vuelos, c);
  for (const d of diasDelMes()) { sincronizarAnterior(d); if (APP.rec.dias[d]) ordenarDia(APP.rec.dias[d]); }
  guardar(true); render();
}

/* ============================== RESPALDO ============================== */
function respaldo() {
  if (!APP.rec) return;
  descargar(JSON.stringify(APP.rec), `RESPALDO_SORTEO_${APP.rec.base}_${APP.rec.mes}.json`, "application/json");
}
// Carga un respaldo .json de proyección (reemplaza la del mismo mes y base después de confirmar).
async function restaurar(file) {
  let rec;
  try { rec = JSON.parse(await file.text()); } catch (e) { toast("El respaldo no es un archivo válido."); return; }
  if (!rec.clave || !rec.vuelos) { toast("El archivo no es un respaldo del validador."); return; }
  const previo = await DB.get(rec.clave);
  if (previo) {
    const r = await dialogo("Restaurar respaldo", `<p>Ya hay una proyección de <b>${esc(rec.clave.replace("|", " · "))}</b> en este equipo (actualizada ${esc(fechaHora(previo.actualizado))}). El respaldo la reemplaza.</p>`,
      [{ t: "Cancelar" }, { t: "Reemplazar", prim: true }]);
    if (r !== 1) return;
  }
  await DB.put(rec);
  abrirRegistro(rec);
  toast("Respaldo restaurado.");
}

/* ============================== MENÚS ============================== */
function menus() {
  const pares = [["#bArchivo", "#mArchivo"], ["#bHist", "#mHist"], ["#bExportar", "#mExportar"]];
  for (const [b, m] of pares) {
    $(b).onclick = e => {
      e.stopPropagation();
      const abierto = $(m).classList.contains("abierto");
      document.querySelectorAll(".menu-pop").forEach(x => x.classList.remove("abierto"));
      if (!abierto) $(m).classList.add("abierto");
    };
  }
  document.addEventListener("click", () => document.querySelectorAll(".menu-pop").forEach(x => x.classList.remove("abierto")));
  document.querySelectorAll(".menu-pop").forEach(m => m.onclick = e => {
    const acc = e.target.dataset.acc; if (!acc) return;
    m.classList.remove("abierto");
    const sinRec = () => { if (!APP.rec) { toast("Primero carga un manning."); return true; } return false; };
    ({
      cargar: () => $("#fManning").click(),
      importar: () => !sinRec() && $("#fImportar").click(),
      respaldo: () => !sinRec() && respaldo(),
      restaurar: () => $("#fRespaldo").click(),
      config: () => !sinRec() && configurar(),
      colores: () => { if (sinRec()) return; APP.dia = "REG"; render(); setTimeout(() => { const p = $("#panelColores"); if (p) { p.scrollIntoView({ block: "start", behavior: "smooth" }); p.classList.add("destello"); } }, 50); },
      cerrar: async () => { clearTimeout(tGuardar); await guardar(true); APP.rec = null; APP.ver = null; render(); },
      congelar: () => !sinRec() && congelar(),
      verHist: () => !sinRec() && verHistorial(),
      expDia: () => !sinRec() && exportar(false),
      expMes: () => !sinRec() && exportar(true),
      expDias: () => !sinRec() && exportarDias(),
      expBases: () => !sinRec() && exportarBases(),
      armar: () => !sinRec() && armarMes(),
      carpeta: () => elegirCarpeta(),
      generar: () => { APP.dia = "GEN"; render(); },
    })[acc]();
  });
  $("#fProg").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) importarProgExcel(f); };
  $("#fGen").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) generarDesdeArchivo(f); };
  $("#fPersonal").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) importarPersonal(f); };
  $("#fManning").onchange = async e => { const fs = [...e.target.files]; e.target.value = ""; if (fs.length) cargarManning(fs); };
  $("#fImportar").onchange = e => { if (e.target.files[0]) importarSorteo(e.target.files[0]); e.target.value = ""; };
  $("#fReglas").onchange = e => { if (e.target.files[0]) importarReglas(e.target.files[0]); e.target.value = ""; };
  $("#fRespaldo").onchange = e => { if (e.target.files[0]) restaurar(e.target.files[0]); e.target.value = ""; };
  $("#bDeshacer").onclick = deshacer;
  $("#bCarpeta").onclick = () => (CARPETA.ok ? elegirCarpeta() : pedirPermiso());
  $("#dias").onclick = e => { const b = e.target.closest("[data-dia]"); if (b) { APP.dia = b.dataset.dia === "INICIO" ? "RES" : b.dataset.dia; APP.sel = null; render(); window.scrollTo(0, 0); } };
}

/*__PROG__*/
/*__GEN__*/
/*__CHARTER__*/
/*__OPT__*/
/*__COMP__*/
/*__AUTO__*/
menus();
$("#main").innerHTML = `<p style="padding:40px;color:var(--suave)">Abriendo lo último que trabajaste…</p>`;
cargarReglas().then(cargarCarpeta).then(cargarCarpetaManning).then(refrescarClaves).then(abrirUltimo);
// al cerrar o cambiar de pestaña, guardar lo pendiente sin esperar los 700 ms
const guardarYa = () => { if (APP.rec && tGuardar) { clearTimeout(tGuardar); tGuardar = null; guardar(true); } if (APP.rec) respaldoCarpeta(APP.rec, true); };
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") guardarYa(); });
addEventListener("pagehide", guardarYa);
addEventListener("beforeunload", guardarYa);
window.__APP = APP;            // para pruebas
window.__prog = { modeloOptimo, ubicarOptimo, esPercP, validarProg, ubicarPersonas, personas, celda, ponerCelda, infoCelda, columnasProg, tiempos, noCumple, evaluar, requisitos, importarProgExcel, grupoATipos, habilitacionesACursos, importarPersonal, exportarPersonal, codigoBase };
window.__comp = { LECTORES, calcularTransitos, compararNovedad, leerLibro };
window.__acciones = { configurar, grupoATipos, juntarPartidos, tramoDe, modeloAuto, resolverHighs, ubicarVuelosDia, piezasAuto, puedeSeguir, generarDesdeArchivo, unidadesGen, libroManning, cargarManning, importarSorteo, exportar, exportarBases, congelar, abrirRegistro, cambio, diaDe, val, aplicarFijos, CARPETA };
})();
