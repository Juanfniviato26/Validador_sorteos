# Arma Validador_Sorteos.html a partir de los capítulos de src/ (ver INDICE.md).
#
#   app.html             la pantalla: estilos y estructura; tiene marcas donde van los scripts
#   src/01_nucleo.js     la lógica pura (SC), en su propio <script>
#   src/02 … src/20      la interfaz, en orden de lectura, dentro de una sola función (un solo ámbito)
#   vendor/              ExcelJS y HiGHS (el optimizador), copiados tal cual
#
# Nunca se edita Validador_Sorteos.html a mano: se edita el capítulo y se corre  python3 build.py
import base64, glob, os

AQUI = os.path.dirname(os.path.abspath(__file__))
leer = lambda ruta: open(os.path.join(AQUI, ruta), encoding='utf-8').read()
seguro = lambda js: js.replace('</script', '<\\/script')        # que el código no cierre la etiqueta antes de tiempo

capitulos = sorted(glob.glob(os.path.join(AQUI, 'src', '[0-9][0-9]_*.js')))
nucleo, interfaz = capitulos[0], capitulos[1:]
assert os.path.basename(nucleo) == '01_nucleo.js', 'el capítulo 01 debe ser el núcleo'

cuerpo = '\n'.join(f'/* ───────── {os.path.basename(c)} ───────── */\n' + open(c, encoding='utf-8').read() for c in interfaz)
ui = '/* INTERFAZ DEL VALIDADOR DE SORTEOS: capítulos 02 en adelante de src/, en orden (ver INDICE.md) */\n(() => {\n' + cuerpo + '})();\n'

html = leer('app.html')
html = html.replace('/*__HIGHS__*/', seguro(leer('vendor/highs.js')))
html = html.replace('/*__HIGHSWASM__*/', base64.b64encode(open(os.path.join(AQUI, 'vendor/highs.wasm'), 'rb').read()).decode())
html = html.replace('/*__EXCELJS__*/', seguro(leer('vendor/exceljs.min.js')))
html = html.replace('/*__CORE__*/', seguro(open(nucleo, encoding='utf-8').read()))
html = html.replace('/*__UI__*/', seguro(ui))
open(os.path.join(AQUI, 'Validador_Sorteos.html'), 'w', encoding='utf-8').write(html)
print(len(html) // 1024, 'KB ·', len(capitulos), 'capítulos')
