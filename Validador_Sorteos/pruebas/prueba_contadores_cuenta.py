# Contadores: cuentan posiciones asignadas (como la revisión a mano), marcan aparte a quien se monta 15 min entre dos vuelos
# y cuentan las posiciones puestas sobre percnota, carga o terna.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(500)
    pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
    pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')", timeout=90000)
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    assert V("()=>__acciones.val('05').pendientes.length") == 0
    t36 = pg.locator('#planDia [data-cds="36"]').get_attribute('title'); print(t36)
    assert 'posiciones cubiertas 14' in t36 and 'personas en turno de vuelos 10' in t36 and 'montado' in t36 and 'faltan' not in t36
    k = pg.locator('#planDia .cd-k').nth(2).inner_text(); assert k.split('\n')[1] == '0', k
    assert pg.locator('#planDia em.mo').count() == 96 and pg.locator('#planDia .cd-ley i.mo').count() == 1
    # con una percnota de todas las aerolíneas (05:00 a 17:00), la ubicación automática le pone posiciones: siguen contando como cubiertas
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    pg.click('#bAddPerc'); pg.wait_for_timeout(200)
    nf = pg.locator('#tFijos tr[data-f]').count(); fx = lambda k: f'#tFijos tr[data-f="{nf - 1}"] [data-k="{k}"]'
    pg.select_option(fx('cubre'), '*'); pg.wait_for_timeout(200)
    for k, h in [('inicio', '05:00'), ('fin', '17:00')]: pg.fill(fx(k), h); pg.dispatch_event(fx(k), 'change'); pg.wait_for_timeout(150)
    pg.click('[data-dia="09"]'); pg.wait_for_timeout(500)
    res = V("async()=>__acciones.ubicarVuelosDia('09',12)"); print('fijos usados:', res['fijos']); assert res['fijos']['PERC'] > 0
    pg.click('[data-dia="10"]'); pg.click('[data-dia="09"]'); pg.wait_for_timeout(500)
    n = V("()=>{const v=__acciones.val('09');let n=0;__APP.rec.dias['09'].filas.forEach((f,r)=>{if(f.fijo&&v.filas[r])n+=v.filas[r].celdas.filter(c=>c.fids.length).length});return n}"); print('cuadritos de percnota con vuelo:', n); assert n > 0
    assert V("()=>__acciones.val('09').pendientes.length") == 0
    k2 = pg.locator('#planDia .cd-k').nth(2).inner_text(); print('con percnota:', k2.replace('\n', ' | ')); assert k2.split('\n')[1] == '0', k2
    print('errores', err); assert not err
    b.close()
print('ok')
