/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 4 · Guardar, deshacer y avisar
   ──────────────────────────────────────────────────────────────────────────
   Cada cambio pasa por cambio(d, fn): copia el día para poder deshacer, recalcula horarios automáticos
   y guarda. También los avisos (toast) y los cuadros de diálogo.
   Usa:  APP y DB (capítulo 2).
   Deja: cambio(), guardar(), deshacer(), toast(), dialogo(), autoHorarios(), entradaTurno().
   ══════════════════════════════════════════════════════════════════════════ */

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
// Entrada del turno: se resta el margen de llegada (minutos que la persona entra antes de su primer vuelo, por base,
// 30 por defecto) y se lleva a la :00 o :30 anterior. Con 30: 06:00 → 05:30, 06:15 → 05:30, 06:30 → 06:00, 06:45 → 06:00.
const margenLlegada = () => { try { return Math.max(0, +turnosCfg().equilibrio.margen || 0); } catch (e) { return 30; } };
const entradaTurno = (m, margen = margenLlegada()) => Math.max(0, Math.floor((m - margen) / 30) * 30);
// Horario automático: una fila de turno sin horario escrito a mano toma su horario de las piezas que tiene.
// Entra en la hora en punto o la media hora anterior al primer vuelo (con margen: entradaTurno) y sale en la siguiente después del último
// (si el último termina a las 12:45, sale a las 13:00). Los turnos que armó la máquina no bajan de cfg().minHorasTurno. Si escribes el horario a mano, esa fila ya no cambia
// sola (f.horAuto = false); si lo borras, vuelve a calcularse. Percnotas, carga y filas ANTERIOR no se tocan.
const firmaFila = f => (f.asig || []).map(x => `${x.fid}:${x.k}`).sort().join(",");
function autoHorarios(d, dia) {
  if (dia.avance === "revisado") dia.avance = "armado";          // cambió algo en un día revisado: hay que volver a revisarlo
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
    // si a una fila armada por la máquina le pasan o le quitan vuelos, su "?" ya no es cierto: se borra, y el corte del
    // turno partido se vuelve a buscar (en la pausa más larga) con los vuelos que quedaron
    if (f.porque) {
      const fm = firmaFila(f);
      if (f.porqueFirma === undefined) f.porqueFirma = fm;
      else if (f.porqueFirma !== fm) { delete f.porque; delete f.porqueFirma; if (f.horPartido) delete f.horPartido.corte; }
    }
    if (SC.norm(f.horario || "") && !f.horAuto) continue;            // escrito a mano
    const ps = (f.asig || []).map(x => (pz[x.fid] || []).find(y => y.k === x.k)).filter(Boolean).sort((a, b) => a.ini - b.ini);
    if (!ps.length) { if (f.horAuto) { f.horario = ""; delete f.horAuto; delete f.horMin; delete f.horPartido; delete f.porque; delete f.porqueFirma; } continue; }
    // mínimo de horas solo en filas que armó la ubicación automática (f.horMin, en minutos); a mano no hay mínimo
    const minimo = f.horMin === true ? (cfg().minHorasTurno ?? 7) * 60 : (f.horMin || 0);
    let partido = null;
    if (f.horPartido) {                                             // turno partido: se corta donde lo dejó la máquina (o en la pausa más larga)
      let k = f.horPartido.corte !== undefined ? ps.findIndex(p => p.ini >= f.horPartido.corte) : -1;
      if (k <= 0) {
        let g = -1;
        for (let i = 1; i < ps.length; i++) { const gap = ps[i].ini - (Math.max(...ps.slice(0, i).map(p => p.fin)) + 1); if (gap > g) { g = gap; k = i; } }
        if (!(k > 0 && g * 15 >= (f.horPartido.pausaMin || 0))) k = -1;
      }
      if (k > 0) partido = [ps.slice(0, k), ps.slice(k)];
    }
    if (partido) {
      const [t1, t2] = partido.map(l => redondo(l[0].ini, Math.max(...l.map(p => p.fin)), 0));
      const mt = f.horPartido.minTramo || 0;
      // el primer tramo se alarga hacia atrás y el segundo hacia adelante, para no comerse la pausa
      if (t1[1] - t1[0] < mt) { t1[0] = Math.max(0, t1[1] - mt); if (t1[1] - t1[0] < mt) t1[1] = Math.min(t1[0] + mt, t2[0]); }   // antes de medianoche no se puede: hacia adelante
      if (t2[1] - t2[0] < mt) t2[1] = t2[0] + mt;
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

