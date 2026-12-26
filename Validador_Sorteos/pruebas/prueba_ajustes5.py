# Mover un vuelo de una fila armada por la máquina quita su "?" y recalcula el horario; encabezados de 15 min;
# marcador Armado/Revisado; carga de una aerolínea; grupo de personal concreto manda sobre TODO; tolerancia en la ficha.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
os.makedirs(SAL, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1500, 'height': 950})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js: pg.evaluate(js)
    d = V("()=>Object.keys(__APP.rec.vuelos).sort()[2]")
    pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(300)
    # 3. un encabezado por cuadrito
    hs = pg.locator('#tablero .eje .h').all_inner_texts(); print('1 encabezados:', len(hs), hs[:5]); assert len(hs) == 96 and hs[:4] == ['00:00', '00:15', '00:30', '00:45']
    pg.screenshot(path=os.path.join(SAL, 'ajustes5_eje.png'), clip={'x': 0, 'y': 300, 'width': 1500, 'height': 260})
    # 1. ubicar, luego quitar un vuelo de una fila con "?"
    V(f"async()=>{{await __acciones.ubicarVuelosDia('{d}',8); __acciones.cambio('{d}',()=>{{}});}}"); pg.wait_for_timeout(300)
    r = V(f"""()=>{{const fs=__APP.rec.dias['{d}'].filas;const i=fs.findIndex(f=>f.porque&&f.asig.length>=2);return i}}""")
    assert r >= 0
    antes = V(f"()=>{{const f=__APP.rec.dias['{d}'].filas[{r}];return [f.horario,f.asig.length,!!f.porque]}}")
    V(f"()=>__acciones.cambio('{d}',dd=>{{dd.filas[{r}].asig.pop()}})"); pg.wait_for_timeout(300)
    desp = V(f"()=>{{const f=__APP.rec.dias['{d}'].filas.find(f=>f.id===__APP.rec.dias['{d}'].filas[{r}].id);return [f.horario,f.asig.length,!!f.porque,f.horAuto]}}")
    print('2 fila antes', antes, '→ después', desp)
    assert desp[2] is False and desp[3] is True and desp[1] == antes[1] - 1
    otras = V(f"()=>__APP.rec.dias['{d}'].filas.filter(f=>f.porque).length"); print('  las demás conservan su ?:', otras); assert otras >= 1
    # 4. marcador
    pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(300)
    pg.click('[data-avance="revisado"]'); pg.wait_for_timeout(300)
    print('3 avance:', V(f"()=>__APP.rec.dias['{d}'].avance"), pg.locator('.menu-nota').first.text_content())
    assert V(f"()=>__APP.rec.dias['{d}'].avance") == 'revisado' and pg.locator(f'.dia-t.av-revisado[data-dia="{d}"]').count() == 1
    V(f"()=>__acciones.cambio('{d}',dd=>{{dd.filas[{r}].asig.pop()}})"); pg.wait_for_timeout(300)
    print('  tras un cambio:', V(f"()=>__APP.rec.dias['{d}'].avance")); assert V(f"()=>__APP.rec.dias['{d}'].avance") == 'armado'
    pg.wait_for_timeout(1500); pg.reload(); pg.wait_for_timeout(2500)
    print('  tras recargar:', V(f"()=>__APP.rec.dias['{d}'].avance")); assert V(f"()=>__APP.rec.dias['{d}'].avance") == 'armado'
    # 6. carga con aerolínea
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(400)
    pg.click('#bAddCarga'); pg.wait_for_timeout(300)
    sel = pg.locator('#tFijos tr').last.locator('select[data-k="cubre"]'); assert sel.count() == 1
    sel.select_option('JETSMART'); pg.wait_for_timeout(300)
    fj = V("()=>{const l=__acciones.fijosBase(__APP.rec.base);const f=l[l.length-1];return [f.tipo,f.cubre,f.etiqueta]}"); print('4 carga:', fj)
    assert fj[0] == 'CARGA' and fj[1] == 'JETSMART'
    # 2. tolerancia en la ficha: apagada por defecto, con minutos y horas
    assert V("()=>__APP.rec.cfg.tolActiva") is False and pg.locator('#cfTolMin').input_value() == '15' and pg.locator('#cfTolH').input_value() == '3'
    pg.check('#cfTol'); pg.fill('#cfTolMin', '30'); pg.fill('#cfTolH', '2.5'); pg.click('#bGuardarCfg'); pg.wait_for_timeout(300)
    print('5 tolerancia:', V("()=>[__APP.rec.cfg.tolActiva,__APP.rec.cfg.tolMin,__APP.rec.cfg.tolDesdeH]")); assert V("()=>[__APP.rec.cfg.tolActiva,__APP.rec.cfg.tolMin,__APP.rec.cfg.tolDesdeH]") == [True, 30, 2.5]
    # 7. CARGA + TODO: solo cuenta CARGA
    t = V("()=>{const p={tipos:['TODO','CARGA'],cursos:[]};return [__prog.tiposDe(p), !!__prog.noCumple(p,{tipo:'AGENTE DE VUELO',cursos:[]}), !!__prog.noCumple(p,{tipo:'CARGA',cursos:[]}), !!__prog.noCumple({tipos:['TODO'],cursos:[]},{tipo:'CARGA',cursos:[]})]}")
    print('6 grupo de personal:', t); assert t == [['CARGA'], True, False, False]
    # 8. soltar un vuelo en una fila con horario a mano que no lo cubre: el horario se amplía (no se acorta)
    d = V("()=>Object.keys(__APP.rec.vuelos).sort()[6]")
    pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(300)
    am = V(f"""()=>{{const v=__acciones.val('{d}');const p=v.pendientes.filter(p=>p.ini>=40).sort((a,b)=>a.ini-b.ini)[0];
       const i=__APP.rec.dias['{d}'].filas.findIndex(f=>!f.fijo&&!f.marca&&!f.horario&&!f.asig.length);let out=null;
       __acciones.cambio('{d}',dd=>{{dd.filas[i].horario='06:00 A 08:00';dd.filas[i].asig.push({{fid:p.fid,k:p.k}});out=__acciones.ampliarHorario('{d}',dd.filas[i],p.fid,p.k)}});
       const dentro=__acciones.ampliarHorario('{d}',__APP.rec.dias['{d}'].filas[i],p.fid,p.k);
       return [out,dentro,__acciones.val('{d}').filas?null:0, p.ini]}}""")
    print('7 ampliar horario:', am); assert am[0] and am[0].startswith('06:00 A ') and am[0] != '06:00 A 08:00' and am[1] is None
    assert not err, err
    print('Todo bien en ajustes.')
