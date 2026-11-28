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
    pg.screenshot(path='/home/claude/sorteo_app/pruebas/salidas/opt_antes.png')
    pass
    ev = """()=>{const V=__prog.validarProg(); const res={rojos:0,amar:0,ej:[]};
       for (const [k,x] of Object.entries(V.celdas)) for(const a of x.al){ if(a[0]==='rojo'){res.rojos++; if(res.ej.length<4) res.ej.push(k+' '+a[1]);} else res.amar++; }
       res.sinPersona=Object.values(V.pendientes).reduce((s,l)=>s+l.length,0); return res;}"""
    ev = """()=>{const V=__prog.validarProg(); const res={rojos:0,amar:0,ej:[]};
       for (const [k,x] of Object.entries(V.celdas)) for(const a of x.al){ if(a[0]==='rojo'){res.rojos++; if(res.ej.length<4) res.ej.push(k+' '+a[1]);} else res.amar++; }
       res.sinPersona=Object.values(V.pendientes).reduce((s,l)=>s+l.length,0); return res;}"""
    import time; t=time.time()
    pg.click('#bUbicar'); pg.wait_for_timeout(300); pg.select_option('#optSeg', '60'); pg.click('#dlgPie button.prim')
    pg.wait_for_function("()=>[...document.querySelectorAll('.toast')].some(x=>/lo mejor posible|opción rápida|No se pudo/.test(x.textContent))", timeout=200000)
    print('toast (%.0f s):' % (time.time() - t), [x for x in pg.evaluate("()=>[...document.querySelectorAll('.toast')].map(x=>x.textContent)") if 'turnos' in x or 'No se' in x])
    q = pg.evaluate("""()=>{const V=__prog.validarProg();const r={rojosAuto:0,h24:0,h12:0,percCiclo:0,percOk:0,ej:[]};
      for(const [k,x] of Object.entries(V.celdas)){const [pid,iso]=k.split('|');const c=x.inf.c||{};
        for(const a of x.al){ if(a[0]==='rojo'&&c.auto){r.rojosAuto++; if(r.ej.length<4) r.ej.push(k+' '+a[1]);}
          if(/24 h/.test(a[1]))r.h24++; if(/deben ser 12 h/.test(a[1])&&c.auto)r.h12++; if(/Percnota/.test(a[1])&&c.auto)r.percCiclo++; }}
      const ps=__prog.personas().filter(p=>__prog.esPercP(p));
      r.percnotas=ps.map(p=>V.cols.filter(i=>i>='2026-11-01').slice(0,12).map(i=>{const x=V.celdas[p.id+'|'+i].inf;return x.tipo==='D'?'L':x.t?((x.t.ini%1440)>=720?'N':'d'):'.'}).join(''));
      return r;}""")
    print('calidad:', q)
    print('deshacer:', pg.evaluate("()=>__APP.undo.length>0"))
    print('errores', err); b.close()
