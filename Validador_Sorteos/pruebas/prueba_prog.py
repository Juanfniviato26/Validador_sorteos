from playwright.sync_api import sync_playwright
import json, random
LLENAR = open('/home/claude/sorteo_app/pruebas/prep_oct.py').read().split('LLENAR = """')[1].split('"""')[0]
random.seed(3)
NOMBRES=["ANA RUIZ","LUIS PEREZ","SOFIA DORADO","CARLOS AMEZQUITA","JEAN DAGUA","ALEJANDRO HOYOS","OLGA CHICA","RAQUEL CASTRO","DARLIN ORDOÑEZ","HECTOR RIVERA","SINDY URBANO","EMI CORREA","NATALIA RIVAS","PAULA VALENCIA","JULIET TRUJILLO","JELEN CAMPAZ","NICOLL LONDOÑO","NATALI LEON","DANIELA CARDONA","TREYSSI ZUÑIGA","DAHIANA VELASQUEZ","VALENTINA CAMACHO","NATALIA ALZATE","EDITH BOLAÑOS","LADY MURILLO","KAROL SAAVEDRA","BELKIS RENDON","KAROL ARANGO","NICOLE BARCO","LESLY MUÑOZ","DERLIN ALEGRIA","JUAN BEDON","DIANA GONZALEZ","DIEGO LOPEZ","YOSELIN RENGIFO","DANIELA JIMENEZ","JEIMY PEÑARANDA","ANGIE CASAS","VICTOR RODRIGUEZ","DANIEL ROJAS","YURI AGUDELO","JHOAN SANCHEZ","MAYERLY GOMEZ","JULIANA TINTINAGO","PEDRO MARIN","SARA OSORIO","MARIO DIAZ","LINA PAZ","OSCAR VEGA","ROSA LUNA"]
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1500,'height':950}, accept_downloads=True)
    err=[]; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file:///home/claude/sorteo_app/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(800)
    pg.set_input_files('#fManning','/home/claude/sorteo_app/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    for i,h in enumerate(['16:30','22:00']):
        pg.click('#bAddPerc'); pg.wait_for_timeout(150)
        s=f'#tFijos tr[data-f="{i}"] input[data-k="inicio"]'; pg.fill(s,h); pg.dispatch_event(s,'change'); pg.wait_for_timeout(150)
    for i,(a,z) in enumerate([('02:00','10:00'),('10:00','18:30')]):
        pg.click('#bAddCarga'); pg.wait_for_timeout(150); r=f'#tFijos tr[data-f="{i+2}"]'
        for k,v in [('etiqueta','CGA CM'),('inicio',a),('fin',z)]:
            pg.fill(r+f' input[data-k="{k}"]',v); pg.dispatch_event(r+f' input[data-k="{k}"]','change'); pg.wait_for_timeout(120)
    dias=[f"{d:02d}" for d in range(1,31)]
    pg.evaluate(LLENAR, dias); pg.wait_for_timeout(500)
    print('turnos por día (vuelo,carga,perc):', pg.evaluate("()=>['01','02','03'].map(d=>{const c=__acciones.val(d).cont;return [c.turnosVuelo,c.turnosCarga,c.turnosPerc]})"))
    # personas (por evaluate para no tardar): 50, con etiquetas variadas
    personas=[]
    for i,n in enumerate(NOMBRES):
        tags=['TODO']
        if i<6: tags=['PERCNOTA','CM']
        elif i<12: tags=['CARGA']
        elif i<15: tags=['AGENTE DE VUELO','JA']
        elif i<17: tags=['TODO','PART TIME']
        personas.append({'id':f'p{i}','nombre':n,'tags':tags,'posicion':'AGENTE DE VUELO','grupo':'VUELOS'})
    pg.evaluate("(l)=>{__APP.reglas.personas={CLO:l};}", personas)
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(600)
    cols=pg.evaluate("()=>__prog.columnasProg()"); print('columnas', cols[0], '→', cols[-1], len(cols))
    # semana anterior a mano: unos con turnos y D
    pg.evaluate("""(cols)=>{const prev=cols.filter(c=>c<'2026-11-01'); const ps=__prog.personas();
       ps.forEach((p,i)=>prev.forEach((iso,j)=>{ const t=(i+j)%7===0?'D':(i%5===0?'22:00 A 10:00':'05:30 A 15:30'); __prog.ponerCelda(p.id,iso,{t}); }));}""", cols)
    pg.click('[data-dia="RES"]'); pg.wait_for_timeout(200); pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(500)
    pg.evaluate("()=>{document.getElementById('gridP').scrollLeft=500}"); pg.wait_for_timeout(200)
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/p1_antes.png')
    pg.click('#bUbicar'); pg.wait_for_timeout(300); pg.check('input[name="metodo"][value="rapido"]'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(1500)
    print('err?', err); print('toast:', pg.locator('.toast').last.inner_text() if pg.locator('.toast').count() else None)
    V=pg.evaluate("""()=>{const V=__prog.validarProg(); const res={rojos:0,amar:0,ej:[]};
       for (const [k,x] of Object.entries(V.celdas)) for(const a of x.al){ if(a[0]==='rojo'){res.rojos++; if(res.ej.length<6) res.ej.push(k+' '+a[1]);} else res.amar++; }
       res.sinPersona=Object.values(V.pendientes).reduce((s,l)=>s+l.length,0);
       res.dia=['2026-11-01','2026-11-02','2026-11-15'].map(i=>V.porDia[i]); 
       // racha máxima y 12h
       let mx=0; for (const x of Object.values(V.celdas)) mx=Math.max(mx,x.racha); res.rachaMax=mx; return res;}""")
    print(json.dumps(V, ensure_ascii=False))
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/p2_despues.png')
    # arrastrar un chip pendiente (si hay) a una persona disponible
    pg.evaluate("()=>{document.getElementById('gridP').scrollLeft=0}")
    if pg.locator('.chip-t').count():
        ch=pg.locator('.chip-t').first; ch.scroll_into_view_if_needed(); bb=ch.bounding_box(); iso=ch.get_attribute('data-iso')
        tgt=pg.locator(f'td.pc.vacio[data-iso="{iso}"]').first
        if tgt.count():
            tgt.scroll_into_view_if_needed(); tb=tgt.bounding_box(); bb=ch.bounding_box()
            pg.mouse.move(bb['x']+5,bb['y']+5); pg.mouse.down(); pg.mouse.move(bb['x']+30,bb['y']+30,steps=5); pg.mouse.move(tb['x']+10,tb['y']+10,steps=10); pg.mouse.up(); pg.wait_for_timeout(500)
            print('chip asignado a', tgt.get_attribute('data-p') if tgt.count() else None)
    # caso 12h a mano: persona 20 turno 22:00 A 10:00 el 3 y 05:00 A 13:00 el 4
    pg.evaluate("()=>{__prog.ponerCelda('p20','2026-11-03',{t:'16:00 A 23:30'});__prog.ponerCelda('p20','2026-11-04',{t:'05:00 A 13:00'});}")
    print('12h:', pg.evaluate("()=>__prog.validarProg().celdas['p20|2026-11-04'].al"))
    print('noCumple carga->JA persona:', pg.evaluate("()=>__prog.noCumple(__prog.personas()[12],{tipo:'CARGA',cursos:[],t:{dur:480}})"))
    print('part time 10h:', pg.evaluate("()=>__prog.noCumple(__prog.personas()[15],{tipo:'AGENTE DE VUELO',cursos:['CM'],t:{dur:600}})"))
    # nombre en el sorteo
    pg.click('[data-dia="02"]'); pg.wait_for_timeout(500)
    print('nombres en sorteo:', pg.locator('.fila .quien').count())
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(400)
    with pg.expect_download(timeout=60000) as dl: pg.click('#bExpProg')
    dl.value.save_as('/home/claude/sorteo_app/pruebas/salidas/prog_exp.xlsx'); print('exportado')
    print('errores', err); b.close()
