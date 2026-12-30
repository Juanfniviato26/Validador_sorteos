# Pestaña Disponibles: del total de la base se restan percnotas, supervisores y no operativos (una vez cada persona); cada día se
# restan los que no pueden (restricción, vacaciones, curso, capacitación) y sale cuántos pueden descansar contra el sorteo.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
T = [['AGENTE DE VUELO']] * 8 + [['CARGA']] * 2 + [['TODO']] * 2 + [['PERCNOTA']] * 3 + [['SUPERVISOR'], ['AGENTE DE VUELO', 'SUPERVISOR']] + [['AGENTE DE VUELO', 'NO OPERATIVO'], ['PERCNOTA', 'NO OPERATIVO']]
gente = [{'id': f'p{i}', 'nombre': f'PERSONA {i:02d}', 'cedula': str(i), 'tipos': t, 'cursos': []} for i, t in enumerate(T)]
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 768}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(600); pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V("""l=>{__APP.reglas.personas={CLO:l};__APP.rec.prog={celdas:{}};const F=(d,i,h,x)=>Object.assign({id:'x'+d+i,marca:'',estado:'',horario:h,asig:[],texto:{}},x||{});
      for(const d in __APP.rec.dias){const w=new Date('2026-11-'+d+'T00:00:00Z').getUTCDay(),n=[0,1,3].includes(w)?12:7;
        __APP.rec.dias[d].filas=[...Array.from({length:n},(_,i)=>F(d,i,'06:00 A 14:00')),F(d,'p','18:00 A 06:00',{fijo:{tipo:'PERC',clave:'q',id:'q',etiqueta:'PER',cubre:'*'}}),F(d,'o','08:00 A 12:00 OJT')]}
      (__APP.reglas.restricciones||={}).CLO=[{id:'r1',pid:'p0',tipo:'noTrabaja',cuando:{modo:'semana',dias:[2]}}];
      const c=(p,i,t)=>__prog.ponerCelda(p,'2026-11-'+i,{t});for(const i of ['03','04','05','06','07'])c('p1',i,'VACACIONES');c('p2','05','CURSO JA 08:00 A 12:00');c('p3','06','D');c('p12','05','VACACIONES');__prog.ponerCelda('p4','2026-11-05',{fila:'x05o'});
      __APP.dia='PROG';__acciones.render()}""", gente)
    pg.click('[data-pvista="disponibles"]'); pg.wait_for_timeout(300); print(pg.inner_text('.t-disp-t'))
    assert pg.locator('.t-disp-t .num').all_inner_texts() == ['19', '3', '2', '2', '12']
    F = {r[0]: r[1:] for r in V("()=>[...document.querySelectorAll('.t-disp tbody tr')].map(r=>[...r.cells].map(c=>c.innerText.trim()))")}; dia = lambda d: [F[k][d - 1] for k in F]; print(list(F)); print(dia(1), dia(3), dia(4), dia(5), dia(6))
    # cuentas · no pueden · quedan · turnos (sin percnota ni OJT) · pueden descansar · puestos
    assert dia(3) == ['12', '2', '10', '7', '3', ''] and dia(4) == ['12', '1', '11', '12', '−1', ''] and dia(5) == ['12', '3', '9', '7', '2', ''] and dia(6) == ['12', '1', '11', '7', '4', '1']
    assert dia(1) == ['12', '', '12', '12', '0', '']
    tx = pg.inner_text('#main'); assert 'falta gente en 1 día; en el peor falta 1' in tx
    Q = V("()=>[...document.querySelectorAll('.t-quien tbody tr')].map(r=>[r.cells[0].firstChild.textContent,r.cells[1].innerText,r.cells[2].innerText])"); print(Q)
    assert ['PERSONA 00', 'Todos los martes', 'Restricción: no trabajar'] in Q and ['PERSONA 01', 'Del 3 al 7', 'Vacaciones'] in Q and any(x[0] == 'PERSONA 02' and x[2] == 'Curso' for x in Q) and any(x[0] == 'PERSONA 04' and x[1:] == ['El 5', 'Capacitación'] for x in Q) and not any(x[0] == 'PERSONA 12' for x in Q)
    pg.screenshot(path=os.path.join(SAL, 'disponibles.png')); assert 'Disponibles' in ' '.join(pg.locator('.ruta').all_inner_texts())
    # la misma cuenta que usa Poner descansos, y al ponerlos no se pasa de los que pueden (menos donde nadie alcanza)
    r = V("async()=>{const x=await __prog.proponerDescansos();return x.cuadro}"); assert all(x['turnos'] == int(F['Turnos del sorteo'][i]) for i, x in enumerate(r)); assert [x['quedan'] + x['descansan'] for x in r][6] == int(F['Quedan'][6])
    # clic en un día y en una persona llevan a la programación; sin personas lo dice
    pg.click('.t-quien tbody tr >> nth=1'); pg.wait_for_timeout(300); assert V("()=>__APP.progVista") == 'plantilla' and V("()=>__APP.progSel.pid") == 'p1'
    V("()=>{__APP.reglas.personas={CLO:[]};__APP.progVista='disponibles';__acciones.render()}"); assert 'Todavía no hay personas' in pg.inner_text('#main')
    print('errores', err); assert not err; b.close()
print('ok')
