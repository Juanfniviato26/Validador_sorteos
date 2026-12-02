# Entrega 2: pantalla ShiftLink (siempre al abrir) y configuración guiada (solo la primera vez o desde Archivo).
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); SAL = os.path.join(AQUI, 'salidas'); os.makedirs(SAL, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.add_init_script("window.__forzarInicio = true")
    url = 'file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(1200)
    assert pg.locator('#inicioSL').count() == 1 and pg.locator('#inicioSL animateMotion').count() == 1
    print('pie:', pg.locator('#inicioSL .sl-pie').inner_text()); pg.screenshot(path=os.path.join(SAL, 'inicio_sl.png'))
    pg.click('#bIniciarSL'); pg.wait_for_timeout(600)
    assert pg.locator('#inicioSL').count() == 0 and pg.locator('#cfgIni').count() == 1, 'primera vez: configuración guiada'
    assert pg.locator('#ciSig').is_disabled()
    pg.check('[data-cib="CLO"]'); pg.wait_for_timeout(100); pg.check('[data-cib="BOG"]'); pg.wait_for_timeout(100)
    pg.screenshot(path=os.path.join(SAL, 'cfg_paso1.png'))
    pg.click('#ciSig'); pg.wait_for_timeout(300)
    filas = pg.locator('#cfgIni tbody tr').count(); print('esquemas de', pg.locator('#cfgIni h2').inner_text(), filas); assert filas > 3
    pg.screenshot(path=os.path.join(SAL, 'cfg_paso2.png'))
    i0 = pg.locator('[data-cii]').first; antes = i0.input_value()
    i0.fill('xx'); i0.dispatch_event('change'); pg.wait_for_timeout(200); assert pg.locator('[data-cii]').first.input_value() == antes, 'esquema mal escrito no se guarda'
    pg.locator('[data-cii]').first.fill('180-0:5'); pg.locator('[data-cii]').first.dispatch_event('change'); pg.wait_for_timeout(200)
    k = int(pg.locator('[data-cii]').first.get_attribute('data-cii')); assert pg.evaluate("k=>__APP.reglas.reglas[k].tramos", k) == '180-0:5'
    pg.locator('[data-cii]').first.fill(antes); pg.locator('[data-cii]').first.dispatch_event('change'); pg.wait_for_timeout(200)
    pg.click('#ciSig'); pg.wait_for_timeout(200); pg.click('#ciGen'); pg.wait_for_timeout(600)
    est = pg.evaluate("()=>[__APP.dia,__APP.reglas.inicioHecho,__APP.reglas.gen.bases]"); print('al terminar:', est); assert est[0] == 'GEN' and est[1] and 'CLO' in est[2] and 'BOG' in est[2]
    # segunda vez: la pantalla sale, la configuración no
    pg.reload(); pg.wait_for_timeout(1200); assert pg.locator('#inicioSL').count() == 1
    pg.keyboard.press('Enter'); pg.wait_for_timeout(600); assert pg.locator('#cfgIni').count() == 0 and pg.locator('#inicioSL').count() == 0
    # desde Archivo → Configuración inicial
    pg.click('#bArchivo'); pg.click('[data-acc="inicio"]'); pg.wait_for_timeout(300); assert pg.locator('#cfgIni').count() == 1
    pg.click('#ciCerrar'); pg.wait_for_timeout(200); assert pg.locator('#cfgIni').count() == 0
    print('errores', err); assert not err
    b.close()
print('ok')
