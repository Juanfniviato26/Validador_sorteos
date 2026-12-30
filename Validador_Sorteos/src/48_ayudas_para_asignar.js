/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 48 · Ayudas para asignar turnos (Programación)
   ──────────────────────────────────────────────────────────────────────────
   Lo que hace más fácil trabajar en la plantilla del capítulo 14:
   - Al tocar o arrastrar un turno sin persona, su columna dice quién puede y por qué no los demás. Encima de la barra salen
     sus vuelos y las tres personas que pueden con menos horas.
   - Cuántos días se ven a la vez (semana, quincena o mes): el ancho de las columnas se ajusta a la pantalla.
   - Colores: el de la letra y el del fondo de descansos, incapacidades, cursos, turnos… Quedan en las reglas de la app.
   - Resumen: por corregir, advertencias, por asignar y lo que está perfecto en el mes.
   - Agregar turno, normal u OJT.
   No guarda nada propio ni tiene reglas propias: lee y escribe las mismas celdas (ponerCelda) y pregunta a las mismas reglas
   (revisarPersona). Para saber si alguien puede, pone el turno de mentira, revisa a esa persona y lo quita.
   En pantalla: APP.dzFila es el turno señalado y APP.dzDia su día.
   Usa:  validarProg(), revisarPersona(), ponerTurnoEn() (capítulo 14), semanasMes() (34), ponerFilas() (29), irADiaProg() (21).
   Deja: vistaProg(), vistaTabla(), anchoDia(), resumenProg(), irADiaArmar(), agregarTurno(), htmlVuelosTurno(),
         senalarTurno(), pintarQuienPuede(), htmlGuiaTurno().
   ══════════════════════════════════════════════════════════════════════════ */

/* ---------------- cómo se ve la plantilla ---------------- */
// La pestaña abierta de la Programación.
const vistaProg = () => (["cobertura", "disponibles", "restricciones"].includes(APP.progVista) ? APP.progVista : "plantilla");

// Cómo prefiere ver la plantilla esta persona en este computador: { dias: "7" | "15" | "mes", gc: grupo y cursos en columnas }.
let VISTA_TABLA = { dias: "15", gc: false };
try {
  VISTA_TABLA = Object.assign(VISTA_TABLA, JSON.parse(localStorage.getItem("sl_tabla") || "{}"));
} catch (e) {}

const vistaTabla = () => VISTA_TABLA;

// Cambia cómo se ve la plantilla y lo recuerda.
function ponerVistaTabla(x) {
  Object.assign(VISTA_TABLA, x);
  try {
    localStorage.setItem("sl_tabla", JSON.stringify(VISTA_TABLA));
  } catch (e) {}
  render();
}

// Ancho de las columnas fijas: número, nombre y, si se piden, grupo y cursos.
const anchoFijo = () => 28 + (innerWidth < 1200 ? 168 : 204) + (VISTA_TABLA.gc ? 250 : 0);

// Ancho de cada día para que en la pantalla quepan los días pedidos (nunca tan angosto que no se lea).
function anchoDia(cols) {
  const n = VISTA_TABLA.dias === "mes" ? cols : Math.min(cols, +VISTA_TABLA.dias || 15);
  return Math.max(VISTA_TABLA.dias === "mes" ? 35 : 62, Math.floor((innerWidth - 50 - anchoFijo()) / n));
}

// Muestra un día de la plantilla, con una persona o un turno señalado.
function irADiaArmar(d, { pid = null, fila = null } = {}) {
  APP.dia = "PROG";
  APP.capaProg = "proy";
  const iso = fechaISO(APP.rec.mes, d);
  Object.assign(APP, { verResProg: false, dzDia: d, dzFila: fila });
  if (pid) irACeldaProg(pid, iso);
  else irADiaProg(iso);
}

/* ---------------- quién puede con un turno ---------------- */
// De qué trata un aviso de las reglas, para no contar dos veces lo mismo y para el resumen.
const claseAlerta = t =>
  /curso/i.test(t) && !/minutos|cruza/i.test(t)
    ? "curso"
    : /^Solo .* h (entre|libres)/.test(t)
      ? "descanso"
      : /^Lleva .* en (la semana|el mes: con más)/.test(t)
        ? "horas"
        : /seguid|Percnota:/.test(t)
          ? "seguidos"
          : /también lo tiene/.test(t)
            ? "repetido"
            : "otro";

// Un aviso de las reglas en pocas palabras. cuando: "" ya lo tiene, "seria" si se le pusiera, o el día que se dañaría ("El
// vie 6").
function alertaCorta(t, cuando = "") {
  const v = (ya, si) => (!cuando ? ya : cuando === "seria" ? si[0].toUpperCase() + si.slice(1) : `${cuando} ${si}`),
    coma = x => x.replace(/(\d)\.0\b/, "$1").replace(".", ",");
  let m;
  if ((m = t.match(/^Solo ([\d.]+) h (entre|libres)/)))
    return v(`Descansó solo ${coma(m[1])} h`, `descansaría solo ${coma(m[1])} h`);
  if ((m = t.match(/^Lleva (.+?) en la semana: el tope es (.+?)(?: \(|\.$)/)))
    return v(`Lleva ${m[1]} en la semana (tope ${m[2]})`, `llegaría a ${m[1]} en la semana (tope ${m[2]})`);
  if (/^Lleva .* en el mes: con más/.test(t))
    return v(`Promedio del mes por encima de ${progCfg().topeSemana} h`, `pasaría el promedio de ${progCfg().topeSemana} h`);
  if ((m = t.match(/^Día (\d+) seguido/))) return v(`${m[1]}.º día seguido`, `sería su ${m[1]}.º día seguido`);
  if ((m = t.match(/^No tiene el curso (.+?)\.$/))) return `Le falta el curso ${m[1]}`;
  if (/^No tiene cursos registrados/.test(t)) return "Sin cursos registrados";
  if ((m = t.match(/^No es del grupo (.+?) \(/))) return `No es del grupo ${m[1].toLowerCase()}`;
  if ((m = t.match(/^Es de carga (.+?); el turno/))) return `Solo carga ${m[1]}`;
  if ((m = t.match(/^Es part time y el turno dura ([\d.]+) h \(máx\. (.+?) h\)/)))
    return `Es part time: el turno dura ${coma(m[1])} h (máximo ${m[2]})`;
  if (/^El turno que tenía ya no está/.test(t)) return "Su turno ya no está en el sorteo";
  return t.length > 70 ? t.slice(0, 68).trim() + "…" : t.replace(/\.$/, "");
}

// "Martes 3" y "El mar 3".
const diaLargo = iso => `${DSEM_L[dowISO(iso)][0]}${DSEM_L[dowISO(iso)].slice(1).toLowerCase()} ${+iso.slice(8)}`;
const diaCorto = iso => `El ${DSEM_L[dowISO(iso)].slice(0, 3).toLowerCase()} ${+iso.slice(8)}`;

// Lo que necesita revisarPersona, sin tocar los conteos de la programación.
function contextoReglas(cols) {
  const semDe = {};
  for (const s of semanasMes()) for (const i of s.dias) semDe[i] = s;
  return { cols, celdas: {}, casos: [], cfgD: cfgDescansos(), pcV: progCfg(), semDe };
}

// Pone el turno de mentira, revisa a la persona y lo quita. Devuelve los avisos nuevos: [nivel, texto corto, texto completo].
function probarTurno(p, iso, filaId, V, X) {
  const cs = progRec().celdas,
    antes = cs[p.id];
  X.celdas = {};
  try {
    cs[p.id] = Object.assign({}, antes, { [iso]: { fila: filaId } });
    revisarPersona(p, X);
  } finally {
    if (antes) cs[p.id] = antes;
    else delete cs[p.id];
  }
  const out = [];
  for (const i of X.cols) {
    const al = X.celdas[`${p.id}|${i}`].al;
    if (i === iso) al.forEach(a => out.push([a[0], alertaCorta(a[1], "seria"), a[1]]));
    else if (i > iso) {
      // otro día que este turno dañaría: solo cuenta lo que antes no estaba
      const ya = V.celdas[`${p.id}|${i}`].al.filter(a => a[0] === "rojo").map(a => claseAlerta(a[1]));
      al.filter(a => a[0] === "rojo" && !ya.includes(claseAlerta(a[1]))).forEach(a =>
        out.push([a[0], alertaCorta(a[1], diaCorto(i)), `${diaCorto(i)}: ${a[1]}`])
      );
    }
  }
  return out;
}

// Horas de una persona en la semana de ese día (o en el mes, si la base solo revisa el promedio).
const horasPeriodo = (p, s) => (s ? s.dias.reduce((n, i) => n + horasInf(infoCelda(p.id, i)), 0) : 0);

// Qué tal le queda a cada persona el turno señalado del día d: { iso, pend, fila, req, gente: [{ p, inf, al, v, nivel,
// texto, … }], pueden }.
// nivel: 0 puede; 1 puede con una advertencia; 2 no debería; 3 ya tiene algo ese día.
function datosArmarDia(d, V = validarProg()) {
  const iso = fechaISO(APP.rec.mes, d),
    pend = V.pendientes[iso]
      .map(f => ({ f, req: requisitos(d, f) }))
      .sort((a, b) => a.req.t.ini - b.req.t.ini || a.req.t.fin - b.req.t.fin),
    sem = semanasMes().find(s => s.dias.includes(iso));
  // el turno señalado (APP.dzFila): uno sin persona o, si se está moviendo, el que ya tiene alguien
  const todas = filasSorteo(d),
    fila = todas.find(f => f.id === APP.dzFila) || null,
    req = fila ? requisitos(d, fila) : null,
    X = contextoReglas(V.cols),
    ayer = V.cols[V.cols.indexOf(iso) - 1];
  const gente = V.ps.map((p, i) => {
    const { inf, al } = V.celdas[`${p.id}|${iso}`],
      g = { p, i, inf, al, horas: horasPeriodo(p, sem), nivel: 3, texto: "", tit: al.map(a => a[1]).join("\n") },
      rojo = al.some(a => a[0] === "rojo"),
      ocupada = ["turno", "manual", "curso"].includes(inf.tipo);
    g.marca = al.length ? (rojo ? "rojo" : "ama") : "";
    if (al.length) {
      const l = al.filter(a => (rojo ? a[0] === "rojo" : true));
      g.texto = alertaCorta(l[0][1]) + (l.length > 1 ? ` (+${l.length - 1})` : "");
    }
    g.esta = !!(fila && inf.fila && inf.fila.id === fila.id);
    if (ocupada || !fila) {
      if (!ocupada) g.texto ||= inf.tipo === "D" ? "Descansa" : inf.texto || "Sin turno";
      g.orden = ocupada ? (inf.t ? inf.t.ini : 0) - (g.marca === "rojo" ? 90000 : g.marca ? 45000 : 0) : 90000;
      return g;
    }
    if (inf.tipo === "D" || inf.tipo === "ausencia" || inf.tipo === "novedad") {
      g.nivel = 2;
      g.texto = inf.tipo === "D" ? "Tiene descanso (D)" : inf.texto;
      g.orden = inf.tipo === "D" ? 1000 : 9500;
      return g;
    }
    const av = probarTurno(p, iso, fila.id, V, X),
      malo = av.find(a => a[0] === "rojo");
    // ya va por encima del promedio del mes: ese aviso está en otro día, pero aquí también hay que saberlo
    if (!malo && sem && sem.mes && !sem.apagado && !esPercP(p) && g.horas > sem.tope)
      av.unshift([
        "ama",
        "Ya pasa el promedio del mes",
        `Lleva ${hTxt(g.horas)} en el mes; el promedio da hasta ${hTxt(sem.tope)}.`
      ]);
    g.nivel = malo ? 2 : av.length ? 1 : 0;
    const a = ayer && V.celdas[`${p.id}|${ayer}`].inf;
    g.suma = req.t.dur / 60;
    g.texto = av.length
      ? (malo || av[0])[1]
      : a && a.t
        ? `Descansó ${String(Math.round(((1440 + req.t.ini - a.t.fin) / 60) * 10) / 10).replace(".", ",")} h`
        : "Viene de descansar";
    g.tit = av.map(x => x[2]).join("\n");
    // entre los que pueden: menos horas en la semana y, si empatan, hora de entrada parecida a la de ayer
    // entre los que no: primero lo que a veces se acepta (horas, descanso) y al final lo que no depende del día (grupo, curso)
    const pesa = { curso: 5000, otro: 9000 };
    g.orden =
      g.nivel === 2
        ? (pesa[claseAlerta(malo[2])] || 0) + g.horas
        : (ubicableAuto(p) ? 0 : 1e6) + g.horas * 10 + (a && a.t ? Math.abs(a.t.ini - req.t.ini) / 60 : 6);
    return g;
  });
  const foco = g => (g.p.id === APP.dzFoco ? 0 : 1);
  gente.sort((a, b) => foco(a) - foco(b) || a.nivel - b.nivel || a.orden - b.orden || a.i - b.i);
  const pueden = gente.filter(g => !g.esta && (g.nivel === 0 || g.nivel === 1));
  const mejor = pueden.find(g => ubicableAuto(g.p)); // un supervisor no se propone
  if (mejor) mejor.mejor = true;
  return { d, iso, V, pend, fila, req, gente, pueden, sem, total: todas.length };
}

/* ---------------- resumen ---------------- */
const NOMBRE_CLASE = {
  descanso: "descanso",
  horas: "horas",
  seguidos: "días seguidos",
  curso: "cursos",
  repetido: "turno repetido",
  otro: "otros"
};

// De qué son los avisos de varias personas: ["3 de horas", "1 de descanso"].
function motivos(l) {
  const n = {};
  l.forEach(x => [...new Set(x.cl)].forEach(c => (n[c] = (n[c] || 0) + 1)));
  return Object.entries(n)
    .sort((a, b) => b[1] - a[1])
    .map(([c, k]) => `${k} de ${NOMBRE_CLASE[c]}`);
}

// Por corregir, advertencias, por asignar y perfecto, de los días que se pidan (["05"] o todo el mes).
function resumenProg(ds, V = validarProg()) {
  const una = ds.length === 1,
    dia = d => diaLargo(fechaISO(APP.rec.mes, d)),
    hay = new Set(),
    rojo = [],
    ama = [],
    faltan = [],
    sinC = new Set();
  let nR = 0,
    nA = 0,
    nF = 0;
  for (const d of ds) {
    const iso = fechaISO(APP.rec.mes, d),
      R = [],
      A = [],
      sinCurso = [];
    for (const p of V.ps) {
      const { inf, al } = V.celdas[`${p.id}|${iso}`];
      al.forEach(a => hay.add(claseAlerta(a[1])));
      const r = al.filter(a => a[0] === "rojo"),
        l = r.length ? r : al;
      if (!l.length) continue;
      if (!r.length && l.every(a => /^No tiene cursos registrados/.test(a[1]))) {
        sinCurso.push(p);
        continue;
      }
      const x = {
        q: p.nombre,
        t: l.map(a => alertaCorta(a[1])).join(". "),
        cl: l.map(a => claseAlerta(a[1])),
        s: inf.texto ? corto(inf.texto) : "",
        d,
        pid: p.id
      };
      (r.length ? R : A).push(x);
    }
    nR += R.length;
    nA += A.length + (una ? sinCurso.length : 0);
    sinCurso.forEach(p => sinC.add(p));
    const F = V.pendientes[iso] || [];
    nF += F.length;
    if (una) {
      rojo.push(...R);
      ama.push(...A);
      if (sinCurso.length === 1) ama.push({ q: sinCurso[0].nombre, t: "Sin cursos registrados", s: "", d, pid: sinCurso[0].id });
      else if (sinCurso.length)
        ama.push({
          q: cuantos(sinCurso.length, "persona", "personas"),
          t: "Sin cursos registrados",
          s: enLista(sinCurso.map(p => p.nombre))
        });
      F.map(f => ({ f, r: requisitos(d, f) }))
        .sort((a, b) => a.r.t.ini - b.r.t.ini)
        .forEach(({ f, r }) => faltan.push({ q: corto(f.horario), t: pideTurno(r), s: "", d, fila: f.id }));
    } else {
      // un renglón por día: cuántas personas y por qué
      const porDia = l => ({ q: dia(d), t: cuantos(l.length, "persona", "personas"), s: enLista(motivos(l)), d });
      if (R.length) rojo.push(porDia(R));
      if (A.length) ama.push(porDia(A));
      if (F.length) faltan.push({ q: dia(d), t: cuantos(F.length, "turno", "turnos"), s: "", d });
    }
  }
  if (!una) {
    const sc = [...sinC];
    nA += sc.length;
    if (sc.length)
      ama.push({
        q: cuantos(sc.length, "persona", "personas"),
        t: "Sin cursos registrados",
        s: enLista(sc.slice(0, 4).map(p => p.nombre)) + (sc.length > 4 ? "…" : "")
      });
  }
  const pc = progCfg(),
    ok = [
      [!nF, una ? "Todos los turnos del sorteo tienen persona" : "Todos los turnos del mes tienen persona"],
      [!hay.has("descanso"), `Todos descansan ${pc.descansoMin} h o más entre turnos`],
      [pc.tope !== "apagado" && !hay.has("horas"), `Nadie pasa el ${pc.porSemana ? "tope de " : ""}${topeTxt(pc)}`],
      [!hay.has("seguidos"), "Nadie trabaja más días seguidos de los permitidos"],
      [!hay.has("curso"), "Todos tienen los cursos que pide su turno"],
      [!hay.has("repetido"), "Ningún turno está en dos personas"]
    ]
      .filter(x => x[0])
      .map(x => x[1]);
  return { ds, una, rojo, ama, faltan, ok, nR, nA, nF };
}

// Lo que pide un turno: los vuelos, los cursos y el grupo si no es de vuelo.
function pideTurno(r) {
  return (
    [
      r.tipo === "OJT" ? "Capacitación" : r.tipo !== "AGENTE DE VUELO" ? r.tipo[0] + nombreReq(r).slice(1) : "",
      r.codigos.length ? r.codigos.join(", ") : r.cursos.length ? "" : "Sin vuelos",
      r.cursos.length ? `Curso ${r.cursos.join(", ")}` : ""
    ]
      .filter(Boolean)
      .join(". ") || "Sin vuelos"
  );
}

// Los vuelos de un turno: posición, horas en que la persona trabaja el vuelo, hora de salida y destino.
function vuelosDeTurno(d, f) {
  const vs = APP.rec.vuelos[d] || [];
  return (f.asig || [])
    .map(a => {
      const v = vs.find(x => x.id === a.fid),
        p = v && !v.cancelado && SC.piezas(v).find(x => x.k === a.k);
      return p && { v, p, cod: SC.esOjt(f.horario) ? SC.conOjt(v.codigo) : v.codigo };
    })
    .filter(Boolean)
    .sort((a, b) => a.p.ini - b.p.ini);
}

// La misma lista, para ver al presionar un turno. Un puesto fijo o un turno sin vuelos también lo dice.
function htmlVuelosTurno(d, f) {
  const l = vuelosDeTurno(d, f),
    hh = s => SC.hhmm((s * 15) % 1440);
  const txt = [...new Set(Object.values(f.texto || {}).map(SC.norm))].filter(Boolean);
  return (
    `<span class="vt">` +
    `${
      l
        .map(({ v, p, cod }) => {
          const n = nombrePos(v, p.k);
          return (
            `<span class="vt-v"><b>${esc(cod)}</b>${n ? `<em>${esc(n)}</em>` : ""}` +
            (`<i>${hh(p.ini)} a ${hh(p.fin + 1)}</i><small>Sale ${esc(v.etdTxt)}${v.destino ? ` a ${esc(v.destino)}` : ""}` +
              `</small></span>`)
          );
        })
        .join("") || (txt.length ? "" : "Sin vuelos asignados")
    }` +
    `${txt.length ? `<span class="vt-v"><b>${esc(txt.join(", "))}</b></span>` : ""}</span>`
  );
}

// Agrega turnos a un día desde la Programación: normal (recibe vuelos) u OJT (capacitación). Quedan en el sorteo de ese día.
async function agregarTurno(d = APP.dzDia && diasDelMes().includes(APP.dzDia) ? APP.dzDia : diasDelMes()[0]) {
  if (soloLectura()) {
    toast(APP.ver ? "Estás viendo el historial: es solo lectura." : AVISO_CONGELADA);
    return;
  }
  let h = "",
    n = 1,
    ojt = false,
    error = "";
  for (;;) {
    const html =
      `<div class="at"><label>Día <select id="atDia">` +
      diasDelMes()
        .map(x => `<option value="${x}" ${x === d ? "selected" : ""}>${diaLargo(fechaISO(APP.rec.mes, x))}</option>`)
        .join("") +
      `</select></label>` +
      `<div class="at-t" role="radiogroup" aria-label="Tipo de turno">` +
      (`<label><input type="radio" name="atTipo" value="" ${ojt ? "" : "checked"}><b>Normal</b>` +
        `<span>Recibe posiciones de vuelos.</span></label>`) +
      `<label><input type="radio" name="atTipo" value="OJT" ${ojt ? "checked" : ""}><b>OJT</b>` +
      `<span>Capacitación. Solo acompaña: sus posiciones dicen OJT y no cuentan como cubiertas.</span></label></div>` +
      (`<div class="at-h">` +
        `<label>Horario <input id="atHor" value="${esc(h)}" placeholder="05:00 A 15:00" autocomplete="off"></label>`) +
      `<label>Personas <input id="atN" type="number" min="1" max="60" value="${n}"></label></div>` +
      `<p class="at-e" role="alert">${error}</p></div>`;
    if ((await dialogo("Agregar turno", html, [{ t: "Cancelar" }, { t: "Agregar", prim: true }])) !== 1) return;
    d = $("#atDia").value;
    h = SC.norm($("#atHor").value).toUpperCase();
    n = Math.min(60, Math.max(1, Math.round(+$("#atN").value || 1)));
    ojt = $("[name=atTipo]:checked").value === "OJT" || SC.esOjt(h);
    h = SC.norm(h.replace(/\bOJT\b/g, ""));
    if (tiempos(h)) break;
    error = "Escribe el horario como 05:00 A 15:00.";
  }
  const antes = new Set(
    diaDe(d, APP.rec.dias)
      .filas.filter(f => SC.norm(f.horario || ""))
      .map(f => f.id)
  );
  h = ojt ? `OJT ${h}` : h;
  cambio(d, dd => {
    ponerFilas(dd, h, n);
    const f = dd.filas.find(x => !antes.has(x.id) && SC.norm(x.horario || "") === h);
    Object.assign(APP, { dzDia: d, dzFila: f ? f.id : null });
  });
  APP.undo[APP.undo.length - 1].en = "PROG";
  toast(
    `${cuantos(n, "turno agregado", "turnos agregados")} al ${diaLargo(fechaISO(APP.rec.mes, d)).toLowerCase()}: ${corto(h)}. También ${n === 1 ? "quedó" : "quedaron"} en el sorteo.`
  );
}

// Color y texto del botón Resumen: primero lo que no cumple; lo que falta por asignar no es un error.
function tituloResProg(R) {
  return R.nR
    ? ["rojo", cuantos(R.nR, "cosa por corregir", "cosas por corregir")]
    : R.nF
      ? ["azul", R.nF === 1 ? "Falta 1 turno" : `Faltan ${R.nF} turnos`]
      : R.nA
        ? ["ama", cuantos(R.nA, "advertencia", "advertencias")]
        : ["ok", "Todo perfecto"];
}

// El botón Resumen y su panel, si está abierto.
function htmlResumenProg(R) {
  const [c, t] = tituloResProg(R),
    abre = APP.verResProg;
  const ir = x =>
    x.d
      ? `<button class="btn claro" data-zir="${x.d}|${x.pid || ""}|${x.fila || ""}" aria-label="Ir a ${esc(x.q)}">Ir</button>`
      : "";
  const grupo = (k, tt, n, l, ic) =>
    l.length
      ? `<h4 class="pr-g ${k}">${tt} (${n})</h4>` +
        l
          .map(
            x =>
              `<div class="pr-i"><span class="pr-ic ${k}" aria-hidden="true">${ic}</span><span class="pr-q">${esc(x.q)}` +
              `</span>` +
              `<span class="pr-x"><b>${esc(x.t)}</b>${x.s ? `<small>${esc(x.s)}</small>` : ""}</span>${ir(x)}</div>`
          )
          .join("")
      : "";
  const panel = !abre
    ? ""
    : `<div class="panel-res dz-res" role="region" aria-label="Resumen de la programación"><div class="pr-t ${c}">` +
      `<div><b>${t}</b>` +
      `<span>${R.una ? diaLargo(fechaISO(APP.rec.mes, R.ds[0])) : esc(nombreMes(APP.rec.mes).replace(/^./, c => c.toUpperCase()))}` +
      `${R.nR && R.nF ? `. ${R.nF === 1 ? "Falta 1 turno" : `Faltan ${R.nF} turnos`} por asignar` : ""}</span></div>` +
      (`<button class="btn claro" id="bResProgX" title="Cerrar" aria-label="Cerrar">×</button></div>` +
        `<div class="pr-cuerpo">`) +
      grupo("rojo", "Por corregir", R.nR, R.rojo, "!") +
      grupo("ama", "Advertencias", R.nA, R.ama, "!") +
      grupo("azul", "Por asignar", R.nF, R.faltan, "+") +
      (R.ok.length
        ? `<h4 class="pr-g ok">Perfecto (${R.ok.length})</h4>` +
          R.ok
            .map(x => `<div class="pr-i ok"><span class="pr-ic" aria-hidden="true">✓</span><span>${esc(x)}</span></div>`)
            .join("")
        : "") +
      `</div></div>`;
  return (
    `<button class="btn res-p ${c}" id="bResProg" aria-expanded="${!!abre}" title="Qué corregir, qué revisar y qué falta en el mes">` +
    `${t}</button>${panel}`
  );
}

// Conecta el botón Resumen, su panel y los "Ir".
function bindResumenProg() {
  $("#bResProg").onclick = () => {
    APP.verResProg = !APP.verResProg;
    render();
  };
  const x = $("#bResProgX");
  if (x) x.onclick = $("#bResProg").onclick;
  document.querySelectorAll("[data-zir]").forEach(
    b =>
      (b.onclick = () => {
        const [d, pid, fila] = b.dataset.zir.split("|");
        irADiaArmar(d, { pid: pid || null, fila: fila || null });
      })
  );
}

/* ---------------- colores de las casillas ---------------- */
// Lo que se puede pintar: clave, nombre, ejemplo, color de la letra y del fondo de fábrica.
const COLORES_CASILLA = [
  ["d", "Descanso", "D", "#6b7583", "#f4f6f8"],
  ["inc", "Incapacidad", "INC", "#7a5a00", "#fff4d6"],
  ["vac", "Vacaciones", "VAC", "#7a5a00", "#fff4d6"],
  ["curso", "Curso", "CURSO", "#7a5a00", "#fff4d6"],
  ["nov", "Licencia, permiso y otras", "LICENCIA", "#7a5a00", "#fff4d6"],
  ["tv", "Turno de vuelo", "05–15", "#14325c", "#dbe7f7"],
  ["tc", "Turno de carga", "06–14", "#1f5c37", "#d7efdf"],
  ["tp", "Percnota y terna", "18–06", "#4f2f80", "#e9ddf6"]
];

// Colores que se están usando: los que eligió la persona, y los de fábrica en lo demás.
function coloresCasilla() {
  const g = APP.reglas.coloresCasilla || {};
  return COLORES_CASILLA.map(([k, , , l, f]) => ({ k, letra: (g[k] || {}).letra || l, fondo: (g[k] || {}).fondo || f }));
}

// Pone los colores en la página. Las casillas, el ejemplo del panel y la explicación de colores los toman de aquí.
function pintarColoresCasilla() {
  const r = document.documentElement.style;
  coloresCasilla().forEach(({ k, letra, fondo }) => {
    r.setProperty(`--l-${k}`, letra);
    r.setProperty(`--f-${k}`, fondo);
  });
}

// Qué clase de novedad es un texto (incapacidad, vacaciones u otra), para darle su color.
const claseNovedad = t => (/^INC/.test(SC.up(t)) ? "n-inc" : esVac(t) ? "n-vac" : "n-nov");

// Botón Colores y su panel: para cada cosa, el color de la letra y el del fondo.
function htmlColoresCasilla() {
  const abre = APP.verColores,
    C = coloresCasilla();
  const campo = (k, que, color, n) =>
    `<label><input type="color" data-colk="${k}" data-colq="${que}" value="${color}" aria-label="${que === "letra" ? "Letra" : "Fondo"} de ${esc(n)}">` +
    `</label>`;
  const panel = !abre
    ? ""
    : `<div class="col-panel" role="region" aria-label="Colores de las casillas"><div class="col-f col-t">` +
      `<b>Colores</b><span></span><span>Letra</span><span>Fondo</span></div>` +
      COLORES_CASILLA.map(
        ([k, n, ej], i) =>
          `<div class="col-f"><span>${n}</span><span class="col-ej" style="color:var(--l-${k});background:var(--f-${k})">` +
          `${ej}</span>` +
          `${campo(k, "letra", C[i].letra, n)}${campo(k, "fondo", C[i].fondo, n)}</div>`
      ).join("") +
      (`<div class="col-pie">` +
        `<button class="btn claro" id="bColFabrica" ${APP.reglas.coloresCasilla ? "" : "disabled"}>Volver a los de fábrica</button>`) +
      `<button class="btn prim" id="bColListo">Listo</button></div></div>`;
  return (
    `<button class="btn claro" id="bColores" aria-expanded="${!!abre}" title="Cambia el color de los descansos, incapacidades, cursos y turnos">Colores</button>` +
    `${panel}`
  );
}

// Conecta el panel de colores. El cambio se ve al instante y se guarda al cerrar el selector.
function bindColoresCasilla() {
  const abrir = v => {
    APP.verColores = v;
    if (v) Object.assign(APP, { verReglas: false, verResProg: false });
    render();
  };
  $("#bColores").onclick = () => abrir(!APP.verColores);
  if (!APP.verColores) return;
  $("#bColListo").onclick = () => abrir(false);
  $("#bColFabrica").onclick = () => {
    delete APP.reglas.coloresCasilla;
    guardarReglas();
    render();
  };
  document.querySelectorAll("[data-colk]").forEach(x => {
    x.oninput = () => {
      const g = (APP.reglas.coloresCasilla ||= {});
      (g[x.dataset.colk] ||= {})[x.dataset.colq] = x.value;
      pintarColoresCasilla();
      $("#bColFabrica").disabled = false;
    };
    x.onchange = guardarReglas;
  });
}

/* ---------------- señalar un turno ---------------- */
// Lo que muestra el turno señalado, o null si no hay (o ya tiene persona, o es de otro día).
function turnoSenalado(V) {
  if (!APP.dzFila || !diasDelMes().includes(APP.dzDia)) return null;
  const D = datosArmarDia(APP.dzDia, V);
  if (D.fila && D.pend.some(x => x.f.id === D.fila.id)) return D;
  APP.dzFila = null;
  return null;
}

// Señala un turno de la bandeja (o lo suelta, si ya estaba).
function senalarTurno(filaId, iso) {
  const ya = APP.dzFila === filaId;
  Object.assign(APP, { dzFila: ya ? null : filaId, dzDia: iso.slice(8), progSel: null });
  render();
  setTimeout(verQuienPuede, 40); // después de que la tabla recupere su lugar
}

// Suelta el turno señalado.
function soltarTurno() {
  APP.dzFila = null;
  render();
}

// Pone el turno señalado en una persona y señala el siguiente sin persona de ese día.
function asignarSenalado(D, pid) {
  const sig = D.pend.find(x => x.f.id !== D.fila.id),
    fila = D.fila.id;
  APP.dzFila = sig ? sig.f.id : null;
  APP.dzUlt = `${pid}|${D.iso}`;
  if (!ponerTurnoEn({ iso: D.iso, fila }, pid)) render();
}

// Marca en la columna del día quién puede con el turno y por qué no los demás. Se usa al señalarlo y mientras se arrastra.
function pintarQuienPuede(D) {
  const g = $("#gridP");
  if (!g || !D) return;
  g.querySelectorAll(`[data-iso="${D.iso}"]`).forEach(x => x.classList.add("col-dia"));
  for (const x of D.gente) {
    const td = x.nivel < 3 && !x.esta && g.querySelector(`td.pc[data-p="${x.p.id}"][data-iso="${D.iso}"]`);
    if (!td) continue;
    const puede = x.nivel < 2;
    td.classList.add(puede ? "puede" : "no-puede", `n${x.nivel}`);
    td.title = `${x.p.nombre}: ${x.texto}${x.tit ? `\n${x.tit}` : ""}`;
    td.innerHTML = puede ? "✓ Puede" : `<span>${esc(x.inf.tipo === "vacio" ? x.texto : x.inf.texto || x.texto)}</span>`;
  }
}

// Si ninguna de las personas que pueden está a la vista, baja o sube la tabla hasta la primera.
function verQuienPuede() {
  const g = $("#gridP"),
    l = g ? [...g.querySelectorAll("td.puede")] : [];
  if (!l.length) return;
  const abajo = g.clientHeight - $("#bandeja").offsetHeight;
  const seVe = td => td.offsetTop >= g.scrollTop + 40 && td.offsetTop + td.offsetHeight <= g.scrollTop + abajo;
  if (!l.some(seVe)) g.scrollTop = l[0].offsetTop - abajo / 2;
}

// La franja que tapa la barra mientras hay un turno señalado: sus vuelos y las mejores opciones.
function htmlGuiaTurno(D, ro) {
  const l = vuelosDeTurno(D.d, D.fila),
    n = D.pueden.length,
    mejores = D.pueden.filter(g => ubicableAuto(g.p)).slice(0, 3);
  const vuelos = l.length
    ? l
        .map(({ v, p, cod }) => {
          const nom = nombrePos(v, p.k);
          return (
            `<span title="Sale ${esc(v.etdTxt)}${v.destino ? ` a ${esc(v.destino)}` : ""}"><b>${esc(cod)}</b>` +
            `${nom ? ` ${esc(nom)}` : ""} ${SC.hhmm(p.ini * 15)}–${SC.hhmm(((p.fin + 1) * 15) % 1440)}</span>`
          );
        })
        .join(" ")
    : D.req.tipo === "AGENTE DE VUELO"
      ? "Sin vuelos asignados"
      : esc(pideTurno(D.req));
  return (
    `<div class="guia-t" id="guiaT"><div class="gt-t"><b>${diaLargo(D.iso)}, ${esc(corto(D.fila.horario))}</b>` +
    `<div class="gt-v">${vuelos}</div></div>` +
    (`<span class="gt-n">` +
      `${n ? (n === 1 ? "Puede 1:" : `Pueden ${n}:`) : "Nadie puede sin romper una regla. El motivo está en su columna."}` +
      `</span>`) +
    mejores
      .map(
        (g, i) =>
          `<button class="btn ${i ? "claro" : "prim"}" data-zasig="${g.p.id}" ${ro ? "disabled" : ""} title="${esc(`Asignarle el turno. ${g.texto}`)}">` +
          `<span>${esc(g.p.nombre)}</span> ${hTxt(g.horas)}</button>`
      )
      .join("") +
    `<button class="btn claro" id="bZSorteo" title="Abre el sorteo de este día">Ver el sorteo</button>` +
    `<button class="btn claro" id="bZSoltar" title="Deja de señalar este turno (Esc)">Soltar</button></div>`
  );
}

// Conecta la franja del turno señalado y las casillas en verde.
function bindGuiaTurno(D) {
  if (!D) return;
  document.querySelectorAll("[data-zasig]").forEach(b => (b.onclick = () => asignarSenalado(D, b.dataset.zasig)));
  $("#bZSoltar").onclick = soltarTurno;
  $("#bZSorteo").onclick = () => {
    APP.dia = D.d;
    APP.capa = "proy";
    render();
    window.scrollTo(0, 0);
  };
}
