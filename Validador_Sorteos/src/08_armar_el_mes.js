/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 8 · Armar el mes
   ──────────────────────────────────────────────────────────────────────────
   Copiar a cada día el sorteo del mismo día de la semana anterior, para no empezar de cero.
   Usa:  cambio() (4) y las piezas del núcleo.
   Deja: armarMes().
   ══════════════════════════════════════════════════════════════════════════ */

/* ======================= ARMAR EL MES DESDE LA SEMANA ANTERIOR ======================= */
// Cada día toma el sorteo del mismo día de la semana anterior (el 9 toma el 2; del 1 al 7 se toma la
// última semana del mes anterior). Se copian horarios y posiciones; los estados no se copian.
// Lo nuevo queda "por asignar" para ubicarlo a mano.
const fechaISO = (mes, d) => `${mes}-${String(d).padStart(2, "0")}`;

// Suma n días a una fecha ISO "AAAA-MM-DD".
function sumarDias(iso, n) {
  const t = new Date(iso + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

const mesAnterior = mes => sumarDias(mes + "-01", -1).slice(0, 7);
const normH = h => SC.up(h).replace(/\s+/g, "");
const numS = n => String(n);

// "Plantilla" de un día: filas con su horario, sus vuelos (por número) y sus textos sin vuelos.
function plantillaDeRegistro(rec, d) {
  const dia = rec.dias && rec.dias[d];
  if (!dia) return null;
  const vs = rec.vuelos[d] || [];
  const porId = Object.fromEntries(vs.map(v => [v.id, v]));
  const filas = dia.filas.map(f => {
    const ant = SC.up(f.marca) === "ANTERIOR",
      vuelos = [],
      textos = {};
    const etq = f.fijo ? normH(f.fijo.etiqueta) : null;
    for (const a of f.asig || []) {
      const v = porId[a.fid];
      if (v) vuelos.push({ num: numS(v.num), etd: v.etd, k: a.k, codigo: v.codigo });
    }
    for (const [sk, t] of Object.entries(f.texto || {})) {
      const nums = SC.numerosCelda(t);
      if (!nums.length) {
        if (normH(t) !== etq) textos[sk] = t;
        continue;
      }
      for (const n of nums)
        if (!vuelos.some(x => x.num === numS(n))) {
          const v = vs.find(x => numS(x.num) === numS(n));
          vuelos.push({ num: numS(n), etd: v ? v.etd : null, k: null, codigo: v ? v.codigo : numS(n) });
        }
    }
    return {
      auto: f.horAuto ? { horMin: f.horMin, horPartido: f.horPartido ? clon(f.horPartido) : undefined } : null,
      ant,
      horario: f.horario || "",
      fijoClave: f.fijo && !ant ? f.fijo.clave : null,
      horarioDia: f.fijo && !ant ? f.fijo.horarioDia || null : null,
      vuelos,
      textos
    };
  });
  // cuadritos ajustados a mano ese día: por número de vuelo y posición
  const ajustes = [];
  for (const v of vs)
    for (const [k2, a] of Object.entries(rec.ajustes || {})) {
      const pre = `${d}|${claveV(v)}|`;
      if (k2.startsWith(pre)) ajustes.push({ num: numS(v.num), codigo: v.codigo, k: +k2.slice(pre.length), a: clon(a) });
    }
  return {
    ajustes,
    quitados: (dia.fijosQuitados || []).slice(),
    filasDia: dia.filasDia || null,
    filas,
    vuelos: vs.filter(v => !v.excluido).map(v => ({ num: numS(v.num), etd: v.etd, codigo: v.codigo }))
  };
}

// Lee un Excel de sorteo (hojas 01, 02…, columna HORARIOS en la fila 1, manning en A:F) → { "AAAA-MM-DD": plantilla }
async function plantillasDeExcel(file, mesSupuesto) {
  const wb = await leerLibro(file);
  const out = {};
  const fj = fijosBase(unidad()).filter(fijoValido);
  for (const ws of wb.worksheets) {
    const nombre = ws.name.trim();
    if (!/^\d{1,2}$/.test(nombre)) continue;
    let hc = null;
    ws.getRow(1).eachCell((cel, c) => {
      if (SC.up(SC.valorCelda(cel.value)) === "HORARIOS") hc = c;
    });
    if (!hc) continue;
    let iso = null;
    const vuelos = [],
      filas = [];
    let vacias = 0;
    for (let r = 2; r <= ws.rowCount && vacias < 3; r++) {
      const row = ws.getRow(r);
      const txt = c => SC.norm(SC.valorCelda(row.getCell(c).value));
      // manning de la hoja (A:F)
      const fv = row.getCell(1).value,
        nv = txt(2);
      if (nv) {
        const n = SC.numeroDe(nv) ?? (/^\d+$/.test(nv) ? parseInt(nv, 10) : null);
        if (n !== null) vuelos.push({ num: numS(n), etd: SC.aMinutos(row.getCell(4).value), codigo: nv });
        if (!iso && fv) {
          const f = SC.aFecha(fv);
          if (f) iso = f;
        }
      }
      // sorteo
      const consec = txt(hc - 2);
      let horario = row.getCell(hc).value;
      horario = horario instanceof Date || typeof horario === "number" ? SC.hhmm(SC.aMinutos(horario)) : txt(hc);
      const texto = {};
      for (let s = 0; s < NF; s++) {
        const t = txt(hc + 1 + s);
        if (t) texto[s] = t;
      }
      if (!nv && !consec && !horario && !Object.keys(texto).length) {
        vacias++;
        continue;
      }
      vacias = 0;
      if (!consec && !horario && !Object.keys(texto).length) continue;
      const ant = SC.up(consec) === "ANTERIOR";
      const vs = [],
        textos = {};
      let fijoClave = null;
      const h = SC.leerHorario(horario, false, cfg());
      const tieneEtq = z => Object.values(texto).some(t => normH(t) === normH(SC.up(z.etiqueta) || z.tipo));
      const x =
        ant || !h.valido
          ? null
          : fj.find(z => h.horas.length === 2 && aMin(z.inicio) === h.horas[0] && aMin(z.fin) === h.horas[1] && tieneEtq(z)) ||
            fj.find(z => z.tipo === "CARGA" && tieneEtq(z)) ||
            null;
      for (const [sk, t] of Object.entries(texto)) {
        const nums = SC.numerosCelda(t);
        if (!nums.length) {
          if (!fj.some(z => normH(t) === normH(SC.up(z.etiqueta) || z.tipo))) textos[sk] = t;
          continue;
        }
        for (const n of nums) {
          const y = vs.find(y => y.num === numS(n));
          if (y) y.largo++;
          else vs.push({ num: numS(n), etd: null, k: null, ini: inicialTexto(t, n), codigo: t, largo: 1 });
        }
      }
      if (x) {
        const usados = filas.filter(f => f.fijoId === x.id).length;
        fijoClave = `${x.id}#${usados}`;
      }
      const horarioDia = x && normH(horario) !== normH(horarioFijo(x)) ? horario : null;
      filas.push({ ant, horario, fijoClave, fijoId: x ? x.id : null, horarioDia, vuelos: vs, textos });
    }
    const pl = { filas, vuelos };
    pl.filas.forEach(f =>
      f.vuelos.forEach(y => {
        const v = vuelos.find(z => z.num === y.num);
        if (v) {
          y.etd = v.etd;
          y.codigo = v.codigo;
        }
      })
    );
    out[iso || fechaISO(mesSupuesto, nombre)] = pl;
  }
  return out;
}

// ¿El día todavía no tiene ningún turno de vuelos?
const diaSinTrabajo = dia =>
  !dia.filas.some(f => SC.up(f.marca) !== "ANTERIOR" && !f.fijo && (f.horario || f.asig.length || Object.keys(f.texto).length));

// ¿la posición dura lo mismo (± 15 min) que en el Excel de donde se copia? Sin ese dato, cualquiera sirve.
const dura = (p, y) => !y.largo || Math.abs(p.slots.length - y.largo) <= 1;

// Arma el mes copiando cada día del mismo día de la semana anterior (d−7); primero la semana 1 desde el mes anterior.
async function armarMes() {
  if (!APP.rec || soloLectura()) return;
  const mesAnt = mesAnterior(APP.rec.mes);
  const prev = await DB.get(`${unidad()}|${mesAnt}`); // mismo grupo del mes anterior
  const html =
    `<p>Cada día se arma con el sorteo del mismo día de la semana anterior: el 9 toma el 2, el 16 toma el 9… Del 1 al 7 se toma la última semana de ${esc(nombreMes(mesAnt))}.</p>
    <p>` +
    `<b>Sorteo de ${esc(nombreMes(mesAnt))} para la primera semana</b>` +
    `</p>
    ${
      prev
        ? `<label class="fila-f">` +
          `<input type="radio" name="fte" value="rec" checked> La proyección de ${esc(nombreMes(mesAnt))} guardada aquí</label>`
        : ""
    }
    <label class="fila-f">` +
    `<input type="radio" name="fte" value="xls" ${prev ? "" : "checked"}> El Excel del sorteo de ${esc(nombreMes(mesAnt))}: <input type="file" id="fArmarXls" accept=".xlsx,.xlsm" style="max-width:240px">` +
    `</label>
    <p style="margin-top:12px"><b>Qué días armar</b></p>
    <label class="fila-f">` +
    `<input type="radio" name="cuales" value="semana" checked> Solo la primera semana (del 1 al 7)</label>
    <label class="fila-f">` +
    `<input type="radio" name="cuales" value="vacios"> Todos los días que no tienen turnos</label>
    <label class="fila-f">` +
    `<input type="radio" name="cuales" value="todos"> Todos los días (reemplaza lo que haya)</label>
    <p class="nota">Recomendado: arma la primera semana, corrígela y después arma "todos los días que no tienen turnos". Así cada semana sale de una semana ya corregida y los errores no se repiten en todo el mes.</p>
    <p class="nota">Se copian los turnos y los vuelos de cada persona. Si un vuelo cambió de hora, se corre a su hora nueva. Los vuelos nuevos, y los que ya no caben en su turno, quedan por poner para que los ubiques tú. Los estados (D, INC…) no se copian.</p>`;
  if (
    (await dialogo(`Armar ${nombreMes(APP.rec.mes)} desde la semana anterior`, html, [
      { t: "Cancelar" },
      { t: "Armar el mes", prim: true }
    ])) !== 1
  )
    return;
  const usarRec = prev && document.querySelector('input[name="fte"]:checked').value === "rec";
  const cuales = document.querySelector('input[name="cuales"]:checked').value,
    todos = cuales === "todos";
  let fuente = {},
    desc;
  if (usarRec) {
    prepararFuenteRegistro(prev, fuente);
    desc = `proyección de ${nombreMes(mesAnt)}`;
  } else {
    const file = $("#fArmarXls").files[0];
    const faltaSemana1 = diasDelMes()
      .slice(0, 7)
      .some(d => todos || diaSinTrabajo(diaDe(d)));
    if (!file && faltaSemana1) {
      toast("Para la primera semana escoge el Excel del sorteo del mes anterior.");
      return;
    }
    if (!file) {
      fuente = {};
      desc = "la semana anterior de este mes";
    } else
      try {
        fuente = await plantillasDeExcel(file, mesAnt);
      } catch (e) {
        console.error(e);
        toast("No pude leer ese Excel.");
        return;
      }
    if (file && !Object.keys(fuente).length) {
      toast("Ese Excel no tiene hojas de día (01, 02…) con la columna HORARIOS.");
      return;
    }
    if (file) desc = file.name;
  }
  toast("Armando el mes…");
  await new Promise(r => setTimeout(r, 30));
  APP.antesArmado = {
    dias: clon(APP.rec.dias),
    prog: APP.rec.prog ? clon(APP.rec.prog) : null,
    ajustes: clon(APP.rec.ajustes || {}),
    armado: APP.rec.armado ? clon(APP.rec.armado) : null
  };
  const informe = {};
  const lista = diasDelMes();
  for (const d of lista) {
    if (cuales === "semana" && lista.indexOf(d) > 6) break;
    if (!todos && !diaSinTrabajo(diaDe(d))) continue;
    informe[d] = armarDia(d, fuente);
  }
  aplicarFijos();
  for (const d of lista) sincronizarAnterior(d);
  APP.rec.armado = {
    fuente: desc,
    fecha: new Date().toISOString(),
    dias: Object.assign(APP.rec.armado && !todos ? APP.rec.armado.dias : {}, informe)
  };
  APP.undo = [];
  cacheVal = {};
  await guardar(true);
  APP.dia = "RES";
  render();
  const n = Object.keys(informe).length;
  toast(n ? `Armados ${n} días desde ${desc}. Revisa la tabla de cambios en el resumen.` : "No había días vacíos para armar.");
}

// Convierte cada día de la proyección guardada del mes anterior en plantilla (la fuente para armar la semana 1).
function prepararFuenteRegistro(prev, fuente) {
  // la proyección guardada del mes anterior, con sus fijos y reglas como están hoy
  for (const d of Object.keys(prev.vuelos || {})) {
    const pl = plantillaDeRegistro(prev, d);
    if (pl) fuente[fechaISO(prev.mes, d)] = pl;
  }
}

// Copia los turnos del día fuente. Los puestos fijos y lo del día anterior no: se generan solos.
function copiarTurnosDe(src, dia, pares) {
  if (src.quitados && src.quitados.length) dia.fijosQuitados = src.quitados.slice();
  else delete dia.fijosQuitados;
  if (src.filasDia) dia.filasDia = src.filasDia;
  else delete dia.filasDia;
  for (const sf of src.filas) {
    if (sf.ant || sf.fijoClave) continue;
    if (SC.esOjt(sf.horario)) continue; // la capacitación es de ese día: no se copia
    if (!sf.horario && !sf.vuelos.length && !Object.keys(sf.textos).length) continue;
    const f = Object.assign(filaVacia(), { horario: sf.horario, texto: { ...sf.textos } });
    if (sf.auto) {
      // horario automático: sigue siéndolo, y se mueve con sus vuelos
      f.horAuto = true;
      if (sf.auto.horMin !== undefined) f.horMin = sf.auto.horMin;
      if (sf.auto.horPartido) f.horPartido = sf.auto.horPartido;
    }
    dia.filas.push(f);
    pares.push([sf, f]);
  }
}

// Junta cada puesto fijo y cada fila ANTERIOR del día fuente con la suya de este día.
function emparejarFijasYAnteriores(src, inf, dia, pares) {
  // 2. emparejar puestos fijos y filas ANTERIOR
  for (const sf of src.filas)
    if (!sf.ant && sf.fijoClave) {
      const f = dia.filas.find(x => x.fijo && SC.up(x.marca) !== "ANTERIOR" && x.fijo.clave === sf.fijoClave);
      if (f && sf.horarioDia) {
        f.fijo.horarioDia = sf.horarioDia;
        f.horario = sf.horarioDia;
      }
      if (f) pares.push([sf, f]);
      else sf.vuelos.forEach(y => inf.noCaben.push({ codigo: y.codigo, motivo: "su puesto fijo ya no está configurado" }));
    }
  const usadasAnt = new Set();
  for (const sf of src.filas)
    if (sf.ant && !SC.esOjt(sf.horario) && (sf.vuelos.length || Object.keys(sf.textos).length)) {
      const f = dia.filas.find(x => SC.up(x.marca) === "ANTERIOR" && !usadasAnt.has(x) && normH(x.horario) === normH(sf.horario));
      if (f) {
        usadasAnt.add(f);
        if (!f.fijo) Object.assign(f.texto, sf.textos);
        pares.push([sf, f]);
      } else
        sf.vuelos.forEach(y => inf.noCaben.push({ codigo: y.codigo, motivo: `la fila ANTERIOR ${sf.horario} ya no existe` }));
    }
}

// Pone los vuelos en las filas copiadas: primero cada quien toma su misma posición y luego se reparten las que faltan.
// Lo que ya no cabe queda anotado en inf.
function ponerVuelosCopiados(inf, pares, vs, usadas, cabeAuto) {
  for (const exacta of [true, false])
    for (const [sf, f] of pares) {
      const ant = SC.up(f.marca) === "ANTERIOR";
      const h = SC.leerHorario(f.horario, ant, cfg());
      for (const y of sf.vuelos) {
        if (y.lista) continue;
        const cand = vs
          .filter(v => numS(v.num) === y.num && !f.asig.some(a => a.fid === v.id))
          .sort((a, b) => Math.abs((a.etd ?? 0) - (y.etd ?? 0)) - Math.abs((b.etd ?? 0) - (y.etd ?? 0)));
        const fl = cand.find(v => v.codigo === y.codigo) || cand[0];
        if (!fl) continue; // vuelo retirado: se informa abajo
        // la percnota, de otras aerolíneas solo cuando salió su avión
        const llevaP = p => !f.fijo || SC.puedeFijo(f.fijo, fl, p, h, vs);
        if (!SC.piezas(fl).some(llevaP)) {
          if (!exacta) inf.noCaben.push({ codigo: fl.codigo, motivo: `${f.fijo.etiqueta} no lleva ${fl.proyecto}` });
          continue;
        }
        const libres = SC.piezas(fl)
          .filter(
            p =>
              !usadas.has(`${fl.id}|${p.k}`) &&
              (!exacta || p.k === y.k || (y.k === null && y.ini && inicialPos(fl, p.k) === y.ini && dura(p, y))) &&
              llevaP(p)
          )
          .sort((a, b) => (b.k === y.k) - (a.k === y.k) || dura(b, y) - dura(a, y));
        if (!libres.length) continue; // el esquema pide menos personas: la posición sobra
        const p = libres.find(p => (f.horAuto ? cabeAuto(f, sf, p) : h.valido && SC.cabeTurno(h, p.slots)));
        if (!p) {
          if (!exacta) inf.noCaben.push({ codigo: fl.codigo, motivo: `ya no cabe en el turno ${f.horario || "sin horario"}` });
          continue;
        }
        // no puede quedar encima de otro vuelo de la misma fila; un cuadrito compartido sí se acepta, como en el sorteo
        // (capítulo 31)
        const choca = f.asig
          .map(a => {
            const o = vs.find(v => v.id === a.fid);
            const q = o && SC.piezas(o).find(z => z.k === a.k);
            return q ? [o, q] : null;
          })
          .find(x => x && Math.min(x[1].fin, p.fin) - Math.max(x[1].ini, p.ini) + 1 > CRUCE_MAX);
        if (choca) {
          if (!exacta)
            inf.noCaben.push({ codigo: fl.codigo, motivo: `se cruza con ${choca[0].codigo} en el turno ${f.horario}` });
          continue;
        }
        f.asig.push({ fid: fl.id, k: p.k });
        usadas.add(`${fl.id}|${p.k}`);
        y.lista = true;
      }
    }
}

// Qué cambió frente al día fuente: vuelos nuevos, retirados y con otra hora.
function anotarCambiosDeVuelos(src, inf, vs) {
  // 5. qué cambió frente al día fuente
  const antes = new Map(src.vuelos.map(v => [v.num, v]));
  const ahora = new Map(vs.map(v => [numS(v.num), v]));
  for (const [n, v] of ahora) {
    if (!antes.has(n)) inf.nuevos.push(v.codigo);
    else {
      const a = antes.get(n);
      if (a.etd !== null && v.etd !== null && a.etd !== v.etd) inf.hora.push([v.codigo, SC.hhmm(a.etd), SC.hhmm(v.etd)]);
    }
  }
  for (const [n, a] of antes) if (!ahora.has(n)) inf.retirados.push(a.codigo || n);
}

// Arma un día desde la plantilla de d−7: copia filas, empareja vuelos por número y ETD más cercano, y anota
// nuevos, retirados, cambios de hora y piezas que no caben.
function armarDia(d, fuente) {
  const iso = fechaISO(APP.rec.mes, d),
    isoSrc = sumarDias(iso, -7);
  const src = isoSrc.slice(0, 7) === APP.rec.mes ? plantillaDeRegistro(APP.rec, isoSrc.slice(8)) : fuente[isoSrc];
  const inf = { desde: isoSrc, nuevos: [], retirados: [], hora: [], noCaben: [], personas: [] };
  if (!src) {
    inf.sinFuente = true;
    return inf;
  }
  const dia = diaDe(d),
    filasAntes = dia.filas;
  // 1. turnos del día (sin ANTERIOR ni puestos fijos, que se generan solos)
  const pares = [];
  dia.filas = [];
  copiarTurnosDe(src, dia, pares);
  aplicarFijos();
  // día 1: los turnos del último día del mes anterior que pasan medianoche
  if (isoSrc.slice(0, 7) !== APP.rec.mes && d === diasDelMes()[0]) {
    const ayer = fuente[sumarDias(iso, -1)];
    if (ayer)
      for (const sf of ayer.filas) {
        if (sf.ant || sf.fijoClave || !sf.horario) continue;
        if (SC.leerHorario(sf.horario, false, cfg()).cruza)
          dia.filas.unshift(Object.assign(filaVacia(), { marca: "ANTERIOR", horario: sf.horario }));
      }
  }
  sincronizarAnterior(d);
  emparejarFijasYAnteriores(src, inf, dia, pares);
  // 3. cuadritos ajustados a mano: los de este día se cambian por los del día copiado
  const aj = (APP.rec.ajustes ||= {});
  for (const k2 of Object.keys(aj)) if (k2.startsWith(d + "|")) delete aj[k2];
  for (const x of src.ajustes || []) {
    const v = vuelosDia(d)
      .filter(v => numS(v.num) === x.num)
      .sort((a, b) => (b.codigo === x.codigo) - (a.codigo === x.codigo))[0];
    if (v) aj[claveAjuste(d, v, x.k)] = clon(x.a);
  }
  aplicarReglas();
  // 4. posiciones: cada vuelo que sigue en el manning cae en las franjas de su ETD nuevo. Primero cada quien toma la
  //    misma posición que tenía; después, con lo que quede, las que ya no existen o no caben.
  const vs = vuelosDia(d).filter(v => !v.cancelado),
    usadas = new Set(),
    maxAuto = turnosCfg().normal.max * 60;
  const piezaEn = a => {
    const o = vs.find(v => v.id === a.fid),
      q = o && SC.piezas(o).find(z => z.k === a.k);
    return q ? { o, q } : null;
  };
  // turno automático: ¿el turno sigue siendo posible con esta posición? (sin pasar del máximo; el partido, de 16 h en total)
  const cabeAuto = (f, sf, p) => {
    const l = [
        ...f.asig
          .map(piezaEn)
          .filter(Boolean)
          .map(x => x.q),
        p
      ],
      a = entradaTurno(Math.min(...l.map(x => x.ini)) * 15),
      b = Math.ceil(((Math.max(...l.map(x => x.fin)) + 1) * 15) / 30) * 30;
    const t = tiempos(sf.horario),
      antes = t ? t.fin - t.ini : 0;
    return b - a <= Math.max(f.horPartido ? 16 * 60 : maxAuto, antes);
  };
  ponerVuelosCopiados(inf, pares, vs, usadas, cabeAuto);
  // la pausa se vuelve a buscar con las horas de hoy
  for (const f of dia.filas) if (f.horPartido && inf.desde) delete f.horPartido.corte;
  if (limpiarAjustes(d)) aplicarReglas();
  autoHorarios(d, dia);
  ordenarDia(dia);
  conservarPersonas(d, filasAntes, dia.filas, inf);
  anotarCambiosDeVuelos(src, inf, vs);
  return inf;
}

// Al rehacer un día, cada persona de la programación conserva su turno si hoy hay uno igual (mismo puesto fijo o mismo
// horario). Las demás quedan en inf.personas: su turno ya no está.
function conservarPersonas(d, antes, ahora, inf) {
  const g = APP.rec.prog;
  if (!g || !g.celdas) return;
  const iso = fechaISO(APP.rec.mes, d),
    libres = new Set(ahora.filter(f => !esAnt(f) && f.horario)),
    nuevo = {};
  const tipo = f => (f.fijo ? f.fijo.tipo : "VUELO"),
    viejas = antes.filter(f => !esAnt(f));
  const con = new Set(
    [
      ...Object.values(g.celdas).map(c => (c[iso] || {}).fila),
      ...Object.keys(g.quitados || {})
        .filter(k => k.startsWith(iso + "|"))
        .map(k => k.slice(iso.length + 1))
    ].filter(Boolean)
  );
  const toma = (f, ok) => {
    const x = [...libres].find(ok);
    if (x) {
      nuevo[f.id] = x.id;
      libres.delete(x);
    }
  };
  for (const f of viejas)
    if (con.has(f.id)) {
      const x = [...libres].find(z => z.id === f.id);
      if (x) {
        nuevo[f.id] = x.id;
        libres.delete(x);
      }
    }
  for (const f of viejas) if (con.has(f.id) && !nuevo[f.id] && f.fijo) toma(f, z => z.fijo && z.fijo.clave === f.fijo.clave);
  for (const f of viejas)
    if (con.has(f.id) && !nuevo[f.id]) toma(f, z => tipo(z) === tipo(f) && normH(z.horario) === normH(f.horario));
  for (const [pid, c] of Object.entries(g.celdas)) {
    const x = c[iso];
    if (!x || !x.fila) continue;
    if (nuevo[x.fila]) x.fila = nuevo[x.fila];
    else {
      const f = viejas.find(z => z.id === x.fila);
      inf.personas.push({ nombre: (personas().find(p => p.id === pid) || {}).nombre || pid, horario: f ? f.horario : "" });
    }
  }
  for (const k of Object.keys(g.quitados || {}))
    if (k.startsWith(iso + "|")) {
      const v = nuevo[k.slice(iso.length + 1)];
      if (v) {
        delete g.quitados[k];
        g.quitados[`${iso}|${v}`] = true;
      }
    }
}

// Devuelve los días a como estaban antes del último armado (APP.antesArmado).
async function deshacerArmado() {
  if (!APP.antesArmado) return;
  if (
    (await dialogo("Deshacer el armado", "<p>Los días vuelven a como estaban antes de armar el mes.</p>", [
      { t: "Cancelar" },
      { t: "Deshacer", prim: true }
    ])) !== 1
  )
    return;
  APP.rec.dias = APP.antesArmado.dias;
  APP.rec.armado = APP.antesArmado.armado;
  APP.rec.ajustes = APP.antesArmado.ajustes;
  if (APP.antesArmado.prog) APP.rec.prog = APP.antesArmado.prog;
  APP.antesArmado = null;
  aplicarReglas();
  for (const d of diasDelMes()) sincronizarAnterior(d);
  APP.undo = [];
  cacheVal = {};
  await guardar(true);
  render();
  toast("Armado deshecho.");
}

// Informe del armado de todo el mes (por día: nuevos, retirados, cambios de hora, no caben).
function htmlCambiosMes() {
  const a = APP.rec.armado;
  if (!a) return "";
  const ds = Object.keys(a.dias).sort();
  const fmt = iso => {
    const t = new Date(iso + "T00:00:00Z");
    return t.toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  };
  const filas = ds
    .map(d => {
      const x = a.dias[d];
      return (
        `<tr data-dia="${d}"><td>${diaSemana(APP.rec.mes, d)} ${+d}</td><td>` +
        `${x.sinFuente ? `<span class="malo">sin sorteo del ${esc(fmt(x.desde))}</span>` : esc(fmt(x.desde))}</td>
      <td class="num">${x.nuevos.length || ""}</td><td class="num">${x.retirados.length || ""}</td>` +
        `<td class="num">${x.hora.length || ""}</td><td class="num ${x.noCaben.length ? "malo" : ""}">` +
        `${x.noCaben.length || ""}</td></tr>`
      );
    })
    .join("");
  return (
    `<div class="panel" style="margin-bottom:14px">` +
    `<h3>Cambios al armar el mes <span>desde ${esc(a.fuente)} · ${esc(fechaHora(a.fecha))}</span></h3>
    <div class="desliza" style="max-height:340px"><table class="resumen" id="tCambiosMes"><thead><tr>` +
    `<th>Día</th><th>Tomado de</th><th>Vuelos nuevos</th><th>Retirados</th><th>Cambio de hora</th>` +
    (`<th>Posiciones que no cupieron</th></tr></thead>
    <tbody>${filas || `<tr><td colspan="6" style="color:var(--suave)">No se armó ningún día.</td></tr>`}` +
      `</tbody>`) +
    `</table></div>
    <div style="padding:8px 12px;display:flex;gap:8px">` +
    `${APP.antesArmado ? `<button class="btn claro" id="bDeshacerArmado">Deshacer el armado</button>` : ""}` +
    `<button class="btn claro" id="bOcultarCambios">Ocultar esta tabla</button></div></div>`
  );
}

// Informe del armado del día abierto, en la vista del día.
function htmlCambiosDia(d) {
  const x = APP.rec.armado && APP.rec.armado.dias[d];
  if (!x || x.sinFuente) return "";
  const li = [];
  if (x.retirados.length)
    li.push(`<b>Ya no están en el manning:</b> ${esc(x.retirados.join(", "))}. Sus posiciones se quitaron.`);
  if (x.noCaben.length) {
    const g = new Map();
    x.noCaben.forEach(n => {
      const k = n.codigo + "|" + n.motivo;
      g.set(k, (g.get(k) || 0) + 1);
    });
    li.push(
      `<b>No cupieron:</b> ${[...g]
        .map(([k, n]) => {
          const [c, m] = k.split("|");
          return `${esc(c)}${n > 1 ? ` ×${n}` : ""} (${esc(m)})`;
        })
        .join("; ")}. Quedaron por asignar.`
    );
  }
  if ((x.personas || []).length)
    li.push(
      `<b>Personas cuyo turno cambió:</b> ${x.personas.map(p => `${esc(p.nombre)}${p.horario ? ` (${esc(p.horario)})` : ""}`).join(", ")}. Revísalas en la programación.`
    );
  if (x.nuevos.length) li.push(`<b>Vuelos nuevos:</b> ${esc(x.nuevos.join(", "))}. Quedaron por asignar.`);
  if (x.hora.length) li.push(`<b>Cambio de hora:</b> ${x.hora.map(h => `${esc(h[0])} ${h[1]}→${h[2]}`).join(", ")}.`);
  if (!li.length) li.push("Sin cambios de vuelos frente a ese día.");
  return (
    `<div class="cambios-dia"><b>Armado desde el ${esc(x.desde.slice(8))}/${esc(x.desde.slice(5, 7))}</b><ul>` +
    `${li.map(t => `<li>${t}</li>`).join("")}</ul></div>`
  );
}
