# Programación: un horario escrito, pegado o importado no se toma como turno del sorteo, aunque sea idéntico; y las horas
# se pueden revisar solo por el promedio del mes, sin contar semana por semana.
import os, io, base64, datetime
from playwright.sync_api import sync_playwright
import openpyxl
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
LLENAR = open(os.path.join(AQUI, 'prep_oct.py')).read().split('LLENAR = """')[1].split('"""')[0]
dias = [f'{d:02d}' for d in range(1, 31)]
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1500, 'height': 950}, accept_downloads=True); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400); V("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(700)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000); V(LLENAR, dias); pg.wait_for_timeout(400)
    V("(l)=>{__APP.reglas.personas={CLO:l}}", [{'id': f'p{i}', 'nombre': f'PERSONA {i:02d}', 'cedula': str(100 + i), 'tipos': ['TODO'], 'cursos': []} for i in range(60)])
    pend = lambda d: V("d=>__prog.validarProg().pendientes['2026-11-'+d].map(f=>f.id)", d)
    turno = V("()=>{const f=__prog.validarProg().pendientes['2026-11-04'][0];return {id:f.id,h:f.horario}}"); antes = pend('04')
    # 1. escrito a mano, idéntico al del sorteo: el turno del sorteo sigue por asignar
    V("h=>__prog.ponerCelda('p1','2026-11-04',{t:h})", turno['h']); assert pend('04') == antes
    assert V("()=>__prog.infoCelda('p1','2026-11-04').tipo") == 'manual'
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(500); td = pg.locator('td[data-p="p1"][data-iso="2026-11-04"]'); assert '✎' in td.text_content() and 'no ocupa ningún turno' in td.get_attribute('title')
    V("()=>{__APP.dia='04';__acciones.render()}"); assert pg.locator('#tablero').count(); V("()=>{__APP.dia='PROG';__acciones.render()}"); pg.wait_for_timeout(300)
    # 2. ubicar automáticamente (los dos métodos): lo escrito no se toca y ese turno le queda a otra persona
    for js in ("()=>{__prog.ubicarPersonas()}", "async()=>{await __prog.ubicarOptimo(20)}"):
        V(js); r = V("""()=>{let mano=0;for(const p of __prog.personas()){const c=__prog.celda(p.id,'2026-11-04');if(c&&c.t&&c.t!=='D')mano++}
            const C=__prog.personas().map(p=>[p.id,(__prog.celda(p.id,'2026-11-04')||{})]);return {mano,p1:__prog.celda('p1','2026-11-04'),filas:C.filter(x=>x[1].fila).map(x=>x[1].fila)}}""")
        assert r['mano'] == 1 and r['p1'] == {'t': turno['h']}, r; assert turno['id'] in r['filas'] and len(set(r['filas'])) == len(r['filas']), r
    # 3. cortar y pegar un turno del sorteo el mismo día lo pasa de persona; en otro día queda como escrito
    V("()=>{for(const p of __prog.personas())for(const i of __prog.columnasProg())__prog.ponerCelda(p.id,i,null)}")
    def cortar_pegar(iso):
        V("t=>{__prog.ponerCelda('p2','2026-11-04',{fila:t});__APP.progSel={pid:'p2',iso:'2026-11-04'};__acciones.render()}", turno['id']); pg.keyboard.press("Control+x"); pg.wait_for_timeout(150)
        V("i=>{__APP.progSel={pid:'p3',iso:i};__acciones.render()}", iso); pg.keyboard.press("Control+v"); pg.wait_for_timeout(200); return V("i=>[__prog.celda('p2','2026-11-04'),__prog.celda('p3',i)]", iso)
    a, c = cortar_pegar('2026-11-04'); print('cortar:', a, c); assert c.get('fila') == turno['id'] and not (a or {}).get('fila')
    V("()=>__prog.ponerCelda('p3','2026-11-04',null)"); a, c = cortar_pegar('2026-11-05'); assert c.get('t') == turno['h'] and not c.get('fila')
    V("()=>__prog.ponerCelda('p3','2026-11-05',null)")
    # 4. importar un Excel: nadie queda ligado, salvo quien ya tenía ese mismo turno
    V("t=>__prog.ponerCelda('p2','2026-11-04',{fila:t,auto:true})", turno['id']); otro = V("()=>{const f=__prog.validarProg().pendientes['2026-11-06'][0];return {id:f.id,h:f.horario}}")
    wb = openpyxl.Workbook(); ws = wb.active; enc = ['CODIGO', 'CEDULA', 'APELLIDOS Y NOMBRE', 'GRUPO']
    for i, t in enumerate(enc): ws.cell(2, i + 1, t)
    for d in range(1, 31): ws.cell(1, 4 + d, datetime.datetime(2026, 11, d)); ws.cell(2, 4 + d, 'DIA')
    for i in range(3): ws.cell(3 + i, 2, str(102 + i)); ws.cell(3 + i, 3, f'PERSONA {2 + i:02d}')
    ws.cell(3, 8, turno['h']); ws.cell(4, 10, otro['h']); f = os.path.join(SAL, 'imp_mano.xlsx'); wb.save(f)
    pg.set_input_files('#fProg', f); pg.wait_for_timeout(1500); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(1200)
    r = V("()=>[__prog.celda('p2','2026-11-04'),__prog.celda('p3','2026-11-06')]"); print('importar:', r); assert r[0].get('fila') == turno['id'] and not r[0].get('auto') and r[1] == {'t': otro['h']}, r; assert otro['id'] in pend('06')
    # 5. solo el promedio: p1 hace 48 h en una semana (promedio bajo) y p4 hace 48 h todas las semanas
    V("""()=>{for(const p of __prog.personas())for(const i of __prog.columnasProg())__prog.ponerCelda(p.id,i,null);
        const P=(p,d)=>__prog.ponerCelda(p,'2026-11-'+String(d).padStart(2,'0'),{t:'06:00 A 14:00'});for(let d=9;d<=14;d++)P('p1',d);for(let d=1;d<=30;d++)if(new Date(Date.UTC(2026,10,d)).getUTCDay())P('p4',d);__APP.dia='PROG';__acciones.render()}""")
    sem = lambda: V("()=>__prog.validarProg().casos.filter(c=>c.tipo==='semana').map(c=>c.p.id)")
    s1 = sem(); print('sin tocar nada:', s1); assert 'p1' not in s1 and s1.count('p4') == 1; V("()=>{__APP.reglas.aud={CLO:{modo:1,limites:{porSemana:true}}};__acciones.render()}") # de fábrica solo el promedio
    s0 = sem(); print('por semana:', s0); assert 'p1' in s0 and s0.count('p4') >= 4; assert '42 h por semana' in pg.inner_text('#detReglas summary')
    pg.click('#detReglas summary'); pg.wait_for_timeout(200); pg.uncheck('#cfgPorSem'); pg.wait_for_timeout(400)
    s1 = sem(); print('promedio:', s1); assert s1 == ['p4']; assert 'promedio de 42 h por semana en el mes' in pg.inner_text('#detReglas summary')
    t = V("()=>Object.values(__prog.validarProg().celdas).flatMap(x=>x.al).map(a=>a[1]).filter(x=>/promedio|en la semana/.test(x))"); print(t[:1]); assert t and not any('en la semana' in x for x in t)
    pg.screenshot(path=os.path.join(SAL, 'prog_promedio.png'))
    pg.click('[data-pvista="cobertura"]'); pg.wait_for_timeout(300); assert 'Promedio de horas por semana' in pg.inner_text('.t-casos')
    V("()=>{__APP.dia='RES';__APP.resVista='personal';__acciones.render()}"); pg.wait_for_timeout(300); m = pg.inner_text('main'); assert 'Promedio por semana' in m and 'Sobre el tope' not in m
    n4 = sum(1 for d in range(1, 31) if datetime.date(2026, 11, d).weekday() != 6) * 8; prom = round(n4 * 7 / 30, 1); print('p4', n4, prom)
    fila = pg.locator('table.t-cmp tbody tr', has_text='PERSONA 04').inner_text(); assert f'{prom:.1f} h' in fila, fila
    pg.screenshot(path=os.path.join(SAL, 'res_promedio.png'))
    with pg.expect_download() as dl: pg.click('#bExcelRes')
    wb = openpyxl.load_workbook(io.BytesIO(open(dl.value.path(), 'rb').read())); print(wb.sheetnames); assert 'SEMANAS' not in wb.sheetnames; enc = [c.value for c in wb['PERSONAL'][2]]; assert 'PROMEDIO POR SEMANA' in enc and 'SEMANA MÁS ALTA' not in enc
    # es de la base: la ficha de Auditoría dice lo mismo, y se vuelve a prender
    assert V("()=>__APP.reglas.aud.CLO.limites.porSemana") is False; V("()=>{__APP.dia='PROG';__APP.progVista='plantilla';__acciones.render()}"); pg.wait_for_timeout(300); pg.check('#cfgPorSem'); pg.wait_for_timeout(300); assert sem() == s0
    print('errores', err); assert not err; b.close()
print('ok')
