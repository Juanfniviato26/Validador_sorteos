# Une las fuentes en Validador_Sorteos.html. Las librerías (ExcelJS y HiGHS) están en vendor/, así no hace falta npm.
import re
html=open('app.html',encoding='utf-8').read()
def seguro(js):  # evita cerrar la etiqueta <script> antes de tiempo
    return js.replace('</script','<\\/script')
ex=open('vendor/exceljs.min.js',encoding='utf-8').read()
core=open('core.js',encoding='utf-8').read()
ui=open('ui.js',encoding='utf-8').read().replace('/*__PROG__*/', open('prog.js',encoding='utf-8').read()).replace('/*__GEN__*/', open('gen.js',encoding='utf-8').read()).replace('/*__CHARTER__*/', open('charter.js',encoding='utf-8').read()).replace('/*__OPT__*/', open('opt.js',encoding='utf-8').read()).replace('/*__COMP__*/', open('comp.js',encoding='utf-8').read()).replace('/*__AUTO__*/', open('auto.js',encoding='utf-8').read())
import base64
hs=open('vendor/highs.js',encoding='utf-8').read()
hw=base64.b64encode(open('vendor/highs.wasm','rb').read()).decode()
html=html.replace('/*__HIGHS__*/',seguro(hs)).replace('/*__HIGHSWASM__*/',hw)
html=html.replace('/*__EXCELJS__*/',seguro(ex)).replace('/*__CORE__*/',seguro(core)).replace('/*__UI__*/',seguro(ui))
open('Validador_Sorteos.html','w',encoding='utf-8').write(html)
print(len(html)//1024,'KB')
