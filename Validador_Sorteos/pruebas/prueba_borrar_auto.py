# Borrar lo automático: quita los turnos y descansos que puso la app; lo asignado, movido o escrito a mano y las notas se quedan.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); LLENAR = open(os.path.join(AQUI, 'prep_oct.py')).read().split('LLENAR = """')[1].split('"""')[0]
gente = [{'id': f'p{i}', 'nombre': f'PERSONA {i:02d}', 'cedula': str(100 + i), 'tipos': ['AGENTE DE VUELO'], 'cursos': ['CM', 'JA', 'P5', 'LA', 'W2F']} for i in range(40)]
AUTO = "()=>Object.values(__APP.rec.prog.celdas).flatMap(c=>Object.values(c)).filter(c=>c&&(c.auto||c.dAuto)).length"
MANO = "()=>JSON.stringify(Object.entries(__APP.rec.prog.celdas).flatMap(([p,c])=>Object.entries(c).filter(([,x])=>x&&!x.auto&&!x.dAuto&&(x.fila||x.t)).map(([i,x])=>[p,i,x.fila||x.t])).sort())"
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 768}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(500); pg.set_input_files('#fManning', os.path.join(AQUI, 'datos', 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V(LLENAR, [f'{d:02d}' for d in range(1, 31)]); V("l=>{__APP.reglas.personas={CLO:l};__APP.progVista='dia';__APP.dzDia='05';__APP.dia='PROG';__acciones.render()}", gente)
    borrar = lambda sel, i=1: (pg.click(sel), pg.wait_for_timeout(200), pg.locator('#dlgPie button').nth(i).click(), pg.wait_for_timeout(300))
    pg.click('.dz-lista [data-borrauto]'); pg.wait_for_timeout(200); assert 'No hay nada puesto' in pg.locator('.toast').last.inner_text()
    # a mano: uno asignado, uno escrito y una D
    pg.locator('[data-zasig]').first.click(); pg.wait_for_timeout(200); V("()=>{__prog.ponerCelda('p30','2026-11-06',{t:'08:00 A 12:00'});__prog.ponerCelda('p31','2026-11-06',{t:'D'})}"); V("()=>{__prog.ubicarPersonas();__acciones.render()}"); n = V(AUTO); assert n > 100
    # uno automático que se le pasa a otra persona ya es a mano; una nota en uno automático no lo vuelve a mano, y la nota queda
    q = V("()=>{const c=__APP.rec.prog.celdas,i='2026-11-05',a=Object.keys(c).find(p=>(c[p][i]||{}).auto&&c[p][i].fila),z=__prog.personas().find(p=>!(c[p.id]||{})[i]);const k=Object.keys(c).find(p=>p!==a&&(c[p][i]||{}).auto&&c[p][i].fila);c[k][i].nota='ojo';return [a,z?z.id:Object.keys(c).find(p=>(c[p][i]||{}).t==='D'&&p!=='p31'),k]}")
    V("a=>{__APP.dzFoco=a;__acciones.render()}", q[0]); A = pg.locator(f'[data-zp="{q[0]}"] .dz-t').bounding_box(); V("()=>0"); L = pg.locator(f'[data-zp="{q[1]}"]')
    pg.mouse.move(A['x'] + 20, A['y'] + 10); pg.mouse.down(); pg.mouse.move(A['x'] + 40, A['y'] + 20, steps=4); pg.wait_for_timeout(150); L.scroll_into_view_if_needed(); Z = L.bounding_box(); pg.mouse.move(Z['x'] + 300, Z['y'] + 15, steps=6); pg.mouse.up(); pg.wait_for_timeout(300)
    mano = V(MANO); print(mano); assert mano.count('2026') == 4 and f'"{q[1]}"' in mano; total = V("()=>JSON.stringify(__APP.rec.prog.celdas)"); sorteo = V("()=>JSON.stringify(__APP.rec.dias)")
    # cancelar no hace nada; borrar deja solo lo mío; deshacer lo devuelve
    borrar('.dz-lista [data-borrauto]', 0); assert V("()=>JSON.stringify(__APP.rec.prog.celdas)") == total
    pg.click('.dz-lista [data-borrauto]'); pg.wait_for_timeout(200); print(pg.inner_text('#dlg')[:300]); pg.screenshot(path=os.path.join(AQUI, 'salidas', 'borrar_auto.png')); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(300)
    assert V(AUTO) == 0 and V(MANO) == mano and V("k=>__prog.celda(k,'2026-11-05')", q[2]) == {'nota': 'ojo'} and V("()=>JSON.stringify(__APP.rec.dias)") == sorteo
    pg.click('#bDeshacer'); pg.wait_for_timeout(300); assert V("()=>JSON.stringify(__APP.rec.prog.celdas)") == total
    # descansos automáticos: también; desde el menú Más y desde la Tabla
    V("()=>__APP.rec.prog.celdas.p32={'2026-11-10':{t:'D',dAuto:true}}"); pg.click('[data-pvista="mes"]'); V("()=>document.querySelector('.menu-pop [data-borrauto]').click()"); pg.wait_for_timeout(200); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(300); assert V(AUTO) == 0 and V(MANO) == mano
    pg.click('#bDeshacer'); pg.click('[data-pvista="plantilla"]'); pg.wait_for_timeout(300); pg.locator('tfoot [data-borrauto]').scroll_into_view_if_needed(); pg.screenshot(path=os.path.join(AQUI, 'salidas', 'borrar_auto_tabla.png')); borrar('tfoot [data-borrauto]'); assert V(AUTO) == 0 and V(MANO) == mano
    print('errores', err); assert not err; b.close()
print('ok')
