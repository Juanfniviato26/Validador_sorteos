# Nombres con 2 largas + 2 cortas (Selección y Nivel las largas), Excel en otro hilo y lectura de los Excel de antes.
import os, io, base64, zipfile
from playwright.sync_api import sync_playwright
import openpyxl
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BYTES = """async()=>{const u=new Uint8Array(await __acciones.libroSorteo(['10','21'],false));let s='';for(let i=0;i<u.length;i+=30000)s+=String.fromCharCode(...u.subarray(i,i+30000));return btoa(s)}"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 800}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + APP + '/Validador_Sorteos.html'); pg.wait_for_timeout(400); V("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP + '/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    N = "([d,c])=>{const f=__APP.rec.vuelos[d].find(v=>v.codigo===c),v=__acciones.val(d);return v.piezas[f.id].map(p=>[__acciones.nombrePos(f,p.k),p.slots.length])}"
    r = V(N, ['10', 'JA-5590']); print(r); assert [x[0] for x in r] == ['Selección', 'Nivel', 'Puerta', 'Rampa'] and r[0][1] == r[1][1] > r[2][1] == r[3][1]
    r = V(N, ['21', 'LA-4460']); assert [x[0] for x in r] == ['Selección', 'Puerta', 'Rampa'] and r[0][1] > r[1][1]
    r = V("()=>{const f=__APP.rec.vuelos['10'].find(v=>v.proyecto==='COPA');return [1,2,3,4].map(k=>__acciones.nombrePos(f,k))}"); assert r == ['Puerta', 'Rampa', 'Selección', 'Nivel'], r
    # el Excel: la larga sale con S; el otro hilo y el de siempre dan el mismo archivo
    for d in ('10', '21'): V("async d=>{await __acciones.ubicarVuelosDia(d,5)}", d)
    V("()=>{__APP.dia='10';__acciones.render()}"); x = base64.b64decode(V(BYTES))
    V("()=>{window.__pm=Worker.prototype.postMessage;Worker.prototype.postMessage=()=>{throw new Error('sin hilo')}}"); y = base64.b64decode(V(BYTES)); V("()=>{Worker.prototype.postMessage=__pm}")
    X, Y = zipfile.ZipFile(io.BytesIO(x)), zipfile.ZipFile(io.BytesIO(y)); dif = [n for n in X.namelist() if X.read(n) != Y.read(n) and 'core.xml' not in n]; print('hojas distintas', dif); assert X.namelist() == Y.namelist() and not dif
    ws = openpyxl.load_workbook(io.BytesIO(x)).worksheets[0]; cta = {}
    for f in ws.iter_rows():
        for c in f:
            if isinstance(c.value, str) and '5590' in c.value and len(c.value) < 8: cta[c.value] = cta.get(c.value, 0) + 1
    print(cta); assert cta['S5590'] == cta['N5590'] > cta['P5590'] == cta['R5590']
    # leer un texto de antes (P y R en las largas, S y N en las cortas): manda la duración, cada quien queda con lo suyo
    r = V("""()=>{const f=__APP.rec.vuelos['10'].find(v=>v.codigo==='JA-5590'),ps=__acciones.val('10').piezas[f.id];
      __acciones.cambio('10',dd=>{dd.filas.forEach(x=>{x.asig=[];x.texto={};x.horario=''});['P','R','S','N'].forEach((l,i)=>{dd.filas[i].id='t'+i;dd.filas[i].horario='00:00 A 23:45';ps[i].slots.forEach(s=>{dd.filas[i].texto[s]=l+'5590'})})});
      SC.convertirTextoEnPiezas(__APP.rec.vuelos['10'],__APP.rec.dias['10'],__acciones.esPosDe);return [0,1,2,3].map(i=>{const x=__APP.rec.dias['10'].filas.find(z=>z.id==='t'+i);return [x.asig.map(a=>a.k),Object.keys(x.texto).length]})}""")
    print('de antes:', r); assert [x[0][0] <= 2 for x in r] == [True, True, False, False] and all(len(x[0]) == 1 and x[1] == 0 for x in r)
    # la ficha tiene su propia línea y se puede cambiar
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(400); assert pg.locator('[data-pos^="2+2|"]').count() == 4 and '2 largas y 2 cortas' in pg.locator('.t-pos').inner_text()
    pg.fill('[data-pos="2+2|1"]', 'Apoyo'); pg.dispatch_event('[data-pos="2+2|1"]', 'change'); pg.wait_for_timeout(300); assert V(N, ['10', 'JA-5590'])[1][0] == 'Apoyo'
    print('errores', err); assert not err; b.close()
print('ok')
