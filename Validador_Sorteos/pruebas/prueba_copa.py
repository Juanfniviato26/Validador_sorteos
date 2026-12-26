from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1500,'height':950}, accept_downloads=True)
    err=[]; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('http://localhost:8765/Validador_Sorteos.html'); pg.wait_for_timeout(500)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(500)
    pg.set_input_files('#fManning','/home/claude/sorteo_app/pruebas/datos/manning_clo.xlsx'); pg.wait_for_timeout(3000)
    if pg.locator('#dlg[open]').count(): pg.click('#dlgPie button.prim'); pg.wait_for_timeout(2500)
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    for i,h in enumerate(['16:30','22:00']):
        pg.click('#bAddPerc'); pg.wait_for_timeout(200)
        pg.fill(f'#tFijos tr[data-f="{i}"] input[data-k="inicio"]',h); pg.dispatch_event(f'#tFijos tr[data-f="{i}"] input[data-k="inicio"]','change'); pg.wait_for_timeout(300)
    # buscar un día con un COPA dentro de una percnota que empieza ese día (16:30-23:45)
    info=pg.evaluate("""()=>{const cfg=__APP.rec.cfg;for(const d of Object.keys(__APP.rec.vuelos).sort()){const v=__acciones.val(d);
      const fl0=__APP.rec.dias[d].filas;
      for(const p of v.pendientes){const fl=__APP.rec.vuelos[d].find(x=>x.id===p.fid); if(fl.proyecto!=='COPA') continue;
        for(let r=0;r<fl0.length;r++){const f=fl0[r]; if(!f.fijo) continue; const h=SC.leerHorario(f.horario,f.marca==='ANTERIOR',cfg);
          if(p.slots.every(s=>SC.enTurno(h,s))) return {d,fid:p.fid,k:p.k,ini:p.ini,r,h:f.horario,m:f.marca};}}}}""")
    print('copa', info)
    d=info['d']; pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(400)
    def drag(sel, r, s):
        pg.evaluate(f"()=>{{const t=document.getElementById('tablero');t.scrollLeft=Math.max(0,{s}*22-300)}}"); pg.wait_for_timeout(150)
        pz=pg.locator(sel).first; pz.scroll_into_view_if_needed(); bb=pz.bounding_box()
        pg.mouse.move(bb['x']+4,bb['y']+4); pg.mouse.down(); pg.mouse.move(bb['x']+20,bb['y']+30,steps=4)
        t=pg.locator(f'.fila[data-r="{r}"] .c[data-s="{s}"]'); t.scroll_into_view_if_needed(); tb=t.bounding_box()
        pg.mouse.move(tb['x']+4,tb['y']+4,steps=8); pg.mouse.up(); pg.wait_for_timeout(400)
    drag(f'.pieza[data-fid="{info["fid"]}"][data-k="{info["k"]}"]', info['r'], info['ini'])
    print('asig percnota', pg.evaluate(f"()=>__APP.rec.dias['{d}'].filas[{info['r']}].asig"))
    print('vuelo', pg.evaluate(f"()=>__acciones.val('{d}').infoV['{info['fid']}'].cob"), 'alertas fila', [a for a in pg.evaluate(f"()=>__acciones.val('{d}').alertas") if a.startswith('Fila')])
    # pieza no COPA -> rechazada
    otra=pg.evaluate(f"""()=>{{const v=__acciones.val('{d}');const p=v.pendientes.find(p=>{{const fl=__APP.rec.vuelos['{d}'].find(x=>x.id===p.fid);return fl.proyecto!=='COPA'&&p.ini>=66}});return p&&{{fid:p.fid,k:p.k,ini:p.ini}}}}""")
    drag(f'.pieza[data-fid="{otra["fid"]}"][data-k="{otra["k"]}"]', info['r'], otra['ini'])
    assert len(pg.evaluate(f"()=>__APP.rec.dias['{d}'].filas[{info['r']}].asig")) == 1, 'un vuelo de otra aerolínea fuera del turno no entra en la percnota'
    print('no copa asignada?', len(pg.evaluate(f"()=>__APP.rec.dias['{d}'].filas[{info['r']}].asig")), pg.locator('.toast').last.inner_text())
    pg.evaluate(f"()=>{{const t=document.getElementById('tablero');t.scrollLeft={info['ini']}*22-500;}}")
    pg.locator('#tablero').screenshot(path='/home/claude/sorteo_app/pruebas/salidas/c1_copa.png')
    pg.click('#bExportar')
    with pg.expect_download(timeout=120000) as dl: pg.click('[data-acc="expMes"]')
    dl.value.save_as('/home/claude/sorteo_app/pruebas/salidas/exp_copa.xlsx')
    pg.click('#bArchivo'); pg.set_input_files('#fImportar','/home/claude/sorteo_app/pruebas/salidas/exp_copa.xlsx'); pg.wait_for_timeout(3000)
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(3000)
    print(pg.locator('.toast').last.inner_text())
    print('tras importar', pg.evaluate(f"()=>__APP.rec.dias['{d}'].filas.slice(0,6).map(f=>[f.marca,f.horario,f.fijo?f.fijo.clave.slice(-2):'',f.asig.length,Object.keys(f.texto).length])"))
    print('cob', pg.evaluate(f"()=>__acciones.val('{d}').infoV['{info['fid']}'].cob"), 'errores', err)
    b.close()
