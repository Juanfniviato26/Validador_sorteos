# A quien está marcado como supervisor (solo o con otro grupo) la app no le pone turnos ni lo propone; a mano sí se puede.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); LLENAR = open(os.path.join(AQUI, 'prep_oct.py')).read().split('LLENAR = """')[1].split('"""')[0]
G = [['SUPERVISOR'], ['SUPERVISOR', 'AGENTE DE VUELO'], ['SUPERVISOR', 'TODO'], ['TODO', 'SUPERVISOR', 'CARGA']] + [['AGENTE DE VUELO']] * 14
gente = [{'id': f'p{i}', 'nombre': f'PERSONA {i:02d}', 'cedula': str(100 + i), 'tipos': t, 'cursos': ['CM', 'JA', 'P5', 'LA', 'W2F']} for i, t in enumerate(G)]
CON = "()=>__prog.personas().filter(p=>Object.values(__APP.rec.prog.celdas[p.id]||{}).some(c=>c&&c.fila)).map(p=>p.id)"
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 768}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(500); pg.set_input_files('#fManning', os.path.join(AQUI, 'datos', 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V(LLENAR, ['02', '03', '04']); V("l=>{__APP.reglas.personas={CLO:l};__APP.progVista='plantilla';__APP.dzDia='03';__APP.dzFila=__prog.validarProg().pendientes['2026-11-03'][0].id;__APP.dia='PROG';__acciones.render()}", gente); sup = {'p0', 'p1', 'p2', 'p3'}
    pu = V("()=>__prog.datosArmarDia('03').gente.filter(g=>g.nivel<2).map(g=>[g.p.id,!!g.mejor])"); assert pu[0][1] and pu[0][0] not in sup and {x[0] for x in pu[-4:]} == sup, pu
    # rápido
    V("()=>{__prog.ubicarPersonas();__acciones.render()}"); r = set(V(CON)); print('rápido', len(r)); assert r and not r & sup
    # repartir lo mejor posible (el botón)
    V("()=>{for(const p of __prog.personas())delete __APP.rec.prog.celdas[p.id];__acciones.render()}"); pg.click('#bUbicar'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
    for _ in range(60):
        pg.wait_for_timeout(1000)
        if V(CON): break
    pg.wait_for_timeout(1500); r = set(V(CON)); print('mejor posible', len(r)); assert r and not r & sup
    # a mano sí
    f = V("()=>__prog.validarProg().pendientes['2026-11-03'][0].id"); V("f=>__prog.ponerCelda('p0','2026-11-03',{fila:f})", f); assert 'p0' in V(CON)
    print('errores', err); assert not err; b.close()
print('ok')
