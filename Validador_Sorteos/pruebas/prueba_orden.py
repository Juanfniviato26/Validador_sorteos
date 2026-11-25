from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1500,'height':1100})
    err=[]; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file:///home/claude/sorteo_app/Validador_Sorteos.html'); pg.wait_for_timeout(500)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(500)
    pg.set_input_files('#fManning','/home/claude/sorteo_app/pruebas/datos/manning_clo.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    cfgs=[('PERC','16:30',None),('PERC','22:00',None),('CARGA','02:00','10:00'),('CARGA','10:00','15:00'),('CARGA','09:00','17:00'),('CARGA','14:00','18:00')]
    for i,(t,a,z) in enumerate(cfgs):
        pg.click('#bAddPerc' if t=='PERC' else '#bAddCarga'); pg.wait_for_timeout(200)
        sel=f'#tFijos tr[data-f="{i}"] input[data-k="inicio"]'; pg.fill(sel,a); pg.dispatch_event(sel,'change'); pg.wait_for_timeout(200)
        if z: sel=f'#tFijos tr[data-f="{i}"] input[data-k="fin"]'; pg.fill(sel,z); pg.dispatch_event(sel,'change'); pg.wait_for_timeout(200)
    resumen=lambda d: pg.evaluate(f"()=>__APP.rec.dias['{d}'].filas.map((f,i)=>(f.marca==='ANTERIOR'?'A ':'')+(f.fijo?f.fijo.tipo+' ':'')+(f.horario||'·'))")
    for d in ['01','02']:
        r=resumen(d); print(d, len(r), r[:4], '...', r[-6:])
    pg.click('[data-dia="02"]'); pg.wait_for_timeout(400)
    el=pg.locator('.fila input[data-campo="horario"]:not([disabled])').first; el.fill('05:00 A 13:00'); el.press('Enter'); pg.wait_for_timeout(300)
    pg.click('#bMasFilas'); pg.wait_for_timeout(300)
    r=resumen('02'); print('02 tras turno y +5 filas', len(r), r[:5], '...', r[-7:])
    print('03 ANTERIOR', [x for x in resumen('03') if x.startswith('A ')])
    pg.click('[data-dia="01"]'); pg.wait_for_timeout(400)
    pg.evaluate("()=>{const t=document.getElementById('tablero');t.scrollTop=9999;t.scrollLeft=0}"); pg.wait_for_timeout(200)
    pg.locator('#tablero').screenshot(path='/home/claude/sorteo_app/pruebas/salidas/o1_dia01.png')
    print('errores', err); b.close()
