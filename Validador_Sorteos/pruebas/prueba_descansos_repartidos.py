# Poner descansos reparte los de todas las personas a la vez: nadie descansa en los días marcados (lunes, miércoles y domingo),
# menos descansos en los días que piden más turnos, el faltante repartido, y un cuadro por día antes de aplicar.
import os, time
from collections import Counter
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
PIDE = {0: 34, 1: 34, 2: 22, 3: 34, 4: 24, 5: 30, 6: 24}   # turnos por día de la semana (0 domingo)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 768}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(600); pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    def armar(n):
        g = [{'id': f'a{i}', 'nombre': f'AGENTE {i:02d}', 'cedula': str(i), 'tipos': ['AGENTE DE VUELO'], 'cursos': []} for i in range(n)] + [{'id': f'p{i}', 'nombre': f'PERCNOTA {i}', 'cedula': str(90 + i), 'tipos': ['PERCNOTA'], 'cursos': []} for i in range(3)]
        V("""([l,P])=>{__APP.reglas.personas={CLO:l};__APP.rec.prog={celdas:{}};for(const d in __APP.rec.dias){const w=new Date('2026-11-'+d+'T00:00:00Z').getUTCDay();
          __APP.rec.dias[d].filas=Array.from({length:P[w]},(_,i)=>({id:'x'+d+i,marca:'',estado:'',horario:'06:00 A 14:00',asig:[],texto:{}}))}__APP.dia='PROG';__APP.progVista='restricciones';__acciones.render()}""", [g, {str(k): v for k, v in PIDE.items()}])
    DOW = lambda d: (d - 1) % 7      # el 1 de noviembre de 2026 es domingo
    CEL = "()=>{const o={};for(const p of __prog.personas())o[p.id]=Array.from({length:30},(_,i)=>{const c=((__APP.rec.prog.celdas||{})[p.id]||{})['2026-11-'+String(i+1).padStart(2,'0')];return c&&c.t==='D'?(c.dAuto?'d':'D'):c&&c.t?'x':'.'}).join('');return o}"
    armar(34)
    # 1. la fila "Todos menos percnota" marca el día en todos los grupos, menos percnota
    pg.wait_for_selector('#descTodos')
    for n in (0, 1, 3): pg.check(f'#descTodos [data-dow="{n}"]'); pg.wait_for_timeout(100)
    pg.uncheck('tr[data-gdesc="CARGA"] [data-dow="4"]'); pg.wait_for_timeout(100); C = V("()=>__prog.cfgDescansos().prohibidos"); print(C); assert all(sorted(C[g]) == [0, 1, 3] for g in ('AGENTE DE VUELO', 'CARGA', 'TERNA', 'TODO', 'SUPERVISOR')) and not C.get('PERCNOTA')
    pg.screenshot(path=os.path.join(SAL, 'descansos_dias.png'))
    pg.uncheck('tr[data-gdesc="CARGA"] [data-dow="1"]'); assert not pg.is_checked('#descTodos [data-dow="1"]'); pg.check('tr[data-gdesc="CARGA"] [data-dow="1"]'); assert pg.is_checked('#descTodos [data-dow="1"]')
    # 2. se calcula, se ve el cuadro y no cambia nada hasta aceptar
    V("()=>{__APP.progVista='plantilla';__acciones.render()}"); V("()=>{__prog.ponerCelda('a0','2026-11-12',{t:'D'});for(const d of [16,17,18,19,20])__prog.ponerCelda('a1','2026-11-'+d,{t:'VACACIONES'});__acciones.render()}")
    antes = V("()=>JSON.stringify(__APP.rec.prog.celdas)"); t0 = time.time(); pg.click('#bDescAuto'); pg.wait_for_timeout(200); pg.click('#dlgPie .prim'); pg.wait_for_selector('.t-cuadro-d', timeout=60000); print('segundos', round(time.time() - t0, 1)); tx = pg.inner_text('#dlgCuerpo'); print(tx[:330]); assert V("()=>JSON.stringify(__APP.rec.prog.celdas)") == antes
    pg.screenshot(path=os.path.join(SAL, 'descansos_cuadro.png')); pg.click('#dlgPie button >> nth=0'); pg.wait_for_timeout(200); assert V("()=>JSON.stringify(__APP.rec.prog.celdas)") == antes
    pg.click('#bDescAuto'); pg.wait_for_timeout(200); pg.click('#dlgPie .prim'); pg.wait_for_selector('.t-cuadro-d', timeout=60000); pg.click('#dlgPie .prim'); pg.wait_for_timeout(400)
    def revisar(n, tope):
        F = V(CEL); A = {k: v for k, v in F.items() if k[0] == 'a'}; dia = Counter(); peor = 0
        for k, v in A.items():
            assert not [i + 1 for i, c in enumerate(v) if c == 'd' and DOW(i + 1) in (0, 1, 3)], (k, v)      # nunca en un día prohibido
            r = m = 0
            for c in v: r = 0 if c in 'dDx' else r + 1; m = max(m, r)
            assert m <= tope and 3 <= sum(c in 'dDx' for c in v) <= 9, (k, v)
        falta = {d: max(0, PIDE[DOW(d)] - sum(v[d - 1] == '.' for v in A.values())) for d in range(1, 31)}; desc = {d: sum(v[d - 1] in 'dD' for v in A.values()) for d in range(1, 31)}
        print(n, 'descansan', list(desc.values()), 'faltan', list(falta.values())); return F, falta, desc
    F, falta, desc = revisar(34, 6); assert F['a0'][11] == 'D' and F['a1'][15:20] == 'xxxxx'
    assert all(falta[d] <= (1 if 16 <= d <= 20 else 0) for d in falta if DOW(d) in (0, 1, 3)), falta      # solo falta quien está de vacaciones
    vie = [desc[d] for d in desc if DOW(d) == 5]; otros = [desc[d] for d in desc if DOW(d) in (2, 4, 6)]; assert max(vie) < sum(otros) / len(otros), (vie, otros); assert max(falta.values()) <= 2, falta
    # percnota conserva su ciclo 4x2, también en los días marcados
    P = [F[k] for k in F if k[0] == 'p']; print(P[0]); assert any(DOW(i + 1) in (0, 1, 3) and c == 'd' for v in P for i, c in enumerate(v)) and 'dd....dd' in P[0]
    pg.click('#bDeshacer'); pg.wait_for_timeout(300); assert 'd' not in ''.join(V(CEL).values())
    # 3. con 30 personas falta gente: los días marcados faltan 4 (ya trabajan todos) y el resto queda parejo
    armar(30); V("()=>{__APP.progVista='plantilla';__acciones.render()}"); r = V("async()=>{const x=await __prog.proponerDescansos();return x.cuadro}"); f = {int(x['iso'][8:]): x['faltan'] for x in r}; print(f)
    assert all(f[d] == 4 for d in f if DOW(d) in (0, 1, 3)); o = [f[d] for d in f if DOW(d) in (2, 4, 5, 6)]; assert max(o) <= 4, o
    # 4. sin 7 días seguidos aunque haya descansos la semana anterior, y quien viene de 7 sin descanso va de primero
    armar(34); V("()=>{for(let i=0;i<34;i++)for(let d=25;d<=31;d++)__prog.ponerCelda('a'+i,'2026-10-'+d,{t:i&&(d-25)===i%7?'D':'06:00 A 14:00'})}"); r = V("async()=>{const x=await __prog.proponerDescansos();return {a:x.avisos,c:x.prog.celdas.a0,cu:x.cuadro}}"); print([a for a in r['a'] if a['pid'][0] == 'a']); assert min(k for k, c in r['c'].items() if c.get('dAuto')) == '2026-11-03'
    print('errores', err); assert not err; b.close()
print('ok')
