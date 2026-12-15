# Novedades (Wingo, JetSMART diario y EFFECTIVE) y tránsitos largos con dorado, cuadritos y Guardar cambios.
import os, subprocess, sys
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
os.makedirs(SAL, exist_ok=True)
subprocess.run([sys.executable, os.path.join(AQUI, 'prep_nov.py')], check=True, capture_output=True)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_context(accept_downloads=True, viewport={'width': 1500, 'height': 950}).new_page()
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js: pg.evaluate(js)
    # una pieza del primer Wingo en una fila con horario a mano que no alcanza a cubrir el atraso
    w0 = V("()=>__APP.rec.vuelos['05'].filter(v=>v.proyecto==='WINGO').sort((a,b)=>a.etd-b.etd)[0]")
    V("""()=>{const v=__acciones.val('05');const w=__APP.rec.vuelos['05'].filter(v=>v.proyecto==='WINGO').sort((a,b)=>a.etd-b.etd)[0];const p=v.pendientes.find(p=>p.fid===w.id);
      __acciones.cambio('05',dd=>{const f=dd.filas.find(f=>!f.fijo&&!f.marca);f.horario=`${String(Math.floor(p.ini*15/60)).padStart(2,'0')}:${String(p.ini*15%60).padStart(2,'0')} A ${String(Math.floor((p.fin+1)*15/60)).padStart(2,'0')}:${String((p.fin+1)*15%60).padStart(2,'0')}`;f.asig.push({fid:p.fid,k:p.k})})}""")
    pg.click('[data-dia="NOV"]'); pg.wait_for_timeout(300)
    # Wingo
    pg.click('[data-nov="WINGO"]'); pg.set_input_files('#fNov', os.path.join(DAT, 'nov_wingo.xlsx')); pg.wait_for_timeout(1200)
    tipos = V("()=>__APP.novPrev[0].res.cambios.map(c=>c.tipo+' '+(c.codigo||c.vuelo)+(c.min?' '+c.min:''))"); print('1 wingo:', tipos)
    assert sorted(t.split()[0] for t in tipos) == ['ATRASO', 'CANCELADO', 'NUEVO'], tipos
    assert any(t.startswith('ATRASO') and t.endswith(' 30') for t in tipos)
    pg.click('[data-aplnov="0"]'); pg.wait_for_timeout(800)
    with pg.expect_download() as dl: pg.click('#dlgPie button.prim')
    from openpyxl import load_workbook
    ruta = os.path.join(SAL, dl.value.suggested_filename); dl.value.save_as(ruta); wbx = load_workbook(ruta)
    filasX = [[c.value for c in r] for r in wbx['CAMBIOS'].iter_rows(min_row=2)]
    print('  resumen Excel:', dl.value.suggested_filename, wbx.sheetnames, [(r[4], r[5], r[7], r[8], r[9]) for r in filasX])
    assert wbx.sheetnames == ['CAMBIOS', 'RESUMEN'] and len(filasX) == 3
    st = V("""()=>{const vs=__APP.rec.vuelos['05'];return {nuevo:vs.filter(v=>v.novedad==='NUEVO').map(v=>v.codigo),canc:vs.filter(v=>v.cancelado).map(v=>v.codigo),
      atraso:vs.filter(v=>v.cambio).map(v=>v.codigo+' '+v.etdTxt),asig:__APP.rec.dias['05'].filas.flatMap(f=>f.asig).filter(a=>a.fid.includes(String(__APP.rec.vuelos['05'].filter(v=>v.cambio)[0].vuelo))).length}}""")
    print('  aplicado:', st)
    assert st['nuevo'] and st['canc'] and st['atraso'] and st['asig'] == 0
    org = V("()=>{const v=__APP.rec.vuelos['05'].find(v=>v.cancelado);return [v.cancelado.archivo,!!v.cancelado.aplicado,__APP.rec.vuelos['05'].find(v=>v.cambio).cambio.archivo]}")
    print('  archivo guardado en el vuelo:', org); assert org == ['nov_wingo.xlsx', True, 'nov_wingo.xlsx']
    nuevoPend = V("()=>{const n=__APP.rec.vuelos['05'].find(v=>v.novedad==='NUEVO');return __acciones.val('05').pendientes.filter(p=>p.fid===n.id).length}")
    print('  nuevo queda por asignar:', nuevoPend); assert nuevoPend > 0
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(300)
    print('  marcas en el día:', pg.locator('#tVuelos .tag-nov').all_inner_texts()); pg.screenshot(path=os.path.join(SAL, 'nov_dia05.png'))
    assert pg.locator('tr.v-nuevo').count() == 1 and pg.locator('tr.v-cancelado').count() == 1
    tc = pg.locator('tr.v-cancelado .tag-nov.cancelado').get_attribute('title'); print('  aviso del cancelado:', tc); assert 'nov_wingo.xlsx' in tc
    # sobrevive a recargar
    pg.reload(); pg.wait_for_timeout(2500)
    print('  tras recargar:', V("()=>__APP.rec.vuelos['05'].filter(v=>v.novedad||v.cancelado||v.cambio).length")); assert V("()=>__APP.rec.vuelos['05'].filter(v=>v.novedad||v.cancelado||v.cambio).length") == 3
    # desaplicar
    pg.click('[data-dia="NOV"]'); pg.wait_for_timeout(300)
    pg.click('[data-desnov]'); pg.wait_for_timeout(200); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    back = V("()=>{const vs=__APP.rec.vuelos['05'];return [vs.filter(v=>v.novedad||v.cancelado||v.cambio).length, vs.filter(v=>v.proyecto==='WINGO').sort((a,b)=>a.etd-b.etd)[0].etdTxt]}")
    print('2 desaplicado:', back, 'original', w0['etdTxt']); assert back == [0, w0['etdTxt']]
    # JetSMART diario + tránsitos
    pg.click('[data-nov="WINGO"]'); pg.set_input_files('#fNov', os.path.join(DAT, 'nov_wingo.xlsx')); pg.wait_for_timeout(1200)
    # un diario sin vuelos a SCL ese día: el vuelo a SCL del sorteo no se da por cancelado (como el archivo de tránsito largo)
    import openpyxl
    wb = openpyxl.load_workbook(os.path.join(DAT, 'nov_js_dia.xlsx')); ws = wb.active
    for r in range(ws.max_row, 1, -1):
        if ws.cell(r, 6).value == 'SCL': ws.delete_rows(r)
    sinScl = os.path.join(SAL, 'nov_js_dia_sin_scl.xlsx'); wb.save(sinScl)
    pg.click('[data-nov="JS_DIA"]'); pg.set_input_files('#fNov', sinScl); pg.wait_for_timeout(1200)
    r0 = V("()=>{const r=__APP.novPrev.find(x=>x.fuente==='JS_DIA').res;return [r.fueraArchivo, r.cambios.filter(c=>c.tipo==='CANCELADO').map(c=>c.codigo)]}")
    print('3a diario sin SCL: no revisados', r0[0], '| cancelados', r0[1]); assert ['SCL', 1] in r0[0] and not any('801' in c for c in r0[1]), r0
    pg.click('[data-nov="JS_DIA"]'); pg.set_input_files('#fNov', os.path.join(DAT, 'nov_js_dia.xlsx')); pg.wait_for_timeout(1200)
    tipos = V("()=>__APP.novPrev.find(x=>x.fuente==='JS_DIA').res.cambios.map(c=>c.tipo)"); print('3 jetsmart diario:', tipos); assert sorted(tipos) == ['ADELANTO', 'CANCELADO', 'NUEVO'], tipos
    print('  nuevo con letra:', V("()=>__APP.novPrev.find(x=>x.fuente==='JS_DIA').res.cambios.filter(c=>c.tipo==='NUEVO').map(c=>c.vuelo)"))
    pg.click('#bAplTodo'); pg.wait_for_timeout(600); pg.click('#dlgPie button:has-text("Ahora no")'); pg.wait_for_timeout(300)
    print('  aplicados juntos:', V("()=>__APP.rec.novedades.map(n=>n.fuente+':'+n.cambios.length)")); assert len(V("()=>__APP.rec.novedades")) == 2
    pg.click('[data-dia="TRA"]'); pg.wait_for_timeout(500)
    filas = pg.locator('.t-xls tbody tr').count()
    cab = [x.replace('▾', '').strip() for x in pg.locator('.t-xls thead th').all_inner_texts()[:14]]
    tiempos = [x for x in pg.locator('.t-xls tbody td:nth-child(14)').all_inner_texts() if x]
    pern = [x for x in pg.locator('.t-xls tbody td:nth-child(13)').all_inner_texts() if x]
    print('4 tránsitos:', filas, '| columnas:', cab[0], '…', cab[-2:], '| tiempos:', tiempos[:5], '| pernoctas:', set(pern))
    assert filas >= 8 and cab[12:14] == ['Pernocta', 'Transito Largo'] and len(tiempos) >= 4 and set(pern) == {'PERNOCTA'}
    pg.check('#chkLargos'); pg.wait_for_timeout(400); nl = pg.locator('.t-xls tbody tr').count(); print('  solo largos:', nl); assert 0 < nl < filas
    pg.locator('.t-xls [data-tra]').first.click(); pg.wait_for_timeout(500)
    tr = V("()=>Object.entries(__APP.rec.transitos)"); print('  aplicado:', tr); assert len(tr) == 1 and tr[0][1]['dorado']
    d, num = tr[0][0].split('|')
    fid = V(f"()=>__APP.rec.vuelos['{d}'].find(v=>v.num==={num}).id")
    ini0 = V(f"()=>__APP.rec.vuelos['{d}'].find(v=>v.num==={num}).need.findIndex(x=>x>0)")
    pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(300)
    print('  dorado en el día:', pg.locator('tr.v-dorado').count(), pg.locator('.pieza.nv-dorado').count()); assert pg.locator('tr.v-dorado').count() == 1
    pg.click(f'.pieza.nv-dorado'); pg.wait_for_timeout(300)
    pg.click('.tarjeta-v [data-cuad="1"]'); pg.wait_for_timeout(300); pg.click('.tarjeta-v [data-cuad="1"]'); pg.wait_for_timeout(300)
    ini1 = V(f"()=>__APP.rec.vuelos['{d}'].find(v=>v.num==={num}).need.findIndex(x=>x>0)")
    pz = V(f"()=>__acciones.val('{d}').piezas['{fid}'].map(p=>p.ini)")
    print('5 cuadritos: inicio', ini0, '->', ini1, '| piezas', pz); assert ini1 == ini0 - 2 and len(set(pz)) >= 1
    pg.screenshot(path=os.path.join(SAL, 'nov_dorado.png'))
    pg.click('#bGuardarTrD'); pg.wait_for_timeout(400)
    print('6 guardar cambios: dorados', pg.locator('tr.v-dorado').count(), '| sigue alargado', V(f"()=>__APP.rec.vuelos['{d}'].find(v=>v.num==={num}).need.findIndex(x=>x>0)"))
    assert pg.locator('tr.v-dorado').count() == 0 and V(f"()=>__APP.rec.vuelos['{d}'].find(v=>v.num==={num}).need.findIndex(x=>x>0)") == ini1
    # deshacer devuelve el dorado
    pg.click('#bDeshacer'); pg.wait_for_timeout(400); print('  deshacer:', V("()=>Object.values(__APP.rec.transitos).map(t=>t.dorado)"))
    # JetSMART EFFECTIVE: expande por DOW (solo el lunes 5)
    pg.click('[data-dia="NOV"]'); pg.wait_for_timeout(300)
    pg.click('[data-nov="JS_EFF"]'); pg.set_input_files('#fNov', os.path.join(DAT, 'nov_js_eff.xlsx')); pg.wait_for_timeout(1200)
    r = V("()=>{const x=__APP.novPrev.find(x=>x.fuente==='JS_EFF');return {fechas:x.res.fechas,leidas:x.leidas}}"); print('7 effective:', r); assert r['fechas'] == ['2026-10-05'] and r['leidas'] == 2
    pg.click('[data-dia="TRA"]'); pg.wait_for_timeout(400)
    pg.uncheck('#chkLargos'); pg.wait_for_timeout(300)
    with pg.expect_download() as dl: pg.click('#bExcelTr')
    ruta = os.path.join(SAL, 'transitos.xlsx'); dl.value.save_as(ruta)
    from openpyxl import load_workbook
    wx = load_workbook(ruta)['Base']; enc = [c.value for c in wx[1]]
    print('8 excel:', wx.max_row - 1, 'filas', enc[:3], enc[-2:]); assert enc[0] == 'EFFECTIVE FROM' and enc[-1] == 'Transito Largo' and wx.max_row - 1 == pg.locator('.t-xls tbody tr').count()
    pg.click('#bBorrarTr'); pg.wait_for_timeout(200); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(400)
    print('  borrar tabla:', pg.locator('.t-xls').count()); assert pg.locator('.t-xls').count() == 0
    # buscador de la tabla de tránsitos, observaciones (no conecta / día anterior) y ferry
    from openpyxl import Workbook
    import datetime as dt
    wbt = Workbook(); w = wbt.active; w.append(['DATE', 'Route', 'FLT', 'REG', 'DEP', 'ARR', 'STD', 'STA', 'PAX'])
    d5, d6 = dt.datetime(2026, 10, 5), dt.datetime(2026, 10, 6)
    w.append([d5, 1, 4001, 'CC-ZZ1', 'BOG', 'MDE', dt.time(8, 0), dt.time(9, 0), 1]); w.append([d5, 1, 4002, 'CC-ZZ1', 'CLO', 'BOG', dt.time(12, 0), dt.time(13, 0), 1])   # no conecta
    w.append([d5, 1, 4003, 'CC-ZZ2', 'BOG', 'CLO', dt.time(20, 0), dt.time(21, 0), 1]); w.append([d6, 1, 4004, 'CC-ZZ2', 'CLO', 'BOG', dt.time(6, 0), dt.time(7, 0), 1])     # del día anterior
    w.append([d5, 1, '4005E', 'CC-ZZ3', 'BOG', 'CLO', dt.time(5, 0), dt.time(6, 0), 1]); w.append([d5, 1, 4006, 'CC-ZZ3', 'CLO', 'BOG', dt.time(14, 0), dt.time(15, 0), 1])  # más de 6 h
    rt = os.path.join(SAL, 'tr_obs.xlsx'); wbt.save(rt)
    pg.click('[data-dia="NOV"]'); pg.wait_for_timeout(300)
    pg.click('[data-nov="JS_DIA"]'); pg.set_input_files('#fNov', rt); pg.wait_for_timeout(1000)
    pg.click('[data-dia="TRA"]'); pg.wait_for_timeout(500)
    nerr = pg.locator('.t-xls tr.tr-error').count(); notas = [pg.locator('.t-xls tbody tr').nth(i).get_attribute('title') or '' for i in range(pg.locator('.t-xls tbody tr').count())]
    print('9 filas con error (gris oscuro):', nerr, [n for n in notas if n]); assert nerr == 1 and any('No se procesa' in n for n in notas)
    pg.select_option('#selTrCiudad', 'CLO'); pg.wait_for_timeout(400); ciu = set(pg.locator('.t-xls tbody td:nth-child(8)').all_inner_texts()); print('  filtro CLO:', ciu); assert ciu == {'CLO'}
    pg.select_option('#selTrCiudad', 'TODAS'); pg.wait_for_timeout(300)
    pg.fill('#busqTr', '4004'); pg.wait_for_timeout(700); print('  buscar 4004:', pg.locator('.t-xls tbody tr').count()); assert pg.locator('.t-xls tbody tr').count() == 1
    pg.fill('#busqTr', ''); pg.wait_for_timeout(700); todas = pg.locator('.t-xls tbody tr').count()
    pg.fill('#trDesde', '2026-10-06'); pg.wait_for_timeout(400)
    fs = set(pg.locator('.t-xls tbody td:nth-child(1)').all_inner_texts()); print('  desde el 6/10:', pg.locator('.t-xls tbody tr').count(), 'de', todas, fs); assert fs == {'2026/10/06'}
    pg.fill('#trHasta', '2026-10-06'); pg.fill('#trDesde', '2026-10-05'); pg.wait_for_timeout(400)
    with pg.expect_download() as dl: pg.click('#bExcelTr')
    print('  5 a 6/10:', pg.locator('.t-xls tbody tr').count(), '| excel', dl.value.suggested_filename); assert '20261005-20261006' in dl.value.suggested_filename
    pg.click('#trSinFechas'); pg.wait_for_timeout(400); assert pg.locator('.t-xls tbody tr').count() == todas
    # itinerario con buscador
    pg.click('[data-dia="ITI"]'); pg.wait_for_timeout(500)
    tot = pg.locator('#tIti tr').count(); pg.fill('#busqI', 'wingo 5/10'); pg.wait_for_timeout(200)
    vis = pg.locator('#tIti tr:visible').count(); print('10 itinerario:', tot, 'vuelos | wingo del 5/10:', vis, pg.locator('#cuentaI').inner_text()); assert 0 < vis < tot
    pg.locator('#tIti tr:visible').first.click(); pg.wait_for_timeout(400); print('  abre el día:', pg.evaluate("()=>[__APP.dia,!!__APP.marcado]")); assert pg.evaluate("()=>__APP.dia") == '05'
    # buscador del día
    pg.fill('#busqV', 'COPA'); pg.wait_for_timeout(200)
    vv = pg.locator('#tVuelos tr.vuelo:visible').all_inner_texts(); print('  buscar COPA en el día:', len(vv)); assert vv and all('COPA' in x for x in vv)
    print('errores', err); assert not err
    b.close()
print('ok')
