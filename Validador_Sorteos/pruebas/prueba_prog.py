from playwright.sync_api import sync_playwright
import json, random
LLENAR = open('/home/claude/sorteo_app/pruebas/prep_oct.py').read().split('LLENAR = """')[1].split('"""')[0]
random.seed(3)
NOMBRES=["ANA RUIZ","LUIS PEREZ","CLARA GALVIS","DARIO JURADO","ELENA NAVARRETE","FELIPE QUIROGA","GLORIA TELLEZ","HUGO BARRERA","IRENE ESPEJO","JAIRO HIDALGO","KATIA LANCHEROS","LEONEL OLARTE","MIRIAM ROSALES","NESTOR USECHE","OFELIA CEDENO","PABLO FAJARDO","RITA IBARRA","SAUL MOLANO","TERESA PINILLA","ULISES SEGURA","ADRIANA BARRERA","BRUNO ESPEJO","CLARA HIDALGO","DARIO LANCHEROS","ELENA OLARTE","FELIPE ROSALES","GLORIA USECHE","HUGO CEDENO","IRENE FAJARDO","JAIRO IBARRA","KATIA MOLANO","LEONEL PINILLA","MIRIAM SEGURA","NESTOR ACOSTA","OFELIA DUARTE","PABLO GALVIS","RITA JURADO","SAUL NAVARRETE","TERESA QUIROGA","ULISES TELLEZ","ADRIANA CEDENO","BRUNO FAJARDO","CLARA IBARRA","DARIO MOLANO","ELENA PINILLA","FELIPE SEGURA","GLORIA ACOSTA","HUGO DUARTE","IRENE GALVIS","JAIRO JURADO"]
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
    pg.click('[data-dia="01"]'); pg.wait_for_timeout(500)
    nom = pg.locator('.fila .quien:not(.sin-asig):not(:empty)').count(); sa = pg.locator('.fila .quien.sin-asig').count()
    pend = pg.evaluate("()=>(__prog.validarProg().pendientes['2026-11-01']||[]).length")
    print('nombres en sorteo:', nom, '| sin asignar (rojo):', sa, '| pendientes del día:', pend); assert sa == pend and pg.locator('.fila input.hor.sin-asig').count() == sa
    import base64, io
    from openpyxl import load_workbook
    b64 = pg.evaluate("async()=>{const wb=new ExcelJS.Workbook();__acciones.hojaDia(wb,'01');const buf=await wb.xlsx.writeBuffer();let s='';const u=new Uint8Array(buf);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)}")
    wsd = load_workbook(io.BytesIO(base64.b64decode(b64))).worksheets[0]
    rojas = sum(1 for r in wsd.iter_rows(min_row=2) if r[8].fill and r[8].fill.fgColor and r[8].fill.fgColor.rgb == 'FFC62828')
    print('  en el Excel del sorteo, horarios en rojo:', rojas); assert rojas == sa and sa > 0
    enc = [c.value for c in wsd[1]][:12]; nombres = [r[9].value for r in wsd.iter_rows(min_row=2) if r[9].value]
    print('  columnas:', enc[8:11], '| con nombre:', len([n for n in nombres if n != 'SIN ASIGNAR']), '| SIN ASIGNAR:', nombres.count('SIN ASIGNAR'), '| franjas desde:', enc[11])
    assert enc[8:11] == ['CONCECUTIVO', 'NOMBRE', 'HORARIOS'] and nombres.count('SIN ASIGNAR') == sa and len(nombres) - sa == nom and str(enc[11]).startswith('00:00')
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(400)
    pg.click('#bExpProg'); pg.wait_for_timeout(300); pg.click('[data-exr="1-15"]')
    with pg.expect_download(timeout=60000) as dl: pg.click('#dlgPie button.prim')
    dl.value.save_as('/home/claude/sorteo_app/pruebas/salidas/prog_exp.xlsx'); pg.wait_for_timeout(800)
    resumen = pg.locator('#dlgCuerpo').inner_text(); print('exportado (1-15):', resumen.replace('\n', ' | ')[:300])
    assert 'del día 1 al 15' in resumen and ('sin persona' in resumen or 'tienen persona' in resumen)
    from openpyxl import load_workbook
    ws = load_workbook('/home/claude/sorteo_app/pruebas/salidas/prog_exp.xlsx').worksheets[0]
    fechas = [c.value for c in ws[1][9:] if c.value]; print('  columnas de días:', len(fechas), fechas[0], fechas[-1]); assert len(fechas) == 15
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(300)
    print('errores', err); b.close()
