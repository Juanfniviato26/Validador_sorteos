/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 27 · Pantalla de inicio y configuración guiada
   ──────────────────────────────────────────────────────────────────────────
   Al abrir la herramienta sale la pantalla ShiftLink (logo de la torre de control con el avión volando a su
   alrededor) con el botón Iniciar; detrás ya se está abriendo lo último trabajado. La primera vez (sin
   proyecciones guardadas) Iniciar lleva a la configuración guiada en tres pasos: escoger las bases, revisar sus
   esquemas (ya llenos con las reglas que trae la herramienta) y cargar el itinerario en Generar manning.
   Después se puede volver a abrir desde Archivo → Configuración inicial. La otra ventana (Nueva ventana) y las
   pruebas automáticas no muestran la pantalla de inicio.
   Usa:  APP.reglas, guardarReglas(), basesConocidas() (capítulo 19), gruposBase() (capítulo 5), SC.leerTramos.
   Deja: pantallaInicio(), abrirConfigInicial().
   ══════════════════════════════════════════════════════════════════════════ */

const LOGO_SL =
  `<svg viewBox="0 0 200 200" role="img" aria-label="ShiftLink: torre de control con un avión volando a su alrededor">
  <circle cx="100" cy="100" r="92" fill="#1b365d">` +
  `</circle>
  <ellipse cx="100" cy="92" rx="70" ry="34" fill="none" stroke="#f2c230" stroke-opacity=".45" stroke-width="2" stroke-dasharray="4 6">` +
  `</ellipse>
  <polygon points="91,182 109,182 105,98 95,98" fill="#f6f7f9"></polygon>` +
  `<rect x="86" y="176" width="28" height="6" rx="1" fill="#f6f7f9"></rect>
  <polygon points="80,98 120,98 128,74 72,74" fill="#f6f7f9"></polygon>` +
  `<polygon points="83,94 117,94 123,78 77,78" fill="#23272e"></polygon>
  <line x1="92" y1="78" x2="90" y2="94" stroke="#f2c230" stroke-width="2"></line>` +
  `<line x1="100" y1="78" x2="100" y2="94" stroke="#f2c230" stroke-width="2"></line>` +
  `<line x1="108" y1="78" x2="110" y2="94" stroke="#f2c230" stroke-width="2"></line>
  <rect x="76" y="66" width="48" height="8" rx="2" fill="#f6f7f9"></rect>` +
  `<line x1="100" y1="66" x2="100" y2="48" stroke="#f6f7f9" stroke-width="3"></line>` +
  `<circle cx="100" cy="46" r="3.5" fill="#f2c230"></circle>
  <path id="slOrbita" d="M 30 92 A 70 34 0 1 1 170 92 A 70 34 0 1 1 30 92" fill="none"></path>
  <g class="sl-avion" fill="#f2c230">` +
  `<animateMotion dur="6s" repeatCount="indefinite" rotate="auto" keyPoints="1;0" keyTimes="0;1" calcMode="linear">` +
  `<mpath href="#slOrbita"></mpath></animateMotion>
    <g transform="rotate(180) scale(1.15)"><path d="M -22 0 L 18 -3.2 Q 27 0 18 3.2 Z"></path>` +
  `<path d="M 3 -2 L -7 -21 L -1 -21 L 11 -2 Z"></path><path d="M 3 2 L -7 21 L -1 21 L 11 2 Z"></path>` +
  `<path d="M -15 -1 L -22 -10 L -18 -10 L -11 -1 Z"></path><path d="M -15 1 L -22 10 L -18 10 L -11 1 Z"></path>` +
  `</g></g>
</svg>`;

// ¿Hay que mostrar la configuración guiada? Solo la primera vez: sin proyecciones guardadas y sin haberla hecho.
const primeraVez = () => !APP.reglas.inicioHecho && !(APP.claves || []).length;

// Pantalla ShiftLink. Devuelve una promesa que se cumple al pulsar Iniciar (y, la primera vez, al salir de la configuración).
function pantallaInicio() {
  if (VENTANA.P || (navigator.webdriver && !window.__forzarInicio)) return Promise.resolve();
  return new Promise(resolve => {
    const el = document.createElement("div");
    el.id = "inicioSL";
    el.innerHTML =
      `<div class="sl-rejilla"></div>${LOGO_SL}
      <div style="position:relative;text-align:center"><h1>Shift<span class="sl-acento">Link</span></h1>` +
      `<p class="sl-sub">Manning, sorteos y programación de turnos en un solo lugar</p></div>
      <button id="bIniciarSL">Iniciar</button>
      <p class="sl-pie">` +
      `${primeraVez() ? "Es la primera vez: Iniciar te lleva a la configuración guiada." : "La configuración guiada está en Archivo → Configuración inicial."}` +
      `</p>`;
    document.body.appendChild(el);
    const b = el.querySelector("#bIniciarSL");
    b.focus();
    const seguir = async () => {
      document.removeEventListener("keydown", tecla);
      el.classList.add("sale");
      setTimeout(() => el.remove(), 360);
      if (primeraVez()) await abrirConfigInicial();
      else if (!APP.reglas.inicioHecho) {
        APP.reglas.inicioHecho = true;
        guardarReglas();
      } // ya trabajaba con la herramienta antes de esta versión
      resolve();
    };
    const tecla = e => {
      if (e.key === "Enter") {
        e.preventDefault();
        seguir();
      }
    };
    b.onclick = seguir;
    document.addEventListener("keydown", tecla);
  });
}

/* ---------------- configuración guiada ---------------- */
// Bases para escoger: las conocidas (reglas, proyecciones, Generar manning), sin grupos.
const basesIniciales = () => [...new Set(basesConocidas().map(b => b.split("#")[0]))].sort();
// Aerolíneas que tienen esquema en alguna base: si una base no tiene alguna de las que sí aparecen en su manning, no se
// sabe aquí;
// se señala la base sin ningún esquema y cada esquema mal escrito.
const reglasDe = base => (APP.reglas.reglas || []).map((r, i) => ({ r, i })).filter(x => SC.up(x.r.base) === base);

// Destino de un esquema en palabras.
const TIPO_TXT = d => {
  const u = SC.up(d || "");
  return !u || u === "TODOS"
    ? "todos los destinos"
    : u === "NACIONAL"
      ? "nacional"
      : u === "INTERNACIONAL"
        ? "internacional"
        : u === "ADZ"
          ? "San Andrés"
          : d;
};

// Abre la configuración guiada; la promesa se cumple al terminar o cerrar.
function abrirConfigInicial() {
  return new Promise(resolve => {
    document.getElementById("cfgIni")?.remove();
    const est = {
      paso: 1,
      bases: new Set(
        ((APP.reglas.gen && APP.reglas.gen.bases) || "")
          .split(/[,\s]+/)
          .map(SC.up)
          .filter(Boolean)
          .filter(b => basesIniciales().includes(b))
      ),
      ver: null
    };
    if (!est.bases.size && APP.rec) est.bases.add(SC.up(APP.rec.base));
    const el = document.createElement("div");
    el.id = "cfgIni";
    document.body.appendChild(el);
    const cerrar = irGen => {
      APP.reglas.inicioHecho = true;
      if (est.bases.size) {
        APP.reglas.gen = Object.assign({}, APP.reglas.gen || {}, { bases: [...est.bases].join(",") });
      }
      guardarReglas();
      el.remove();
      if (irGen) {
        APP.dia = "GEN";
        render();
        window.scrollTo(0, 0);
      }
      resolve();
    };
    const pinta = () => {
      const lista = basesIniciales(),
        sel = [...est.bases];
      if (!est.ver || !est.bases.has(est.ver)) est.ver = sel[0] || null;
      const paso = (n, t, s) =>
        `<div class="ci-paso ${est.paso === n ? "act" : est.paso > n ? "hecho" : ""}"><b class="n">` +
        `${est.paso > n ? "✓" : n}</b><div><b>${t}</b><small>${s}</small></div></div>`;
      let cuerpo = "";
      if (est.paso === 1)
        cuerpo =
          `<div class="ci-panel" style="width:min(520px,100%)">` +
          `<h2 style="margin:0 0 4px;font-size:18px">¿Qué bases vas a trabajar?</h2>
          <p class="sub" style="margin:0 0 8px">Marca una o varias. Las que se dividen por grupos de aerolíneas traen sus grupos.</p>
          ${lista
            .map(b => {
              const g = gruposBase(b);
              return (
                `<label class="ci-base ${est.bases.has(b) ? "sel" : ""}">` +
                `<input type="checkbox" data-cib="${b}" ${est.bases.has(b) ? "checked" : ""}><b style="width:46px">${b}</b>` +
                `<span class="sub">` +
                `${g.length > 1 ? `${g.length} grupos: ${g.map(x => esc(x.nombre)).join(" · ")}` : "una sola programación"}` +
                `</span></label>`
              );
            })
            .join("")}` +
          `</div>`;
      if (est.paso === 2) {
        const rs = est.ver ? reglasDe(est.ver) : [];
        cuerpo =
          `<div class="ci-panel" style="flex:1 1 640px;max-width:100%">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">` +
          `<h2 style="margin:0;font-size:18px">Esquemas de ${esc(est.ver || "")}</h2>` +
          `<span class="sub">ya vienen llenos; corrige lo que no cuadre</span><span style="flex:1">` +
          `</span>
            ${sel.map(b => `<button class="btn ${b === est.ver ? "prim" : "claro"}" data-civer="${b}">${b}</button>`).join("")}` +
          `</div>
          ${
            rs.length
              ? `<table style="margin-top:12px"><thead><tr><th>Aerolínea</th><th>Destinos</th><th>Esquema</th>` +
                `<th>Así se lee</th></tr></thead>` +
                `<tbody>
            ${rs
              .map(({ r, i }) => {
                const ex = SC.explicarTramos(r.tramos || "");
                return (
                  `<tr class="${ex.ok ? "" : "falta"}"><td><b>${esc(r.proyecto)}</b></td><td>` +
                  `${esc(TIPO_TXT(r.destino))}${r.etdDesde || r.etdHasta ? ` <small class="sub">(salidas ${esc(r.etdDesde || "00:00")}–${esc(r.etdHasta || "23:59")})</small>` : ""}` +
                  `</td>
              <td>` +
                  `<input class="ci-esq ${ex.ok ? "" : "mal"}" data-cii="${i}" value="${esc(r.tramos || "")}" aria-label="Esquema de ${esc(r.proyecto)}">` +
                  `</td><td style="${ex.ok ? "" : "color:#c62828;font-weight:600"}">` +
                  `${esc(ex.ok ? ex.texto : "Esquema mal escrito")}</td></tr>`
                );
              })
              .join("")}` +
                `</tbody></table>`
              : `<p style="margin:14px 0;color:#c62828;font-weight:600">` +
                `${esc(est.ver || "")} no tiene esquemas todavía: al generar el manning sus vuelos quedarían sin pintar. Agrégalos en Ficha de ${esc(est.ver || "")} → Esquemas después de cargar su manning.</p>`
          }
          <p class="sub" style="margin:10px 0 0">Formato: minutos antes de la salida y personas, por ejemplo <b>180-0:4</b> (4 personas desde 3 h antes) o <b>180-90:2|90-0:4</b>. Destinos, puestos fijos, grupos y lo demás se ajustan en la Ficha de la base.</p>` +
          `</div>`;
      }
      if (est.paso === 3)
        cuerpo =
          `<div class="ci-panel" style="width:min(620px,100%)">` +
          `<h2 style="margin:0 0 6px;font-size:18px">Cargar el itinerario</h2>
          <p style="margin:0 0 10px">Sigue <b>Generar manning</b>: subes el consolidado del itinerario y escoges las bases, como siempre. Ya quedaron marcadas: <b>` +
          `${sel.join(", ") || "ninguna"}` +
          `</b>.</p>
          <p class="sub" style="margin:0">Si ya tienes el manning de la macro, también puedes cargarlo directo desde Archivo → Cargar manning.</p>` +
          `</div>`;
      el.innerHTML =
        `<div class="ci-barra"><b style="font-size:20px">Shift<span class="sl-acento">Link</span></b>` +
        `<span style="color:#c9ced6">Configuración inicial</span><span style="flex:1"></span>` +
        `<button class="btn claro" id="ciCerrar">Cerrar</button></div>
        <div class="ci-pasos">` +
        `${paso(1, "Bases", "Cuáles vas a trabajar")}${paso(2, "Esquemas de cada base", "Ya llenos con las reglas que tenemos")}${paso(3, "Cargar itinerario", "Y escoger las bases, como hoy")}` +
        `</div>
        <div class="ci-cuerpo">${cuerpo}</div>
        <div class="ci-pie">${est.paso > 1 ? `<button class="btn claro" id="ciAtras">Atrás</button>` : ""}` +
        `<span style="flex:1">` +
        `</span>
          ${
            est.paso < 3
              ? `<button class="btn prim" id="ciSig" ${est.paso === 1 && !est.bases.size ? "disabled" : ""}>` +
                `${est.paso === 1 ? "Siguiente: esquemas" : "Siguiente: cargar itinerario"}</button>`
              : `<button class="btn claro" id="ciFin">Terminar sin cargar</button>` +
                `<button class="btn prim" id="ciGen">Ir a Generar manning</button>`
          }` +
        `</div>`;
      el.querySelector("#ciCerrar").onclick = () => cerrar(false);
      el.querySelectorAll("[data-cib]").forEach(
        c =>
          (c.onchange = () => {
            c.checked ? est.bases.add(c.dataset.cib) : est.bases.delete(c.dataset.cib);
            pinta();
          })
      );
      el.querySelectorAll("[data-civer]").forEach(
        b =>
          (b.onclick = () => {
            est.ver = b.dataset.civer;
            pinta();
          })
      );
      el.querySelectorAll("[data-cii]").forEach(
        inp =>
          (inp.onchange = () => {
            const r = APP.reglas.reglas[+inp.dataset.cii],
              ex = SC.explicarTramos(inp.value);
            if (!ex.ok) {
              toast("Ese esquema no se entiende: escribe por ejemplo 180-0:4.");
              pinta();
              return;
            }
            r.tramos = SC.norm(inp.value);
            guardarReglas();
            if (APP.rec) {
              aplicarReglas();
              render();
            }
            pinta();
          })
      );
      const a = el.querySelector("#ciAtras");
      if (a)
        a.onclick = () => {
          est.paso--;
          pinta();
        };
      const s = el.querySelector("#ciSig");
      if (s)
        s.onclick = () => {
          est.paso++;
          pinta();
        };
      const f = el.querySelector("#ciFin");
      if (f) f.onclick = () => cerrar(false);
      const g = el.querySelector("#ciGen");
      if (g) g.onclick = () => cerrar(true);
    };
    pinta();
  });
}
