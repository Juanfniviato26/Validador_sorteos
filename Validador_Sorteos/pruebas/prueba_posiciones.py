# Nombres de las posiciones (pantalla, Excel y lectura) y tránsito en la ficha del vuelo con cuadritos por posición.
import os, base64
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1366,'height':800}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(500)
    pg.set_input_files('#fManning',APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    N=lambda c: pg.evaluate("c=>{const v=Object.values(__APP.rec.vuelos).flat().find(v=>!v.excluido&&v.codigo.startsWith(c[0])&&(!c[1]||SC.tipoDestino(v.destino,__APP.reglas.nacionales)===c[1]));return v&&SC.piezas(v).map(p=>__acciones.nombrePos(v,p.k))}",c)
    assert N(['P5','NACIONAL'])==['Rampa'] and N(['JA','NACIONAL'])==['Puerta','Rampa'] and N(['LA','ADZ'])==['Selección','Puerta','Rampa']
    assert N(['CM',None])==['Puerta','Rampa','Selección','Nivel'] and N(['JA','INTERNACIONAL'])==['Selección','Nivel','Puerta','Rampa']
    r=N(['W2F',None]); assert r and set(r)=={''}
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(400); assert 'Puerta' in pg.locator('#pool').inner_text()
    pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
    pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    t=pg.locator('#tablero').inner_text(); assert 'JA-5834 · Puerta' in t
    # Excel: inicial y número; W2F sin nombre queda igual. Al importarlo, cada persona recupera su misma posición
    X=pg.evaluate("""async()=>{const wb=new ExcelJS.Workbook();const b=await __acciones.libroSorteo(['05'],false);await wb.xlsx.load(b);const ws=wb.worksheets.find(w=>/^0?5$/.test(w.name));const s=new Set();ws.eachRow((r,i)=>{if(i>1)r.eachCell((c,j)=>{if(j>11&&typeof c.value==='string')s.add(c.value)})});
      const antes=JSON.stringify(__APP.rec.dias['05'].filas.map(f=>f.asig.map(a=>a.fid+a.k).sort()).filter(x=>x.length));__acciones.importarSorteo(new File([b],'s.xlsx'));window.__antes=antes;return [...s]}""")
    print(sorted(X)[:30]); assert {'P5834','R5834'}<=set(X) and not any(x.startswith('JA-') for x in X) and any(' // ' in x for x in X)
    pg.wait_for_timeout(1200); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(1200)
    assert pg.evaluate("()=>JSON.stringify(__APP.rec.dias['05'].filas.map(f=>f.asig.map(a=>a.fid+a.k).sort()).filter(x=>x.length))===window.__antes")
    # número compartido por dos aerolíneas ese día
    r=pg.evaluate("()=>{const vs=__APP.rec.vuelos['05'].filter(v=>!v.excluido),j=vs.find(v=>v.codigo==='JA-5834'),c=vs.find(v=>v.codigo==='CM-308'),n=c.num,k=c.codigo;c.num=5834;c.codigo='CM-5834';const x=__acciones.codigoExcel('05');const o=[x(j,1),x(c,2),SC.numerosCelda(x(j,1))];c.num=n;c.codigo=k;return o}"); assert r==['S JA-5834','R CM-5834',[5834]]
    # la copia vieja (JA-5834) y la nueva (P5834) dicen lo mismo
    assert pg.evaluate("()=>[__acciones.mismosVuelos('JA-5834','P5834'),__acciones.mismosVuelos('JA-5834 // CM-308','S308 // R5834'),__acciones.mismosVuelos('JA-5834','P5835')]")==[True,True,False]
    # tránsito sin aplicar, en la ficha
    pg.evaluate("""()=>{const v=__APP.rec.vuelos['05'].find(v=>v.codigo==='JA-5834');__acciones.ponerTransitos([{fecha:'2026-11-05',base:'CLO',reg:'CC-AXX',vuelo:v.vuelo,clave:'5834',llega:'5833',llegaDe:'BOG',sta:v.etd-85,std:v.etd,min:85,obs:'',nota:''}])}""")
    antes=pg.evaluate("()=>JSON.stringify(__APP.rec.dias['05'])")
    pg.evaluate("()=>{const f=__APP.rec.dias['05'].filas.findIndex(f=>f.asig.some(a=>a.fid.includes('5834')));__acciones.tarjetaVuelo('05',__APP.rec.vuelos['05'].find(v=>v.codigo==='JA-5834').id,1,f,300,120)}")
    c=pg.locator('.tarjeta-v'); t=c.inner_text(); print(t); assert 'CC-AXX' in t and '1:25' in t and 'Tránsito largo' in t and 'Puerta' in t and 'Rampa' in t and 'Todas' in t
    assert pg.evaluate("()=>JSON.stringify(__APP.rec.dias['05'])")==antes
    c.screenshot(path='/tmp/ficha.png'); pg.screenshot(path='/tmp/sorteo_pos.png')
    pg.click('.tarjeta-v [data-aj="todas|antes|1"]'); pg.wait_for_timeout(400); assert pg.evaluate("()=>Object.values(__APP.rec.ajustes).map(a=>a.antes)")==[1,1,1,1]
    pg.click('.tarjeta-v [data-aj="2|antes|-1"]'); pg.wait_for_timeout(400); assert pg.evaluate("()=>Object.keys(__APP.rec.ajustes).length")==3
    assert pg.evaluate("()=>{const v=__APP.rec.vuelos['05'].find(v=>v.codigo==='JA-5834');return [__acciones.nombrePos(v,1),__acciones.nombrePos(v,2)]}")==['Selección','Nivel']   # el nombre no cambia con los cuadritos
    # congelada: solo se mira
    pg.evaluate("()=>{__APP.rec.congelada={fecha:'2026-11-01'};__acciones.render();const v=__APP.rec.vuelos['05'].find(v=>v.codigo==='JA-5834');__acciones.tarjetaVuelo('05',v.id,1,0,300,120)}")
    assert 'CC-AXX' in c.inner_text() and pg.locator('.tarjeta-v [data-aj]').count()==0; pg.evaluate("()=>{delete __APP.rec.congelada;document.querySelectorAll('.tarjeta-v').forEach(x=>x.remove());__acciones.render()}")
    # ficha: cambiar un nombre y aviso de iniciales repetidas
    pg.evaluate("()=>__acciones.irAFicha('f-pos')"); pg.wait_for_timeout(500); pg.fill('[data-pos="2|0"]','Rueda'); pg.press('[data-pos="2|0"]','Tab'); pg.wait_for_timeout(500)
    assert 'saldrían iguales' in pg.locator('#f-pos').inner_text() and N(['JA','NACIONAL'])==['Rueda','Rampa']; pg.locator('#f-pos').screenshot(path='/tmp/fpos.png')
    pg.click('#bPosDef'); pg.wait_for_timeout(400); assert N(['JA','NACIONAL'])==['Puerta','Rampa']
    # barra de arriba: "Guardado" en un renglón
    assert pg.evaluate("()=>document.querySelector('#guardado').getBoundingClientRect().height")<24
    print('errores',err); assert not err; b.close()
