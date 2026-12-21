# Cruce sorteo–programación y ventana de detalle (capítulo 39).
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
PREP = prep('cruce')   # escenario común: pruebas/escenario_copias.py
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    for d in ['05','06']:
        pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(500)
        pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
        pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000)
        pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    assert pg.evaluate(PREP)==[True,True]
    pg.evaluate("async()=>{await __acciones.parejas('sorteo'); await __acciones.parejas('prog');}")
    C=pg.evaluate("()=>{const C=__acciones.cruceDia('05'); return {n:C.n, sin:C.sinFila, est:Object.values(C.filas)}}"); print(C)
    n=C['n']; assert n['confirmado']==1 and n['distinto']==1 and n['novedad']==1 and n['repetido']==2
    assert any(x['nombre']=='NUEVA PERSONA' for x in C['sin'])
    # vuelo por número y hora: con dos candidatos gana el que cubre la franja
    ok=pg.evaluate("""()=>{ const A=__acciones; const vs=A.vuelosDelDia('05').filter(v=>!v.cancelado); const sl0=v=>{const s=[]; SC.piezas(v).forEach(p=>p.slots.forEach(x=>s.push(x))); return s}; const cv=vs.filter(v=>sl0(v).length); const a=cv[0], b=cv.find(v=>!sl0(v).some(x=>sl0(a).includes(x)));
       const sl=v=>{const s=[]; SC.piezas(v).forEach(p=>p.slots.forEach(x=>s.push(x))); return s};
       const sb=sl(b).find(x=>!sl(a).includes(x)), sa=sl(a).find(x=>!sl(b).includes(x)); return [A.elegirVuelo([a,b], sb)===b, A.elegirVuelo([a,b], sa)===a, A.elegirVuelo([b], 0)===b]; }""")
    print('elegirVuelo', ok); assert all(ok)
    # burbuja de la operación del día con los avisos del cruce
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(300); pg.click('[data-capa="oper"]'); pg.wait_for_timeout(600)
    pg.click('#bOpNov'); pg.wait_for_timeout(400)
    t=pg.locator('#panelOper').inner_text(); assert 'Cruce con la programación' in t and 'NUEVA PERSONA' in t and 'aparece 2 veces' in t
    # recibo
    pg.locator('.op-ctl').first.click(); pg.wait_for_timeout(400)
    assert 'Cruce sorteo–programación: 1 de' in pg.locator('#dlg').inner_text(); pg.click('#dlgPie button'); pg.wait_for_timeout(300)
    # ventana de detalle en Comparar de la programación
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(400); pg.click('[data-capa="comp"][data-capat="prog"]'); pg.wait_for_timeout(1500)
    celda=pg.locator('#gridP tbody').first.locator('tr').nth(0).locator('td.op-cambia').first
    tit=celda.get_attribute('title'); print(tit); assert 'consecutivo' not in tit.lower() and 'Clic para ver' in tit
    celda.click(); pg.wait_for_timeout(500)
    dl=pg.locator('#dlg').inner_text(); print(dl)
    assert 'Proyección' in dl and 'Operación' in dl and 'Vuelos que está cubriendo' in dl and 'Revisar' in dl and 'CM-322' in dl and '+ nuevo' in dl
    pg.screenshot(path='/tmp/detalle.png')
    pg.click('#dlgPie button:has-text("Ver en el sorteo del día")'); pg.wait_for_timeout(800)
    assert pg.evaluate("()=>__APP.dia")=='05' and pg.locator('[data-capa="oper"].act').count()==1 and pg.locator('#tablero .fila.destello').count()==1
    # cierre: horarios de la proyección contra los de la operación
    pg.click('[data-dia="RES"]'); pg.wait_for_timeout(500)
    with pg.expect_download() as dl: pg.click('#bCierre')
    ruta='/tmp/cierre_cruce.xlsx'; dl.value.save_as(ruta)
    import openpyxl; wb=openpyxl.load_workbook(ruta); print(wb.sheetnames); assert 'PROY. VS OPER. (TURNOS)' in wb.sheetnames and 'TURNOS DEL PLAN' in wb.sheetnames
    T=[r for r in wb['PROY. VS OPER. (TURNOS)'].iter_rows(min_row=2, values_only=True) if r[1]]
    for r in T: print(r)
    assert any(r[0]=='Martes' and r[1]=='Solo en la operación' and r[2]=='05:00 A 17:00' and r[7]=='Agregar al plan' and 'personas extra' in r[6] for r in T)
    assert any(r[1]=='Solo en la operación' and r[7]=='Vigilar' for r in T)
    print('errores', err); assert not err
    b.close()
print('ok')
