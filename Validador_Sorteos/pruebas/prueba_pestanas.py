# Pestañas en el orden del trabajo, Generar manning dentro del Itinerario, tope por semana y "AUS" como ausencia.
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    tabs=pg.evaluate("()=>[...document.querySelectorAll('#dias .dia-t.res[data-dia]')].map(b=>b.dataset.dia)"); print(tabs)
    assert tabs==['ITI','MAN','NOV','TRA','PROG','RES','AUD','REG'], tabs
    assert pg.locator('[data-dia="GEN"]').count()==0
    pg.click('[data-dia="ITI"]'); pg.wait_for_timeout(500)
    assert pg.locator('#genIti #bGenArchivo').count()==1 and pg.locator('#tIti tr').count()>10
    # el menú Archivo → Generar manning lleva al Itinerario
    pg.click('[data-dia="RES"]'); pg.wait_for_timeout(300)
    pg.evaluate("()=>{__APP.dia='GEN'}"); pg.click('[data-dia="REG"]'); pg.wait_for_timeout(200)
    pg.evaluate("()=>document.querySelector('#bArchivo').click()"); pg.click('[data-acc="generar"]'); pg.wait_for_timeout(400)
    assert pg.evaluate("()=>__APP.dia")=='ITI' and pg.locator('#genIti[open] #bGenArchivo').count()==1
    # tope por semana: 42 por defecto y se guarda
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(600)
    assert pg.locator('#cfgTopeH').count()==0 and pg.input_value('#cfgTope')=='apagado'; pg.click('#detReglas summary'); pg.select_option('#cfgTope','semana'); pg.wait_for_timeout(400)  # con el tope apagado no se pide
    assert pg.input_value('#cfgTopeH')=='42'
    pg.fill('#cfgTopeH','44'); pg.dispatch_event('#cfgTopeH','change'); pg.wait_for_timeout(400)
    assert pg.evaluate("()=>__APP.reglas.aud.CLO.limites.topeSemana")==44
    print('errores', err); assert not err
    b.close()
print('ok')
