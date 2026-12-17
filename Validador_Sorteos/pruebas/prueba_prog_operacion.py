# Programación de la operación (capítulo 38): grilla de Comparar con P/O y Excel con el resumen de la operación.
# Comparar contado (capítulo 37), sobre el mismo escenario de prueba_parejas.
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
  const cel=__APP.rec.prog.celdas; cel['a']={'2026-11-05':{t:'05:00 A 13:00'}}; cel['b']={'2026-11-05':{t:'14:00 A 22:00'}};
  // sorteo: copia de los días 05 y 06 tal como se exportan
  const wb=new ExcelJS.Workbook(); await wb.xlsx.load(await A.libroSorteo(['05','06'], false));
  const ws=wb.worksheets.find(w=>/^0?5$/.test(w.name));
  let hc=null, cc=null; ws.getRow(1).eachCell((c,i)=>{ const u=String(c.value).toUpperCase(); if(u==='HORARIOS') hc=i; if(u==='CONCECUTIVO') cc=i; });
  const filaDe=con=>{ for(let r=2;r<=ws.rowCount;r++) if(String(ws.getRow(r).getCell(cc).value)===String(con)) return r; };
  const r3=filaDe(3), r8=filaDe(8);
  window.__antes3 = String(ws.getRow(r3).getCell(hc).value);
  ws.getRow(r3).getCell(hc).value='06:00 A 14:00';                         // horario cambiado
  let cNomS=null; ws.getRow(1).eachCell((c,i)=>{ if(String(c.value).toUpperCase()==='NOMBRE') cNomS=i; });
  ws.getRow(r3).getCell(cNomS).value='KAROL ARANGO';                       // nombre corto en el sorteo de la operación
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
  sp.getRow(filaP('BELTRAN')).getCell(c5).value='AUS 01:00 A 12:00';       // ausente: su turno 14:00 A 22:00 lo hace ARANGO
  sp.getRow(filaP('ARANGO')).getCell(c5).value='14:00 A 22:00';            // ARANGO cambia al turno de BELTRAN
  sp.spliceRows(filaP('DIAZ'),1);                                          // persona borrada
  sp.spliceRows(filaP('BELTRAN'),0,[]);                                    // persona insertada antes de BELTRAN
  const rp=filaP('ARANGO')+1; sp.getRow(rp).getCell(2).value='999'; sp.getRow(rp).getCell(cN).value='NUEVA PERSONA'; sp.getRow(rp).getCell(c5).value='05:00 A 13:00';
  const colD=d=>{ let c=null; sp.getRow(1).eachCell((x,i)=>{ if(x.value instanceof Date && x.value.toISOString().slice(0,10)===`2026-11-${String(d).padStart(2,'0')}`) c=i; }); return c; };
  for (let d=10; d<=17; d++) sp.getRow(filaP('CASTRO')).getCell(colD(d)).value='05:00 A 17:00';   // 8 días seguidos de 12 h
  sp.getRow(filaP('ARANGO')).getCell(colD(20)).value='14:00 A 22:00'; sp.getRow(filaP('ARANGO')).getCell(colD(21)).value='05:00 A 13:00';   // 7 h de descanso
  const bufP=await wp.xlsx.writeBuffer();
  window.__mod=(window.__mod||1000)+1;
  const mk=(b,name)=>({ name, async queryPermission(){return 'granted'}, async getFile(){ return new File([b], name, {lastModified: window.__mod}); } });
  A.OPER.cargado=__APP.rec.clave; A.OPER.h.sorteo=mk(bufS,'S.xlsx'); A.OPER.h.prog=mk(bufP,'P.xlsx');
  return [await A.leerCopia('sorteo',true,true), await A.leerCopia('prog',true,true)];
}"""
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1440,'height':900},accept_downloads=True); pg=ctx.new_page(); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    for d in ['05','06']:
        pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(500)
        pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
        pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000)
        pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    assert pg.evaluate(PREP)==[True,True]
    D=pg.evaluate("async()=>{const D=await __acciones.datosOperProg(); return D.filas.map(f=>({n:f.nombre,mo:f.mo,mp:f.mp,sobreO:f.sobreO,eq:f.equidad}))}")
    g={x['n']:x for x in D}
    for x in D: print(x['n'], 'h',round(x['mo']['horas'],1),'t12',x['mo']['t12'],'seg',x['mo']['maxSeg'],'corr',x['mo']['corridos'],'cortos',x['mo']['cortos'],'sobre',x['sobreO'],x['eq'])
    c=g['CASTRO PEÑA LUIS']; assert c['mo']['t12']==8 and c['mo']['max12']==8 and c['mo']['corridos'][0]['dias']==8 and c['sobreO']>=1
    a=g['ARANGO JIMENEZ KAROL']; assert any(k['iso']=='2026-11-21' and k['horas']==7 for k in a['mo']['cortos'])
    assert g['BELTRAN RUIZ ANA']['mo']['aus']==1 and g['BELTRAN RUIZ ANA']['mp']['turnos']==1
    # grilla de Comparar: P/O y colores
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(400); pg.click('[data-capa="comp"][data-capat="prog"]'); pg.wait_for_timeout(1500)
    assert pg.locator('table.prog.prog-cmp').count()==1
    aus=pg.locator('#gridP td.cmp-aus').first; assert 'P: 14:00' in aus.inner_text() and 'O: AUS' in aus.inner_text() and 'Su turno lo hizo' not in aus.get_attribute('title')
    ar=pg.locator('#gridP tbody').first.locator('tr').nth(0).locator('td.op-cambia').first; t=ar.get_attribute('title'); print(t)
    assert 'Sorteo de la operación: consecutivo 3 · 06:00 A 14:00 · vuelos CM-322, P5-7456, P5-9999' in t and '✈ 3 vuelos' in ar.inner_text()
    assert pg.locator('#gridP td.cmp-nuevo').count()>=2 and pg.locator('#gridP td.cmp-turno').count()>=1
    igual=pg.locator('#gridP td.turno:not(.op-cambia)'); print('iguales', igual.count())
    pg.fill('#buscaProgCmp','arango'); pg.wait_for_timeout(200)
    vis=pg.locator('#gridP tbody').first.locator('tr:visible'); assert vis.count()==1 and 'ARANGO' in vis.first.inner_text() and pg.locator('#buscaProgCmpN').inner_text()=='1 de 4'
    pg.fill('#buscaProgCmp','pena luis'); pg.wait_for_timeout(200); assert 'CASTRO' in pg.locator('#gridP tbody').first.locator('tr:visible').first.inner_text()
    pg.fill('#buscaProgCmp',''); pg.wait_for_timeout(200); assert pg.locator('#gridP tbody').first.locator('tr:visible').count()==4
    pg.locator('#gridP td.cmp-aus').first.scroll_into_view_if_needed(); pg.screenshot(path='/tmp/cmp_prog.png')
    # Excel de la comparativa
    with pg.expect_download() as dl: pg.click('#bExcelCmp')
    ruta='/tmp/cmp_oper.xlsx'; dl.value.save_as(ruta)
    import openpyxl; wb=openpyxl.load_workbook(ruta); print(wb.sheetnames)
    for h in ['RESUMEN OPERACIÓN','PERSONAS OPERACIÓN','SOBRE EL TOPE','TURNOS 12 H','DESCANSO CORRIDO','DESCANSO CORTO','EQUIDAD OPERACIÓN','QUÉ PASÓ']: assert h in wb.sheetnames, h
    for r in wb['RESUMEN OPERACIÓN'].iter_rows(values_only=True): print(r)
    assert any(r[0]=='CASTRO PEÑA LUIS' and r[4]==8 for r in wb['DESCANSO CORRIDO'].iter_rows(values_only=True))
    assert list(wb['TURNOS 12 H'].iter_rows(min_row=2,values_only=True))[0][1]=='CASTRO PEÑA LUIS'
    print('errores', err); assert not err
    b.close()
print('ok')
