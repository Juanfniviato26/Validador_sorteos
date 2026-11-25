from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1500,'height':950}, accept_downloads=True)
    err=[]; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file:///home/claude/sorteo_app/Validador_Sorteos.html'); pg.wait_for_timeout(500)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(500)
    pg.set_input_files('#fManning','/home/claude/sorteo_app/pruebas/datos/manning_clo.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    pg.click('#bAddPerc'); pg.wait_for_timeout(200)
    print('opciones aerolínea', pg.locator('#tFijos tr[data-f="0"] select[data-k="cubre"] option').all_inner_texts())
    pg.select_option('#tFijos tr[data-f="0"] select[data-k="cubre"]','JETSMART'); pg.wait_for_timeout(300)
    print('perc', pg.evaluate("()=>__APP.reglas.fijos.__GENERAL__[0]"))
    sel='#tFijos tr[data-f="0"] input[data-k="inicio"]'; pg.fill(sel,'16:30'); pg.dispatch_event(sel,'change'); pg.wait_for_timeout(300)
    pg.click('#bAddCarga'); pg.wait_for_timeout(300)
    for k,v in [('etiqueta','CGA CM'),('inicio','10:00'),('fin','18:30')]:
        s2=f'#tFijos tr[data-f="1"] input[data-k="{k}"]'; pg.fill(s2,v); pg.dispatch_event(s2,'change'); pg.wait_for_timeout(250)
    pg.click('#bAddCarga'); pg.wait_for_timeout(300)
    for k,v in [('etiqueta','CGA CM'),('inicio','02:00'),('fin','10:00')]:
        s2=f'#tFijos tr[data-f="2"] input[data-k="{k}"]'; pg.fill(s2,v); pg.dispatch_event(s2,'change'); pg.wait_for_timeout(250)
    pg.locator('#tFijos').screenshot(path='/home/claude/sorteo_app/pruebas/salidas/k1_config.png')
    pg.click('[data-dia="02"]'); pg.wait_for_timeout(400)
    fil=lambda: pg.evaluate("()=>__APP.rec.dias['02'].filas.filter(f=>f.horario).map(f=>(f.marca==='ANTERIOR'?'A ':'')+(f.fijo?f.fijo.tipo+(f.fijo.horarioDia?'*':'')+' ':'')+f.horario)")
    print('antes', fil())
    # cambiar la carga de 10:00 a 05:30 A 13:30 solo este día
    r=pg.evaluate("()=>__APP.rec.dias['02'].filas.findIndex(f=>f.fijo&&f.fijo.tipo==='CARGA'&&f.horario.startsWith('10:00'))")
    el=pg.locator(f'.fila[data-r="{r}"] input[data-campo="horario"]'); el.fill('05:30 A 13:30'); el.press('Enter'); pg.wait_for_timeout(400)
    print('alargada', fil())
    # meter un vuelo de COPA a la carga y un JETSMART a la percnota (ANTERIOR desde el 1)
    res=pg.evaluate("""()=>{const d='02';const v=__acciones.val(d);const filas=__APP.rec.dias[d].filas;
      const rc=filas.findIndex(f=>f.fijo&&f.fijo.tipo==='CARGA'&&f.fijo.horarioDia);
      const h=SC.leerHorario(filas[rc].horario,false,__APP.rec.cfg);
      const p=v.pendientes.find(p=>p.slots.every(s=>SC.enTurno(h,s)));
      const fl=__APP.rec.vuelos[d].find(x=>x.id===p.fid);
      __acciones.cambio(d,dd=>dd.filas[rc].asig.push({fid:p.fid,k:p.k}));
      const v2=__acciones.val(d); return {vuelo:fl.codigo, proyecto:fl.proyecto, estado:v2.infoV[p.fid].estado, alertas:v2.alertasFila};}""")
    print('carga con vuelo', res)
    print('contadores', pg.evaluate("()=>{const c=__acciones.val('02').cont;return [c.turnosVuelo,c.turnosCarga,c.turnosPerc]}"))
    # quitar la carga de 02:00 este día
    pg.click('[data-dia="03"]'); pg.wait_for_timeout(200); pg.click('[data-dia="02"]'); pg.wait_for_timeout(300)
    r=pg.evaluate("()=>__APP.rec.dias['02'].filas.findIndex(f=>f.fijo&&f.fijo.tipo==='CARGA'&&f.horario.startsWith('02:00'))")
    pg.click(f'.fila[data-r="{r}"] button.quitar'); pg.wait_for_timeout(400)
    print('quitada', fil(), pg.evaluate("()=>__APP.rec.dias['02'].fijosQuitados"))
    # reaplicar fijos (simula reabrir) y verificar que se mantiene
    pg.evaluate("()=>{__acciones.aplicarFijos();}"); pg.wait_for_timeout(200)
    print('tras regenerar', fil())
    print('día 09 (otro miércoles?) sin cambios', pg.evaluate("()=>__APP.rec.dias['09'].filas.filter(f=>f.fijo&&f.fijo.tipo==='CARGA').map(f=>f.horario)"))
    pg.evaluate("()=>{const t=document.getElementById('tablero');t.scrollIntoView();t.scrollLeft=0;t.scrollTop=9999}"); pg.wait_for_timeout(200)
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/k2_dia.png')
    pg.click('#bRestCarga'); pg.wait_for_timeout(400)
    print('restaurada', fil())
    pg.click('[data-dia="RES"]'); pg.wait_for_timeout(400)
    print(pg.locator('table.resumen thead').last.inner_text().replace('\n',' | ')[:250])
    print('errores', err); b.close()
