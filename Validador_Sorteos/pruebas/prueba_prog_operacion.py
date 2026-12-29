# Programación de la operación (capítulo 38): grilla de Comparar con P/O y Excel con el resumen de la operación.
# Comparar contado (capítulo 37), sobre el mismo escenario de prueba_parejas.
# Parejas celda a celda (mismo motor en sorteo y programación): la proyección se lee con el mismo escáner
# que la copia y cada celda se compara con su pareja por llave (consecutivo/hora · cédula/fecha).
# Una fila insertada en el medio NO corre las de abajo; se detectan exactamente los cambios hechos.
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from escenario_copias import prep
PREP = prep('oper')   # escenario común: pruebas/escenario_copias.py
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1440,'height':900},accept_downloads=True); pg=ctx.new_page(); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    for d in ['05','06']:
        pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(500)
        pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
        pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000)
        pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    pg.evaluate("()=>{__APP.reglas.progCfg=Object.assign({},__APP.reglas.progCfg,{porSemana:true})}")  # esta prueba revisa el tope semana por semana
    assert pg.evaluate(PREP)==[True,True]
    D=pg.evaluate("async()=>{const D=await __acciones.datosOperProg(); return D.filas.map(f=>({n:f.nombre,mo:f.mo,mp:f.mp,sobreO:f.sobreO,eq:f.equidad}))}")
    g={x['n']:x for x in D}
    for x in D: print(x['n'], 'h',round(x['mo']['horas'],1),'t12',x['mo']['t12'],'seg',x['mo']['maxSeg'],'corr',x['mo']['corridos'],'cortos',x['mo']['cortos'],'sobre',x['sobreO'],x['eq'])
    c=g['CASTRO PEÑA LUIS']; assert c['mo']['t12']==8 and c['mo']['max12']==8 and c['mo']['corridos'][0]['dias']==8 and c['sobreO']>=1
    a=g['ACOSTA LINARES KATIA']; assert any(k['iso']=='2026-11-21' and k['horas']==7 for k in a['mo']['cortos'])
    assert g['BELTRAN RUIZ ANA']['mo']['aus']==1 and g['BELTRAN RUIZ ANA']['mp']['turnos']==1
    # grilla de Comparar: P/O y colores
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(400); pg.click('[data-capa="comp"][data-capat="prog"]'); pg.wait_for_timeout(1500)
    assert pg.locator('table.prog.prog-cmp').count()==1
    aus=pg.locator('#gridP td.cmp-aus').first; assert 'P: 14:00' in aus.inner_text() and 'O: AUS' in aus.inner_text() and 'Su turno lo hizo' not in aus.get_attribute('title')
    ar=pg.locator('#gridP tbody').first.locator('tr').nth(0).locator('td.op-cambia').first; t=ar.get_attribute('title'); print(t)
    assert 'Clic para ver el turno y los vuelos' in t and 'consecutivo' not in t and '✈ 3 vuelos' in ar.inner_text()
    assert pg.locator('#gridP td.cmp-nuevo').count()>=2 and pg.locator('#gridP td.cmp-turno').count()>=1
    igual=pg.locator('#gridP td.turno:not(.op-cambia)'); print('iguales', igual.count())
    pg.fill('#buscaProgCmp','acosta'); pg.wait_for_timeout(200)
    vis=pg.locator('#gridP tbody').first.locator('tr:visible'); assert vis.count()==1 and 'ACOSTA' in vis.first.inner_text() and pg.locator('#buscaProgCmpN').inner_text()=='1 de 4'
    pg.fill('#buscaProgCmp','pena luis'); pg.wait_for_timeout(200); assert 'CASTRO' in pg.locator('#gridP tbody').first.locator('tr:visible').first.inner_text()
    pg.fill('#buscaProgCmp',''); pg.wait_for_timeout(200); assert pg.locator('#gridP tbody').first.locator('tr:visible').count()==4
    pg.locator('#gridP td.cmp-aus').first.scroll_into_view_if_needed(); pg.screenshot(path='/tmp/cmp_prog.png')
    # Excel de la comparativa
    with pg.expect_download() as dl: pg.click('#bExcelCmp')
    ruta='/tmp/cmp_oper.xlsx'; dl.value.save_as(ruta)
    import openpyxl; wb=openpyxl.load_workbook(ruta); print(wb.sheetnames)
    assert wb.sheetnames[0]=='COMPARACIÓN PROGRAMACIÓN' and 'RESUMEN OPERACIÓN' in wb.sheetnames, wb.sheetnames
    for h in ['PERSONAS OPERACIÓN','SOBRE EL TOPE','TURNOS 12 H','DESCANSO CORRIDO','DESCANSO CORTO','EQUIDAD OPERACIÓN']: assert h not in wb.sheetnames, h
    ws=wb['COMPARACIÓN PROGRAMACIÓN']
    assert ws.freeze_panes=='E4', ws.freeze_panes
    cab=[c.value for c in ws[3]]; grupos=[c.value for c in ws[2] if c.value]; print(grupos)
    assert grupos==['PERSONA','PROGRAMACIÓN DEL MES (P = proyección · O = operación)','HORAS','TURNOS','DESCANSOS','CAMBIOS DE LA OPERACIÓN','EQUIDAD','LECTURA']
    col=lambda t: next(i for i,v in enumerate(cab) if v and v.startswith(t))
    fila=lambda n: next(r for r in ws.iter_rows(min_row=4) if r[1].value and n in str(r[1].value))
    castro, acosta = fila('CASTRO'), fila('ACOSTA')
    print('castro', [c.value for c in castro[col('Horas proy.'):]])
    assert castro[col('Días seguidos máx.')].value==8 and castro[col('Días seguidos máx.')].fill.fgColor.rgb=='FFF8D7DA'
    assert castro[col('Días seguidos máx.')].comment and 'días seguidos' in castro[col('Días seguidos máx.')].comment.text
    assert castro[col('Turnos de 12 h')].value>=8 and '8 días seguidos' in castro[-1].value
    e=acosta[col('Entre turnos de menos')]; print('acosta descansos', e.value, e.comment.text if e.comment else None)
    assert e.value.startswith('1 de') and e.comment and '7.0 h' in e.comment.text.replace('7 h','7.0 h')
    # la celda cambiada va como en la pantalla: P tachada y O en negrita, con su color
    c5=cab.index(next(v for v in cab if v and v.endswith('5/11')))
    cel=acosta[c5]; print('celda', cel.value)
    assert 'P:' in str(cel.value) and 'O: 14:00' in str(cel.value) and cel.fill.fgColor.rgb=='FFFFF2CC'
    tot=list(ws.iter_rows(min_row=ws.max_row,max_row=ws.max_row,values_only=True))[0]; print('total', tot[1], tot[-1])
    assert tot[1].startswith('TOTAL BASE') and 'rompen reglas' in tot[-1] or 'rompe reglas' in tot[-1]
    for r in wb['RESUMEN OPERACIÓN'].iter_rows(values_only=True): print(r)
    print('errores', err); assert not err
    b.close()
print('ok')
