/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 36 · Parejas celda a celda (proyección ↔ copia de la base)
   ──────────────────────────────────────────────────────────────────────────
   El mismo motor para el sorteo y para la programación:
   1. La proyección se arma en memoria con el MISMO libro que se exporta (libroSorteo / libroProg) y se
      lee con el MISMO escáner que lee la copia de la base (capítulo 33). Así las dos quedan en el mismo
      formato y se comparan celda contra celda.
   2. Cada celda tiene su pareja por llave, no por posición (si la base inserta una fila, no se corre nada):
        · sorteo:       hoja = día · fila = consecutivo · columna = hora del encabezado (+ NOMBRE y HORARIOS)
        · programación: hoja = la programación · fila = cédula (o código, o nombre) · columna = fecha
      Si la llave se repite, la k-ésima fila con esa llave va con la k-ésima de la otra versión.
   3. Estado de cada fila: cambiada (con sus celdas: antes → después), nueva (solo en la copia) o
      borrada (solo en la proyección). Las iguales no se listan.
   Solo lee: nunca escribe en la copia. No muestra letras de Excel: habla en consecutivos, horas y fechas.
   Usa:  libroSorteo (11), libroProg (14), leerSorteoOperacion / leerProgOperacion / opRec (33).
   Deja: parejas, parejasListas, htmlCambiosCelda, bindCambiosCelda, hojaCambiosCelda.
   ══════════════════════════════════════════════════════════════════════════ */

const PAREJAS = { proy: {}, dif: {}, calculando: {} };

// Huella corta de un texto, para saber si cambió sin guardarlo entero.
const hashTxt = s => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + ":" + s.length;
};

// Cambia cuando cambia la proyección (guardar marca rec.actualizado) o el personal de la base.
const firmaProy = () =>
  [APP.rec.clave, APP.rec.actualizado || "", APP.rec.congelada ? "C" : "", hashTxt(JSON.stringify(personas()))].join("|");

// Huella de la copia leída: si cambia, las parejas se vuelven a calcular.
const firmaCopia = tipo => {
  const o = opRec()[tipo];
  return o ? `${o.leido || ""}|${o.mod || ""}` : "";
};

// "SIN ASIGNAR" y vacío dicen lo mismo (nadie en el turno): no cuentan como cambio.
const normCelda = t => {
  const u = SC.up(
    String(t ?? "")
      .replace(/\s+/g, " ")
      .trim()
  );
  return u === "SIN ASIGNAR" ? "" : u;
};

// La proyección leída con el mismo escáner (en memoria; se guarda mientras no cambie).
async function proyeccionLeida(tipo) {
  const f = firmaProy(),
    c = PAREJAS.proy[tipo];
  if (c && c.firma === f) return c.datos;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(tipo === "sorteo" ? await libroSorteo(diasDelMes(), false) : await libroProg());
  const datos = tipo === "sorteo" ? leerSorteoOperacion(wb) : leerProgOperacion(wb);
  PAREJAS.proy[tipo] = { firma: f, datos };
  return datos;
}

// Filas de una "hoja" en formato común: { llave, etq, idx, celdas: { campo: texto } }
function filasComunes(tipo, filas) {
  const vistas = {};
  return (filas || []).map((f, idx) => {
    let base, etq, celdas;
    if (tipo === "sorteo") {
      const con = SC.up(f.consec || "");
      base = con === "ANTERIOR" ? "ANT" : con ? "C:" + con : "";
      etq = con === "ANTERIOR" ? "Fila del día anterior" : con ? `Consecutivo ${f.consec}` : "Fila sin consecutivo";
      celdas = { N: f.nombre || "", H: f.horario || "" };
      for (const [s, t] of Object.entries(f.celdas || {})) celdas["s" + s] = t;
    } else {
      base = f.cedula
        ? "CC:" + (String(f.cedula).replace(/\D/g, "") || String(f.cedula).trim())
        : f.codigo
          ? "CO:" + String(f.codigo).trim()
          : f.nombre
            ? "NO:" + normNombre(f.nombre)
            : "";
      etq = f.nombre || (f.cedula ? `Cédula ${f.cedula}` : "Fila sin nombre");
      celdas = { N: f.nombre || "" };
      for (const [iso, t] of Object.entries(f.celdas || {})) if (enMes(iso)) celdas["d" + iso] = t;
    }
    const k = (vistas[base] = (vistas[base] || 0) + 1); // llave repetida: k-ésima con k-ésima
    return { llave: `${base}#${k}`, etq, idx, nombre: f.nombre || "", celdas };
  });
}

// Un cuadrito del sorteo dice lo mismo si nombra los mismos vuelos: "JA-5834", "S5834" y "S JA-5834" son iguales.
function mismosVuelos(a, b) {
  const f = t => {
    const n = SC.numerosCelda(t || "");
    return n.length ? (SC.esOjt(t) ? "OJT " : "") + n.sort().join() : normCelda(t);
  };
  return f(a) === f(b);
}

// Compara las filas de la proyección con las de la copia: cambios por fila y celda.
function compararFilas(tipo, fp, fo) {
  const P = new Map(filasComunes(tipo, fp).map(x => [x.llave, x])),
    O = filasComunes(tipo, fo);
  const out = [],
    vistas = new Set();
  for (const o of O) {
    const p = P.get(o.llave);
    if (!p) {
      out.push({
        estado: "nueva",
        etq: o.etq,
        nombre: o.nombre,
        idx: o.idx,
        cambios: agruparCambios(tipo, llenas(o.celdas), {}, o.celdas)
      });
      continue;
    }
    vistas.add(o.llave);
    const campos = [...new Set([...Object.keys(p.celdas), ...Object.keys(o.celdas)])];
    const igual = (c, a, b) => normCelda(a) === normCelda(b) || (tipo === "sorteo" && /^s\d/.test(c) && mismosVuelos(a, b));
    const dist = campos.filter(c => !igual(c, p.celdas[c], o.celdas[c]));
    if (dist.length)
      out.push({
        estado: "cambiada",
        etq: o.etq,
        nombre: o.nombre || p.nombre,
        idx: o.idx,
        cambios: agruparCambios(tipo, dist, p.celdas, o.celdas),
        celdas: dist.length
      });
  }
  for (const [k, p] of P)
    if (!vistas.has(k))
      out.push({
        estado: "borrada",
        etq: p.etq,
        nombre: p.nombre,
        idx: null,
        cambios: agruparCambios(tipo, llenas(p.celdas), p.celdas, {})
      });
  return out;
}

// lo que trae una fila nueva o borrada (sin el nombre, que ya va en la fila)
const llenas = cs => Object.keys(cs).filter(c => normCelda(cs[c]) && c !== "N");

// Cambios legibles: nombre, horario y tramos de cuadritos seguidos con el mismo antes → después; fechas una a una.
function agruparCambios(tipo, dist, p, o) {
  const out = [],
    v = x => (x ? String(x) : "vacío");
  if (dist.includes("N")) out.push({ campo: "Nombre", antes: v(p.N), despues: v(o.N) });
  if (dist.includes("H")) out.push({ campo: "Horario", antes: v(p.H), despues: v(o.H) });
  if (tipo === "sorteo") {
    const ss = dist
      .filter(c => c[0] === "s")
      .map(c => +c.slice(1))
      .sort((a, b) => a - b);
    let a = null;
    ss.forEach((s, i) => {
      if (a === null) a = s;
      const sig = ss[i + 1];
      const sigue =
        sig === s + 1 && normCelda(p["s" + sig]) === normCelda(p["s" + s]) && normCelda(o["s" + sig]) === normCelda(o["s" + s]);
      if (!sigue) {
        out.push({
          campo: a === s ? SC.hhmm(s * 15) : `${SC.hhmm(a * 15)} a ${SC.hhmm(((s + 1) * 15) % 1440)}`,
          antes: v(p["s" + a]),
          despues: v(o["s" + a])
        });
        a = null;
      }
    });
  } else {
    dist
      .filter(c => c[0] === "d")
      .sort()
      .forEach(c => {
        const iso = c.slice(1);
        out.push({ campo: `${fechaDM(iso)}`, iso, antes: v(p[c]), despues: v(o[c]) });
      });
  }
  return out;
}

// Diferencias de una copia contra la proyección: { sorteo: { dias: { d: [...] } } | prog: { filas: [...] }, n }
async function parejas(tipo) {
  const o = opRec()[tipo];
  if (!o || !o.leido) return null;
  const f = firmaProy() + "§" + firmaCopia(tipo),
    c = PAREJAS.dif[tipo];
  if (c && c.firma === f) return c.datos;
  const P = await proyeccionLeida(tipo);
  if (!P) return null;
  let datos;
  if (tipo === "sorteo") {
    const dias = {};
    for (const d of Object.keys(o.dias || {}).sort())
      if (P.dias && P.dias[d]) dias[d] = compararFilas("sorteo", P.dias[d], o.dias[d]);
    datos = { dias, n: contarCambios(Object.values(dias).flat()) };
  } else {
    const filas = compararFilas("prog", P.filas, o.filas);
    datos = { filas, n: contarCambios(filas) };
  }
  PAREJAS.dif[tipo] = { firma: f, datos };
  return datos;
}

const contarCambios = fs => ({
  celdas: fs.reduce((n, x) => n + (x.celdas || 0), 0),
  filas: fs.filter(x => x.estado === "cambiada").length,
  nuevas: fs.filter(x => x.estado === "nueva").length,
  borradas: fs.filter(x => x.estado === "borrada").length
});

// Lo ya calculado (sin esperar); null si todavía no está.
function parejasListas(tipo) {
  const c = PAREJAS.dif[tipo];
  return c && c.firma === firmaProy() + "§" + firmaCopia(tipo) ? c.datos : null;
}

// Calcula en segundo plano y vuelve a pintar cuando termina.
function pedirParejas(tipo) {
  if (PAREJAS.calculando[tipo] || parejasListas(tipo)) return;
  PAREJAS.calculando[tipo] = true;
  parejas(tipo)
    .catch(e => console.error(e))
    .finally(() => {
      PAREJAS.calculando[tipo] = false;
      if (APP.rec) render();
    });
}

// "3 celdas cambiadas en 2 filas · 1 nueva…".
const resumenParejas = n =>
  `${n.celdas} ${n.celdas === 1 ? "celda cambiada" : "celdas cambiadas"} en ${n.filas} ${n.filas === 1 ? "fila" : "filas"} · ${n.nuevas} ${n.nuevas === 1 ? "fila nueva" : "filas nuevas"} · ${n.borradas} ${n.borradas === 1 ? "fila borrada" : "filas borradas"}`;

/* ---------------- pantalla ---------------- */
const CHIP_PAR = { cambiada: ["camb", "Cambiada"], nueva: ["mas", "Fila nueva"], borrada: ["aus", "Ya no está"] };

// Panel "Cambios celda por celda" de un día del sorteo (en la programación, Comparar es solo la tabla: capítulo 38).
function htmlCambiosCelda(tipo, d) {
  const D = parejasListas(tipo);
  const tit =
    `<h3>Cambios celda por celda <span>cada celda de la copia con su pareja en la proyección (por ${tipo === "sorteo" ? "consecutivo y hora" : "cédula y fecha"})</span>` +
    `</h3>`;
  if (!D) {
    pedirParejas(tipo);
    return `<div class="panel">${tit}<p class="nota" style="margin:8px 12px">Calculando las parejas…</p></div>`;
  }
  const fs = tipo === "sorteo" ? D.dias[d] : D.filas;
  if (!fs)
    return (
      `<div class="panel">${tit}<p class="nota" style="margin:8px 12px">La copia no tiene este día para comparar.</p>` + `</div>`
    );
  const n = contarCambios(fs);
  if (!fs.length)
    return (
      `<div class="panel">${tit}<p class="nota" style="margin:8px 12px">` +
      `${chipC("completo", "Igual")} La copia es igual a la proyección celda por celda.</p></div>`
    );
  const filas = fs
    .map(x => {
      const det =
        x.cambios
          .map(c => `<div class="par-c"><b>${esc(c.campo)}</b> <s class="op-proy">${esc(c.antes)}</s> → ${esc(c.despues)}</div>`)
          .join("") ||
        `<span class="sub">${x.estado === "nueva" ? "La base agregó esta fila." : "La base quitó esta fila."}</span>`;
      return (
        `<tr${x.idx !== null ? ` data-paridx="${x.idx}"` : ""}><th scope="row">` +
        `${esc(x.etq)}${tipo === "sorteo" && normCelda(x.nombre) ? `<small class="sub"> ${esc(x.nombre)}</small>` : ""}` +
        `</th><td>${chipC(CHIP_PAR[x.estado][0], CHIP_PAR[x.estado][1])}</td><td>${det}</td></tr>`
      );
    })
    .join("");
  return (
    `<div class="panel">${tit}<p class="nota" style="margin:6px 12px">` +
    `${esc(resumenParejas(n))}. Clic en una fila para verla en Operación.</p>
    <div class="desliza" style="max-height:420px"><table class="t-cmp"><thead><tr><th>` +
    `${tipo === "sorteo" ? "Fila" : "Persona"}</th><th>Estado</th><th>Qué cambió (proyección → copia)</th></tr>` +
    `</thead><tbody>${filas}</tbody></table></div></div>`
  );
}

// Clic en un cambio: lleva a esa fila en la Operación.
function bindCambiosCelda(main) {
  main.querySelectorAll("[data-paridx]").forEach(
    tr =>
      (tr.onclick = () => {
        const i = +tr.dataset.paridx;
        APP.capa = "oper";
        render();
        setTimeout(() => irAFilaOper(i), 60);
      })
  );
}

// Hoja del Excel de la comparación con todos los cambios celda por celda.
async function hojaCambiosCelda(hoja) {
  const ws = hoja(
    "CAMBIOS CELDA A CELDA",
    ["COPIA", "DÍA", "FILA / PERSONA", "ESTADO", "CAMPO", "PROYECCIÓN", "COPIA DE LA BASE"],
    [14, 8, 36, 12, 16, 26, 26]
  );
  const fila = (cop, dia, x) =>
    (x.cambios.length ? x.cambios : [{ campo: "", antes: "", despues: "" }]).forEach(c =>
      ws.addRow([
        cop,
        dia,
        x.etq + (x.nombre && cop === "Sorteo" ? ` (${x.nombre})` : ""),
        CHIP_PAR[x.estado][1],
        c.campo,
        c.antes,
        c.despues
      ])
    );
  const S = await parejas("sorteo").catch(() => null),
    P = await parejas("prog").catch(() => null);
  if (S) for (const [d, fs] of Object.entries(S.dias)) fs.forEach(x => fila("Sorteo", +d, x));
  if (P) P.filas.forEach(x => fila("Programación", "", x));
  return !!(S || P);
}
