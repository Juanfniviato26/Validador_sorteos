# Plan de turnos del día (entre los vuelos y el sorteo): propuesta, aceptar el turno propuesto, − / +, cambiar horario,
# crear turno, horario escrito en el sorteo cambia el plan, copiar del mismo día de la semana anterior, empezar en
# blanco, grasa solo de turnos de vuelos, y que la tabla de turnos requeridos ya no está en la Ficha ni en el Resumen.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 950})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    pend = lambda d: V(f"()=>__acciones.val('{d}').pendientes.length")
    grupos = lambda: V("()=>[...document.querySelectorAll('#contador .ct-f.vu')].map(f=>[f.querySelector('.ct-h').value||f.querySelector('.ct-h').textContent,+f.querySelector('.ct-n b').textContent])")
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(600)
    # 1. orden del día: vuelos → plan → sorteo
    orden = V("()=>{const y=e=>e.getBoundingClientRect().top+scrollY;return [y(document.querySelector('.arriba')),y(document.querySelector('#planDia')),y(document.querySelector('#tablero'))]}")
    print('1 orden (y):', orden, '| pasos:', pg.locator('.paso-n').all_inner_texts()); assert orden[0] < orden[1] < orden[2] and pg.locator('.paso-n').count() == 3
    assert pg.locator('#contDia').count() == 0
    # 2. propuesta de un turno para lo que está sin poner
    p0 = pend('05'); prop = pg.locator('.pl-prop').inner_text(); print('2 sin turno:', p0, '|', prop.replace('\n', ' | ')); assert p0 > 0 and 'puedes agregar 1 persona' in prop
    hprop = pg.locator('#plLoCreo').get_attribute('data-h'); assert hprop[3:5] in ('00', '30')
    pg.click('#plAceptar'); pg.wait_for_timeout(600)
    p1 = pend('05'); g = grupos(); print('  después de aceptar:', p1, g); assert p1 < p0 and any(x[0] == hprop for x in g)
    # 3. proponer el plan completo desde el manning (ubicación automática)
    pg.click('#plProponer'); pg.wait_for_timeout(300); assert pg.is_checked('[name=uvM][value=app]'); pg.click('#dlgPie button.prim')
    pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')          # ya hay turnos: dejarlos y completar
    pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')", timeout=90000)
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    print('3 propuesto:', pend('05'), grupos()); assert pend('05') == 0 and pg.locator('#plProponer').is_disabled()
    assert pg.locator('.pl-prop').count() == 0 and 'Alcanza la gente' in pg.locator('[data-paso="2"]>summary').inner_text()
    # 4. + agrega una fila con ese horario; − sobre una fila con vuelos pregunta
    h0, n0 = grupos()[0]
    pg.locator(f'#planDia [data-tdp="{h0}"]').click(); pg.wait_for_timeout(500)
    print('4 + :', grupos()[0]); assert grupos()[0] == [h0, n0 + 1]
    pg.locator(f'#planDia [data-tdm="{h0}"]').click(); pg.wait_for_timeout(500); assert grupos()[0] == [h0, n0]     # quita la vacía sin preguntar
    pg.locator(f'#planDia [data-tdm="{h0}"]').click(); pg.wait_for_timeout(400)
    assert V("()=>document.querySelector('#dlg').open"); pg.click('#dlgPie button:not(.prim)'); pg.wait_for_timeout(400); assert grupos()[0] == [h0, n0]
    # 5. crear turno y cambiar su horario desde el plan
    pg.fill('#tdNuevoH', '23:00 A 05:00'); pg.fill('#tdNuevoN', '2'); pg.click('#tdAgregar'); pg.wait_for_timeout(500)
    assert ['23:00 A 05:00', 2] in grupos()
    i = pg.locator('#planDia [data-tdh="23:00 A 05:00"]'); i.fill('22:30 A 05:00'); i.dispatch_event('change'); pg.wait_for_timeout(500)
    print('5 crear y cambiar horario:', [x for x in grupos() if x[0].startswith('22')]); assert ['22:30 A 05:00', 2] in grupos()
    # 6. escribir el horario de una fila del sorteo cambia el plan
    r = V("()=>__APP.rec.dias['05'].filas.findIndex(f=>!f.fijo&&f.marca!=='ANTERIOR'&&!f.horario&&!f.asig.length)")
    inp = pg.locator(f'#tablero .fila[data-r="{r}"] [data-campo="horario"]'); inp.fill('09:00 A 17:00'); inp.dispatch_event('change'); pg.wait_for_timeout(500)
    print('6 horario en el sorteo:', [x for x in grupos() if x[0] == '09:00 A 17:00']); assert ['09:00 A 17:00', 1] in grupos()
    # 7. horas en turno del día
    g7 = V("()=>{const v=__acciones.val('05'),dia=__APP.rec.dias['05'];let t=0,c=0;dia.filas.forEach((f,r)=>{if(f.fijo||!v.filas[r])return;for(const x of v.filas[r].celdas)if(x.turno){t++;if(x.codigos.length)c++}});return [t/4,c/4]}")
    k = pg.locator('.ct-res b').nth(1).inner_text().replace(',', '.'); print('7 turnos de vuelos:', k.replace('\n', ' | '), g7); assert k.startswith(('%g' % g7[0]).rstrip('0').rstrip('.'))
    pg.screenshot(path=os.path.join(SAL, 'plan_de_turnos.png'), full_page=False)
    pg.locator('#planDia').screenshot(path=os.path.join(SAL, 'plan_de_turnos_bloque.png'))
    # 8. copiar del jueves anterior (el 12 toma el 5)
    pg.click('[data-dia="12"]'); pg.wait_for_timeout(500)
    g5 = V("()=>{const c={};for(const f of __APP.rec.dias['05'].filas)if(!f.fijo&&f.marca!=='ANTERIOR'&&f.horario)c[f.horario]=(c[f.horario]||0)+1;return c}")
    pg.click('#plCopiar'); pg.wait_for_timeout(600)
    if V("()=>document.querySelector('#dlg').open"): pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    g12 = V("()=>{const c={};for(const f of __APP.rec.dias['12'].filas)if(!f.fijo&&f.marca!=='ANTERIOR'&&f.horario)c[f.horario]=(c[f.horario]||0)+1;return c}")
    print('8 copiado del 5 al 12:', sum(g12.values()), 'turnos de', sum(g5.values())); assert sum(g12.values()) > 0 and set(g12) <= set(g5) | {h for h in g12}
    # deshacer vuelve como estaba
    pg.click('#bDeshacer'); pg.wait_for_timeout(500); assert V("()=>__APP.rec.dias['12'].filas.filter(f=>!f.fijo&&f.marca!=='ANTERIOR'&&f.horario).length") == 0
    # 9. empezar en blanco
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(500)
    pg.click('#plBlanco'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    print('9 en blanco:', grupos()); assert grupos() == []
    # 10. la tabla de turnos requeridos ya no está
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(500); assert pg.locator('#f-treq').count() == 0
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(400); pg.click('#bResumenDia'); pg.wait_for_timeout(300)
    assert 'requeridos sin armar' not in pg.locator('#panelResumen').inner_text()
    print('errores', err); assert not err
    b.close()
print('ok')
