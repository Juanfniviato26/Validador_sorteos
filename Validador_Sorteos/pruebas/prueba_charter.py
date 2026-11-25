# Vuelos charter: esquema propio, percnotas escritas por turno, ANTERIOR automática, recarga del manning, editar, quitar y deshacer.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 950})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(3000)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(300)
    n0 = pg.evaluate("()=>__acciones.val('05').pendientes.length")
    pg.click('#bCharter'); pg.wait_for_timeout(200)
    pg.fill('#chVuelo', 'cm9001'); pg.fill('#chProy', 'COPA'); pg.dispatch_event('#chProy', 'change')
    pg.fill('#chDest', 'PTY'); pg.fill('#chEtd', '1430'); pg.dispatch_event('#chEtd', 'change'); pg.wait_for_timeout(100)
    print('1 esquema propuesto:', pg.input_value('#chTramos'), '|', pg.inner_text('#chExp'))
    pg.fill('#chTramos', '120-0:3'); pg.dispatch_event('#chTramos', 'input')
    pg.check('#chPerc'); pg.wait_for_timeout(100)
    pg.fill('#chPercT tr[data-i="0"] input[data-k="horario"]', '20:00 A 08:00')
    pg.click('#chAddP'); pg.wait_for_timeout(100)
    pg.fill('#chPercT tr[data-i="1"] input[data-k="horario"]', '08:00 A 20:00')
    pg.screenshot(path=os.path.join(SAL, 'charter_form.png'))
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    fil = lambda d: pg.evaluate(f"()=>__APP.rec.dias['{d}'].filas.filter(f=>f.fijo&&f.fijo.charter).map(f=>(f.marca==='ANTERIOR'?'A ':'')+f.fijo.etiqueta+' '+f.horario+' cubre '+f.fijo.cubre)")
    v = pg.evaluate("()=>{const v=__APP.rec.vuelos['05'].find(x=>x.charter);return [v.codigo,v.etdTxt,v.need.filter(Boolean).length,Math.max(...v.need),v.regla]}")
    print('2 vuelo:', v, '| pendientes', n0, '->', pg.evaluate("()=>__acciones.val('05').pendientes.length"))
    print('  05:', fil('05'), '| 06:', fil('06'), '| 07:', fil('07'))
    print('  aviso:', pg.inner_text('.charters-dia'), '| tabla:', pg.locator('#tVuelos .tag-ch').count())
    # una posición de COPA sobre la percnota del charter
    ok = pg.evaluate("""()=>{const d='05';const v=__acciones.val(d);const filas=__APP.rec.dias[d].filas;
      const r=filas.findIndex(f=>f.fijo&&f.fijo.charter&&f.marca!=='ANTERIOR');const h=SC.leerHorario(filas[r].horario,false,__APP.rec.cfg);
      const p=v.pendientes.find(p=>{const fl=__APP.rec.vuelos[d].find(x=>x.id===p.fid);return fl.proyecto==='COPA'&&p.slots.every(s=>SC.enTurno(h,s))});
      if(!p)return 'sin pieza COPA que quepa';__acciones.cambio(d,dd=>dd.filas[r].asig.push({fid:p.fid,k:p.k}));
      return __acciones.val(d).alertasFila.filter(a=>a.includes('no puede llevar')).length+' alertas de aerolínea'}""")
    print('3 COPA en la percnota del charter:', ok)
    # recargar el manning conservando: el charter sigue
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(1500)
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(2500)
    print('4 tras recargar manning:', pg.evaluate("()=>[__APP.rec.charters.length, __APP.rec.vuelos['05'].filter(x=>x.charter).length]"), fil('06'))
    # editar: mover la percnota del 06 a las 09:00
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(300)
    pg.click('.charters-dia a'); pg.wait_for_timeout(200)
    pg.fill('#chPercT tr[data-i="1"] input[data-k="horario"]', '09:00 A 21:00'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    print('5 editado 06:', fil('06'))
    # quitar y deshacer
    pg.click('.charters-dia a'); pg.wait_for_timeout(200); pg.click('#dlgPie button:has-text("Quitar charter")'); pg.wait_for_timeout(500)
    print('6 quitado:', pg.evaluate("()=>__APP.rec.charters.length"), fil('05'), fil('06'))
    pg.click('#bDeshacer'); pg.wait_for_timeout(500)
    print('  deshacer:', pg.evaluate("()=>__APP.rec.charters.length"), fil('06'))
    pg.reload(); pg.wait_for_timeout(2500); print('7 tras recargar página:', pg.evaluate("()=>__APP.rec.charters.length"), fil('05'))
    print('errores', err); b.close()
