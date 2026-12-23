# Orden de las personas por mes (capítulo 14): al importar la programación, el mes queda en el orden del archivo,
# aunque las personas ya existieran; la lista de la base (y los demás meses) no cambia.
import os, datetime, openpyxl
from playwright.sync_api import sync_playwright
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def libro(ruta, nombres):
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'PROGRAMACION'
    cab = ['CODIGO', 'CEDULA', 'APELLIDOS Y NOMBRE', 'GRUPO']
    for i, h in enumerate(cab, 1): ws.cell(2, i, h)
    for k in range(3):
        ws.cell(1, 5 + k, datetime.datetime(2026, 11, 3 + k))
    for r, (n, ced) in enumerate(nombres, 3):
        ws.cell(r, 1, 'C' + ced); ws.cell(r, 2, ced); ws.cell(r, 3, n); ws.cell(r, 4, 'AGENTE VUELO')
        ws.cell(r, 5, '06:00 A 14:00'); ws.cell(r, 6, 'D'); ws.cell(r, 7, '14:00 A 22:00')
    wb.save(ruta)
A = [('ANA PRUEBA ORDEN', '101'), ('LUIS PRUEBA ORDEN', '102'), ('EVA PRUEBA ORDEN', '103')]
B = [A[2], A[0], A[1]]
libro('/tmp/orden_a.xlsx', A); libro('/tmp/orden_b.xlsx', B)
C = [A[1], A[2], A[0]]
wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'PERSONAL'
for i, h in enumerate(['BASE', 'CODIGO', 'CEDULA', 'APELLIDOS Y NOMBRE', 'GRUPO'], 1): ws.cell(1, i, h)
for r, (n, ced) in enumerate(C, 2): [ws.cell(r, i, v) for i, v in enumerate(['CLO', 'C' + ced, ced, n, 'AGENTE VUELO'], 1)]
wb.save('/tmp/orden_personal.xlsx')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900}); err = []
    pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + APP + '/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP + '/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(500)
    def importar(ruta):
        pg.set_input_files('#fProg', ruta); pg.wait_for_timeout(800); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(1200)
        if pg.evaluate("()=>document.querySelector('#dlg').open"): pg.click('#dlgPie button.prim'); pg.wait_for_timeout(400)
    orden_pantalla = lambda: [n for n in pg.evaluate("()=>__acciones.activas().map(p=>p.nombre)") if 'PRUEBA ORDEN' in n]
    importar('/tmp/orden_a.xlsx'); print('A', orden_pantalla())
    assert orden_pantalla() == [n for n, _ in A]
    importar('/tmp/orden_b.xlsx'); print('B', orden_pantalla())
    assert orden_pantalla() == [n for n, _ in B], 'el mes toma el orden del último archivo'
    filas = [t for t in pg.locator('#gridP tbody:first-of-type tr').all_inner_texts() if 'PRUEBA ORDEN' in t]
    assert [next(n for n, _ in A if n in t) for t in filas] == [n for n, _ in B], 'la pantalla en el orden del archivo'
    base = [p for p in pg.evaluate("()=>Object.values(__APP.reglas.personas)[0].map(p=>p.nombre)") if 'PRUEBA ORDEN' in p]
    assert base == [n for n, _ in A], 'la lista de la base no cambia (los otros meses conservan su orden)'
    assert len([1 for x in pg.evaluate("()=>Object.values(__APP.reglas.personas)[0].map(p=>p.nombre)") if 'PRUEBA ORDEN' in x]) == 3, 'no se duplican'
    # Personal de todas las bases: el mes abierto toma el orden de esa hoja
    pg.set_input_files('#fPersonal', '/tmp/orden_personal.xlsx'); pg.wait_for_timeout(800); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(1000)
    print('C', orden_pantalla()); assert orden_pantalla() == [n for n, _ in C], 'el mes toma el orden de la hoja de personal'
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(500)
    assert orden_pantalla() == [n for n, _ in B], 'deshacer devuelve el orden anterior del mes'
    print('errores', err); assert not err
    b.close()
print('ok')
