# Turno de 12 h o más: el horario sale en negro (horas extras) aunque el turno esté SIN ASIGNAR, en el sorteo y en el Excel.
import os, io
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    V("()=>{__APP.reglas.personas={CLO:[{id:'p1',nombre:'PERSONA UNO',tipos:['TODO'],cursos:[]}]};__APP.rec.prog={celdas:{p1:{'2026-11-05':{t:'05:00 A 13:00'}}}}}")
    V("()=>__acciones.cambio('05',dd=>{const f=dd.filas.filter(x=>!x.fijo&&!x.marca);f[0].horario='05:00 A 13:00';f[1].horario='05:00 A 19:00';f[2].horario='06:00 A 12:00'})")
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(500)
    clases = V("()=>[...document.querySelectorAll('.fila input.hor')].filter(i=>['05:00 A 13:00','05:00 A 19:00','06:00 A 12:00'].includes(i.value)).map(i=>i.value+' '+i.className)")
    print('clases:', clases)
    largo = [c for c in clases if c.startswith('05:00 A 19:00')][0]; corto = [c for c in clases if c.startswith('06:00 A 12:00')][0]
    assert 'kerr' in largo and 'sin-asig' not in largo and 'sin-asig' in corto
    color = V("()=>getComputedStyle([...document.querySelectorAll('.fila input.hor')].find(i=>i.value==='05:00 A 19:00')).backgroundColor"); print('fondo:', color); assert color == 'rgb(0, 0, 0)'
    nom = V("()=>[...document.querySelectorAll('.fila')].find(f=>f.querySelector('input.hor').value==='05:00 A 19:00').querySelector('.quien').textContent"); assert nom == 'SIN ASIGNAR'
    buf = bytes(V("async()=>Array.from(new Uint8Array(await __acciones.libroSorteo(['05'],false)))"))
    ws = load_workbook(io.BytesIO(buf))['05']
    enc = [c.value for c in ws[1]]; hc = enc.index('HORARIOS') + 1
    for r in ws.iter_rows(min_row=2):
        v = r[hc - 1].value
        if v in ('05:00 A 19:00', '06:00 A 12:00'): print(' excel', v, r[hc - 1].fill.fgColor.rgb)
        if v == '05:00 A 19:00': assert r[hc - 1].fill.fgColor.rgb.endswith('000000')
        if v == '06:00 A 12:00': assert r[hc - 1].fill.fgColor.rgb.endswith('C62828')
    print('errores', err); assert not err
    b.close()
print('ok')
