# Novedades de COPA (FECHA mes/día en texto con Día de la semana, No. Vuelo, Origen, Destino, Hora salida) y
# aerolíneas con "solo cuentan estos destinos" / "no cuentan estos destinos" en la Ficha.
import os, datetime
from openpyxl import Workbook
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
os.makedirs(SAL, exist_ok=True)
DIAS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1500, 'height': 950})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    copa = V("()=>['03','04','05'].flatMap(d=>__APP.rec.vuelos[d].filter(v=>v.proyecto==='COPA').map(v=>({d,num:v.num,etd:v.etd,dest:v.destino,id:v.id,cod:v.codigo})))")
    print('COPA en el manning 3-5 nov:', len(copa))
    wb = Workbook(); ws = wb.active; ws.append(['FECHA', 'Día de la semana', 'No. Vuelo', 'Origen', 'Destino', 'Hora salida', 'Hora llegada'])
    atr, ade, can = copa[0], copa[1], copa[2]
    for v in copa:
        if v is can: continue
        etd = v['etd'] + (30 if v is atr else -20 if v is ade else 0)
        f = datetime.date(2026, 11, int(v['d']))
        fecha = f if v['d'] == '05' else f.strftime('%m/%d/%Y')      # un día como fecha de Excel, los otros como texto mes/día
        ws.append([fecha, DIAS[f.weekday()], v['num'], 'CLO', v['dest'], datetime.time(etd // 60, etd % 60), datetime.time(0, 0)])
        ws.append([fecha, DIAS[f.weekday()], v['num'] + 1, v['dest'], 'CLO', datetime.time(1, 0), datetime.time(3, 0)])   # llegada: otra ruta, no cuenta
    ws.append(['11/04/2026', 'Wednesday', 999, 'CLO', 'PTY', datetime.time(20, 15), datetime.time(22, 0)])                # nuevo
    ruta = os.path.join(SAL, 'copa_itinerario.xlsx'); wb.save(ruta)
    pg.click('[data-dia="NOV"]'); pg.wait_for_timeout(300)
    assert pg.locator('[data-nov="COPA"]').count() == 1
    pg.click('[data-nov="COPA"]'); pg.set_input_files('#fNov', ruta); pg.wait_for_timeout(1500)
    tipos = V("()=>{const r=__APP.novPrev.find(x=>x.fuente==='COPA').res.cambios;return r.map(c=>c.tipo+' '+c.dia+' '+(c.codigo||c.vuelo)+(c.min?' '+c.min:''))}")
    print('cambios COPA:', tipos)
    assert sorted(t.split()[0] for t in tipos) == ['ADELANTO', 'ATRASO', 'CANCELADO', 'NUEVO']
    assert f"ATRASO {atr['d']} {atr['cod']} 30" in tipos and f"ADELANTO {ade['d']} {ade['cod']} 20" in tipos and f"CANCELADO {can['d']} {can['cod']}" in tipos and 'NUEVO 04 999' in tipos
    pg.screenshot(path=os.path.join(SAL, 'copa_novedades.png'))
    pg.click('[data-aplnov="0"]'); pg.wait_for_timeout(800); pg.click('#dlgPie button:has-text("Ahora no")'); pg.wait_for_timeout(300)
    org = V(f"()=>__APP.rec.vuelos['{can['d']}'].find(v=>v.id==='{can['id']}').cancelado"); print('  cancelado:', org); assert org['archivo'] == 'copa_itinerario.xlsx' and org['fuente'] == 'COPA'
    # fecha ambigua: 12/01/2026 Tuesday es el 1 de diciembre (mes/día), 01/12/2026 Monday es el 12 de enero
    print('  fechas:', V("()=>[__acciones.fechaCopa('12/01/2026','Tuesday'),__acciones.fechaCopa('01/12/2026','Monday'),__acciones.fechaCopa('13/01/2026','Tuesday')]"))
    assert V("()=>[__acciones.fechaCopa('12/01/2026','Tuesday'),__acciones.fechaCopa('01/12/2026','Monday'),__acciones.fechaCopa('13/01/2026','Tuesday')]") == ['2026-12-01', '2026-01-12', '2026-01-13']
    # destinos por aerolínea: JetSMART solo BOG
    tot = V("()=>Object.values(__APP.rec.vuelos).flat().filter(v=>v.proyecto==='JETSMART'&&!v.excluido).length")
    bog = V("()=>Object.values(__APP.rec.vuelos).flat().filter(v=>v.proyecto==='JETSMART'&&v.destino==='BOG').length")
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(500)
    pg.click('#bAddX'); pg.wait_for_timeout(400)
    fila = pg.locator('#tExcl tr').last
    fila.locator('input[data-k="proyecto"]').fill('JETSMART'); fila.locator('input[data-k="proyecto"]').dispatch_event('change'); pg.wait_for_timeout(400)
    fila = pg.locator('#tExcl tr').last
    fila.locator('select[data-k="modo"]').select_option('solo'); pg.wait_for_timeout(400)
    pg.locator('#tExcl tr').last.locator('[data-elegirx]').click(); pg.wait_for_timeout(300)
    opciones = pg.locator('#dlgCuerpo .dest-lista label').all_inner_texts(); print('  destinos de JetSMART:', [' '.join(o.split()) for o in opciones][:8])
    pg.check('#dlgCuerpo .dest-lista input[value="BOG"]'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    quedan = V("()=>Object.values(__APP.rec.vuelos).flat().filter(v=>v.proyecto==='JETSMART'&&!v.excluido)")
    print('  JetSMART que cuentan:', len(quedan), 'de', tot, '| hacia BOG:', bog); assert len(quedan) == bog and all(v['destino'] == 'BOG' for v in quedan)
    pg.screenshot(path=os.path.join(SAL, 'destinos_aerolinea.png'))
    # cambiar a "no cuentan": se excluyen solo los de BOG
    pg.locator('#tExcl tr').last.locator('select[data-k="modo"]').select_option(''); pg.wait_for_timeout(500)
    q2 = V("()=>Object.values(__APP.rec.vuelos).flat().filter(v=>v.proyecto==='JETSMART'&&!v.excluido).length"); print('  sin BOG:', q2); assert q2 == tot - bog
    print('errores', err); assert not err
    b.close()
print('ok')
