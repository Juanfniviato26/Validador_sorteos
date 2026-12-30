/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 43 · Proteger el trabajo
   ──────────────────────────────────────────────────────────────────────────
   Lo que evita perder trabajo al cargar archivos:
   - Recargar el manning: un vuelo se reconoce por su número y aerolínea aunque cambie de hora; conserva su puesto en
     el sorteo y sus novedades. Lo que ya no cabe en un turno escrito a mano vuelve a la bandeja y se avisa.
   - Dos archivos de la misma base y mes: se juntan sus días; si un día viene en los dos, se pregunta.
   - Proyección congelada: ni el manning ni la importación de un sorteo la cambian.
   - Entre meses: los turnos de noche del último día del mes anterior (si está guardado aquí) pasan al día 1.
   - Respaldo: lleva también el personal y sus restricciones. Al traer personal de otro equipo, cada persona se
     reconoce por cédula, código o nombre y conserva la identidad que tiene aquí.
   Usa:  claveV (18), devolverPiezas (18), resolverChoques (31), personas (14), dialogo (4).
   Deja: traerNochePrevia, remapearVuelos, acomodarRecarga, juntarBrutos, jsonRespaldo, traerPersonal, cambiarPids.
   ══════════════════════════════════════════════════════════════════════════ */

/* ---------------- recargar el manning ---------------- */
// Empareja los vuelos que cambiaron de hora entre el manning anterior y el nuevo, y pasa sus asignaciones y novedades al
// vuelo nuevo. Deja en rec.porAcomodar lo que hay que revisar al abrirla. Se llama con rec todavía sin los vuelos nuevos.
function remapearVuelos(rec, nuevos) {
  const mapa = {},
    cambios = [];
  for (const [d, viejos] of Object.entries(rec.vuelos || {})) {
    const ln = nuevos[d] || [],
      idsN = new Set(ln.map(v => v.id)),
      idsV = new Set(viejos.map(v => v.id));
    const libres = ln.filter(v => !idsV.has(v.id));
    const horaDe = v => (v.etdManning !== undefined ? v.etdManning : v.etd) ?? 0;
    const pares = [];
    for (const v of viejos) {
      if (v.charter || v.novedad === "NUEVO" || idsN.has(v.id)) continue;
      for (const n of libres)
        if (claveV(n) === claveV(v) && SC.up(n.proyecto) === SC.up(v.proyecto))
          pares.push({ v, n, dif: Math.abs((n.etd ?? 0) - horaDe(v)) });
    }
    const usados = new Set();
    for (const p of pares.sort((a, b) => a.dif - b.dif)) {
      if (mapa[p.v.id] || usados.has(p.n.id)) continue;
      mapa[p.v.id] = p.n.id;
      usados.add(p.n.id);
      cambios.push({ d, id: p.n.id, codigo: p.v.codigo, antes: SC.hhmm(horaDe(p.v)), ahora: p.n.etdTxt });
    }
  }
  if (!cambios.length) return cambios;
  const enDias = dias => {
    for (const x of Object.values(dias || {}))
      for (const f of x.filas || []) for (const a of f.asig || []) if (mapa[a.fid]) a.fid = mapa[a.fid];
  };
  enDias(rec.dias);
  (rec.hist || []).forEach(h => enDias(h.dias));
  for (const nv of rec.novedades || []) for (const c of nv.cambios || []) if (c.id && mapa[c.id]) c.id = mapa[c.id];
  rec.porAcomodar = cambios;
  return cambios;
}

// Al abrir una proyección recién recargada: los turnos automáticos se mueven con el vuelo; de los escritos a mano sale lo
// que ya no cabe, y nada queda encima de otro vuelo. Devuelve el texto para el aviso (vacío si no había nada).
function acomodarRecarga() {
  const l = APP.rec.porAcomodar;
  if (!l) return "";
  delete APP.rec.porAcomodar;
  const dias = [...new Set(l.map(x => x.d))].filter(d => APP.rec.vuelos[d]),
    ids = new Set(l.map(x => x.id));
  const n = devolverPiezas(dias, ids),
    ch = resolverChoques(dias, ids);
  for (const d of dias) if (siguiente(d)) sincronizarAnterior(siguiente(d));
  cacheVal = {};
  const bandeja = n + ch.bandeja.length;
  return `<p><b>${l.length} vuelo(s) cambiaron de hora</b> y conservaron su puesto en el sorteo y sus novedades.</p>
    ${bandeja ? `<p>${bandeja} posición(es) ya no cabían en su turno y volvieron a la bandeja.</p>` : ""}
    <ul class="nota">${l
      .slice(0, 12)
      .map(x => `<li>Día ${+x.d} · ${esc(x.codigo)}: ${esc(x.antes)} → ${esc(x.ahora)}</li>`)
      .join("")}${l.length > 12 ? `<li>y ${l.length - 12} más</li>` : ""}</ul>`;
}

// Junta lo leído de varios archivos cuando es la misma base y mes. Los días repetidos quedan con el último archivo; se
// devuelven para preguntar. brutos: [{ mes, base, dias, archivo }]
function juntarBrutos(brutos) {
  const out = [],
    por = {},
    repetidos = [];
  for (const b of brutos) {
    const k = `${b.base}|${b.mes}`,
      y = por[k];
    if (!y) {
      por[k] = Object.assign({}, b, { dias: Object.assign({}, b.dias) });
      out.push(por[k]);
      continue;
    }
    const dup = Object.keys(b.dias).filter(d => (b.dias[d] || []).length && (y.dias[d] || []).length);
    if (dup.length) repetidos.push({ base: b.base, mes: b.mes, dias: dup.sort(), archivo: b.archivo });
    for (const [d, vs] of Object.entries(b.dias)) if (vs.length || !y.dias[d]) y.dias[d] = vs;
    y.archivo = `${y.archivo} + ${b.archivo}`;
  }
  return { brutos: out, repetidos };
}

/* ---------------- personal de un equipo a otro ---------------- */
const soloLetras = x => SC.up(x || "").replace(/[^A-Z0-9Ñ]/g, "");

// Trae personas a una base: las que ya están (cédula, código o nombre) se actualizan y conservan su identidad de aquí.
// Devuelve { idDeAllá: idDeAquí }.
function traerPersonal(U, lista) {
  const aqui = personas(U),
    mapa = {},
    usadas = new Set();
  const busca = (p, k) => (soloLetras(p[k]) ? aqui.find(x => !usadas.has(x.id) && soloLetras(x[k]) === soloLetras(p[k])) : null);
  for (const p of lista || []) {
    const y =
      aqui.find(x => x.id === p.id && !usadas.has(x.id) && soloLetras(x.nombre) === soloLetras(p.nombre)) ||
      busca(p, "cedula") ||
      busca(p, "codigo") ||
      busca(p, "nombre");
    if (y) {
      const id = y.id;
      Object.assign(y, clon(p), { id });
      mapa[p.id] = id;
      usadas.add(id);
    } else {
      const n = clon(p);
      if (aqui.some(x => x.id === n.id)) n.id = uid();
      aqui.push(n);
      mapa[p.id] = n.id;
      usadas.add(n.id);
    }
  }
  return mapa;
}

// Cambia las identidades de las personas dentro de la programación de una proyección.
function cambiarPids(rec, mapa) {
  const g = rec.prog;
  if (!g) return;
  const id = x => mapa[x] || x;
  g.celdas = Object.fromEntries(Object.entries(g.celdas || {}).map(([k, v]) => [id(k), v]));
  for (const k of ["orden", "fuera"]) if (g[k]) g[k] = g[k].map(id);
  if (g.avisosDesc)
    g.avisosDesc = Object.fromEntries(
      Object.entries(g.avisosDesc).map(([k, v]) => {
        const i = k.lastIndexOf("|");
        return [id(k.slice(0, i)) + k.slice(i), v];
      })
    );
}

// Restricciones que llegan de otro equipo, con las personas de aquí; las que ya están no se repiten.
function traerRestricciones(U, lista, mapa) {
  const aqui = restriccionesTodas(U),
    firma = r => JSON.stringify([r.pid, r.tipo, r.a, r.b, r.n, r.aero, r.texto, r.cuando]);
  const ya = new Set(aqui.map(firma));
  for (const r of lista || []) {
    const n = Object.assign(clon(r), { id: uid(), pid: mapa[r.pid] || r.pid });
    if (!ya.has(firma(n))) {
      aqui.push(n);
      ya.add(firma(n));
    }
  }
}

// Respaldo de una proyección: todo lo suyo más el personal y las restricciones de su base.
const jsonRespaldo = rec =>
  JSON.stringify(
    Object.assign({}, rec, { equipo: { personas: personas(unidad(rec)), restricciones: restriccionesTodas(unidad(rec)) } })
  );

// Los últimos 7 días de la programación del mes anterior, para revisar el descanso y los días seguidos al empezar este mes.
// Quedan en memoria (APP.progAntes) y no cambian ninguno de los dos meses. Devuelve true si trajo algo.
function traerFinDeMes(rec, prev) {
  const celdas = {};
  let n = 0;
  const dias = Object.keys(prev.vuelos || {})
    .sort()
    .slice(-7);
  for (const [pid, suyas] of Object.entries((prev.prog || {}).celdas || {}))
    for (const d of dias) {
      const iso = fechaISO(prev.mes, d),
        c = suyas[iso];
      if (!c) continue;
      const f = c.fila && ((prev.dias[d] || {}).filas || []).find(x => x.id === c.fila),
        t = f ? f.horario : c.t;
      if (!t) continue;
      (celdas[pid] ||= {})[iso] = { t };
      n++;
    }
  APP.progAntes = { clave: rec.clave, celdas };
  return n > 0;
}

/* ---------------- la noche entre dos meses ---------------- */
// Turnos de vuelos del último día del mes anterior que pasan medianoche. Las percnotas y la carga no: esas salen de la
// ficha (capítulo 3). Una proyección congelada no se toca.
async function traerNochePrevia(rec) {
  let prev;
  try {
    prev = await DB.get(`${unidad(rec)}|${mesAnterior(rec.mes)}`);
  } catch (e) {
    return;
  }
  if (!prev || !prev.dias || APP.rec !== rec) return;
  if (traerFinDeMes(rec, prev) && !APP.ver) render();
  if (rec.congelada) return;
  const ult = Object.keys(prev.vuelos || {})
      .sort()
      .pop(),
    dia = ult && prev.dias[ult];
  if (!dia) return;
  const l = SC.turnosQueCruzan(dia, prev.cfg || SC.CONFIG_DEFECTO)
    .filter(x => !x.fijo)
    .map(x => ({ origen: x.origen, horario: x.horario, fijo: null }));
  if (JSON.stringify(l) === JSON.stringify(rec.nochePrevia || [])) {
    rec.nochePrevia = l;
    return;
  }
  rec.nochePrevia = l;
  sincronizarAnterior(diasDelMes()[0]);
  cacheVal = {};
  guardar();
  if (!APP.ver) render();
}
