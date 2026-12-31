# Calcular descansos con los turnos ya puestos: levanta lo que puso la app (turnos y D, también los de versiones anteriores), respeta lo
# escrito a mano, deja el rango libre (2 a 5, 3 a 6...) y los faltantes de Disponibilidad son los mismos de la Programación.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
PV = {0: 22, 1: 22, 2: 17, 3: 22, 4: 17, 5: 20, 6: 19}
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 768}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(600); pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    g = [{'id': f'a{i}', 'nombre': f'AGENTE {i:02d}', 'tipos': ['AGENTE DE VUELO'], 'cursos': []} for i in range(28)] + [{'id': f'p{i}', 'nombre': f'PERCNOTA {i}', 'tipos': ['PERCNOTA'], 'cursos': []} for i in range(3)]
    def armar(restr=()):
        V("""([l,P,R])=>{__APP.reglas.personas={CLO:l};__APP.rec.prog={celdas:{}};__APP.reglas.descansos={CLO:{prohibidos:{VUELOS:[0,1,3],CARGA:[3,4]}}};(__APP.reglas.restricciones||={}).CLO=R;
          for(const d in __APP.rec.dias){const w=new Date('2026-11-'+d+'T00:00:00Z').getUTCDay();__APP.rec.dias[d].filas=[...Array.from({length:P[w]},(_,i)=>({id:'x'+d+i,marca:'',estado:'',horario:i%2?'05:00 A 13:00':'14:00 A 22:00',asig:[],texto:{}})),{id:'q'+d,marca:'',estado:'',horario:'18:00 A 06:00',asig:[],texto:{},fijo:{tipo:'PERC',clave:'q',id:'q',etiqueta:'PER',cubre:'*'}}]}
          __APP.dia='PROG';__APP.progVista='disponibles';__acciones.render()}""", [g, {str(k): v for k, v in PV.items()}, list(restr)])
    DOW = lambda d: (d - 1) % 7      # el 1 de noviembre de 2026 es domingo
    CEL = "()=>{const o={};for(const p of __prog.personas())o[p.id]=Array.from({length:30},(_,i)=>{const c=((__APP.rec.prog.celdas||{})[p.id]||{})['2026-11-'+String(i+1).padStart(2,'0')];return !c?'.':c.fila?'x':c.t==='D'?(c.dAuto?'d':c.auto?'v':'D'):c.t?'m':'.'}).join('');return o}"
    def calcular(poner=True):
        pg.click('#bCalcDesc'); pg.wait_for_selector('.an-dos', timeout=150000); t = pg.inner_text('#dlgCuerpo'); pg.click('#dlgPie button >> nth=%d' % (1 if poner else 0)); pg.wait_for_timeout(500); return t
    IGUAL = """()=>{const V=__prog.validarProg();return __prog.datosDisponibles().dias.map(x=>[x.sin.length,V.pendientes[x.iso].length,x.sorteo.turnos,V.porDia[x.iso].sinPersona])}"""
    def concuerda():
        r = V(IGUAL); assert all(a == c == n for a, c, t, n in r), r
        f = {k[0]: k[1:] for k in V("()=>[...document.querySelectorAll('#main .t-disp tbody tr')].map(r=>[...r.cells].map(c=>c.innerText.trim()))")}
        assert [int(x.replace('✓', '0')) for x in f['Sin persona']] == [x[0] for x in r] and [int(x) for x in f['Con persona']] == [x[2] - x[0] for x in r]; return sum(x[0] for x in r)
    def rango(F, a, z):
        for k, v in F.items():
            if k[0] != 'a': continue
            assert not [i + 1 for i, c in enumerate(v) if c == 'd' and DOW(i + 1) in (0, 1, 3)], (k, v)
            t = [len(x) for x in v.replace('D', 'd').split('d')]; assert max(t) <= z and all(a <= x for x in t[1:-1] if x), (k, v, t)
    # 1. de cero: descansos y turnos juntos; al cancelar no cambia nada
    armar(); antes = V("()=>JSON.stringify(__APP.rec.prog)"); calcular(False); assert V("()=>JSON.stringify(__APP.rec.prog)") == antes
    calcular(); F = V(CEL); rango(F, 4, 7); d1 = sum(v.count('d') for v in F.values()); s1 = concuerda(); print('de cero', d1, 'descansos', s1, 'sin persona'); assert sum(v.count('x') for v in F.values()) > 500
    # 2. los turnos ubicados primero, sin descansos, más D de una versión anterior y cosas a mano: el resultado es igual de bueno
    armar(); V("()=>{__prog.ubicarPersonas();for(const p of __prog.personas())if(p.id[0]==='a')for(const d of [6,13])__prog.ponerCelda(p.id,'2026-11-'+String(d).padStart(2,'0'),{t:'D',auto:true});__prog.ponerCelda('a0','2026-11-10',{t:'D'});__prog.ponerCelda('a1','2026-11-12',{fila:'x120'});__prog.ponerCelda('a2','2026-11-17',{t:'06:00 A 12:00'});__acciones.render()}")
    calcular(); F = V(CEL); rango(F, 1, 7); s2 = concuerda(); d2 = sum(v.count('d') + v.count('D') for v in F.values()); print('recalculado', d2, 'descansos', s2, 'sin persona'); assert abs(d2 - d1) <= 6 and s2 <= s1 + 4 and 'v' not in ''.join(F.values())
    assert F['a0'][9] == 'D' and F['a2'][16] == 'm' and V("()=>__APP.rec.prog.celdas.a1['2026-11-12']") == {'fila': 'x120'}
    pg.click('#bDeshacer'); pg.wait_for_timeout(300); assert ''.join(V(CEL).values()).count('v') >= 40
    # 3. el rango es libre: 2 a 5 busca 5, 3 a 6 busca 6; el primero nunca queda mayor que el segundo
    for a, z in ((2, 5), (3, 6)):
        armar(); pg.fill('#dMin', str(a)); pg.press('#dMin', 'Tab'); pg.wait_for_timeout(200); pg.fill('#dMax', str(z)); pg.press('#dMax', 'Tab'); pg.wait_for_timeout(200)
        t = calcular(); assert f'Descansan después de {a} a {z} días' in t and f'Descansan tras {z} días' in t, t; rango(V(CEL), a, z); print(a, z, concuerda())
    pg.fill('#dMin', '9'); pg.press('#dMin', 'Tab'); pg.wait_for_timeout(200); c = V("()=>__prog.cfgDescansos()"); assert (c['min'], c['max']) == (9, 9), c
    # 4. con gente que no puede salir tarde, el análisis dice que es por la restricción y el número es el mismo después de poner
    armar([{'id': f'r{i}', 'pid': f'a{i}', 'tipo': 'noSaleDesde', 'a': 900, 'cuando': {'modo': 'siempre'}} for i in range(20)])
    t = calcular(False); print(' '.join(t.split())[:900]); assert 'por restricciones de horario' in t; n = int(t.split('Quedan ')[1].split()[0])
    pg.screenshot(path=os.path.join(SAL, 'descansos_faltantes.png')); calcular(); m = concuerda(); print('análisis', n, 'después', m); assert abs(n - m) <= 3
    pg.screenshot(path=os.path.join(SAL, 'disponibilidad_faltantes.png'), full_page=True)
    pg.click('#main .t-disp td.falta[data-dispdia] >> nth=0'); pg.wait_for_timeout(400); assert 'Turnos sin persona' in pg.inner_text('#dlgCuerpo'); pg.screenshot(path=os.path.join(SAL, 'dia_faltantes.png'))
    print('errores', err); assert not err; b.close()
print('ok')
