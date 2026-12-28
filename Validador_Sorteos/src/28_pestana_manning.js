/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 28 · Pestaña Manning
   ──────────────────────────────────────────────────────────────────────────
   El manning de la proyección abierta, como el Excel de la macro: una fila por vuelo con su esquema y el número
   de personas en cada cuadrito de 15 min, ya con las reglas de la Ficha y las novedades aplicadas. Solo para ver:
   un número se cambia corrigiendo el esquema en la Ficha. Filtros: fechas (desde y hasta), origen (las
   proyecciones del mismo mes: escoger otra la abre) y proyectos (Todos o los que se escojan, uno o varios). Con un solo día sale la fila TOTAL por cuadrito.
   Para no trabar la pantalla se pintan hasta 400 vuelos; "Mostrar más" pinta otros 400.
   Usa:  APP.rec.vuelos (v.need, el mismo que valida el sorteo), colorProyecto(), cambiarRegistro() (capítulo 5).
   Deja: renderManning().
   ══════════════════════════════════════════════════════════════════════════ */

// Pestaña Manning: los vuelos con sus números pintados cada 15 minutos. Solo es para ver.
function renderManning(main) {
  const rec = APP.rec,
    dias = diasDelMes();
  const f = (APP.manF ||= {});
  if (f.clave !== rec.clave) Object.assign(f, { clave: rec.clave, desde: dias[0], hasta: dias[0], proys: [], max: 400 });
  if (!dias.includes(f.desde)) f.desde = dias[0];
  if (!dias.includes(f.hasta) || f.hasta < f.desde) f.hasta = f.desde;
  const todos = [];
  for (const d of dias)
    if (d >= f.desde && d <= f.hasta)
      for (const v of [...(rec.vuelos[d] || [])].sort((a, b) => (a.etd ?? 0) - (b.etd ?? 0))) todos.push({ d, v });
  const proys = [...new Set(dias.flatMap(d => (rec.vuelos[d] || []).map(v => v.proyecto)))].sort();
  f.proys = (f.proys || []).filter(x => proys.includes(x)); // proyectos escogidos (vacío = todos)
  const lista = todos.filter(x => !f.proys.length || f.proys.includes(x.v.proyecto));
  const unDia = f.desde === f.hasta;
  // origen: las proyecciones del mismo mes (cada una es una base o un grupo de una base)
  const delMes = [...new Set([...(APP.claves || []), rec.clave])].filter(k => k.split("|")[1] === rec.mes).sort();
  const [y, m] = rec.mes.split("-").map(Number);
  const fecha = d => `${d}/${String(m).padStart(2, "0")}/${y}`;
  const opD = sel =>
    dias.map(d => `<option value="${d}" ${d === sel ? "selected" : ""}>${diaSemana(rec.mes, d)} ${+d}</option>`).join("");
  const tot = new Array(SC.NF).fill(0);
  const filas = lista
    .slice(0, f.max)
    .map(({ d, v }) => {
      const need = v.cancelado || v.excluido ? [] : v.need || [];
      const col = colorProyecto(v.proyecto),
        E = v.etd == null ? -1 : v.etd % 15 >= 2 ? Math.floor(v.etd / 15) : Math.floor(v.etd / 15) - 1;
      let celdas = "";
      for (let s = 0; s < SC.NF; s++) {
        const n = need[s] || 0;
        if (unDia) tot[s] += n;
        celdas += n ? `<td class="c ${s === E ? "etd" : ""}" style="background:${col}">${n}</td>` : `<td class="c"></td>`;
      }
      const esq = v.regla ? String(v.regla).split("·").pop().trim() : "del archivo";
      const marca = v.cancelado ? "Cancelado" : v.excluido ? "No cuenta en la base" : `Esquema ${esq}`;
      return (
        `<tr class="${v.cancelado ? "cancel" : v.excluido ? "excl" : ""}" title="${esc(marca)}"><td>${fecha(d)}</td>` +
        `<td>` +
        `${esc(v.codigo)}</td><td><b>${esc(v.proyecto)}</b></td><td class="num">${esc(v.etdTxt || "")}</td><td>` +
        `${esc(v.origen || rec.base)}</td><td>${esc(v.destino || "")}</td>${celdas}</tr>`
      );
    })
    .join("");
  let cab = "";
  for (let s = 0; s < SC.NF; s++) cab += `<th class="h ${s % 4 ? "" : "en"}">${SC.hhmm(s * 15)}</th>`;
  const fTot =
    unDia && lista.length
      ? `<tr class="tot"><td colspan="6">TOTAL de personas que pide el manning</td>` +
        `${tot.map(n => `<td class="c">${n || ""}</td>`).join("")}</tr>`
      : "";
  main.innerHTML =
    `${avisoHist()}<div class="cab-dia"><h2>Manning de ${esc(nombreUnidad(rec.clave))} · ${esc(nombreMes(rec.mes))}` +
    `</h2><span class="sub">Solo para ver. Los números salen de las reglas de la Ficha, con las novedades aplicadas: para cambiar uno, corrige el esquema en la Ficha.</span>` +
    `</div>
    <div class="panel"><div class="man-filtros">
      <label>Desde <select id="manDesde">${opD(f.desde)}</select></label><label>Hasta <select id="manHasta">` +
    `${opD(f.hasta)}</select></label>
      <span class="sep"></span><span>Origen</span>` +
    `${delMes
      .map(
        k =>
          `<button class="chip-f ${k === rec.clave ? "act" : ""}" data-manorig="${esc(k)}">${esc(nombreUnidad(k))}` + `</button>`
      )
      .join("")}
      <span class="sep">` +
    `</span><span>Proyectos</span>` +
    `<button class="chip-f ${!f.proys.length ? "act" : ""}" data-manproy="" aria-pressed="${!f.proys.length}">Todos</button>` +
    `${proys
      .map(
        p =>
          `<button class="chip-f ${f.proys.includes(p) ? "act" : ""}" data-manproy="${esc(p)}" aria-pressed="${f.proys.includes(p)}" title="Clic para agregar o quitar este proyecto">` +
          `${esc(p)}</button>`
      )
      .join("")}
      <span style="flex:1">` +
    `</span><span class="sub">` +
    `${lista.length} vuelo${lista.length === 1 ? "" : "s"}${lista.length > f.max ? ` · se ven ${f.max}` : ""}</span>` +
    `</div>
      <div class="desliza" style="max-height:70vh;overflow:auto"><table class="t-man"><thead><tr><th>Fecha</th>` +
    `<th>Vuelo</th><th>Proyecto</th><th>ETD</th><th>Origen</th><th>Destino</th>${cab}</tr></thead>
        <tbody>` +
    `${filas || `<tr><td colspan="6" class="sub" style="padding:10px">No hay vuelos con estos filtros.</td></tr>`}${fTot}` +
    `</tbody></table>` +
    `</div>
      ${
        lista.length > f.max
          ? `<div style="padding:10px 12px">` +
            `<button class="btn claro" id="manMas">Mostrar ${Math.min(400, lista.length - f.max)} más</button></div>`
          : ""
      }
      <p class="sub" style="padding:0 12px 10px;margin:0">El cuadrito con borde es donde cae la salida (como en la macro: si sale en punto o 1 min después, es el anterior). Los cancelados y los que no cuentan en la base salen sin números; pasa el mouse por un vuelo para ver su esquema.</p>` +
    `</div>`;
  bindAvisoHist();
  const re = () => render();
  $("#manDesde").onchange = e => {
    f.desde = e.target.value;
    if (f.hasta < f.desde) f.hasta = f.desde;
    f.max = 400;
    re();
  };
  $("#manHasta").onchange = e => {
    f.hasta = e.target.value;
    if (f.hasta < f.desde) f.desde = f.hasta;
    f.max = 400;
    re();
  };
  document.querySelectorAll("[data-manproy]").forEach(
    b =>
      (b.onclick = () => {
        const x = b.dataset.manproy;
        if (!x) f.proys = [];
        else f.proys = f.proys.includes(x) ? f.proys.filter(y => y !== x) : [...f.proys, x];
        if (f.proys.length === proys.length) f.proys = []; // todos marcados = Todos
        f.max = 400;
        re();
      })
  );
  document.querySelectorAll("[data-manorig]").forEach(
    b =>
      (b.onclick = () => {
        if (b.dataset.manorig !== rec.clave) cambiarRegistro(b.dataset.manorig);
      })
  );
  const mas = $("#manMas");
  if (mas)
    mas.onclick = () => {
      f.max += 400;
      re();
    };
}
