# Tope de horas por base: semana por semana, promedio del mes o apagado. Se elige en la ficha de la base, en su auditoría o en Reglas.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
gente = [{'id': f'p{i}', 'nombre': f'PERSONA {i:02d}', 'cedula': str(100 + i), 'tipos': ['AGENTE DE VUELO'], 'cursos': ['CM']} for i in range(3)]
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 768}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(600); pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    # p0: 6 días de 10 h (60 h por semana); p1: una semana de 48 h y nada más (promedio bajo)
    V("l=>{__APP.reglas.personas={CLO:l};for(let d=1;d<=30;d++){const i='2026-11-'+String(d).padStart(2,'0');if(d%7)__prog.ponerCelda('p0',i,{t:'08:00 A 18:00'});if(d>=9&&d<=14)__prog.ponerCelda('p1',i,{t:'08:00 A 16:00'})}__APP.dia='REG';__acciones.render()}", gente)
    casos = lambda: set(V("()=>__prog.validarProg().casos.filter(c=>c.tipo==='semana').map(c=>c.p.id)")); ir = lambda d: (V("d=>{__APP.dia=d;__acciones.render()}", d), pg.wait_for_timeout(250))
    # 1. ficha de la base: de fábrica apagado, y mirarla no crea la base en la auditoría
    assert pg.input_value('#fTope') == 'apagado' and pg.locator('#fTopeH').count() == 0 and casos() == set() and V("()=>Object.keys(__APP.reglas.aud||{})") == []
    pg.select_option('#fTope', 'promedio'); pg.wait_for_timeout(300); assert casos() == {'p0'} and pg.input_value('#fTopeH') == '42'
    ir('PROG'); assert any('el promedio pasa de 42 h' in t for t in V("()=>[...document.querySelectorAll('td.pc.err')].map(x=>x.title)")) and pg.input_value('#cfgTope') == 'promedio'
    V("()=>{__APP.resVista='personal'}"); ir('RES'); assert 'Promedio de más de 42 h' in pg.inner_text('#main .cmp-kg')
    ir('REG'); pg.select_option('#fTope', 'semana'); pg.wait_for_timeout(300); assert casos() == {'p0', 'p1'}
    pg.fill('#fTopeH', '50'); pg.dispatch_event('#fTopeH', 'change'); pg.wait_for_timeout(300); assert casos() == {'p0'}
    pg.select_option('#fTope', 'apagado'); pg.wait_for_timeout(300); assert casos() == set()
    # 2. auditoría: cada base tiene el suyo; al apagarlo no marca a nadie por horas y las demás bases siguen igual
    V("()=>{const c={};for(let d=1;d<=30;d++)if(d%7)c['2026-11-'+String(d).padStart(2,'0')]={t:'08:00 A 18:00'};const D={mes:'2026-11',cols:Object.keys(Object.fromEntries([...Array(30)].map((_,i)=>['2026-11-'+String(i+1).padStart(2,'0'),1]))),archivo:'x.xlsx',leido:Date.now(),filas:[{r:3,nombre:'ANA',cedula:'1',grupo:'VUELOS',celdas:Object.fromEntries(Object.entries(c).map(([k,v])=>[k,v.t]))}]};window.__D=D;for(const B of ['CTG','PEI'])__APP.reglas.aud[B]={modo:3,limites:{},grupos:{}}}")
    A = lambda B: V("B=>{const A=__acciones.datosAuditoria(B,__D);return [A.filas[0].sobre.length,A.filas[0].rojo.join()]}", B)
    if V("()=>!!__acciones.datosAuditoria"):
        assert A('CTG')[0] == 1 and 'promedio de' in A('CTG')[1] and A('PEI')[0] == 1
        ir('AUD'); pg.click('[data-audabrir="CTG"]'); pg.wait_for_timeout(500)
        V("()=>{const d=document.querySelector('#audFicha');if(d)d.open=true}"); assert pg.input_value('#audTope') == 'promedio'; pg.select_option('#audTope', 'apagado'); pg.wait_for_timeout(300)
        print(A('CTG'), A('PEI')); assert A('CTG')[0] == 0 and 'promedio' not in A('CTG')[1] and A('PEI')[0] == 1; pg.screenshot(path=os.path.join(AQUI, 'salidas', 'tope_base.png'))
    else: raise SystemExit('falta datosAuditoria en __acciones')
    print('errores', err); assert not err; b.close()
print('ok')
