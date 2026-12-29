/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 48 · Armar el día y ver el mes (Programación)
   ──────────────────────────────────────────────────────────────────────────
   Otra forma de hacer la misma programación de la tabla (capítulo 14):
   - Armar el día: a la izquierda los turnos del sorteo sin persona; al centro la gente. Al tomar un turno suben los que
     pueden hacerlo, con el hueco en su hora, y los demás dicen por qué no. Se arrastra o se toca Asignar.
   - El mes: todas las personas y todos los días en pequeño. Se puede abrir en otra ventana (segunda pantalla).
   - Resumen: por corregir, advertencias, por asignar y lo que está perfecto, del día o del mes.
   No guarda nada propio ni tiene reglas propias: lee y escribe las mismas celdas (ponerCelda) y pregunta a las mismas reglas
   (revisarPersona). Para saber si alguien puede, pone el turno de mentira, revisa a esa persona y lo quita.
   Lo que no cumple conserva su color y lleva una marca roja; la advertencia, una amarilla.
   Usa:  validarProg(), revisarPersona(), ponerTurnoEn(), menuCelda() (capítulo 14), semanasMes() (34), abrirVentana() (24).
   Deja: vistaProg(), ponerVistaProg(), renderArmarDia(), renderArmarMes(), resumenProg(), irADiaArmar(), ajustarAltoDia().
   ══════════════════════════════════════════════════════════════════════════ */

const NOMBRE_VISTA = { dia: "Armar el día", mes: "El mes" };
const VISTAS_PROG = ["dia", "mes", "plantilla", "cobertura", "restricciones"];

/* ---------------- qué vista se ve ---------------- */
// La vista abierta; si no hay ninguna, la última que se usó en este computador.
function vistaProg() {
  if (VISTAS_PROG.includes(APP.progVista)) return APP.progVista;
  let v = null;
  try {
    v = localStorage.getItem("sl_vistaProg");
  } catch (e) {}
  return ["dia", "mes", "plantilla"].includes(v) ? v : "dia";
}

// Cambia de vista y la recuerda para la próxima vez (Cobertura y Restricciones no se recuerdan).
function ponerVistaProg(v) {
  APP.progVista = v;
  APP.verResProg = false;
  if (["dia", "mes", "plantilla"].includes(v))
    try {
      localStorage.setItem("sl_vistaProg", v);
    } catch (e) {}
}

// El día que se está armando: el último que se abrió aquí, el del sorteo que se estaba viendo o el primero con turnos sin
// persona.
function diaArmar(V) {
  const ds = diasDelMes();
  if (ds.includes(APP.dzDia)) return APP.dzDia;
  if (ds.includes(APP.diaSorteo)) return APP.diaSorteo;
  return ds.find(d => (V.pendientes[fechaISO(APP.rec.mes, d)] || []).length) || ds[0];
}

// Abre un día para armarlo, con una persona o un turno señalado. Desde la ventana del mes, lo abre en la original.
function irADiaArmar(d, { pid = null, fila = null } = {}) {
  if (VENTANA.P && VENTANA.P.irADiaArmar) {
    VENTANA.P.irADiaArmar(d, { pid, fila });
    return;
  }
  APP.dia = "PROG";
  APP.capaProg = "proy";
  Object.assign(APP, { progVista: "dia", dzDia: d, dzFila: fila, dzFoco: pid, dzArriba: 0, verResProg: false, progSel: null });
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

// Todo lo que muestra Armar el día: { iso, pend, fila, req, gente: [{ p, inf, al, v, nivel, texto, … }], pueden }.
// nivel: 0 puede; 1 puede con una advertencia; 2 no debería; 3 ya tiene algo ese día.
function datosArmarDia(d, V = validarProg()) {
  const iso = fechaISO(APP.rec.mes, d),
    pend = V.pendientes[iso]
      .map(f => ({ f, req: requisitos(d, f) }))
      .sort((a, b) => a.req.t.ini - b.req.t.ini || a.req.t.fin - b.req.t.fin),
    sem = semanasMes().find(s => s.dias.includes(iso));
  // el turno señalado: uno sin persona o, si se está moviendo, el que ya tiene alguien
  const todas = filasSorteo(d),
    fila = todas.find(f => f.id === APP.dzFila) || (pend[0] || {}).f || null,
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
async function agregarTurno(d = vistaProg() === "dia" ? APP.dzDia : APP.dzDia || diasDelMes()[0]) {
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
    Object.assign(APP, { dzDia: d, dzFila: f ? f.id : null, dzArriba: 0 });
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
    `<div class="dz-pie"><span><i class="dz-m rojo">!</i>No cumple una regla</span><span>` +
    `<i class="dz-m ama">!</i>Advertencia</span>` +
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

/* ---------------- armar el día ---------------- */
// Franja del día en que entra un turno: da el color de la ficha (las mismas del Resumen del mes).
const franjaTurno = t => ["z-mad", "z-man", "z-med", "z-tar"][franjaDe(t.ini)];

// Los días del mes con lo que les falta.
function htmlDiasArmar(D, malos) {
  return (
    `<div class="dz-dias" role="group" aria-label="Días del mes">` +
    diasDelMes()
      .map(d => {
        const iso = fechaISO(APP.rec.mes, d),
          n = D.V.pendientes[iso].length,
          hay = filasSorteo(d).length,
          m = malos[d] || 0;
        const est = n ? `faltan ${n}` : !hay ? "sin turnos en el sorteo" : m ? "por revisar" : "listo";
        return (
          `<button data-zdia="${d}" class="${d === D.d ? "act" : ""} ${!n && hay && !m ? "listo" : ""}" title="${diaLargo(iso)}: ${est}${m ? `, ${m} por corregir` : ""}">` +
          (`<small>${DSEM_L[dowISO(iso)][0]}</small><b>${+d}</b><span class="${n ? "f" : ""}">` +
            `${n || (!hay ? "–" : m ? "0" : "listo")}</span>${m ? `<i class="dz-m rojo">!</i>` : ""}</button>`)
        );
      })
      .join("") +
    `</div>`
  );
}

// Barra del día: cuánto falta y qué sigue.
function htmlBarraDia(D, malos) {
  const n = D.pend.length,
    m = malos[D.d] || 0,
    lleno = !n && D.total,
    bien = lleno && !m,
    ds = diasDelMes(),
    i = ds.indexOf(D.d),
    sig = [...ds.slice(i + 1), ...ds.slice(0, i)].find(d => D.V.pendientes[fechaISO(APP.rec.mes, d)].length);
  const np = D.pueden.length;
  const guia = !D.total
    ? "Este día no tiene turnos en el sorteo."
    : !D.V.ps.length
      ? "Primero agrega las personas: Más, Agregar persona o Importar programación."
      : lleno
        ? m
          ? `Todos los turnos tienen persona, pero hay ${cuantos(m, "cosa", "cosas")} por corregir. Mira el Resumen.`
          : "Todos los turnos tienen persona y no se rompió ninguna regla."
        : `Sigue el turno de <b>${esc(corto(D.fila.horario))}` +
          `</b>. ${np ? `Lo ${np === 1 ? "puede" : "pueden"} hacer ${cuantos(np, "persona", "personas")}.` : "Nadie puede sin romper una regla: mira el motivo de cada uno."}`;
  return (
    `<div class="dz-barra ${bien ? "ok" : ""}"><b class="dz-tit">` +
    `${diaLargo(D.iso)}: ${!D.total ? "sin turnos" : lleno ? (m ? "por revisar" : "completo") : n === 1 ? "falta 1" : `faltan ${n}`}` +
    `</b>` +
    (`<span class="dz-av" aria-hidden="true"><i style="width:${D.total ? ((D.total - n) / D.total) * 100 : 0}%"></i>` +
      `</span><span class="dz-guia">${guia}</span>`) +
    (lleno && sig
      ? `<button class="btn prim" data-zdia="${sig}">Seguir con el ${diaLargo(fechaISO(APP.rec.mes, sig)).toLowerCase()}` +
        `</button>`
      : "") +
    (`<button class="btn claro" id="bZSorteo" title="Abre el sorteo de este día">Ver el sorteo</button>` +
      `<button class="btn claro" id="bMesVent" title="Para tener el mes en la segunda pantalla: se actualiza solo con cada cambio">El mes en otra ventana</button>` +
      `</div>`)
  );
}

// Una persona: nombre, horas, su turno en la línea de 24 horas y si puede con el turno señalado.
function htmlPersonaDia(g, D) {
  const { p, inf } = g,
    pc = x => `${(Math.min(1440, x) / 1440) * 100}%`,
    tope = D.sem ? D.sem.tope : 0,
    perc = esPercP(p),
    puede = g.nivel < 2;
  const hueco =
    g.nivel < 3 && D.req
      ? `<span class="dz-hueco" style="left:${pc(D.req.t.ini % 1440)};width:calc(${pc(D.req.t.fin - (D.req.t.ini - (D.req.t.ini % 1440)))} - ${pc(D.req.t.ini % 1440)})">` +
        `</span>`
      : "";
  let ficha = "";
  if (["turno", "manual", "curso"].includes(inf.tipo) && inf.t) {
    const a = inf.t.ini % 1440,
      z = Math.min(1440, a + inf.t.fin - inf.t.ini),
      f = inf.fila && inf.fila.fijo && inf.req.tipo !== "OJT" ? inf.req.tipo : "";
    ficha =
      `<span class="dz-t ${franjaTurno(inf.t)} ${inf.tipo === "turno" ? "" : "mano"} ${SC.esOjt(inf.texto) ? "ojt" : ""} ${g.marca} ${g.esta ? "esta" : ""} ${APP.dzUlt === `${p.id}|${D.iso}` ? "pop" : ""}" data-zt="${inf.tipo === "turno" ? inf.fila.id : ""}" style="left:${pc(a)};width:calc(${pc(z)} - ${pc(a)})" ` +
      `title="${esc(`${inf.texto}${inf.req ? `\n${pideTurno(inf.req)}` : ""}${g.tit ? `\n${g.tit}` : ""}`)}">${esc(corto(inf.texto))}${f ? ` · ${f[0]}${f.slice(1).toLowerCase()}` : ""}${inf.tipo === "turno" ? "" : " ✎"}` +
      `${g.marca ? `<i class="dz-m ${g.marca}">!</i>` : ""}</span>`;
  } else if (inf.texto && inf.tipo !== "D") ficha = `<span class="dz-nov">${esc(inf.texto)}</span>`;
  const uso = tope && !perc ? Math.min(100, (g.horas / tope) * 100) : 0,
    mas = puede && tope && !perc ? Math.min(100 - uso, (g.suma / tope) * 100) : 0,
    cur = cursosDe(p).join(", ") || "Sin cursos registrados";
  return (
    `<div class="dz-p n${g.nivel} ${puede ? "puede" : ""}" data-zp="${p.id}">` +
    (`<div class="dz-q" title="${esc(`${p.nombre}\n${tiposDe(p).join(", ")}\n${cur}`)}"><b>` +
      `${esc(p.nombre || "(sin nombre)")}</b><small>${esc(
        [
          tiposDe(p)
            .filter(x => x !== "TODO")
            .join(", "),
          cur
        ]
          .filter(Boolean)
          .join(" · ")
      )}</small></div>`) +
    (`<div class="dz-hs" title="${D.sem && D.sem.mes ? "Horas del mes" : "Horas de la semana, de lunes a domingo"}${tope && !perc ? `. Tope: ${hTxt(tope)}` : ""}">` +
      `<span><i style="width:${uso}%" class="${tope && !perc && g.horas > tope + 1e-6 ? "pasa" : ""}"></i>` +
      `<i class="mas n${g.nivel}" style="width:${mas}%"></i></span>${hTxt(g.horas)}</div>`) +
    `<div class="dz-h" data-p="${p.id}" data-iso="${D.iso}">${hueco}${ficha}</div>` +
    (`<div class="dz-e ${g.marca}" title="${esc(g.tit || g.texto)}"><span>` +
      `${g.mejor ? "<b>Mejor opción.</b> " : ""}${esc(g.texto)}</span>` +
      (`${puede ? `<button class="btn ${g.mejor ? "prim" : "claro"}" data-zasig="${p.id}">Asignar</button>` : ""}` + `</div>`) +
      `</div>`)
  );
}

// Pantalla Armar el día.
function renderArmarDia(main) {
  const V = validarProg(),
    d = diaArmar(V);
  APP.dzDia = d;
  const D = datosArmarDia(d, V),
    malos = malosPorDia(V),
    ro = soloLectura();
  APP.progOrden = V.ps.map(p => p.id); // para copiar y pegar desde el menú
  const horas = [0, 4, 8, 12, 16, 20, 24]
    .map(h => `<span style="left:${(h / 24) * 100}%">${String(h).padStart(2, "0")}</span>`)
    .join("");
  main.innerHTML =
    `${avisoHist()}${htmlCabProg(V)}<div class="dz" id="diaP">${htmlDiasArmar(D, malos)}${htmlBarraDia(D, malos)}` +
    `<div class="dz-c">` +
    (`<div class="dz-lista" id="dzLista"><div class="dz-lt"><b>Turnos por asignar</b>` +
      `<button class="btn claro" id="bTurnoDia" ${ro ? "disabled" : ""} title="Un turno normal o de capacitación (OJT)">+ Turno</button>` +
      `</div><div class="dz-fs">`) +
    D.pend
      .map(
        ({ f, req }) =>
          `<button class="dz-f ${franjaTurno(req.t)} ${req.tipo === "OJT" ? "ojt" : ""} ${D.fila && f.id === D.fila.id ? "act" : ""}" data-zf="${f.id}" aria-pressed="${!!(D.fila && f.id === D.fila.id)}">` +
          (`<b>${esc(corto(f.horario))}</b>` +
            `${APP.dzFila === f.id ? htmlVuelosTurno(d, f) : `<span>${esc(pideTurno(req))}</span>`}</button>`)
      )
      .join("") +
    (D.pend.length
      ? ""
      : `<p class="dz-fin">` +
        `${D.total ? "No queda ninguno." : "Agrega un turno, o escríbelos en el sorteo de este día y aparecen aquí."}</p>`) +
    `</div>` +
    `<button class="btn prim" id="bUbicar" ${D.V.ps.length && Object.values(D.V.pendientes).some(l => l.length) && !ro ? "" : "disabled"}>Ubicar automáticamente</button>` +
    `<button class="btn claro" data-borrauto ${ro ? "disabled" : ""} title="Quita solo los turnos y descansos que puso la app, en todo el mes. Lo que hiciste a mano se queda">Borrar lo automático</button>` +
    (`<small>${ro ? "Solo lectura." : "Arrástralos a una persona; para quitar uno, tráelo aquí. Clic en un turno: sus vuelos. Clic en una persona: descanso, escribir, nota…"}` +
      `</small></div>`) +
    (`<div class="dz-g"><div class="dz-gente" id="dzGente"><div class="dz-th"><span>` +
      `${D.fila ? "Primero, quienes pueden" : "Persona"}</span><span>` +
      `${D.sem && D.sem.mes ? "Horas del mes" : "Horas de la semana"}</span><span class="dz-hh">${horas}</span><span>` +
      `</span></div>`) +
    (`${D.gente.map(g => htmlPersonaDia(g, D)).join("")}</div></div></div>` + `${htmlPieArmar(resumenProg([d], V))}</div>`);
  bindTabsProg();
  bindCabProg();
  bindAccionesProg();
  bindPieArmar();
  bindArmarDia(D, ro);
  ajustarAltoDia();
  const act = $("#dzLista .dz-f.act");
  if (act) act.scrollIntoView({ block: "nearest" }); // el turno señalado siempre a la vista
  const l = $("#dzGente");
  l.scrollTop = APP.dzArriba || 0;
  l.onscroll = () => (APP.dzArriba = l.scrollTop);
  if (APP.dzFoco) {
    const x = l.querySelector(`[data-zp="${APP.dzFoco}"]`);
    if (x) x.classList.add("destello");
    APP.dzFoco = null;
  }
  APP.dzUlt = null;
  menuCelda();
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

// Pone el turno señalado en una persona y pasa al siguiente.
function asignarEnDia(D, pid, origen) {
  APP.dzUlt = `${pid}|${D.iso}`;
  APP.dzFila = null;
  APP.dzArriba = 0;
  if (!ponerTurnoEn(origen, pid)) render();
}

// Conecta los clics y el arrastre de Armar el día.
function bindArmarDia(D, ro) {
  document.querySelectorAll("[data-zdia]").forEach(
    b =>
      (b.onclick = () => {
        Object.assign(APP, { dzDia: b.dataset.zdia, dzFila: null, dzArriba: 0, verResProg: false });
        render();
      })
  );
  const s = $("#bZSorteo");
  s.onclick = () => {
    APP.dia = D.d;
    APP.capa = "proy";
    render();
    window.scrollTo(0, 0);
  };
  $("#bTurnoDia").onclick = () => agregarTurno(D.d);
  $("#bMesVent").onclick = () => abrirVentana(null, "mes");
  document.querySelectorAll("[data-zasig]").forEach(b => {
    b.disabled = ro;
    b.onclick = () => {
      const de = D.gente.find(g => g.esta);
      asignarEnDia(D, b.dataset.zasig, de ? { iso: D.iso, pid: de.p.id } : { iso: D.iso, fila: D.fila.id });
    };
  });
  $("#diaP").onpointerdown = e => tomarTurnoDia(D, ro, e);
}

// Clic o arrastre de un turno. Con un clic se señala el turno (en la lista) o se abre el menú de la persona.
function tomarTurnoDia(D, ro, e) {
  const f = e.target.closest("[data-zf]"),
    t = e.target.closest(".dz-t"),
    h = e.target.closest(".dz-h");
  if ((!f && !h) || e.button) return;
  e.preventDefault();
  const fila = f ? f.dataset.zf : t ? t.dataset.zt : "",
    pid = f ? null : h.dataset.p,
    texto = (f ? f.querySelector("b") : t || h).textContent.replace(/!$/, ""),
    clase = (f || t || h).className.match(/z-\w+/),
    x0 = e.clientX,
    y0 = e.clientY;
  let fant = null;
  const bajo = ev => {
    const x = document.elementFromPoint(ev.clientX, ev.clientY);
    return x ? { p: x.closest("[data-zp]"), lista: x.closest("#dzLista") } : {};
  };
  const limpiar = () => document.querySelectorAll(".dz .sobre").forEach(x => x.classList.remove("sobre"));
  const mover = ev => {
    if (!fant) {
      if (!fila || ro || Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      // al empezar a moverlo, suben quienes pueden
      if (APP.dzFila !== fila) {
        APP.dzFila = fila;
        APP.dzArriba = 0;
        render();
      }
      fant = document.createElement("div");
      fant.className = `fant-p dz-fant ${clase ? clase[0] : ""}`;
      fant.textContent = texto;
      document.body.appendChild(fant);
    }
    fant.style.left = ev.clientX - 30 + "px";
    fant.style.top = ev.clientY - 18 + "px";
    limpiar();
    const b = bajo(ev),
      l = $("#dzGente");
    if (b.p) b.p.classList.add("sobre");
    else if (b.lista && pid) b.lista.classList.add("sobre");
    const r = l.getBoundingClientRect();
    if (ev.clientX > r.left && ev.clientY < r.top + 26) l.scrollTop -= 14;
    else if (ev.clientX > r.left && ev.clientY > r.bottom - 26) l.scrollTop += 14;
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
    if (!movio) {
      if (f) {
        APP.dzFila = fila;
        APP.dzArriba = 0;
      } else if (!ro || (t && fila)) {
        APP.progSel = { pid, iso: D.iso };
        APP.progMenu = true;
      }
      render();
      return;
    }
    if (b.lista && pid) {
      APP.dzFila = fila; // sigue señalado, para dárselo a otra persona
      cambioProg(() => ponerCelda(pid, D.iso, { nota: (celda(pid, D.iso) || {}).nota }));
    } else if (b.p && b.p.dataset.zp !== pid) asignarEnDia(D, b.p.dataset.zp, pid ? { iso: D.iso, pid } : { iso: D.iso, fila });
    else if (pid) {
      APP.dzFila = null;
      render();
    }
  };
  addEventListener("pointermove", mover);
  addEventListener("pointerup", soltar);
  addEventListener("pointercancel", quitar);
}

// La vista ocupa el alto de la pantalla: solo se desplaza la lista de personas.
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

/* ---------------- el mes ---------------- */
// Pantalla El mes: una fila por persona y una casilla por día con la hora de entrada.
function renderArmarMes(main) {
  const V = validarProg(),
    ds = diasDelMes(),
    malos = malosPorDia(V),
    act = VENTANA.P ? null : APP.dzDia;
  const cab = ds
    .map(d => {
      const iso = fechaISO(APP.rec.mes, d),
        n = V.pendientes[iso].length,
        hay = filasSorteo(d).length;
      return (
        `<th data-zmes="${d}" class="${d === act ? "act" : ""}" title="${diaLargo(iso)}: ${n ? `faltan ${n}` : hay ? "todos con persona" : "sin turnos en el sorteo"}${malos[d] ? `, ${malos[d]} por corregir` : ""}. Clic para armarlo">` +
        (`<small>${DSEM_L[dowISO(iso)][0]}</small>${+d}<span class="${n ? "f" : hay ? "l" : ""}">` +
          `${n || (hay ? "✓" : "–")}`) +
        `</span></th>`
      );
    })
    .join("");
  const celdaMes = (p, d) => {
    const iso = fechaISO(APP.rec.mes, d),
      { inf, al } = V.celdas[`${p.id}|${iso}`],
      m = al.length ? (al.some(a => a[0] === "rojo") ? "rojo" : "ama") : "",
      t = inf.t
        ? SC.hhmm(inf.t.ini % 1440).replace(/:00$/, "")
        : inf.tipo === "vacio"
          ? ""
          : inf.tipo === "roto"
            ? "?"
            : SC.up(inf.texto).slice(0, 3);
    return (
      `<td data-zmes="${d}" data-zmp="${p.id}" class="${d === act ? "act" : ""}"${inf.texto || al.length ? ` title="${esc(`${p.nombre}, ${+d}: ${inf.texto || "sin asignar"}${al.map(a => `\n${a[1]}`).join("")}`)}"` : ""}>` +
      (`<span class="${inf.t ? franjaTurno(inf.t) : inf.texto ? "dz-g3" : ""} ${inf.t && inf.tipo !== "turno" ? "mano" : ""}">` +
        `${esc(t)}${m ? `<i class="${m}"></i>` : ""}</span></td>`)
    );
  };
  main.innerHTML =
    `${avisoHist()}${htmlCabProg(V)}<div class="dz" id="diaP"><div class="dz-ley"><span><i class="z-mad">` +
    `</i>Madrugada</span><span><i class="z-man"></i>Mañana</span><span><i class="z-med"></i>Mediodía</span><span>` +
    `<i class="z-tar"></i>Tarde y noche</span><span><i class="z-man mano"></i>Escrito a mano</span>` +
    `<em>El número es la hora de entrada. Toca un día para armarlo.</em></div>` +
    (`<div class="dz-mes" id="dzGente"><table><thead><tr><th class="q">Turnos sin persona</th>${cab}</tr></thead>` + `<tbody>`) +
    V.ps
      .map(
        p =>
          `<tr><th class="q" title="${esc(p.nombre)}">${esc(p.nombre || "(sin nombre)")}</th>` +
          `${ds.map(d => celdaMes(p, d)).join("")}</tr>`
      )
      .join("") +
    `</tbody></table></div>${htmlPieArmar(resumenProg(ds, V))}</div>`;
  bindTabsProg();
  bindCabProg();
  bindAccionesProg();
  bindPieArmar();
  ajustarAltoDia();
  const l = $("#dzGente");
  l.scrollTop = APP.dzArribaMes || 0;
  l.onscroll = () => (APP.dzArribaMes = l.scrollTop);
  l.onclick = e => {
    const c = e.target.closest("[data-zmes]");
    if (c) irADiaArmar(c.dataset.zmes, { pid: c.dataset.zmp || null });
  };
}
