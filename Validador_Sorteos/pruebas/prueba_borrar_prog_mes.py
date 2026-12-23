# Borrar programación del mes (capítulo 14): deja el mes sin turnos ni personas, solo afecta ese mes.
# Quien tiene turnos en otro mes de la base se queda para ese mes; el resto se borra del personal. Respaldo y deshacer.
import os, openpyxl
from playwright.sync_api import sync_playwright
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True); pg = ctx.new_page(); err = []
    pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + APP + '/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP + '/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(500)
    # tres personas con turnos en noviembre; una de ellas también tiene turnos en otro mes guardado (diciembre)
    pg.evaluate("""async()=>{ const A=__acciones, ps=__APP.reglas.personas, U=Object.keys(ps)[0]||'CLO';
      const L=(ps[U] ||= []); ['ANA PRUEBA','LUIS PRUEBA','EVA PRUEBA'].forEach((n,i)=>L.push({id:'tp'+i,nombre:n,tipos:['TODO'],cursos:[]}));
      __APP.rec.prog ||= {celdas:{}}; ['tp0','tp1','tp2'].forEach(id=>{ __APP.rec.prog.celdas[id]={'2026-11-03':{t:'06:00 A 14:00'},'2026-11-04':{t:'D'}}; });
      const otro=JSON.parse(JSON.stringify(__APP.rec)); otro.clave=__APP.rec.clave.replace(/\\|.*/,'|2026-12'); otro.mes='2026-12';
      otro.prog={celdas:{tp1:{'2026-12-02':{t:'06:00 A 14:00'}}}}; await A.DB.put(otro);
      A.render(); return U; }""")
    pg.wait_for_timeout(500)
    antes = pg.evaluate("()=>__acciones.activas ? __acciones.activas().length : null")
    print('personas antes', antes, pg.evaluate("()=>Object.values(__APP.reglas.personas)[0].length"))
    pg.click('#bBorrarProg'); pg.wait_for_timeout(800)
    txt = pg.locator('#dlg').inner_text(); print(txt)
    assert 'turnos en otros meses' in txt and 'solo estaba' in txt
    with pg.expect_download() as dl:
        pg.click('#dlgPie button.prim')
    assert 'RESPALDO_' in dl.value.suggested_filename and 'PROGRAMACION' in dl.value.suggested_filename
    ruta = '/tmp/resp_prog.xlsx'; dl.value.save_as(ruta); wb = openpyxl.load_workbook(ruta)
    nombres = ' '.join(str(c.value) for ws in wb.worksheets for row in ws.iter_rows(max_row=40) for c in row if c.value)
    assert 'ANA PRUEBA' in nombres, 'el respaldo trae la programación borrada'
    pg.wait_for_timeout(800)
    R = pg.evaluate("""()=>{ const L=Object.values(__APP.reglas.personas)[0]; return { celdas:Object.keys(__APP.rec.prog.celdas).length, fuera:__APP.rec.prog.fuera,
      ids:L.map(p=>p.id), filas:document.querySelectorAll('#gridP tbody:first-of-type tr').length }; }""")
    print(R)
    assert R['celdas'] == 0 and R['fuera'] == ['tp1'] and 'tp1' in R['ids'] and 'tp0' not in R['ids'] and 'tp2' not in R['ids']
    assert not pg.evaluate("()=>[...document.querySelectorAll('#main')].some(m=>/ANA PRUEBA|LUIS PRUEBA|EVA PRUEBA/.test(m.textContent))"), 'el mes queda sin esas personas'
    # el otro mes no se tocó
    assert pg.evaluate("async()=>{ const r=(await __acciones.DB.lista()).find(x=>x.mes==='2026-12'); return !!(r && r.prog.celdas.tp1); }")
    # deshacer devuelve turnos y personas
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(600)
    R2 = pg.evaluate("()=>({celdas:Object.keys(__APP.rec.prog.celdas).length, ids:Object.values(__APP.reglas.personas)[0].map(p=>p.id)})")
    assert R2['celdas'] >= 3 and all(x in R2['ids'] for x in ['tp0', 'tp1', 'tp2'])
    print('errores', err); assert not err
    b.close()
print('ok')
