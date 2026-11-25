from playwright.sync_api import sync_playwright
import json
LLENAR = open('/home/claude/sorteo_app/pruebas/prep_oct.py').read().split('LLENAR = """')[1].split('"""')[0]
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1500,'height':950}, accept_downloads=True)
    err=[]; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('http://localhost:8765/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(900)
    pg.set_input_files('#fManning','/home/claude/sorteo_app/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    for i,h in enumerate(['16:30','22:00']):
        pg.click('#bAddPerc'); pg.wait_for_timeout(150)
        s=f'#tFijos tr[data-f="{i}"] input[data-k="inicio"]'; pg.fill(s,h); pg.dispatch_event(s,'change'); pg.wait_for_timeout(150)
    pg.evaluate(LLENAR, [f"{d:02d}" for d in range(1,31)]); pg.wait_for_timeout(500)
    # carpeta simulada
    pg.evaluate("()=>{window.showDirectoryPicker=async()=>{const r=await navigator.storage.getDirectory();return await r.getDirectoryHandle('OneDrive_prueba',{create:true});}}")
    pg.click('#bArchivo'); pg.click('[data-acc="carpeta"]'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(1200)
    print('botón carpeta:', pg.locator('#bCarpeta').inner_text())
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(500)
    pg.set_input_files('#fProg','/home/claude/sorteo_app/pruebas/datos/prog_real.xlsx'); pg.wait_for_timeout(2500)
    print(pg.locator('#dlgCuerpo').inner_text()[:260])
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(2500)
    print('toast:', pg.locator('.toast').last.inner_text() if pg.locator('.toast').count() else None); print('aviso:', pg.locator('#dlgCuerpo').inner_text()[:200] if pg.locator('#dlg[open]').count() else None); pg.keyboard.press('Escape') if pg.locator('#dlg[open]').count() else None; pg.wait_for_timeout(300)
    info=pg.evaluate("""()=>{const ps=__prog.personas(); const V=__prog.validarProg(); let r=0,a=0; const tipos={}; 
      for(const x of Object.values(V.celdas)) for(const al of x.al) (al[0]==='rojo'? r++ : a++);
      ps.forEach(p=>{const k=(p.tipos||[]).join('+'); tipos[k]=(tipos[k]||0)+1;});
      const ej = ps.slice(0,3).map(p=>[p.nombre.slice(0,20),p.tipos,p.cursos]);
      return {n:ps.length,tipos,ej,rojos:r,avisos:a, sinPersona:Object.values(V.pendientes).reduce((s,l)=>s+l.length,0)};}""")
    print(json.dumps(info, ensure_ascii=False))
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/i1.png')
    # cambio + espera autoguardado
    pg.click('#cfgDesc'); pg.fill('#cfgDesc','11'); pg.dispatch_event('#cfgDesc','change'); pg.wait_for_timeout(500)
    print('rojos con 11 h:', pg.evaluate("()=>{let r=0; for(const x of Object.values(__prog.validarProg().celdas)) for(const al of x.al) if(al[0]==='rojo') r++; return r}"))
    pg.wait_for_timeout(1000)
    arbol=pg.evaluate("""async()=>{const r=await (await navigator.storage.getDirectory()).getDirectoryHandle('OneDrive_prueba');const out=[];
      for await (const [n,h] of r.entries()){ if(h.kind==='directory'){ for await (const [n2,h2] of h.entries()){ out.push(n+'/'+n2+' '+(await h2.getFile()).size);} } else out.push(n+' '+(await h.getFile()).size); } return out;}""")
    print('carpeta:', arbol)
    print('botón:', pg.locator('#bCarpeta').get_attribute('title'))
    print('errores', err); b.close()
