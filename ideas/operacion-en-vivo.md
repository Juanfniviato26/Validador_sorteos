# Idea guardada: Operación en vivo

**Estado:** guardada el 22 dic 2026. **No se pone en marcha todavía.**

## Qué es

Una pestaña nueva de ShiftLink que muestra en tiempo real la operación de cada base (BOG, CLO, MDE, CTG, PEI) con una API de vuelos estilo Flightradar, y cruza la hora real de cada vuelo con los turnos del sorteo del día.

Lo que agrega frente a un rastreador de vuelos: avisa cuando un retraso choca con un turno. Por ejemplo, "CM 438 llega 18:47 y el turno de 10:00–18:00 ya salió", o una franja que queda con menos personas de las que piden los vuelos.

## Mockups

Lienzo: https://claude.ai/artifact/3jroGQ8qH8q6mcLsjuD2VC

1. **Operación en vivo · BOG:** indicadores, mapa de aproximación, alertas para los turnos, necesidad por franja con horas reales y tabla de las próximas 3 horas.
2. **Franjas por avión** (el estilo que se pidió al final): una fila por avión, vuelos en barras azules, tiempo en tierra en rojo, hora programada punteada contra la hora estimada, línea de "ahora" y, debajo, los turnos del sorteo en el mismo eje de tiempo.

## Qué falta decidir antes de construir

- **Fuente de datos.** Las APIs gratuitas sirven solo para una prueba; casi todas prohíben el uso comercial, y una herramienta interna de una empresa cuenta como comercial. Candidatas de estado del vuelo (programado contra estimado): AeroDataBox, Aviationstack, AirLabs y FlightAware AeroAPI. Las de posición (OpenSky, airplanes.live, adsb.fi, adsb.lol, ADS-B Exchange) solo sirven para el mapa.
- **Volumen.** 5 bases cada 5 minutos durante 18 h son unas 32.000 consultas al mes; ningún plan gratuito alcanza.
- **Clave de la API.** No puede ir dentro del HTML. Haría falta un intermediario (por ejemplo, Power Automate) que consulte la API y le pase los datos a la app.
- **Datos de las aerolíneas cliente.** Su sistema de control de operaciones ya tiene estos datos; pedir una exportación o un acceso puede salir más confiable, legal y barato que una API pública.
- **Filas.** Por avión (como el sistema de la aerolínea) o por aerolínea o puesto (más fácil de cruzar con el sorteo).
- **Presupuesto.** Quién paga una licencia de unos 50–100 USD al mes si la prueba demuestra que evita horas extra o vuelos descubiertos.

## Primer paso cuando se retome

Una prueba de concepto con una sola base: el plan gratuito de AeroDataBox para confirmar la cobertura de los aeropuertos colombianos, actualizando con un botón, sin mapa: solo la tabla y las alertas.
