# Proyección congelada: no se edita a mano (sorteo ni programación), las novedades sí se aplican, y se puede
# congelar desde una copia del historial (lo actual queda guardado como "Antes de congelar").
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(500)
    # copia del historial con el día 05 vacío de horarios en la fila 0
    pg.evaluate("()=>{__acciones.cambio('05',dd=>{dd.filas[0].horario='05:00 A 13:00';delete dd.filas[0].horAuto})}"); pg.wait_for_timeout(300)
    pg.evaluate("()=>{__APP.rec.hist.push({id:'h1',fecha:new Date().toISOString(),nota:'Enviada a la base',dias:JSON.parse(JSON.stringify(__APP.rec.dias))})}")
    # cambio posterior a mano (el que no debe quedar en la proyección)
    pg.evaluate("()=>{__acciones.cambio('05',dd=>{dd.filas[0].horario='06:00 A 14:00'})}"); pg.wait_for_timeout(300)
    assert pg.locator('#bCongelar').count()==1
    pg.click('#bCongelar'); pg.wait_for_timeout(300)
    pg.check('[name="cgDe"][value="h1"]'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(800)
    st=pg.evaluate("()=>({c:!!__APP.rec.congelada,h:__APP.rec.dias['05'].filas[0].horario,ant:__APP.rec.hist.some(x=>x.nota==='Antes de congelar')})"); print(st)
    assert st['c'] and st['h']=='05:00 A 13:00' and st['ant']
    assert pg.locator('.congelar-b.on').count()==1 and pg.locator('#bLimpiar[disabled]').count()==1
    # a mano: bloqueado
    pg.evaluate("()=>{__acciones.cambio('05',dd=>{dd.filas[0].horario='07:00 A 15:00'})}"); pg.wait_for_timeout(300)
    assert pg.evaluate("()=>__APP.rec.dias['05'].filas[0].horario")=='05:00 A 13:00'
    assert pg.evaluate("()=>[...document.querySelectorAll('.toast')].some(t=>t.textContent.includes('congelada'))")
    # programación: bloqueada
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(600)
    assert pg.locator('.congelar-b.on').count()==1
    # novedades: siguen disponibles
    pg.click('[data-dia="NOV"]'); pg.wait_for_timeout(400)
    assert pg.evaluate("()=>[...document.querySelectorAll('#main button[disabled]')].filter(b=>/Aplicar/.test(b.textContent)).length")==0
    # descongelar
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(400)
    pg.click('#bDescongelar'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    pg.evaluate("()=>{__acciones.cambio('05',dd=>{dd.filas[0].horario='07:00 A 15:00'})}"); pg.wait_for_timeout(300)
    assert pg.evaluate("()=>__APP.rec.dias['05'].filas[0].horario")=='07:00 A 15:00' and not pg.evaluate("()=>!!__APP.rec.congelada")
    print('errores', err); assert not err
    b.close()
print('ok')
