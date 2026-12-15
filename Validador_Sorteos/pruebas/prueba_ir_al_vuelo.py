# Clic en un vuelo de la tabla del día: baja hasta su pieza en el sorteo y la hace destellar.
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
    pg.evaluate("()=>window.scrollTo(0,0)")
    fid=pg.evaluate("()=>{const f=[...document.querySelectorAll('#tVuelos tr.vuelo')].map(t=>t.dataset.fid).filter(id=>document.querySelector(`#tablero .fila [data-fid=\"${CSS.escape(id)}\"]`));return f[f.length-1]}")
    pg.click(f'#tVuelos tr[data-fid="{fid}"] td:first-child'); pg.wait_for_timeout(1200)
    r=pg.evaluate("(fid)=>{const el=document.querySelector(`#tablero .fila [data-fid=\"${CSS.escape(fid)}\"]`);const b=el.getBoundingClientRect();return {top:b.top,left:b.left,h:innerHeight,w:innerWidth,dest:el.classList.contains('destello'),marcado:__APP.marcado===fid}}",fid)
    print(fid, r); print('errores', err)
    assert r['marcado'] and r['dest'] and 0 <= r['top'] < r['h'] and 0 <= r['left'] < r['w']
    assert not err
    b.close()
print('ok')
