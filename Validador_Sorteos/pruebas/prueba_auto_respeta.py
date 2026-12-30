# Lo automático respeta todo (reglas, restricciones y turnos a mano, también los que vienen después). Además: aviso con el
# final del mes anterior, glosario, tope de horas apagado, horas con AM/PM y horas grasa iguales en el sorteo y el Resumen.
import os, re
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
LLENAR = open(os.path.join(AQUI, 'prep_oct.py')).read().split('LLENAR = """')[1].split('"""')[0]
dias = [f'{d:02d}' for d in range(1, 31)]
gente = [{'id': f'p{i}', 'nombre': f'PERSONA {i:02d}', 'cedula': str(100 + i), 'tipos': ['PERCNOTA'] if i % 13 == 7 else ['AGENTE DE VUELO'], 'cursos': [] if i % 5 == 3 else ['CM', 'JA', 'P5', 'LA', 'W2F']} for i in range(26)]
# turnos y descansos a mano regados por el mes, y restricciones de varias clases
MANO = """s0=>{let s=s0;const R=n=>(s=(s*48271)%2147483647)%n,P=__prog;__APP.rec.prog={celdas:{}};const l=P.restriccionesTodas();l.length=0;
 for(let i=0;i<26;i++){const q='p'+i;for(let k=R(3);k>0;k--){const d=1+R(26),n=2+R(4),t=['08:00 A 14:00','14:00 A 22:00','06:00 A 18:00','18:00 A 06:00','D','VAC'][R(6)];for(let j=0;j<n;j++)P.ponerCelda(q,'2026-11-'+String(d+j).padStart(2,'0'),{t})}
  if(i%3===0)l.push({id:'a'+i,pid:q,tipo:'noTrabaja',cuando:{modo:'semana',dias:[R(7)]}});if(i%4===1)l.push({id:'b'+i,pid:q,tipo:'noEntraAntes',a:360,cuando:{modo:'mes'}});if(i%5===2)l.push({id:'c'+i,pid:q,tipo:'maxHoras',n:8,cuando:{modo:'mes'}})}}"""
MALOS = """()=>{const V=__prog.validarProg(),o=[];for(const k in V.celdas)for(const a of V.celdas[k].al)if(a[0]==='rojo'||/^(Restricción|Percnota:)/.test(a[1]))o.push(k+'|'+a[1]);return o}"""
AUTO = "()=>Object.values(__APP.rec.prog.celdas).flatMap(o=>Object.values(o)).filter(c=>c.auto&&c.fila).length"
AMANO = "()=>JSON.stringify(Object.entries(__APP.rec.prog.celdas).map(([p,o])=>[p,Object.entries(o).filter(([,c])=>!c.auto).sort()]).filter(x=>x[1].length).sort())"
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 768}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(600)
    # 0. octubre queda guardado con turnos hasta el 31 a las 23:00
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(3000); V("l=>{__APP.reglas.personas={CLO:l};__APP.dia='PROG';__acciones.render()}", gente)
    V("()=>{for(let d=28;d<=31;d++)__prog.ponerCelda('p0','2026-10-'+d,{t:'14:00 A 23:00'});__prog.ponerCelda('p2','2026-10-31',{t:'D'})}"); pg.click('td.pc[data-p="p1"][data-iso="2026-10-20"]'); pg.click('.menu-p [data-m="D"]'); pg.wait_for_timeout(1500)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3500); assert V("()=>__APP.rec.mes") == '2026-11'
    # 1. avisa el día 1 con lo de octubre, sin cambiar los datos de noviembre
    V("()=>__prog.ponerCelda('p0','2026-11-01',{t:'05:00 A 13:00'})"); al = V("()=>__prog.validarProg().celdas['p0|2026-11-01'].al"); print(al); assert any(a[0] == 'rojo' and a[1].startswith('Solo 6.0 h') for a in al)
    assert V("()=>Object.keys(__APP.rec.prog.celdas.p0)") == ['2026-11-01'] and V("()=>__prog.infoCelda('p2','2026-10-31').tipo") == 'D'
    V("()=>__prog.ponerCelda('p0','2026-10-31',{t:'D'})"); assert not [a for a in V("()=>__prog.validarProg().celdas['p0|2026-11-01'].al") if a[0] == 'rojo']  # si se escribe otra cosa, manda lo escrito
    # 2. lo automático no agrega ninguna falta, y no toca lo hecho a mano
    V(LLENAR, dias); n = []
    for s in (3, 77, 1234):
        V(MANO, s); m0 = set(V(MALOS)); a0 = V(AMANO); V("()=>{__prog.ubicarPersonas()}"); m1 = set(V(MALOS)); n.append(V(AUTO)); print('rápido', s, len(m0), len(m1 - m0), n[-1]); assert not m1 - m0, list(m1 - m0)[:5]; assert V(AMANO) == a0
    r = V("async()=>{const r=await __prog.ubicarOptimo(20);return [r.metodo,r.puestos]}"); m1 = set(V(MALOS)); print(r, len(m1 - m0)); assert not m1 - m0 and V(AMANO) == a0 and r[1] == V(AUTO) and min(n + [r[1]]) > 200
    # 3. a mano sí se puede, y queda la observación
    V("()=>{__APP.rec.prog={celdas:{}};const l=__prog.restriccionesTodas();l.length=0;l.push({id:'z',pid:'p1',tipo:'noTrabaja',cuando:{modo:'mes'}});__prog.ponerCelda('p1','2026-11-05',{fila:__prog.validarProg().pendientes['2026-11-05'][0].id})}"); assert any('Restricción' in a[1] for a in V("()=>__prog.validarProg().celdas['p1|2026-11-05'].al"))
    # 4. glosario: palabras de fábrica, lo que no se entiende avisa y no cuenta como trabajado, y al agregarlo se arregla
    q = lambda t: V("t=>{__prog.ponerCelda('p3','2026-11-10',{t});const i=__prog.infoCelda('p3','2026-11-10');return [i.tipo,!!i.trabaja,i.t?i.t.dur/60:null,__prog.validarProg().celdas['p3|2026-11-10'].al.some(a=>/Glosario/.test(a[1]))]}", t)
    for t in ('LUTO', 'CITA MÉDICA', 'CUMPLEAÑOS', 'INC 3 DIAS'): assert q(t) == ['ausencia', False, None, False], t
    for t in ('D.', 'DESCANSO COMPENSATORIO', 'D'): assert q(t)[0] == 'D', t
    for t in ('6-14', 'TRASLADO'): assert q(t) == ['novedad', False, None, True], (t, q(t))
    V("()=>{for(let d=1;d<=12;d++)__prog.ponerCelda('p4','2026-11-'+String(d).padStart(2,'0'),{t:'TRASLADO'})}"); assert not any('seguid' in a[1] for d in range(7, 13) for a in V("d=>__prog.validarProg().celdas['p4|2026-11-'+d].al", f'{d:02d}'))
    V("()=>{__APP.dia='REG';__acciones.render()}"); assert 'Glosario' in pg.inner_text('#f-pal h3') and 'Glosario' in pg.inner_text('.ficha-nav'); pg.fill('#palNov', 'traslado'); pg.click('#bPalNov'); pg.wait_for_timeout(300); assert q('TRASLADO') == ['ausencia', False, None, False]
    # 5. AM y PM, en la programación y en el sorteo
    for t, h in (('6:00 AM A 2:00 PM', 8), ('8:00 a 5:00 pm', 9), ('10:00 p.m. A 6:00 a.m.', 8), ('12:00 PM A 8:00 PM', 8), ('9 PM A 5 AM', 8), ('14:00 A 22:00', 8)): assert q(t)[2] == h, (t, q(t))
    assert V("()=>SC.leerHorario('8:00 a 5:00 pm',false,__APP.rec.cfg).dur") == 540
    # 6. el tope apagado no avisa a nadie (tampoco a las percnotas en el Resumen); encendido, avisa a quien no es percnota
    V("()=>{__APP.rec.prog={celdas:{}};for(let d=1;d<=30;d++){const i='2026-11-'+String(d).padStart(2,'0');if(d%7)__prog.ponerCelda('p0',i,{t:'08:00 A 18:00'});if((d-1)%6<4)__prog.ponerCelda('p7',i,{t:(d-1)%6<2?'06:00 A 18:00':'18:00 A 06:00'})}}")
    horas = "()=>__prog.validarProg().casos.filter(c=>c.tipo==='semana').map(c=>c.p.id)"; ver = lambda: (V("()=>{__APP.dia='RES';__APP.resVista='personal';__acciones.render()}"), {x.split('\n')[0].strip(): x for x in pg.locator('#main .t-cmp tbody tr').all_inner_texts()})[1]
    assert V(horas) == []; t = ver(); assert 'Parejo' in t['PERSONA 07'] and 'tope' not in t['PERSONA 00'] and '42' not in pg.inner_text('#main .cmp-kg')
    V("()=>{__APP.reglas.aud={CLO:{modo:1,limites:{porSemana:true}}}}"); assert set(V(horas)) == {'p0'}; t = ver(); assert 'sobre el tope' in t['PERSONA 00'] and 'tope' not in t['PERSONA 07']; V("()=>{__APP.reglas.aud={}}")
    # 7. horas grasa: la misma cifra en el sorteo y en el Resumen, aunque falten vuelos por asignar
    V("()=>{__APP.rec.dias['05'].filas.filter(f=>!f.fijo&&f.asig.length).slice(0,4).forEach(f=>f.asig=[]);__APP.dia='04';__acciones.render();__acciones.cambio('05',()=>{});__APP.dia='05';__acciones.render()}"); s = re.search(r'grasa estimada, (\d+) %', pg.inner_text('#main')).group(1)
    V("()=>{__APP.dia='RES';__APP.resVista='dias';__acciones.render()}"); r = pg.locator('tr[data-dia="05"]').last.inner_text(); print(s, r); assert r.strip().endswith(f'{s} %')
    print('errores', err); assert not err; b.close()
print('ok')
