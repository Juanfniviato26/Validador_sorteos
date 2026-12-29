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
  if (VENTANA.P) {
    VENTANA.P.origen = window;
    return VENTANA.P.guardar(inmediato);
  } // otra ventana: guarda la original
  if (!APP.rec) return;
  recortarDeshacer();
  avisarVentanas();
  clearTimeout(tGuardar);
  const f = async () => {
    APP.rec.actualizado = new Date().toISOString();
    try {
      await DB.put(APP.rec);
      $("#guardado").textContent = "Guardada " + new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
      respaldoCarpeta(APP.rec);
      autoExcel(APP.rec);
      if (!(APP.claves || []).includes(APP.rec.clave)) refrescarClaves();
    } catch (e) {
      $("#guardado").textContent = "No se pudo guardar";
      console.error(e);
    }
  };
  if (inmediato) {
    tGuardar = null;
    return f();
  }
  $("#guardado").textContent = "Guardando…";
  tGuardar = setTimeout(() => {
    tGuardar = null;
    f();
  }, 700);
}

/* ---------------- cambios con deshacer ---------------- */
// La única puerta para cambiar un día: guarda una copia para deshacer, hace el cambio (fn), recalcula los horarios
// automáticos y lo que pasa a la noche siguiente, guarda y vuelve a pintar.
function cambio(d, fn) {
  if (soloLectura()) {
    toast(APP.ver ? "Estás viendo el historial: es solo lectura." : AVISO_CONGELADA);
    return;
  }
  APP.undo.push({
    d,
    ajustes: clon(APP.rec.ajustes || {}),
    dia: clon(diaDe(d, APP.rec.dias)),
    sig: siguiente(d) ? clon(diaDe(siguiente(d), APP.rec.dias)) : null
  });
  if (APP.undo.length > 60) APP.undo.shift();
  soltarRepetidas(diaDe(d, APP.rec.dias)); // recuerda cuáles eran OJT antes del cambio
  fn(diaDe(d, APP.rec.dias));
  if (limpiarAjustes(d)) {
    aplicarReglas();
    cacheVal = {};
  } // posición que salió del sorteo: vuelve a su esquema
  autoHorarios(d, diaDe(d, APP.rec.dias));
  if (siguiente(d)) sincronizarAnterior(siguiente(d));
  guardar();
  render();
}

// Margen de llegada de la base: minutos que la persona entra antes de su primer vuelo (30 si no se ha cambiado).
const margenLlegada = () => {
  try {
    return Math.max(0, +turnosCfg().equilibrio.margen || 0);
  } catch (e) {
    return 30;
  }
};

// Entrada del turno: se resta el margen de llegada y se lleva a la :00 o :30 anterior, sin bajar de las 00:00.
// Con 30 minutos: 06:00 → 05:30, 06:15 → 05:30, 06:30 → 06:00, 06:45 → 06:00.
const entradaTurno = (m, margen = margenLlegada()) => Math.max(0, Math.floor((m - margen) / 30) * 30);

// Huella de los vuelos de una fila: si cambia, la explicación "?" de la máquina ya no sirve.
const firmaFila = f =>
  (f.asig || [])
    .map(x => `${x.fid}:${x.k}`)
    .sort()
    .join(",");

// Un turno que deja de ser OJT no puede quedarse con posiciones que ya tiene otra persona: esas salen de su fila.
function soltarRepetidas(dia) {
  for (const f of dia.filas) {
    if (SC.esOjt(f.horario)) f.ojt = true;
    else if (f.ojt) {
      delete f.ojt;
      const otra = a =>
        dia.filas.some(x => x !== f && !SC.esOjt(x.horario) && (x.asig || []).some(b => b.fid === a.fid && b.k === a.k));
      f.asig = (f.asig || []).filter(a => !otra(a));
    }
  }
}

// Horario automático: una fila de turno sin horario escrito a mano toma su horario de las piezas que tiene.
// Entra en la hora en punto o la media hora anterior al primer vuelo (con margen: entradaTurno) y sale en la siguiente
// después del último (si el último termina a las 12:45, sale a las 13:00). Los turnos que armó la máquina no bajan de
// cfg().minHorasTurno. Si escribes el horario a mano, esa fila ya no cambia sola (f.horAuto = false); si lo borras,
// vuelve a calcularse. Percnotas, carga y filas ANTERIOR no se tocan.
function autoHorarios(d, dia) {
  if (dia.avance === "revisado") dia.avance = "armado"; // cambió algo en un día revisado: hay que volver a revisarlo
  const pz = {};
  for (const v of vuelosDia(d)) pz[v.id] = SC.piezas(v);
  const redondo = (a, b, minimo) => {
    // franjas a..b -> [entrada, salida] en minutos, a :00/:30
    let ini = entradaTurno(a * 15),
      fin = Math.ceil(((b + 1) * 15) / 30) * 30;
    if (minimo && fin - ini < minimo) {
      if (ini + minimo <= 1440) fin = ini + minimo;
      else {
        fin = Math.max(fin, 1440);
        ini = Math.max(0, fin - minimo);
      }
    }
    return [ini, fin];
  };
  const txt = ([a, b]) => `${SC.hhmm(a)} A ${SC.hhmm(b % 1440)}`;
  soltarRepetidas(dia);
  for (const f of dia.filas) {
    if (f.fijo || SC.up(f.marca) === "ANTERIOR") continue;
    // si a una fila armada por la máquina le pasan o le quitan vuelos, su "?" ya no es cierto: se borra, y el corte del
    // turno partido se vuelve a buscar (en la pausa más larga) con los vuelos que quedaron
    if (f.porque) {
      const fm = firmaFila(f);
      if (f.porqueFirma === undefined) f.porqueFirma = fm;
      else if (f.porqueFirma !== fm) {
        delete f.porque;
        delete f.porqueFirma;
        if (f.horPartido) delete f.horPartido.corte;
      }
    }
    if (SC.norm(f.horario || "") && !f.horAuto) continue; // escrito a mano
    const ps = (f.asig || [])
      .map(x => (pz[x.fid] || []).find(y => y.k === x.k))
      .filter(Boolean)
      .sort((a, b) => a.ini - b.ini);
    if (!ps.length) {
      if (f.horAuto) {
        f.horario = "";
        delete f.horAuto;
        delete f.horMin;
        delete f.horPartido;
        delete f.porque;
        delete f.porqueFirma;
      }
      continue;
    }
    // mínimo de horas solo en filas que armó la ubicación automática (f.horMin, en minutos); a mano no hay mínimo
    const minimo = f.horMin === true ? (cfg().minHorasTurno ?? 7) * 60 : f.horMin || 0;
    let partido = null;
    if (f.horPartido) {
      // turno partido: se corta donde lo dejó la máquina (o en la pausa más larga)
      let k = f.horPartido.corte !== undefined ? ps.findIndex(p => p.ini >= f.horPartido.corte) : -1;
      if (k <= 0) {
        let g = -1;
        for (let i = 1; i < ps.length; i++) {
          const gap = ps[i].ini - (Math.max(...ps.slice(0, i).map(p => p.fin)) + 1);
          if (gap > g) {
            g = gap;
            k = i;
          }
        }
        if (!(k > 0 && g * 15 >= (f.horPartido.pausaMin || 0))) k = -1;
      }
      if (k > 0) partido = [ps.slice(0, k), ps.slice(k)];
    }
    if (partido) {
      const [t1, t2] = partido.map(l => redondo(l[0].ini, Math.max(...l.map(p => p.fin)), 0));
      const mt = f.horPartido.minTramo || 0;
      // el primer tramo se alarga hacia atrás y el segundo hacia adelante, para no comerse la pausa
      if (t1[1] - t1[0] < mt) {
        t1[0] = Math.max(0, t1[1] - mt);
        if (t1[1] - t1[0] < mt) t1[1] = Math.min(t1[0] + mt, t2[0]);
      } // antes de medianoche no se puede: hacia adelante
      if (t2[1] - t2[0] < mt) t2[1] = t2[0] + mt;
      if (t2[0] < t1[1]) t2[0] = t1[1]; // que el segundo tramo no empiece antes de que termine el primero
      f.horario = `${txt(t1)} ${txt(t2)}`;
    } else f.horario = txt(redondo(ps[0].ini, Math.max(...ps.map(p => p.fin)), minimo));
    f.horAuto = true;
  }
}

// Al soltar un vuelo en una fila con horario escrito a mano (o traído del día anterior o de un Excel) que no lo
// alcanza a cubrir, el horario se amplía lo justo: entra con el margen de llegada antes del vuelo y sale en la media hora
// siguiente a que termine. Nunca se acorta lo escrito. Devuelve el horario nuevo, o null si ya lo cubría.
function ampliarHorario(d, f, fid, k) {
  if (!f || f.fijo || SC.up(f.marca) === "ANTERIOR" || f.horAuto || !SC.norm(f.horario || "") || SC.esOjt(f.horario)) return null;
  const h = SC.leerHorario(f.horario, false, cfg());
  if (!h.valido || !(h.horas.length === 2 || h.horas.length === 4)) return null;
  const fl = vuelosDia(d).find(x => x.id === fid),
    p = fl && SC.piezas(fl).find(x => x.k === k);
  if (!p || p.slots.every(sl => SC.enTurno(h, sl))) return null;
  const ini = entradaTurno(p.ini * 15),
    fin = Math.ceil(((p.fin + 1) * 15) / 30) * 30;
  // tramos en minutos corridos (la salida después de la entrada)
  const tr = [];
  for (let i = 0; i < h.horas.length; i += 2) {
    let a = h.horas[i],
      b = h.horas[i + 1];
    if (tr.length && a < tr[0][0]) a += 1440; // el segundo tramo empieza después de medianoche
    if (b <= a) b += 1440;
    tr.push([a, b]);
  }
  // se amplía el tramo más cercano al vuelo
  const dist = ([a, b]) => (fin < a ? a - fin : ini > b ? ini - b : 0);
  const t = tr.reduce((m, x) => (dist(x) < dist(m) ? x : m), tr[0]);
  const na = Math.min(t[0], ini),
    nb = Math.max(t[1], fin);
  if (nb - na > 16 * 60) return null; // no tiene sentido (p. ej. vuelo de madrugada en un turno de noche)
  t[0] = na;
  t[1] = nb;
  if (tr.length === 2 && tr[0][1] > tr[1][0]) {
    tr[0][1] = Math.max(tr[0][1], tr[1][1]);
    tr.pop();
  } // los tramos se juntaron
  f.horario = tr.map(([a, b]) => `${SC.hhmm(a % 1440)} A ${SC.hhmm(b % 1440)}`).join(" ");
  return f.horario;
}

// Deshace el último cambio guardado en APP.undo (un día del sorteo, la programación, las reglas o los charter).
function deshacer() {
  const u = APP.undo.pop();
  if (!u) return;
  if (u.rec) {
    DB.put(u.rec).then(() => {
      abrirRegistro(u.rec);
      toast("Se deshizo la carga del archivo.");
    });
    return;
  } // recargar el manning o restaurar (capítulo 43)
  if (u.prog) {
    APP.rec.prog = u.prog;
    if (u.reglas) {
      APP.reglas = u.reglas;
      guardarReglas();
    }
    APP.dia = "PROG";
    guardar();
    render();
    return;
  } // reglas: Borrar programación del mes también devuelve el personal
  if (u.reglas) {
    // personal sin mes abierto, o reglas importadas
    APP.reglas = u.reglas;
    APP.dia = u.dia || "PROG";
    guardarReglas();
    if (APP.rec) {
      aplicarReglas();
      aplicarFijos();
      for (const d of diasDelMes()) sincronizarAnterior(d);
      cacheVal = {};
      guardar();
    }
    render();
    return;
  }
  if (u.todo) {
    APP.rec.charters = u.todo.charters;
    APP.rec.dias = u.todo.dias;
    if (u.novedades) APP.rec.novedades = u.novedades;
    if (u.transitos) APP.rec.transitos = u.transitos;
    if (u.ajustes) APP.rec.ajustes = u.ajustes;
    if (u.progDia) APP.rec.prog = u.progDia;
    prepararRegistro(APP.rec);
    APP.dia = u.todo.dia;
    cacheVal = {};
    guardar();
    render();
    return;
  }
  if (u.ajustes) {
    APP.rec.ajustes = u.ajustes;
    aplicarReglas();
    cacheVal = {};
  } // cuadritos ajustados a mano
  APP.rec.dias[u.d] = u.dia;
  if (u.sig && siguiente(u.d)) APP.rec.dias[siguiente(u.d)] = u.sig;
  APP.dia = u.en || u.d; // un turno agregado desde la Programación se deshace sin salir de ella
  guardar();
  render();
}

// El día siguiente dentro del mes, o undefined si es el último.
const siguiente = d => {
  const ds = diasDelMes();
  const i = ds.indexOf(d);
  return i >= 0 && i < ds.length - 1 ? ds[i + 1] : null;
};

/* ---------------- avisos y diálogos ---------------- */
// Aviso corto abajo de la pantalla, que se va solo.
function toast(t, ms = 3200) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = t;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

// Cuadro de diálogo: muestra el HTML y los botones; devuelve una promesa con el índice del botón (−1 si se cerró).
function dialogo(titulo, html, botones) {
  return new Promise(ok => {
    const dlg = $("#dlg");
    $("#dlgCuerpo").innerHTML = `<h3>${esc(titulo)}</h3>${html}`;
    $("#dlgPie").innerHTML = botones
      .map((b, i) => `<button class="btn ${b.prim ? "prim" : "claro"}" value="${i}">${esc(b.t)}</button>`)
      .join("");
    dlg.onclose = () => ok(dlg.returnValue === "" ? -1 : +dlg.returnValue);
    dlg.returnValue = "";
    dlg.showModal();
    const primero = dlg.querySelector("input,textarea,select");
    if (primero) primero.focus();
  });
}

// Descarga un archivo generado en memoria (Excel, JSON) con el nombre dado.
function descargar(datos, nombre, tipo) {
  const url = URL.createObjectURL(new Blob([datos], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 500);
}

// El deshacer guarda hasta 60 pasos, pero los pasos que copian todo el mes (novedades, armar el mes, ubicar
// automático…) pesan mucho: de esos se guardan los 12 más recientes, para que la memoria no crezca sin fin.
function recortarDeshacer() {
  const u = APP.undo;
  if (!u) return;
  while (u.length > 60) u.shift();
  let grandes = u.filter(x => x.todo).length;
  for (let i = 0; i < u.length && grandes > 12; i++)
    if (u[i].todo) {
      u.splice(i, 1);
      i--;
      grandes--;
    }
}
