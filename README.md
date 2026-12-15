# ShiftLink Securitas · Validador de sorteos (versión beta)

Herramienta local (un solo archivo HTML, sin internet) para armar el manning, el plan de turnos, el sorteo y la
programación de personas de cada base, y exportarlos a Excel.

El archivo que se usa es `Validador_Sorteos/Validador_Sorteos.html`. Se genera con `build.py` a partir de los
capítulos de `Validador_Sorteos/src/`; **no se edita a mano**.

- **Cómo está armado el código:** `Validador_Sorteos/INDICE.md` (el código está escrito como un libro, en capítulos).
- **Estructura de carpetas y pruebas:** `Validador_Sorteos/LEEME.md`.

## Comandos

```bash
cd Validador_Sorteos
npm install                  # una vez: exceljs para las pruebas del núcleo en Node
python3 build.py             # genera Validador_Sorteos.html
python3 pruebas/correr.py    # todas las pruebas
python3 pruebas/correr.py prueba_plan_turnos.py   # una sola
```

Las pruebas necesitan Python con `playwright` (Chromium instalado) y `openpyxl`, y Node para `test_*.js`.

## Regla de mantenimiento

1. Cambia el capítulo que corresponde en `src/` (o `app.html` para estilos y menús).
2. `python3 build.py`.
3. `python3 pruebas/correr.py` hasta que diga "Todo bien.".
4. Entrega solo `Validador_Sorteos.html`.

`__APP`, `__acciones`, `__prog` y `__comp` están expuestos en `window` para que las pruebas puedan leer el estado; no los quites.
