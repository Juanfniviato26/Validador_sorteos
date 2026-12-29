# Programación como Excel: filtros por día, selección de varias personas, copiar/cortar/pegar (también texto de
# Excel), Supr, limpiar turnos borrados del sorteo; y Nueva ventana que comparte los datos con la original.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
os.makedirs(SAL, exist_ok=True)
LLENAR = open(os.path.join(AQUI, 'prep_oct.py')).read().split('LLENAR = """')[1].split('"""')[0]
PEGAR = """(t)=>{const dt=new DataTransfer();dt.setData('text/plain',t);document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}))}"""
COPIAR = """(tipo)=>{const dt=new DataTransfer();document.dispatchEvent(new ClipboardEvent(tipo,{clipboardData:dt,bubbles:true,cancelable:true}));return dt.getData('text/plain')}"""
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1500, 'height': 950}); pg = ctx.new_page()
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(700)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    V(LLENAR, [f"{d:02d}" for d in range(1, 31)]); pg.wait_for_timeout(400)
    ps = [{'id': f'p{i}', 'nombre': f'PERSONA {i:02d}', 'tipos': ['TODO'], 'cursos': []} for i in range(45)]
    V("(l)=>{__APP.reglas.personas={CLO:l};}", ps)
    V("()=>{__prog.ubicarPersonas()}"); pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(600)
    iso1 = '2026-11-01'
    # 1. filtro del día 1: solo vacías
    tot = pg.locator('table.prog tbody:not(.conts) tr').count()
    vacias = V(f"()=>__APP.reglas.personas.CLO.filter(p=>__prog.infoCelda(p.id,'{iso1}').tipo==='vacio').length")
    pg.click(f'[data-fil="{iso1}"]'); pg.wait_for_timeout(200)
    valores = pg.locator('.menu-fil label[data-v]').all_inner_texts(); print('1 valores del filtro:', valores[:6], '…')
    assert valores[0].startswith('(Vacías)')
    pg.uncheck('#mfTodo'); pg.check('.menu-fil label[data-v="(VACÍAS)"] input'); pg.click('#mfAceptar'); pg.wait_for_timeout(400)
    vis = pg.locator('table.prog tbody:not(.conts) tr').count(); print('  solo vacías:', vis, 'de', tot, '(esperado', vacias, ')')
    assert vis == vacias and vis < tot and pg.locator('.fil-b.on').count() == 1 and 'Filtro en 1 día' in pg.locator('.filtro-on').inner_text()
    pg.screenshot(path=os.path.join(SAL, 'prog_filtro.png'))
    # buscador del filtro
    pg.click(f'[data-fil="{iso1}"]'); pg.wait_for_timeout(200); pg.fill('#mfBusca', '05:30'); pg.wait_for_timeout(100)
    pg.click('#mfAceptar'); pg.wait_for_timeout(300)
    dd = V(f"()=>__APP.progFiltros['{iso1}']"); print('  buscar 05:30:', dd, pg.locator('table.prog tbody:not(.conts) tr').count()); assert dd and all('05:30' in x for x in dd)
    pg.click('#bSinFiltros'); pg.wait_for_timeout(300); assert pg.locator('table.prog tbody:not(.conts) tr').count() == tot
    # 2. selección de 2 personas × 3 días, copiar y pegar en otro lugar
    c = lambda pid, iso: f'td.pc[data-p="{pid}"][data-iso="{iso}"]'
    pg.click(c('p0', '2026-11-03')); pg.wait_for_timeout(200); pg.keyboard.press('Escape')
    pg.click(c('p1', '2026-11-05'), modifiers=['Shift']); pg.wait_for_timeout(200); pg.keyboard.press('Escape')
    nsel = pg.locator('td.pc.sel').count(); print('2 seleccionadas:', nsel); assert nsel == 6
    texto = V(COPIAR, 'copy'); print('  copiado:', repr(texto)); assert texto.count('\r\n') == 1 and texto.split('\r\n')[0].count('\t') == 2
    assert pg.locator('td.pc.copiada').count() == 6
    origen = V("()=>['p0','p1'].map(p=>['2026-11-03','2026-11-04','2026-11-05'].map(i=>{const x=__prog.infoCelda(p,i);return x.tipo==='vacio'||x.tipo==='roto'?'':x.texto}))")
    pg.click(c('p10', '2026-11-20')); pg.wait_for_timeout(200); pg.keyboard.press('Escape')
    V(PEGAR, texto); pg.wait_for_timeout(400)
    destino = V("()=>['p10','p11'].map(p=>['2026-11-20','2026-11-21','2026-11-22'].map(i=>{const c=__prog.celda(p,i)||{};return c.t||''}))")
    print('  origen:', origen, '\n  pegado:', destino)
    assert destino == origen
    # deshacer quita el pegado
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(300)
    print('  deshacer el pegado:', V("()=>(__prog.celda('p10','2026-11-20')||{}).t||null")); assert V("()=>(__prog.celda('p10','2026-11-20')||{}).t||null") != origen[0][0] or origen[0][0] == ''
    # 3. pegar desde un Excel real: 2 filas con comillas y un valor que se repite en la selección
    pg.click(c('p20', '2026-11-10')); pg.wait_for_timeout(200); pg.keyboard.press('Escape')
    V(PEGAR, 'D\t"VAC"\r\n05:30 A 13:30\tINC\r\n')
    ex = V("()=>[['p20','2026-11-10'],['p20','2026-11-11'],['p21','2026-11-10'],['p21','2026-11-11']].map(([p,i])=>(__prog.celda(p,i)||{}).t)")
    print('3 desde Excel:', ex); assert ex == ['D', 'VAC', '05:30 A 13:30', 'INC']
    pg.click(c('p30', '2026-11-12')); pg.wait_for_timeout(200); pg.keyboard.press('Escape')
    pg.click(c('p32', '2026-11-13'), modifiers=['Shift']); pg.wait_for_timeout(200); pg.keyboard.press('Escape')
    V(PEGAR, 'D'); pg.wait_for_timeout(300)
    rep = V("()=>['p30','p31','p32'].flatMap(p=>['2026-11-12','2026-11-13'].map(i=>(__prog.celda(p,i)||{}).t))"); print('  una celda en 6:', rep); assert rep == ['D'] * 6
    # Supr vacía la selección, cortar deja vacío el origen
    pg.keyboard.press('Delete'); pg.wait_for_timeout(300)
    assert V("()=>['p30','p31','p32'].every(p=>!__prog.celda(p,'2026-11-12'))")
    pg.click(c('p21', '2026-11-10')); pg.wait_for_timeout(200); pg.keyboard.press('Escape')
    cort = V(COPIAR, 'cut'); pg.wait_for_timeout(300); print('  cortar:', repr(cort)); assert cort == '05:30 A 13:30' and not V("()=>__prog.celda('p21','2026-11-10')")
    # 4. turnos borrados del sorteo: se borra el horario de dos turnos con persona el día 8
    tomados = V("""()=>{const fs=[];for(const p of __APP.reglas.personas.CLO){const c=__prog.celda(p.id,'2026-11-08');if(c&&c.fila)fs.push([p.id,c.fila])}return fs.slice(0,2)}""")
    V("(t)=>{__acciones.cambio('08',dd=>{for(const [,f] of t){const x=dd.filas.find(y=>y.id===f);x.horario='';x.asig=[]}})}", tomados)
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(500)
    badge = pg.locator('[data-rotos="2026-11-08"]').inner_text(); print('4 turnos borrados en el encabezado:', badge, tomados); assert badge.endswith('2')
    pg.click('[data-rotos="2026-11-08"]'); pg.wait_for_timeout(300)
    print('  diálogo:', pg.locator('#dlgCuerpo p').first.inner_text()[:90])
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(400)
    assert V("(t)=>t.every(([p])=>!__prog.celda(p,'2026-11-08'))", tomados) and pg.locator('[data-rotos="2026-11-08"]').count() == 0
    # 5. nueva ventana: comparte los datos, el encabezado lo dice y se cierra con la original
    with pg.expect_popup() as pi: pg.click('#bVentana')
    w2 = pi.value; w2.on('pageerror', lambda e: err.append('v2: ' + str(e))); w2.wait_for_timeout(1200)
    print('5 encabezados:', pg.locator('#ventanaN').inner_text(), '|', w2.locator('#ventanaN').inner_text(), '|', pg.title(), '|', w2.title())
    assert pg.locator('#ventanaN').inner_text() == 'Ventana original' and w2.locator('#ventanaN').inner_text() == 'Ventana 2' and 'Ventana original' in pg.title()
    print('  la ventana 2 abre en:', w2.evaluate("()=>__APP.dia")); assert w2.evaluate("()=>/^\\d+$/.test(__APP.dia)")
    assert w2.evaluate("()=>__APP.rec===opener.__APP.rec")
    # cambio en la ventana 2 (sorteo): la original (programación) lo ve sin recargar
    d2 = w2.evaluate("()=>__APP.dia")
    w2.evaluate(f"()=>{{__acciones.cambio('{d2}',dd=>{{dd.filas.push({{id:'tx1',marca:'',estado:'',horario:'03:00 A 04:00',asig:[],texto:{{}}}})}})}}"); pg.wait_for_timeout(500)
    tiene = V(f"()=>__APP.rec.dias['{d2}'].filas.some(f=>f.horario==='03:00 A 04:00')")
    chip = pg.locator(f'.chip-t[data-iso="2026-11-{d2}"]', has_text='03:00').count()
    print('  cambio en la ventana 2 visto en la original:', tiene, '| turno nuevo en la bandeja:', chip); assert tiene and chip == 1
    # cambio en la original (programación): la ventana 2 se redibuja; deshacer es compartido
    w2.click(f'[data-dia="PROG"]'); w2.wait_for_timeout(500)
    previo = pg.locator(c('p40', '2026-11-25')).inner_text()
    pg.click(c('p40', '2026-11-25')); pg.wait_for_timeout(200); pg.keyboard.press('Escape'); V(PEGAR, 'VAC'); pg.wait_for_timeout(600)
    t2 = w2.locator(c('p40', '2026-11-25')).inner_text(); print('  la ventana 2 ve lo pegado en la original:', t2); assert t2 == 'VAC'
    w2.click('#bDeshacer'); pg.wait_for_timeout(600)
    print('  deshacer desde la ventana 2:', repr(pg.locator(c('p40', '2026-11-25')).inner_text())); assert pg.locator(c('p40', '2026-11-25')).inner_text() == previo
    # solo la original guarda: tras recargar la original, el cambio hecho en la ventana 2 sigue ahí
    w2.screenshot(path=os.path.join(SAL, 'ventana2.png')); pg.screenshot(path=os.path.join(SAL, 'ventana1.png'))
    assert w2.locator('[data-acc="carpeta"]').is_disabled()
    pg.wait_for_timeout(1000); pg.reload(); pg.wait_for_timeout(2500)
    print('  tras recargar la original: guardado', V(f"()=>__APP.rec.dias['{d2}'].filas.some(f=>f.horario==='03:00 A 04:00')"), '| ventana 2 cerrada', w2.is_closed())
    assert V(f"()=>__APP.rec.dias['{d2}'].filas.some(f=>f.horario==='03:00 A 04:00')") and w2.is_closed()
    assert pg.locator('#ventanaN').is_hidden()
    print('errores', err); assert not err
    b.close()
print('ok')
