/* ══════════════════════════════════════════════════════════════════════════
   CAPÍTULO 20 · Menús y arranque
   ──────────────────────────────────────────────────────────────────────────
   Los menús de la barra y lo que pasa al abrir el archivo: leer reglas, reconectar la carpeta y
   reabrir lo último.
   Usa:  Todo el libro.
   Deja: —
   ══════════════════════════════════════════════════════════════════════════ */

/* ============================== MENÚS ============================== */
// Conecta los menús Archivo y Exportar Excel y todas sus acciones.
function menus() {
  const pares = [
    ["#bArchivo", "#mArchivo"],
    ["#bExportar", "#mExportar"]
  ];
  for (const [b, m] of pares) {
    $(b).onclick = e => {
      e.stopPropagation();
      const abierto = $(m).classList.contains("abierto");
      document.querySelectorAll(".menu-pop").forEach(x => x.classList.remove("abierto"));
      if (!abierto) $(m).classList.add("abierto");
    };
  }
  document.addEventListener("click", () => document.querySelectorAll(".menu-pop").forEach(x => x.classList.remove("abierto")));
  document.querySelectorAll(".menu-pop").forEach(
    m =>
      (m.onclick = e => {
        const acc = e.target.dataset.acc;
        if (!acc) return;
        m.classList.remove("abierto");
        const sinRec = () => {
          if (!APP.rec) {
            toast("Primero carga un manning.");
            return true;
          }
          return false;
        };
        ({
          cargar: () => $("#fManning").click(),
          importar: () => !sinRec() && $("#fImportar").click(),
          respaldo: () => !sinRec() && respaldo(),
          restaurar: () => $("#fRespaldo").click(),
          config: () => !sinRec() && irAFicha("f-cfg"),
          colores: () => !sinRec() && irAFicha("f-col"),
          cerrar: () => salir(), // capítulo 42: guarda y deja el inicio (también olvida la pestaña)
          congelar: () => !sinRec() && congelar(),
          verHist: () => !sinRec() && verHistorial(),
          expDia: () => !sinRec() && exportar(false),
          expMes: () => !sinRec() && exportar(true),
          expDias: () => !sinRec() && exportarDias(),
          expBases: () => !sinRec() && exportarBases(),
          armar: () => !sinRec() && armarMes(),
          cierre: () => !sinRec() && excelCierreMes(),
          auditoria: () => {
            APP.dia = "AUD";
            AUD.base = null;
            render();
          },
          carpeta: () => elegirCarpeta(),
          rendimiento: () => verRendimiento(),
          generar: () => {
            APP.dia = APP.rec ? "ITI" : "GEN";
            APP.genIti = true;
            render();
          },
          inicio: () => abrirConfigInicial()
        })[acc]();
      })
  );
  $("#fProg").onchange = e => {
    const f = e.target.files[0];
    e.target.value = "";
    if (f) importarProgExcel(f);
  };
  $("#fGen").onchange = e => {
    const f = e.target.files[0];
    e.target.value = "";
    if (f) generarDesdeArchivo(f);
  };
  $("#fPersonal").onchange = e => {
    const f = e.target.files[0];
    e.target.value = "";
    if (f) importarPersonal(f);
  };
  $("#fManning").onchange = async e => {
    const fs = [...e.target.files];
    e.target.value = "";
    if (fs.length) cargarManning(fs);
  };
  $("#fImportar").onchange = e => {
    if (e.target.files[0]) importarSorteo(e.target.files[0]);
    e.target.value = "";
  };
  $("#fReglas").onchange = e => {
    if (e.target.files[0]) importarReglas(e.target.files[0]);
    e.target.value = "";
  };
  $("#fRespaldo").onchange = e => {
    if (e.target.files[0]) restaurar(e.target.files[0]);
    e.target.value = "";
  };
  $("#bDeshacer").onclick = deshacer;
  $("#bCarpeta").onclick = () => (CARPETA.ok ? elegirCarpeta() : pedirPermiso());
  $("#dias").onclick = e => {
    const b = e.target.closest("[data-dia]");
    if (b) {
      APP.dia = b.dataset.dia === "INICIO" ? "RES" : b.dataset.dia;
      APP.sel = null;
      render();
      window.scrollTo(0, 0);
    }
  };
}

menus();
$("#bVentana").onclick = abrirVentana;

if (VENTANA.P)
  setTimeout(iniciarVentanaHija); // otra ventana: usa los datos de la original, no arranca sola
else {
  window.__VS = {
    APP,
    guardar,
    guardarReglas,
    refrescarDesde,
    abrirVentana,
    origen: null,
    get hijas() {
      return VENTANA.hijas;
    }
  };
  $("#main").innerHTML = `<p style="padding:40px;color:var(--suave)">Abriendo lo último que trabajaste…</p>`;
  cargarReglas()
    .then(cargarCarpeta)
    .then(cargarCarpetaManning)
    .then(refrescarClaves)
    .then(abrirUltimo)
    .then(r => {
      cargarTransitos().then(() => {
        if (APP.rec && /^\d\d$/.test(APP.dia || "")) render();
      });
      return r;
    })
    .then(pantallaInicio)
    .then(pedirCarpetaGeneral);
}

// al cerrar o cambiar de pestaña, guardar lo pendiente sin esperar los 700 ms
const guardarYa = () => {
  if (VENTANA.P) return;
  if (APP.rec && tGuardar) {
    clearTimeout(tGuardar);
    tGuardar = null;
    guardar(true);
  }
  if (APP.rec) respaldoCarpeta(APP.rec, true);
};

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") guardarYa();
});
addEventListener("pagehide", guardarYa);
addEventListener("pagehide", cerrarVentanasHijas);
addEventListener("beforeunload", guardarYa);
window.__APP = APP; // para pruebas

window.__prog = {
  leerDia,
  leerProgOperacion,
  datosArmarDia,
  resumenProg,
  validarProg,
  calcularDescansos,
  proponerDescansos,
  datosDisponibles,
  cfgDescansos,
  guardarCfgDescansos,
  tiposDe,
  restriccionesTodas,
  violaRestr,
  editarRestriccion,
  datosCobertura,
  palabrasProg,
  leerCurso,
  libroProg,
  modeloOptimo,
  ubicarOptimo,
  esPercP,
  ubicarPersonas,
  personas,
  celda,
  ponerCelda,
  infoCelda,
  columnasProg,
  tiempos,
  noCumple,
  evaluar,
  requisitos,
  importarProgExcel,
  grupoATipos,
  habilitacionesACursos,
  importarPersonal,
  exportarPersonal,
  codigoBase
};

window.__comp = { LECTORES, calcularTransitos, compararNovedad, leerLibro };

window.__acciones = {
  bytesExcel,
  esPosDe,
  nombrePos,
  codigoExcel,
  mismosVuelos,
  ponerTransitos: f => {
    TRANSITOS = { filas: f, archivo: "x.xlsx" };
  },
  libroSorteo,
  exportar,
  autoExcel,
  guardarNovedadesMes,
  fechaCopa,
  ajustarPosicion,
  limpiarAjustes,
  tarjetaVuelo,
  posEnSorteo,
  hojaDia,
  turnoSinPersona,
  irAFicha,
  marcarAvance,
  ampliarHorario,
  fijosBase,
  editorGrupos,
  gruposBase,
  porqueTurno,
  grupoATipos,
  juntarPartidos,
  tramoDe,
  modeloAuto,
  modeloColumnas,
  cadenasDeColumnas,
  turnosCfg,
  cadenasDeSolucion,
  costoCadenas,
  entradaTurno,
  leerHorario: SC.leerHorario,
  resolverHighs,
  ubicarVuelosDia,
  ubicarEnMisTurnos,
  resumenPropuesta,
  compatibles,
  piezasAuto,
  puedeSeguir,
  generarDesdeArchivo,
  unidadesGen,
  libroManning,
  cargarManning,
  importarSorteo,
  exportarBases,
  congelar,
  abrirRegistro,
  cambio,
  diaDe,
  val,
  aplicarFijos,
  resolverChoques,
  choquesDia,
  cruceMaximo,
  datosResumen,
  get OPER() {
    return OPER;
  },
  leerCopia,
  interpretarDia,
  opProgPersonas,
  compararDia,
  compararProg,
  buscarPersonaOp,
  decidirNombre,
  reciboLectura,
  colLetra,
  parejas,
  parejasListas,
  libroProg,
  personasDia,
  DB,
  activas,
  baseCmpDia,
  htmlContadoDia,
  contarProg,
  datosOperProg,
  cruceDia,
  cruceMes,
  elegirVuelo,
  abrirDetalleProg,
  vuelosDelDia: vuelosDia,
  datosCierre,
  metricasProg,
  render,
  datosAuditoria,
  libroAuditoria,
  escribirGruposAud,
  leerAud,
  cargarAud,
  grupoDeTexto,
  get AUD() {
    return AUD;
  },
  CARPETA
};
