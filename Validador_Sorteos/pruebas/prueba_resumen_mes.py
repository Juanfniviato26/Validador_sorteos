# Resumen del mes: sub-pestañas (Operación, Días, Personal, Equidad y rotación), tope por semana, turnos de 12 h,
# franjas (madrugada 00–06, mañana 07–11, mediodía 12–15, tarde-noche 16+) y el Excel.
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}, accept_downloads=True); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    # dos personas: una de madrugada todos los días con turnos de 12 h (pasa el tope y no rota), otra rotando
    pg.evaluate("""()=>{
      const R=__APP.reglas; R.personas ||= {}; R.personas['CLO']=[{id:'p1',nombre:'ANA RUIZ',tipos:['AGENTE DE VUELO']},{id:'p2',nombre:'LUIS PEREZ',tipos:['AGENTE DE VUELO']}];
      const c=(__APP.rec.prog={celdas:{p1:{},p2:{}}}).celdas, H=['05:00 A 13:00','09:00 A 17:00','13:00 A 21:00','17:00 A 23:00'];
      for(let d=2; d<=21; d++){ const iso='2026-11-'+String(d).padStart(2,'0'); c.p1[iso]={t:'02:00 A 14:00'}; if(d%7!==1) c.p2[iso]={t:H[d%4]}; }
    }""")
    pg.evaluate("()=>{__APP.reglas.progCfg=Object.assign({},__APP.reglas.progCfg,{porSemana:true})}")  # esta prueba revisa el tope semana por semana
    pg.click('[data-dia="RES"]'); pg.wait_for_timeout(500)
    tabs=pg.evaluate("()=>[...document.querySelectorAll('[data-resv]')].map(b=>b.textContent)"); print(tabs)
    assert tabs==['Operación','Días fuertes y flojos','Personal','Equidad y rotación'] and pg.locator('table.resumen').count()==1
    pg.click('[data-resv="dias"]'); pg.wait_for_timeout(400)
    assert pg.locator('.t-cmp').count()==4
    pg.click('[data-resv="personal"]'); pg.wait_for_timeout(400)
    txt=pg.locator('#main').inner_text(); print(' '.join(txt.split())[:300])
    filas=pg.locator('.t-cmp tbody tr').count(); assert filas==2
    ana=pg.locator('.t-cmp tbody tr').first.inner_text(); print(ana.split('\n')[:3])
    assert 'ANA RUIZ' in ana and 'h sobre el tope' in ana and '20 días seguidos' in ana and '0 de 19' in ana
    pg.click('[data-resv="equidad"]'); pg.wait_for_timeout(400)
    assert 'No rotó' in pg.locator('#main').inner_text()
    with pg.expect_download() as dl: pg.click('#bExcelRes')
    print(dl.value.suggested_filename); assert dl.value.suggested_filename.startswith('RESUMEN_MES_CLO')
    ruta='/tmp/resumen_mes.xlsx'; dl.value.save_as(ruta)
    import openpyxl; ws=openpyxl.load_workbook(ruta)['PERSONAL']
    r1=ws['A1'].value; print(r1); assert 'personas pasan el tope' in r1 and 'descansos entre turnos cortos' in r1
    cab=[c.value for c in ws[2]]; print(cab); assert cab[3]=='SOBRE EL TOPE (H)' and cab[5].startswith('DESCANSOS ENTRE TURNOS CORTOS')
    fil=[[c.value for c in r] for r in ws.iter_rows(min_row=3)]; print(fil[0])
    assert fil[0][0]=='ANA RUIZ' and str(fil[0][3]).startswith('+') and fil[0][5]=='0 de 19' and fil[0][8]==1 and 'sobre el tope' in fil[0][14]
    M=pg.evaluate("""()=>__acciones.metricasProg({'2026-11-03':'22:00 A 06:00','2026-11-04':'D','2026-11-05':'05:00 A 13:00','2026-11-06':'14:00 A 22:00','2026-11-07':'05:00 A 13:00','2026-11-08':'D','2026-11-09':'10:00 A 18:00'}, ['2026-11-03','2026-11-04','2026-11-05','2026-11-06','2026-11-07','2026-11-08','2026-11-09'])""")
    print('metricas', M['entre'], M['cortos'], M['dTot'], M['dCortos'])
    assert M['dTot']==2 and len(M['dCortos'])==1 and M['dCortos'][0]['horas']==23 and M['entre']==2 and len(M['cortos'])==1 and M['cortos'][0]['horas']==7
    print('errores', err); assert not err
    b.close()
print('ok')
