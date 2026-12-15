# "Fuera de turno" dice cuántas posiciones y cuántos cuadritos, y en qué fila (no da a entender que todo el vuelo está fuera).
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(500)
    pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
    pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000)
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    # recortar en media hora el turno de la fila que tiene CM-322 para que su último cuadrito quede fuera
    r=pg.evaluate("""()=>{const v=__acciones.val('05'),dia=__APP.rec.dias['05'];const fl=__APP.rec.vuelos['05'].find(x=>x.codigo==='CM-322');
      const i=dia.filas.findIndex((f,r)=>v.filas[r]&&v.filas[r].celdas.some(c=>c.fids.includes(fl.id))&&!f.fijo);return [i,dia.filas[i].horario,fl.etdTxt]}""")
    print(r)
    i=r[0]; nh='00:00 A 04:30'
    pg.evaluate("([i,h])=>__acciones.cambio('05',dd=>{dd.filas[i].horario=h;delete dd.filas[i].horAuto})",[i,nh]); pg.click('[data-dia="06"]'); pg.click('[data-dia="05"]'); pg.wait_for_timeout(500)
    est=pg.evaluate("()=>{const v=__acciones.val('05');const fl=__APP.rec.vuelos['05'].find(x=>x.codigo==='CM-322');return [v.infoV[fl.id].estado, v.alertas.filter(a=>a.includes('CM-322'))]}")
    print(est); print('errores', err)
    assert est[0] == '✖ Fuera de turno: 1 posición, 2 cuadritos (fila 1, desde las 04:30)', est
    assert est[1] and 'fuera del turno de la persona: 1 posición, 2 cuadritos' in est[1][0]
    assert not err
    b.close()
print('ok')
