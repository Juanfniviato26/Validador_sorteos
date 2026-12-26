# Proteger el trabajo (capítulo 43): recargar el manning, dos archivos, congelada, importar reglas y respaldo.
import os, json, tempfile, datetime as dt
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); NOV=APP+'/pruebas/datos/manning_clo_nov.xlsx'; T=tempfile.mkdtemp()
# manning con 36 vuelos del día 5 corridos 5 min, y el mes partido en dos (el 16 viene en los dos)
wb=load_workbook(NOV); ws=wb.active; n=0
for r in ws.iter_rows(min_row=2):
    if r[0].value==dt.datetime(2026,11,5) and isinstance(r[3].value,dt.time): r[3].value=(dt.datetime.combine(dt.date(2026,11,5),r[3].value)+dt.timedelta(minutes=5)).time(); n+=1
wb.save(T+'/v2.xlsx')
def parte(nombre, fn):
    wb=load_workbook(NOV); ws=wb.active; rs=[r[0].row for r in ws.iter_rows(min_row=2) if r[0].value and not fn(r[0].value.day)]
    ws.delete_rows(min(rs),len(rs)); wb.save(T+'/'+nombre)
parte('m1.xlsx',lambda d:d<16); parte('m2.xlsx',lambda d:d>=16); parte('m3.xlsx',lambda d:d>=15)
json.dump({"reglas":[{"base":"CLO","proyecto":"COPA","destino":"TODOS","tramos":"180-0:4"}],"conteoA":True},open(T+'/reglas.json','w'))
with sync_playwright() as p:
    b=p.chromium.launch(); err=[]
    def nueva():
        pg=b.new_context(viewport={'width':1440,'height':900}).new_page(); pg.on('pageerror',lambda e:err.append(str(e))); pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(600); return pg
    def pie(pg,i): pg.locator('#dlgPie button').nth(i).click(); pg.wait_for_timeout(1500)
    def carga(pg,f): pg.set_input_files('#fManning',f); pg.wait_for_timeout(3000)
    ab=lambda pg: pg.evaluate("document.querySelector('#dlg').open")
    cont=lambda pg: pg.evaluate("()=>{const c=__acciones.val('05').cont;return [c.completas,c.vuelos,c.piezasPendientes]}")
    PER="()=>{__APP.reglas.personas={CLO:[{id:'a',nombre:'ANA RUIZ',cedula:'1',tipos:['TODO']}]};__APP.rec.prog={celdas:{a:{'2026-11-05':{t:'08:00 A 16:00'}}}};__APP.reglas.aud={CLO:{modo:2}}}"
    pg=nueva(); carga(pg,NOV)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(400); pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
    pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000); pie(pg,0)
    antes=cont(pg); assert antes[2]==0; pg.evaluate(PER)
    # una novedad aplicada a un vuelo que va a cambiar de hora
    pg.evaluate("()=>{const v=__APP.rec.vuelos['05'].find(v=>v.codigo==='P5-7651')||__APP.rec.vuelos['05'].find(v=>v.codigo.startsWith('P5')&&!v.excluido);window.__c=v.codigo;__APP.rec.novedades=[{id:'n',fuente:'WINGO',archivo:'w',aplicado:'2026-11-01T00:00:00Z',cambios:[{tipo:'CANCELADO',dia:'05',id:v.id,codigo:v.codigo}]}]}")
    pg.evaluate("()=>__acciones.abrirRegistro(__APP.rec)")
    base=cont(pg)
    # 1. recargar con otra hora: los vuelos conservan su puesto y la novedad
    carga(pg,T+'/v2.xlsx'); pie(pg,2); assert ab(pg) and 'cambiaron de hora' in pg.locator('#dlgCuerpo').inner_text(); print(pg.locator('#dlgCuerpo').inner_text()[:200]); pie(pg,0)
    d=cont(pg); print('antes',antes,base,'después',d); assert d[2]<=3 and d[0]>=d[1]-2
    assert pg.evaluate("()=>__APP.rec.vuelos['05'].filter(v=>v.cancelado).length")==1
    assert not pg.evaluate("()=>__acciones.val('05').alertas.some(a=>/ya no están en el manning/.test(a))")
    # deshacer la carga
    pg.evaluate("()=>document.querySelector('#bDeshacer').click()"); pg.wait_for_timeout(1500)
    assert cont(pg)==base and pg.evaluate("()=>__APP.rec.vuelos['05'].some(v=>v.etdTxt==='15:10')")
    # 2. importar reglas: el personal y la auditoría se quedan; se puede deshacer
    nr=pg.evaluate("()=>__APP.reglas.reglas.length"); pg.set_input_files('#fReglas',T+'/reglas.json'); pg.wait_for_timeout(500); pie(pg,1)
    assert pg.evaluate("()=>[__APP.reglas.reglas.length,__APP.reglas.personas.CLO.length,__APP.reglas.aud.CLO.modo]")==[1,1,2]
    pg.evaluate("()=>document.querySelector('#bDeshacer').click()"); pg.wait_for_timeout(500); assert pg.evaluate("()=>__APP.reglas.reglas.length")==nr
    # 3. importar un sorteo se puede deshacer; congelada no se cambia
    XL="async()=>{const w=new ExcelJS.Workbook(),s=w.addWorksheet('05');s.getRow(1).values=['CONCECUTIVO','NOMBRE','HORARIOS'];s.getRow(2).values=['1','','08:00 A 16:00'];const b=await w.xlsx.writeBuffer();__acciones.importarSorteo(new File([b],'o.xlsx'))}"
    pg.evaluate(XL); pg.wait_for_timeout(700); pie(pg,1); assert cont(pg)!=base; pg.evaluate("()=>document.querySelector('#bDeshacer').click()"); pg.wait_for_timeout(900); assert cont(pg)==base
    pg.evaluate("async()=>{__APP.rec.congelada={fecha:'2026-11-01T00:00:00Z',origen:''};await __acciones.DB.put(__APP.rec)}")
    pg.evaluate(XL); pg.wait_for_timeout(700); assert not ab(pg) and cont(pg)==base
    carga(pg,T+'/v2.xlsx'); assert 'congelada' in pg.locator('#dlgCuerpo').inner_text(); pie(pg,0); assert cont(pg)==base
    pg.evaluate("async()=>{delete __APP.rec.congelada;await __acciones.DB.put(__APP.rec)}")
    # 4. empezar de cero dice todo lo que borra y se deshace
    carga(pg,NOV); assert 'programación de personas' in pg.locator('#dlgCuerpo').inner_text(); pie(pg,1); assert not pg.evaluate("()=>!!__APP.rec.prog")
    pg.evaluate("()=>document.querySelector('#bDeshacer').click()"); pg.wait_for_timeout(1500); assert pg.evaluate("()=>Object.keys(__APP.rec.prog.celdas)")==['a']
    # 5. respaldo con personal en otro equipo, donde ANA ya existe con otra identidad
    pg.click('#bArchivo'); 
    with pg.expect_download() as dl: pg.click('[data-acc="respaldo"]')
    dl.value.save_as(T+'/r.json')
    q=nueva(); q.evaluate("()=>{__APP.reglas.personas={CLO:[{id:'zz',nombre:'ANA RUIZ',cedula:'1',tipos:['TODO']}]}}")
    q.set_input_files('#fRespaldo',T+'/r.json'); q.wait_for_timeout(2000)
    assert q.evaluate("()=>[Object.keys(__APP.rec.prog.celdas),__APP.reglas.personas.CLO.length,__acciones.activas().length,!!__APP.rec.equipo]")==[['zz'],1,1,False]
    # 6. dos archivos del mismo mes: se juntan; con un día repetido pregunta
    q=nueva(); carga(q,[T+'/m1.xlsx',T+'/m2.xlsx']); q.wait_for_timeout(1500)
    if ab(q): print(q.locator('#dlgCuerpo').inner_text()[:200])
    assert q.evaluate("()=>Object.values(__APP.rec.vuelos).flat().length")==1061
    q=nueva(); carga(q,[T+'/m1.xlsx',T+'/m3.xlsx']); assert 'más de un archivo' in q.locator('#dlgCuerpo').inner_text() and 'día 15' in q.locator('#dlgCuerpo').inner_text(); pie(q,1); q.wait_for_timeout(1500)
    assert q.evaluate("()=>Object.values(__APP.rec.vuelos).flat().length")==1061
    print('errores',err); assert not err; b.close()
