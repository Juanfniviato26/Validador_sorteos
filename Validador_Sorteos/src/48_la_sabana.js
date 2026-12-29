/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 48 · La sábana (Programación)
   ──────────────────────────────────────────────────────────────────────────
   Otra forma de hacer la misma programación de la tabla (capítulo 14), sin perder de vista el mes:
   - Todas las personas y todos los días. Debajo de cada día están los turnos del sorteo sin persona.
   - Al tocar un turno se abre la columna de su día: en verde quien puede; los demás dicen por qué no. Arriba salen los vuelos
     del turno y las tres personas que pueden con menos horas. Se asigna con un clic o arrastrando.
   - Resumen: por corregir, advertencias, por asignar y lo que está perfecto en el mes.
   No guarda nada propio ni tiene reglas propias: lee y escribe las mismas celdas (ponerCelda) y pregunta a las mismas reglas
   (revisarPersona). Para saber si alguien puede, pone el turno de mentira, revisa a esa persona y lo quita.
   Lo que no cumple conserva su color y lleva un borde rojo; la advertencia, un punto amarillo.
   En pantalla: APP.dzDia es el día abierto ("" ninguno), APP.dzFila el turno señalado, APP.dzFoco la persona que se busca.
   Usa:  validarProg(), revisarPersona(), ponerTurnoEn(), menuCelda() (capítulo 14), semanasMes() (34), abrirVentana() (24),
         borrarAutomatico() (25), ponerFilas() (29).
   Deja: vistaProg(), ponerVistaProg(), renderSabana(), resumenProg(), irADiaArmar(), agregarTurno(), ajustarAltoDia().
   ══════════════════════════════════════════════════════════════════════════ */

const NOMBRE_VISTA = { sabana: "Sábana" };
const VISTAS_PROG = ["sabana", "plantilla", "cobertura", "restricciones"];

/* ---------------- qué vista se ve ---------------- */
// La vista abierta; si no hay ninguna, la última que se usó en este computador.
function vistaProg() {
  if (VISTAS_PROG.includes(APP.progVista)) return APP.progVista;
  let v = null;
  try {
    v = localStorage.getItem("sl_vistaProg");
  } catch (e) {}
  return v === "plantilla" ? v : "sabana";
}

// Cambia de vista y la recuerda para la próxima vez (Cobertura y Restricciones no se recuerdan).
function ponerVistaProg(v) {
  APP.progVista = v;
  APP.verResProg = false;
  if (["sabana", "plantilla"].includes(v))
    try {
      localStorage.setItem("sl_vistaProg", v);
    } catch (e) {}
}

// El día con la columna abierta: el último que se abrió o, al llegar del sorteo, el que se estaba viendo. "" si ninguno.
function diaAbierto() {
  const ds = diasDelMes();
  if (APP.dzDia === "" || ds.includes(APP.dzDia)) return APP.dzDia;
  return ds.includes(APP.diaSorteo) ? APP.diaSorteo : "";
}

// Muestra un día de la sábana, con una persona o un turno señalado.
function irADiaArmar(d, { pid = null, fila = null } = {}) {
  APP.dia = "PROG";
  APP.capaProg = "proy";
  Object.assign(APP, { progVista: "sabana", dzDia: d, dzFila: fila, dzFoco: pid, dzVer: true, verResProg: false, progSel: null });
  render();
}

/* ---------------- quién puede con un turno ---------------- */
// De qué trata un aviso de las reglas, para no contar dos veces lo mismo y para el resumen.
const claseAlerta = t =>
  /curso/i.test(t) && !/minutos|cruza/i.test(t)
    ? "curso"
    : /^Solo .* h (entre|libres)/.test(t)
      ? "descanso"
      : /en la semana|en el mes: con más/.test(t)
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
    if (!malo && sem && sem.mes && !esPercP(p) && g.horas > sem.tope)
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
      [!hay.has("horas"), `Nadie pasa el ${pc.porSemana ? "tope" : ""} ${topeTxt(pc)}`.replace("  ", " ")],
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
      r.tipo === "OJT" ? "Capacitación" : r.tipo !== "AGENTE DE VUELO" ? r.tipo[0] + r.tipo.slice(1).toLowerCase() : "",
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
async function agregarTurno(d = diaAbierto() || diasDelMes()[0]) {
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
    Object.assign(APP, { dzDia: d, dzFila: f ? f.id : null, dzVer: true });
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

// Franja de abajo: qué significan las marcas y el botón Resumen (y su panel, si está abierto).
function htmlPieArmar(R) {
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
    `<div class="dz-pie"><span><i class="z-mad"></i>Madrugada</span><span><i class="z-man"></i>Mañana</span><span>` +
    (`<i class="z-med"></i>Mediodía</span><span><i class="z-tar"></i>Tarde y noche</span><span><i class="mano">` +
      `</i>A mano</span>`) +
    `<span><i class="rojo"></i>No cumple una regla</span><span><i class="ama"></i>Advertencia</span>` +
    (`<button class="burbuja-res ${c}" id="bResProg" aria-expanded="${!!abre}">` +
      `${R.una ? "Resumen" : "Resumen del mes"}: ${t[0].toLowerCase()}${t.slice(1)}</button></div>${panel}`)
  );
}

// Conecta el botón Resumen, su panel y los "Ir".
function bindPieArmar() {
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

/* ---------------- la sábana ---------------- */
// Franja del día en que entra un turno: da el color de la ficha (las mismas del Resumen del mes).
const franjaTurno = t => ["z-mad", "z-man", "z-med", "z-tar"][franjaDe(t.ini)];

// Horario en una columna angosta: la entrada arriba y la salida abajo. Con el día abierto, completo.
const horaSabana = (t, texto, abierta) =>
  abierta ? `<b class="una">${esc(corto(texto))}</b>` : `<b>${SC.hhmm(t.ini % 1440)}</b><b>${SC.hhmm(t.fin % 1440)}</b>`;

// La franja amarilla: qué turno está señalado y quién puede, cómo va el día abierto o cuánto falta en el mes.
function htmlGuiaSabana({ V, d, D, malos, ro }) {
  const nMes = Object.values(V.pendientes).reduce((n, l) => n + l.length, 0),
    hay = diasDelMes().some(x => filasSorteo(x).length),
    b = (id, t, tit) => `<button class="btn claro" id="${id}" title="${tit}">${t}</button>`,
    verSorteo = b("bZSorteo", "Ver el sorteo", "Abre el sorteo de este día");
  if (D) {
    const l = vuelosDeTurno(d, D.fila),
      n = D.pueden.length,
      mejores = D.pueden.filter(g => ubicableAuto(g.p)).slice(0, 3);
    const vuelos = l.length
      ? l
          .map(({ v, p, cod }) => {
            const nom = nombrePos(v, p.k),
              h = `${SC.hhmm(p.ini * 15)}–${SC.hhmm(((p.fin + 1) * 15) % 1440)}`;
            return (
              `<span title="Sale ${esc(v.etdTxt)}${v.destino ? ` a ${esc(v.destino)}` : ""}"><b>${esc(cod)}</b>` +
              `${nom ? ` ${esc(nom)}` : ""} ${h}</span>`
            );
          })
          .join(" ")
      : D.req.tipo === "AGENTE DE VUELO"
        ? "Sin vuelos asignados"
        : esc(pideTurno(D.req));
    return (
      `<div class="sb-guia"><div class="sb-g1"><b>${diaLargo(D.iso)}, ${esc(corto(D.fila.horario))}</b>` +
      `<div class="sb-vs">${vuelos}</div></div>` +
      (`<div class="sb-g2"><span>` +
        `${n ? (n === 1 ? "Puede 1" : `Pueden ${n}`) : "Nadie puede sin romper una regla: en su columna está el motivo."}`) +
      `${mejores.length ? ":" : ""}</span>` +
      mejores
        .map(
          (g, i) =>
            `<button class="btn ${i ? "claro" : "prim"}" data-zasig="${g.p.id}" ${ro ? "disabled" : ""} title="${esc(`Asignarle el turno. ${g.texto}`)}">` +
            `<span>${esc(g.p.nombre)}</span> ${hTxt(g.horas)}</button>`
        )
        .join("") +
      `</div>${verSorteo}${b("bZSoltar", "Soltar", "Deja de señalar este turno")}</div>`
    );
  }
  const mas = `<button class="btn claro" id="bTurnoDia" ${ro ? "disabled" : ""} title="Un turno normal o de capacitación (OJT)">+ Turno</button>`;
  if (d) {
    const iso = fechaISO(APP.rec.mes, d),
      n = V.pendientes[iso].length,
      m = malos[d] || 0,
      hayD = filasSorteo(d).length;
    const t = !hayD
      ? "sin turnos en el sorteo"
      : n
        ? n === 1
          ? "falta 1 turno"
          : `faltan ${n} turnos`
        : "todos los turnos tienen persona";
    return (
      `<div class="sb-guia ${hayD && !n && !m ? "ok" : ""}"><div class="sb-g1"><b>${diaLargo(iso)}: ${t}</b><span>` +
      `${m ? `${cuantos(m, "cosa", "cosas")} por corregir, con borde rojo.` : n ? "Toca un turno de abajo para ver quién puede." : ""}</span></div>` +
      (`<div class="sb-g2"></div>` +
        `${mas}${verSorteo}${b("bZSoltar", "Cerrar el día", "Deja la columna del mismo ancho que las demás")}</div>`)
    );
  }
  const t = !hay
      ? "Todavía no hay turnos en el sorteo de este mes"
      : !V.ps.length
        ? "Primero agrega las personas"
        : nMes
          ? nMes === 1
            ? "Falta 1 turno en el mes"
            : `Faltan ${nMes} turnos en el mes`
          : "Mes completo: todos los turnos tienen persona",
    s = !hay
      ? "Escríbelos en el sorteo de cada día o agrégalos aquí."
      : !V.ps.length
        ? "Más, Agregar persona o Importar programación."
        : nMes
          ? "Toca o arrastra uno: en su día sale en verde quien puede."
          : "";
  return (
    `<div class="sb-guia ${hay && V.ps.length && !nMes ? "ok" : ""}"><div class="sb-g1"><b>${t}</b><span>${s}` +
    `</span>` +
    `</div>` +
    (`<div class="sb-g2"></div>` +
      `${mas}${b("bMesVent", "En otra ventana", "Para tener la sábana en la segunda pantalla: se actualiza sola con cada cambio")}` +
      `</div>`)
  );
}

// Una casilla de la sábana. g: qué tal le queda el turno señalado a esa persona (solo en la columna del día abierto).
function htmlCeldaSabana(p, d, { V, g, abierta }) {
  const iso = fechaISO(APP.rec.mes, d),
    { inf, al } = V.celdas[`${p.id}|${iso}`],
    datos = `data-p="${p.id}" data-iso="${iso}"`,
    avisos = al.map(a => `\n${a[1]}`).join(""),
    nota = inf.c && inf.c.nota ? `\nNota: ${inf.c.nota}` : "";
  if (g && g.nivel < 3 && !g.esta) {
    const puede = g.nivel < 2;
    return (
      `<td class="sb-c ab ${puede ? `si n${g.nivel}` : "no"}" ${datos} title="${esc(`${p.nombre}: ${g.texto}${g.tit ? `\n${g.tit}` : ""}`)}">` +
      `${puede ? "✓ puede" : `<span>${esc(g.texto)}</span>`}</td>`
    );
  }
  // "sin cursos registrados" es de la persona, no de la casilla: va una sola vez en el Resumen
  const rojo = al.some(a => a[0] === "rojo"),
    ama = !rojo && al.some(a => !/^No tiene cursos registrados/.test(a[1])),
    marca = rojo ? "rojo" : ama ? "ama" : "";
  let x = "";
  if (inf.t) {
    const partido = (SC.leerHorario(inf.texto, false, cfg()).horas || []).length === 4;
    x =
      `<span class="sb-t ${franjaTurno(inf.t)} ${inf.tipo === "turno" ? "" : "mano"} ${SC.esOjt(inf.texto) ? "ojt" : ""} ${partido ? "partido" : ""} ${marca} ${g && g.esta ? "esta" : ""} ${APP.dzUlt === `${p.id}|${iso}` ? "pop" : ""}" data-zt="${inf.tipo === "turno" ? inf.fila.id : ""}">` +
      `${horaSabana(inf.t, inf.texto, abierta)}</span>`;
  } else if (inf.texto || marca)
    x =
      `<span class="sb-x ${inf.tipo === "D" ? "d" : ""} ${marca}">` +
      `${esc(inf.tipo === "roto" ? "?" : abierta ? inf.texto : SC.up(inf.texto || "").slice(0, 4))}</span>`;
  const dice = inf.texto ? (inf.req ? `${corto(inf.texto)}\n${pideTurno(inf.req)}` : inf.texto) : "sin turno";
  return (
    `<td class="sb-c ${abierta ? "ab" : ""}" ${datos} title="${esc(`${p.nombre}, ${diaLargo(iso).toLowerCase()}: ${dice}${avisos}${nota}`)}">` +
    `${x}${nota ? `<i class="nota-i"></i>` : ""}</td>`
  );
}

// Horas de cada persona en el mes, y si pasa el tope: { h, pasa }.
function horasSabana(V, p, ds) {
  const mes = semanasMes().find(s => s.mes);
  let h = 0,
    pasa = false;
  for (const d of ds) {
    const x = V.celdas[`${p.id}|${fechaISO(APP.rec.mes, d)}`];
    h += horasInf(x.inf);
    if (x.al.some(a => a[0] === "rojo" && claseAlerta(a[1]) === "horas")) pasa = true;
  }
  return { h, pasa: pasa || !!(mes && !esPercP(p) && h > mes.tope + 1e-6) };
}

// Los turnos sin persona de un día, debajo de su columna.
function htmlSinPersona(V, d, abierta) {
  const iso = fechaISO(APP.rec.mes, d),
    l = V.pendientes[iso]
      .map(f => ({ f, req: requisitos(d, f) }))
      .sort((a, b) => a.req.t.ini - b.req.t.ini || a.req.t.fin - b.req.t.fin);
  return (
    `<td class="${abierta ? "ab" : ""}" data-zdia="${d}">` +
    (l.length
      ? `<small>${l.length}</small><div class="sb-fs">` +
        `${l
          .map(
            ({ f, req }) =>
              `<button class="sb-t ${franjaTurno(req.t)} ${req.tipo === "OJT" ? "ojt" : ""} ${APP.dzFila === f.id ? "act" : ""}" data-zf="${f.id}" data-iso="${iso}" aria-pressed="${APP.dzFila === f.id}" title="${esc(`${corto(f.horario)}\n${pideTurno(req)}`)}">` +
              `${horaSabana(req.t, f.horario, abierta)}</button>`
          )
          .join("")}` +
        `</div>`
      : `<small class="l">${filasSorteo(d).length ? "✓" : "–"}</small>`) +
    `</td>`
  );
}

// Pantalla La sábana.
function renderSabana(main) {
  const antes = $("#sabana");
  if (antes) Object.assign(APP, { dzArriba: antes.scrollTop, dzIzq: antes.scrollLeft });
  const V = validarProg(),
    ds = diasDelMes(),
    malos = malosPorDia(V),
    ro = soloLectura(),
    d = diaAbierto();
  let D = d && APP.dzFila ? datosArmarDia(d, V) : null;
  if (!D || !D.fila) {
    D = null;
    APP.dzFila = null; // el turno señalado ya no está o es de otro día
  }
  const por = D ? Object.fromEntries(D.gente.map(g => [g.p.id, g])) : {},
    n = Object.values(V.pendientes).reduce((x, l) => x + l.length, 0);
  APP.progOrden = V.ps.map(p => p.id); // para copiar y pegar desde el menú
  const cab = ds
    .map(x => {
      const iso = fechaISO(APP.rec.mes, x),
        dw = dowISO(iso);
      return (
        `<th data-zdia="${x}" class="${x === d ? "ab" : ""} ${dw === 0 || dw === 6 ? "fin" : ""}" title="${diaLargo(iso)}${malos[x] ? `: ${malos[x]} por corregir` : ""}. Clic para abrirlo">` +
        `<small>${DSEM_L[dw][0]}</small>${+x}${malos[x] ? `<i></i>` : ""}</th>`
      );
    })
    .join("");
  const filas = V.ps
    .map(p => {
      const { h, pasa } = horasSabana(V, p, ds);
      return (
        `<tr data-zp="${p.id}">` +
        `<th class="q" title="${esc(`${p.nombre}\n${tiposDe(p).join(", ")}\n${cursosDe(p).join(", ") || "Sin cursos registrados"}`)}"${estiloColorP(p)}>` +
        (`${esc(p.nombre || "(sin nombre)")}</th><td class="hs ${pasa ? "pasa" : ""}" title="${hTxt(h)} en el mes">` +
          `${Math.round(h)}</td>`) +
        `${ds.map(x => htmlCeldaSabana(p, x, { V, g: x === d ? por[p.id] : null, abierta: x === d })).join("")}</tr>`
      );
    })
    .join("");
  main.innerHTML =
    `${avisoHist()}${htmlCabProg(V)}<div class="dz" id="diaP">${htmlGuiaSabana({ V, d, D, malos, ro })}` +
    (`<div class="sb" id="sabana"><table><colgroup><col class="c1"><col class="c2">` +
      `${ds.map(x => `<col${x === d ? ` class="cab"` : ""}>`).join("")}`) +
    (`</colgroup><thead><tr><th class="q">Persona</th><th class="hs">Horas</th>${cab}</tr></thead><tbody>${filas}` + `</tbody>`) +
    `<tfoot><tr><th class="q" colspan="2"><b>Sin persona: ${n}</b>` +
    `<button class="btn prim" id="bUbicar" ${V.ps.length && n && !ro ? "" : "disabled"}>Ubicar automáticamente</button>` +
    (`<button class="btn claro" data-borrauto ${ro ? "disabled" : ""} title="Quita solo los turnos y descansos que puso la app, en todo el mes. Lo que hiciste a mano se queda">Borrar lo automático</button>` +
      `</th>`) +
    `${ds.map(x => htmlSinPersona(V, x, x === d)).join("")}</tr></tfoot></table></div>` +
    `${htmlPieArmar(resumenProg(ds, V))}</div>`;
  bindTabsProg();
  bindCabProg();
  bindAccionesProg();
  bindPieArmar();
  bindSabana(D, d, ro);
  ajustarAltoDia();
  dejarALaVista(D);
  APP.dzUlt = null;
  menuCelda();
}

// Deja la sábana donde estaba. Si se acaba de señalar un turno o de buscar a alguien, lo pone a la vista.
function dejarALaVista(D) {
  const s = $("#sabana"),
    alto = () => s.clientHeight - s.querySelector("thead").offsetHeight - s.querySelector("tfoot").offsetHeight;
  s.scrollTop = APP.dzArriba || 0;
  s.scrollLeft = APP.dzIzq || 0;
  const ver = tr => {
    const y = tr.offsetTop - s.querySelector("thead").offsetHeight;
    if (y < s.scrollTop || y + tr.offsetHeight > s.scrollTop + alto()) s.scrollTop = Math.max(0, y - alto() / 2);
  };
  if (APP.dzFoco) {
    const tr = s.querySelector(`[data-zp="${APP.dzFoco}"]`);
    if (tr) {
      ver(tr);
      tr.classList.add("destello");
    }
  } else if (APP.dzVer && D) {
    const mejor = D.pueden[0],
      vis = D.pueden.some(g => {
        const y = s.querySelector(`[data-zp="${g.p.id}"]`).offsetTop - s.querySelector("thead").offsetHeight;
        return y >= s.scrollTop && y + 20 < s.scrollTop + alto();
      });
    if (mejor && !vis) ver(s.querySelector(`[data-zp="${mejor.p.id}"]`));
  }
  if (APP.dzVer && s.scrollWidth > s.clientWidth) {
    const th = s.querySelector("thead th.ab");
    if (th) s.scrollLeft = Math.max(0, th.offsetLeft - s.clientWidth / 2);
  }
  APP.dzFoco = null;
  APP.dzVer = false;
  const act = s.querySelector(".sb-fs .act");
  if (act) act.parentElement.scrollTop = Math.max(0, act.offsetTop - act.parentElement.offsetTop - 30);
  s.onscroll = () => {
    APP.dzArriba = s.scrollTop;
    APP.dzIzq = s.scrollLeft;
  };
}

// Cuántas personas tienen algo que no cumple en cada día.
function malosPorDia(V) {
  const n = {};
  for (const [k, x] of Object.entries(V.celdas)) {
    const iso = k.slice(-10);
    if (enMes(iso) && x.al.some(a => a[0] === "rojo")) n[iso.slice(8)] = (n[iso.slice(8)] || 0) + 1;
  }
  return n;
}

// Pone el turno señalado en una persona y señala el siguiente de ese día.
function asignarEnDia(iso, pid, origen) {
  APP.dzUlt = `${pid}|${iso}`;
  const queda = filaId => {
    const l = validarProg()
      .pendientes[iso].map(f => ({ f, t: tiempos(f.horario) }))
      .filter(x => x.f.id !== filaId)
      .sort((a, b) => a.t.ini - b.t.ini || a.t.fin - b.t.fin);
    return l.length ? l[0].f.id : null;
  };
  APP.dzFila = origen.fila ? queda(origen.fila) : null;
  if (!ponerTurnoEn(origen, pid)) render();
}

// Suelta el turno señalado; si no hay, cierra el día abierto.
function soltarSabana() {
  if (APP.dzFila) APP.dzFila = null;
  else APP.dzDia = "";
  render();
}

// Conecta los botones de la franja amarilla y el arrastre.
function bindSabana(D, d, ro) {
  const on = (id, fn) => {
    const b = $(id);
    if (b) b.onclick = fn;
  };
  on("#bZSorteo", () => {
    APP.dia = d;
    APP.capa = "proy";
    render();
    window.scrollTo(0, 0);
  });
  on("#bZSoltar", soltarSabana);
  on("#bTurnoDia", () => agregarTurno());
  on("#bMesVent", () => abrirVentana(null, "sabana"));
  document
    .querySelectorAll("[data-zasig]")
    .forEach(b => (b.onclick = () => asignarEnDia(D.iso, b.dataset.zasig, origenSenalado(D))));
  document.querySelectorAll("#sabana thead [data-zdia]").forEach(
    b =>
      (b.onclick = () => {
        Object.assign(APP, { dzDia: b.dataset.zdia === d ? "" : b.dataset.zdia, dzFila: null });
        render();
      })
  );
  $("#sabana").onpointerdown = e => tomarTurnoSabana(D, ro, e);
}

// De dónde sale el turno señalado: de la lista de abajo o de la persona que lo tiene.
const origenSenalado = D => {
  const de = D.gente.find(g => g.esta);
  return de ? { iso: D.iso, pid: de.p.id } : { iso: D.iso, fila: D.fila.id };
};

// Clic en un turno: lo señala. Clic en una casilla: asigna si está en verde; si no, abre su menú.
function clicSabana(D, ro, { f, c }) {
  if (f) {
    const ya = APP.dzFila === f.dataset.zf;
    Object.assign(APP, { dzDia: f.dataset.iso.slice(8), dzFila: ya ? null : f.dataset.zf, dzVer: !ya });
  } else if (!ro && D && c.classList.contains("si")) {
    asignarEnDia(D.iso, c.dataset.p, origenSenalado(D));
    return;
  } else if (!ro || c.querySelector("[data-zt]")) {
    APP.progSel = { pid: c.dataset.p, iso: c.dataset.iso };
    APP.progMenu = true;
  }
  render();
}

// Clic o arrastre de un turno. Se mueve solo dentro de su día: a otra persona, o de vuelta abajo para quitarlo.
function tomarTurnoSabana(D, ro, e) {
  const f = e.target.closest("[data-zf]"),
    c = e.target.closest(".sb-c");
  if ((!f && !c) || e.button) return;
  e.preventDefault();
  const t = f || c.querySelector("[data-zt]"),
    iso = (f || c).dataset.iso,
    dia = iso.slice(8),
    fila = f ? f.dataset.zf : t ? t.dataset.zt : "",
    pid = f ? null : c.dataset.p,
    clase = t ? t.className.match(/z-\w+/) : null,
    fl = fila && filasSorteo(dia).find(x => x.id === fila),
    x0 = e.clientX,
    y0 = e.clientY;
  let fant = null;
  const bajo = ev => {
    const x = document.elementFromPoint(ev.clientX, ev.clientY),
      cel = x && x.closest(".sb-c"),
      pie = x && x.closest("tfoot td");
    return { c: cel && cel.dataset.iso === iso ? cel : null, pie: pie && pie.dataset.zdia === dia ? pie : null };
  };
  const limpiar = () => document.querySelectorAll(".sb .sobre").forEach(x => x.classList.remove("sobre"));
  const mover = ev => {
    if (!fant) {
      if (!fila || ro || Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      // al empezar a moverlo se abre su día y se ve quién puede
      if (APP.dzFila !== fila) {
        Object.assign(APP, { dzDia: dia, dzFila: fila });
        render();
      }
      fant = document.createElement("div");
      fant.className = `fant-p dz-fant ${clase ? clase[0] : ""}`;
      fant.textContent = fl ? corto(fl.horario) : "";
      document.body.appendChild(fant);
    }
    fant.style.left = ev.clientX - 30 + "px";
    fant.style.top = ev.clientY - 18 + "px";
    limpiar();
    const b = bajo(ev),
      s = $("#sabana"),
      r = s.getBoundingClientRect(),
      pie = s.querySelector("tfoot").getBoundingClientRect().top;
    if (b.c) b.c.classList.add("sobre");
    else if (b.pie && pid) b.pie.classList.add("sobre");
    if (ev.clientY < r.top + 60) s.scrollTop -= 14;
    else if (ev.clientY > pie - 30 && ev.clientY < pie) s.scrollTop += 14;
  };
  const quitar = () => {
    removeEventListener("pointermove", mover);
    removeEventListener("pointerup", soltar);
    removeEventListener("pointercancel", quitar);
    if (fant) fant.remove();
    limpiar();
  };
  const soltar = ev => {
    const movio = !!fant,
      b = bajo(ev);
    quitar();
    if (!movio) clicSabana(D, ro, { f, c });
    else if (b.pie && pid)
      cambioProg(() => ponerCelda(pid, iso, { nota: (celda(pid, iso) || {}).nota })); // sigue señalado
    else if (b.c && b.c.dataset.p !== pid) asignarEnDia(iso, b.c.dataset.p, pid ? { iso, pid } : { iso, fila });
    else if (pid) {
      APP.dzFila = null;
      render();
    }
  };
  addEventListener("pointermove", mover);
  addEventListener("pointerup", soltar);
  addEventListener("pointercancel", quitar);
}

// La vista ocupa el alto de la pantalla: solo se desplaza la sábana.
function ajustarAltoDia() {
  const g = $("#diaP");
  if (!g) return;
  g.style.height = Math.max(430, window.innerHeight - (g.getBoundingClientRect().top + window.scrollY) - 8) + "px";
}

// Nota del día de una persona, desde el menú (en la tabla se escribe en la franja de abajo).
async function escribirNota(pid, iso) {
  const c = celda(pid, iso) || {};
  const html = `<input id="txtNota" style="width:100%;padding:6px" value="${esc(c.nota || "")}" placeholder="Nota del día">`;
  if ((await dialogo("Nota del día", html, [{ t: "Cancelar" }, { t: "Guardar", prim: true }])) !== 1) return;
  const n = SC.norm($("#txtNota").value);
  cambioProg(() => ponerCelda(pid, iso, Object.assign({}, celda(pid, iso) || {}, { nota: n || undefined })));
}
