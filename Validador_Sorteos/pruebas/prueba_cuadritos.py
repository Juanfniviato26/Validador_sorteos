# Cuadritos por posición (antes y después, cada posición aparte, solo ubicada en el sorteo, vuelve al esquema al
# quitarla), cancelados fuera del sorteo sin error con las novedades del día en colores, y ternas que no reciben vuelos.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
LLENAR = open(os.path.join(AQUI, 'prep_oct.py')).read().split('LLENAR = """')[1].split('"""')[0]
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1500, 'height': 950})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    V(LLENAR, ['05', '06']); pg.wait_for_timeout(300)
    fid = V("()=>__APP.rec.vuelos['06'].find(v=>v.proyecto==='COPA'&&!v.excluido).id")
    PZ = f"()=>SC.piezas(__APP.rec.vuelos['06'].find(v=>v.id==='{fid}')).map(p=>[p.k,p.ini,p.fin])"
    base = V(PZ); print('1 posiciones COPA:', base)
    assert V(f"()=>[1,2,3,4].every(k=>__acciones.posEnSorteo('06','{fid}',k))")
    # posición 2: +2 antes; posición 1: −1 después
    V(f"()=>{{__acciones.ajustarPosicion('06','{fid}',2,'antes|1');__acciones.ajustarPosicion('06','{fid}',2,'antes|1');__acciones.ajustarPosicion('06','{fid}',1,'despues|-1')}}"); pg.wait_for_timeout(300)
    aj = V(PZ); print('  ajustadas:', aj)
    assert aj[1] == [2, base[1][1] - 2, base[1][2]] and aj[0] == [1, base[0][1], base[0][2] - 1] and aj[2] == base[2] and aj[3] == base[3]
    est = V(f"()=>__acciones.val('06').infoV['{fid}']"); print('  validación del vuelo:', est['estado'], est['cob'], '/', est['reqMax']); assert est['ok']
    # la tarjeta muestra los botones de esta posición
    V(f"()=>__acciones.tarjetaVuelo('06','{fid}',2,0,300,300)"); pg.wait_for_timeout(200)
    tj = pg.locator('.tarjeta-v .tv-pos').inner_text(); print('  tarjeta:', ' '.join(tj.split())[:120]); assert '+30 min' in tj
    pg.locator('.tarjeta-v [data-aj="2|despues|1"]').click(); pg.wait_for_timeout(300)
    assert V(PZ)[1] == [2, base[1][1] - 2, base[1][2] + 1]
    pg.keyboard.press('Escape')
    # deshacer devuelve el ajuste anterior
    pg.click('#bDeshacer'); pg.wait_for_timeout(300); assert V(PZ)[1] == [2, base[1][1] - 2, base[1][2]]
    # 2. quitar la posición 2 del sorteo: vuelve a su esquema; sin ubicar, la tarjeta no deja ajustar
    V(f"()=>__acciones.cambio('06',dd=>{{for(const f of dd.filas)f.asig=f.asig.filter(a=>!(a.fid==='{fid}'&&a.k===2))}})"); pg.wait_for_timeout(300)
    q = V(PZ); print('2 quitada del sorteo:', q, '| ajustes:', V("()=>Object.keys(__APP.rec.ajustes)"))
    assert q[1] == base[1] and q[0][2] == base[0][2] - 1 and len(V("()=>Object.keys(__APP.rec.ajustes)")) == 1
    pg.click('[data-dia="06"]'); pg.wait_for_timeout(400)
    V(f"()=>__acciones.tarjetaVuelo('06','{fid}',2,null,300,300)"); pg.wait_for_timeout(200)
    t2 = pg.locator('.tarjeta-v').inner_text(); assert 'Por ubicar en el sorteo' in t2 and pg.locator('.tarjeta-v [data-aj^="2|"]').count() == 0
    pg.screenshot(path=os.path.join(SAL, 'cuadritos.png'))
    # un cambio no devuelve el sorteo a las 00:00: queda en la misma hora
    pg.keyboard.press('Escape'); V("()=>{document.querySelector('#tablero').scrollLeft=1800}"); pg.wait_for_timeout(100)
    x0 = V("()=>document.querySelector('#tablero').scrollLeft")
    el = pg.locator('.fila[data-r="3"] input[data-campo="horario"]'); el.fill('20:00 A 23:59'); el.press('Enter'); pg.wait_for_timeout(400)
    x1 = V("()=>document.querySelector('#tablero').scrollLeft"); print('  desplazamiento antes/después del cambio:', x0, x1); assert x0 > 1000 and abs(x1 - x0) < 2
    # 3. cancelados: fuera del sorteo y sin error; novedades del día en colores
    pg.click('[data-dia="NOV"]'); pg.wait_for_timeout(300)
    pg.click('[data-nov="WINGO"]'); pg.set_input_files('#fNov', os.path.join(DAT, 'nov_wingo.xlsx')); pg.wait_for_timeout(1200)
    pg.click('[data-aplnov="0"]'); pg.wait_for_timeout(800); pg.click('#dlgPie button:has-text("Ahora no")'); pg.wait_for_timeout(300)
    c = V("""()=>{const v=__acciones.val('05');const can=__APP.rec.vuelos['05'].find(x=>x.cancelado);
      return {estado:v.infoV[can.id].estado,enSorteo:__APP.rec.dias['05'].filas.some(f=>f.asig.some(a=>a.fid===can.id)),pend:v.pendientes.filter(p=>p.fid===can.id).length,
        alertas:v.alertas.filter(a=>a.includes(can.codigo)),noAparecen:v.cont.noAparecen}}""")
    print('3 cancelado:', c); assert c['estado'] == 'CANCELADO' and not c['enSorteo'] and c['pend'] == 0 and not c['alertas']
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(400)
    pg.click('#bResumenDia'); pg.wait_for_timeout(300)
    ren = pg.locator('#panelResumen .pr-i:has(.pr-ic.ama)'); tx = ren.all_inner_texts(); print('  novedades del día:', [t.replace('\n', ' ')[:60] for t in tx])
    assert all(any(k in t for t in tx) for k in ('Vuelo nuevo', 'Vuelo cancelado', 'Cambió de hora'))
    canc = pg.locator('#panelResumen .pr-i', has_text='Vuelo cancelado').first; assert 'nov_wingo.xlsx' in canc.get_attribute('title')
    assert pg.locator('.tag-nov.atraso').evaluate("e=>getComputedStyle(e).backgroundColor") == 'rgb(43, 108, 176)'
    canc.locator('[data-rfid]').click(); pg.wait_for_timeout(300); assert V("()=>!!__APP.marcado")
    pg.screenshot(path=os.path.join(SAL, 'novedades_dia.png'))
    # 4. terna que no recibe vuelos
    assert V("()=>SC.cubreFijo({cubre:'-'},'COPA')") is False
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(400); pg.click('#bAddTerna'); pg.wait_for_timeout(400)
    sel = pg.locator('#tFijos tr').last.locator('select[data-k="cubre"]') if pg.locator('#tFijos').count() else pg.locator('select[data-k="cubre"]').last
    sel.select_option('-'); pg.wait_for_timeout(400)
    ter = V("()=>{const l=__acciones.fijosBase('CLO');return l[l.length-1]}"); print('4 terna:', ter['tipo'], ter['cubre'], ter['etiqueta']); assert ter['tipo'] == 'TERNA' and ter['cubre'] == '-'
    print('errores', err); assert not err
    b.close()
print('ok')
