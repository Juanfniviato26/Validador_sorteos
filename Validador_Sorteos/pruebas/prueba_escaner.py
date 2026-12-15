# Escáner de la operación: lee tal cual la copia del sorteo (solo hojas con número) y de la programación,
# marca Revisar lo que no entiende, no relee si el archivo no cambió, y muestra la pestaña Operación.
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PREP = """async()=>{
  const A=__acciones, wb=new ExcelJS.Workbook();
  await wb.xlsx.load(await A.libroSorteo(['05'], false));
  const ws=wb.getWorksheet('05') || wb.worksheets.find(w=>/^0?5$/.test(w.name));
  let hc=null; ws.getRow(1).eachCell((c,i)=>{ if(String(c.value).toUpperCase()==='HORARIOS') hc=i; });
  // fila 2: horario sin la A; fila 3: vuelo que no está en el manning; fila 4: texto raro; una hoja duplicada que no se lee
  ws.getRow(2).getCell(hc).value='11:00 22:00';
  for (let s=86; s<90; s++) ws.getRow(3).getCell(hc+1+s).value='5477';
  ws.getRow(4).getCell(hc+1+40).value='XYZ';
  const dup=wb.addWorksheet('05-LO_REAL'); dup.getRow(1).getCell(1).value='HORARIOS';
  window.__bufS = await wb.xlsx.writeBuffer();
  // programación mínima de la base
  const wp=new ExcelJS.Workbook(), sp=wp.addWorksheet('PROG_CLO');
  const enc=["CODIGO EMPRESARIAL","CEDULA","APELLIDOS Y NOMBRE ","CECO","OBSERVACIONES","TIPO DE CONTRATO","GRUPO","POSICIÓN","HABILITACIONES/CURSOS"];
  enc.forEach((t,i)=>sp.getRow(2).getCell(i+1).value=t);
  ['2026-11-04','2026-11-05','2026-11-06'].forEach((iso,j)=>{ sp.getRow(1).getCell(10+j).value=new Date(iso+'T00:00:00Z'); });
  sp.getRow(3).getCell(3).value='PEREZ LUIS'; sp.getRow(3).getCell(10).value='D'; sp.getRow(3).getCell(11).value='AUS 01:00 A 12:00'; sp.getRow(3).getCell(12).value='11:00 22:00';
  sp.getRow(4).getCell(3).value='RUIZ ANA'; sp.getRow(4).getCell(10).value='05:00 A 13:30'; sp.getRow(4).getCell(11).value='VACACIONES';
  sp.getRow(7).getCell(3).value='TURNOS DISPONIBLES'; sp.getRow(7).getCell(10).value=5;
  window.__bufP = await wp.xlsx.writeBuffer();
  const mk=(buf,name,mod)=>({ name, async queryPermission(){return 'granted'}, async getFile(){ return new File([buf], name, {lastModified: window.__mod||mod}); } });
  window.__mod=1000;
  A.OPER.cargado=__APP.rec.clave; A.OPER.h.sorteo=mk(window.__bufS,'SORTEO_CLO.xlsx'); A.OPER.h.prog=mk(window.__bufP,'PROG_CLO.xlsx');
}"""
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(500)
    pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
    pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000)
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    pg.evaluate(PREP)
    ok=pg.evaluate("async()=>[await __acciones.leerCopia('sorteo',false,true), await __acciones.leerCopia('prog',false,true)]"); print('leídas', ok); assert ok==[True,True]
    again=pg.evaluate("async()=>await __acciones.leerCopia('sorteo',false,true)"); assert again is False   # no cambió: no relee
    op=pg.evaluate("()=>Object.keys(__APP.rec.operacion.sorteo.dias)"); print('días leídos', op); assert op==['05']
    I=pg.evaluate("()=>{const I=__acciones.interpretarDia('05');return {n:I.filas.length, rev:I.revisar.map(r=>r.txt)}}"); print(I)
    assert not any('RESUMEN' in t.upper() for t in I['rev']), 'leyó el resumen como filas'
    assert any('no tiene la A' in t for t in I['rev']) and any('"5477" no está en el manning' in t for t in I['rev']) and any('"XYZ" no se reconoce' in t for t in I['rev'])
    # pestaña Operación del día
    pg.click('[data-capa="oper"]'); pg.wait_for_timeout(500)
    # mismo diseño del sorteo: tablero con filas y cuadritos; lo de revisar va en la burbuja
    assert pg.locator('#tablero .fila').count()>5 and pg.locator('#tablero .c.b').count()>20 and pg.locator('#tVuelosOp tr').count()>5
    assert 'Novedades de la operación' in pg.locator('#bOpNov').inner_text()
    pg.click('#bOpNov'); pg.wait_for_timeout(300)
    assert pg.locator('#panelOper [data-opir]').count()>=3
    pg.locator('#panelOper [data-opir]').first.click(); pg.wait_for_timeout(1200)
    r=pg.locator('#panelOper [data-opir]').first.get_attribute('data-opir')
    assert 'destello' in (pg.locator(f'#tablero .fila[data-opfila="{r}"]').get_attribute('class') or '')
    # sugerencia de nombre: "Sí, es" se recuerda y quita el Revisar
    pg.evaluate("""()=>{ __APP.reglas.personas ||= {}; __APP.reglas.personas['CLO']=[{id:'z',nombre:'PEREZ GOMEZ LUIS CARLOS',tipos:['TODO']}];
      const f=__APP.rec.operacion.sorteo.dias['05'][1]; f.nombre='PEREZ'; __APP.rec.operacion.sorteo.leido=new Date().toISOString(); }""")
    pg.click('[data-capa="proy"]'); pg.wait_for_timeout(200); pg.click('[data-capa="oper"]'); pg.wait_for_timeout(400)
    if not pg.locator('#panelOper').count(): pg.click('#bOpNov'); pg.wait_for_timeout(300)
    assert pg.locator('#panelOper [data-nomsi]').count()>=1
    pg.locator('#panelOper [data-nomsi]').first.click(); pg.wait_for_timeout(400)
    assert pg.evaluate("()=>__APP.reglas.aliasNombres.CLO['PEREZ']")=='z' and pg.locator('#panelOper [data-nomsi]').count()==0
    # programación de la operación
    P=pg.evaluate("()=>{const X=__acciones.opProgPersonas();return X.filas.map(f=>[f.nombre,Object.fromEntries(Object.entries(f.celdas).map(([k,c])=>[k,c.tipo+(c.rev?'!':'')]))])}"); print(P)
    assert P[0][1]['2026-11-05']=='ausencia' and P[0][1]['2026-11-06']=='turno!' and P[1][1]['2026-11-05']=='ausencia' and len(P)==2
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(500); pg.click('[data-capa="oper"][data-capat="prog"]'); pg.wait_for_timeout(500)
    assert pg.locator('#gridP table.prog td.novedad').count()==2 and pg.locator('#gridP .op-rev').count()>=1   # mismo diseño de la programación
    # archivo cambiado: se vuelve a leer
    pg.evaluate("()=>{window.__mod=2000}")
    assert pg.evaluate("async()=>await __acciones.leerCopia('sorteo',false,true)") is True
    print('errores', err); assert not err
    b.close()
print('ok')
