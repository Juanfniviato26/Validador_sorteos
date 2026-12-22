# Ficha del vuelo con la proyección congelada y en la capa Operación (capítulos 09 y 33): se abre solo para ver.
import os, sys
from playwright.sync_api import sync_playwright
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from escenario_copias import prep
PREP = prep('oper')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900}); err = []
    pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + APP + '/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP + '/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    for d in ['05', '06']:
        pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(500)
        pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
        pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')", timeout=90000)
        pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    assert pg.evaluate(PREP) == [True, True]
    # proyección congelada: el clic abre la ficha, sin ajustes ni cuadritos y sin mover nada
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(400)
    pg.evaluate("()=>{ __APP.rec.congelada = { en: new Date().toISOString() }; __acciones.render(); }"); pg.wait_for_timeout(500)
    antes = pg.evaluate("()=>JSON.stringify(__APP.rec.dias['05'].filas.map(f=>f.asig))")
    c = pg.locator('#tablero .c.b').first; c.scroll_into_view_if_needed(); c.click(); pg.wait_for_timeout(400)
    assert pg.locator('.tarjeta-v').count() == 1, 'congelada: se abre la ficha'
    t = pg.locator('.tarjeta-v').inner_text(); print(t[:200])
    assert 'Destino' in t and 'Validación' in t
    assert pg.locator('.tarjeta-v [data-aj], .tarjeta-v [data-cuad]').count() == 0
    # arrastrar no mueve nada
    bx = c.bounding_box(); pg.mouse.move(bx['x'] + 3, bx['y'] + 5); pg.mouse.down(); pg.mouse.move(bx['x'] + 3, bx['y'] + 120, steps=6); pg.mouse.up(); pg.wait_for_timeout(300)
    assert pg.evaluate("()=>JSON.stringify(__APP.rec.dias['05'].filas.map(f=>f.asig))") == antes
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    # operación: la ficha dice cómo quedó el vuelo en la operación
    pg.click('[data-capa="oper"]'); pg.wait_for_timeout(800)
    c = pg.locator('#tablero .c.b').first; c.scroll_into_view_if_needed(); c.click(); pg.wait_for_timeout(400)
    assert pg.locator('.tarjeta-v').count() == 1, 'operación: se abre la ficha'
    t = pg.locator('.tarjeta-v').inner_text(); print(t[:300])
    assert 'En la operación' in t and 'Validación' not in t
    assert pg.locator('.tarjeta-v [data-aj], .tarjeta-v [data-cuad]').count() == 0
    print('errores', err); assert not err
    b.close()
print('ok')
