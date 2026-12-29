/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 31 · Choques entre vuelos de una fila
   ──────────────────────────────────────────────────────────────────────────
   Una persona no puede tener dos vuelos encima. En una misma fila dos vuelos pueden compartir como máximo
   un cuadrito (15 min) al inicio o al final; ese cuadrito queda compartido y muestra los dos vuelos.
   - Tránsitos, atrasos y adelantos: si un vuelo movido queda encima de otro más de un cuadrito, sale de la
     fila, la herramienta busca otra fila en turno donde quepa y, si no hay, lo sube a la bandeja.
   - A mano (arrastrar o sumar cuadritos): se permite, pero avisa.
   - Los puestos fijos (percnota, carga, terna) no cuentan: están hechos para recibir vuelos.
   Usa:  piezas y horarios del núcleo (1), autoHorarios (19), dialogo y toast.
   Deja: cruceMaximo, resolverChoques, avisoChoques, avisarCruceManual, choquesDia.
   ══════════════════════════════════════════════════════════════════════════ */

const CRUCE_MAX = 1; // cuadritos que dos vuelos pueden compartir en una fila

// Piezas vivas del día por vuelo: { fid: [pieza, …] } (los cancelados no tienen piezas)
function piezasDelDia(d) {
  const pz = {};
  for (const v of vuelosDia(d)) pz[v.id] = v.cancelado ? [] : SC.piezas(v);
  return pz;
}

// ¿La fila cuenta para los choques? Solo filas de vuelos del día (no puestos fijos ni la cola del día anterior).
const filaDeVuelos = f => !f.fijo && !SC.esOjt(f.horario) && SC.up(f.marca) !== "ANTERIOR";

// Cuadritos que ocupa una posición asignada.
const slotsDe = (pz, a) => {
  const p = (pz[a.fid] || []).find(x => x.k === a.k);
  return p ? p.slots : null;
};

// El cruce más grande de la posición (fid, k) con los demás vuelos de la fila: { n, fid } (n en cuadritos).
function cruceMaximo(fila, fid, k, pz, slots) {
  const mios = new Set(slots || slotsDe(pz, { fid, k }) || []);
  let peor = { n: 0, fid: null };
  for (const a of fila.asig || []) {
    if (a.fid === fid) continue;
    const s2 = slotsDe(pz, a);
    if (!s2) continue;
    const n = s2.filter(s => mios.has(s)).length;
    if (n > peor.n) peor = { n, fid: a.fid };
  }
  return peor;
}

const codigoDe = (d, fid) => ((APP.rec.vuelos[d] || []).find(v => v.id === fid) || {}).codigo || fid;

// Busca otra fila del día donde quepa la posición: en turno, sin otra posición del mismo vuelo y sin pisar
// a nadie más de un cuadrito. Prefiere las que no se cruzan nada; después las filas de vuelos antes que los fijos.
function filaParaReubicar(d, dia, fl, k, pz, menos) {
  const slots = slotsDe(pz, { fid: fl.id, k });
  if (!slots) return -1;
  let mejor = -1,
    clave = null;
  dia.filas.forEach((f, r) => {
    if (r === menos || SC.up(f.marca) === "ANTERIOR") return;
    if ((f.asig || []).some(a => a.fid === fl.id)) return;
    const h = SC.leerHorario(f.horario, false, cfg());
    if (!h.valido || h.ojt || !SC.cabeTurno(h, slots)) return;
    if (f.fijo && !SC.puedeFijo(f.fijo, fl, { ini: slots[0] }, h, vuelosDia(d))) return;
    const c = f.fijo ? { n: 0 } : cruceMaximo(f, fl.id, k, pz, slots);
    if (c.n > CRUCE_MAX) return;
    const kk = [c.n, f.fijo ? 1 : 0, r];
    if (!clave || kk[0] < clave[0] || (kk[0] === clave[0] && kk[1] < clave[1])) {
      clave = kk;
      mejor = r;
    }
  });
  return mejor;
}

// Revisa los días dados: toda posición de los vuelos en ids (o de todos, si ids es null) que pisa a otro vuelo
// de su fila más de un cuadrito sale de esa fila y se reubica o va a la bandeja.
// Devuelve { reubicadas: [{d, fid, k, de, a, con}], bandeja: [{d, fid, k, de, con}] }.
function resolverChoques(dias, ids) {
  const out = { reubicadas: [], bandeja: [] };
  for (const d of dias) {
    const dia = diaDe(d, APP.rec.dias),
      pz = piezasDelDia(d),
      sacadas = [];
    dia.filas.forEach((f, r) => {
      if (!filaDeVuelos(f)) return;
      // sale la posición del vuelo que se movió (la que está en ids), no la del vuelo que ya estaba
      const mias = (f.asig || []).filter(a => !ids || ids.has(a.fid));
      for (const a of mias) {
        const c = cruceMaximo(f, a.fid, a.k, pz);
        if (c.n <= CRUCE_MAX) continue;
        f.asig = f.asig.filter(x => !(x.fid === a.fid && x.k === a.k));
        sacadas.push({ d, fid: a.fid, k: a.k, de: r, con: c.fid, n: c.n });
      }
    });
    for (const s of sacadas) {
      const fl = vuelosDia(d).find(v => v.id === s.fid);
      const r = fl ? filaParaReubicar(d, dia, fl, s.k, pz, s.de) : -1;
      if (r >= 0) {
        dia.filas[r].asig.push({ fid: s.fid, k: s.k });
        out.reubicadas.push(Object.assign(s, { a: r }));
      } else out.bandeja.push(s);
    }
    if (sacadas.length) {
      autoHorarios(d, dia);
      const sg = siguiente(d);
      if (sg) sincronizarAnterior(sg);
    }
  }
  if (out.reubicadas.length || out.bandeja.length) cacheVal = {};
  return out;
}

// Texto corto de lo que pasó, para los diálogos y avisos.
function textoChoques(res) {
  const li = (x, fin) =>
    `<li><b>${esc(codigoDe(x.d, x.fid))}` +
    `</b> ${esc(etiquetaPos((APP.rec.vuelos[x.d] || []).find(v => v.id === x.fid) || { need: [] }, x.k))} (día ${+x.d}): pisaba ${x.n} cuadritos al ${esc(codigoDe(x.d, x.con))} en la fila ${x.de + 1}; ${fin}` +
    `</li>`;
  return `${
    res.reubicadas.length
      ? `<p>Se movieron solas a otra fila:</p><ul class="nota">` +
        `${res.reubicadas.map(x => li(x, `pasó a la fila ${x.a + 1}.`)).join("")}</ul>`
      : ""
  }
    ${
      res.bandeja.length
        ? `<p><b>Volvieron a la bandeja para ubicarlas a mano</b> (no cupieron en ninguna fila):</p><ul class="nota">` +
          `${res.bandeja.map(x => li(x, "está en la bandeja.")).join("")}</ul>`
        : ""
    }`;
}

// Cuenta en un cuadro qué vuelos se movieron de fila o volvieron a la bandeja.
async function avisoChoques(res) {
  const n = res.reubicadas.length + res.bandeja.length;
  if (!n) return;
  await dialogo(
    "Vuelos que quedaban encima de otro",
    `<p>Con el cambio, ${n} posición(es) quedaban encima de otro vuelo de la misma persona más de 15 min. Una persona solo puede compartir un cuadrito entre dos vuelos.</p>` +
      `${textoChoques(res)}`,
    [{ t: "Entendido", prim: true }]
  );
}

// A mano se permite, pero avisa: revisa las posiciones de fid en el día d.
function avisarCruceManual(d, fid) {
  const dia = diaDe(d, APP.rec.dias),
    pz = piezasDelDia(d),
    l = [];
  dia.filas.forEach((f, r) => {
    if (!filaDeVuelos(f)) return;
    for (const a of (f.asig || []).filter(x => x.fid === fid)) {
      const c = cruceMaximo(f, a.fid, a.k, pz);
      if (c.n > CRUCE_MAX) l.push(`fila ${r + 1}: ${c.n} cuadritos (${c.n * 15} min) encima del ${codigoDe(d, c.fid)}`);
    }
  });
  if (l.length)
    toast(
      `Ojo: el ${codigoDe(d, fid)} queda encima de otro vuelo de la misma persona en la ${l.join("; ")}. Puedes dejarlo así o quitarle cuadritos desde la tarjeta del vuelo.`
    );
}

// Para el Resumen del día: filas donde dos vuelos se pisan más de un cuadrito.
function choquesDia(d) {
  const dia = diaDe(d, APP.rec.dias),
    pz = piezasDelDia(d),
    out = [];
  dia.filas.forEach((f, r) => {
    if (!filaDeVuelos(f)) return;
    const vistos = new Set();
    for (const a of f.asig || []) {
      const c = cruceMaximo(f, a.fid, a.k, pz);
      const par = [a.fid, c.fid].sort().join("|");
      if (c.n > CRUCE_MAX && !vistos.has(par)) {
        vistos.add(par);
        out.push({ r, f, a: codigoDe(d, a.fid), b: codigoDe(d, c.fid), n: c.n });
      }
    }
  });
  return out;
}
