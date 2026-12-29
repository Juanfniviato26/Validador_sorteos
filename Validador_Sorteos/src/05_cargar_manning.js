/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 5 · Cargar el manning
   ──────────────────────────────────────────────────────────────────────────
   Leer el Excel del manning, abrir una proyección (base + mes, o base + grupo de aerolíneas + mes) y
   cambiar entre proyecciones. Aquí viven los grupos de aerolíneas (cualquier base se puede dividir
   y el usuario escoge qué aerolíneas van juntas). Al final, la validación de un día con caché: val(d).
   Usa:  El núcleo (1) y el estado (2).
   Deja: cargarManning(), abrirRegistro(), gruposBase(), editorGrupos(), nombreUnidad(), val(d).
   ══════════════════════════════════════════════════════════════════════════ */

/* ─── Grupos de aerolíneas ─────────────────────────────────────────────────
   Cualquier base se puede trabajar completa o dividida en grupos de aerolíneas, y cada grupo es una
   proyección aparte con su propio manning, sorteo y programación. Qué aerolíneas van juntas lo decide el
   usuario y puede cambiar con el negocio (editorGrupos): hoy BOG trabaja COPA y WINGO, JETSMART y el resto;
   mañana puede ser JETSMART y COPA. Lo que es de cada grupo (puestos fijos, reglas especiales, turnos para
   ubicar y personal) se guarda con la llave "BASE#GRUPO" (unidad(), capítulo 2); lo que es de toda la base
   (esquemas, exclusiones, destinos) se comparte.
   Un grupo es { nombre, proyectos: "COPA, WINGO", resto, manual }. El grupo "resto" recibe las aerolíneas que
   no están en ningún otro: así una aerolínea nueva nunca se pierde. Si el usuario no le escribió un nombre
   (manual), el nombre se arma solo con sus aerolíneas al cambiarlas ("JETSMART y COPA"). GRUPOS_DEF son los de fábrica, mientras el usuario no los cambie. */
const GRUPOS_DEF = {
  BOG: [
    { nombre: "COPA y WINGO", proyectos: "COPA, WINGO, CARGUERO COPA" },
    { nombre: "JETSMART", proyectos: "JETSMART" },
    {
      nombre: "OTRAS AEROLÍNEAS",
      proyectos: "EMIRATES, VIVA, AEROLINEAS ARGENTINAS, CARGUERO AMERIJET, ARAJET, EUROPA, VOLARIS, GOL",
      resto: true
    }
  ],
  MDE: [
    { nombre: "COPA y WINGO", proyectos: "COPA, WINGO" },
    { nombre: "JETSMART Y OTRAS", proyectos: "JETSMART, EUROPA, VIVA, ARAJET", resto: true }
  ]
};

// "COPA y WINGO" → "COPA-WINGO": el nombre del grupo como clave, sin tildes ni signos.
const idGrupo = nombre =>
  SC.up(nombre)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\bY\b/g, "")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// Grupos de una base (lo guardado o los de fábrica); [] si la base se trabaja completa.
function gruposBase(base) {
  const B = SC.up(base),
    g = (APP.reglas.grupos || {})[B] ?? GRUPOS_DEF[B] ?? [];
  return g.map(x => Object.assign({}, x, { id: idGrupo(x.nombre) }));
}

// ¿A qué grupo de la base va una aerolínea? Por nombre (COPA cubre "COPA AIRLINES"); si no está en ninguno, al grupo resto.
function grupoDe(base, proyecto) {
  const gs = gruposBase(base),
    p = SC.up(proyecto).replace(/[\s.\-]/g, "");
  const g = gs.find(x =>
    String(x.proyectos)
      .split(",")
      .map(t => SC.up(t).replace(/[\s.\-]/g, ""))
      .filter(Boolean)
      .some(t => p.startsWith(t) || t.startsWith(p))
  );
  return (g || gs.find(x => x.resto) || gs[gs.length - 1] || {}).id;
}

// Nombre automático de un grupo con sus aerolíneas: "COPA y WINGO", "JETSMART, COPA y VIVA", "EMIRATES, VIVA y 6 más".
function nombreAuto(proyectos) {
  const l = String(proyectos).split(",").map(SC.up).filter(Boolean);
  if (!l.length) return "SIN AEROLÍNEAS";
  if (l.length <= 3) return l.length === 1 ? l[0] : `${l.slice(0, -1).join(", ")} y ${l[l.length - 1]}`;
  return `${l.slice(0, 2).join(", ")} y ${l.length - 2} más`;
}

// Editor de grupos de una base: una fila por aerolínea y una columna por grupo; cada aerolínea se marca en un
// solo grupo. Se abre desde la ficha (Grupos) o al cargar un manning. aerolineas: las que conviene mostrar
// (las del manning, las de los esquemas de la base y las que ya están en algún grupo). Devuelve true si guardó.
async function editorGrupos(base, aerolineas = []) {
  const B = SC.up(base);
  let gs = gruposBase(B).map(g => ({ nombre: g.nombre, proyectos: g.proyectos, resto: !!g.resto, manual: !!g.manual }));
  const enGrupos = gs.flatMap(g => String(g.proyectos).split(",").map(SC.up).filter(Boolean));
  const deEsquemas = (APP.reglas.reglas || []).filter(r => SC.up(r.base) === B).map(r => SC.up(r.proyecto));
  const aero = [...new Set([...aerolineas.map(SC.up), ...enGrupos, ...deEsquemas].filter(Boolean))].sort();
  const deQuien = a => gs.findIndex(g => String(g.proyectos).split(",").map(SC.up).includes(a));
  const pinta = () => {
    const c = $("#edGrupos");
    if (!c) return;
    c.innerHTML = !gs.length
      ? `<p><b>${esc(B)} se trabaja completa</b>: un solo sorteo con todas las aerolíneas.</p>`
      : `<div class="ed-grupos">` +
        `${gs
          .map(
            (g, i) =>
              `<div class="ed-g"><span class="ed-n">${i + 1}` +
              `</span>
            <input data-gnom="${i}" value="${esc(g.nombre)}" title="Nombre del grupo. Si no lo escribes, se pone solo con las aerolíneas que tiene.">
            <label title="Si llega una aerolínea que no está en ningún grupo (por ejemplo un charter), va a este grupo.">` +
              `<input type="radio" name="gResto" data-gresto="${i}" ${g.resto ? "checked" : ""}> recibe las nuevas</label>
            <button type="button" class="quitar-r" data-gquit="${i}" title="Quitar este grupo">×</button></div>`
          )
          .join("")}` +
        `</div>
        <div class="desliza" style="max-height:300px;margin-top:8px"><table class="t-edgr"><thead><tr>` +
        `<th>Aerolínea</th><th>Va en el grupo</th></tr></thead>
          <tbody>` +
        `${aero
          .map(a => {
            const q = deQuien(a);
            return (
              `<tr><td><b>${esc(a)}</b></td><td><select data-ga="${esc(a)}">` +
              `${q < 0 ? `<option value="-1" selected>— el que recibe las nuevas —</option>` : ""}${gs.map((g, i) => `<option value="${i}" ${q === i ? "selected" : ""}>${i + 1}. ${esc(g.nombre)}</option>`).join("")}` +
              `</select></td></tr>`
            );
          })
          .join("")}` +
        `</tbody></table></div>`;
    c.querySelectorAll("[data-ga]").forEach(
      r =>
        (r.onchange = () => {
          const a = r.dataset.ga,
            i = +r.value;
          gs.forEach((g, k) => {
            const antes = String(g.proyectos).split(",").map(SC.up).filter(Boolean),
              l = antes.filter(x => x !== a);
            if (k === i) l.push(a);
            g.proyectos = l.join(", ");
            // el nombre sigue a sus aerolíneas
            if (!g.manual && (k === i || antes.includes(a))) g.nombre = nombreAuto(g.proyectos);
          });
          pinta();
        })
    );
    c.querySelectorAll("[data-gnom]").forEach(
      x =>
        (x.onchange = () => {
          const g = gs[+x.dataset.gnom];
          g.nombre = SC.norm(x.value) || nombreAuto(g.proyectos);
          g.manual = !!SC.norm(x.value);
          pinta();
        })
    );
    c.querySelectorAll("[data-gquit]").forEach(
      x =>
        (x.onclick = () => {
          gs.splice(+x.dataset.gquit, 1);
          if (gs.length && !gs.some(g => g.resto)) gs[gs.length - 1].resto = true;
          pinta();
        })
    );
    c.querySelectorAll("[data-gresto]").forEach(
      x =>
        (x.onchange = () => {
          gs.forEach((g, k) => {
            g.resto = k === +x.dataset.gresto;
          });
        })
    );
  };
  const p = dialogo(
    `Grupos de aerolíneas de ${B}`,
    `<p>Escoge qué aerolíneas se trabajan juntas. Cada grupo tiene su propio sorteo, su propia programación, sus percnotas y sus reglas. Los cambios se ven la próxima vez que cargues el manning.</p>
    <div id="edGrupos">` +
      `</div>
    <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">` +
      `<button type="button" class="btn claro" id="edAdd">Agregar grupo</button>` +
      `<button type="button" class="btn claro" id="edSin">Trabajar ${esc(B)} completa</button>` +
      `${GRUPOS_DEF[B] ? `<button type="button" class="btn claro" id="edFab">Como estaba de fábrica</button>` : ""}` +
      `</div>`,
    [{ t: "Cancelar" }, { t: "Guardar grupos", prim: true }]
  );
  pinta();
  $("#edAdd").onclick = () => {
    gs.push({ nombre: "SIN AEROLÍNEAS", proyectos: "", resto: !gs.length });
    pinta();
  };
  $("#edSin").onclick = () => {
    gs = [];
    pinta();
  };
  const fab = $("#edFab");
  if (fab)
    fab.onclick = () => {
      gs = GRUPOS_DEF[B].map(g => Object.assign({ resto: false }, g));
      pinta();
    };
  if ((await p) !== 1) return false;
  const vacios = gs.filter(g => !SC.norm(g.proyectos) && !g.resto);
  gs = gs.filter(g => !vacios.includes(g));
  const ids = gs.map(g => idGrupo(g.nombre));
  if (new Set(ids).size !== ids.length) {
    toast("Dos grupos quedaron con el mismo nombre: cámbiale el nombre a uno.");
    return false;
  }
  (APP.reglas.grupos ||= {})[B] = gs;
  await guardarReglas();
  toast(gs.length ? `${B}: ${gs.length} grupos (${gs.map(g => g.nombre).join(" · ")}).` : `${B} se trabaja completa.`);
  return true;
}

// Nombre para mostrar de una unidad o de una clave de proyección: "BOG#COPA-WINGO|2026-11" → "BOG · COPA y WINGO".
function nombreUnidad(k) {
  const [b, g] = String(k).split("|")[0].split("#");
  if (!g) return b;
  const x = gruposBase(b).find(y => y.id === g);
  return `${b} · ${x ? x.nombre : g.replace(/-/g, " ")}`;
}

// Parte del nombre de los archivos: "BOG" o "BOG_COPA-WINGO".
const sufijoUnidad = (rec = APP.rec) => (rec.grupo ? `${SC.up(rec.base)}_${rec.grupo}` : SC.up(rec.base));

// Parte los vuelos de una base por grupo: { id: dias } (solo los grupos que tienen vuelos).
function partirPorGrupo(base, dias) {
  const out = {};
  for (const [d, l] of Object.entries(dias))
    for (const v of l) {
      const g = grupoDe(base, v.proyecto);
      ((out[g] ||= {})[d] ||= []).push(v);
    }
  return out;
}

/* ---------------- carga del manning ---------------- */
// Abre un archivo de Excel.
async function leerLibro(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  return wb;
}

// Convierte una hoja de ExcelJS en una matriz de valores planos (filas x columnas), la entrada de SC.leerManning.
function filasDeHoja(ws) {
  const filas = [];
  ws.eachRow({ includeEmpty: true }, (row, r) => {
    filas[r - 1] = row.values.slice(1);
  });
  return filas;
}

// Lee cada archivo y deja lo que encontró en brutos, lo que hay que avisar en avisos y lo que no abrió en fallidos.
async function leerManningDe(files, avisos, fallidos, brutos) {
  for (const file of files) {
    let wb;
    try {
      wb = await leerLibro(file);
    } catch (e) {
      fallidos.push(`${file.name} (no es un .xlsx)`);
      continue;
    }
    let datos = null,
      error = null;
    for (const ws of wb.worksheets) {
      try {
        datos = SC.leerManning(filasDeHoja(ws), SC.CONFIG_DEFECTO);
        break;
      } catch (e) {
        error = e;
      }
    }
    if (!datos) {
      fallidos.push(`${file.name} (${error ? error.message : "sin manning"})`);
      continue;
    }
    avisos.push(...datos.avisos);
    for (const [mes, bases] of Object.entries(datos.meses))
      for (const [base, dias] of Object.entries(bases)) brutos.push({ mes, base, dias, archivo: file.name });
  }
}

// Lista de bases y meses que trae el manning, para marcar cuáles abrir.
function htmlEscogerBases(files, opciones, ya, marcar) {
  const html =
    `<p>${files.length > 1 ? `Los ${files.length} archivos traen` : "El manning trae"} ${opciones.length} bases o grupos${new Set(opciones.map(o => o.mes)).size > 1 ? " o meses" : ""}. Marca las que te corresponden: cada una queda como una proyección aparte, las trabajas al tiempo cambiando de pestaña arriba y cada una se exporta en su propio Excel.</p>
      <label class="fila-f" style="margin-bottom:6px">` +
    `<input type="checkbox" id="opTodas"> <b>Marcar todas</b>` +
    `</label>
      <div id="opLista" style="max-height:300px;overflow:auto;border:1px solid var(--linea);border-radius:4px;padding:6px 8px">` +
    `${opciones
      .map(
        (o, i) =>
          `<label class="fila-f" style="padding:2px 0">` +
          `<input type="checkbox" data-op="${i}" ${marcar(o) ? "checked" : ""}> <b style="min-width:44px">` +
          `${esc(nombreUnidad(o.clave))}</b> ${esc(nombreMes(o.mes))}
         <small style="color:var(--suave)">` +
          `${Object.values(o.dias).flat().length} vuelos${files.length > 1 ? ` · ${esc(o.archivo)}` : ""}${ya.has(o.clave) ? " · ya tiene proyección" : ""}` +
          `</small></label>`
      )
      .join("")}` +
    `</div>
      <label class="fila-f" style="margin-top:10px">` +
    `<input type="checkbox" id="opRecordar" checked> Recordar las marcadas como mis bases (vendrán marcadas la próxima vez)</label>`;
  return html;
}

// Proyección de cada base escogida: la guardada con los vuelos nuevos, o una nueva.
function registrosDe(elegidos, previos, conservar) {
  const recs = elegidos.map((o, i) => {
    const rec =
      (conservar && previos[i]) ||
      Object.assign(
        { clave: o.clave, base: o.base, mes: o.mes, cfg: clon(SC.CONFIG_DEFECTO), dias: {}, hist: [] },
        o.grupo ? { grupo: o.grupo } : {}
      );
    if (!conservar && previos[i]) rec.hist = previos[i].hist || []; // el historial no se pierde al empezar de cero
    SC.recodificar(o.dias, Object.assign(clon(SC.CONFIG_DEFECTO), rec.cfg || {}));
    if (conservar && previos[i]) remapearVuelos(rec, o.dias); // vuelos que cambiaron de hora (capítulo 43)
    rec.vuelos = o.dias;
    rec.manning = { archivo: o.archivo, cargado: new Date().toISOString() };
    rec.cfg = Object.assign(clon(SC.CONFIG_DEFECTO), rec.cfg || {});
    SC.recodificar(rec.vuelos, rec.cfg);
    return rec;
  });
  return recs;
}

// Carga uno o varios manning a la vez (uno por base o uno nacional con varias bases).
async function cargarManning(entrada) {
  const files = [...(entrada instanceof File ? [entrada] : entrada)];
  if (!files.length) return;
  const porClave = {},
    avisos = [],
    fallidos = [];
  let brutos = []; // { mes, base, dias, archivo } tal como vienen
  await leerManningDe(files, avisos, fallidos, brutos);
  // la misma base y mes en dos archivos: se juntan; si comparten días se pregunta (capítulo 43)
  const J = juntarBrutos(brutos);
  brutos = J.brutos;
  if (
    J.repetidos.length &&
    (await dialogo(
      "Días repetidos en los archivos",
      `<p>Estos días vienen en más de un archivo. Se usan los vuelos del último y se dejan los del primero:</p>
     <ul>` +
        `${J.repetidos
          .map(
            x =>
              `<li><b>${esc(x.base)}` +
              `</b> · ${esc(nombreMes(x.mes))}: ${x.dias.length === 1 ? "día" : "días"} ${x.dias.map(Number).join(", ")}, de <b>` +
              `${esc(x.archivo)}</b></li>`
          )
          .join("")}` +
        `</ul>`,
      [{ t: "Cancelar" }, { t: "Usar el último", prim: true }]
    )) !== 1
  )
    return;
  // Opciones para abrir: la base completa, o una por grupo con vuelos (un manning ya dividido trae uno solo).
  // Se vuelven a calcular si el usuario cambia los grupos desde este mismo diálogo.
  const armarOpciones = () => {
    for (const k of Object.keys(porClave)) delete porClave[k];
    for (const { mes, base, dias, archivo } of brutos) {
      if (!gruposBase(base).length) {
        porClave[`${base}|${mes}`] = { clave: `${base}|${mes}`, mes, base, dias, archivo };
        continue;
      }
      for (const [g, dg] of Object.entries(partirPorGrupo(base, dias))) {
        const clave = `${base}#${g}|${mes}`;
        porClave[clave] = { clave, mes, base, grupo: g, dias: dg, archivo };
      }
    }
  };
  armarOpciones();
  if (fallidos.length) toast(`No pude leer: ${fallidos.join(", ")}`);
  const opciones = Object.values(porClave); // se recalculan si cambian los grupos
  if (!opciones.length) return;
  opciones.sort((a, b) => a.mes.localeCompare(b.mes) || a.clave.localeCompare(b.clave));
  const und = o => o.clave.split("|")[0];
  let elegidos = [opciones[0]];
  const mias = new Set((APP.reglas.misBases || []).map(SC.up));
  const basesArchivo = [...new Set(brutos.map(x => SC.up(x.base)))].sort();
  // Con una sola opción se abre directo; con varias se pregunta cuáles abrir (y se pueden cambiar los grupos).
  while (opciones.length > 1) {
    const ya = new Set(APP.claves || []);
    const marcar = o =>
      APP.marcarTodas
        ? true
        : mias.size
          ? mias.has(und(o)) || mias.has(SC.up(o.base))
          : ya.has(o.clave) || (APP.rec && unidad() === und(o));
    const html = htmlEscogerBases(files, opciones, ya, marcar);
    const p = dialogo(
      "Escoger bases",
      html +
        `<p class="nota">Si la base se trabaja por partes (por ejemplo COPA y WINGO aparte de JETSMART), con <b>Cambiar grupos</b> escoges qué aerolíneas van juntas.</p>`,
      [{ t: "Cancelar" }, { t: "Cambiar grupos…" }, { t: "Abrir las marcadas", prim: true }]
    );
    $("#opTodas").onchange = e =>
      $("#opLista")
        .querySelectorAll("input")
        .forEach(c => {
          c.checked = e.target.checked;
        });
    const r = await p;
    if (r === 1) {
      // cambiar grupos y volver a mostrar las opciones
      let b = basesArchivo[0];
      if (basesArchivo.length > 1) {
        const q = dialogo(
          "¿Qué base quieres dividir?",
          `<select id="edBase">${basesArchivo.map(x => `<option>${esc(x)}</option>`).join("")}</select>`,
          [{ t: "Cancelar" }, { t: "Seguir", prim: true }]
        );
        const sel = $("#edBase");
        let v = b;
        sel.onchange = () => {
          v = sel.value;
        };
        if ((await q) !== 1) continue;
        b = v;
      }
      const aero = [
        ...new Set(
          brutos
            .filter(x => SC.up(x.base) === b)
            .flatMap(x =>
              Object.values(x.dias)
                .flat()
                .map(v => v.proyecto)
            )
        )
      ];
      if (await editorGrupos(b, aero)) {
        armarOpciones();
        opciones.splice(0, opciones.length, ...Object.values(porClave));
        opciones.sort((a, c) => a.mes.localeCompare(c.mes) || a.clave.localeCompare(c.clave));
        elegidos = [opciones[0]];
      }
      continue;
    }
    if (r !== 2) return;
    const marcadas = [...$("#opLista").querySelectorAll("input:checked")].map(c => opciones[+c.dataset.op]);
    if (!marcadas.length) {
      toast("No marcaste ninguna base.");
      return;
    }
    elegidos = marcadas;
    if ($("#opRecordar").checked) {
      APP.reglas.misBases = [...new Set(marcadas.map(und))];
      guardarReglas();
    }
    break;
  }
  if (opciones.length === 1 && (APP.reglas.misBases || []).length && !mias.has(und(opciones[0]))) {
    APP.reglas.misBases = [...APP.reglas.misBases, und(opciones[0])];
    guardarReglas();
  }
  if (APP.rec) {
    clearTimeout(tGuardar);
    await guardar(true);
    if (!elegidos.some(o => o.clave === APP.rec.clave)) await excelPendiente();
  } // lo que estabas haciendo queda guardado antes de abrir la otra base
  let previos = await Promise.all(elegidos.map(o => DB.get(o.clave)));
  if (previos.some(p => p && p.congelada)) {
    // una proyección congelada no se cambia recargando el manning
    const cong = elegidos.filter((o, i) => previos[i] && previos[i].congelada);
    await dialogo(
      "Proyección congelada",
      `<p>${cong.map(o => `<b>${esc(nombreUnidad(o.clave))}</b> · ${esc(nombreMes(o.mes))}`).join(", ")} ${cong.length === 1 ? "está congelada" : "están congeladas"}: el manning no se cargó ahí. Para cambiarla, ábrela y descongélala primero.</p>`,
      [{ t: "Entendido", prim: true }]
    );
    const deja = elegidos.map((o, i) => !(previos[i] && previos[i].congelada));
    elegidos = elegidos.filter((o, i) => deja[i]);
    previos = previos.filter((p, i) => deja[i]);
    if (!elegidos.length) return;
  }
  const antesDe = previos[0] ? clon(previos[0]) : null; // para poder deshacer la carga
  let conservar = true;
  if (previos.some(Boolean)) {
    const nombres = elegidos
      .filter((o, i) => previos[i])
      .map(o => `<b>${esc(nombreUnidad(o.clave))}</b> · ${esc(nombreMes(o.mes))}`)
      .join(", ");
    const r = await dialogo(
      "Ya hay proyecciones guardadas",
      `<p>Ya existe una proyección de ${nombres}.</p>
       <p class="nota">` +
        `<b>Conservar</b>: los vuelos se actualizan con este manning y los turnos que ya armaste se quedan. Si un vuelo cambió de hora, conserva su puesto. Si ya no viene en el manning, te avisa en rojo.</p>
       <p class="nota">` +
        `<b>Empezar de cero</b>: se borra <b>todo</b> lo de ese mes: sorteo, programación de personas, novedades, tránsitos, charter y copias de la operación. El personal y el historial se conservan.</p>`,
      [{ t: "Cancelar" }, { t: "Empezar de cero" }, { t: "Conservar asignaciones", prim: true }]
    );
    if (r <= 0) return;
    conservar = r === 2;
  }
  const recs = registrosDe(elegidos, previos, conservar);
  for (const rec of recs.slice(1)) {
    rec.actualizado = new Date().toISOString();
    await DB.put(rec);
  }
  const aviso = abrirRegistro(recs[0]);
  if (antesDe) {
    APP.undo.push({ rec: antesDe });
    render();
  }
  await guardar(true);
  if (aviso)
    await dialogo("Manning actualizado", aviso + (antesDe ? `<p class="nota">Si no era lo que querías, usa Deshacer.</p>` : ""), [
      { t: "Entendido", prim: true }
    ]);
  if (recs.length > 1)
    toast(
      `${recs.length} proyecciones cargadas: ${recs.map(r => nombreUnidad(r.clave)).join(", ")}. Cambia en las pestañas de arriba.`
    );
  else if (avisos.length) toast(avisos[0]);
}

// Deja lista una proyección al abrirla: valores por defecto y migraciones, charter, reglas, días, puestos fijos y filas ANTERIOR.
function prepararRegistro(rec) {
  rec.cfg = Object.assign(clon(SC.CONFIG_DEFECTO), rec.cfg || {});
  rec.cfg.pintarSalida = false; // la franja de salida nunca se pinta (cuadrícula del Excel)
  if (!rec.cfg.filasV2) {
    if (rec.cfg.filasPorDia === 40) rec.cfg.filasPorDia = 30;
    rec.cfg.filasV2 = true;
  } // el valor por defecto pasó de 40 a 30
  rec.hist ||= [];
  rec.dias ||= {};
  APP.rec = rec;
  APP.ver = null;
  APP.comparar = null;
  aplicarCharters(rec);
  aplicarNovedades(rec);
  aplicarReglas();
  for (const d of diasDelMes()) {
    diaDe(d, rec.dias);
  }
  aplicarFijos(rec);
  for (const d of diasDelMes()) sincronizarAnterior(d);
}

// Abre una proyección en pantalla (limpia deshacer y selección) y la dibuja.
function abrirRegistro(rec, dia = "RES") {
  prepararRegistro(rec);
  APP.undo = [];
  APP.marcado = null;
  APP.sel = null;
  const aviso = acomodarRecarga(); // vuelos que cambiaron de hora al recargar (capítulo 43)
  APP.dia = /^\d+$/.test(dia) && !rec.vuelos[dia] ? "RES" : dia;
  render();
  refrescarClaves();
  avisarVentanas(true); // las otras ventanas pasan a la base que se abrió
  traerNochePrevia(rec); // turnos de noche del último día del mes anterior (capítulo 43)
  return aviso;
}

/* ---------------- varias bases: selector de la barra ---------------- */
// Vuelve a leer qué proyecciones hay guardadas en este navegador.
async function refrescarClaves() {
  try {
    APP.claves = (await DB.claves()).sort();
  } catch (e) {
    APP.claves = [];
  }
  pintarCtx();
}

// "2026-11" → "nov 2026".
const mesCorto = m => {
  const [y, mm] = m.split("-");
  return new Date(Date.UTC(+y, +mm - 1, 15)).toLocaleDateString("es-CO", { month: "short", year: "numeric", timeZone: "UTC" });
};

// Barra superior: base y mes abiertos, modo (proyección o historial) y pestañas de las otras proyecciones guardadas.
function pintarCtx() {
  const ctx = $("#ctx");
  if (!APP.rec) {
    ctx.textContent = enInicio() ? "Sin manning cargado" : "";
    return;
  }
  const todas = [...new Set([...(APP.claves || []), APP.rec.clave])].sort(
    (a, b) => a.split("|")[1].localeCompare(b.split("|")[1]) || a.localeCompare(b)
  );
  const variosMeses = new Set(todas.map(k => k.split("|")[1])).size > 1;
  const etq = k => {
    const m = k.split("|")[1];
    return variosMeses ? `${nombreUnidad(k)} · ${mesCorto(m)}` : nombreUnidad(k);
  };
  const modo = APP.ver ? "viendo historial" : "proyección";
  const mismoMes = todas.filter(k => k.endsWith("|" + APP.rec.mes));
  if (mismoMes.length > 1 && mismoMes.length <= 10) {
    ctx.innerHTML =
      `<span class="pest-bases">` +
      `${mismoMes.map(k => `<button class="${k === APP.rec.clave ? "act" : ""}" data-rec="${esc(k)}">${esc(nombreUnidad(k))}</button>`).join("")}` +
      `</span>
      ${
        variosMeses
          ? `<select id="selRec" title="Otros meses">` +
            `${todas.map(k => `<option value="${esc(k)}" ${k === APP.rec.clave ? "selected" : ""}>${esc(etq(k))}</option>`).join("")}` +
            `</select>`
          : ""
      } ${esc(nombreMes(APP.rec.mes))} · ${modo}`;
    ctx.querySelectorAll("[data-rec]").forEach(b => (b.onclick = () => cambiarRegistro(b.dataset.rec)));
  } else
    ctx.innerHTML =
      todas.length > 1
        ? `<select id="selRec" title="Cambiar de base">` +
          `${todas.map(k => `<option value="${esc(k)}" ${k === APP.rec.clave ? "selected" : ""}>${esc(etq(k))}</option>`).join("")}` +
          `</select> · ${esc(nombreMes(APP.rec.mes))} · ${modo}`
        : `<b>${esc(nombreUnidad(APP.rec.clave))}</b> · ${esc(nombreMes(APP.rec.mes))} · ${modo}`;
  const sel = $("#selRec");
  if (sel) sel.onchange = e => cambiarRegistro(e.target.value);
}

// Guarda la proyección actual y abre otra (clic en la pestaña de otra base).
async function cambiarRegistro(clave) {
  if (APP.rec && clave === APP.rec.clave) return;
  const dia = APP.dia;
  clearTimeout(tGuardar);
  await guardar(true);
  await excelPendiente();
  const r = await DB.get(clave);
  if (r) abrirRegistro(r, dia);
  else {
    toast("No encontré esa proyección.");
    refrescarClaves();
  }
}

// "2026-11" → "noviembre de 2026".
const nombreMes = m => {
  const [y, mm] = m.split("-");
  return new Date(Date.UTC(+y, +mm - 1, 15)).toLocaleDateString("es-CO", { month: "long", year: "numeric", timeZone: "UTC" });
};

const fechaHora = iso => (iso ? new Date(iso).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" }) : "—");

// Día de la semana de una fecha, en corto.
const diaSemana = (mes, d) => {
  const [y, m] = mes.split("-");
  return DIAS_SEM[new Date(Date.UTC(+y, +m - 1, +d)).getUTCDay()];
};

/* ---------------- validación con caché por render ---------------- */
let cacheVal = {};
// Validación del día d con caché: se calcula una vez por render con SC.validarDia.
// La validación de un día se guarda mientras no cambie nada de lo que la decide: los vuelos (APP.verVuelos sube
// cada vez que se recalculan), las filas del día y la configuración. Así abrir la Programación o el Resumen no
// vuelve a validar los 30 días después de cada cambio, solo el que se tocó.
const memoVal = {};

// La validación de un día (capítulo 1), guardada en memoria: solo se vuelve a calcular si algo del día cambió.
function val(d) {
  if (cacheVal[d]) return cacheVal[d];
  return medir("validar día", () => {
    const dia = diaDe(d),
      vs = vuelosDia(d);
    const firma = `${APP.rec.clave}|${APP.ver ? "H" + (APP.ver.id || APP.ver.cuando || "") : ""}|${APP.verVuelos || 0}|${vs.length}|${JSON.stringify(cfg())}|${JSON.stringify(dia)}`;
    const m = memoVal[d];
    cacheVal[d] = m && m.firma === firma ? m.res : SC.validarDia(vs, dia, cfg());
    memoVal[d] = { firma, res: cacheVal[d] };
    return cacheVal[d];
  });
}
