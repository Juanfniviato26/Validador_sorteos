from playwright.sync_api import sync_playwright
LLENAR = """(dias)=>{ const A=__acciones; const cfg=__APP.rec.cfg;
 for (const d of dias){ const v=A.val(d); const pend=v.pendientes.slice().sort((a,b)=>a.ini-b.ini);
  A.cambio(d, dd=>{ const libres=dd.filas.filter(f=>!f.fijo && f.marca!=='ANTERIOR' && !f.horario); let i=0; const filas=[];
    for (const p of pend){
      let f=filas.find(x=>x.ini<=p.ini && x.fin>=p.fin && !x.f.asig.some(a=>a.fid===p.fid) && !x.f.asig.some(a=>{const q=A.val(d).piezas? null:null; return false;}) && !x.usados.some(([a,b])=>!(p.fin<a||p.ini>b)));
      if(!f){ let fl=libres[i++]; if(!fl){ for(let z=0;z<5;z++){const n={id:'x'+Math.random(),marca:'',estado:'',horario:'',asig:[],texto:{}}; dd.filas.push(n); libres.push(n);} fl=libres[i-1]||libres[libres.length-5]; } const ini=Math.max(0,p.ini-2); const fin=Math.min(95,ini+40); fl.horario=SC.hhmm(ini*15)+' A '+SC.hhmm(fin*15); f={f:fl,ini,fin,usados:[]}; filas.push(f);} 
      f.f.asig.push({fid:p.fid,k:p.k}); f.usados.push([p.ini,p.fin]); } }); } }"""
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}, accept_downloads=True)
    pg.goto('file:///home/claude/sorteo_app/Validador_Sorteos.html'); pg.wait_for_timeout(500)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(500)
    pg.set_input_files('#fManning','/home/claude/sorteo_app/pruebas/datos/manning_clo.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    for i,h in enumerate(['16:30','22:00']):
        pg.click('#bAddPerc'); pg.wait_for_timeout(200)
        sel=f'#tFijos tr[data-f="{i}"] input[data-k="inicio"]'; pg.fill(sel,h); pg.dispatch_event(sel,'change'); pg.wait_for_timeout(200)
    dias=[str(d) for d in range(1,32)]
    pg.evaluate(LLENAR, [d.zfill(2) for d in dias]); pg.wait_for_timeout(500)
    print('pend', pg.evaluate("()=>Object.keys(__APP.rec.vuelos).sort().map(d=>__acciones.val(d).pendientes.length).join(',')"))
    print('alertas 25..31', pg.evaluate("()=>['25','26','27','28','29','30','31'].map(d=>__acciones.val(d).alertas.length)"))
    pg.click('#bExportar')
    with pg.expect_download(timeout=120000) as dl: pg.click('[data-acc="expMes"]')
    dl.value.save_as('/home/claude/sorteo_app/pruebas/salidas/SORTEO_CLO_2026-10.xlsx')
    b.close()
