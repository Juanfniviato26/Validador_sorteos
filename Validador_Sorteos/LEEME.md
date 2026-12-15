# Validador de sorteos — código fuente

El archivo que se usa es `Validador_Sorteos.html`. Se genera con `build.py`; no se edita a mano.
Para leer el código, empieza por **INDICE.md**: el código está escrito como un libro, en capítulos.

## Estructura

```
Validador_Sorteos/
├── INDICE.md              el índice del libro: qué hay en cada capítulo y cómo se conectan
├── app.html               la pantalla: estilos, barra y menús (con marcas donde build.py pone los scripts)
├── src/                   los 31 capítulos, en orden de lectura (01 = núcleo, 02–31 = interfaz)
├── build.py               une todo en Validador_Sorteos.html
├── vendor/                exceljs.min.js, highs.js y highs.wasm: las librerías que build.py incrusta
├── package.json           dependencias para las pruebas en Node (exceljs)
├── Validador_Sorteos.html resultado del build (el que se usa)
└── pruebas/
    ├── correr.py          corre todas las pruebas y dice cuáles fallan
    ├── test_*.js          pruebas del núcleo en Node
    ├── prueba_*.py        pruebas de la pantalla con Playwright
    ├── datos/             mannings y archivos de ejemplo
    └── salidas/           Excel y capturas que generan las pruebas (se puede vaciar)
```

## Comandos

```bash
python3 build.py                              # genera Validador_Sorteos.html
python3 pruebas/correr.py                     # todas las pruebas
python3 pruebas/correr.py prueba_auto.py      # una sola
```

Las pruebas necesitan Python con `playwright` (Chromium instalado) y `openpyxl`, y Node para `test_*.js`.

## Regla de mantenimiento

1. Cambia el capítulo en `src/` (o `app.html`).
2. `python3 build.py`.
3. `python3 pruebas/correr.py` hasta que diga "Todo bien.".
4. Usa `Validador_Sorteos.html`.
