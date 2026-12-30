/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 42 · Volver y salir
   ──────────────────────────────────────────────────────────────────────────
   Botones fijos en la barra de arriba, en todas las pantallas:
     · "← Volver": la pantalla anterior. Cada render() anota la vista (mes abierto, pestaña, capa del día,
       capa y vista de la programación, vista del resumen, base y ficha de la auditoría); Volver desanda.
     · "Salir": guarda, cierra lo que esté abierto (mes, auditoría, historial) y deja el inicio. Siempre al inicio.
     · Esc = Volver, salvo que haya un diálogo, menú, tarjeta, editor o cuadro de texto activo (esos cierran primero).
   La ruta (Inicio › base · mes › pestaña › vista) va en la barra; cada tramo con enlace lleva a ese nivel.
   Usa:  APP, AUD (41), render (06), guardar (04), cambiarRegistro / abrirRegistro (05).
   Deja: anotarVista(), volver(), salir(), htmlRuta().
   ══════════════════════════════════════════════════════════════════════════ */

const NAV = { pila: [], volviendo: false };

const NOMBRE_PEST = {
  RES: "Resumen del mes",
  MAN: "Manning",
  PROG: "Programación",
  NOV: "Novedades",
  ITI: "Itinerario",
  TRA: "Tránsitos",
  AUD: "Auditoría",
  GEN: "Generar manning"
};

const NOMBRE_CAPA = { proy: "Proyección", oper: "Operación", comp: "Comparar" };
const enInicio = () => !APP.rec && APP.dia !== "AUD" && APP.dia !== "GEN";

// La vista que se ve ahora, para poder volver a ella.
function vistaActual() {
  if (enInicio()) return { inicio: true };
  return {
    clave: APP.rec ? APP.rec.clave : null,
    dia: APP.dia || null,
    capa: APP.capa || null,
    capaProg: APP.capaProg || null,
    progVista: APP.progVista || null,
    resVista: APP.resVista || null,
    audBase: AUD.base || null,
    audFicha: !!AUD.ficha
  };
}

// La llamada render() al empezar: anota la vista si cambió (no al volver ni en el historial de solo lectura).
function anotarVista() {
  const v = vistaActual(),
    k = JSON.stringify(v),
    tope = NAV.pila[NAV.pila.length - 1];
  if (NAV.volviendo) {
    NAV.volviendo = false;
    if (tope) NAV.pila[NAV.pila.length - 1] = v;
    else NAV.pila.push(v);
    return;
  } // al volver se corrige la vista de destino, no se agrega
  if (tope && JSON.stringify(tope) === k) return;
  NAV.pila.push(v);
  if (NAV.pila.length > 80) NAV.pila.shift();
}

const puedeVolver = () => NAV.pila.length > 1 || !enInicio();

// Botón ← Volver: regresa a la vista anterior, aunque sea de otra base o de otro mes.
async function volver() {
  if (NAV.pila.length < 2) {
    if (!enInicio()) await salir();
    return;
  }
  NAV.pila.pop();
  const v = NAV.pila[NAV.pila.length - 1];
  if (v.inicio) {
    await salir(true);
    return;
  }
  if (v.clave && (!APP.rec || APP.rec.clave !== v.clave)) {
    // la vista anterior era de otra base o mes
    clearTimeout(tGuardar);
    if (APP.rec) {
      await guardar(true);
      await excelPendiente();
    }
    const r = await DB.get(v.clave);
    if (!r) {
      NAV.pila.pop();
      toast("Esa proyección ya no está guardada.");
      return volver();
    }
    NAV.volviendo = true;
    abrirRegistro(r, v.dia);
  }
  if (!v.clave && APP.rec && v.dia === "AUD") {
    clearTimeout(tGuardar);
    await guardar(true);
    APP.rec = null;
    APP.ver = null;
  }
  APP.dia = v.dia;
  APP.capa = v.capa;
  APP.capaProg = v.capaProg;
  APP.progVista = v.progVista;
  APP.resVista = v.resVista;
  AUD.base = v.audBase;
  AUD.ficha = v.audFicha;
  NAV.volviendo = true;
  render();
}

// Guarda y deja el inicio. desdeVolver: no borra el recorrido (Volver ya lo dejó en el inicio).
async function salir(desdeVolver = false) {
  if (VENTANA.P) {
    window.close();
    return;
  } // otra ventana: se cierra
  clearTimeout(tGuardar);
  if (APP.rec) {
    await guardar(true);
    await excelPendiente();
  }
  const habia = !!APP.rec || APP.dia === "AUD" || APP.dia === "GEN";
  APP.rec = null;
  APP.ver = null;
  APP.comparar = null;
  APP.dia = null;
  APP.sel = null;
  AUD.base = null;
  AUD.ficha = false;
  if (!desdeVolver) NAV.pila = [];
  NAV.volviendo = true;
  render();
  if (habia) toast("Todo quedó guardado. Estás en el inicio.");
}

// Ruta de la barra: Inicio › [base · mes, el selector de siempre] › pestaña › vista.
// "Inicio ›" va antes del selector de base (#rutaIni) y el resto después (#ruta). Los tramos con data-ruta llevan a ese nivel.
function htmlRuta() {
  const pest =
    APP.dia === "REG" && APP.rec
      ? `Ficha de ${nombreUnidad(APP.rec.clave)}`
      : /^\d+$/.test(APP.dia || "")
        ? `Día ${+APP.dia}`
        : NOMBRE_PEST[APP.dia] || "";
  let sub = "";
  if (/^\d+$/.test(APP.dia || "") && APP.capa && APP.capa !== "proy") sub = NOMBRE_CAPA[APP.capa];
  else if (APP.dia === "PROG")
    sub =
      modoBase() !== 1
        ? "Operación"
        : APP.progVista === "cobertura"
          ? "Cobertura"
          : APP.progVista === "disponibles"
            ? "Disponibles"
            : APP.progVista === "restricciones"
              ? "Restricciones"
              : NOMBRE_CAPA[APP.capaProg || "proy"];
  else if (APP.dia === "RES") sub = (VISTAS_RES.find(([k]) => k === (APP.resVista || "oper")) || [])[1] || "";
  else if (APP.dia === "AUD" && AUD.base) sub = AUD.ficha ? `${AUD.base} · ficha` : AUD.base;
  const sep = `<span class="ruta-sep" aria-hidden="true">›</span>`,
    t = [];
  if (pest) t.push(sub ? `<a href="#" data-ruta="pest">${esc(pest)}</a>` : `<b>${esc(pest)}</b>`);
  if (sub) t.push(`<b>${esc(sub)}</b>`);
  return {
    ini: `<span class="ruta"><a href="#" data-ruta="inicio">Inicio</a>${APP.rec ? sep : ""}</span>`,
    fin: t.length ? `<span class="ruta">${sep}${t.join(sep)}</span>` : ""
  };
}

// Enlaces de la ruta de arriba (Inicio › base · mes › pestaña).
function bindRuta(cont) {
  cont.querySelectorAll("[data-ruta]").forEach(
    a =>
      (a.onclick = e => {
        e.preventDefault();
        if (a.dataset.ruta === "inicio") return salir();
        if (APP.dia === "AUD") {
          AUD.base = null;
          AUD.ficha = false;
        } else if (APP.dia === "PROG") {
          APP.progVista = null;
          APP.capaProg = "proy";
        } else if (APP.dia === "RES") APP.resVista = "oper";
        else APP.capa = "proy";
        render();
      })
  );
}

// Estado de los botones; render() lo llama en cada vuelta.
function pintarNav() {
  const bv = $("#bVolver"),
    bs = $("#bSalir"),
    ri = $("#rutaIni"),
    r = $("#ruta");
  if (bv) bv.disabled = !puedeVolver();
  if (bs) bs.hidden = enInicio();
  const R = enInicio() ? { ini: "", fin: "" } : htmlRuta();
  if (ri) {
    ri.innerHTML = R.ini;
    bindRuta(ri);
  }
  if (r) {
    r.innerHTML = R.fin;
    bindRuta(r);
  }
}

// Esc = Volver. Se mira en la fase de captura, antes de que otros manejadores cierren lo que esté abierto:
// si hay algo abierto o se está escribiendo, Esc es para eso y no para volver.
window.addEventListener(
  "keydown",
  e => {
    if (e.key !== "Escape" || e.ctrlKey || e.altKey || e.metaKey) return;
    const ae = document.activeElement;
    if (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return;
    if (document.querySelector("dialog[open], .tarjeta-v, .menu-p, .menu-fil, .menu-color, #fxPop, .editor, .menu-pop.abierto"))
      return;
    if (typeof PORTAPAPELES !== "undefined" && PORTAPAPELES.marcas && PORTAPAPELES.marcas.size) return;
    if (APP.dia === "PROG" && $("#bColListo")) {
      e.preventDefault();
      $("#bColListo").click(); // cierra el panel de colores
      return;
    }
    if (APP.dia === "PROG" && APP.dzFila && $("#guiaT")) {
      e.preventDefault();
      soltarTurno(); // primero suelta el turno señalado
      return;
    }
    if (!puedeVolver()) return;
    e.preventDefault();
    volver();
  },
  true
);

document.addEventListener("click", e => {
  if (e.target.closest("#bVolver")) volver();
  else if (e.target.closest("#bSalir")) salir();
});
