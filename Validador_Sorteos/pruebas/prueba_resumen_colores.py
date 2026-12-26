# Resumen del día: rojo, amarillo y verde. Cada problema sale una sola vez, no se omite ninguno y el botón toma el color más grave.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 900}); err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(300)
    pg.click('#bResumenDia'); pg.wait_for_timeout(200); t = pg.locator('#panelResumen').inner_text(); assert '1 cosa por corregir' in t and 'No están en el sorteo' in t and 'Marcar como revisado' not in t
    V("async()=>{await __acciones.ubicarVuelosDia('05',12);__acciones.render()}"); pg.wait_for_timeout(400)
    L = lambda k: [x.replace('\n', ' ') for x in pg.locator(f'#panelResumen .pr-i:has(.pr-ic.{k})').all_inner_texts()]
    # 1. todo bien: verde, y se puede marcar como revisado
    assert pg.locator('#bResumenDia').inner_text() == 'Resumen · todo está perfecto' and not L('rojo') and not L('ama') and pg.locator('#panelResumen .pr-i.ok').count() >= 5
    # 2. solo alertas: amarillo
    V("()=>{const c=__APP.rec.vuelos['05'].find(x=>x.codigo==='JA-5535');c.cambio={tipo:'ATRASO',antes:'19:20'};__acciones.render()}"); pg.wait_for_timeout(300)
    assert pg.locator('#bResumenDia').inner_text() == 'Resumen · 1 alerta por revisar' and len(L('ama')) == 1 and '19:20' in L('ama')[0] and pg.locator('.pr-t.ama').count() == 1
    pg.click('#bResRev'); pg.wait_for_timeout(300); assert V("()=>__APP.rec.dias['05'].avance") == 'revisado' and 'Día revisado' in pg.locator('#panelResumen').inner_text()
    # 3. un turno corto que daña dos vuelos es UN problema, y no se repite por vuelo
    V("()=>__acciones.cambio('05',dd=>{const f=dd.filas.find(x=>x.asig.length>=2&&!x.fijo);f.horario='23:00 A 23:45';delete f.horAuto})"); pg.wait_for_timeout(300)
    r = L('rojo'); print('3', r); assert len(r) == 1 and 'El turno empieza a las 23:00' in r[0] and 'Afecta a' in r[0] and pg.locator('#bResRev').count() == 0
    pg.click('#bDeshacer'); pg.wait_for_timeout(300); assert not L('rojo')
    # 4. muchos a la vez: nada se omite. Todo vuelo o fila con alerta en la validación está en el resumen
    V("""()=>{const V=__APP.rec.vuelos['05'],id=c=>V.find(x=>x.codigo===c).id;__acciones.cambio('05',dd=>{const D=dd.filas,q=(c,k)=>D.forEach(x=>x.asig=x.asig.filter(a=>!(a.fid===id(c)&&(!k||a.k===k)))),f=D.filter(x=>x.horario&&x.asig.length>1);
      q('P5-7263');q('CM-322',4);f[1].horario='23:00 A 23:45';f[3].horario='13:30 A';f[5].horario='05:00 A 23:00';f.forEach(x=>{delete x.horAuto});
      const o=D.find(x=>x!==f[1]&&x!==f[3]&&x.asig.some(a=>a.fid===id('CM-370')));q('JA-5588',1);o.asig.push({fid:id('JA-5588'),k:1})})}"""); pg.wait_for_timeout(400)
    r, a = L('rojo'), L('ama'); print('4', len(r), 'rojos'); [print('   ', x[:130]) for x in r + a]
    todo = pg.locator('#panelResumen').inner_text()
    for x in ('P5-7263', 'No está en el sorteo', 'CM-322', 'Nivel', 'mal escrito', 'dos vuelos a la vez', 'Turno de 18 horas'): assert x in todo, x
    malos = V("()=>{const v=__acciones.val('05');return __APP.rec.vuelos['05'].filter(x=>!x.excluido&&!x.cancelado&&v.infoV[x.id]&&(!v.infoV[x.id].ok||v.infoV[x.id].encimado)).map(x=>x.codigo)}")
    print('   vuelos con problema:', malos); assert all(m in ' '.join(r) for m in malos)
    filas = V("()=>[...new Set(__acciones.val('05').avisos.map(a=>a.r+1))]"); assert all(f'Fila {n} ' in ' '.join(r + a) for n in filas), filas
    assert f'Resumen · {len(r)} cosas por corregir' == pg.locator('#bResumenDia').inner_text()
    # 5. Ir lleva a la fila y al vuelo
    pg.locator('#panelResumen [data-rfila]').first.click(); pg.wait_for_timeout(400); assert pg.locator('#tablero .destello').count() >= 1
    pg.locator('#panelResumen [data-rfid]').first.click(); pg.wait_for_timeout(400); assert V("()=>!!__APP.marcado")
    # 6. de la programación solo los turnos sin persona, juntos en un renglón
    V("()=>{__APP.reglas.personas={CLO:[{id:'p1',nombre:'UNO',tipos:['TODO'],cursos:[]}]};__APP.rec.prog={celdas:{}};__acciones.render()}"); pg.wait_for_timeout(300)
    s = [x for x in L('rojo') if 'sin persona' in x]; print('6', s); assert len(s) == 1
    # 7. todos los días abren el resumen sin error
    for d in range(1, 31): V("d=>{__APP.dia=d;__acciones.render()}", f'{d:02d}')
    print('errores', err); assert not err; b.close()
print('ok')
