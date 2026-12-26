# Tránsitos: el último archivo de JetSMART es el oficial (reemplaza toda la tabla), los tránsitos ya aplicados que
# cambian solo se avisan (pestaña Tránsitos y Resumen del día) y cada columna tiene su filtro como el de Excel.
import os, datetime as dt
from openpyxl import Workbook
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')

def archivo(nombre, filas):
    wb = Workbook(); w = wb.active; w.append(['DATE', 'Route', 'FLT', 'REG', 'DEP', 'ARR', 'STD', 'STA', 'PAX'])
    for f in filas: w.append(f)
    ruta = os.path.join(SAL, nombre); wb.save(ruta); return ruta

d5, d6 = dt.datetime(2026, 10, 5), dt.datetime(2026, 10, 6)
# CC-T1 llega a CLO 09:00 y sale con el 5301 a las 11:00 (2:00 en tierra); CC-T2 y CC-T3 dan más filas para filtrar
A = archivo('tr_A.xlsx', [[d5, 1, 9100, 'CC-T1', 'BOG', 'CLO', dt.time(8, 0), dt.time(9, 0), 1], [d5, 1, 5301, 'CC-T1', 'CLO', 'BOG', dt.time(11, 0), dt.time(12, 0), 1],
                          [d5, 1, 9200, 'CC-T2', 'MDE', 'BOG', dt.time(6, 0), dt.time(7, 0), 1], [d5, 1, 9201, 'CC-T2', 'BOG', 'MDE', dt.time(9, 0), dt.time(10, 0), 1],
                          [d6, 1, 9300, 'CC-T3', 'BOG', 'CLO', dt.time(6, 0), dt.time(7, 0), 1], [d6, 1, 9301, 'CC-T3', 'CLO', 'BOG', dt.time(9, 0), dt.time(10, 0), 1]])
# el archivo nuevo: el avión del 5301 ahora llega a las 10:00 (1:00 en tierra) y ya no viene CC-T2 ni CC-T3
B = archivo('tr_B.xlsx', [[d5, 1, 9100, 'CC-T1', 'BOG', 'CLO', dt.time(9, 0), dt.time(10, 0), 1], [d5, 1, 5301, 'CC-T1', 'CLO', 'BOG', dt.time(11, 0), dt.time(12, 0), 1]])

with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1500, 'height': 950})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    filas = lambda: pg.locator('.t-xls tbody tr').count()
    pg.click('[data-dia="NOV"]'); pg.wait_for_timeout(300)
    pg.click('[data-nov="JS_DIA"]'); pg.set_input_files('#fNov', A); pg.wait_for_timeout(1200)
    pg.click('[data-dia="TRA"]'); pg.wait_for_timeout(500)
    print('1 archivo A:', filas(), 'filas'); assert filas() == 6
    # filtro de columna DEPARTURESTATION (índice 7): dejar solo CLO
    pg.click('[data-fx="7"]'); pg.wait_for_timeout(200)
    if os.environ.get('CAPTURA'): pg.screenshot(path=os.path.join(SAL, 'tr_filtro.png'))
    vals = pg.locator('#fxPop .fx-lista label span').all_inner_texts(); print('2 valores DEPARTURESTATION:', vals); assert vals == ['BOG', 'CLO', 'MDE']
    pg.click('#fxTodo'); pg.locator('#fxPop .fx-lista label', has_text='CLO').locator('input').check(); pg.click('#fxOk'); pg.wait_for_timeout(400)
    ciu = set(pg.locator('.t-xls tbody td:nth-child(8)').all_inner_texts()); print('  filtrado:', filas(), ciu); assert ciu == {'CLO'} and filas() == 2
    assert 'act' in pg.locator('[data-fx="7"]').get_attribute('class')
    # el filtro de otra columna solo ofrece los valores que deja el primero (como Excel)
    pg.click('[data-fx="5"]'); pg.wait_for_timeout(200)
    v2 = pg.locator('#fxPop .fx-lista label span').all_inner_texts(); print('  FLIGHTNUMBER con CLO:', v2); assert sorted(v2) == ['5301', '9301']
    pg.fill('#fxBus', '53'); pg.wait_for_timeout(100); pg.click('#fxOk'); pg.wait_for_timeout(400)
    print('  buscar 53 y aceptar:', filas()); assert filas() == 1
    pg.click('#trSinCol'); pg.wait_for_timeout(400); print('  quitar filtros de columna:', filas()); assert filas() == 6
    # Escape cierra sin cambiar
    pg.click('[data-fx="10"]'); pg.wait_for_timeout(200); pg.keyboard.press('Escape'); pg.wait_for_timeout(200); assert pg.locator('#fxPop').count() == 0
    # aplicar el tránsito del 5301 (2:00 en tierra)
    fila = pg.locator('.t-xls tbody tr', has_text='5301'); fila.locator('[data-tra]').click(); pg.wait_for_timeout(500)
    ap = V("()=>Object.entries(__APP.rec.transitos)"); print('3 aplicado:', ap); assert len(ap) == 1 and ap[0][1]['min'] == 120
    # archivo B: reemplaza toda la tabla
    pg.click('[data-dia="NOV"]'); pg.wait_for_timeout(300)
    pg.click('[data-nov="JS_DIA"]'); pg.set_input_files('#fNov', B); pg.wait_for_timeout(1200)
    pg.click('[data-dia="TRA"]'); pg.wait_for_timeout(500)
    sub = pg.locator('.cab-dia .sub').first.inner_text(); print('4 archivo B:', filas(), 'filas |', sub); assert filas() == 2 and 'tr_B.xlsx' in sub and 'tr_A.xlsx' not in sub
    if os.environ.get('CAPTURA'): pg.screenshot(path=os.path.join(SAL, 'tr_aviso.png'))
    aviso = pg.locator('.aviso-tr').inner_text(); print('  aviso:', aviso.replace('\n', ' | ')); assert '2:00' in aviso and '1:00' in aviso
    assert V("()=>Object.values(__APP.rec.transitos)[0].min") == 120          # el sorteo no se tocó
    # el aviso también sale en el Resumen del día 5
    pg.locator('.aviso-tr [data-avd]').first.click(); pg.wait_for_timeout(500)
    assert V("()=>__APP.dia") == '05'
    pg.click('#bResumenDia'); pg.wait_for_timeout(300)
    res = pg.locator('#panelResumen').inner_text(); assert ('El tránsito cambió' in res or 'Ya no es tránsito' in res) and '5301' in res
    print('5 resumen del día: ok')
    # quitarlo y volver a aplicarlo con el dato nuevo: desaparece el aviso
    pg.click('[data-dia="TRA"]'); pg.wait_for_timeout(500)
    pg.locator('.t-xls tbody tr', has_text='5301').locator('[data-trq]').click(); pg.wait_for_timeout(400)
    pg.locator('.t-xls tbody tr', has_text='5301').locator('[data-tra]').click(); pg.wait_for_timeout(400)
    print('6 reaplicado:', V("()=>Object.values(__APP.rec.transitos)[0].min"), '| avisos:', pg.locator('.aviso-tr').count()); assert pg.locator('.aviso-tr').count() == 0
    # si el archivo oficial ya no trae el tránsito, avisa que ya no está
    C = archivo('tr_C.xlsx', [[d6, 1, 9300, 'CC-T3', 'BOG', 'CLO', dt.time(6, 0), dt.time(7, 0), 1], [d6, 1, 9301, 'CC-T3', 'CLO', 'BOG', dt.time(9, 0), dt.time(10, 0), 1]])
    pg.click('[data-dia="NOV"]'); pg.wait_for_timeout(300)
    pg.click('[data-nov="JS_DIA"]'); pg.set_input_files('#fNov', C); pg.wait_for_timeout(1200)
    pg.click('[data-dia="TRA"]'); pg.wait_for_timeout(500)
    aviso = pg.locator('.aviso-tr').inner_text(); print('7 ya no viene:', aviso.replace('\n', ' | ')); assert 'ya no lo trae' in aviso
    # al recargar, la tabla y el aviso siguen
    pg.reload(); pg.wait_for_timeout(2500)
    pg.click('[data-dia="TRA"]'); pg.wait_for_timeout(600)
    print('8 tras recargar:', filas(), pg.locator('.aviso-tr').count()); assert filas() == 2 and pg.locator('.aviso-tr').count() == 1
    print('errores', err); assert not err
    b.close()
print('ok')
