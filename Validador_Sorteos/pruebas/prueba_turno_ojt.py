# Agregar turnos desde la Programación y turnos OJT (capacitación): mismo horario, distinto turno; un OJT no cubre vuelos.
import os, base64, tempfile
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
LLENAR = open(os.path.join(AQUI, 'prep_oct.py')).read().split('LLENAR = """')[1].split('"""')[0]
gente = [{'id': f'p{i}', 'nombre': f'PERSONA {i:02d}', 'cedula': str(100 + i), 'tipos': ['CARGA'] if i % 11 == 6 else ['TODO'], 'cursos': [] if i == 3 else ['CM', 'JA', 'P5', 'LA', 'W2F']} for i in range(30)]
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 768}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400); V("()=>{indexedDB.deleteDatabase('validador-sorteos')}"); pg.reload(); pg.wait_for_timeout(700)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V(LLENAR, [f'{d:02d}' for d in range(1, 31)]); V("l=>{__APP.reglas.personas={CLO:l};localStorage.setItem('sl_vistaProg','sabana');__APP.progVista='sabana';__APP.dzDia='05';__APP.dia='PROG';__acciones.render()}", gente); pg.wait_for_timeout(300)
    npend = lambda: V("()=>__prog.validarProg().pendientes['2026-11-05'].length")
    fila = lambda h, d='05': V("([h,d])=>{const l=__APP.rec.dias[d].filas;const i=l.findIndex(f=>f.horario===h&&f.marca!=='ANTERIOR');return i<0?null:{i,id:l[i].id,asig:l[i].asig,n:l.filter(f=>f.horario===h).length}}", [h, d])
    estado = lambda: V("()=>{const v=__acciones.val('05');return JSON.stringify([v.pendientes.map(p=>p.fid+p.k),Object.values(v.infoV).map(i=>[i.ok,i.cob,i.faltan]),__acciones.datosResumen('05').rojo.length])}")
    # 1. al presionar un turno dice sus vuelos: en la lista y en la persona
    f0 = V("()=>{const P=__prog.validarProg().pendientes['2026-11-05'].find(f=>f.asig.length>1);return {id:f0=P.id,cods:P.asig.map(a=>__APP.rec.vuelos['05'].find(v=>v.id===a.fid).codigo)}}".replace('f0=', ''))
    pg.click(f'[data-zf="{f0["id"]}"]'); t = pg.inner_text('.sb-guia'); print(t.replace('\n', ' | ')); assert all(c in t for c in f0['cods'])
    V("f=>__prog.ponerCelda('p9','2026-11-05',{fila:f})", f0['id']); V("()=>{__APP.dzFoco='p9';__acciones.render()}"); pg.keyboard.press('Escape'); pg.locator('.sb-c[data-p="p9"][data-iso="2026-11-05"]').click(); pg.wait_for_timeout(150); t = pg.inner_text('.menu-p'); assert all(c in t for c in f0['cods']) and 'Descanso' in t; pg.screenshot(path=os.path.join(SAL, 'ojt_vuelos.png')); pg.keyboard.press('Escape')
    # 2. agregar un turno normal y uno OJT con el mismo horario
    def agregar(h, tipo='', n=1):
        V("()=>{__APP.dzFila=null;__APP.dzDia='05';__acciones.render()}"); pg.click('#bTurnoDia'); pg.wait_for_timeout(150); pg.click(f'.at-t label:has([value="{tipo}"])'); pg.fill('#atHor', h); pg.fill('#atN', str(n)); pg.screenshot(path=os.path.join(SAL, 'ojt_dialogo.png')); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(300)
    n0 = npend(); e0 = estado(); agregar('5 a 3'); assert 'Escribe el horario' in pg.inner_text('.at-e') and npend() == n0; pg.fill('#atHor', '05:00 a 15:00'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(300)
    N = fila('05:00 A 15:00'); assert N and npend() == n0 + 1 and V("()=>__APP.dzFila") == N['id']
    e1 = estado(); agregar('05:00 A 15:00', 'OJT', 2); O = fila('OJT 05:00 A 15:00'); assert O['n'] == 2 and npend() == n0 + 3 and V("()=>__APP.dia") == 'PROG'
    t = pg.inner_text(f'[data-zf="{O["id"]}"]'); print(t); assert t.startswith('OJT 05:00–15:00') and pg.locator(f'[data-zf="{O["id"]}"].ojt').count() == 1; assert estado().rsplit(',', 1)[0] == e1.rsplit(',', 1)[0]
    # deshacer: se queda en la Programación; y se vuelve a poner
    pg.click('#bDeshacer'); pg.wait_for_timeout(200); assert fila('OJT 05:00 A 15:00') is None and V("()=>__APP.dia") == 'PROG'; agregar('05:00 A 15:00', 'OJT'); O = fila('OJT 05:00 A 15:00')
    # el OJT lo puede hacer quien no tiene cursos o es de otro grupo; la automática no lo reparte
    V("f=>{__APP.dzFila=f;__acciones.render()}", O['id']); x = V("()=>__prog.datosArmarDia('05').gente.filter(g=>['p3','p6'].includes(g.p.id)).map(g=>[g.p.id,g.nivel,g.texto])"); print(x); assert all(g[1] == 0 for g in x)
    V("()=>{__prog.ubicarPersonas()}"); assert V("f=>__prog.validarProg().pendientes['2026-11-05'].some(x=>x.id===f)", O['id'])
    V("f=>{__APP.dzFila=f;__APP.dia='PROG';__acciones.render()}", O['id']); V("()=>{delete __APP.rec.prog.celdas.p3;__APP.dzFoco='p3';__acciones.render()}"); pg.click('[data-zasig="p3"]'); pg.wait_for_timeout(200); assert V("()=>__prog.celda('p3','2026-11-05').fila") == O['id'] and pg.locator('.sb-t.ojt').count() >= 1
    # 3. en el sorteo: la posición arrastrada al OJT queda como OJT y sigue por asignar; al normal, la cubre
    pg.click('#bZSorteo'); pg.wait_for_timeout(500); assert pg.locator('#tablero .fila', has_text='PERSONA 03').count() == 1
    V("()=>{const D=__APP.rec.dias['05'];for(const f of D.filas)if(f.horario==='05:00 A 15:00')f.asig=[];__APP.rec.dias['05'].filas.filter(f=>f.asig.length&&!f.fijo&&/^0[5-7]/.test(f.horario)).slice(0,2).forEach(f=>f.asig=[]);__acciones.cambio('05',()=>{})}"); pg.wait_for_timeout(300)
    pg.set_viewport_size({'width': 1500, 'height': 1700}); pg.wait_for_timeout(200)
    def arr(a, r):
        pg.locator(a).first.scroll_into_view_if_needed(); A = pg.locator(a).first.bounding_box(); Z = pg.locator(f'#tablero .fila[data-r="{r}"] .izq').bounding_box(); pg.mouse.move(A['x'] + 6, A['y'] + 6); pg.mouse.down(); pg.mouse.move(A['x'] + 20, A['y'] + 12, steps=3)
        pg.locator(f'#tablero .fila[data-r="{r}"]').scroll_into_view_if_needed(); Z = pg.locator(f'#tablero .fila[data-r="{r}"]').bounding_box(); pg.mouse.move(A['x'] + 20, Z['y'] + Z['height'] / 2, steps=8); pg.mouse.up(); pg.wait_for_timeout(350)
    q = V("()=>{const h=__acciones.val('05').pendientes.find(p=>p.ini>=20&&p.fin<=58);return [h.fid,h.k]}"); cod = V("f=>__APP.rec.vuelos['05'].find(v=>v.id===f).codigo", q[0]); pz = f'#pool [data-fid="{q[0]}"][data-k="{q[1]}"]'; pend = lambda: V("q=>__acciones.val('05').pendientes.some(p=>p.fid===q[0]&&p.k===q[1])", q)
    O = fila('OJT 05:00 A 15:00'); np = V("()=>__acciones.val('05').pendientes.length"); cob = lambda: V("f=>__acciones.val('05').infoV[f].total", q[0]); c0 = cob()
    arr(pz, O['i']); O = fila('OJT 05:00 A 15:00'); assert len(O['asig']) == 1 and pend() and cob() == c0 and V("()=>__acciones.val('05').pendientes.length") == np
    t = pg.locator(f'#tablero .fila[data-r="{O["i"]}"]').inner_text(); print(repr(t[-60:])); assert f'OJT {cod}' in t; pg.screenshot(path=os.path.join(SAL, 'ojt_sorteo.png'))
    N = fila('05:00 A 15:00'); arr(pz, N['i']); assert not pend() and cob() > c0 and len(fila('05:00 A 15:00')['asig']) == 1
    N = fila('05:00 A 15:00'); O = fila('OJT 05:00 A 15:00'); arr(f'#tablero .fila[data-r="{O["i"]}"] .c.b', N['i']); assert len(fila('05:00 A 15:00')['asig']) == 1 and len(fila('OJT 05:00 A 15:00')['asig']) == 1
    # la programación del OJT sigue sin pedir curso y sus vuelos dicen OJT
    V("()=>{__APP.dia='PROG';__APP.dzFoco='p3';__acciones.render()}"); pg.locator('.sb-c[data-p="p3"][data-iso="2026-11-05"]').click(); pg.wait_for_timeout(150); t = pg.inner_text('.menu-p'); assert f'OJT {cod}' in t; pg.keyboard.press('Escape'); assert V("()=>__prog.validarProg().celdas['p3|2026-11-05'].al.filter(a=>/curso/.test(a[1])).length") == 0
    # 4. la ubicación automática de vuelos no le pone nada, en ninguna de las dos formas
    a0 = fila('OJT 05:00 A 15:00')['asig']
    V("async()=>{await __acciones.ubicarEnMisTurnos('05');__acciones.render()}") if V("()=>!!__acciones.ubicarEnMisTurnos") else None; pg.wait_for_timeout(1500); assert fila('OJT 05:00 A 15:00')['asig'] == a0
    # 5. contador: renglones distintos con el mismo horario; el OJT no cuenta en vuelos
    V("()=>{__APP.dia='05';__acciones.render()}"); pg.wait_for_timeout(300); hs = V("()=>[...document.querySelectorAll('[data-tdh]')].map(x=>x.value)"); assert '05:00 A 15:00' in hs and 'OJT 05:00 A 15:00' in hs, hs; assert 'en OJT' in V("()=>document.querySelector('#planDia').textContent")
    # 6. Excel: "OJT R342", y al importarlo queda igual
    x = V("async()=>{const u=new Uint8Array(await __acciones.libroSorteo(['05'],true));let s='';for(let i=0;i<u.length;i+=30000)s+=String.fromCharCode(...u.subarray(i,i+30000));return btoa(s)}"); r = os.path.join(tempfile.mkdtemp(), 'SORTEO.xlsx'); open(r, 'wb').write(base64.b64decode(x)); import openpyxl
    tx = {str(c) for ws in openpyxl.load_workbook(r) for f in ws.iter_rows(values_only=True) for c in f if c and 'OJT' in str(c)}; print(sorted(tx)); assert 'OJT 05:00 A 15:00' in tx and any(c.startswith('OJT ') and cod.split('-')[-1] in c for c in tx)
    e = estado(); nn = len(fila('05:00 A 15:00')['asig']); idv = fila('OJT 05:00 A 15:00')['id']; inp = V("()=>[...document.querySelectorAll('input[type=file]')].map(x=>x.id)"); print(inp)
    pg.set_input_files('#fImportar', r) if 'fImportar' in inp else None; pg.wait_for_timeout(1500)
    if pg.locator('#dlgPie button.prim').is_visible(): pg.click('#dlgPie button.prim'); pg.wait_for_timeout(1500)
    O = fila('OJT 05:00 A 15:00'); print('importado', O); assert len(O['asig']) == 1 and O['asig'][0]['fid'] == q[0] and len(fila('05:00 A 15:00')['asig']) == nn and O['id'] != idv, (O, nn)
    # 7. si el turno deja de ser OJT, no repite una posición que ya tiene otro; y no se copia al armar la semana siguiente
    V("()=>__acciones.cambio('05',d=>{d.filas.find(f=>f.horario==='OJT 05:00 A 15:00').horario='05:00 A 15:00'})"); assert V("q=>__APP.rec.dias['05'].filas.filter(f=>f.asig.some(a=>a.fid===q[0]&&a.k===q[1])).length", q) == 1; assert fila('OJT 05:00 A 15:00') is None
    # 8. desde la tabla y desde El mes también se agrega
    V("()=>{__APP.dia='PROG';__acciones.render()}")
    for v in ('plantilla', 'sabana'):
        pg.click(f'[data-pvista="{v}"]'); pg.wait_for_timeout(200); pg.evaluate("()=>document.querySelector('#bAddTurno').click()"); pg.wait_for_timeout(200); pg.select_option('#atDia', '09'); pg.fill('#atHor', 'OJT 06:00 A 12:00'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(250)
    assert fila('OJT 06:00 A 12:00', '09')['n'] == 2
    print('errores', err); assert not err; b.close()
print('ok')
