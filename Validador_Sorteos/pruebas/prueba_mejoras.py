# Horario automático por piezas, PERC- con vuelos, colores por horario al exportar, exportar días elegidos y Guardar reglas.
import os, glob
from playwright.sync_api import sync_playwright
from openpyxl import load_workbook
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
os.makedirs(SAL, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(accept_downloads=True, viewport={'width': 1500, 'height': 950}); pg = ctx.new_page()
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(3000)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(300)
    # 1. horario automático
    r = pg.evaluate("""()=>{const v=__acciones.val('05');const ps=[...v.pendientes].sort((a,b)=>a.ini-b.ini);const p1=ps[0],p2=ps.find(x=>x.ini>p1.fin+4)||ps[1];
      let r;__acciones.cambio('05',dd=>{r=dd.filas.findIndex(f=>!f.fijo&&!f.marca&&!f.asig.length);dd.filas[r].asig.push({fid:p1.fid,k:p1.k},{fid:p2.fid,k:p2.k})});
      const f=__APP.rec.dias['05'].filas.find(f=>f.horAuto);return {h:f&&f.horario,a:Math.min(p1.ini,p2.ini)*15,b:(Math.max(p1.fin,p2.fin)+1)*15}}""")
    print('1 horario automático:', r)
    a = int(r['h'][:2]) * 60 + int(r['h'][3:5]); z = int(r['h'][-5:-3]) * 60 + int(r['h'][-2:])
    assert a % 30 == 0 and (a < r['a'] <= a + 30 or r['a'] == 0 == a), r   # entra media hora antes o en la hora anterior, nunca justo
    assert z % 30 == 0 and (z - r['b']) % 1440 < 30, r   # a mano no hay mínimo de horas
    # editado a mano: ya no cambia
    rr = pg.evaluate("()=>__APP.rec.dias['05'].filas.findIndex(f=>f.horAuto)")
    el = pg.locator(f'.fila[data-r="{rr}"] input[data-campo="horario"]'); el.fill('04:00 A 14:00'); el.press('Enter'); pg.wait_for_timeout(300)
    pg.evaluate(f"""()=>{{const v=__acciones.val('05');const p=v.pendientes[0];__acciones.cambio('05',dd=>dd.filas[{rr}].asig.push({{fid:p.fid,k:p.k}}))}}""")
    h2 = pg.evaluate(f"()=>__APP.rec.dias['05'].filas[{rr}].horario"); print('  a mano se respeta:', h2); assert h2 == '04:00 A 14:00'
    # quitar todas las piezas de una fila automática la deja vacía
    pg.evaluate("""()=>{const v=__acciones.val('05');const p=v.pendientes[0];__acciones.cambio('05',dd=>{const f=dd.filas.find(f=>!f.fijo&&!f.marca&&!f.asig.length&&!f.horario);f.asig.push({fid:p.fid,k:p.k})})}""")
    ra = pg.evaluate("()=>__APP.rec.dias['05'].filas.findIndex(f=>f.horAuto)")
    pg.evaluate(f"()=>__acciones.cambio('05',dd=>{{dd.filas[{ra}].asig=[]}})")
    h3 = pg.evaluate(f"()=>__APP.rec.dias['05'].filas[{ra}].horario"); print('  sin piezas queda vacío:', repr(h3)); assert h3 == ''
    # 5. PERC- con vuelos
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    pg.click('#bAddPerc'); pg.wait_for_timeout(200)
    fx = lambda k: f'#tFijos tr[data-f="0"] input[data-k="{k}"]'
    pg.fill(fx('inicio'), '00:00'); pg.dispatch_event(fx('inicio'), 'change'); pg.wait_for_timeout(250)
    pg.fill(fx('fin'), '23:45'); pg.dispatch_event(fx('fin'), 'change'); pg.wait_for_timeout(250)
    cubre = pg.evaluate("()=>__APP.reglas.fijos.__GENERAL__[0].cubre")
    et = pg.evaluate("""()=>{const fl=__APP.rec.vuelos['05'].filter(v=>!v.excluido&&v.proyecto&&v.proyecto.toUpperCase().startsWith(__APP.reglas.fijos.__GENERAL__[0].cubre.toUpperCase()));
      const v=__acciones.val('05');const ps=v.pendientes.filter(p=>fl.some(x=>x.id===p.fid));const usados=[];const elegidas=[];
      for(const p of ps){if(!usados.includes(p.fid)&&elegidas.length<2){usados.push(p.fid);elegidas.push(p)}}
      __acciones.cambio('05',dd=>{const f=dd.filas.find(f=>f.fijo&&f.fijo.tipo==='PERC'&&f.marca!=='ANTERIOR');elegidas.forEach(p=>f.asig.push({fid:p.fid,k:p.k}))});
      const vv=__acciones.val('05');const i=__APP.rec.dias['05'].filas.findIndex(f=>f.fijo&&f.fijo.tipo==='PERC'&&f.marca!=='ANTERIOR');
      return {et:vv.filas[i].etiquetaFijo,cods:elegidas.map(p=>fl.find(x=>x.id===p.fid).codigo)}}""")
    print('5 percnota de', cubre, ':', et); assert et['et'].startswith('PERC-') and sorted(et['et'][5:].split('/')) == sorted(et['cods']), et
    # 3. Guardar reglas
    pg.locator('#bGuardarR').dispatch_event('pointerdown'); pg.wait_for_timeout(500)
    print('3 guardar reglas:', pg.locator('#estReglas').inner_text()); assert 'Guardado' in pg.locator('#estReglas').inner_text()
    # 4. exportar días elegidos + 2. colores
    pg.evaluate("()=>{__acciones.cambio('06',dd=>{const f=dd.filas.find(f=>!f.fijo&&!f.marca);f.horario='06:00 A 14:00';const g=dd.filas.filter(f=>!f.fijo&&!f.marca)[1];g.horario='06:00 A 14:00';const h=dd.filas.filter(f=>!f.fijo&&!f.marca)[2];h.horario='14:00 A 22:00'})}")
    pg.click('#bExportar'); pg.click('[data-acc="expDias"]'); pg.wait_for_timeout(300)
    pg.click('#dxNinguno'); pg.fill('#dxDesde', '5'); pg.fill('#dxHasta', '6'); pg.click('#dxRango')
    with pg.expect_download() as dl: pg.click('#dlgPie button.prim')
    ruta = os.path.join(SAL, dl.value.suggested_filename); dl.value.save_as(ruta)
    wb = load_workbook(ruta); print('4 hojas:', wb.sheetnames, dl.value.suggested_filename)
    assert wb.sheetnames == ['RESUMEN', '05', '06'], wb.sheetnames
    ws = wb['RESUMEN']; assert [ws.cell(r, 1).value for r in range(2, 4)] == [5, 6]
    ws = wb['06']; col = {}
    for r in range(2, 40):
        h = ws.cell(r, 11).value
        if h in ('06:00 A 14:00', '14:00 A 22:00'):
            col.setdefault(h, set()).add(ws.cell(r, 11).fill.fgColor.rgb)
            franja = ws.cell(r, 12 + 7 * 4).fill.fgColor.rgb if h.startswith('06') else ws.cell(r, 12 + 15 * 4).fill.fgColor.rgb
            col[h].add(franja); fuera = ws.cell(r, 12 + 2 * 4).fill.fgColor.rgb
            assert fuera in (None, '00000000'), (h, fuera)
    print('2 colores:', col)
    assert all(len(v) == 1 for v in col.values()) and len({next(iter(v)) for v in col.values()}) == 2
    print('errores', err); assert not err
    b.close()
print('ok')
