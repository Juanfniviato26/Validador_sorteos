# Construido: rediseño "Propuesta C" y cambios del sorteo ya definidos

Estado: **construido el 26/12/2026** (capítulos 44 y 45). Los pasos 1 y 2 se abren solos cuando falta algo y recuerdan lo que elija la persona.
Lienzo: https://claude.ai/artifact/XPLYbppUpGGTMdkRsCct1W (tableros CDia, CPlan y CProg = Propuesta C; Ficha, Vuelo y Posiciones = los cambios del sorteo).

## Condición principal
El tablero del sorteo se queda tal cual está hoy. Lo único que cambia dentro de él es el nombre de la posición.

## Propuesta C (pantallas)
- Pasos 1 (Vuelos del día) y 2 (Plan de turnos) se pueden recoger a un renglón de resumen, en el mismo orden de hoy. Debajo, el tablero igual.
- Los 30 días del mes a la vista: verde = listo, gris = sin empezar (hoy el rojo se usa para días sin empezar).
- Itinerario, Manning, Novedades y Tránsitos agrupados en "Vuelos ▾".
- Volver y Salir siempre visibles.
- "3 turnos sin persona" junto al título Sorteo, en vez del botón flotante.
- Programación: Importar como botón principal, menú "Personas y descansos ▾", reglas recogidas y franja de detalle abajo.
- Por decidir: pasos 1 y 2 recogidos siempre, o abiertos cuando falta algo (recomendado: lo segundo).

## Cambios del sorteo ya definidos
1. **Tránsito en la ficha del vuelo.** Al subir el archivo de tránsitos de JetSMART, sin pulsar "Aplicar", para todos los vuelos del archivo que son de la base abierta: avión, llegada, salida, tiempo en tierra, "largo" (más de 1:03), pernocta o no conecta. Debajo, los cuadritos de cada posición (antes y después, − y +) y una fila "Todas". Subir el archivo no mueve el sorteo. Congelada u Operación: solo se ve.
2. **Nombre de las posiciones**, configurable en la ficha de cada base:
   - 1 persona: Rampa.
   - 2: Puerta, Rampa.
   - 3 al mismo tiempo: Puerta, Rampa, Selección.
   - 1 larga + 2 cortas (solo en esos casos): la larga Selección; las cortas Puerta y Rampa.
   - 4: Puerta, Rampa, Selección, Nivel (también 2 largas + 2 cortas).
   - 5 o más: sin nombre hasta que se configure.
   - El nombre depende del esquema, no de los cuadritos ajustados.
3. **En el tablero**: "JA-5834 · Puerta".
4. **En el Excel del sorteo**: solo inicial y número: R7036, P5416, S5834, N5834.
   - Dos vuelos en un cuadrito: "S5834 // S308".
   - Si dos aerolíneas comparten número el mismo día, se deja la aerolínea: "R JA-5834".
   - Aviso si dos posiciones tienen la misma inicial.
   - La lectura de la copia de la operación debe aceptar el formato viejo y el nuevo.
5. **Barra de arriba** a 1366 px: "Proyección guardada" se parte en 5 renglones y tapa Deshacer.
