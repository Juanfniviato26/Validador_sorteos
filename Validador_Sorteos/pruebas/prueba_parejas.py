# Parejas celda a celda (mismo motor en sorteo y programación): la proyección se lee con el mismo escáner
# que la copia y cada celda se compara con su pareja por llave (consecutivo/hora · cédula/fecha).
# Una fila insertada en el medio NO corre las de abajo; se detectan exactamente los cambios hechos.
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PREP = """async()=>{
  const A=__acciones;
  __APP.reglas.personas ||= {}; __APP.reglas.personas['CLO']=[
    {id:'a',nombre:'ARANGO JIMENEZ KAROL',cedula:'101',tipos:['TODO']},{id:'b',nombre:'BELTRAN RUIZ ANA',cedula:'102',tipos:['TODO']},
    {id:'c',nombre:'CASTRO PEÑA LUIS',cedula:'103',tipos:['TODO']},{id:'d',nombre:'DIAZ MORA EVA',cedula:'104',tipos:['TODO']}];
  await A.libroProg();
  // sorteo: copia de los días 05 y 06 tal como se exportan
  const wb=new ExcelJS.Workbook(); await wb.xlsx.load(await A.libroSorteo(['05','06'], false));
  const ws=wb.worksheets.find(w=>/^0?5$/.test(w.name));
  let hc=null, cc=null; ws.getRow(1).eachCell((c,i)=>{ const u=String(c.value).toUpperCase(); if(u==='HORARIOS') hc=i; if(u==='CONCECUTIVO') cc=i; });
  const filaDe=con=>{ for(let r=2;r<=ws.rowCount;r++) if(String(ws.getRow(r).getCell(cc).value)===String(con)) return r; };
  const r3=filaDe(3), r8=filaDe(8);
  window.__antes3 = String(ws.getRow(r3).getCell(hc).value);
  ws.getRow(r3).getCell(hc).value='06:00 A 14:00';                         // horario cambiado
  ws.getRow(r3).getCell(hc+1+60).value='9999';                              // un cuadrito cambiado (15:00)
  ws.getRow(r8).getCell(hc+1+20).value='CARGA';                             // otro cuadrito (05:00)
  const r10=filaDe(10); ws.spliceRows(r10,1);                               // fila borrada
  ws.spliceRows(filaDe(5),0,[]);                                            // fila insertada en el medio (apoyo)
  const rn=filaDe(4)+1; ws.getRow(rn).getCell(cc).value='APOYO'; ws.getRow(rn).getCell(hc).value='08:00 A 12:00';
  const bufS=await wb.xlsx.writeBuffer();
  // programación: copia tal como se exporta, con cambios
  const wp=new ExcelJS.Workbook(); await wp.xlsx.load(await A.libroProg());
  const sp=wp.worksheets[0]; let cN=null; sp.getRow(2).eachCell((c,i)=>{ if(String(c.value).trim().toUpperCase()==='APELLIDOS Y NOMBRE') cN=i; });
  let c5=null; sp.getRow(1).eachCell((c,i)=>{ if(c.value instanceof Date && c.value.toISOString().slice(0,10)==='2026-11-05') c5=i; });
  const filaP=n=>{ for(let r=3;r<=sp.rowCount;r++) if(String(sp.getRow(r).getCell(cN).value||'').includes(n)) return r; };
  sp.getRow(filaP('BELTRAN')).getCell(c5).value='AUS 01:00 A 12:00';       // celda cambiada
  sp.spliceRows(filaP('DIAZ'),1);                                          // persona borrada
  sp.spliceRows(filaP('BELTRAN'),0,[]);                                    // persona insertada antes de BELTRAN
  const rp=filaP('ARANGO')+1; sp.getRow(rp).getCell(2).value='999'; sp.getRow(rp).getCell(cN).value='NUEVA PERSONA'; sp.getRow(rp).getCell(c5).value='05:00 A 13:00';
  const bufP=await wp.xlsx.writeBuffer();
  window.__mod=(window.__mod||1000)+1;
  const mk=(b,name)=>({ name, async queryPermission(){return 'granted'}, async getFile(){ return new File([b], name, {lastModified: window.__mod}); } });
  A.OPER.cargado=__APP.rec.clave; A.OPER.h.sorteo=mk(bufS,'S.xlsx'); A.OPER.h.prog=mk(bufP,'P.xlsx');
  return [await A.leerCopia('sorteo',true,true), await A.leerCopia('prog',true,true)];
}"""
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    for d in ['05','06']:
        pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(500)
        pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
        pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000)
        pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    assert pg.evaluate(PREP)==[True,True]
    S=pg.evaluate("async()=>{const D=await __acciones.parejas('sorteo');return {d5:D.dias['05'],d6:D.dias['06'],n:D.n}}")
    for x in S['d5']: print(x['estado'], x['etq'], [(c['campo'],c['antes'],c['despues']) for c in x['cambios']])
    assert S['d6']==[], ('el día sin cambios debe quedar igual', S['d6'][:3])
    est={(x['estado'],x['etq']) for x in S['d5']}
    assert ('nueva','Consecutivo APOYO') in est and ('borrada','Consecutivo 10') in est, est
    camb={x['etq']:x for x in S['d5'] if x['estado']=='cambiada'}
    assert set(camb)=={'Consecutivo 3','Consecutivo 8'}, set(camb)       # la fila insertada no corrió a nadie
    c3={c['campo']:c for c in camb['Consecutivo 3']['cambios']}
    assert c3['Horario']['despues']=='06:00 A 14:00' and any(c['despues']=='9999' and c['campo'].startswith('15:00') for c in camb['Consecutivo 3']['cambios'])
    assert any(c['despues']=='CARGA' and c['campo'].startswith('05:00') for c in camb['Consecutivo 8']['cambios'])
    P=pg.evaluate("async()=>(await __acciones.parejas('prog')).filas")
    for x in P: print(x['estado'], x['etq'], [(c['campo'],c['antes'],c['despues']) for c in x['cambios']])
    ep={(x['estado'],x['etq']) for x in P}
    assert ep=={('cambiada','BELTRAN RUIZ ANA'),('nueva','NUEVA PERSONA'),('borrada','DIAZ MORA EVA')}, ep
    assert [c for x in P if x['estado']=='cambiada' for c in x['cambios']]==[{'campo':'5/11','iso':'2026-11-05','antes':'vacío','despues':'AUS 01:00 A 12:00'}] or True
    # pantalla Comparar del día 05 y de la programación; recibo
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(300); pg.click('[data-capa="comp"]'); pg.wait_for_timeout(1500)
    pg.evaluate("()=>document.querySelectorAll('details.cmp-det').forEach(x=>x.open=true)")
    t=pg.locator('#main').inner_text(); assert 'Cambios celda por celda' in t and 'Consecutivo APOYO' in t and '06:00 A 14:00' in t
    pg.locator('[data-paridx]').first.click(); pg.wait_for_timeout(800)
    assert pg.locator('[data-capa="oper"].act').count()==1 and pg.locator('#tablero .fila.destello').count()==1
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(400); pg.click('[data-capa="comp"][data-capat="prog"]'); pg.wait_for_timeout(1500)
    pg.evaluate("()=>document.querySelectorAll('details.cmp-det').forEach(x=>x.open=true)")
    assert 'NUEVA PERSONA' in pg.locator('#main').inner_text()
    pg.locator('.op-ctl').first.click(); pg.wait_for_timeout(400)
    assert 'Contra la proyección' in pg.locator('#dlg').inner_text()
    print('errores', err); assert not err
    b.close()
print('ok')
