# Fallas menores de la auditoría del 25/12/2026: deshacer con cuadritos, notas, Excel pendiente, vuelos encimados,
# mismo número dos veces, cédula con puntos y aerolínea de carga.
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(500)
    pg.set_input_files('#fManning',APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(400); pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
    pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    r=pg.evaluate("()=>{const A=__acciones,a=__APP.rec.dias['05'].filas.find(f=>f.asig.length&&!f.fijo).asig[0];A.ajustarPosicion('05',a.fid,a.k,'antes|1');const x=JSON.stringify(__APP.rec.ajustes);A.cambio('05',d=>d.filas.forEach(f=>f.asig=f.asig.filter(z=>!(z.fid===a.fid&&z.k===a.k))));const y=JSON.stringify(__APP.rec.ajustes);window.__fid=a.fid;return [x,y]}")
    pg.click('#bDeshacer'); pg.wait_for_timeout(400); assert r[1]=='{}' and pg.evaluate("()=>JSON.stringify(__APP.rec.ajustes)")==r[0]
    assert pg.evaluate("()=>!!__APP.rec.vuelos['05'].find(v=>v.id===window.__fid).ajPiezas")
    # encimados: no cuentan como completos
    r=pg.evaluate("""()=>{const A=__acciones,v0=A.val('05').cont.completas,v=A.val('05'),pz=v.piezas;const ids=Object.keys(pz).filter(i=>pz[i].length);let a,b;o:for(a of ids)for(b of ids)if(a!==b&&pz[a][0].slots.filter(s=>pz[b][0].slots.includes(s)).length>2)break o;
      A.cambio('05',d=>{d.filas.forEach(f=>f.asig=f.asig.filter(z=>z.fid!==a&&z.fid!==b));const f=d.filas.find(f=>!f.horario&&!f.fijo&&!f.asig.length);f.asig=[{fid:a,k:1},{fid:b,k:1}]});const w=A.val('05');return [v0,w.cont.completas,w.alertas.filter(x=>/al mismo tiempo/.test(x)).length]}"""); print(r); assert r[1]<=r[0]-2 and r[2]==2
    pg.click('#bDeshacer')
    # notas
    pg.evaluate("()=>{__APP.reglas.personas={CLO:[{id:'a',nombre:'A',tipos:['TODO'],cedula:'1.144.000.111'}]};__APP.rec.prog={celdas:{a:{'2026-11-05':{t:'D',auto:true,nota:'cita medica'}}}}}")
    assert pg.evaluate("async()=>{await __prog.ubicarOptimo(5);return __APP.rec.prog.celdas.a['2026-11-05'].nota}")=='cita medica'
    r=pg.evaluate("""()=>{const v=(id,e)=>({id,num:700,etd:e,need:SC.needDesdeTramos(e,SC.leerTramos('60-0:1').segs)}),vs=[v('x',600),v('y',1200)],dia={filas:[{asig:[],texto:{}}]};SC.piezas(vs[1])[0].slots.forEach(q=>dia.filas[0].texto[q]='JA-700');SC.convertirTextoEnPiezas(vs,dia);
      const R=p=>{const r=SC.buscarRegla({proyecto:p,destino:'BOG',etd:600},'CLO',__APP.reglas);return r?r.proyecto:null};return [dia.filas[0].asig.map(a=>a.fid),R('LATAM'),R('LATAM CARGO')]}"""); print(r); assert r==[['y'],'LATAM',None]
    print('errores',err); assert not err; b.close()
