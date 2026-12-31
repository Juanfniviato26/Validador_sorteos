# Descansos automáticos: ciclo 6x1 y 4x2 (percnota), punto de partida en la semana anterior, día 1 para quien no
# tiene, días prohibidos por grupo, cupo desde la Cobertura, día fijo por restricción, vacaciones, incapacidad,
# y recálculo de la fila al poner un D a mano.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
FILAS = """()=>{const out={};const cols=__prog.columnasProg();for(const p of __APP.reglas.personas.CLO){out[p.id]=cols.map(i=>{const c=(__APP.rec.prog.celdas[p.id]||{})[i];return c?(c.t==='D'?(c.dAuto?'d':'D'):c.t==='VAC'?'V':c.t==='INC'?'I':'T'):'.'}).join('')}return out}"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1500, 'height': 950})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    ps = [{'id': f'c{i}', 'nombre': f'CARGA {i}', 'tipos': ['CARGA'], 'cursos': []} for i in range(4)]
    ps += [{'id': 'am', 'nombre': 'CARGA AEROMEXICO', 'tipos': ['CARGA'], 'cursos': []}]
    ps += [{'id': f'p{i}', 'nombre': f'PERCNOTA {i}', 'tipos': ['PERCNOTA'], 'cursos': []} for i in range(3)]
    ps += [{'id': f'a{i}', 'nombre': f'AGENTE {i}', 'tipos': ['AGENTE DE VUELO'], 'cursos': ['JA']} for i in range(8)]
    V("(l)=>{__APP.reglas.personas={CLO:l};}", ps)
    # semana anterior (25 a 31 oct): D en distintos días; a7 y c3 sin descanso; vacaciones e incapacidad en el mes
    V("""()=>{const c=__APP.rec.prog={celdas:{}};const put=(p,i,t)=>{(c.celdas[p]||={})[i]={t}};
      const prev=['2026-10-25','2026-10-26','2026-10-27','2026-10-28','2026-10-29','2026-10-30','2026-10-31'];
      const dIdx={c0:1,c1:3,c2:5,am:3,p0:5,p1:6,p2:2,a0:0,a1:1,a2:2,a3:3,a4:4,a5:5,a6:6};
      for(const p of __APP.reglas.personas.CLO) prev.forEach((iso,k)=>put(p.id,iso, dIdx[p.id]===k?'D':(p.id==='p0'&&k===6?'D':'05:00 A 13:00')));
      for(const i of ['2026-11-10','2026-11-11','2026-11-12','2026-11-13','2026-11-14']) put('a3',i,'VAC');
      put('a4','2026-11-18','INC');
      // carga AEROMEXICO: no trabaja los martes
      (__APP.reglas.restricciones||={}).CLO=[{id:'r1',pid:'am',tipo:'noTrabaja',cuando:{modo:'semana',dias:[2]}}];
    }""")
    # la carga que pide cada día sale de los turnos del sorteo: dos puestos fijos de carga todos los días
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(400)
    pg.click('#bAddCarga'); pg.wait_for_timeout(200); pg.click('#bAddCarga'); pg.wait_for_timeout(300)
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(500)
    REQ = V("()=>{const c=__prog.datosCobertura().porDia,o={};for(const i of Object.keys(c))o[i]=(c[i].CARGA||{}).req;return o}")
    print('carga requerida por día (del sorteo):', sorted(set(REQ.values()), key=str))
    assert not pg.locator('#bDescAuto').count()      # los descansos solo se calculan en Disponibilidad
    pg.click('[data-pvista="disponibles"]'); pg.wait_for_timeout(300); pg.click('#bCalcDesc'); pg.wait_for_selector('.an-dos', timeout=120000)
    print('resultado:', ' '.join(pg.locator('#dlgCuerpo').inner_text().split())[:600])
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(300); pg.click('[data-pvista="plantilla"]'); pg.wait_for_timeout(300)
    F = V(FILAS); cols = V("()=>__prog.columnasProg()")
    for k, v in F.items(): print(f'  {k:3s} {v[:7]}|{v[7:]}')
    mes = [i for i in cols if i >= '2026-11-01']; dow = lambda iso: V(f"()=>new Date('{iso}T00:00:00Z').getUTCDay()")
    DOW = {iso: dow(iso) for iso in mes}
    # 1. ciclos: nadie trabaja más de 7 días seguidos (6x1 con correr hasta 8) ni percnota más de 5
    def racha_max(s, neutros='IV'):
        m = r = 0
        for ch in s:
            if ch in 'dDV': r = 0
            elif ch == 'I': pass
            else: r += 1; m = max(m, r)
        return m
    for k, v in F.items():
        prev = v[:7]; ult = max(prev.rfind('D'), prev.rfind('V'))
        s = v[ult + 1:] if ult >= 0 else v[7:]          # desde el último descanso de la semana anterior
        lim = 5 if k.startswith('p') else 7
        assert racha_max(s) <= lim or k == 'p1', (k, v, racha_max(s))
    # 2. percnota: los descansos van de a 2
    for k in ['p0', 'p1', 'p2']:
        v = F[k][7:]; bloques = [len(x) for x in v.replace('D', 'd').split('d') if False]
        import re
        for m in re.finditer(r'd+', v): assert len(m.group(0)) in (2, 1) and (len(m.group(0)) == 2 or m.end() == len(v) or m.start() == 0), (k, v)
    # 3. agentes: ningún D automático miércoles ni domingo
    avisos = V("()=>__APP.rec.prog.avisosDesc")
    for k, v in F.items():
        if not k.startswith('a'): continue
        for iso, ch in zip(cols, v):
            assert not (iso in DOW and ch == 'd' and DOW[iso] in (3, 0)), (k, iso)
    # 4. carga AEROMEXICO descansa todos los martes; carga nunca miércoles ni jueves; cupo por día respetado
    for iso in mes:
        if DOW[iso] == 2: assert F['am'][cols.index(iso)] in 'dD', iso
    for iso in mes:
        n = sum(1 for k in ['c0', 'c1', 'c2', 'c3', 'am'] if F[k][cols.index(iso)] in 'dD')
        cap = 5 - (REQ.get(iso) or 0) if DOW[iso] not in (3, 4) else 0      # carga nunca descansa miércoles ni jueves
        assert n <= cap or F['am'][cols.index(iso)] in 'dD', (iso, n, cap)
    # 5. sin descanso la semana anterior: c3 descansa el día 1 (domingo: carga sí puede) y a7 (agente) el lunes 2
    print('  c3 día 1:', F['c3'][7], '| a7 días 1-2:', F['a7'][7:9])
    assert F['c3'][7] == 'd' and F['a7'][7:9] == '.d' and 'a7|2026-11-02' in avisos
    # 6. vacaciones reinician el conteo (a3 descansa 7 días después de volver); la incapacidad queda para revisar
    v = F['a3']; fin_vac = v.rindex('V'); print('  a3 tras vacaciones:', v[fin_vac + 1:]); assert 'd' in v[fin_vac + 1:fin_vac + 9]
    # 7. D a mano: la fila se recalcula desde ese D
    antes = F['a0']; primero = antes[7:].index('d') + 7; i0 = antes.index('d', primero + 1)   # el segundo D del mes
    nuevo = i0 - 1                                                                              # se adelanta un día a mano
    cel = pg.locator(f'td.pc[data-p="a0"][data-iso="{cols[nuevo]}"]'); cel.click(); pg.wait_for_timeout(200)
    pg.click('.menu-p [data-m="D"]'); pg.wait_for_timeout(600)
    despues = V(FILAS)['a0']; print('7 a0 antes  ', antes[7:], '\n  a0 después', despues[7:])
    assert despues[nuevo] == 'D' and despues[i0] != 'd' and racha_max(despues[7:]) <= 7
    sig = despues[nuevo + 1:].find('d'); assert 4 <= sig <= 7, sig
    # la fila recalculada tampoco usa un día prohibido
    assert not [c for c, x in zip(cols, despues) if c in DOW and x == 'd' and DOW[c] in (3, 0)]
    # 8. los días y el rango se cambian en Disponibilidad, vuelos y carga por aparte; lo que se tenía para agente pasa a vuelos
    V("()=>{(__APP.reglas.descansos||={}).CLO={prohibidos:{'AGENTE DE VUELO':[1],CARGA:[2]},minAdelantar:5,maxSeguidos:8}}")
    pg.click('[data-pvista="disponibles"]'); pg.wait_for_timeout(300)
    pg.click('[data-gdesc="VUELOS"] [data-dow="0"]'); pg.wait_for_timeout(200); pg.click('[data-gdesc="CARGA"] [data-dow="2"]'); pg.wait_for_timeout(200); pg.click('[data-gdesc="CARGA"] [data-dow="5"]'); pg.wait_for_timeout(200)
    pg.fill('#dMin', '3'); pg.dispatch_event('#dMin', 'change'); pg.wait_for_timeout(200)
    cfg = V("()=>__prog.cfgDescansos()"); print('8 config:', cfg); assert cfg == {'prohibidos': {'VUELOS': [1, 0], 'CARGA': [5]}, 'min': 3, 'max': 7}
    pg.screenshot(path=os.path.join(SAL, 'descansos_config.png'))
    # 9. quitar los automáticos deja los manuales
    pg.click('[data-pvista="plantilla"]')
    pg.wait_for_timeout(300); pg.click('#bDescQuitar'); pg.wait_for_timeout(400)
    F2 = V(FILAS); assert not any('d' in v for v in F2.values()) and F2['a0'][nuevo] == 'D'
    print('errores', err); assert not err
    b.close()
print('ok')
