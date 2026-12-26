# Entrega 1: "Borrar solo en programación" (gris oscuro, sin alerta, el negro de 12 h manda) y el botón Resumen del día.
import os, io
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
os.makedirs(SAL, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    # tres turnos ligados a personas: uno normal, uno largo (05:00 A 19:00) y otro normal; uno sin persona
    V("()=>__acciones.cambio('05',dd=>{const f=dd.filas.filter(x=>!x.fijo&&!x.marca);f[0].horario='05:00 A 13:00';f[1].horario='05:00 A 19:00';f[2].horario='06:00 A 12:00';f[3].horario='14:00 A 22:00'})")
    ids = V("()=>__APP.rec.dias['05'].filas.filter(x=>!x.fijo&&!x.marca).slice(0,4).map(f=>f.id)")
    V("ids=>{__APP.reglas.personas={CLO:['p1','p2','p3'].map((id,i)=>({id,nombre:'PERSONA '+(i+1),tipos:['TODO'],cursos:[]}))};__APP.rec.prog={celdas:{p1:{'2026-11-05':{fila:ids[0]}},p2:{'2026-11-05':{fila:ids[1]}},p3:{'2026-11-05':{fila:ids[3]}}}}}", ids)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(500)
    # el botón Resumen está junto a Horas grasa y muestra pendientes
    txt = pg.locator('#bResumenDia').inner_text(); print('botón:', txt); assert 'sin persona' in txt and pg.locator('.tablero-cab #bGrasa').count() == 1
    # quitar solo en programación: el normal (p3, 14:00 A 22:00) y el largo (p2, 05:00 A 19:00)
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(600)
    for pid in ['p3', 'p2']:
        pg.click(f'td.pc[data-p="{pid}"][data-iso="2026-11-05"]'); pg.wait_for_timeout(300)
        m = pg.locator('.menu-p [data-m="soloProg"]'); print(' menú:', m.inner_text().replace('\n', ' | ')); m.click(); pg.wait_for_timeout(400)
    q = V("()=>Object.keys(__APP.rec.prog.quitados||{})"); print('quitados:', q); assert len(q) == 2
    assert V("()=>!(__APP.rec.prog.celdas.p3||{})['2026-11-05'] && !(__APP.rec.prog.celdas.p2||{})['2026-11-05']")
    # ya no piden persona: no están en los pendientes de la programación
    pend = V("()=>__prog.validarProg().pendientes['2026-11-05'].map(f=>f.horario)") if V("()=>!!(window.__prog&&__prog.validarProg)") else None
    print('pendientes 5/11:', pend)
    if pend is not None: assert '14:00 A 22:00' not in pend and '05:00 A 19:00' not in pend and '06:00 A 12:00' in pend
    # en el sorteo: gris oscuro el normal quitado, negro el largo (manda), rojo el que nunca tuvo persona
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(500)
    def fila(h):
        return V("h=>{const f=[...document.querySelectorAll('.fila')].find(f=>f.querySelector('input.hor').value===h);const i=f.querySelector('input.hor');return [i.className,getComputedStyle(i).backgroundColor,f.querySelector('.quien').textContent]}", h)
    q1, q2, r1 = fila('14:00 A 22:00'), fila('05:00 A 19:00'), fila('06:00 A 12:00')
    print('quitado normal:', q1); print('quitado largo:', q2); print('sin persona:', r1)
    assert 'quitado' in q1[0] and q1[1] == 'rgb(74, 79, 87)' and q1[2] == 'QUITADO EN PROGRAMACIÓN'
    assert 'kerr' in q2[0] and q2[1] == 'rgb(0, 0, 0)' and q2[2] == 'QUITADO EN PROGRAMACIÓN'
    assert 'sin-asig' in r1[0] and r1[2] == 'SIN ASIGNAR'
    # Resumen: lista el sin persona y los quitados aparte
    pg.click('#bResumenDia'); pg.wait_for_timeout(400)
    t = pg.locator('#panelResumen').inner_text(); pg.locator('#panelResumen').screenshot(path=os.path.join(SAL, 'resumen_dia.png'))
    print(t[:600].replace('\n', ' | '))
    assert 'Turnos sin persona en la programación' in t and 'Quitados a propósito en la programación' in t and 'Vuelos sin meter en el sorteo' in t
    assert '2 quitados en programación' in t and '1 turno sin persona' in t
    pg.locator('#panelResumen [data-rfila]').first.click(); pg.wait_for_timeout(300)
    pg.click('#bGrasa'); pg.wait_for_timeout(300); assert pg.locator('#panelResumen').count() == 0 and pg.locator('#panelGrasa').count() == 1
    pg.click('#bGrasaX'); pg.wait_for_timeout(200)
    pg.screenshot(path=os.path.join(SAL, 'quitado_sorteo.png'))
    # Excel: gris en el normal quitado, negro en el largo, rojo en el sin persona
    buf = bytes(V("async()=>Array.from(new Uint8Array(await __acciones.libroSorteo(['05'],false)))"))
    ws = load_workbook(io.BytesIO(buf))['05']
    enc = [c.value for c in ws[1]]; hc = enc.index('HORARIOS') + 1
    vistos = {}
    for r in ws.iter_rows(min_row=2):
        v = r[hc - 1].value
        if v in ('05:00 A 19:00', '06:00 A 12:00', '14:00 A 22:00'): vistos[v] = (r[hc - 1].fill.fgColor.rgb, [c.value for c in r[:hc] if c.value])
    print('excel:', vistos)
    assert vistos['05:00 A 19:00'][0].endswith('000000') and vistos['14:00 A 22:00'][0].endswith('4A4F57') and vistos['06:00 A 12:00'][0].endswith('C62828')
    assert 'QUITADO EN PROGRAMACIÓN' in vistos['14:00 A 22:00'][1]
    # volver a poner a la persona quita la marca; Deshacer también
    V("id=>__prog.ponerCelda('p3','2026-11-05',{fila:id})", ids[3])
    q = V("()=>Object.keys(__APP.rec.prog.quitados)"); print('tras volver a poner a PERSONA 3:', q); assert len(q) == 1
    print('errores', err); assert not err
    b.close()
print('ok')
