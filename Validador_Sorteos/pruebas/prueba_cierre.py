# Análisis de cierre del mes: Excel con Resumen, Por día de la semana y Detalle; un turno sin vuelos sale Opcional,
# los turnos cuyos vuelos no caben en otro turno salen Obligatorio con el vuelo y la hora en el motivo.
import os
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 950})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    for d in ['05', '12']:
        V(f"async()=>__acciones.ubicarVuelosDia('{d}',8)")
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(500)
    pg.fill('#tdNuevoH', '12:00 A 18:00'); pg.click('#tdAgregar'); pg.wait_for_timeout(500)
    pg.click('[data-dia="RES"]'); pg.wait_for_timeout(500)
    with pg.expect_download() as dl: pg.click('#bCierre')
    ruta = os.path.join(SAL, 'cierre.xlsx'); dl.value.save_as(ruta)
    wb = load_workbook(ruta); print('1 hojas:', wb.sheetnames); assert wb.sheetnames == ['Resumen', 'Por día de la semana', 'Detalle']
    det = list(wb['Detalle'].iter_rows(min_row=2, values_only=True))
    n05 = V("()=>__APP.rec.dias['05'].filas.filter(f=>!f.fijo&&f.marca!=='ANTERIOR'&&f.horario).length"); n12 = V("()=>__APP.rec.dias['12'].filas.filter(f=>!f.fijo&&f.marca!=='ANTERIOR'&&f.horario).length")
    print('2 detalle:', len(det), 'turnos | día 5:', n05, 'día 12:', n12); assert len(det) == n05 + n12
    idle = [r for r in det if r[0] == '05/11/2026' and r[3] == '12:00 A 18:00']; print('  turno sin vuelos:', idle)
    assert idle and idle[0][8] == 'Opcional' and 'No tuvo vuelos' in idle[0][9]
    obl = [r for r in det if r[8] == 'Obligatorio']; print('  obligatorios:', len(obl), '| ejemplo:', obl[0][9]); assert obl and 'queda sin cubrir de' in obl[0][9]
    opc = [r for r in det if r[8] == 'Opcional' and r[7]]
    if opc: print('  opcional con vuelos:', opc[0][3], opc[0][9]); assert 'caben en el tiempo libre' in opc[0][9]
    dow = list(wb['Por día de la semana'].iter_rows(min_row=2, values_only=True)); print('3 por día de la semana:', len(dow), dow[0])
    assert all(r[0] == 'Jueves' for r in dow) and any(r[2] == '2 de 2' for r in dow)
    assert {r[10] for r in dow} <= {'Mantener', 'Revisar', 'Candidato a eliminar'}
    res = [r for r in wb['Resumen'].iter_rows(values_only=True) if r[0]]; print('4 resumen:', res[2:6])
    assert any(r[0] == 'Obligatorios' and r[1] == len(obl) for r in res)
    print('errores', err); assert not err
    b.close()
print('ok')
