from playwright.sync_api import sync_playwright
import json
LLENAR = """(dias)=>{ const A=__acciones; for (const d of dias){ const v=A.val(d); const pend=v.pendientes.slice().sort((a,b)=>a.ini-b.ini);
  A.cambio(d, dd=>{ const libres=dd.filas.filter(f=>!f.fijo && f.marca!=='ANTERIOR');
    let i=0; const filas=[];
    for (const p of pend){ let f=filas.find(x=>x.fin < p.ini && x.ini + 44 >= p.fin && !x.f.asig.some(a=>a.fid===p.fid));
      if(!f){ const fl=libres[i++]; if(!fl) break; const ini=Math.max(0,p.ini-4); fl.horario=SC.hhmm(ini*15)+' A '+SC.hhmm(Math.min(95,ini+44)*15); f={f:fl,ini,fin:-1}; filas.push(f);} 
      f.f.asig.push({fid:p.fid,k:p.k}); f.fin=p.fin; } }); } }"""
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1500,'height':950}, accept_downloads=True)
    err=[]; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file:///home/claude/sorteo_app/Validador_Sorteos.html'); pg.wait_for_timeout(500)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(500)
    pg.set_input_files('#fManning','/home/claude/sorteo_app/pruebas/datos/manning_clo.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    for i,h in enumerate(['16:30','22:00']):
        pg.click('#bAddPerc'); pg.wait_for_timeout(200)
        sel=f'#tFijos tr[data-f="{i}"] input[data-k="inicio"]'; pg.fill(sel,h); pg.dispatch_event(sel,'change'); pg.wait_for_timeout(200)
    pg.evaluate(LLENAR, [str(d) for d in range(24,32)])
    pg.wait_for_timeout(500)
    print('oct pendientes 25..31', pg.evaluate("()=>['25','26','27','28','29','30','31'].map(d=>__acciones.val(d).pendientes.length)"))
    # exportar octubre (formato original) para probar la fuente Excel
    pg.click('#bExportar')
    with pg.expect_download(timeout=120000) as dl: pg.click('[data-acc="expMes"]')
    dl.value.save_as('/home/claude/sorteo_app/pruebas/salidas/oct_sorteo.xlsx')
    # cargar noviembre
    pg.set_input_files('#fManning','/home/claude/sorteo_app/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    print('abierto', pg.evaluate("()=>__APP.rec.clave"))
    pg.click('#bArchivo'); pg.click('[data-acc="armar"]'); pg.wait_for_timeout(400)
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/m1_dialogo.png')
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(5000)
    print('semana 1:', sorted(pg.evaluate("()=>Object.keys(__APP.rec.armado.dias)")))
    pg.evaluate("(d)=>({})", None)
    pg.evaluate(LLENAR.replace('(dias)=>','(dias)=>'), ['01','02','03','04','05','06','07'])
    pg.wait_for_timeout(300)
    print('semana 1 corregida, pendientes', pg.evaluate("()=>['01','02','03','04','05','06','07'].map(d=>__acciones.val(d).pendientes.length)"))
    pg.click('#bArchivo'); pg.click('[data-acc="armar"]'); pg.wait_for_timeout(400)
    pg.check('input[name="cuales"][value="vacios"]'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(8000)
    inf=pg.evaluate("()=>__APP.rec.armado")
    print('fuente', inf['fuente'])
    for d in ['01','02','03','04','05','08','10','30']:
        x=inf['dias'][d]; print(d, x['desde'], 'nuevos',x['nuevos'],'ret',x['retirados'],'hora',x['hora'],'noCaben',x['noCaben'][:3])
    print('pendientes nov', pg.evaluate("()=>Object.keys(__APP.rec.vuelos).sort().map(d=>__acciones.val(d).pendientes.length).join(',')"))
    print('dia 01 filas', pg.evaluate("()=>__APP.rec.dias['01'].filas.filter(f=>f.horario).slice(0,6).map(f=>[f.marca,f.horario,f.asig.length])"))
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/m2_resumen.png', full_page=True)
    pg.click('#tCambiosMes tr[data-dia="03"]'); pg.wait_for_timeout(500)
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/m3_dia03.png')
    # deshacer y probar con Excel
    pg.click('[data-dia="RES"]'); pg.wait_for_timeout(300)
    pg.click('#bDeshacerArmado'); pg.wait_for_timeout(200); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(1500)
    print('tras deshacer dias con turnos', pg.evaluate("()=>Object.values(__APP.rec.dias).filter(d=>d.filas.some(f=>f.horario&&!f.fijo&&f.marca!=='ANTERIOR')).length"))
    pg.click('#bArchivo'); pg.click('[data-acc="armar"]'); pg.wait_for_timeout(400)
    pg.check('input[name="fte"][value="xls"]'); pg.set_input_files('#fArmarXls','/home/claude/sorteo_app/pruebas/salidas/oct_sorteo.xlsx')
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(9000)
    inf=pg.evaluate("()=>__APP.rec.armado")
    print('fuente xls', inf['fuente'], '01:', inf['dias']['01']['desde'], 'nuevos', len(inf['dias']['01']['nuevos']), 'noCaben', inf['dias']['01']['noCaben'][:3])
    print('pendientes nov xls', pg.evaluate("()=>Object.keys(__APP.rec.vuelos).sort().map(d=>__acciones.val(d).pendientes.length).join(',')"))
    print('errores', err); b.close()
