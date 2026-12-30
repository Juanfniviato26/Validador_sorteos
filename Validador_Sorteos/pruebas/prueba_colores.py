# Panel Colores de la Programación: descanso, incapacidad, vacaciones, curso y turnos. Se ve al instante, se guarda y se puede volver atrás.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
gente = [{'id': f'p{i}', 'nombre': f'PERSONA {i:02d}', 'cedula': str(100 + i), 'tipos': ['TODO'], 'cursos': ['CM']} for i in range(8)]
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 768}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V("l=>{__APP.reglas.personas={CLO:l};for(const [p,t] of [['p0','D'],['p1','INC 3 DIAS'],['p2','VACACIONES'],['p3','CURSO JA 8 A 13'],['p4','LICENCIA'],['p5','08:00 A 12:00']])__prog.ponerCelda(p,'2026-11-03',{t});__APP.dia='PROG';__acciones.render()}", gente); pg.wait_for_timeout(300)
    est = lambda q: V("q=>{const s=getComputedStyle(document.querySelector(`td.pc[data-p=\"${q}\"][data-iso=\"2026-11-03\"]`));return [s.color,s.backgroundColor]}", q); fab = {q: est(q) for q in ('p0', 'p1', 'p2', 'p3', 'p4', 'p5')}
    celdas = V("()=>JSON.stringify(__APP.rec.prog.celdas)"); assert pg.locator('.col-panel').count() == 0; pg.click('#bColores'); assert pg.locator('.col-panel input[type=color]').count() == 16 and pg.locator('#bColFabrica').is_disabled()
    def pintar(k, que, c): V("([k,q,c])=>{const x=document.querySelector(`[data-colk=${k}][data-colq=${q}]`);x.value=c;x.dispatchEvent(new Event('input'));x.dispatchEvent(new Event('change'))}", [k, que, c])
    # la D cambia solo la letra; cada novedad tiene su color y no pinta a las demás
    pintar('d', 'letra', '#ff0000'); assert est('p0') == ['rgb(255, 0, 0)', fab['p0'][1]] and est('p1') == fab['p1']
    pintar('inc', 'fondo', '#00ff00'); pintar('vac', 'letra', '#0000ff'); pintar('curso', 'fondo', '#123456'); pg.wait_for_timeout(200)
    assert est('p1')[1] == 'rgb(0, 255, 0)' and est('p2')[0] == 'rgb(0, 0, 255)' and est('p2')[1] == fab['p2'][1] and est('p3')[1] == 'rgb(18, 52, 86)' and est('p4') == fab['p4'] and est('p5') == fab['p5']
    pg.screenshot(path=os.path.join(AQUI, 'salidas', 'colores.png')); pg.keyboard.press('Escape'); pg.wait_for_timeout(200); assert pg.locator('.col-panel').count() == 0 and V("()=>__APP.dia") == 'PROG'
    # queda guardado al volver a abrir la app; no toca los turnos
    assert V("()=>JSON.stringify(__APP.rec.prog.celdas)") == celdas; pg.wait_for_timeout(1500); pg.reload(); pg.wait_for_timeout(1500); assert V("()=>__APP.reglas.coloresCasilla.d.letra") == '#ff0000'
    V("()=>{__prog.ponerCelda('p0','2026-11-03',{t:'D'});__prog.ponerCelda('p1','2026-11-03',{t:'INC'});__APP.dia='PROG';__acciones.render()}"); assert est('p0')[0] == 'rgb(255, 0, 0)'
    pg.click('#bColores'); pg.click('#bColFabrica'); pg.wait_for_timeout(200); assert est('p0') == fab['p0'] and est('p1') == fab['p1'] and V("()=>!__APP.reglas.coloresCasilla")
    print('errores', err); assert not err; b.close()
print('ok')
