from playwright.sync_api import sync_playwright
import json
URL='http://localhost:8765/Validador_Sorteos.html'
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1500,'height':950}, accept_downloads=True); pg=ctx.new_page()
    errores=[]; pg.on('pageerror', lambda e: errores.append(str(e))); pg.on('console', lambda m: m.type=='error' and errores.append(m.text))
    pg.goto(URL); pg.wait_for_timeout(500)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(500)
    # --- varias bases
    pg.set_input_files('#fManning','/home/claude/sorteo_app/pruebas/datos/manning_2bases.xlsx'); pg.wait_for_timeout(2500)
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/f1_bases.png')
    pg.check('#opTodas'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(3000)
    print('claves', pg.evaluate("()=>__APP.claves"), 'abierta', pg.evaluate("()=>__APP.rec.clave"))
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/f2_selector.png')
    # --- reglas: puestos fijos en la base abierta
    base=pg.evaluate("()=>__APP.rec.base")
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(400)
    pg.click('#bAddPerc'); pg.wait_for_timeout(300)
    pg.fill('#tFijos tr[data-f="0"] input[data-k="inicio"]','16:30'); pg.dispatch_event('#tFijos tr[data-f="0"] input[data-k="inicio"]','change'); pg.wait_for_timeout(300)
    pg.click('#bAddPerc'); pg.wait_for_timeout(300)
    pg.fill('#tFijos tr[data-f="1"] input[data-k="inicio"]','22:00'); pg.dispatch_event('#tFijos tr[data-f="1"] input[data-k="inicio"]','change'); pg.wait_for_timeout(300)
    pg.click('#bAddCarga'); pg.wait_for_timeout(300)
    pg.fill('#tFijos tr[data-f="2"] input[data-k="cantidad"]','2'); pg.dispatch_event('#tFijos tr[data-f="2"] input[data-k="cantidad"]','change'); pg.wait_for_timeout(300)
    pg.uncheck('#tFijos tr[data-f="2"] input[data-dsem="0"]'); pg.wait_for_timeout(400)   # carga sin domingo
    print('fijos', json.dumps(pg.evaluate(f"()=>__APP.reglas.fijos['{base}']")))
    pg.locator('#tFijos').scroll_into_view_if_needed(); pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/f3_reglas_fijos.png')
    # --- días: 01/10/2026 es jueves; 04 domingo
    for d in ['01','02','04']:
        fs=pg.evaluate(f"()=>__APP.rec.dias['{d}'].filas.slice(0,8).map(f=>[f.marca,f.horario,f.fijo?f.fijo.etiqueta:''])")
        print(d, fs)
    pg.click('[data-dia="02"]'); pg.wait_for_timeout(500)
    v=pg.evaluate("()=>{const v=__acciones.val('02');return {cont:v.cont, alertas:v.alertas.filter(a=>/fijo|Fila [1-6]\\b/.test(a))}}")
    print('val 02', json.dumps(v))
    pg.evaluate("()=>{const t=document.getElementById('tablero');t.scrollLeft=0}")
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/f4_dia02.png')
    # soltar pieza en fila fija -> bloqueado
    pz=pg.locator('.pieza').first; pz.scroll_into_view_if_needed(); bb=pz.bounding_box()
    s=int(pg.locator('.pieza').first.get_attribute('style').split('left:')[1].split('px')[0])//22
    pg.evaluate(f"()=>{{const t=document.getElementById('tablero');t.scrollLeft=Math.max(0,{s}*22-300)}}"); pg.wait_for_timeout(150)
    bb=pz.bounding_box(); pg.mouse.move(bb['x']+4,bb['y']+4); pg.mouse.down(); pg.mouse.move(bb['x']+20,bb['y']+30,steps=4)
    r_fijo=pg.evaluate("()=>__APP.rec.dias['02'].filas.findIndex(f=>f.fijo && f.marca!=='ANTERIOR')")
    t=pg.locator(f'.fila[data-r="{r_fijo}"] .c[data-s="{s}"]').bounding_box(); pg.mouse.move(t['x']+4,t['y']+4,steps=8); pg.mouse.up(); pg.wait_for_timeout(300)
    print('asig en fila fija', pg.evaluate(f"()=>__APP.rec.dias['02'].filas[{r_fijo}].asig.length"), '| toast:', pg.locator('.toast').last.inner_text() if pg.locator('.toast').count() else '')
    # --- cambiar de base con las pestañas
    otra=[k for k in pg.evaluate("()=>__APP.claves") if not k.startswith(base)][0]
    pg.click(f'.pest-bases [data-rec="{otra}"]'); pg.wait_for_timeout(2000)
    print('ahora', pg.evaluate("()=>__APP.rec.clave"), 'día', pg.evaluate("()=>__APP.dia"), 'fijos aquí', pg.evaluate("()=>__APP.rec.dias['02'].filas.filter(f=>f.fijo).length"))
    # --- exportar varias bases (descargas)
    pg.click('#bExportar'); pg.click('[data-acc="expBases"]'); pg.wait_for_timeout(500)
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/f5_exp_bases.png')
    nombres=[]
    def guardar(dl): nombres.append(dl.suggested_filename); dl.save_as('/home/claude/sorteo_app/pruebas/salidas/'+dl.suggested_filename)
    pg.on('download', guardar)
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(25000)
    print('descargas', nombres, '| sigue en', pg.evaluate("()=>__APP.rec.clave"))
    # --- carpeta de trabajo simulada con OPFS
    pg.evaluate("()=>{window.showDirectoryPicker=async()=>{const r=await navigator.storage.getDirectory();return await r.getDirectoryHandle('OneDrive_prueba',{create:true});}}")
    pg.click('#bArchivo'); pg.click('[data-acc="carpeta"]'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(1500)
    print('boton carpeta:', pg.locator('#bCarpeta').inner_text())
    pg.click('[data-dia="03"]'); pg.wait_for_timeout(300)
    el=pg.locator('.fila input[data-campo="horario"]:not([disabled])').first; el.fill('05:00 A 13:00'); el.press('Enter'); pg.wait_for_timeout(1500)
    pg.click('#bExportar'); pg.click('[data-acc="expMes"]'); pg.wait_for_timeout(9000)
    arbol=pg.evaluate("""async()=>{const r=await (await navigator.storage.getDirectory()).getDirectoryHandle('OneDrive_prueba');const out=[];
      for await (const [n,h] of r.entries()){ if(h.kind==='directory'){ for await (const [n2,h2] of h.entries()){ if(h2.kind==='directory'){ for await (const [n3,h3] of h2.entries()) out.push(n+'/'+n2+'/'+n3+' '+(await h3.getFile()).size); } else { const f=await h2.getFile(); out.push(n+'/'+n2+' '+f.size);} } } } return out;}""")
    assert any('PROYECCION SORTEO' in x for x in arbol)
    print('carpeta:', arbol)
    # recarga: datos siguen
    pg.reload(); pg.wait_for_timeout(1200)
    print('tras recargar: proyecciones', len(pg.evaluate("()=>__APP.claves")), '| boton carpeta:', pg.locator('#bCarpeta').inner_text())
    print('errores', errores)
    b.close()
