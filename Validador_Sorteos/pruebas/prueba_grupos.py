# Grupos de aerolíneas: BOG se trabaja en tres proyecciones (COPA y WINGO, JETSMART, otras aerolíneas), cada una con
# sus propios puestos fijos, reglas especiales y personal; los esquemas son de toda la base.
import os, openpyxl
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas'); os.makedirs(SAL, exist_ok=True)
# un manning ya dividido: solo JETSMART
wb = openpyxl.load_workbook(os.path.join(DAT, 'manning_bog.xlsx')); ws = wb.active
for r in range(ws.max_row, 1, -1):
    if ws.cell(r, 3).value != 'JETSMART': ws.delete_rows(r)
SOLO_JA = os.path.join(SAL, 'manning_bog_solo_jetsmart.xlsx'); wb.save(SOLO_JA)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1500, 'height': 950})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    V = lambda js: pg.evaluate(js)
    # 1. manning completo de BOG: ofrece los tres grupos
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_bog.xlsx')); pg.wait_for_timeout(2500)
    ops = pg.locator('#opLista label').all_inner_texts(); print('1 opciones:', [o.split('\n')[0] for o in ops])
    assert len(ops) == 3 and any('COPA y WINGO' in o for o in ops) and any('JETSMART' in o for o in ops) and any('OTRAS' in o for o in ops)
    pg.check('#opTodas'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(3000)
    claves = V("()=>__APP.claves.filter(k=>!k.startsWith('__'))"); print('  proyecciones:', claves)
    assert len(claves) == 3 and all(k.startswith('BOG#') for k in claves)
    # 2. cada grupo tiene solo sus aerolíneas; el total coincide (LATAM y W2F caen en "otras")
    cuenta = {}
    for k in claves:
        ps = V(f"async()=>{{const r=await new Promise(ok=>{{const q=indexedDB.open('validador-sorteos');q.onsuccess=()=>{{const t=q.result.transaction('registros').objectStore('registros').get('{k}');t.onsuccess=()=>ok(t.result)}}}});return [...new Set(Object.values(r.vuelos).flat().map(v=>v.proyecto))].sort().concat([Object.values(r.vuelos).flat().length])}}")
        cuenta[k] = ps; print('2', k, ps)
    assert sum(v[-1] for v in cuenta.values()) == 1097
    assert cuenta['BOG#COPA-WINGO|2026-10'][:-1] == ['COPA', 'WINGO'] and cuenta['BOG#JETSMART|2026-10'][:-1] == ['JETSMART'] and set(cuenta['BOG#OTRAS-AEROLINEAS|2026-10'][:-1]) == {'LATAM', 'W2F'}
    # 3. pestañas con nombre por aerolínea
    pest = pg.locator('.pest-bases button').all_inner_texts(); print('3 pestañas:', pest); assert 'BOG · COPA y WINGO' in pest
    # 4. puestos fijos propios del grupo: una percnota en COPA y WINGO no aparece en JETSMART
    pg.click('.pest-bases button:has-text("COPA y WINGO")'); pg.wait_for_timeout(1500)
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(500)
    print('4 ficha:', pg.locator('.cab-dia h2').inner_text()); assert 'COPA y WINGO' in pg.locator('.cab-dia h2').inner_text()
    pg.click('#bFijPropia'); pg.wait_for_timeout(400)
    pg.click('#bAddPerc'); pg.wait_for_timeout(400)
    pg.fill('#tFijos tr[data-f="0"] [data-k="inicio"]', '18:00'); pg.dispatch_event('#tFijos tr[data-f="0"] [data-k="inicio"]', 'change'); pg.wait_for_timeout(300)
    pg.fill('#tFijos tr[data-f="0"] [data-k="fin"]', '06:00'); pg.dispatch_event('#tFijos tr[data-f="0"] [data-k="fin"]', 'change'); pg.wait_for_timeout(500)
    fA = V("()=>Object.keys(__APP.reglas.fijos).filter(k=>__APP.reglas.fijos[k].length)"); print('  fijos guardados en:', fA)
    assert 'BOG#COPA-WINGO' in fA and V("()=>__APP.reglas.fijos.__GENERAL__.length") == 0
    filasCW = V("()=>__APP.rec.dias['05'].filas.filter(f=>f.fijo).length")
    pg.click('.pest-bases button:has-text("JETSMART")'); pg.wait_for_timeout(1500)
    filasJA = V("()=>__APP.rec.dias['05'] ? __APP.rec.dias['05'].filas.filter(f=>f.fijo).length : 0")
    print('  filas fijas día 5 · COPA y WINGO:', filasCW, '| JETSMART:', filasJA); assert filasCW > 0 and filasJA == 0
    # 5. regla especial del grupo JETSMART: solo cambia sus vuelos
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(500)
    pg.click('#bAddE'); pg.wait_for_timeout(300)
    pg.select_option('#tEsp tr[data-e="0"] [data-ke="proyecto"]', 'JETSMART'); pg.wait_for_timeout(300)
    pg.fill('#tEsp tr[data-e="0"] [data-ke="posiciones"]', '6'); pg.dispatch_event('#tEsp tr[data-e="0"] [data-ke="posiciones"]', 'change'); pg.wait_for_timeout(500)
    esp = V("()=>__APP.reglas.especiales.map(e=>e.base)"); nEsp = V("()=>Object.values(__APP.rec.vuelos).flat().filter(v=>v.especial).length")
    print('5 especial guardada en', esp, '· vuelos JETSMART que cambian:', nEsp); assert esp == ['BOG#JETSMART'] and nEsp > 0
    pg.click('.pest-bases button:has-text("COPA y WINGO")'); pg.wait_for_timeout(1500)
    assert V("()=>Object.values(__APP.rec.vuelos).flat().filter(v=>v.especial).length") == 0
    # 6. los esquemas son de toda la base: la ficha del grupo muestra los de BOG
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(500)
    print('6 esquemas de:', pg.locator('#selBase').input_value()); assert pg.locator('#selBase').input_value() == 'BOG'
    # 7. un manning ya dividido (solo JETSMART) abre directo su grupo, sin preguntar
    pg.set_input_files('#fManning', SOLO_JA); pg.wait_for_timeout(1500)
    if pg.locator('#dlgPie button.prim').count(): pg.click('#dlgPie button.prim'); pg.wait_for_timeout(2000)   # "conservar asignaciones"
    print('7 manning dividido abre:', V("()=>__APP.rec.clave")); assert V("()=>__APP.rec.clave") == 'BOG#JETSMART|2026-10'
    # 8. el archivo exportado lleva el grupo en el nombre
    with pg.expect_download() as dl:
        pg.click('#bExportar'); pg.click('[data-acc="expMes"]')
    print('8 archivo:', dl.value.suggested_filename); assert 'BOG_JETSMART' in dl.value.suggested_filename
    # 9. personal: la columna BASE con el grupo
    print('9 código de base:', V("()=>['BOG · COPA y WINGO','bog jetsmart','CLO - CALI'].map(x=>__prog.codigoBase(x))"))
    assert V("()=>__prog.codigoBase('BOG · COPA y WINGO')") == 'BOG#COPA-WINGO' and V("()=>__prog.codigoBase('CLO - CALI')") == 'CLO'
    # 10. los grupos se escogen: JETSMART con COPA, WINGO aparte, desde la ficha
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(400); pg.click('#bEditG'); pg.wait_for_timeout(400)
    pg.screenshot(path=os.path.join(SAL, 'grupos_editor.png'))
    col = {n: i for i, n in enumerate(V("()=>[...document.querySelectorAll('[data-gnom]')].map(x=>x.value)"))}
    pg.select_option('[data-ga="COPA"]', str(col["JETSMART"])); pg.wait_for_timeout(200)
    nombres = V("()=>[...document.querySelectorAll('[data-gnom]')].map(x=>x.value)"); print('10 nombres tras mover COPA:', nombres)
    assert 'JETSMART y COPA' in nombres
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    gs = V("()=>__acciones.gruposBase('BOG').map(g=>g.nombre+': '+g.proyectos)"); print('   guardado:', gs)
    assert any(g.startswith('JETSMART y COPA') for g in gs)
    # 11. al cargar el manning completo, salen los grupos nuevos; y desde el mismo diálogo se puede dejar la base completa
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_bog.xlsx')); pg.wait_for_timeout(2500)
    ops = [o.split('\n')[0] for o in pg.locator('#opLista label').all_inner_texts()]; print('11 opciones:', ops)
    assert 'BOG · JETSMART y COPA' in ops
    pg.click('#dlgPie button:has-text("Cambiar grupos")'); pg.wait_for_timeout(400)
    pg.click('#edSin'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(1500)
    if pg.locator('#dlg[open]').count(): pg.click('#dlgPie button.prim'); pg.wait_for_timeout(1500)
    print('   sin grupos abre:', V("()=>__APP.rec.clave")); assert V("()=>__APP.rec.clave") == 'BOG|2026-10'
    # 12. cualquier base se puede dividir: CLO en dos grupos
    pg.evaluate("()=>{__APP.reglas.grupos.CLO=[{nombre:'LATAM',proyectos:'LATAM'},{nombre:'DEMAS',proyectos:'',resto:true,manual:true}]}")
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(2500)
    ops = [o.split('\n')[0] for o in pg.locator('#opLista label').all_inner_texts()]; print('12 CLO:', ops)
    assert 'CLO · LATAM' in ops and 'CLO · DEMAS' in ops
    pg.click('#dlgPie button:has-text("Cancelar")'); pg.wait_for_timeout(300)
    pg.screenshot(path=os.path.join(SAL, 'grupos.png'))
    print('errores', err); assert not err
    b.close()
print('ok')
