# El validador de sorteos, contado en capítulos

La herramienta es un solo archivo, `Validador_Sorteos.html`, que funciona sin internet. Ese archivo no se escribe a mano: `build.py` lo arma juntando los capítulos de `src/` en orden, más la pantalla (`app.html`) y dos librerías (`vendor/`).

Los capítulos se leen como un libro: cada uno empieza con un recuadro que dice **de qué trata**, **qué usa** de los anteriores y **qué deja** para los siguientes. Para entender una parte basta con leer su capítulo y los que nombra.

## La historia en una frase

Se carga el **manning** del mes (5); el **núcleo** convierte cada vuelo en posiciones de 15 minutos según las reglas de la base (1); el analista decide el **plan de turnos** de cada día (29) y el **sorteo** lo muestra, una fila por persona, para acomodar las posiciones arrastrándolas (7, 9) o dejando que la **máquina** lo haga (19); la herramienta **valida** que todo quede cubierto (1, 5) y lo **exporta** a Excel (11). Alrededor: la **ficha de la base** con su configuración (10), la **programación** de personas (14, 17), las **novedades** de las aerolíneas y los **tránsitos** (18), y al final del mes el **análisis de cierre** (30).

## Índice

| Capítulo | Archivo | De qué trata |
|---|---|---|
| **Parte I · El núcleo** | | |
| 1 | `01_nucleo.js` | Leer el manning, aplicar esquemas y reglas especiales, partir cada vuelo en posiciones, leer horarios y validar un día. Sin pantalla: se prueba con Node. |
| **Parte II · Lo básico de la pantalla** | | |
| 2 | `02_herramientas_y_estado.js` | Utilidades, la base de datos local (IndexedDB) y `APP`, el estado de lo que está abierto. |
| 3 | `03_puestos_fijos.js` | Percnota, terna, carga y otros puestos que existen todos los días. |
| 4 | `04_guardar_y_deshacer.js` | `cambio()`, guardar, deshacer, avisos, diálogos y el horario que se pinta solo. |
| 5 | `05_cargar_manning.js` | Abrir el Excel del manning, los grupos de aerolíneas (BOG y MDE por partes), cambiar de proyección y validar un día con caché. |
| 6 | `06_pantalla_principal.js` | `render()`: qué se dibuja; barra de días, buscador, horas grasa, itinerario y resumen. |
| **Parte III · El sorteo** | | |
| 7 | `07_vista_del_dia.js` | La cuadrícula de un día: vuelos arriba, filas de turnos abajo. |
| 8 | `08_armar_el_mes.js` | Copiar a cada día el sorteo de la semana anterior. |
| 9 | `09_tarjeta_y_arrastre.js` | Clic, arrastre y escritura sobre el sorteo. |
| 10 | `10_ficha_de_la_base.js` | La ficha de la base: resumen en tarjetas y todas las secciones de configuración. |
| 11 | `11_exportar_a_excel.js` | El libro de Excel del sorteo, coloreado por turno. `bytesExcel` lo escribe en otro hilo para no congelar la pantalla. |
| 12 | `12_carpeta_de_trabajo.js` | Guardado automático en una carpeta del computador. |
| 13 | `13_importar_historial_respaldo.js` | Importar un sorteo, congelar versiones y el respaldo descargable. |
| **Parte IV · Alrededor del sorteo** | | |
| 14 | `14_programacion_de_personas.js` | Quién trabaja cada turno, con las reglas de descanso. |
| 15 | `15_generar_manning.js` | Crear los mannings desde un consolidado de vuelos. |
| 16 | `16_vuelos_charter.js` | Vuelos que no vienen en el manning. |
| 17 | `17_optimizador_de_personas.js` | Repartir turnos entre personas con HiGHS (programación entera). |
| 18 | `18_novedades_y_transitos.js` | Cambios de Wingo y JetSMART, tránsitos largos y pernoctas. |
| 19 | `19_ubicacion_automatica.js` | La máquina arma los turnos: equilibrio personas–grasa y el porqué de cada turno. Llena percnotas y ternas; la carga no se alarga ni recibe vuelos. |
| **Epílogo** | | |
| 20 | `20_menus_y_arranque.js` | Los menús y lo que pasa al abrir el archivo. |
| 21 | `21_cobertura_y_descansos.js` | Cobertura por día y grupo, descansos y horas por revisar (se ven en Disponibilidad, capítulo 49) y sus hojas del Excel. |
| 22 | `22_restricciones.js` | Restricciones: condiciones por persona, en su ventana, que la asignación automática respeta y que a mano solo avisan. |
| 23 | `23_filtros_y_copiar.js` | La plantilla como Excel: selección de varias personas y días, filtro por día, copiar/cortar/pegar (también con Excel), Supr y limpiar turnos borrados del sorteo. |
| 24 | `24_nueva_ventana.js` | Nueva ventana: otra ventana que usa los mismos datos en memoria que la original (como Vista → Nueva ventana en Excel). |
| 25 | `25_descansos_automaticos.js` | Descansos automáticos: ciclo por grupo (4x2 percnota, 6x1 el resto), días sin descanso por grupo, cupo desde la Cobertura, adelantar o correr, y recálculo de la fila al poner un D a mano. |
| 26 | `26_resumen_del_dia.js` | Resumen del día: rojo (por corregir), amarillo (alertas) y verde (perfecto); cada problema una sola vez, con qué hacer y botón Ir. Usa los avisos con tipo que deja la validación (`val(d).avisos`). También "Borrar solo en programación". |
| 27 | `27_inicio_y_configuracion.js` | Pantalla ShiftLink al abrir (torre de control con el avión volando) y configuración guiada (bases, esquemas, cargar itinerario) la primera vez o desde Archivo. |
| 28 | `28_pestana_manning.js` | Pestaña Manning: el manning de la proyección abierta con los números pintados, filtros de fechas, origen y proyecto (solo ver). |
| 29 | `29_plan_de_turnos.js` | Lo que hacen los botones del contador: subir o bajar personas, cambiar un horario, crear turnos, proponer un turno, copiar del mismo día de la semana anterior e ir a una hora. La pantalla está en el capítulo 46. |
| 30 | `30_cierre_de_mes.js` | Análisis de cierre del mes: Excel con cada turno de vuelos Obligatorio u Opcional y el porqué, comparado por día de la semana. Con la copia de la operación: hojas "Proyección vs operación" y "Cambios que se repiten". |
| 31 | `31_choques_entre_vuelos.js` | Choques entre vuelos de una fila: máximo 1 cuadrito compartido. Tránsitos y novedades reubican o suben a la bandeja; a mano solo avisa. |
| 32 | `32_proyeccion_congelada.js` | Proyección congelada: no se edita a mano; novedades y tránsitos sí; congelar desde una copia del historial; descongelar. |
| 33 | `33_operacion_de_la_base.js` | Operación de la base: enlazar las copias (link + archivo en el PC), escáner cada minuto (solo lee, tal cual, solo hojas con número), Revisar, nombres cortos (Sí / No), control de lectura (franjas por la hora de la fila 1, días por fecha, recibo y señal, origen hoja · fila · columna), pestañas Proyección/Operación del día y de la programación con su mismo diseño y burbuja. Programación → Operación es la auditoría de la copia (capítulo 41) con el selector de grupo; en los modos 2 y 3 es la única capa y se puede borrar la programación proyectada del mes abierto (confirmación, respaldo en Excel y deshacer). |
| 34 | `34_comparar_proyeccion_operacion.js` | Comparar: por vuelo (cuadrito por cuadrito contra lo que pide el manning), por persona (ausente, estirado, cambio de turno, otra función, OJT, apoyo), programación por semana contra el tope y Excel del mes. |
| 35 | `35_resumen_del_mes.js` | Resumen del mes: sub-pestañas Días fuertes y flojos, Personal (horas, tope por semana, turnos de 12 h, días seguidos, descansos, franjas) y Equidad y rotación; Excel del resumen. Usa la copia de la operación cuando está leída. En los modos 2 y 3, Personal y su hoja del Excel salen de la auditoría de la copia (reglas de la ficha de la base). |
| 36 | `36_parejas_celda_a_celda.js` | Parejas celda a celda, igual en sorteo y programación: la proyección se arma en memoria con el mismo libro que se exporta, se lee con el mismo escáner y cada celda se compara con su pareja por llave (consecutivo y hora · cédula y fecha). Estados: cambiada, fila nueva, ya no está. Panel en Comparar, línea en el recibo y hoja en el Excel de la comparación. |
| 37 | `37_comparar_narrado.js` | Comparar contado. Sorteo, por persona (personasDia): quién no trabajó, quién tomó el turno de quién (quedó en el consecutivo que la proyección le daba a otra persona), cadenas, intercambios y rotaciones, efecto en vuelos de cada persona y vuelos que quedaron cortos con quién los tenía; las filas sin nombre se siguen por su consecutivo. Pantalla en Comparar del día y hoja QUÉ PASÓ del Excel. Programación: por persona y día (contarProg). |
| 38 | `38_resumen_operacion_programacion.js` | Programación de la operación. Comparar con celdas grandes: igual = un turno; distinto = P (proyección) y O (operación) con color por tipo (cambio de turno, ausencia, trabajó sin estar proyectado, quedó en descanso) y la historia al pasar el mouse. Excel de la comparativa con el resumen de la operación contra la proyección: resumen, personas, sobre el tope, turnos de 12 h (ranking), descanso corrido (7 o más días seguidos, regla 6x1), descanso corto y equidad (de más y de menos). Excel: hoja COMPARACIÓN PROGRAMACIÓN (`hojaComparacionProg`): la misma tabla P/O con colores y, al final de cada fila, horas, turnos de 12 h, descansos, cambios, equidad y lectura; las fechas van en notas; fila TOTAL BASE. |
| 39 | `39_cruce_y_detalle.js` | Cruce sorteo–programación: llave única de persona (id del personal), el horario de la fila del sorteo confirma el nombre contra la programación de la base; avisa horario distinto, turno sin fila, filas repetidas y persona en el sorteo con D o ausencia (burbuja y recibo). Vuelo por número y hora (`elegirVuelo`). Ventana de detalle al hacer clic en Comparar de la programación: turno y vuelos proyectados contra los de la operación. |
| 40 | `40_cierre_turnos.js` | Cierre del mes en días, no en "veces". TURNOS DEL PLAN por día de la semana: cuándo está, personas, vuelos que cubre siempre (75 %) y a veces, y Eliminar / Sustituir por (horario existente del plan o de la operación) / Acortar a / Mantener. PROY. VS OPER. (TURNOS): horarios solo en la operación (Agregar al plan desde la mitad de los días, si no Vigilar), solo en la proyección y en los dos con diferencias. |
| 41 | `41_auditoria_de_bases.js` | Auditoría de las programaciones de las bases. Modo por base (1 completo, 2 sorteo + auditoría, 3 solo auditoría) y límites en su ficha (tope semanal, descanso entre turnos, D, turnos de 12 h seguidos, días de supervisores). Enlaza la programación de la base (misma plantilla de CLO), la lee sin escribir y la audita contra las reglas por grupo (columna GRUPO; el grupo corregido en la app manda): vuelo y carga 6x1, supervisores editable, percnotas 4x2 sin tope de 12 h. Pantalla Auditoría (panel de bases y vista de una base), Excel de la auditoría y escritura, a pedido, solo de la columna GRUPO con copia de respaldo. Funciona sin manning cargado. El mismo cuerpo de auditoría (htmlCuerpoAud / bindCuerpoAud) sirve para el archivo de la base o la copia de la operación del mes abierto (fuenteBaseAud / fuenteOperAud). Una base nunca configurada es modo 1. |
| 42 | `42_volver_y_salir.js` | Navegación: botones fijos "← Volver" (desanda el recorrido de vistas que anota render) y "Salir" (guarda y deja siempre el inicio), ruta Inicio › base · mes › pestaña › vista con enlaces, y Esc = Volver cuando no hay diálogo, menú, tarjeta, editor ni cuadro de texto activo. Archivo → Cerrar usa salir(). |
| 43 | `43_proteger_el_trabajo.js` | Que nada se pierda sin avisar: recarga del manning que sigue a los vuelos que cambiaron de hora, dos archivos del mismo mes, respaldo con el personal, traer personal y restricciones de otro archivo, comparación de nombres solo por letras. |
| 44 | `44_nombres_de_posiciones.js` | Nombres de las posiciones por base (Puerta, Rampa, Selección, Nivel); con 2 largas + 2 cortas, las largas son Selección y Nivel: sección de la ficha, texto del tablero (JA-5834 · Puerta) y del Excel (P5834), y lectura del formato viejo y del nuevo. |
| 45 | `45_pantallas_recogidas.js` | Rediseño (Propuesta C): menús desplegables, pasos 1 y 2 del día que se recogen y recuerdan la elección, marca del día, encabezado y reglas recogidas de la Programación. No toca el tablero. |
| 46 | `46_contador_de_turnos.js` | Paso 2 del día. El contador agrupa las filas del sorteo por horario y pinta las personas cada 15 min, con el mismo encabezado; no guarda nada propio, así que contador y sorteo nunca se contradicen. Total, en vuelos, falta o sobra, gráfica del día y la cifra única de horas grasa (`grasaDia`): percnota, carga y terna entran como ocupadas. |
| 47 | `47_ubicar_en_mis_turnos.js` | La ventana de "Ubicar vuelos automáticamente": **En mis turnos** (reparte lo que falta en los turnos escritos, sin crear ni cambiar ninguno; exacto con HiGHS), **Que proponga la app** (capítulo 19; si ya hay turnos, pregunta) y **Comparar las dos** (las calcula en copias del día y las muestra lado a lado). |
| 48 | `48_ayudas_para_asignar.js` | Lo que hace más fácil trabajar en la plantilla de la Programación (capítulo 14): al tocar un turno sin persona, su columna dice quién puede y el motivo de quien no, y arriba salen sus vuelos y las tres personas que pueden con menos horas. También cuántos días se ven (**Semana, Quincena, Mes**; se recuerda en `sl_tabla`), el panel **Colores** (letra y fondo de descansos, incapacidades, cursos, turnos…; quedan en `APP.reglas.coloresCasilla`), el **Resumen** del mes y **Agregar turno** (normal u OJT). Aquí no hay reglas propias: usa `revisarPersona` y `ponerTurnoEn`. Pruebas: `prueba_tabla.py`, `prueba_colores.py`, `prueba_turno_ojt.py` y `prueba_supervisores.py`. |
| 49 | `49_disponibles.js` | Pestaña **Disponibilidad** de la Programación (la única además de la plantilla): del total de la base se restan percnotas, supervisores y no operativos (`seCuenta`); cada día, quien no puede (`porQueNoPuede`), y contra el sorteo sale cuántos pueden descansar en vuelos y en cada carga; la gente de una carga no tapa lo que falte en otra (`cubrirEntreGrupos`). Arriba, los días en que nadie descansa y el rango de días trabajados (`htmlConfigDescansos`, capítulo 25). Los turnos con y sin persona son los mismos de `validarProg`. Al tocar un día, el detalle por grupo y por qué hay turnos sin persona (`verDiaDisp`, `motivoSinPersona`); debajo, quién no puede y los descansos y horas por revisar (`htmlCasosDesc`, capítulo 21). Prueba: `prueba_disponibles.py`. |

## Turnos OJT (capacitación)

Un turno es OJT si su horario lo dice: `OJT 05:00 A 15:00` (`SC.esOjt`). Con las mismas horas, un turno normal y uno OJT son turnos distintos.

- Un OJT solo recibe posiciones OJT (`OJT R342`): acompañan, no cubren el vuelo y la posición sigue por asignar. Al arrastrar un vuelo a un OJT, se copia; donde estaba se queda.
- No entra en la ubicación automática de vuelos ni de personas, ni suma en "En vuelos" del contador, ni es hora grasa.
- Lo puede hacer cualquier grupo y sin tener el curso. En Cobertura la persona cuenta en capacitación.
- Al armar el mes no se copia de una semana a otra.

## Cómo leer un capítulo

1. El **recuadro** de arriba dice de qué trata, qué usa de otros capítulos y qué deja.
2. Cada **función** tiene encima una frase que dice qué hace, con un ejemplo cuando ayuda ("05:30" → 330 minutos).
3. Las tareas largas están partidas en **pasos con nombre**: la función principal se lee como una lista de lo que ocurre, y cada paso está justo antes de ella. Por ejemplo, `validarDia` (capítulo 1): `revisarFila` → `revisarVuelo` → `avisarEncimados` → `posicionesPendientes` → `contadoresDelDia`.

Nombres que se repiten: `d` es un día ("05"), `iso` una fecha ("2026-11-05"), `f` una fila del sorteo, `fl` o `v` un vuelo, `p` una persona (en la programación) o una posición (en el sorteo), `s` un cuadrito, `ws` una hoja de Excel. Las funciones que empiezan por `html` arman pantalla, las que empiezan por `bind` conectan botones y las que empiezan por `render` pintan una pantalla completa.

## Convenciones
- **Lo escrito a mano no es del sorteo:** una persona tiene un turno del sorteo solo si la celda está ligada a él (`{ fila }`): lo arrastró alguien o lo puso la ubicación automática. Un horario escrito, pegado o importado (`{ t }`) nunca se empareja por la hora.
- **Tope de horas:** los períodos salen de `periodosTope` (capítulo 34): cada semana si la base lo pide (`porSemana: true` en sus límites), o el mes entero como promedio, que es lo normal.
- **Un solo número:** los vuelos que cuentan y los completos salen de `contadoresDelDia` (capítulo 1); lo que hay por corregir y las alertas, de `datosResumen` (capítulo 26). Ninguna pantalla ni Excel los cuenta por su lado.

- **Una franja** es un bloque de 15 minutos; el día tiene 96 (índice 0 = 00:00).
- **Una pieza** es una posición de un vuelo: el tramo de franjas que cubre una persona.
- **Una fila** es un turno del sorteo; sus piezas están en `f.asig`.
- **Una unidad** es una base o una base con su grupo de aerolíneas (`BOG#COPA-WINGO`, ver `unidad()` en el capítulo 2). Puestos fijos, reglas especiales, turnos para ubicar y personal se guardan por unidad; esquemas, exclusiones y destinos, por base.
- **Todo cambio** pasa por `cambio(d, fn)` (capítulo 4): así se puede deshacer y se guarda solo.
- Las funciones tienen un comentario encima que dice qué hacen; los nombres están en español, como el negocio.
- `window.__APP`, `__acciones`, `__prog` y `__comp` existen para las pruebas; no se quitan.
- **Ayudantes comunes** (capítulo 2): `fechaDM` ("5/12"), `redondear1`, `pctSigno` ("+12 %"), `nombreDia`. Úsalos en vez de escribir otra versión.
- **Títulos de hoja de Excel**: `titulosExcel(ws, titulos, anchos, { centrado, alto })` (capítulo 11). Todas las hojas que exporta la app la usan.
- **Límites por base**: `progCfg()` (capítulo 14) junta los valores por defecto, los generales y los de la base (`limitesBase`); mientras se audita otra base, `AUD_CALC` dice de cuál. `metricasProg(textos, isos, { limSeg, minLibres })` aplica 6x1 / 4x2 y el D con `descansoD`.
- **Textos de la programación**: `claseProg(t)` (capítulo 38) es el único clasificador (vacío, descanso, ausencia, curso, turno, otro), con las palabras de la ficha de la base.
- **Equidad**: `promediosPorGrupo(lista, medidas)` (capítulo 35), para la proyección y para la operación.
- **Pruebas de copias**: `pruebas/escenario_copias.py` arma las copias de prueba (niveles parejas, contado, oper, cruce); `prueba_todas_las_vistas.py` dibuja todas las pantallas con celdas raras de Excel.

## Cómo se cambia algo

1. Busca en el índice el capítulo y edítalo en `src/`.
   Una idea por línea y una frase encima de cada función nueva. `npx prettier --write src` deja el mismo formato (`.prettierrc.json`).
2. `python3 build.py`
3. `python3 pruebas/correr.py` hasta que diga **Todo bien.**

## Lo automático respeta todo

"Ubicar automáticamente" termina siempre en `respetarReglas()` (capítulo 17): revisa cada persona con `revisarPersona`, el mismo motor de la pantalla, y quita los turnos automáticos que dejen un aviso rojo, una restricción incumplida o el ciclo de la percnota dañado, aunque el daño salga en un turno escrito a mano de otro día. Después intenta darle cada turno sin persona a quien sí pueda. Lo hecho a mano no se toca. A mano se permite todo y queda el aviso.

- Los últimos 7 días del mes anterior se leen solos si ese mes está guardado (`traerFinDeMes`, capítulo 43). Quedan en memoria (`APP.progAntes`), no en el mes.
- "Calcular descansos" reparte los D de todos a la vez con HiGHS (`proponerDescansos`, capítulo 25): después de los días trabajados que se escriban (rango libre; se buscan 6 o el número del rango más cercano, `idealDesc`), nunca en un día marcado de su grupo (vuelos o cada carga: `CARGA|COPA`; `cargasBase` dice cuáles tiene la base), y con un costo que crece por cada persona que falte contra el sorteo. Trabaja sobre una copia: levanta los turnos y D que puso la app (`levantarAutomatico`, también los de versiones anteriores), reparte los descansos y vuelve a ubicar los turnos (`ubicarOptimo` con `esperar`, que deja la programación real en pantalla mientras HiGHS calcula). Lo escrito a mano no se toca. El análisis (`htmlAnalisisDescansos`) dice los turnos que quedan sin persona y por qué (`motivosSinPersona`, capítulo 49), y solo cambia al aceptar. La fila que se recalcula al escribir un D a mano usa los mismos costos (`descansosDeUna`); la percnota va con su ciclo 4x2 (`descansosDePercnota`). Solo se abre desde Disponibilidad. Pruebas: `prueba_descansos_repartidos.py`, `prueba_descansos_faltantes.py`.
- Las restricciones de una persona se ven y se cambian en su ventana (`htmlRestrPersona`, capítulo 22). Ya no hay pestañas Cobertura ni Restricciones; las hojas COBERTURA y DESCANSOS del Excel siguen.
- Ubicar turnos no agrega descansos: los D son los que escribe el usuario o los de "Poner descansos" (capítulo 25). Quien queda sin turno conserva la casilla vacía y cuenta como disponible. Al final `emparejarDias` (capítulo 17) pasa turnos automáticos a quien tiene más días vacíos, sin romper reglas; `vacioComoD` en el contexto de reglas cuida las 24 h libres también alrededor de un día vacío. Prueba: `prueba_descansos_propios.py`.
- La carga va por aerolínea: la persona guarda `cargas` (sin ninguna, hace cualquier carga) y el puesto fijo de carga su `cubre`. `aerolineasCarga` (capítulo 3) da las opciones: las de la base y las agregadas a mano, aunque no tengan vuelos. `requisitos`/`evaluar` (capítulo 14) ponen el aviso rojo y con eso el automático nunca cruza cargas. Cobertura muestra una línea por carga (`CARGA|COPA`), que no suma al total. Grupo y cursos se marcan en el renglón debajo del nombre o en Editar persona (`htmlMarcarGC`/`leerMarcarGC`). Prueba: `prueba_carga_aerolinea.py`.
- El tope de horas se elige por base (`limites.topeModo`: semana, promedio o apagado) con `htmlTope`/`bindTope` (capítulo 14), en la Ficha → Configuración general, en la ficha de Auditoría y en Reglas. Sin elegir: apagado en las bases de modo 1 y promedio en las que solo se auditan. Apagado, las horas solo se muestran (`horasDeMas`, capítulo 34). Prueba: `prueba_tope_por_base.py`.
- Un texto que no está en el Glosario de la ficha ni es un horario sale en amarillo y no cuenta como día trabajado.
- Prueba: `prueba_auto_respeta.py`.
