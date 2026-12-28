/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 2 · Herramientas y estado
   ──────────────────────────────────────────────────────────────────────────
   Utilidades pequeñas ($, esc, clon), la base de datos local (IndexedDB) y APP, el objeto que guarda
   todo lo que está abierto: la proyección (APP.rec), el día, las reglas y la configuración.
   Usa:  SC (capítulo 1).
   Deja: APP, DB, cfg(), aplicarReglas(), vuelosDia(), diaDe().
   ══════════════════════════════════════════════════════════════════════════ */

const NF = SC.NF;
const ANCHO_CUADRITO = 48; // px de cada cuadrito de 15 min en el sorteo (igual a --cw en app.html)
const $ = s => document.querySelector(s);
// Texto que viene de un archivo o de una persona, seguro para ponerlo en la pantalla.
const esc = s =>
  String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clon = o => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 10);
// Ayudantes de formato que usan varios capítulos (informes y Excel).
const fechaDM = iso => `${+iso.slice(8)}/${+iso.slice(5, 7)}`; // "2026-12-05" → "5/12"
const redondear1 = n => Math.round(n * 10) / 10;
const pctSigno = n => `${n > 0 ? "+" : ""}${Math.round(n * 100)} %`; // 0.12 → "+12 %"
const nombreDia = dw => DSEM_L[dw][0] + DSEM_L[dw].slice(1).toLowerCase(); // 1 → "Lunes"
const DIAS_SEM = ["D", "L", "M", "X", "J", "V", "S"];

const COLORES = {
  COPA: "#2b6cb0",
  WINGO: "#7b3fa0",
  JETSMART: "#0f7f7a",
  LATAM: "#c0581b",
  W2F: "#5b6573",
  AVIANCA: "#b3263a",
  ARAJET: "#2f7d4f",
  VIVA: "#3b8a2e",
  EMIRATES: "#8a6d1f",
  GOL: "#c47d12"
};

// Color de la aerolínea (COPA, JETSMART…). Si no tiene uno propio, sale de su nombre: siempre el mismo para ella.
const colorProyecto = p => {
  const k = Object.keys(COLORES).find(x => String(p).replace(/[\s-]/g, "").startsWith(x));
  if (k) return COLORES[k];
  let h = 0;
  for (const ch of String(p)) h = (h * 31 + ch.charCodeAt(0)) % 360;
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
      r.onsuccess = () => {
        this.db = r.result;
        ok(this.db);
      };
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
  get(k) {
    return this.op("readonly", s => s.get(k));
  },
  put(v) {
    return this.op("readwrite", s => s.put(v));
  },
  borrar(k) {
    return this.op("readwrite", s => s.delete(k));
  },
  lista() {
    return this.op("readonly", s => s.getAll()).then(l => l.filter(r => !String(r.clave).startsWith("__")));
  },
  claves() {
    return this.op("readonly", s => s.getAllKeys()).then(l => l.map(String).filter(k => !k.startsWith("__")));
  }
};

/* ---------------- ventanas ---------------- */
// Varias ventanas de la misma herramienta (capítulo 24). La ventana original guarda todo; las otras ("ventana 2",
// "ventana 3"…) se abren desde ella y usan sus mismos datos en memoria, como Vista → Nueva ventana en Excel.
const VENTANA = { n: window.__VENTANA_HIJA || 1, P: null, hijas: [], origen: null };

if (VENTANA.n > 1) {
  try {
    VENTANA.P = window.opener && window.opener.__VS;
  } catch (e) {}
  if (!VENTANA.P) VENTANA.n = 1;
}

// copia del HTML tal como se abrió, para escribirlo en las ventanas nuevas (solo la ventana original)
const MOLDE_HTML = VENTANA.P ? null : "<!DOCTYPE html>\n" + document.documentElement.outerHTML;
// lo que comparten las ventanas: la proyección abierta, las reglas, el deshacer y la lista de bases
const COMPARTIDO = ["rec", "ver", "comparar", "undo", "reglas", "estReglas", "claves"];

/* ---------------- estado ---------------- */
const APP = {
  rec: null, // registro: { clave, base, mes, cfg, vuelos:{dia:[...]}, dias:{dia:{filas}}, hist:[...] }
  dia: null, // "01".."31" o "RES"
  ver: null, // copia del historial que se está viendo (solo lectura)
  comparar: null, // copia del historial contra la que se compara
  undo: [],
  marcado: null, // vuelo resaltado
  sel: null, // bloque seleccionado {r,fid,k}
  foco: null
};

const cfg = () => (APP.rec ? APP.rec.cfg : SC.CONFIG_DEFECTO); // sin mes abierto (Auditoría): la configuración por defecto

if (VENTANA.P)
  for (const k of COMPARTIDO)
    // otra ventana: lee y escribe los datos de la original
    Object.defineProperty(APP, k, {
      get: () => VENTANA.P.APP[k],
      set: v => {
        VENTANA.P.APP[k] = v;
      },
      enumerable: true,
      configurable: true
    });
else {
  APP.reglas = JSON.parse(JSON.stringify(SC.REGLAS_DEFECTO));
  APP.estReglas = [];
}

// Lee de IndexedDB las reglas guardadas (__config__) y las mezcla con los valores de fábrica, para que un campo nuevo
// tenga valor.
async function cargarReglas() {
  try {
    const r = await DB.get("__config__");
    if (r && r.reglas) {
      const viejas = !r.reglas.conteoA;
      APP.reglas = Object.assign(clon(SC.REGLAS_DEFECTO), r.reglas);
      if (viejas) {
        migrarReglasA(APP.reglas);
        guardarReglas();
      }
    }
  } catch (e) {}
}

// Reglas guardadas antes del 30/11/2026: los esquemas contaban el cuadrito de la salida dentro de los minutos.
// Se pasan a la forma de contar de hoy (SC.migrarTramos): los vuelos se pintan igual, salvo los esquemas que
// estaban cortos 15 min al inicio (COPA 180, W2F…), que quedan como en la macro.
function migrarReglasA(rc) {
  for (const r of rc.reglas || [])
    r.tramos = SC.migrarTramos(r.tramos, `${SC.up(r.base)}|${SC.up(r.proyecto)}|${SC.up(r.destino || "TODOS")}`);
  for (const e of rc.especiales || []) if (e.tramos) e.tramos = SC.migrarTramos(e.tramos);
  rc.conteoA = true;
  return rc;
}

let tCfgCarpeta = null;

// Guarda APP.reglas en IndexedDB y, 3 s después, una copia en la carpeta de trabajo (CONFIGURACION_VALIDADOR.json).
function guardarReglas() {
  if (VENTANA.P) {
    VENTANA.P.origen = window;
    return VENTANA.P.guardarReglas();
  } // otra ventana: guarda la original
  avisarVentanas();
  const p = DB.put({ clave: "__config__", reglas: APP.reglas })
    .then(() => {
      APP.reglasGuardadas = new Date();
      const el = $("#estReglas");
      if (el) {
        el.textContent = "Guardado ✓ " + horaCorta(APP.reglasGuardadas);
        el.className = "est-reglas ok";
      }
      return true;
    })
    .catch(() => {
      const el = $("#estReglas");
      if (el) {
        el.textContent = "No se pudo guardar";
        el.className = "est-reglas malo";
      }
      return false;
    });
  // copia de reglas, puestos fijos y personas en la carpeta de trabajo
  clearTimeout(tCfgCarpeta);
  tCfgCarpeta = setTimeout(() => {
    if (CARPETA.ok) escribirEnCarpeta("", "CONFIGURACION_VALIDADOR.json", JSON.stringify(APP.reglas));
  }, 3000);
  return p;
}

const horaCorta = t => t.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
// Aplica esquemas y exclusiones a los vuelos de la proyección abierta (envoltorio de SC.aplicarReglas).
// Unidad de trabajo: la base, o la base y su grupo de aerolíneas ("BOG#COPA-WINGO"). Es la llave de lo que
// cada grupo tiene propio: puestos fijos, reglas especiales, turnos para ubicar y personal (ver capítulo 5).
const unidad = (rec = APP.rec) => (rec ? (rec.grupo ? `${SC.up(rec.base)}#${rec.grupo}` : SC.up(rec.base)) : "");

// Vuelve a calcular cuántas personas pide cada vuelo del mes con las reglas de la base abierta.
function aplicarReglas() {
  if (!APP.rec) return;
  APP.verVuelos = (APP.verVuelos || 0) + 1; // los vuelos se recalculan: las validaciones guardadas ya no sirven
  // las reglas especiales son del grupo: al núcleo le llegan solo las de esta unidad, con la base como la conoce él
  const U = unidad(),
    rc = Object.assign({}, APP.reglas, {
      especiales: (APP.reglas.especiales || [])
        .filter(e => SC.up(e.base) === U)
        .map(e => Object.assign({}, e, { base: APP.rec.base }))
    });
  APP.estReglas = SC.aplicarReglas(APP.rec.vuelos, APP.rec.base, rc);
  extenderTransitos(APP.rec); // cuadritos de 15 min sumados a vuelos con tránsito largo
  aplicarAjustesPosicion(APP.rec); // cuadritos agregados o quitados a una posición (capítulo 9)
}

const fuenteDias = () => (APP.ver ? APP.ver.dias : APP.rec.dias);
const soloLectura = () => !!APP.ver || !!(APP.rec && APP.rec.congelada); // historial o proyección congelada (capítulo 32)
const diasDelMes = () => Object.keys(APP.rec.vuelos).sort();
const vuelosDia = d => (APP.rec.vuelos[d] || []).filter(v => !v.excluido);
const excluidosDia = d => (APP.rec.vuelos[d] || []).filter(v => v.excluido);

// Fila nueva del sorteo, sin horario, piezas ni textos.
function filaVacia() {
  return { id: uid(), marca: "", estado: "", horario: "", asig: [], texto: {} };
}

// Devuelve el día d de la fuente (la proyección o la copia del historial que se está viendo), creándolo vacío si no existe.
function diaDe(d, fuente = fuenteDias()) {
  if (!fuente[d]) fuente[d] = { filas: Array.from({ length: cfg().filasPorDia }, filaVacia) };
  return fuente[d];
}

/* turnos que cruzan medianoche -> filas ANTERIOR del día siguiente */
function sincronizarAnterior(d) {
  const dias = diasDelMes();
  const i = dias.indexOf(d);
  if (i < 0 || (!i && !APP.rec.nochePrevia)) return; // día 1: lo que cruza viene del mes anterior guardado (capítulo 43)
  const previo = i ? APP.rec.dias[dias[i - 1]] : null;
  const dia = diaDe(d, APP.rec.dias);
  const cruzan = !i ? APP.rec.nochePrevia : previo ? SC.turnosQueCruzan(previo, cfg()) : [];
  const enlazadas = dia.filas.filter(f => f.enlace);
  for (const c of cruzan) {
    let f = enlazadas.find(x => x.enlace === c.origen);
    if (!f) {
      // fila ANTERIOR escrita a mano o importada con el mismo horario: se enlaza en vez de duplicarla
      f = dia.filas.find(
        x =>
          !x.enlace &&
          (i || !x.fijo) &&
          SC.up(x.marca) === "ANTERIOR" &&
          SC.up(x.horario).replace(/\s+/g, "") === SC.up(c.horario).replace(/\s+/g, "")
      );
      if (f) {
        f.enlace = c.origen;
        enlazadas.push(f);
      }
    }
    if (f) {
      f.horario = c.horario;
      if (c.fijo) f.fijo = c.fijo;
      else delete f.fijo;
    } else {
      const nueva = Object.assign(
        filaVacia(),
        { marca: "ANTERIOR", horario: c.horario, enlace: c.origen },
        c.fijo ? { fijo: c.fijo } : {}
      );
      const pos = dia.filas.findIndex(x => SC.up(x.marca) !== "ANTERIOR");
      dia.filas.splice(pos < 0 ? dia.filas.length : pos, 0, nueva);
      // quitar una fila vacía del final para no crecer sin límite
      const k = dia.filas.length - 1;
      if (dia.filas.length > (dia.filasDia || cfg().filasPorDia) && esFilaVacia(dia.filas[k])) dia.filas.splice(k, 1);
    }
  }
  // filas enlazadas cuyo turno de origen ya no cruza: se quitan si están vacías
  dia.filas = dia.filas.filter(
    f =>
      !f.enlace ||
      cruzan.some(c => c.origen === f.enlace) ||
      (f.asig.length || Object.keys(f.texto).length ? (delete f.enlace, delete f.fijo, true) : false)
  );
  ordenarDia(dia);
}

/* Orden del sorteo: percnotas ANTERIOR · otros turnos ANTERIOR · turnos del día · carga · percnotas que empiezan hoy */
function ordenarDia(dia, filasPorDia = cfg().filasPorDia) {
  if (dia.filasDia) filasPorDia = dia.filasDia; // este día tiene su propio número de filas
  const ant = x => SC.up(x.marca) === "ANTERIOR";
  const g = { antP: [], antO: [], dia: [], carga: [], perc: [] };
  for (const f of dia.filas) {
    if (ant(f)) (f.fijo ? g.antP : g.antO).push(f);
    else if (f.fijo)
      (f.fijo.tipo === "CARGA" ? g.carga : g.perc).push(f); // terna y otro puesto van con las percnotas
    else g.dia.push(f);
  }
  // dentro de cada bloque: por hora de entrada y luego por el orden de la configuración
  const ord = APP.rec ? fijosBase(unidad()).map(f => f.id) : [];
  const clave = f => [aMin(f.horario) ?? 9999, ord.indexOf(f.fijo.id), +String(f.fijo.clave).split("#")[1] || 0];
  const cmp = (a, b) => {
    const x = clave(a),
      y = clave(b);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  };
  g.antP.sort((a, b) => (a.fijo.tipo === "CARGA") - (b.fijo.tipo === "CARGA") || cmp(a, b));
  g.carga.sort(cmp);
  g.perc.sort(cmp);
  const total = () => g.antP.length + g.antO.length + g.dia.length + g.carga.length + g.perc.length;
  while (total() < filasPorDia) g.dia.push(filaVacia());
  while (total() > filasPorDia && g.dia.length && esFilaVacia(g.dia[g.dia.length - 1])) g.dia.pop();
  dia.filas = [...g.antP, ...g.antO, ...g.dia, ...g.carga, ...g.perc];
}

/* ---------------- medidor de rendimiento ---------------- */
// Guarda cuánto tarda cada cosa (pintar una pantalla, validar un día, armar el Excel…) para ver en este computador
// qué es lo que se demora: Archivo → Rendimiento. Solo mide; no cambia nada.
const MEDIDAS = { lista: [], por: {} };

// Hace fn y anota cuánto se demoró (Archivo → medidor de velocidad).
function medir(que, fn) {
  const t0 = performance.now();
  try {
    return fn();
  } finally {
    anotarMedida(que, performance.now() - t0);
  }
}

// Suma una medida a su grupo; las de 30 ms o más quedan además en la lista de las lentas.
function anotarMedida(que, ms) {
  const p = (MEDIDAS.por[que] ||= { n: 0, total: 0, max: 0 });
  p.n++;
  p.total += ms;
  p.max = Math.max(p.max, ms);
  if (ms >= 30) {
    MEDIDAS.lista.push({ que, ms: Math.round(ms), hora: new Date().toLocaleTimeString("es-CO") });
    if (MEDIDAS.lista.length > 60) MEDIDAS.lista.shift();
  }
}

// Archivo → Rendimiento: lo que más tarda en este computador
async function verRendimiento() {
  const filas = Object.entries(MEDIDAS.por).sort((a, b) => b[1].total - a[1].total);
  const mem = performance.memory
    ? `${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB en uso de ${Math.round(performance.memory.jsHeapSizeLimit / 1048576)} MB`
    : "no disponible en este navegador";
  const html =
    `<p>Tiempos medidos desde que abriste la herramienta. Por encima de 200 ms se nota; por encima de 1 s se siente trabada.</p>
    <table class="t-reglas">` +
    `<thead><tr><th>Qué</th><th>Veces</th><th>Promedio</th><th>Más lento</th></tr></thead>` +
    `<tbody>
    ${
      filas
        .map(
          ([k, p]) =>
            `<tr><td>${esc(k)}</td><td class="num">${p.n}</td><td class="num ${p.total / p.n > 200 ? "malo" : ""}">` +
            `${Math.round(p.total / p.n)} ms</td><td class="num ${p.max > 1000 ? "malo" : ""}">${Math.round(p.max)} ms</td>` +
            `</tr>`
        )
        .join("") || `<tr><td colspan="4">Todavía no hay medidas.</td></tr>`
    }` +
    `</tbody></table>
    <p class="sub">Memoria: ${mem} · pasos para deshacer: ${(APP.undo || []).length} · ventanas abiertas: ${VENTANA.P ? "esta es una ventana adicional" : 1 + VENTANA.hijas.filter(h => !h.w.closed).length}` +
    `</p>
    ${
      MEDIDAS.lista.length
        ? `<details><summary>Lo último que tardó más de 30 ms</summary><p class="sub">${MEDIDAS.lista
            .slice()
            .reverse()
            .map(x => `${x.hora} · ${esc(x.que)} · ${x.ms} ms`)
            .join("<br>")}</p></details>`
        : ""
    }`;
  await dialogo("Rendimiento", html, [{ t: "Cerrar", prim: true }]);
}
