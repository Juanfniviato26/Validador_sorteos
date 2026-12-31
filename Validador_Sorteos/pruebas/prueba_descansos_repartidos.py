# Calcular descansos: de todas las personas a la vez, después de 4 a 7 días trabajados, nunca en los días marcados (vuelos y carga
# por aparte), menos descansos donde hay más turnos o gente en curso, y un análisis antes de aplicar.
import os, time
from collections import Counter
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
PV = {0: 27, 1: 27, 2: 17, 3: 27, 4: 17, 5: 23, 6: 20}; PC = {0: 6, 1: 6, 2: 7, 3: 7, 4: 5, 5: 6, 6: 6}   # turnos por día de la semana (0 domingo)
NOV, NOC = (0, 1, 3), (2, 3)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 768}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(600); pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    def armar(nv, nc):
        g = [{'id': f'a{i}', 'nombre': f'AGENTE {i:02d}', 'cedula': str(i), 'tipos': ['AGENTE DE VUELO'], 'cursos': []} for i in range(nv)] + [{'id': f'c{i}', 'nombre': f'CARGA {i}', 'cedula': str(60 + i), 'tipos': ['CARGA'], 'cursos': []} for i in range(nc)] + [{'id': f'p{i}', 'nombre': f'PERCNOTA {i}', 'cedula': str(90 + i), 'tipos': ['PERCNOTA'], 'cursos': []} for i in range(3)]
        V("""([l,P,Q])=>{__APP.reglas.personas={CLO:l};__APP.rec.prog={celdas:{}};for(const d in __APP.rec.dias){const w=new Date('2026-11-'+d+'T00:00:00Z').getUTCDay();const F=(k,n,x)=>Array.from({length:n},(_,i)=>Object.assign({id:k+d+i,marca:'',estado:'',horario:'06:00 A 14:00',asig:[],texto:{}},x));
          __APP.rec.dias[d].filas=[...F('x',P[w],{}),...F('y',Q[w],{fijo:{tipo:'CARGA',clave:'q',id:'q',etiqueta:'CARGA',cubre:'*'}})]}__APP.dia='PROG';__APP.progVista='disponibles';__acciones.render()}""", [g, {str(k): v for k, v in PV.items()}, {str(k): v for k, v in PC.items()}])
    DOW = lambda d: (d - 1) % 7      # el 1 de noviembre de 2026 es domingo
    CEL = "()=>{const o={};for(const p of __prog.personas())o[p.id]=Array.from({length:30},(_,i)=>{const c=((__APP.rec.prog.celdas||{})[p.id]||{})['2026-11-'+String(i+1).padStart(2,'0')];return c&&c.t==='D'?(c.dAuto?'d':'D'):c&&c.t==='VACACIONES'?'v':c&&c.t?'x':'.'}).join('');return o}"
    armar(28, 8)
    # 1. los días se marcan por aparte para vuelos y carga
    pg.click('[data-gdesc="VUELOS"] [data-dow="1"]'); pg.wait_for_timeout(150); pg.click('[data-gdesc="CARGA"] [data-dow="4"]'); pg.wait_for_timeout(150); pg.click('[data-gdesc="CARGA"] [data-dow="2"]'); pg.wait_for_timeout(150)
    C = V("()=>__prog.cfgDescansos()"); print(C); assert sorted(C['prohibidos']['VUELOS']) == [0, 1, 3] and sorted(C['prohibidos']['CARGA']) == [2, 3] and (C['min'], C['max']) == (4, 7)
    # 2. un descanso a mano, vacaciones, y dos en curso el jueves 5; se ve el análisis y no cambia nada hasta aceptar
    V("()=>{__prog.ponerCelda('a0','2026-11-12',{t:'D'});for(const d of [17,18,19,20,21])__prog.ponerCelda('a1','2026-11-'+d,{t:'VACACIONES'});for(const x of ['a2','a3'])__prog.ponerCelda(x,'2026-11-05',{t:'CURSO JA 08:00 A 12:00'});__acciones.render()}")
    pg.screenshot(path=os.path.join(SAL, 'disponibilidad.png'), full_page=True)
    antes = V("()=>JSON.stringify(__APP.rec.prog.celdas)"); t0 = time.time(); pg.click('#bCalcDesc'); pg.wait_for_selector('.an-dos', timeout=60000); print('segundos', round(time.time() - t0, 1)); tx = pg.inner_text('#dlgCuerpo'); print(tx[:700]); assert V("()=>JSON.stringify(__APP.rec.prog.celdas)") == antes and 'Todavía no se ha cambiado nada' in tx
    pg.screenshot(path=os.path.join(SAL, 'descansos_analisis.png')); pg.click('#dlgPie button >> nth=0'); pg.wait_for_timeout(200); assert V("()=>JSON.stringify(__APP.rec.prog.celdas)") == antes and not V("()=>document.querySelector('#dlg').classList.contains('ancho')")
    pg.click('#bCalcDesc'); pg.wait_for_selector('.an-dos', timeout=60000); pg.click('#dlgPie .prim'); pg.wait_for_timeout(400)
    def tramos(v): return [len(x) for x in v.replace('D', 'd').replace('v', 'd').split('d')]
    def revisar(nv):
        F = V(CEL); falta = {}
        for k, v in F.items():
            if k[0] == 'p': continue
            no = NOV if k[0] == 'a' else NOC
            assert not [i + 1 for i, c in enumerate(v) if c == 'd' and DOW(i + 1) in no], (k, v)      # nunca en un día marcado
            t = tramos(v); assert max(t) <= 7, (k, v); assert all(4 <= x <= 7 for x in t[1:-1] if x) or 'v' in v or 'D' in v, (k, v, t)
        for d in range(1, 31):
            for l, P in (('a', PV), ('c', PC)): falta[(l, d)] = max(0, P[DOW(d)] - sum(v[d - 1] == '.' for k, v in F.items() if k[0] == l))
        print('descansan', [sum(v[d - 1] in 'dD' for k, v in F.items() if k[0] != 'p') for d in range(1, 31)], '\nfaltan', {k: v for k, v in falta.items() if v}); return F, falta
    F, falta = revisar(28); assert F['a0'][11] == 'D' and F['a1'][16:21] == 'vvvvv' and max(falta.values()) <= 1 and sum(falta.values()) <= 3, falta
    assert {DOW(i + 1) for k, v in F.items() if k[0] == 'c' for i, c in enumerate(v) if c == 'd'} & {0, 1}      # carga sí descansa lunes y domingo
    # el resultado que muestra la pestaña es el mismo que se cuenta aquí
    r = V("()=>__prog.datosDisponibles().dias.map(x=>[x.g.VUELOS.falta,x.g.CARGA.falta])"); assert all(tuple(r[d - 1]) == (falta[('a', d)], falta[('c', d)]) for d in range(1, 31))
    # percnota conserva su ciclo 4x2, también en los días marcados
    P = [F[k] for k in F if k[0] == 'p']; assert any(DOW(i + 1) in NOV and c == 'd' for v in P for i, c in enumerate(v)) and all('dd....dd' in v for v in P), P
    # 3. al escribir una D a mano se recalcula solo esa fila y tampoco usa un día marcado
    dia = F['a5'].index('d') + 2; V("([p,i])=>{__APP.progVista='plantilla';__acciones.render()}", ['a5', dia]); pg.click(f'td.pc[data-p="a5"][data-iso="2026-11-{dia:02d}"]'); pg.wait_for_timeout(200); pg.click('.menu-p [data-m="D"]'); pg.wait_for_timeout(500); G, _ = revisar(28); print(F['a5'], G['a5']); assert G['a5'][dia - 1] == 'D' and all(G[k] == F[k] for k in F if k != 'a5')
    pg.click('#bDeshacer'); pg.wait_for_timeout(300); pg.click('#bDeshacer'); pg.wait_for_timeout(300); assert 'd' not in ''.join(V(CEL).values())
    # 4. con menos gente el faltante de los días marcados no se arregla, y el análisis lo dice; el resto queda parejo
    armar(25, 8); r = V("async()=>{const x=await __prog.proponerDescansos();return x.D.dias.map(y=>y.g.VUELOS.falta)}"); print(r); assert all(r[d - 1] == 2 for d in range(1, 31) if DOW(d) in NOV) and max(r) <= 3
    pg.click('#bCalcDesc'); pg.wait_for_selector('.an-dos', timeout=60000); tx = pg.inner_text('#dlgCuerpo'); assert 'Mover descansos no lo arregla' in tx and 'Faltan 2 de vuelos: nadie descansa' in tx, tx[:600]; pg.click('#dlgPie button >> nth=0')
    # 5. si se marcan todos los días de carga, no se pone ninguno y se avisa
    V("()=>{const c=__prog.cfgDescansos();c.prohibidos.CARGA=[0,1,2,3,4,5,6];__APP.reglas.descansos.CLO=c}"); r = V("async()=>{const x=await __prog.proponerDescansos();return {s:x.reparto.sinDia,n:Object.entries(x.prog.celdas).filter(([k,v])=>k[0]==='c'&&Object.values(v).some(c=>c.t==='D')).length}}"); print(r); assert r == {'s': 8, 'n': 0}
    # 6. con la semana anterior: quien viene de 7 sin descanso va de primero
    V("()=>{const c=__prog.cfgDescansos();c.prohibidos.CARGA=[2,3];__APP.reglas.descansos.CLO=c}"); armar(28, 8); V("()=>{for(let i=0;i<28;i++)for(let d=25;d<=31;d++)__prog.ponerCelda('a'+i,'2026-10-'+d,{t:i&&(d-25)===i%7?'D':'06:00 A 14:00'})}"); r = V("async()=>{const x=await __prog.proponerDescansos();return {a:x.avisos,c:x.prog.celdas.a0}}"); print([a for a in r['a'] if a['pid'][0] == 'a'][:4]); assert min(k for k, c in r['c'].items() if c.get('dAuto')) == '2026-11-03'
    # 7. cada carga de la base por aparte: sus días, su cuenta, y quien es de una no tapa el faltante de otra
    armar(28, 9)
    V("""()=>{const P=__prog.personas(),n=['COPA','LATAM','AEROMEXICO'];P.filter(p=>p.id[0]==='c').forEach((p,i)=>p.cargas=[n[Math.floor(i/3)]]);
      for(const d in __APP.rec.dias){let k=0;__APP.rec.dias[d].filas=__APP.rec.dias[d].filas.filter(f=>!f.fijo||k++<6).map((f,i,l)=>f);__APP.rec.dias[d].filas.filter(f=>f.fijo).forEach((f,i)=>f.fijo={tipo:'CARGA',clave:'q'+i%3,id:'q'+i%3,etiqueta:'CARGA',cubre:n[i%3]})}
      __APP.reglas.descansos.CLO={prohibidos:{VUELOS:[0,1,3],CARGA:[2,3]}};__acciones.render()}""")
    assert pg.locator('#cfgDesc .cd-f').evaluate_all('l=>l.map(x=>x.dataset.gdesc)') == ['VUELOS', 'CARGA|AEROMEXICO', 'CARGA|COPA', 'CARGA|LATAM'], pg.inner_text('#cfgDesc')
    assert '28 de vuelos, 3 de carga Aeromexico, 3 de carga Copa y 3 de carga Latam' in pg.inner_text('.disp-n')
    B = '[data-gdesc="CARGA|COPA"] [data-dow="%d"]'      # Copa: solo viernes y sábado; las otras siguen con martes y miércoles
    for n in (2, 3, 5, 6): pg.click(B % n); pg.wait_for_timeout(120)
    C = V("()=>__prog.cfgDescansos().prohibidos"); print(C); assert sorted(C['CARGA|COPA']) == [5, 6] and C['CARGA'] == [2, 3] and pg.get_attribute('[data-gdesc="CARGA|LATAM"] [data-dow="2"]', 'aria-pressed') == 'true'
    pg.click('#bCalcDesc'); pg.wait_for_selector('.an-dos', timeout=60000); tx = pg.inner_text('#dlgCuerpo'); assert all(x in tx for x in ('Descansan, carga Copa', 'Descansan, carga Latam', 'Descansan, carga Aeromexico', 'carga Copa, viernes y sábado')), tx[-900:]; pg.click('#dlgPie .prim'); pg.wait_for_timeout(400)
    F = V(CEL); K = {'COPA': ('c0', 'c1', 'c2'), 'LATAM': ('c3', 'c4', 'c5'), 'AEROMEXICO': ('c6', 'c7', 'c8')}
    for n, l in K.items():
        for k in l: assert not [i for i, c in enumerate(F[k]) if c == 'd' and DOW(i + 1) in ((5, 6) if n == 'COPA' else (2, 3))] and max(tramos(F[k])) <= 7, (n, F[k])
        x = [sum(F[k][d] == 'd' for k in l) for d in range(30)]; print(n, x); assert max(x) <= 1      # son 3 para 2 turnos: descansa uno por día
    assert V("()=>{const d=document.querySelector('.t-disp').parentElement;return d.scrollHeight<=d.clientHeight+1&&d.scrollWidth<=d.clientWidth+1}"), 'la tabla del mes queda recortada'
    pg.wait_for_timeout(5000)
    pg.screenshot(path=os.path.join(SAL, 'disponibilidad_cargas.png'), full_page=True)
    V("()=>{for(const p of ['c0','c1'])__prog.ponerCelda(p,'2026-11-10',{t:'VACACIONES'});__acciones.render()}"); x = V("()=>{const y=__prog.datosDisponibles().dias[9];return Object.fromEntries(Object.entries(y.g).map(([k,v])=>[k,[v.resta,v.falta]]))}"); print(x); assert x['CARGA|COPA'][1] >= 1 and x['CARGA|LATAM'][1] == 0 and x['CARGA|LATAM'][0] >= 1
    # alguien de carga sin aerolínea sí cubre cualquiera, y aparece como carga general
    V("()=>{const p=__prog.personas().find(p=>p.id==='c8');delete p.cargas;__acciones.render()}"); assert 'Carga general' in pg.inner_text('#cfgDesc')
    print('errores', err); assert not err; b.close()
print('ok')
