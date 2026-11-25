# Listado maestro de personal con columna BASE: reparto por base, traslado, baja opcional, descarga y recarga.
import openpyxl, os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); SAL = os.path.join(AQUI, 'salidas'); DAT = os.path.join(AQUI, 'datos')
def libro(nombre, filas, titulo_fila=3):
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Listado'
    ws['A1'] = 'LISTADO DE PERSONAL SECURITAS'          # títulos que no están en la fila 1
    ws.append([]); 
    ws.append(['CÓDIGO', 'CEDULA', 'NOMBRE', 'Base', 'GRUPO', 'HABILITACIONES', 'TIPO DE CONTRATO'])
    for f in filas: ws.append(f)
    p = os.path.join(SAL, nombre); wb.save(p); return p
v1 = libro('personal_v1.xlsx', [
    ['1', '100', 'PEREZ ANA', 'CLO', 'AGENTE DE VUELO', 'CM, AV', 'FIJO'],
    ['2', '200', 'GOMEZ LUIS', 'clo - Cali', 'GRUPO PERNOCTA', 'CM', 'FIJO'],
    ['3', '300', 'RUIZ MARTA', 'BOG', 'CARGA', '', 'PART TIME'],
    ['4', '400', 'DIAZ JUAN', 'BOG', 'SUPERVISORES', 'JA CM W2F P5', 'FIJO'],
    ['5', '500', 'SIN BASE PEDRO', '', 'CARGA', '', ''],
])
v2 = libro('personal_v2.xlsx', [                        # Luis pasa a BOG; Ana deja de estar
    ['2', '200', 'GOMEZ LUIS', 'BOG', 'GRUPO PERNOCTA', 'CM', 'FIJO'],
    ['3', '300', 'RUIZ MARTA', 'BOG', 'CARGA PART TIME', '', 'PART TIME'],
    ['4', '400', 'DIAZ JUAN', 'BOG', 'SUPERVISORES', 'JA CM W2F P5', 'FIJO'],
    ['6', '600', 'LOPEZ EVA', 'CLO', 'AGENTE DE VUELO', 'AV', 'FIJO'],
])
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(800)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(3000)
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(400)
    per = "(b)=>__prog.personas(b).filter(p=>!p.baja).map(p=>p.nombre+' ['+p.tipos.join('/')+' | '+p.cursos.join('/')+']').join('; ')"
    # 1. primera carga
    pg.click('#bPersonal'); pg.wait_for_timeout(200); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(100)
    pg.set_input_files('#fPersonal', v1); pg.wait_for_timeout(1200)
    print('1 diálogo:', pg.locator('#dlg .tabla-mini').inner_text().replace('\n', ' | '))
    print('  sin base:', pg.locator('#dlg .malo').inner_text() if pg.locator('#dlg .malo').count() else '-')
    pg.screenshot(path=os.path.join(SAL, 'per1_dialogo.png'))
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    print('  CLO:', pg.evaluate(per, 'CLO')); print('  BOG:', pg.evaluate(per, 'BOG'))

    # 2. segunda carga con traslado y baja
    pg.set_input_files('#fPersonal', v2); pg.wait_for_timeout(1200)
    print('2 diálogo:', pg.locator('#dlg .tabla-mini').inner_text().replace('\n', ' | '))
    pg.check('#perBaja'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    print('  CLO:', pg.evaluate(per, 'CLO')); print('  BOG:', pg.evaluate(per, 'BOG'))
    print('  Luis en CLO queda:', pg.evaluate("()=>__prog.personas('CLO').filter(p=>p.nombre==='GOMEZ LUIS').map(p=>(p.baja?'baja':'activa')+' trasladado='+p.trasladado)"))
    print('  mismo id en las dos bases:', pg.evaluate("()=>__prog.personas('CLO').find(p=>p.nombre==='GOMEZ LUIS').id===__prog.personas('BOG').find(p=>p.nombre==='GOMEZ LUIS').id"))
    # 3. deshacer devuelve la primera carga
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(400)
    print('3 tras deshacer CLO:', pg.evaluate(per, 'CLO'))
    pg.keyboard.press('Control+y'); pg.wait_for_timeout(200)
    pg.set_input_files('#fPersonal', v2); pg.wait_for_timeout(1000); pg.check('#perBaja'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    # 4. descargar listado y volver a cargarlo: no debe cambiar nada
    pg.click('#bPersonal'); pg.wait_for_timeout(200)
    with pg.expect_download() as dl: pg.click('#dlgPie button:has-text("Descargar listado")')
    out = os.path.join(SAL, dl.value.suggested_filename); dl.value.save_as(out)
    ws = openpyxl.load_workbook(out).active
    print('4 listado:', [tuple(r) for r in ws.iter_rows(values_only=True)])
    antes = pg.evaluate("()=>JSON.stringify(__APP.reglas.personas)")
    pg.set_input_files('#fPersonal', out); pg.wait_for_timeout(1000)
    print('  re-carga diálogo:', pg.locator('#dlg .tabla-mini').inner_text().replace('\n', ' | '))
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    import json
    norm = lambda s: {b: sorted((x['nombre'], x.get('baja') is None, tuple(x['tipos']), tuple(x['cursos'])) for x in l) for b, l in json.loads(s).items()}
    print('  igual tras recargar:', norm(antes) == norm(pg.evaluate("()=>JSON.stringify(__APP.reglas.personas)")))
    # 5. persiste tras recargar la página
    pg.reload(); pg.wait_for_timeout(2500)
    print('5 tras recargar página BOG:', pg.evaluate(per, 'BOG'))
    print('errores', err)
    b.close()
