# Optimizador: normales y partidos en un solo cálculo, con el equilibrio "una persona = X horas grasa",
# margen de llegada de 30 min y la cuadrícula sin la franja de salida.
import os, json
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1600, 'height': 950})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(3000)
    def resolver(piezas, partido=True, peso=6, cant=2, minimo=7):
        return pg.evaluate("""async([ps,partido,peso,cant,minimo])=>{
          const tc={normal:{min:minimo,idealMin:8,idealMax:10,max:12},partido:{activo:partido,minTramo:4,pausaMin:5,pausaMax:6,maxHoras:12,cantidad:cant},
            partime:{activo:false,min:4,max:6,cantidad:0},equilibrio:{margen:30,grasaPersona:peso}};
          const P=ps.map((x,i)=>({i,fid:'v'+i,k:1,ini:x[0],fin:x[1],pos:2}));
          const M=__acciones.modeloAuto(P,tc); const r=await __acciones.resolverHighs(M.lp,10);
          const cs=__acciones.cadenasDeSolucion(P,M.arcos,r.sol);
          return {estado:r.estado,turnos:cs.map(c=>c.tipo+':'+c.piezas.map(p=>p.i).join('-')+(c.corte?'|'+c.corte:'')),costo:__acciones.costoCadenas(cs,tc)}}""", [piezas, partido, peso, cant, minimo])
    # 1. vuelo de 05:00 a 09:00 y otro con posiciones de 14:30 a 17:00: con partidos, una sola persona
    a = resolver([[20, 35], [58, 67]]); print('1 con partido:', a)
    assert a['turnos'] == ['partido:0-1|1'], a
    s = resolver([[20, 35], [58, 67]], partido=False); print('  sin partido:', s); assert len(s['turnos']) == 2
    # 2. 05:00-07:00 y 12:30-14:00: antes un turno largo de 9,5 h con 5,5 h de huecos; ahora partido (menos grasa)
    a = resolver([[20, 27], [50, 55]]); print('2 con partido:', a); assert a['turnos'] == ['partido:0-1|1'], a
    s = resolver([[20, 27], [50, 55]], partido=False); print('  sin partido:', s); assert s['turnos'] == ['normal:0-1'], s
    # 3. equilibrio: dos vuelos de 4 h con 3 h de hueco (mínimo 4 h para que no se alarguen).
    #    Peso 6 h -> una persona con el hueco; peso 2 h -> dos personas sin hueco
    j = resolver([[24, 39], [52, 67]], partido=False, peso=6, minimo=4); print('3 peso 6:', j); assert len(j['turnos']) == 1
    j2 = resolver([[24, 39], [52, 67]], partido=False, peso=2, minimo=4); print('  peso 2:', j2); assert len(j2['turnos']) == 2
    # 4. cupo de partidos: 3 pares posibles y cupo 1 -> solo 1 partido
    c = resolver([[20, 35], [58, 67], [21, 34], [59, 66], [22, 33], [60, 65]], cant=1); print('4 cupo 1:', c)
    assert sum(t.startswith('partido') for t in c['turnos']) == 1
    # 5. margen de llegada 30 min y cuadrícula sin franja de salida
    ent = pg.evaluate("()=>[360,375,390,405].map(m=>{const x=__acciones.entradaTurno(m);return String(Math.floor(x/60)).padStart(2,'0')+':'+String(x%60).padStart(2,'0')})")
    print('5 entradas 06:00/06:15/06:30/06:45 ->', ent); assert ent == ['05:30', '05:30', '06:00', '06:00']
    seg = pg.evaluate("()=>{const c=__APP.rec.cfg;const h=__acciones.leerHorario('16:00 A 00:00',false,c),h2=__acciones.leerHorario('16:00 A 00:00',true,c),h3=__acciones.leerHorario('06:00 A 14:00',false,c);return {segs:h.segs,cruza:h.cruza,ant:h2.segs,seis:h3.segs}}")
    print('  cuadrícula:', seg); assert seg['segs'] == [[960, 1425]] and seg['cruza'] is False and seg['ant'] == [[960, 1425]] and seg['seis'] == [[360, 825]]
    # 6. ubicar un día completo con partidos: no quedan posiciones y el costo baja o se mantiene frente a sin partidos
    d = '06'
    pg.evaluate("()=>{__APP.reglas.turnosAuto={__GENERAL__:{partido:{activo:false}}}}")
    r0 = pg.evaluate(f"async()=>{{const r=await __acciones.ubicarVuelosDia('{d}',10);return r}}")
    pg.click('#bDeshacer') if False else None
    pg.evaluate(f"()=>__acciones.cambio('{d}',dd=>{{dd.filas.forEach(f=>{{if(f.horAuto){{f.asig=[];f.horario='';delete f.horAuto;delete f.horMin;delete f.horPartido;}}}})}})")
    pg.evaluate("()=>{__APP.reglas.turnosAuto={__GENERAL__:{partido:{activo:true,cantidad:4}}}}")
    r1 = pg.evaluate(f"async()=>{{const r=await __acciones.ubicarVuelosDia('{d}',10);return r}}")
    pend = pg.evaluate(f"()=>__acciones.val('{d}').pendientes.length")
    hp = pg.evaluate(f"()=>__APP.rec.dias['{d}'].filas.filter(f=>f.horPartido).map(f=>f.horario)")
    print('6 día completo sin partidos:', r0, '| con partidos:', r1, '| pendientes', pend, '| partidos', hp)
    # con tiempo límite HiGHS no siempre prueba el óptimo: se acepta hasta 3 % de diferencia
    assert pend == 0 and r1['partidos'] >= 1 and r1['costo'] <= r0['costo'] * 1.03
    # 7. curva de equilibrio: no toca el sorteo y con X mayor nunca hay más personas
    pg.evaluate("()=>{__APP.reglas.turnosAuto={__GENERAL__:{partido:{activo:false}}}}")
    antes = pg.evaluate("()=>JSON.stringify(__APP.rec.dias['07'])")
    cur = pg.evaluate("async()=>await __acciones.curvaEquilibrio('07')")
    print('7 curva:', [(c['X'], c['personas'], round(c['grasa'], 1)) for c in cur])
    assert pg.evaluate("()=>JSON.stringify(__APP.rec.dias['07'])") == antes
    assert all(a['personas'] >= b['personas'] for a, b in zip(cur, cur[1:])) and cur[0]['grasa'] <= cur[-1]['grasa']
    print('errores', err); assert not err
    b.close()
print('ok')
