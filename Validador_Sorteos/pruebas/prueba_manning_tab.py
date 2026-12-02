# Entrega 3: pestaña Manning (solo ver) con filtros de fechas, origen y proyecto; números iguales al sorteo.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas'); os.makedirs(SAL, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    pg.click('[data-dia="MAN"]'); pg.wait_for_timeout(500)
    n1 = V("()=>__APP.rec.vuelos['01'].length"); filas = pg.locator('.t-man tbody tr:not(.tot)').count(); print('día 1:', n1, 'filas', filas); assert filas == n1
    assert pg.locator('.t-man tr.tot').count() == 1
    # el total por cuadrito es la suma de v.need del día
    tot = V("()=>{const t=new Array(96).fill(0);for(const v of __APP.rec.vuelos['01'])if(!v.cancelado&&!v.excluido)(v.need||[]).forEach((n,s)=>t[s]+=n);return t}")
    vis = V("()=>[...document.querySelectorAll('.t-man tr.tot td.c')].map(td=>+td.textContent||0)"); assert vis == tot, 'total distinto'
    # un vuelo: la celda con borde es la de la salida
    etd = V("()=>{const v=__APP.rec.vuelos['01'].find(x=>x.codigo==='CM-247'||x.proyecto==='COPA');return [v.codigo,v.etdTxt,v.etd]}"); print('vuelo:', etd)
    pg.screenshot(path=os.path.join(SAL, 'manning_tab.png'))
    # filtro de proyecto y rango de fechas
    pg.click('[data-manproy="COPA"]'); pg.wait_for_timeout(300)
    assert all('COPA' == t for t in pg.locator('.t-man tbody tr:not(.tot) td:nth-child(3)').all_inner_texts())
    pg.select_option('#manHasta', '07'); pg.wait_for_timeout(400)
    copa7 = V("()=>['01','02','03','04','05','06','07'].reduce((n,d)=>n+__APP.rec.vuelos[d].filter(v=>v.proyecto==='COPA').length,0)")
    f = pg.locator('.t-man tbody tr:not(.tot)').count(); print('COPA 1-7:', copa7, f); assert f == copa7 and pg.locator('.t-man tr.tot').count() == 0
    pg.click('[data-manproy="WINGO"]'); pg.wait_for_timeout(300)
    cw = V("()=>['01','02','03','04','05','06','07'].reduce((n,d)=>n+__APP.rec.vuelos[d].filter(v=>v.proyecto==='COPA'||v.proyecto==='WINGO').length,0)")
    f2 = pg.locator('.t-man tbody tr:not(.tot)').count(); print('COPA + WINGO:', cw, f2); assert f2 == cw
    pg.click('[data-manproy=""]'); pg.wait_for_timeout(300); assert pg.locator('[data-manproy=""].act').count() == 1
    assert pg.locator('[data-manorig]').count() >= 1 and pg.locator('[data-manorig].act').count() == 1
    print('errores', err); assert not err
    b.close()
print('ok')
