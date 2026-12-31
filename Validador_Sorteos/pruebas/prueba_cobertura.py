# Cobertura (por grupo de personal, requeridos del sorteo u opcionales), cursos en la programación, palabras de la
# Ficha, resumen de descansos insuficientes, hojas COBERTURA y DESCANSOS del Excel y gráfica del itinerario.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
LLENAR = open(os.path.join(AQUI, 'prep_oct.py')).read().split('LLENAR = """')[1].split('"""')[0]
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1500, 'height': 950}, accept_downloads=True)
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(700)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    dias = [f"{d:02d}" for d in range(1, 31)]
    V(LLENAR, dias); pg.wait_for_timeout(400)
    ps = [{'id': f'p{i}', 'nombre': f'PERSONA {i:02d}', 'tipos': (['CARGA'] if i < 3 else ['TODO']), 'cursos': []} for i in range(12)]
    V("(l)=>{__APP.reglas.personas={CLO:l};}", ps)
    # 1. lectura de cursos
    r = V("""()=>['CURSO JA DE 8 A 13 - 13:00 A 17:00','CURSO JA 8 A 13','8 A 13','VAC','INC 3 DIAS'].map(t=>{__prog.ponerCelda('p5','2026-11-03',{t});const i=__prog.infoCelda('p5','2026-11-03');return [t,i.tipo,!!i.curso,i.t?[i.t.ini,i.t.fin,i.t.dur]:null]})""")
    for x in r: print('1', x)
    assert r[0][1:] == ['manual', True, [480, 1020, 540]], r[0]
    assert r[1][1:] == ['curso', True, [480, 780, 300]] and r[2][1] == 'manual' and r[2][3] == [480, 780, 300]
    assert r[3][1] == 'ausencia' and r[4][1] == 'ausencia'
    # 2. descansos: p6 sale 22:00 el 4 y entra con curso 08:00 el 5 (10 h); p7 trabaja 10 días seguidos
    V("""()=>{const P=__prog.ponerCelda;P('p6','2026-11-04',{t:'14:00 A 22:00'});P('p6','2026-11-05',{t:'CURSO JA 8 A 13 - 13:00 A 17:00'});
        for(let d=1;d<=10;d++)P('p7','2026-11-'+String(d).padStart(2,'0'),{t:'06:00 A 14:00'});
        P('p8','2026-11-10',{t:'14:00 A 22:00'});P('p8','2026-11-11',{t:'D'});P('p8','2026-11-12',{t:'06:00 A 14:00'});}""")
    casos = V("()=>__prog.validarProg().casos.map(c=>[c.p.id,c.tipo,c.iso,Math.round(c.horas*10)/10,c.dias||0])")
    print('2 casos:', casos)
    assert ['p6', 'turnos', '2026-11-05', 10, 0] in casos
    assert any(c[0] == 'p7' and c[1] == 'racha' and c[4] == 10 for c in casos)
    assert any(c[0] == 'p8' and c[1] == 'descanso' and c[3] == 32 for c in casos) is False   # 22:00 → 06:00 dos días después = 32 h (no es caso)
    # 3. la cobertura por grupo sale al tocar un día en Disponibilidad
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(500)
    assert pg.locator('[data-pvista]').all_inner_texts()[0] == 'Programación' and pg.locator('[data-pvista]').count() == 2
    pg.click('[data-pvista="disponibles"]'); pg.wait_for_timeout(500)
    pg.click('.t-disp th[data-dispdia="2026-11-03"]'); pg.wait_for_timeout(300); assert pg.locator('.t-dia tbody tr').count() >= 2; pg.click('#dlgPie .prim')
    dc = V("()=>{const C=__prog.datosCobertura();const x=C.porDia['2026-11-03'];return {grupos:C.grupos,vuelo:x['AGENTE DE VUELO'],carga:x.CARGA,todo:x.TODO}}")
    print('3 cobertura día 3:', dc)
    turnosV = V("()=>__acciones.val('03').cont.turnosVuelo")
    assert dc['vuelo']['req'] == turnosV and dc['vuelo']['dif'] == dc['vuelo']['turno'] - turnosV
    assert dc['todo']['nov'] == 1          # p5 quedó con INC 3 DIAS
    assert dc['vuelo']['turno'] == 1 and dc['todo']['turno'] == 0   # p7 (TODO) con horario a mano cuenta como vuelo
    pg.screenshot(path=os.path.join(SAL, 'cobertura.png'), full_page=True)
    # los requeridos salen siempre del sorteo del día (ya no hay tabla de turnos requeridos ni número suelto)
    assert pg.locator('.cob-req').count() == 0, 'el número suelto de Cobertura ya no está'
    V("()=>{__APP.reglas.turnosReq={[__APP.rec.base]:[{horario:'06:00 A 14:00',dias:[0,1,2,3,4,5,6],n:4,tipo:'CARGA'}]}}")
    c2 = V("()=>__prog.datosCobertura().porDia['2026-11-03'].CARGA"); print('  carga (una tabla vieja guardada no cuenta):', c2)
    assert 'reqManual' not in c2 and 'reqTabla' not in c2 and c2['req'] != 4
    # clic en un caso → programación con la celda seleccionada
    n = pg.locator('.cob-desc tbody tr').count(); print('  casos en pantalla:', n); assert n == len(casos)
    pg.locator('.t-casos tbody tr[data-cobcaso="p6|2026-11-05"]').click(); pg.wait_for_timeout(500)
    print('  después del clic:', V("()=>[__APP.progVista,__APP.progSel&&__APP.progSel.pid,__APP.progSel&&__APP.progSel.iso]"))
    assert V("()=>[__APP.progVista,__APP.progSel.pid,__APP.progSel.iso]") == ['plantilla', 'p6', '2026-11-05']
    assert pg.locator('#gridP th.dia-marcado').count() == 1 and pg.locator('td.pc.curso').count() >= 1
    # 4. palabras en la Ficha
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(400)
    pg.fill('#palNov', 'luto'); pg.click('#bPalNov'); pg.wait_for_timeout(400)
    V("()=>__prog.ponerCelda('p9','2026-11-06',{t:'LUTO'})")
    print('4 palabra nueva:', V("()=>[__prog.palabrasProg().novedad.slice(-1)[0],__prog.infoCelda('p9','2026-11-06').tipo]"))
    assert V("()=>__prog.infoCelda('p9','2026-11-06').tipo") == 'ausencia'
    # 5. Excel con COBERTURA y DESCANSOS
    import base64, io
    from openpyxl import load_workbook
    b64 = V("async()=>{const buf=await __prog.libroProg();let s='';const u=new Uint8Array(buf);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)}")
    wb = load_workbook(io.BytesIO(base64.b64decode(b64)))
    print('5 hojas:', wb.sheetnames); assert 'COBERTURA' in wb.sheetnames and 'DESCANSOS' in wb.sheetnames
    filasD = [[c.value for c in r] for r in wb['DESCANSOS'].iter_rows(min_row=2) if r[2].value]
    print('  DESCANSOS:', [(f[2], f[6], f[7], f[9]) for f in filasD]); assert len(filasD) == len(casos)
    # 5b. horario escrito a mano parecido a un turno del sorteo: es de la persona, no ocupa el turno del sorteo
    en = V("""()=>{const V0=__prog.validarProg();const pend=V0.pendientes['2026-11-04'];const f=pend[0];
        const h=f.horario.match(/(\d\d):(\d\d)/g);const ini=+h[0].slice(0,2)*60+ +h[0].slice(3),m=ini+15;
        const txt=String(Math.floor(m/60)%24).padStart(2,'0')+':'+String(m%60).padStart(2,'0')+' A '+h[h.length-1];
        __prog.ponerCelda('p10','2026-11-04',{t:txt});
        const V1=__prog.validarProg();const inf=V1.celdas['p10|2026-11-04'].inf;const C=__prog.datosCobertura(V1).porDia['2026-11-04'];
        return {escrito:txt,turno:f.horario,antes:pend.length,despues:V1.pendientes['2026-11-04'].length,tipo:inf.tipo,total:C.TOTAL}}""")
    print('5b horario a mano:', en)
    assert en['tipo'] == 'manual' and en['despues'] == en['antes'] and en['total']['req'] is not None
    # 6. gráfica del itinerario
    pg.click('[data-dia="ITI"]'); pg.wait_for_timeout(500)
    nb = pg.locator('.g-barra').count(); print('6 barras:', nb); assert nb == 30
    pg.click('[data-itimet="pos"]'); pg.wait_for_timeout(300); assert pg.locator('[data-itimet="pos"].act').count() == 1
    pg.select_option('#itiAero', 'COPA'); pg.wait_for_timeout(300)
    pg.locator('.g-mes').screenshot(path=os.path.join(SAL, 'grafica_mes.png'))
    pg.locator('.g-barra').nth(4).click(); pg.wait_for_timeout(300); print('  clic abre el día:', V("()=>__APP.dia")); assert V("()=>__APP.dia") == '05'
    print('errores', err); assert not err
    print('Todo bien en cobertura.')
