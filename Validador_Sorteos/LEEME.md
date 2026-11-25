# Validador de sorteos — código fuente

El archivo que se usa es `Validador_Sorteos.html`. Se genera con `build.py` a partir de las fuentes; no se edita a mano.

## Estructura

```
sorteo_app/
├── app.html               estructura, CSS y menús (con marcas /*__EXCELJS__*/ /*__CORE__*/ /*__UI__*/)
├── core.js                núcleo puro SC: manning, reglas, piezas, horarios, validarDia (sin pantalla)
├── ui.js                  estado APP, pantallas, arrastre, puestos fijos, armado, Excel, carpeta, sesión
├── prog.js                programación del personal (se inserta dentro de ui.js en /*__PROG__*/)
├── gen.js                 Generar manning desde el consolidado (se inserta en /*__GEN__*/)
├── charter.js             vuelos charter con esquema propio y percnotas (/*__CHARTER__*/)
├── opt.js                 ubicación óptima de personas con HiGHS (/*__OPT__*/)
├── build.py               une todo en Validador_Sorteos.html
├── vendor/                exceljs.min.js, highs.js y highs.wasm: las librerías que build.py incrusta
├── package.json           dependencias: exceljs 4.4 y highs 1.16 (WebAssembly, se incrusta en el HTML)
├── Validador_Sorteos.html resultado del build (el que se entrega)
└── pruebas/
    ├── correr.py          corre todas las pruebas y dice cuáles fallan
    ├── test_*.js          pruebas del núcleo en Node
    ├── prueba_*.py        pruebas de la pantalla con Playwright
    ├── prep_oct.py        llena un mes de ejemplo (lo usan prueba_prog y prueba_import)
    ├── datos/             mannings de prueba y la programación real de CLO
    └── salidas/           Excel y capturas que generan las pruebas (se puede vaciar)
```

## Comandos

```bash
python3 build.py            # genera Validador_Sorteos.html
python3 pruebas/correr.py   # todas las pruebas
python3 pruebas/correr.py prueba_prog.py   # una sola
```

Las pruebas necesitan Python con `playwright` (Chromium instalado) y `openpyxl`, y Node para `test_*.js`.

## Regla de mantenimiento

1. Cambia `core.js`, `ui.js`, `prog.js` o `app.html`.
2. `python3 build.py`.
3. `python3 pruebas/correr.py` hasta que diga "Todo bien.".
4. Entrega solo `Validador_Sorteos.html`.

`__APP` y `__acciones` están expuestos en `window` para que las pruebas puedan leer el estado; no los quites.
