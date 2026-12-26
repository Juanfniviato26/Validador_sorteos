from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':950}, accept_downloads=True)
    err=[]; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file:///home/claude/sorteo_app/Validador_Sorteos.html'); pg.wait_for_timeout(500)
    pg.set_input_files('#fManning','/home/claude/sorteo_app/pruebas/datos/manning_clo.xlsx'); pg.wait_for_timeout(3000)
    print('resumen día 1:', pg.locator('tbody tr[data-dia="01"] td').all_inner_texts()[:3])
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(500)
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/7_reglas.png', full_page=True)
    def need247(): return pg.evaluate("()=>{const v=__APP.rec.vuelos['01'].find(x=>x.num===247);return v.need.filter(Boolean).length+' franjas · '+v.regla}")
    print('COPA 247 antes:', need247())
    # cambiar COPA CLO a 195-0:4
    row=pg.locator('#tReglas tr', has=pg.locator('input[data-k="proyecto"][value="COPA"]')).first
    t=row.locator('input[data-k="tramos"]'); t.fill('195-0:4'); t.press('Enter'); pg.wait_for_timeout(500)
    print('COPA 247 después:', need247())
    # desactivar exclusión LATAM
    pg.locator('#tExcl tr').first.locator('input[data-k="activa"]').uncheck(); pg.wait_for_timeout(600)
    print('LATAM tras desactivar:', pg.locator('.panel table tbody tr').first.inner_text())
    pg.locator('#tExcl tr').first.locator('input[data-k="activa"]').check(); pg.wait_for_timeout(600)
    pg.click('[data-dia="01"]'); pg.wait_for_timeout(400)
    print('cabecera día:', pg.locator('[data-paso="1"]>summary').inner_text())
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/8_dia_reglas.png')
    # persistencia de reglas al recargar
    pg.reload(); pg.wait_for_timeout(2300)   # al recargar abre sola la última proyección
    print('tras recargar COPA:', need247())
    print('errores', err)
    b.close()
