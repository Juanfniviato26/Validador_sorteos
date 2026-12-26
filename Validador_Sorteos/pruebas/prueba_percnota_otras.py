# Percnota de COPA 22:00 a 10:00: hasta que sale su avión (07:00) solo lleva COPA; desde ahí, vuelos de cualquier aerolínea.
import os, tempfile, datetime as dt
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); T=tempfile.mkdtemp()+'/m.xlsx'
wb=load_workbook(APP+'/pruebas/datos/manning_clo_nov.xlsx'); ws=wb.active
rs=[r for r in ws.iter_rows(min_row=2) if r[0].value==dt.datetime(2026,11,5) and r[2].value=='COPA']; print([(r[1].value,r[3].value) for r in rs])
[r for r in rs if r[1].value==322][0][3].value=dt.time(7,0); wb.save(T)   # la primera de COPA en la mañana; el CM-842 sale a las 08:46
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(500); pg.set_input_files('#fManning',T); pg.wait_for_timeout(3000)
    pg.evaluate("()=>{__APP.reglas.fijos ||= {};__APP.reglas.fijos.CLO=[{id:'pc',tipo:'PERC',etiqueta:'PER CM',cubre:'COPA',inicio:'22:00',fin:'10:00',cantidad:1,dias:[true,true,true,true,true,true,true]}];(__APP.reglas.fijosPropios ||= {}).CLO=true;__acciones.abrirRegistro(__APP.rec,'05')}"); pg.wait_for_timeout(500)
    F="()=>{const d=__APP.rec.dias['05'],vs=__APP.rec.vuelos['05'],v=__acciones.val('05');return d.filas.filter(f=>f.fijo).map(f=>[f.marca,f.horario,f.asig.map(a=>{const x=vs.find(z=>z.id===a.fid);return [x.codigo,v.piezas[a.fid].find(q=>q.k===a.k).ini*15]})])}"
    print(pg.evaluate(F))
    # a mano por el editor de validación: un vuelo de otra aerolínea antes de las 07:00 no cuenta; después sí
    R=pg.evaluate("""()=>{const A=__acciones,d='05',vs=__APP.rec.vuelos[d].filter(v=>!v.excluido&&v.proyecto!=='COPA'),pz=v=>SC.piezas(v),f=__APP.rec.dias[d].filas.find(f=>f.fijo&&f.marca==='ANTERIOR');
      const cabe=v=>pz(v).find(p=>p.fin*15<600), antes=vs.find(v=>cabe(v)&&cabe(v).ini*15<420), desp=vs.find(v=>cabe(v)&&cabe(v).ini*15>=420);
      const pr=v=>{f.asig=[{fid:v.id,k:cabe(v).k}];A.abrirRegistro(__APP.rec,d);const r=__acciones.val(d);const pend=r.pendientes.some(p=>p.fid===v.id&&p.k===cabe(v).k);__APP.rec.dias[d].filas.find(x=>x.id===f.id).asig=[];return [v.codigo,v.etdTxt,pend]};
      const h=SC.leerHorario(f.horario,true,__APP.rec.cfg);const o=[SC.salidaPercnota(f.fijo,h,__APP.rec.vuelos[d]),antes?pr(antes):null,desp?pr(desp):null];const f2=__APP.rec.dias[d].filas.find(f=>f.fijo&&!f.marca);o.push(SC.salidaPercnota(f2.fijo,SC.leerHorario(f2.horario,false,__APP.rec.cfg),__APP.rec.vuelos[d]));A.abrirRegistro(__APP.rec,d);return o}""")
    print(R); assert R[0]==420 and R[1][2] is True and R[2][2] is False and R[3] is None
    # la ubicación automática llena el tiempo que sobra
    pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim'); pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    q=pg.evaluate(F); print(q); m=[x for x in q if x[0]=='ANTERIOR'][0][2]
    assert any(c.startswith('CM') for c,_ in m) and any(not c.startswith('CM') and i>=420 for c,i in m) and all(c.startswith('CM') or i>=420 for c,i in m)
    assert not pg.evaluate("()=>__acciones.val('05').alertas.some(a=>/puesto fijo/.test(a))")
    print('errores',err); b.close()
