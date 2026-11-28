from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1440,'height':900}); pg=ctx.new_page()
    err=[]; pg.on('pageerror', lambda e: err.append(str(e)))
    U='file:///home/claude/sorteo_app/Validador_Sorteos.html'
    pg.goto(U); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(800)
    print('1 inicio vacío:', pg.locator('#main h2').first.inner_text())
    pg.set_input_files('#fManning','/home/claude/sorteo_app/pruebas/datos/manning_clo.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(300)
    el=pg.locator('.fila[data-r="0"] input[data-campo="horario"]'); el.fill('05:00 A 13:00'); el.press('Enter')
    pg.wait_for_timeout(100)   # se recarga antes de los 700 ms del guardado
    pg.reload(); pg.wait_for_timeout(2500)
    print('2 tras recargar:', pg.evaluate("()=>__APP.rec&&__APP.rec.clave"), 'día', pg.evaluate("()=>__APP.dia"), 'horario', pg.evaluate("()=>__APP.rec.dias['05'].filas[0].horario"))
    # cerrar la pestaña y abrir una nueva (mismo navegador)
    pg.close(); pg=ctx.new_page(); pg.on('pageerror', lambda e: err.append(str(e))); pg.goto(U); pg.wait_for_timeout(2500)
    print('3 nueva pestaña:', pg.evaluate("()=>__APP.rec&&__APP.rec.clave"), pg.evaluate("()=>__APP.dia"))
    # subir otra base
    pg.click('#bArchivo'); 
    pg.evaluate("()=>{__APP.reglas.grupos={BOG:[]}}")   # esta prueba usa BOG completa (sin grupos)
    pg.set_input_files('#fManning','/home/claude/sorteo_app/pruebas/datos/manning_bog.xlsx'); pg.wait_for_timeout(3500)
    print('4 dialogo?', pg.locator('#dlg[open]').count())
    print('4 abierta', pg.evaluate("()=>__APP.rec.clave"), 'bases', pg.evaluate("()=>__APP.claves"), 'pestañas', pg.locator('.pest-bases button').all_inner_texts())
    pg.click('.pest-bases button:has-text("CLO")'); pg.wait_for_timeout(1500)
    print('5 CLO conserva', pg.evaluate("()=>__APP.rec.dias['05'].filas[0].horario"), 'día', pg.evaluate("()=>__APP.dia"))
    pg.reload(); pg.wait_for_timeout(2500)
    print('6 tras recargar abre', pg.evaluate("()=>__APP.rec.clave"), pg.evaluate("()=>__APP.dia"), pg.locator('.pest-bases button').all_inner_texts())
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/s1.png')
    print('errores', err); b.close()
