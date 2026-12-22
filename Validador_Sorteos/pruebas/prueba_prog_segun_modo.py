# Programación según el modo de la base (capítulos 33, 35 y 41):
#  · modo 1 (CLO): Proyección / Operación / Comparar; Operación es la auditoría de la copia con el selector de grupo
#    y "Escribir grupos en el Excel de la base" (solo cambia la columna GRUPO de la copia).
#  · modo 2: Programación solo tiene Operación; la programación proyectada del mes abierto se puede borrar (con
#    confirmación y respaldo, sin tocar el sorteo); Resumen del mes → Personal y su Excel salen de la auditoría
#    de la copia de la operación con las reglas de la ficha.
import os, sys
from playwright.sync_api import sync_playwright
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from escenario_copias import prep
PREP = prep('oper')
# la copia de la programación con escritura (el escenario solo lee)
ESCRIBIBLE = """async()=>{
  const A=__acciones, h0=A.OPER.h.prog, f0=await h0.getFile();
  window.__copia={bytes:new Uint8Array(await f0.arrayBuffer()), mod:f0.lastModified};
  A.OPER.h.prog={ name:'P.xlsx', async queryPermission(){return 'granted'}, async requestPermission(){return 'granted'},
    async getFile(){ return new File([window.__copia.bytes],'P.xlsx',{lastModified:window.__copia.mod}); },
    async createWritable(){ const partes=[]; return { async write(x){ partes.push(x); }, async close(){ const bl=new Blob(partes); window.__copia={bytes:new Uint8Array(await bl.arrayBuffer()), mod:window.__copia.mod+1}; }, async abort(){} }; } };
  return true; }"""
GRUPO_DE = """async(n)=>{ const wb=new ExcelJS.Workbook(); await wb.xlsx.load(window.__copia.bytes); const ws=wb.worksheets[0];
  let cN=null,cG=null; ws.getRow(2).eachCell((c,i)=>{ const u=String(c.value).trim().toUpperCase(); if(u==='APELLIDOS Y NOMBRE') cN=i; if(u==='GRUPO') cG=i; });
  for(let r=3;r<=ws.rowCount;r++) if(String(ws.getRow(r).getCell(cN).value||'').includes(n)) return String(ws.getRow(r).getCell(cG).value||''); return null; }"""

with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True); pg = ctx.new_page(); err = []
    pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + APP + '/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP + '/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    for d in ['05', '06']:
        pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(500)
        pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
        pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')", timeout=90000)
        pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    assert pg.evaluate(PREP) == [True, True]
    assert pg.evaluate(ESCRIBIBLE)
    sorteo_antes = pg.evaluate("()=>JSON.stringify(__APP.rec.dias||{}).length")

    # ---- modo 1: tres capas; Operación = auditoría con selector de grupo ----
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(400)
    capas = pg.locator('[data-capa][data-capat="prog"]').all_inner_texts(); print('capas modo 1', capas)
    assert capas == ['Proyección', 'Operación', 'Comparar']
    pg.click('[data-capa="oper"][data-capat="prog"]'); pg.wait_for_timeout(1200)
    assert pg.locator('#audOp table.aud-p').count() == 1
    assert pg.locator('#audOp select[data-audgrupo]').count() >= 1
    if pg.locator('#audSolo').is_checked(): pg.click('#audSolo'); pg.wait_for_timeout(500)
    fila = lambda n: pg.locator('#audTabla tbody tr', has_text=n).first
    castro = fila('CASTRO'); print('castro', castro.locator('td.aud-lec').inner_text())
    assert 'días seguidos' in castro.locator('td.aud-lec').inner_text() and castro.locator('td.aud-mk').count() >= 1
    assert 'descansos entre turnos' in fila('ARANGO').locator('td.aud-lec').inner_text()
    # corrijo el grupo de ARANGO a carga y lo escribo en la copia (solo la columna GRUPO)
    fila('ARANGO').locator('select[data-audgrupo]').select_option('carga'); pg.wait_for_timeout(800)
    assert pg.evaluate("()=>Object.values(__APP.reglas.aud.CLO.grupos)").count('carga') == 1
    assert 'Corregido' in fila('ARANGO').locator('td.aud-g').inner_text()
    mod0 = pg.evaluate("()=>window.__copia.mod")
    pg.click('#audEscribir'); pg.wait_for_timeout(400); pg.click('#dlgPie button.prim')
    pg.wait_for_function("m=>window.__copia.mod>m", arg=mod0, timeout=20000); pg.wait_for_timeout(1500)
    g = pg.evaluate(GRUPO_DE, 'ARANGO'); print('GRUPO ARANGO', g); assert g == 'CARGA'
    assert pg.evaluate(GRUPO_DE, 'CASTRO') != 'CARGA'
    pg.wait_for_timeout(800)
    assert 'Corregido' not in fila('ARANGO').locator('td.aud-g').inner_text() and pg.locator('#audEscribir').count() == 0
    assert pg.evaluate("()=>__APP.reglas.aud.CLO.modo") == 1, 'abrir Operación no cambia el modo de la base'
    assert 'Operación: la copia que edita la base' in pg.locator('.cab-dia .sub').inner_text()
    pg.screenshot(path='/tmp/prog_oper_modo1.png')

    # ---- modo 2: solo Operación; borrar la proyección del mes abierto ----
    pg.evaluate("()=>{ __APP.reglas.aud.CLO.modo=2; __acciones.render(); }"); pg.wait_for_timeout(1000)
    capas = pg.locator('[data-capa][data-capat="prog"]').all_inner_texts(); print('capas modo 2', capas)
    assert capas == ['Operación'] and pg.locator('#audOp table.aud-p').count() == 1
    assert pg.evaluate("()=>__APP.capaProg") == 'oper'
    n = pg.evaluate("()=>Object.values(__APP.rec.prog.celdas).reduce((n,c)=>n+Object.keys(c).length,0)"); print('celdas proyectadas', n)
    assert n > 0 and pg.locator('#bBorrarProy').count() == 1
    pg.click('#bBorrarProy'); pg.wait_for_timeout(300)
    with pg.expect_download() as dl:
        pg.click('#dlgPie button.prim')
    assert 'RESPALDO_' in dl.value.suggested_filename and 'PROGRAMACION_PROYECTADA' in dl.value.suggested_filename
    pg.wait_for_timeout(800)
    assert pg.evaluate("()=>Object.keys(__APP.rec.prog.celdas).length") == 0 and pg.locator('#bBorrarProy').count() == 0
    assert pg.evaluate("()=>JSON.stringify(__APP.rec.dias||{}).length") == sorteo_antes, 'el sorteo no se toca'
    assert pg.evaluate("()=>!!(__APP.undo.at(-1)||{}).prog")
    assert pg.locator('#audOp table.aud-p').count() == 1, 'la auditoría sigue con la copia de la operación'

    # ---- modo 2: Resumen del mes → Personal y su Excel desde la auditoría ----
    pg.click('[data-dia="RES"]'); pg.wait_for_timeout(500); pg.click('[data-resv="personal"]'); pg.wait_for_timeout(1000)
    assert pg.locator('#audOp table.aud-p').count() == 1
    ths = pg.locator('#audOp table.aud-p thead th').all_inner_texts(); print('columnas', ths)
    import re; assert not any(re.search(r'\d+/\d+', t) for t in ths), 'sin columnas de días'
    if pg.locator('#audSolo').is_checked(): pg.click('#audSolo'); pg.wait_for_timeout(500)
    assert 'días seguidos' in pg.locator('#audTabla tbody tr', has_text='CASTRO').first.locator('td.aud-lec').inner_text()
    with pg.expect_download() as dl:
        pg.click('#bExcelRes')
    ruta = '/tmp/resumen_modo2.xlsx'; dl.value.save_as(ruta)
    import openpyxl; wb = openpyxl.load_workbook(ruta); print(wb.sheetnames)
    assert 'AUDITORÍA PROGRAMACIÓN' in wb.sheetnames and 'PERSONAL' not in wb.sheetnames and 'SEMANAS' not in wb.sheetnames
    # Auditoría → ficha de CLO en modo 1 explica dónde se revisa
    pg.evaluate("()=>{ __APP.reglas.aud.CLO.modo=1; __acciones.render(); }"); pg.wait_for_timeout(400)
    print('errores', err); assert not err
    b.close()
print('ok')
