# Comparar proyección contra operación: por vuelo (de menos, fuera del manning), pestaña Comparar del día y de
# la programación (horas por semana contra el tope) y el Excel del mes.
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PREP=open(os.path.join(APP,'pruebas','prueba_escaner.py')).read().split('PREP = """')[1].split('"""')[0]
# además: en la copia se borra un vuelo completo de la fila 2 (queda una posición de menos)
PREP=PREP.replace("ws.getRow(4).getCell(hc+1+40).value='XYZ';","ws.getRow(4).getCell(hc+1+40).value='XYZ';\n  { const row=ws.getRow(5); let quit=null; for(let s=0;s<96;s++){ const v=row.getCell(hc+1+s).value; if(v&&/\\d{3}/.test(String(v))){ if(quit===null) quit=String(v); if(String(v)===quit) row.getCell(hc+1+s).value=null; } } window.__quit=quit; }")
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}, accept_downloads=True); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(500)
    pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
    pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000)
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    pg.evaluate("()=>{__APP.reglas.progCfg=Object.assign({},__APP.reglas.progCfg,{porSemana:true})}")  # esta prueba revisa el tope semana por semana
    pg.evaluate(PREP)
    pg.evaluate("async()=>{await __acciones.leerCopia('sorteo',true,true); await __acciones.leerCopia('prog',true,true)}")
    R=pg.evaluate("()=>{const R=__acciones.compararDia('05');return {menos:R.vuelos.filter(x=>x.res==='menos').map(x=>x.v.codigo+' '+x.det), fuera:R.fuera.map(x=>x.num), igual:R.vuelos.filter(x=>x.igual).length, n:R.vuelos.length}}"); print(R, pg.evaluate("()=>window.__quit"))
    assert R['menos'] and 5477 in R['fuera'] and R['igual'] < R['n']
    pg.click('[data-capa="comp"]'); pg.wait_for_timeout(500)
    assert pg.locator('.t-cmp tbody tr').count() >= 2 and pg.locator('.cmp-chip.malo').count() >= 1
    with pg.expect_download() as dl: pg.click('#bExcelCmp')
    print('excel', dl.value.suggested_filename); assert dl.value.suggested_filename.startswith('COMPARACION_PROY_OPER_')
    # el cierre del mes suma la hoja de proyección contra operación
    pg.click('[data-dia="RES"]'); pg.wait_for_timeout(400)
    with pg.expect_download() as dl2: pg.click('#bCierre')
    import openpyxl; import shutil; shutil.copy(dl2.value.path(),'/tmp/cierre_cmp.xlsx'); wbx=openpyxl.load_workbook('/tmp/cierre_cmp.xlsx'); print(wbx.sheetnames); assert 'Proyección vs operación' in wbx.sheetnames
    P=pg.evaluate("()=>{const R=__acciones.compararProg();return R.filas.map(f=>[f.nombre, f.semanas.map(s=>[s.ini,s.ho,s.tope])])}"); print(P)
    sem=[s for s in P[0][1] if s[0]=='2026-11-02'][0]; assert abs(sem[1]-11)<0.01 and sem[2]==42
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(400); pg.click('[data-capa="comp"][data-capat="prog"]'); pg.wait_for_timeout(500)
    assert pg.locator('#gridP table.prog td.novedad').count()==2 and pg.locator('.t-cmp').count()==0 and pg.locator('#bExcelCmp').count()==1
    print('errores', err); assert not err
    b.close()
print('ok')
