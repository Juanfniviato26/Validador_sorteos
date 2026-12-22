# Control de lectura de las copias de la base:
# - una columna agregada entre las horas del sorteo NO corre los vuelos (se lee por la hora del encabezado) y avisa;
# - una columna de hora borrada: esa hoja NO se lee y queda en rojo con el motivo;
# - programación: día sin fecha, cédula repetida y datos debajo del resumen quedan avisados;
# - recibo en Copias de la operación, señal en la barra y origen (hoja · fila · columna) al pasar el mouse.
import os, json
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PREP = """async(modo)=>{
  const A=__acciones, wb=new ExcelJS.Workbook();
  await wb.xlsx.load(await A.libroSorteo(['05','06','07'], false));
  const hcDe=ws=>{ let hc=null; ws.getRow(1).eachCell((c,i)=>{ if(String(c.value).toUpperCase()==='HORARIOS') hc=i; }); return hc; };
  const hoja=d=>wb.worksheets.find(w=>new RegExp('^0?'+(+d)+'$').test(w.name));
  if (modo==='mal') {
    const w6=hoja('06'), h6=hcDe(w6);
    w6.spliceColumns(h6+1+20, 0, ['NOTA','visto']);                 // columna agregada entre las horas, con datos
    const w7=hoja('07'), h7=hcDe(w7);
    w7.spliceColumns(h7+1+30, 1);                                  // columna de hora borrada
    const dup=wb.addWorksheet('05 (2)'); dup.getRow(1).getCell(1).value='HORARIOS';
  }
  const buf=await wb.xlsx.writeBuffer();
  const wp=new ExcelJS.Workbook(), sp=wp.addWorksheet('PROG_CLO');
  ["CODIGO EMPRESARIAL","CEDULA","APELLIDOS Y NOMBRE","CECO"].forEach((t,i)=>sp.getRow(2).getCell(i+1).value=t);
  for (let d=1; d<=30; d++) { if (modo==='mal' && d===10) continue; sp.getRow(1).getCell(9+d).value=new Date(Date.UTC(2026,10,d)); }
  sp.getRow(3).getCell(2).value='111'; sp.getRow(3).getCell(3).value='PEREZ LUIS'; sp.getRow(3).getCell(9+5).value='05:00 A 13:00';
  sp.getRow(4).getCell(2).value=modo==='mal'?'111':'222'; sp.getRow(4).getCell(3).value='RUIZ ANA'; sp.getRow(4).getCell(9+6).value='D';
  sp.getRow(6).getCell(3).value='TURNOS DISPONIBLES';
  if (modo==='mal') { sp.getRow(9).getCell(3).value='GOMEZ PEDRO'; sp.getRow(9).getCell(9+7).value='06:00 A 14:00'; }
  const bufP=await wp.xlsx.writeBuffer();
  window.__mod=(window.__mod||1000)+1;
  const mk=(b,name)=>({ name, async queryPermission(){return 'granted'}, async getFile(){ return new File([b], name, {lastModified: window.__mod}); } });
  A.OPER.cargado=__APP.rec.clave; A.OPER.h.sorteo=mk(buf,'SORTEO_CLO.xlsx'); A.OPER.h.prog=mk(bufP,'PROG_CLO.xlsx');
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
    # 1) copia limpia: lectura completa por posición = por hora
    assert pg.evaluate(PREP, 'bien')==[True,True]
    limpio=pg.evaluate("()=>JSON.stringify(__APP.rec.operacion.sorteo.dias['06'].map(f=>f.celdas))")
    R=pg.evaluate("()=>[__acciones.reciboLectura('sorteo'),__acciones.reciboLectura('prog')]")
    print('limpio', R[0]['corto'], '|', R[1]['corto'])
    assert R[1]['nivel']=='ok', R[1]
    assert not pg.evaluate("()=>__APP.rec.operacion.sorteo.control.errores.length")
    assert any('celdas' in str(x) or 'cuadritos' in x['html'] for x in R)
    # 2) copia con la estructura tocada
    assert pg.evaluate(PREP, 'mal')==[True,True]
    K=pg.evaluate("()=>__APP.rec.operacion.sorteo.control"); print(json.dumps(K, ensure_ascii=False)[:900])
    corrido=pg.evaluate("()=>JSON.stringify(__APP.rec.operacion.sorteo.dias['06'].map(f=>f.celdas))")
    assert corrido==limpio, 'la columna agregada corrió los cuadritos'
    assert any(a.get('dia')=='06' and 'agregada' in a['txt'] and 'no se leyó' in a['txt'] for a in K['avisos'])
    assert '07' not in pg.evaluate("()=>Object.keys(__APP.rec.operacion.sorteo.dias)")
    assert any(e['dia']=='07' and 'faltan las horas 07:30' in e['txt'] for e in K['errores'])
    assert any(i['hoja']=='05 (2)' for i in K['ignoradas'])
    KP=pg.evaluate("()=>__APP.rec.operacion.prog.control"); print(json.dumps(KP, ensure_ascii=False))
    assert any('del día 10' in e['txt'] for e in KP['errores'])
    assert any('cédula 111' in a['txt'] for a in KP['avisos']) and any('GOMEZ PEDRO' in a['txt'] for a in KP['avisos'])
    # señal en la barra y día sin leer con el motivo
    pg.click('[data-dia="07"]'); pg.wait_for_timeout(400); pg.click('[data-capa="oper"]'); pg.wait_for_timeout(500)
    assert pg.locator('.op-ctl.error').count()==1
    txt=pg.locator('#main').inner_text() if pg.locator('#main').count() else pg.content()
    assert 'no se pudo leer' in txt and '07:30' in txt
    # origen al pasar el mouse en el sorteo de la operación (día 06, columna agregada: la letra salta)
    pg.click('[data-dia="06"]'); pg.wait_for_timeout(600)
    t=pg.locator('#tablero .c[title*="Copia: hoja"]').first.get_attribute('title'); print(t)
    assert 'fila' in t and 'columna' in t
    t20=pg.locator('#tablero .c[data-s="20"][title*="Copia"]')
    if t20.count(): assert '(05:00)' in t20.first.get_attribute('title')
    # recibo en Copias de la operación
    pg.locator('.op-ctl').first.click(); pg.wait_for_timeout(400)
    caja=pg.locator('.op-ctl-caja').first.inner_text(); print(caja)
    assert 'Control de lectura' in caja and 'Hoja 07' in caja
    pg.click('#dlgPie button'); pg.wait_for_timeout(300)
    # programación: origen de la celda
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(500); pg.click('[data-capa="oper"][data-capat="prog"]'); pg.wait_for_timeout(500)
    tp=pg.locator('#audTabla td[title*="Copia: hoja PROG_CLO"]').first.get_attribute('title'); print(tp)
    assert 'fila 3' in tp and 'columna N' in tp
    assert pg.locator('.op-ctl.error').count()==1
    print('errores', err); assert not err
    b.close()
print('ok')
