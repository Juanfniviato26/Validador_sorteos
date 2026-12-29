/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 44 · Nombres de las posiciones y tránsito en la ficha del vuelo
   ──────────────────────────────────────────────────────────────────────────
   Cada posición de un vuelo tiene un nombre (Rampa, Puerta, Selección, Nivel) según cuántas personas pide su esquema.
   Se configuran por base en la ficha. En el sorteo se ve "JA-5834 · Puerta"; en el Excel, la inicial y el número: P5834.
   El nombre sale del esquema, no de los cuadritos ajustados a mano.
     1 persona: Rampa · 2: Puerta, Rampa · 3 a la vez: Puerta, Rampa, Selección · 1 larga + 2 cortas: Selección la larga,
     Puerta y Rampa las cortas · 2 largas + 2 cortas: Selección y Nivel las largas, Puerta y Rampa las cortas
     4 a la vez: Puerta, Rampa, Selección, Nivel · 5 o más: sin nombre hasta que se configure.
   También: el tránsito del archivo de JetSMART en la ficha del vuelo, sin tener que aplicarlo.
   Usa:  SC.piezas (1), TRANSITOS, esDeAerolinea, umbralLargo (18).
   Deja: nombrePos, etiquetaPos, contenidoCelda, codigoExcel, inicialPos, htmlPosiciones, bindPosiciones, transitoArchivo.
   ══════════════════════════════════════════════════════════════════════════ */

const POS_DEF = {
  1: ["Rampa"],
  2: ["Puerta", "Rampa"],
  3: ["Puerta", "Rampa", "Selección"],
  "1+2": ["Selección", "Puerta", "Rampa"],
  "2+2": ["Selección", "Nivel", "Puerta", "Rampa"],
  4: ["Puerta", "Rampa", "Selección", "Nivel"]
};

const posConf = (B = baseRec()) => Object.assign({}, POS_DEF, (APP.reglas.posiciones || {})[B] || {});

// Caso del vuelo: "1+2" si tiene una posición larga y dos cortas, "2+2" si son dos y dos; si no, el número de personas.
// Las posiciones vienen de la más larga a la más corta, así que las largas son las primeras.
function casoPos(fl) {
  let ps = SC.piezas(Object.assign({}, fl, { ajPiezas: null }));
  if (ps.length && !ps[0].ini && fl.regla) {
    // empieza el día anterior: aquí se ve cortado; el caso sale del esquema completo
    const segs = SC.leerTramos(fl.regla.split("·").pop().trim()).segs,
      q = segs.length ? SC.piezas({ need: SC.needDesdeTramos(12 * 60 + (fl.etd % 15), segs) }) : [];
    if (q.length === ps.length) ps = q;
  }
  const l = ps.map(p => p.fin - p.ini + 1);
  if (l.length === 3 && l[0] > l[1] && l[1] === l[2]) return "1+2";
  return l.length === 4 && l[0] === l[1] && l[1] > l[2] && l[2] === l[3] ? "2+2" : String(l.length);
}

// Nombre de la posición k de un vuelo, o vacío si no tiene.
function nombrePos(fl, k) {
  return SC.norm((posConf()[casoPos(fl)] || [])[k - 1] || "");
}
// "Puerta", o "posición 5" si no tiene nombre
const etiquetaPos = (fl, k) => nombrePos(fl, k) || `posición ${k}`;

// Mayúsculas y sin tildes.
const sinTilde = t =>
  SC.up(t)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const inicialPos = (fl, k) => sinTilde(nombrePos(fl, k)).slice(0, 1);

// Lo que dice una celda del sorteo en pantalla: "JA-5834 · Puerta // CM-308 · Rampa"
function contenidoCelda(
  d,
  c,
  como = (fl, k) => {
    const n = nombrePos(fl, k);
    return n ? `${fl.codigo} · ${n}` : fl.codigo;
  }
) {
  if (!c.pos || !c.pos.length || !c.codigos.length) return c.contenido;
  const vs = APP.rec.vuelos[d] || [],
    l = c.pos
      .map(a => {
        const fl = vs.find(v => v.id === a.fid);
        return fl ? como(fl, a.k) : "";
      })
      .filter(Boolean);
  const t = [...l, ...(c.texto && !c.fijo ? [c.texto] : [])].join(" // ");
  return c.ojt ? SC.conOjt(t) : t;
}

// En el Excel: inicial y número, sin la aerolínea ("P5834"). Si dos aerolíneas comparten número ese día, "P JA-5834".
function codigoExcel(d) {
  const nums = {};
  vuelosDia(d).forEach(v => {
    if (v.num !== null) (nums[v.num] ||= new Set()).add(v.codigo);
  });
  return (fl, k) => {
    const i = inicialPos(fl, k);
    if (!i) return fl.codigo;
    const g = fl.codigo.lastIndexOf("-");
    return (nums[fl.num] || { size: 1 }).size > 1 || g < 0 ? `${i} ${fl.codigo}` : i + fl.codigo.slice(g + 1);
  };
}

// Al leer un sorteo: la inicial que trae el texto dice cuál posición es ("R5834" → la de Rampa).
const inicialTexto = (t, num) => {
  const m = String(t || "")
    .split("/")
    .map(x => sinTilde(x.trim()))
    .map(x => x.match(/^([A-ZÑ])(?:(\d+)[A-Z]?|\s+\S+-(\d+)[A-Z]?)$/))
    .find(m => m && +(m[2] || m[3]) === +num);
  return m ? m[1] : "";
};

// 1 si la inicial del texto es la de esa posición; 0 si no. Desempata al leer un Excel.
function esPosDe(v, k, t) {
  const i = inicialTexto(t, v.num);
  return i && inicialPos(v, k) === i ? 1 : 0;
}

/* ---------------- ficha de la base ---------------- */
const CASOS_POS = [
  ["1", "1 persona"],
  ["2", "2 personas"],
  ["3", "3 personas al mismo tiempo"],
  ["1+2", "1 larga y 2 cortas"],
  ["2+2", "2 largas y 2 cortas"],
  ["4", "4 personas al mismo tiempo"]
];

// Ficha → Nombres de las posiciones.
function htmlPosiciones() {
  const B = baseRec(),
    c = posConf(B),
    propias = (APP.reglas.posiciones || {})[B] || {};
  const usa = Object.values(APP.rec.vuelos)
    .flat()
    .filter(v => !v.excluido)
    .reduce((o, v) => {
      const k = casoPos(v);
      o[k] = (o[k] || 0) + 1;
      return o;
    }, {});
  const mas = [...new Set([...Object.keys(usa), ...Object.keys(propias)])].filter(k => +k >= 5).sort((a, b) => a - b);
  const casos = [...CASOS_POS, ...mas.map(k => [k, `${k} personas`])];
  const fila = ([k, t]) => {
    const lar = k.includes("+") ? +k[0] : 0,
      n = lar ? lar + +k[2] : +k,
      l = c[k] || [],
      ini = Array.from({ length: n }, (_, i) =>
        sinTilde(l[i] || "")
          .trim()
          .slice(0, 1)
      ).filter(Boolean);
    const rep = [...new Set(ini.filter((x, i) => ini.indexOf(x) !== i))];
    return (
      `<tr><td><b>${t}</b><br><small>${usa[k] ? `${usa[k]} vuelos este mes` : "sin vuelos este mes"}</small></td><td>` +
      `<div class="pos-in">` +
      `${Array.from(
        { length: n },
        (_, i) =>
          `<label>${lar ? (i < lar ? `Larga${lar > 1 ? ` ${i + 1}` : ""}` : `Corta ${i - lar + 1}`) : i + 1}` +
          `<input type="text" data-pos="${k}|${i}" value="${esc(l[i] || "")}" placeholder="sin nombre" maxlength="20">` +
          `</label>`
      ).join("")}` +
      `</div>
      ${rep.length ? `<p class="pos-rep">Dos nombres empiezan por ${rep.join(" y ")}: en el Excel saldrían iguales.</p>` : ""}` +
      `</td></tr>`
    );
  };
  return (
    `<div class="panel" style="margin-bottom:14px"><h3>Nombres de las posiciones <span>${esc(B)}</span>` +
    `</h3>
    <p class="nota" style="padding:8px 12px 0">En el sorteo se ve <b>JA-5834 · Puerta</b>. En el Excel sale la inicial y el número: <b>P5834</b>. Las posiciones sin nombre salen como antes.</p>
    <div class="desliza" style="max-height:none">` +
    `<table class="t-reglas t-pos"><thead><tr><th>El vuelo pide</th><th>Nombre de cada posición</th></tr></thead>` +
    `<tbody>${casos.map(fila).join("")}</tbody></table></div>
    <div style="padding:8px 12px">` +
    `<button class="btn claro" id="bPosDef" ${Object.keys(propias).length ? "" : "disabled"}>Volver a los nombres de fábrica</button>` +
    `</div></div>`
  );
}

// Guarda los nombres que se cambien en la ficha.
function bindPosiciones() {
  const B = baseRec();
  document.querySelectorAll("[data-pos]").forEach(
    i =>
      (i.onchange = () => {
        const [k, n] = i.dataset.pos.split("|"),
          l = (posConf(B)[k] || []).slice();
        while (l.length <= +n) l.push("");
        l[+n] = SC.norm(i.value);
        ((APP.reglas.posiciones ||= {})[B] ||= {})[k] = l;
        guardarReglas();
        if (APP.rec) guardar();
        render();
        setTimeout(() => irAFicha("f-pos"), 0);
      })
  );
  $("#bPosDef").onclick = () => {
    delete APP.reglas.posiciones[B];
    guardarReglas();
    render();
    setTimeout(() => irAFicha("f-pos"), 0);
  };
}

/* ---------------- tránsito en la ficha del vuelo ---------------- */
// La fila del archivo de tránsitos de un vuelo de la base abierta (null si no está): se ve sin aplicarla.
function transitoArchivo(d, fl) {
  if (!TRANSITOS || !TRANSITOS.filas || !esDeAerolinea(fl, "JETSMART")) return null;
  const f = `${APP.rec.mes}-${d}`,
    k = claveV(fl),
    b = SC.up(APP.rec.base);
  return TRANSITOS.filas.find(t => t.fecha === f && t.base === b && (t.clave || claveVuelo(t.vuelo)) === k) || null;
}

// El tránsito del archivo dentro de la ficha del vuelo.
function htmlTransitoArchivo(d, fl) {
  const t = transitoArchivo(d, fl);
  if (!t) return "";
  const llega = t.llega
    ? `${esc(t.llega)}${t.llegaDe ? ` desde ${esc(t.llegaDe)}` : ""}${t.sta !== null && t.sta !== undefined ? `, ${SC.hhmm(t.sta)}` : ""}`
    : "No está en el archivo";
  const largo = t.min !== null && !t.obs && t.min > umbralLargo();
  const que =
    t.obs === "pernocta"
      ? `<b class="tv-am">Pernocta</b>`
      : t.obs === "noConecta"
        ? `<b class="tv-mal">No conecta</b> <small>${esc(t.nota)}</small>`
        : t.obs === "revisar"
          ? `<b class="tv-mal">Revisar</b> <small>${esc(t.nota)}</small>`
          : t.min === null
            ? "Sin hora de llegada"
            : `<b class="num">${durTxt(t.min)}` +
              `</b> en tierra${largo || t.obs === "mas6" ? ` <span class="tv-largo">Tránsito largo</span>` : ""}`;
  return (
    `<dt>Tránsito</dt><dd class="tv-tr">${que}<br><small>Avión ${esc(t.reg)} · sale ${SC.hhmm(t.std)}</small><br>` +
    `<small>Llega: ${llega}</small></dd>`
  );
}
