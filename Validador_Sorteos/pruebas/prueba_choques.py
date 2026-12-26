# Dos vuelos de una misma fila pueden compartir solo un cuadrito. Si se pisan más, el vuelo movido sale de la fila:
# se reubica en otra fila en turno o va a la bandeja. A mano se permite, pero avisa; y el Resumen del día lo muestra.
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUSCAR = """()=>{const dia=__APP.rec.dias['05'],vs=__APP.rec.vuelos['05'];
  const pz=id=>{const v=vs.find(x=>x.id===id);return v};
  for(const [r,f] of dia.filas.entries()){ if(f.fijo||f.marca==='ANTERIOR') continue;
    const ps=(f.asig||[]).map(a=>{const v=pz(a.fid);const p=SC.piezas(v).find(x=>x.k===a.k);return {fid:a.fid,k:a.k,ini:p.ini,fin:p.fin,cod:v.codigo}}).sort((a,b)=>a.ini-b.ini);
    for(let i=0;i+1<ps.length;i++){const A=ps[i],B=ps[i+1];const g=B.ini-A.fin-1; if(g>=0&&g<=3&&B.fin>A.fin+g+2) return {r,A,B,g};}}
  return null}"""
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(500)
    pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
    pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000)
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    x=pg.evaluate(BUSCAR); print('par', x); assert x
    r,A,B,g=x['r'],x['A'],x['B'],x['g']
    # 1) alargar A a mano hasta pisar 1 cuadrito de B: se queda, sin aviso
    for _ in range(g+1): pg.evaluate("([f,k])=>__acciones.ajustarPosicion('05',f,k,'despues|1')",[A['fid'],A['k']])
    pg.wait_for_timeout(300)
    c1=pg.evaluate("([r,f,k])=>{const dia=__APP.rec.dias['05'];const v={};for(const x of __APP.rec.vuelos['05'])v[x.id]=SC.piezas(x);return __acciones.cruceMaximo(dia.filas[r],f,k,v).n}",[r,A['fid'],A['k']])
    print('cruce 1', c1); assert c1==1
    assert not pg.evaluate("()=>[...document.querySelectorAll('.toast')].some(t=>t.textContent.startsWith('Ojo'))")
    assert pg.evaluate("()=>__acciones.choquesDia('05').length")==0
    # 2) un cuadrito más, a mano: se permite y avisa; el Resumen lo cuenta
    pg.evaluate("([f,k])=>__acciones.ajustarPosicion('05',f,k,'despues|1')",[A['fid'],A['k']]); pg.wait_for_timeout(300)
    t=pg.evaluate("()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).filter(t=>t.startsWith('Ojo'))"); print(t)
    assert t and B['cod'] in t[0] and '2 cuadritos (30 min)' in t[0]
    sigue=pg.evaluate("([r,f,k])=>__APP.rec.dias['05'].filas[r].asig.some(a=>a.fid===f&&a.k===k)",[r,A['fid'],A['k']]); assert sigue
    ch=pg.evaluate("()=>__acciones.choquesDia('05').map(x=>[x.r,x.a,x.b,x.n])"); print('resumen', ch)
    assert [r,A['cod'],B['cod'],2] in ch or [r,B['cod'],A['cod'],2] in ch
    assert pg.evaluate("()=>__acciones.datosResumen('05').rojo.filter(x=>x.t==='Tiene dos vuelos a la vez').length")>=1
    # 3) como si el cambio viniera de un tránsito o novedad: sale de la fila y se reubica o va a la bandeja
    res=pg.evaluate("([f])=>{const o=__acciones.resolverChoques(['05'],new Set([f]));return {re:o.reubicadas.map(x=>[x.k,x.de,x.a]),ba:o.bandeja.map(x=>[x.k,x.de])}}",[A['fid']]); print(res)
    assert len(res['re'])+len(res['ba'])==1
    fuera=pg.evaluate("([r,f,k])=>!__APP.rec.dias['05'].filas[r].asig.some(a=>a.fid===f&&a.k===k)",[r,A['fid'],A['k']]); assert fuera
    if res['re']:
        a=res['re'][0][2]
        c=pg.evaluate("([r,f,k])=>{const dia=__APP.rec.dias['05'];const v={};for(const x of __APP.rec.vuelos['05'])v[x.id]=SC.piezas(x);return __acciones.cruceMaximo(dia.filas[r],f,k,v).n}",[a,A['fid'],A['k']])
        assert c<=1 and a!=r
    assert pg.evaluate("()=>__acciones.choquesDia('05').length")==0
    print('errores', err); assert not err
    b.close()
print('ok')
