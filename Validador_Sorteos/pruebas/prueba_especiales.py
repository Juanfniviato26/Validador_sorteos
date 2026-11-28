# Reglas especiales: un vuelo específico con otra cantidad de posiciones, vigencia por días y un rango de horas con esquema propio.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1600, 'height': 950})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js: pg.evaluate(js)
    v0 = V("()=>{const v=__APP.rec.vuelos['05'].find(v=>v.proyecto==='COPA'&&!v.excluido&&Math.max(...v.need)>0);return {id:v.id,vuelo:String(v.vuelo),num:v.num,max:Math.max(...v.need),fecha:v.fecha}}")
    print('vuelo COPA:', v0)
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    pg.click('#bAddE'); pg.wait_for_timeout(300)
    e = lambda k: f'#tEsp tr[data-e="0"] [data-ke="{k}"]'
    def poner(k, v):
        pg.fill(e(k), str(v)); pg.dispatch_event(e(k), 'change'); pg.wait_for_timeout(250)
    pg.select_option(e('proyecto'), 'COPA'); pg.wait_for_timeout(250); poner('vuelos', 'CM' + str(v0['num'])); poner('posiciones', v0['max'] + 1)
    print('  así queda:', pg.locator('#tEsp tr[data-e="0"] .esp-frase').inner_text())
    r = V(f"()=>{{const v=__APP.rec.vuelos['05'].find(v=>v.id==='{v0['id']}');return {{max:Math.max(...v.need),regla:v.regla,esp:!!v.especial}}}}")
    print('1 vuelo específico:', r); assert r['max'] == v0['max'] + 1 and r['regla'].startswith('ESPECIAL')
    otro = V(f"()=>__APP.rec.vuelos['05'].filter(v=>v.proyecto==='COPA'&&v.id!=='{v0['id']}'&&v.especial).length"); assert otro == 0
    # vigencia: solo el día de la semana que NO es el del vuelo
    pg.select_option(e('vigencia'), 'dias'); pg.wait_for_timeout(300)
    import datetime as dt
    w = (dt.date.fromisoformat(v0['fecha']).isoweekday()) % 7          # 0 = domingo
    pg.uncheck(f'#tEsp tr[data-e="0"] [data-edia="{w}"]'); pg.wait_for_timeout(300)
    r2 = V(f"()=>{{const v=__APP.rec.vuelos['05'].find(v=>v.id==='{v0['id']}');return [Math.max(...v.need),!!v.especial]}}")
    print('2 vigencia sin ese día:', r2); assert r2 == [v0['max'], False]
    pg.select_option(e('vigencia'), 'fechas'); pg.wait_for_timeout(300)
    poner('desde', v0['fecha']); poner('hasta', v0['fecha'])
    r3 = V(f"()=>[...Object.values(__APP.rec.vuelos)].flat().filter(v=>v.especial).map(v=>v.fecha)"); print('3 vigencia entre fechas:', r3); assert r3 and set(r3) == {v0['fecha']}
    # rango de horas con esquema propio: COPA que sale antes de las 10:00 lleva 180-0:3
    pg.click('#bAddE'); pg.wait_for_timeout(300)
    e1 = lambda k: f'#tEsp tr[data-e="1"] [data-ke="{k}"]'
    pg.select_option(e1('proyecto'), 'COPA'); pg.wait_for_timeout(250)
    pg.fill(e1('etdHasta'), '0959'); pg.dispatch_event(e1('etdHasta'), 'change'); pg.wait_for_timeout(250)
    pg.select_option(e1('modo'), 'esquema'); pg.wait_for_timeout(300)
    pg.fill(e1('tramos'), '180-0:3'); pg.dispatch_event(e1('tramos'), 'change'); pg.wait_for_timeout(300)
    r4 = V("""()=>{const vs=Object.values(__APP.rec.vuelos).flat().filter(v=>v.proyecto==='COPA'&&!v.excluido);
      return {temprano:vs.filter(v=>v.etd<=599).map(v=>[Math.max(...v.need),v.need.filter(x=>x>0).length,!!v.especial]).slice(0,3),
        tarde:vs.filter(v=>v.etd>599&&v.especial).length, etdHasta:__APP.reglas.especiales[1].etdHasta}}""")
    print('4 rango de horas:', r4, '|', pg.locator('#tEsp tr[data-e="1"] .esp-frase').inner_text()); assert r4['etdHasta'] == '09:59' and all(x[2] for x in r4['temprano']) and r4['tarde'] <= 1
    # destino + solo alargar (20 min antes -> 2 cuadritos, 15 después -> 1) combinado con nada más
    pg.click('#bAddE'); pg.wait_for_timeout(300)
    e2 = lambda k: f'#tEsp tr[data-e="2"] [data-ke="{k}"]'
    v2 = V("()=>{const v=Object.values(__APP.rec.vuelos).flat().find(v=>v.proyecto!=='COPA'&&!v.excluido&&!v.especial&&v.destino&&Math.max(...v.need)>0);return {id:v.id,p:v.proyecto,dest:v.destino,need:v.need.slice()}}")
    pg.select_option(e2('proyecto'), v2['p']); pg.wait_for_timeout(250)
    pg.click('#tEsp tr[data-e="2"] details.esp-dest summary'); pg.wait_for_timeout(150)
    pg.check(f'#tEsp tr[data-e="2"] [data-edest="{v2["dest"]}"]'); pg.wait_for_timeout(300)
    pg.select_option(e2('modo'), 'alargar'); pg.wait_for_timeout(250)
    pg.fill(e2('antes'), '20'); pg.dispatch_event(e2('antes'), 'change'); pg.wait_for_timeout(250)
    pg.fill(e2('despues'), '15'); pg.dispatch_event(e2('despues'), 'change'); pg.wait_for_timeout(300)
    n1 = V(f"()=>{{const v=Object.values(__APP.rec.vuelos).flat().find(v=>v.id==='{v2['id']}');return v.need.slice()}}")
    f0 = next(i for i, x in enumerate(v2['need']) if x); l0 = max(i for i, x in enumerate(v2['need']) if x)
    f1 = next(i for i, x in enumerate(n1) if x); l1 = max(i for i, x in enumerate(n1) if x)
    frase = pg.locator('#tEsp tr[data-e="2"] .esp-frase').inner_text()
    print('5 destino + alargar:', v2['p'], v2['dest'], (f0, l0), '->', (f1, l1), '|', frase)
    assert f1 == f0 - 2 and l1 == l0 + 1 and max(n1) == max(v2['need']) and 'destino' in frase and '30 min antes' in frase
    otro = V(f"()=>Object.values(__APP.rec.vuelos).flat().filter(v=>v.proyecto==='{v2['p']}'&&v.destino!=='{v2['dest']}'&&v.especial).length"); assert otro == 0
    print('errores', err); assert not err
    b.close()
print('ok')
