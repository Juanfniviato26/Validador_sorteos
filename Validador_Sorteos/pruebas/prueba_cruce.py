# Cruce sorteo–programación y ventana de detalle (capítulo 39).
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
    {id:'c',nombre:'CASTRO PEÑA LUIS',cedula:'103',tipos:['TODO']},{id:'e',nombre:'ESCOBAR SOLIS LINDA',cedula:'105',tipos:['TODO']},{id:'d',nombre:'DIAZ MORA EVA',cedula:'104',tipos:['TODO']}];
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
  ws.getRow(filaDe(6)).getCell(cNomS).value='LUIS CASTRO';                 // confirmado. BELTRAN queda en su fila de la proyección (14:00 A 22:00) con AUS en la programación
  window.__hor6 = String(ws.getRow(filaDe(6)).getCell(hc).value);
  ws.getRow(filaDe(7)).getCell(cNomS).value='LINDA ESCOBAR'; ws.getRow(filaDe(9)).getCell(cNomS).value='LINDA ESCOBAR';   // repetida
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
  sp.getRow(filaP('CASTRO')).getCell(colD(5)).value=window.__hor6;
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
    pg.evaluate("async()=>{await __acciones.parejas('sorteo'); await __acciones.parejas('prog');}")
    C=pg.evaluate("()=>{const C=__acciones.cruceDia('05'); return {n:C.n, sin:C.sinFila, est:Object.values(C.filas)}}"); print(C)
    n=C['n']; assert n['confirmado']==1 and n['distinto']==1 and n['novedad']==1 and n['repetido']==2
    assert any(x['nombre']=='NUEVA PERSONA' for x in C['sin'])
    # vuelo por número y hora: con dos candidatos gana el que cubre la franja
    ok=pg.evaluate("""()=>{ const A=__acciones; const vs=A.vuelosDelDia('05').filter(v=>!v.cancelado); const sl0=v=>{const s=[]; SC.piezas(v).forEach(p=>p.slots.forEach(x=>s.push(x))); return s}; const cv=vs.filter(v=>sl0(v).length); const a=cv[0], b=cv.find(v=>!sl0(v).some(x=>sl0(a).includes(x)));
       const sl=v=>{const s=[]; SC.piezas(v).forEach(p=>p.slots.forEach(x=>s.push(x))); return s};
       const sb=sl(b).find(x=>!sl(a).includes(x)), sa=sl(a).find(x=>!sl(b).includes(x)); return [A.elegirVuelo([a,b], sb)===b, A.elegirVuelo([a,b], sa)===a, A.elegirVuelo([b], 0)===b]; }""")
    print('elegirVuelo', ok); assert all(ok)
    # burbuja de la operación del día con los avisos del cruce
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(300); pg.click('[data-capa="oper"]'); pg.wait_for_timeout(600)
    pg.click('#bOpNov'); pg.wait_for_timeout(400)
    t=pg.locator('#panelOper').inner_text(); assert 'Cruce con la programación' in t and 'NUEVA PERSONA' in t and 'aparece 2 veces' in t
    # recibo
    pg.locator('.op-ctl').first.click(); pg.wait_for_timeout(400)
    assert 'Cruce sorteo–programación: 1 de' in pg.locator('#dlg').inner_text(); pg.click('#dlgPie button'); pg.wait_for_timeout(300)
    # ventana de detalle en Comparar de la programación
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(400); pg.click('[data-capa="comp"][data-capat="prog"]'); pg.wait_for_timeout(1500)
    celda=pg.locator('#gridP tbody').first.locator('tr').nth(0).locator('td.op-cambia').first
    tit=celda.get_attribute('title'); print(tit); assert 'consecutivo' not in tit.lower() and 'Clic para ver' in tit
    celda.click(); pg.wait_for_timeout(500)
    dl=pg.locator('#dlg').inner_text(); print(dl)
    assert 'Proyección' in dl and 'Operación' in dl and 'Vuelos que está cubriendo' in dl and 'Revisar' in dl and 'CM-322' in dl and '+ nuevo' in dl
    pg.screenshot(path='/tmp/detalle.png')
    pg.click('#dlgPie button:has-text("Ver en el sorteo del día")'); pg.wait_for_timeout(800)
    assert pg.evaluate("()=>__APP.dia")=='05' and pg.locator('[data-capa="oper"].act').count()==1 and pg.locator('#tablero .fila.destello').count()==1
    # cierre: horarios de la proyección contra los de la operación
    pg.click('[data-dia="RES"]'); pg.wait_for_timeout(500)
    with pg.expect_download() as dl: pg.click('#bCierre')
    ruta='/tmp/cierre_cruce.xlsx'; dl.value.save_as(ruta)
    import openpyxl; wb=openpyxl.load_workbook(ruta); print(wb.sheetnames); assert 'PROY. VS OPER. (TURNOS)' in wb.sheetnames and 'TURNOS DEL PLAN' in wb.sheetnames
    T=[r for r in wb['PROY. VS OPER. (TURNOS)'].iter_rows(min_row=2, values_only=True) if r[1]]
    for r in T: print(r)
    assert any(r[0]=='Martes' and r[1]=='Solo en la operación' and r[2]=='05:00 A 17:00' and r[7]=='Agregar al plan' and 'personas extra' in r[6] for r in T)
    assert any(r[1]=='Solo en la operación' and r[7]=='Vigilar' for r in T)
    print('errores', err); assert not err
    b.close()
print('ok')
