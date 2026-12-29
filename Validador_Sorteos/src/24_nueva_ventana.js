/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 24 · Nueva ventana (como Vista → Nueva ventana en Excel)
   ──────────────────────────────────────────────────────────────────────────
   "Nueva ventana" abre otra ventana de la herramienta que trabaja sobre LOS MISMOS datos en memoria que la
   ventana original: no es una copia. Por eso un cambio en una se ve al instante en la otra y no hay riesgo de
   que una pise lo que guardó la otra. Sirve, por ejemplo, para tener el sorteo en una pantalla y la
   programación en la otra.
   Cómo funciona:
   - La ventana original abre una ventana vacía y le escribe el mismo HTML con una marca (__VENTANA_HIJA).
     Así queda del mismo origen y puede usar el objeto APP de la original (capítulo 2: rec, reglas, deshacer…
     se leen y se escriben en la original). Lo de pantalla (día abierto, selección, filtros) es de cada ventana.
   - Solo la ventana original guarda (navegador, carpeta de trabajo y OneDrive): las otras le piden guardar.
   - Después de cada cambio, las demás ventanas se redibujan.
   - El encabezado dice "Ventana original" o "Ventana 2", "Ventana 3"… Si se cierra la original, se cierran
     las demás (sus datos viven en la original).
   Usa:  APP, VENTANA, MOLDE_HTML (capítulo 2), render().
   Deja: abrirVentana(), avisarVentanas(), refrescarDesde(), iniciarVentanaHija(), cerrarVentanasHijas().
   ══════════════════════════════════════════════════════════════════════════ */

// Abre otra ventana. Con vista ("sabana"), abre esa vista de la Programación. Si no, muestra la Programación si aquí estás en
// el sorteo, y el día abierto si estás en la Programación.
function abrirVentana(ev, vista) {
  if (VENTANA.P) {
    VENTANA.P.abrirVentana(window, vista);
    return;
  } // desde otra ventana: la abre la original
  if (!APP.rec) {
    toast("Primero abre una base.");
    return;
  }
  const desde = ev && ev.__VSH ? ev : null; // la ventana hija que pidió abrir otra
  const usadas = new Set(VENTANA.hijas.filter(h => !h.w.closed).map(h => h.n));
  let n = 2;
  while (usadas.has(n)) n++;
  const diaActual = (desde && desde.__VSH ? desde.__VSH.dia() : APP.dia) || "RES";
  const dia = vista ? "PROG" : diaActual === "PROG" ? APP.diaSorteo || diasDelMes()[0] : "PROG";
  const w = window.open(
    "",
    `validador_ventana_${n}_${Date.now()}`,
    `popup,width=${Math.min(screen.availWidth, 1500)},height=${Math.min(screen.availHeight, 950)}`
  );
  if (!w) {
    toast("El navegador bloqueó la ventana nueva. Permite las ventanas emergentes para este archivo y vuelve a intentarlo.");
    return;
  }
  const marca = `<script>window.__VENTANA_HIJA = ${n}; window.__VENTANA_DIA = ${JSON.stringify(dia)}; window.__VENTANA_VISTA = ${JSON.stringify(vista || "")};<\/script>`;
  w.document.open();
  w.document.write(MOLDE_HTML.replace(/<head([^>]*)>/i, m => m + marca));
  w.document.close();
  VENTANA.hijas.push({ n, w });
  pintarVentana();
  vigilarVentanas();
}

// Después de un cambio: redibuja las demás ventanas. En una ventana hija, se lo pide a la original.
function avisarVentanas(conEsta) {
  if (VENTANA.P) {
    try {
      VENTANA.P.refrescarDesde(conEsta ? null : window);
    } catch (e) {}
    return;
  }
  const origen = window.__VS ? window.__VS.origen : null;
  if (window.__VS) window.__VS.origen = null;
  refrescarDesde(origen);
}

// (ventana original) redibuja todas las ventanas menos la que hizo el cambio
function refrescarDesde(origen) {
  if (origen && origen !== window) programarRender();
  for (const h of VENTANA.hijas) {
    if (h.w.closed || h.w === origen) continue;
    try {
      h.w.__VSH && h.w.__VSH.refrescar();
    } catch (e) {}
  }
}

let tRefrescar = null;

// Redibuja esta ventana un momento después (junta varios avisos seguidos). No interrumpe un arrastre.
function programarRender() {
  clearTimeout(tRefrescar);
  if (document.hidden) {
    APP.repintarAlVolver = true;
    return;
  } // minimizada o detrás: se repinta al volver
  tRefrescar = setTimeout(() => {
    if (document.querySelector(".fant-p,.fantasma,.arrastrando")) {
      programarRender();
      return;
    }
    if (APP.dia && APP.rec && /^\d+$/.test(APP.dia) && !APP.rec.vuelos[APP.dia]) APP.dia = "RES";
    render();
  }, 80);
}

// Encabezado y título: "Ventana original" (si hay otras abiertas) o "Ventana N".
function pintarVentana() {
  const el = $("#ventanaN");
  if (!el) return;
  const otras = VENTANA.P ? 1 : VENTANA.hijas.filter(h => !h.w.closed).length;
  const txt = VENTANA.P ? `Ventana ${VENTANA.n}` : otras ? "Ventana original" : "";
  el.hidden = !txt;
  el.textContent = txt;
  el.classList.toggle("hija", !!VENTANA.P);
  el.title = VENTANA.P
    ? "Esta ventana usa los datos de la ventana original: lo que cambies aquí se ve allá al instante. Si cierras la original, esta también se cierra."
    : "Hay otras ventanas abiertas de esta herramienta. Esta es la que guarda; si la cierras, se cierran las demás.";
  VENTANA.titulo ||= document.title.split(" — ")[0];
  document.title = txt ? `${VENTANA.titulo} — ${txt}` : VENTANA.titulo;
}

let tVigila = null;

// (ventana original) quita de la lista las ventanas que se cerraron y actualiza el encabezado
function vigilarVentanas() {
  if (tVigila) return;
  tVigila = setInterval(() => {
    const antes = VENTANA.hijas.length;
    VENTANA.hijas = VENTANA.hijas.filter(h => !h.w.closed);
    if (VENTANA.hijas.length !== antes) pintarVentana();
    if (!VENTANA.hijas.length) {
      clearInterval(tVigila);
      tVigila = null;
    }
  }, 1000);
}

// Al cerrar la ventana original se cierran las otras: sus datos viven aquí.
function cerrarVentanasHijas() {
  for (const h of VENTANA.hijas)
    try {
      if (!h.w.closed) h.w.close();
    } catch (e) {}
}

// Arranque de una ventana hija: no lee nada del navegador; toma la base abierta en la original.
function iniciarVentanaHija() {
  window.__VSH = { refrescar: programarRender, dia: () => APP.dia };
  // lo que solo hace la ventana original (cargar o cerrar bases, carpeta de trabajo, generar manning, varias bases)
  for (const acc of ["cargar", "generar", "carpeta", "restaurar", "cerrar", "expBases"]) {
    const b = document.querySelector(`[data-acc="${acc}"]`);
    if (b) {
      b.disabled = true;
      b.title = "Hazlo desde la ventana original";
    }
  }
  const bc = $("#bCarpeta");
  if (bc) bc.remove();
  $("#guardado").textContent = "Guarda la ventana original";
  APP.dia = window.__VENTANA_DIA || "PROG";
  if (window.__VENTANA_VISTA) APP.progVista = window.__VENTANA_VISTA;
  pintarVentana();
  render();
  cargarTransitos(); // para ver el tránsito en la ficha del vuelo
  // si la original se cierra o se recarga, esta ventana ya no tiene datos
  setInterval(() => {
    let viva = false;
    try {
      viva = !!(window.opener && !window.opener.closed && window.opener.__VS === VENTANA.P);
    } catch (e) {}
    if (!viva && !document.querySelector(".ventana-fin")) {
      const d = document.createElement("div");
      d.className = "ventana-fin";
      d.innerHTML = `<div>Se cerró la ventana original.<br>Los cambios quedaron guardados allá. Cierra esta ventana y vuelve a abrir la herramienta.</div>`;
      document.body.appendChild(d);
      setTimeout(() => {
        try {
          window.close();
        } catch (e) {}
      }, 1500);
    }
  }, 1000);
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && APP.repintarAlVolver) {
    APP.repintarAlVolver = false;
    programarRender();
  }
});
