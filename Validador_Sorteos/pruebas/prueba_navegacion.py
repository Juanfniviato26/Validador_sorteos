# Volver y Salir (capítulo 42): botones fijos, ruta, Esc, y "Cerrar y volver al inicio" desde la Auditoría.
import os
from playwright.sync_api import sync_playwright
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900}); err = []
    pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + APP + '/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    en_inicio = lambda: pg.locator('#soltar').count() == 1 and pg.evaluate("()=>!__APP.rec")
    assert en_inicio() and pg.locator('#bSalir').is_hidden() and pg.locator('#bVolver').is_disabled()

    # Auditoría desde el inicio: Volver y Esc regresan al inicio
    pg.click('#bAudIni'); pg.wait_for_timeout(400)
    assert pg.evaluate("()=>__APP.dia") == 'AUD' and pg.locator('#bSalir').is_visible()
    assert 'Auditoría' in pg.locator('#ruta').inner_text() and pg.locator('#ctx').inner_text().strip() == ''
    pg.click('#bVolver'); pg.wait_for_timeout(400); assert en_inicio()
    pg.click('#bAudIni'); pg.wait_for_timeout(300); pg.keyboard.press('Escape'); pg.wait_for_timeout(400); assert en_inicio()
    pg.click('#bAudIni'); pg.wait_for_timeout(300); pg.click('#bSalir'); pg.wait_for_timeout(400); assert en_inicio()

    # un mes abierto: recorrido y Volver
    pg.set_input_files('#fManning', APP + '/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(400)
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(400)
    pg.click('[data-dia="RES"]'); pg.wait_for_timeout(400)
    pg.click('[data-resv="personal"]'); pg.wait_for_timeout(500)
    ruta = pg.locator('#rutaIni').inner_text() + ' ' + pg.locator('#ctx').inner_text() + ' ' + pg.locator('#ruta').inner_text(); print('ruta', ruta)
    assert 'Inicio' in ruta and 'Resumen del mes' in ruta and 'Personal' in ruta
    pg.click('#bVolver'); pg.wait_for_timeout(400); assert pg.evaluate("()=>[__APP.dia,__APP.resVista||'oper']") == ['RES', 'oper']
    pg.keyboard.press('Escape'); pg.wait_for_timeout(400); assert pg.evaluate("()=>__APP.dia") == 'PROG'
    pg.click('#bVolver'); pg.wait_for_timeout(400); assert pg.evaluate("()=>__APP.dia") == '05'
    # la ruta: clic en la pestaña lleva a su vista principal
    pg.click('[data-dia="RES"]'); pg.wait_for_timeout(300); pg.click('[data-resv="equidad"]'); pg.wait_for_timeout(400)
    pg.click('#ruta [data-ruta="pest"]'); pg.wait_for_timeout(400); assert pg.evaluate("()=>__APP.resVista") == 'oper'

    # Esc con un diálogo abierto: cierra el diálogo, no navega
    dia_antes = pg.evaluate("()=>__APP.dia")
    pg.evaluate("()=>{ __acciones.dialogo ? __acciones.dialogo('Prueba','<p>x</p>',[{t:'Ok'}]) : document.querySelector('#dlg').showModal(); }"); pg.wait_for_timeout(300)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
    assert pg.evaluate("()=>__APP.dia") == dia_antes and not pg.evaluate("()=>document.querySelector('#dlg').open")
    # Esc escribiendo en un cuadro de texto: no navega
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(400)
    inp = pg.locator('#main input[type="text"], #main input:not([type])').first
    if inp.count():
        inp.focus(); pg.keyboard.press('Escape'); pg.wait_for_timeout(300); assert pg.evaluate("()=>__APP.dia") == 'REG'

    # Auditoría con el mes abierto → Archivo › Cerrar y volver al inicio: deja el inicio (antes se quedaba en Auditoría)
    pg.click('[data-dia="AUD"]'); pg.wait_for_timeout(400)
    pg.click('#bArchivo'); pg.click('[data-acc="cerrar"]'); pg.wait_for_timeout(600)
    assert en_inicio(), 'Cerrar desde la Auditoría deja el inicio'
    # se reabre el mes y Salir desde la Auditoría también va al inicio
    pg.locator('#main [data-abrir], #main tr[data-clave], #main button:has-text("Abrir")').first.click(); pg.wait_for_timeout(800)
    assert pg.evaluate("()=>!!__APP.rec")
    pg.click('[data-dia="AUD"]'); pg.wait_for_timeout(300); pg.click('#bSalir'); pg.wait_for_timeout(600)
    assert en_inicio() and pg.evaluate("()=>__APP.dia") is None
    # al recargar no vuelve a la Auditoría
    pg.reload(); pg.wait_for_timeout(1200); assert pg.evaluate("()=>__APP.dia") != 'AUD'
    print('errores', err); assert not err
    b.close()
print('ok')
