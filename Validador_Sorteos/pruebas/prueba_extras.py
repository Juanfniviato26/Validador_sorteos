# Buscador del sorteo (todos los días), horas grasa, paletas de colores, 7 días previos en la programación,
# etiqueta TERNA y puestos fijos nuevos (terna y otro puesto).
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
os.makedirs(SAL, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1500, 'height': 950}); pg.set_default_timeout(15000)
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js: pg.evaluate(js)
    print('cargado', flush=True)
    # pone un vuelo del día 7 en una fila, para buscarlo desde el día 3
    w = V("""()=>{const v=__acciones.val('07');const p=v.pendientes[0];const fl=__APP.rec.vuelos['07'].find(x=>x.id===p.fid);
      __acciones.cambio('07',dd=>{const f=dd.filas.find(f=>!f.fijo&&!f.marca);f.horario='00:00 A 23:45';f.asig.push({fid:p.fid,k:p.k})});return {fid:p.fid,num:String(fl.num),codigo:fl.codigo}}""")
    print('w', w, flush=True)
    pg.click('[data-dia="03"]'); pg.wait_for_timeout(300)
    print('dia 3', flush=True)
    pg.fill('#busqS', w['num']); pg.wait_for_timeout(300)
    opciones = pg.locator('#resS button').all_inner_texts(); print('1 buscar', w['codigo'], ':', len(opciones), opciones[:3])
    assert any('día 7' in o and 'fila' in o for o in opciones)
    pg.locator('#resS button', has_text='día 7').first.click(); pg.wait_for_timeout(800)
    print('  fue a:', V("()=>[__APP.dia,__APP.marcado]"), '| destello:', pg.locator('.destello').count())
    assert V("()=>__APP.dia") == '07' and V("()=>__APP.marcado") == w['fid'] and pg.locator('.destello').count() > 0
    pg.screenshot(path=os.path.join(SAL, 'buscar_sorteo.png'))
    # horas grasa
    pg.click('#bGrasa'); pg.wait_for_timeout(300)
    txt = pg.locator('.pg-total').inner_text(); print('2 horas grasa:', txt, '| filas:', pg.locator('.pg-lista tr[data-gr]').count())
    assert '%' in txt and pg.locator('.pg-lista tr[data-gr]').count() >= 1
    g = V("()=>{const x=document.querySelector('.pg-lista tr[data-gr]').children;return [x[3].textContent,x[4].textContent,x[5].textContent]}"); print('  primera fila:', g)
    tipos = set(V("()=>[...document.querySelectorAll('.pg-lista tr[data-gr]')].map(t=>t.children[2].textContent)")); print('  tipos en la grasa:', tipos)
    assert 'Turnos de vuelos' in tipos and V("()=>[...document.querySelectorAll('.pg-lista tr[data-gr]')].filter(t=>t.children[2].textContent!=='Turnos de vuelos').every(t=>t.children[5].textContent.startsWith('0 h'))") and pg.locator('[data-gt]').count() == 0     # percnota, carga y terna: ocupadas todo su turno, 0 de grasa
    pg.screenshot(path=os.path.join(SAL, 'horas_grasa.png'))
    pg.click('#bGrasaX'); pg.wait_for_timeout(200)
    # puestos fijos nuevos
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    pg.click('#bAddTerna'); pg.wait_for_timeout(200); pg.click('#bAddOtro'); pg.wait_for_timeout(200)
    n = pg.locator('#tFijos tr[data-f]').count()
    pg.fill(f'#tFijos tr[data-f="{n-1}"] [data-k="etiqueta"]', 'counter'); pg.dispatch_event(f'#tFijos tr[data-f="{n-1}"] [data-k="etiqueta"]', 'change'); pg.wait_for_timeout(300)
    fj = V("()=>__APP.reglas.fijos.__GENERAL__.map(f=>[f.tipo,f.etiqueta,f.cubre])"); print('3 fijos:', fj)
    assert ['TERNA', 'TERNA CM', 'COPA'] in fj and ['OTRO', 'COUNTER', '*'] in fj
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(300)
    tags = pg.locator('.tag-fijo').all_inner_texts(); print('  en el sorteo:', tags); assert 'TERNA' in tags and 'COUNTER' in tags
    # paletas (Reglas → Colores del Excel)
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    pg.click('#panelColores [data-pal="Vivos"]'); pg.wait_for_timeout(400)
    c0 = pg.locator('#panelColores [data-colt="0"]').input_value(); print('4 paleta vivos, primer color:', c0, '|', pg.locator('#panelColores .pal-op.act').inner_text()); assert c0.lower() == '#ff6b6b'
    print('  guardado:', V("()=>__APP.reglas.colores.turnos.slice(0,3)")); assert V("()=>__APP.reglas.colores.turnos[0]").lower() == '#ff6b6b'
    pg.evaluate("()=>{setTimeout(()=>document.querySelector('[data-acc=\\\"colores\\\"]').click(),0)}"); pg.wait_for_timeout(400)
    pg.screenshot(path=os.path.join(SAL, 'colores.png'))
    # programación: 7 días previos y etiqueta TERNA
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(500)
    prev = pg.locator('table.prog thead th.previa').count(); print('5 columnas del mes anterior:', prev); assert prev == 7
    fechas = V("()=>[...document.querySelectorAll('table.prog thead th.previa')].map(t=>t.dataset.iso)"); print('  ', fechas[0], 'a', fechas[-1]); assert fechas[-1] == '2026-09-30' and fechas[0] == '2026-09-24'
    print('  grupo TERNA:', V("()=>__acciones.grupoATipos ? __acciones.grupoATipos('TERNA') : null"))
    print('errores', err); assert not err
    b.close()
print('ok')
