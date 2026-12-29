# Un día dice lo mismo en todas partes: paso 1, botón Resumen, Resumen del mes y los Excel. Y salir rápido de Itinerario no da error.
import os, io, re, base64
from playwright.sync_api import sync_playwright
import openpyxl
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# daños a propósito en varios días: horario malo, sin horario, turno corto, dos vuelos a la vez, posición sin asignar, cancelado
DANAR = """async()=>{const A=__acciones;for(const d of ['05','06','07','08']){__APP.dia=d;await A.ubicarVuelosDia(d,3)}
 const con=d=>__APP.rec.dias[d].filas.filter(f=>f.asig.length&&!f.fijo&&!f.marca);
 A.cambio('05',()=>{const F=con('05');F[0].horario='XX';F[1].horario='';F[1].horAuto=false;F[2].horario='00:00 A 04:00';F[2].horAuto=false;F[3].asig.pop()});
 A.cambio('06',dd=>{const pz=A.val('06').piezas,ids=Object.keys(pz).filter(i=>pz[i].length);let a,b;o:for(a of ids)for(b of ids)if(a!==b&&pz[a][0].slots.filter(s=>pz[b][0].slots.includes(s)).length>2)break o;
   dd.filas.forEach(f=>{f.asig=f.asig.filter(z=>!((z.fid===a||z.fid===b)&&z.k===1))});const f=dd.filas.find(f=>!f.horario&&!f.fijo&&!f.asig.length);f.horario='00:00 A 23:45';f.horAuto=false;f.asig=[{fid:a,k:1},{fid:b,k:1}]});
 const x=__APP.rec.vuelos['07'].find(v=>!v.excluido);x.cancelado={fuente:'prueba'};A.cambio('07',()=>{})}"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 800}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + APP + '/Validador_Sorteos.html'); pg.wait_for_timeout(400); V("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP + '/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    V(DANAR); dias = ['05', '06', '07', '08', '09']; X = {}
    for d in dias:
        V("d=>{__APP.dia=d;__acciones.render()}", d); t = pg.inner_text('main')
        m = re.search(r'(\d+) de (\d+) vuelos sin completar', t); n = re.search(r'✓ (\d+) vuelos completos', t)
        ok1, tot1 = (int(m[2]) - int(m[1]), int(m[2])) if m else (int(n[1]), int(n[1]))
        negras = pg.locator('tr.vuelo.mal').count(); pg.click('#bResumenDia'); pg.wait_for_timeout(150)
        r = V("d=>{const r=__acciones.datosResumen(d);return [r.cubiertos,r.vuelos,r.rojo.length,r.ama.length]}", d); pg.click('#bResumenDia')
        assert [ok1, tot1] == r[:2], (d, ok1, tot1, r); assert negras == tot1 - ok1, (d, negras, r); X[d] = r
    print(X); assert X['05'][0] < X['05'][1] and X['06'][0] <= X['06'][1] - 2 and X['08'][0] == X['08'][1] and X['09'][0] == 0
    assert 'otro vuelo al mismo tiempo' in V("()=>Object.values(__acciones.val('06').infoV).map(i=>i.estado).join()")
    V("()=>{__APP.dia='RES';__APP.resVista='oper';__acciones.render()}"); enc = [x.strip() for x in pg.locator('table.resumen th').all_inner_texts()]
    for d in dias:
        c = dict(zip(enc, [x.strip() for x in pg.locator(f'table.resumen tr[data-dia="{d}"] td').all_inner_texts()]))
        assert [int(c[k]) for k in ('Vuelos completos', 'Vuelos', 'Por corregir', 'Alertas')] == X[d], (d, c, X[d])
    pie = [x.strip() for x in pg.locator('table.resumen tfoot td').all_inner_texts()]; assert len(pie) == len(enc)
    # los dos Excel del mes
    def excel(js):
        x = V("async()=>{const u=new Uint8Array(await (" + js + "));let s='';for(let i=0;i<u.length;i+=30000)s+=String.fromCharCode(...u.subarray(i,i+30000));return btoa(s)}"); return openpyxl.load_workbook(io.BytesIO(base64.b64decode(x)))
    ws = excel("__acciones.libroSorteo(['05','06','07','08','09'],true)")['RESUMEN']; h = [c.value for c in ws[1]]
    for f in ws.iter_rows(min_row=2, values_only=True):
        if f[0] is None: continue
        c = dict(zip(h, f)); assert [c['VUELOS COMPLETOS'], c['VUELOS'], c['POR CORREGIR'], c['ALERTAS']] == X['%02d' % c['DÍA']], c
        assert c['ESTADO DEL DÍA'].startswith('✔') == (c['POR CORREGIR'] + c['ALERTAS'] == 0), c
    with pg.expect_download() as dl: pg.click('#bExcelRes')
    ws = openpyxl.load_workbook(io.BytesIO(open(dl.value.path(), 'rb').read()))['OPERACIÓN']; F = list(ws.iter_rows(values_only=True)); c = dict(zip(F[0], F[5])); print(c)
    assert [c['VUELOS COMPLETOS'], c['VUELOS'], c['POR CORREGIR'], c['ALERTAS']] == X['05']
    # salir de Itinerario antes de que termine de abrir
    for _ in range(5): V("()=>{__APP.dia='ITI';__acciones.render();__APP.dia='05';__acciones.render()}"); pg.wait_for_timeout(60)
    V("()=>{__APP.dia='ITI';__acciones.render()}"); pg.wait_for_timeout(200); pg.click('#genIti > summary'); pg.wait_for_timeout(200); assert V("()=>__APP.genIti") is False
    V("()=>__acciones.render()"); assert V("()=>document.querySelector('#genIti').open") is False
    print('errores', err); assert not err; b.close()
print('ok')
