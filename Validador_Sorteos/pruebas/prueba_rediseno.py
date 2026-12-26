# Pantallas recogidas (Propuesta C): menú Vuelos, pasos que se abren solos si falta algo y recuerdan lo que la persona elige,
# colores de los días, menús que se cierran, encabezado de la programación. El tablero queda igual.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 820}); err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    toca = lambda s: V("s=>document.querySelector(s).click()", s)            # clic sin abrir nada antes
    visto = lambda s: V("s=>{const e=document.querySelector(s);return !!e&&e.checkVisibility()}", s)
    # 1. menú Vuelos: cerrado al entrar, abre con sus cuatro pantallas completas y se cierra al elegir o al tocar afuera
    assert not visto('[data-dia="NOV"]'); toca('#dias [data-menuc]')
    assert all(visto(f'[data-dia="{k}"]') for k in ('ITI', 'MAN', 'NOV', 'TRA'))
    caja = V("()=>{const m=document.querySelector('#dias .menu-pop'),r=m.getBoundingClientRect();return [r.left,r.right,m.scrollHeight<=m.clientHeight+1]}"); assert caja[0] >= 0 and caja[1] <= 1366 and caja[2], caja
    toca('h2'); assert not visto('[data-dia="NOV"]')
    toca('#dias [data-menuc]'); toca('[data-dia="TRA"]'); pg.wait_for_timeout(300); assert V("()=>__APP.dia") == 'TRA' and not visto('[data-dia="NOV"]')
    # 2. los 30 días caben a 1366 y arrancan en gris
    assert V("()=>{const l=document.querySelector('.dias-l');return l.scrollWidth<=l.clientWidth+1}"), 'los días no caben'
    col = lambda d: V("d=>[...document.querySelector(`.dias-l [data-dia='${d}']`).classList].find(c=>['ok','mal','nada'].includes(c))", d)
    assert col('05') == 'nada'
    # 3. pasos: el plan se abre solo mientras falta; al cerrarlo se recuerda en otro día
    toca('[data-dia="05"]'); pg.wait_for_timeout(300); ab = lambda n: V("n=>document.querySelector(`[data-paso='${n}']`).open", n)
    print('pasos abiertos sin armar:', ab(1), ab(2)); assert ab(2)
    toca('[data-paso="2"]>summary'); pg.wait_for_timeout(200); toca('[data-dia="06"]'); pg.wait_for_timeout(300); assert not ab(2)
    # 4. marcar el día desde su menú; Historial y Nueva ventana viven en Archivo
    toca('.av-m'); toca('[data-avance="armado"]'); pg.wait_for_timeout(300); assert V("()=>__APP.rec.dias['06'].avance") == 'armado' and col('06') == 'mal'
    assert pg.locator('#bHist').count() == 0 and not visto('[data-acc="verHist"]'); toca('#bArchivo'); assert visto('[data-acc="verHist"]') and visto('#bVentana'); pg.keyboard.press('Escape'); toca('h2')
    # 5. programación: importar y exportar a la vista; lo demás en su menú; reglas plegadas; colores y mes anterior ocultos
    toca('[data-dia="PROG"]'); pg.wait_for_timeout(500)
    assert visto('#bImpProg') and visto('#bExpProg') and not visto('#bAddPersona') and not visto('#cfgTope')
    # 6. nada se sale por la derecha en ninguna pantalla
    for d in ('05', 'PROG', 'RES', 'AUD', 'REG', 'ITI', 'MAN', 'NOV', 'TRA'):
        toca(f'[data-dia="{d}"]'); pg.wait_for_timeout(300); w = V("()=>document.documentElement.scrollWidth"); assert w <= 1366, (d, w)
    print('errores', err); assert not err; b.close()
print('ok')
