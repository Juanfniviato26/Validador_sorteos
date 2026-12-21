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
    assert pg.evaluate(PREP)==[True,True]
    D=pg.evaluate("async()=>{const D=await __acciones.datosOperProg(); return D.filas.map(f=>({n:f.nombre,mo:f.mo,mp:f.mp,sobreO:f.sobreO,eq:f.equidad}))}")
    g={x['n']:x for x in D}
    for x in D: print(x['n'], 'h',round(x['mo']['horas'],1),'t12',x['mo']['t12'],'seg',x['mo']['maxSeg'],'corr',x['mo']['corridos'],'cortos',x['mo']['cortos'],'sobre',x['sobreO'],x['eq'])
    c=g['CASTRO PEÑA LUIS']; assert c['mo']['t12']==8 and c['mo']['max12']==8 and c['mo']['corridos'][0]['dias']==8 and c['sobreO']>=1
    a=g['ARANGO JIMENEZ KAROL']; assert any(k['iso']=='2026-11-21' and k['horas']==7 for k in a['mo']['cortos'])
    assert g['BELTRAN RUIZ ANA']['mo']['aus']==1 and g['BELTRAN RUIZ ANA']['mp']['turnos']==1
    # grilla de Comparar: P/O y colores
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(400); pg.click('[data-capa="comp"][data-capat="prog"]'); pg.wait_for_timeout(1500)
    assert pg.locator('table.prog.prog-cmp').count()==1
    aus=pg.locator('#gridP td.cmp-aus').first; assert 'P: 14:00' in aus.inner_text() and 'O: AUS' in aus.inner_text() and 'Su turno lo hizo' not in aus.get_attribute('title')
    ar=pg.locator('#gridP tbody').first.locator('tr').nth(0).locator('td.op-cambia').first; t=ar.get_attribute('title'); print(t)
    assert 'Clic para ver el turno y los vuelos' in t and 'consecutivo' not in t and '✈ 3 vuelos' in ar.inner_text()
    assert pg.locator('#gridP td.cmp-nuevo').count()>=2 and pg.locator('#gridP td.cmp-turno').count()>=1
    igual=pg.locator('#gridP td.turno:not(.op-cambia)'); print('iguales', igual.count())
    pg.fill('#buscaProgCmp','arango'); pg.wait_for_timeout(200)
    vis=pg.locator('#gridP tbody').first.locator('tr:visible'); assert vis.count()==1 and 'ARANGO' in vis.first.inner_text() and pg.locator('#buscaProgCmpN').inner_text()=='1 de 4'
    pg.fill('#buscaProgCmp','pena luis'); pg.wait_for_timeout(200); assert 'CASTRO' in pg.locator('#gridP tbody').first.locator('tr:visible').first.inner_text()
    pg.fill('#buscaProgCmp',''); pg.wait_for_timeout(200); assert pg.locator('#gridP tbody').first.locator('tr:visible').count()==4
    pg.locator('#gridP td.cmp-aus').first.scroll_into_view_if_needed(); pg.screenshot(path='/tmp/cmp_prog.png')
    # Excel de la comparativa
    with pg.expect_download() as dl: pg.click('#bExcelCmp')
    ruta='/tmp/cmp_oper.xlsx'; dl.value.save_as(ruta)
    import openpyxl; wb=openpyxl.load_workbook(ruta); print(wb.sheetnames)
    for h in ['RESUMEN OPERACIÓN','PERSONAS OPERACIÓN','SOBRE EL TOPE','TURNOS 12 H','DESCANSO CORRIDO','DESCANSO CORTO','EQUIDAD OPERACIÓN','QUÉ PASÓ']: assert h in wb.sheetnames, h
    for r in wb['RESUMEN OPERACIÓN'].iter_rows(values_only=True): print(r)
    assert any(r[0]=='CASTRO PEÑA LUIS' and r[4]==8 for r in wb['DESCANSO CORRIDO'].iter_rows(values_only=True))
    assert list(wb['TURNOS 12 H'].iter_rows(min_row=2,values_only=True))[0][1]=='CASTRO PEÑA LUIS'
    print('errores', err); assert not err
    b.close()
print('ok')
