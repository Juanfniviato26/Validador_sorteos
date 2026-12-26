# Botón "Ubicar vuelos automáticamente": en mis turnos, los de la app y comparar (capítulo 47). Con percnota, terna y carga.
import os
from playwright.sync_api import sync_playwright
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLAN = [('00:30 A 08:30', 2), ('02:00 A 10:00', 5), ('05:00 A 12:00', 4), ('09:00 A 17:00', 2), ('12:00 A 20:00', 4), ('14:00 A 22:00', 3), ('16:00 A 23:30', 2)]
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 800}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + APP + '/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    V("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP + '/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    HOR = "d=>__acciones.diaDe(d).filas.filter(f=>f.horario&&!f.fijo&&f.marca!=='ANTERIOR').map(f=>f.id+' '+f.horario).sort()"
    PEND = "d=>__acciones.val(d).pendientes.length"
    # cada fila: nadie en dos vuelos a la vez, nada antes de entrar y a lo sumo 15 min después de salir; ninguna posición dos veces
    REV = """d=>{const v=__acciones.val(d),mal=[],vis=new Set();let pasa=0;for(const f of __acciones.diaDe(d).filas){if(!(f.asig||[]).length)continue;
      const h=__acciones.leerHorario(f.horario,f.marca==='ANTERIOR',{estados:[]});const l=f.asig.map(a=>({...v.piezas[a.fid].find(x=>x.k===a.k),fid:a.fid,k:a.k,pos:v.piezas[a.fid].length}));
      for(const x of l){const q=x.fid+'#'+x.k;if(vis.has(q))mal.push('dos veces '+q);vis.add(q);const A=h.segs.some(([a,b])=>x.ini*15>=a&&x.fin*15<=b),B=h.segs.some(([a,b])=>x.ini*15>=a&&x.fin*15<=b+15);if(!A&&B&&!f.fijo)pasa++;else if(!A)mal.push('fuera '+f.horario+' '+q);
        for(const y of l)if(x!==y&&!__acciones.compatibles(x,y))mal.push('encima '+f.horario)}}return {mal,pasa}}"""
    dia = lambda d: (pg.click(f'[data-dia="{d}"]'), pg.wait_for_timeout(400))
    def abrir(): pg.click('#bAutoV'); pg.wait_for_timeout(250)
    def plan(d):
        for h, n in PLAN: V("([d,h,n])=>__acciones.cambio(d,dd=>{for(let i=0;i<n;i++){const f=dd.filas.find(f=>!f.fijo&&!f.horario&&!(f.asig||[]).length&&f.marca!=='ANTERIOR');f.horario=h}})", [d, h, n])
        dia('REG'); dia(d)
    # 1. sin turnos: solo se puede pedir la de la app
    dia('05'); abrir()
    assert pg.is_disabled('[name=uvM][value=mios]') and pg.is_disabled('[name=uvM][value=comparar]') and pg.is_checked('[name=uvM][value=app]')
    pg.click('#dlgPie button >> nth=0'); pg.wait_for_timeout(200)
    # 2. en mis turnos: escritos en el contador; no crea ni cambia turnos
    for h, n in PLAN[:2]: pg.fill('#tdNuevoH', h); pg.fill('#tdNuevoN', str(n)); pg.click('#tdAgregar'); pg.wait_for_timeout(250)
    V("([d,l])=>__acciones.cambio(d,dd=>{for(const [h,n] of l)for(let i=0;i<n;i++)dd.filas.find(f=>!f.fijo&&!f.horario).horario=h})", ['05', PLAN[2:]]); dia('06'); dia('05')
    antes = V(HOR, '05'); assert len(antes) == 22
    abrir(); assert pg.is_checked('[name=uvM][value=mios]'); pg.click('#dlgPie button.prim')
    pg.wait_for_function("()=>/Quedaron \\d+ de/.test(document.querySelector('#dlg').textContent)", timeout=30000)
    t = pg.locator('#dlg').inner_text(); print(t[:260].replace('\n', ' ')); assert 'Quedaron 48 de 55' in t and 'ya no hay nadie libre' in t
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(400)
    r = V(REV, '05'); print(r); assert V(HOR, '05') == antes and V(PEND, '05') == 7 and not r['mal'] and r['pasa'] == 2
    # los 15 minutos: amarillo en el sorteo y en el resumen, no rojo, y el contador no dice que ahí falte esa persona
    assert pg.locator('#tablero .c.pasa').count() == 2 and pg.locator('#tablero .c.err').count() == 0
    pg.click('#bResumenDia'); pg.wait_for_timeout(200); t = pg.locator('#panelResumen').inner_text(); assert 'termina 15 min después del turno' in t and 'fuera' not in t.lower(); pg.click('#bResumenX')
    # otra vez: no mueve nada
    foto = V("()=>JSON.stringify(__APP.rec.dias['05'])"); abrir(); pg.click('#dlgPie button.prim'); pg.wait_for_function("()=>/Quedaron 0 de 7/.test(document.querySelector('#dlg').textContent)"); pg.click('#dlgPie button.prim'); assert V("()=>JSON.stringify(__APP.rec.dias['05'])") == foto
    pg.click('#bDeshacer'); pg.wait_for_timeout(400); assert V(PEND, '05') == 55 and V(HOR, '05') == antes
    # 30 min después: no entra
    V("()=>__acciones.cambio('07',dd=>{const v=__acciones.val('07');const x=v.pendientes[0];const m=(x.fin+1)*15,h=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');window.__h=[15,30].map(q=>`00:00 A ${h(m-q)}`)})")
    for i, n in ((1, 0), (0, 1)):
        V("i=>__acciones.cambio('07',dd=>{dd.filas.forEach(f=>{f.asig=[];f.horario=''});dd.filas[0].horario=__h[i]})", i)
        x = V("async()=>{const x=await __acciones.ubicarEnMisTurnos('07');const p=__acciones.val('07');return [x.puestas,__APP.rec.dias['07'].filas[0].asig.map(a=>{const q=p.piezas[a.fid].find(z=>z.k===a.k);return (q.fin+1)*15}),__h]}"); print('pasa', (15, 30)[i], x)
        fin = int(x[2][i][-5:-3]) * 60 + int(x[2][i][-2:]); assert all(m <= fin + 15 for m in x[1]) and (n == 0 or (fin + 15) in x[1])
    # 3. comparar: no cambia nada hasta escoger
    dia('05'); foto = V("()=>JSON.stringify(__APP.rec.dias)")
    abrir(); pg.check('[name=uvM][value=comparar]'); assert pg.inner_text('#dlgPie button.prim') == 'Comparar'; pg.click('#dlgPie button.prim')
    pg.wait_for_selector('#dlg.ancho .cp', timeout=60000); t = pg.locator('.cp-t').inner_text(); print(t.replace('\n', ' | ')); assert '48 de 55' in t and '55 de 55' in t and '171' in t
    pg.click('#dlgPie button >> nth=0'); pg.wait_for_timeout(300); assert V("()=>JSON.stringify(__APP.rec.dias)") == foto and pg.locator('#dlg.ancho').count() == 0
    # usar la mía
    abrir(); pg.check('[name=uvM][value=comparar]'); pg.click('#dlgPie button.prim'); pg.wait_for_selector('#dlg.ancho .cp', timeout=60000); pg.click('#dlgPie button >> nth=1'); pg.wait_for_timeout(400); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(300)
    assert V(PEND, '05') == 7 and V(HOR, '05') == antes
    # usar la de la app: pregunta y reemplaza; deshacer lo devuelve
    abrir(); pg.check('[name=uvM][value=comparar]'); pg.click('#dlgPie button.prim'); pg.wait_for_selector('#dlg.ancho .cp', timeout=60000); pg.click('#dlgPie button >> nth=2'); pg.wait_for_timeout(300)
    assert 'Ya tienes turnos' in pg.locator('#dlg').inner_text(); pg.click('#dlgPie button >> nth=1'); pg.wait_for_function("()=>/Así quedó el día/.test(document.querySelector('#dlg').textContent)"); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(300)
    r = V(REV, '05'); assert V(PEND, '05') == 0 and not r['mal'] and not set(V(HOR, '05')) & set(antes); pg.click('#bDeshacer'); pg.wait_for_timeout(300); assert V(HOR, '05') == antes
    # quien tenía turno lo conserva si la app usa ese horario; a los demás se les avisa, y deshacer los devuelve
    V("()=>{const fs=__APP.rec.dias['05'].filas.filter(f=>f.horario&&!f.fijo&&!f.marca);__APP.reglas.personas={CLO:fs.map((f,i)=>({id:'p'+i,nombre:'P'+i,tipos:['TODO'],cedula:''+i}))};__APP.rec.prog={celdas:{}};fs.forEach((f,i)=>__APP.rec.prog.celdas['p'+i]={'2026-11-05':{fila:f.id}})}")
    prog = V("()=>JSON.stringify(__APP.rec.prog.celdas)"); abrir(); pg.check('[name=uvM][value=app]'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(300)
    assert '22 tienen persona' in pg.locator('#dlg').inner_text(); pg.click('#dlgPie button >> nth=1'); pg.wait_for_function("()=>/Así quedó el día/.test(document.querySelector('#dlg').textContent)", timeout=60000)
    assert '22 personas de la Programación quedaron sin turno' in pg.locator('#dlg').inner_text(); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(300); pg.click('#bDeshacer'); pg.wait_for_timeout(400)
    assert V("()=>JSON.stringify(__APP.rec.prog.celdas)") == prog and V(HOR, '05') == antes; V("()=>{__APP.rec.prog=null;__APP.reglas.personas={}}"); dia('06'); dia('05')
    # dejar los míos y completar: siguen todos y se agregan los que faltan
    abrir(); pg.check('[name=uvM][value=app]'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim'); pg.wait_for_function("()=>/Así quedó el día/.test(document.querySelector('#dlg').textContent)", timeout=60000); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(300)
    h = V(HOR, '05'); r = V(REV, '05'); print('completar:', len(antes), '→', len(h)); assert set(antes) < set(h) and V(PEND, '05') == 0 and not r['mal']
    # 4. con percnota, terna y carga
    dia('REG'); 
    for q in ('#bAddPerc', '#bAddCarga', '#bAddTerna'): pg.click(q); pg.wait_for_timeout(200)
    nf = pg.locator('#tFijos tr[data-f]').count(); fx = lambda i, k: f'#tFijos tr[data-f="{i}"] [data-k="{k}"]'
    for i, a, z in ((nf - 3, '22:00', '06:00'), (nf - 2, '06:00', '14:00'), (nf - 1, '08:00', '16:00')):
        for k, x in (('inicio', a), ('fin', z)): pg.fill(fx(i, k), x); pg.dispatch_event(fx(i, k), 'change'); pg.wait_for_timeout(150)
    print(V("()=>__APP.reglas.fijos.__GENERAL__.map(f=>[f.tipo,f.cubre,f.inicio,f.fin])"))
    FIJ = "d=>__acciones.diaDe(d).filas.filter(f=>f.fijo).map(f=>[f.fijo.tipo,f.marca,f.horario,(f.asig||[]).length])"
    for d in ('09', '10', '12', '14'):
        dia(d); plan(d); h0, f0 = V(HOR, d), V(FIJ, d); assert {x[0] for x in f0} == {'PERC', 'CARGA', 'TERNA'}
        x = V("async d=>__acciones.ubicarEnMisTurnos(d)", d); f1 = V(FIJ, d); r = V(REV, d); print(d, x['puestas'], 'de', x['total'], x['fijos'], f1, r)
        assert not r['mal'], r; assert V(HOR, d) == h0 and [y[:3] for y in f0] == [y[:3] for y in f1]
        assert all(y[3] == 0 for y in f1 if y[0] == 'CARGA') and len(x['sin']) == x['total'] - x['puestas']
        # y la de la app tampoco alarga la carga
        V("async d=>{__acciones.cambio(d,dd=>dd.filas.forEach(f=>{f.asig=[];if(!f.fijo)f.horario=''}));await __acciones.ubicarVuelosDia(d,8)}", d); r = V(REV, d); assert not r['mal'] and V(PEND, d) == 0 and [y[:3] for y in V(FIJ, d)] == [y[:3] for y in f0]
    # 5. lo puesto a mano no se mueve y una fila con texto no recibe vuelos encima
    d = '16'; dia(d); plan(d); V("d=>__acciones.cambio(d,dd=>{const p=__acciones.val(d).pendientes.find(x=>x.ini>40&&x.fin<60);const f=dd.filas.filter(f=>f.horario==='09:00 A 17:00');f[0].asig=[{fid:p.fid,k:p.k}];f[1].texto={40:'CURSO'};window.__m=[p.fid,p.k,f[0].id,f[1].id]})", d)
    V("async d=>__acciones.ubicarEnMisTurnos(d)", d); r = V("""d=>{const F=__acciones.diaDe(d).filas,v=__acciones.val(d);return [F.find(f=>f.id===__m[2]).asig[0].fid===__m[0],F.find(f=>f.id===__m[3]).asig.every(a=>{const p=v.piezas[a.fid].find(x=>x.k===a.k);return p.ini>40||p.fin<40})]}""", d); assert r == [True, True] and not V(REV, d)['mal']
    # 6. todo el mes en mis turnos: los días sin turnos no se tocan
    dia('05'); vac = V("()=>Object.keys(__APP.rec.dias).filter(d=>!__acciones.diaDe(d).filas.some(f=>f.horario&&!f.fijo)).length"); abrir(); pg.check('[name=uvA][value=mes]'); assert pg.is_disabled('[name=uvM][value=comparar]'); pg.check('[name=uvM][value=mios]'); pg.click('#dlgPie button.prim')
    pg.wait_for_function("()=>[...document.querySelectorAll('.toast')].some(t=>/quedaron en tus turnos/.test(t.textContent))", timeout=60000); assert V("()=>Object.keys(__APP.rec.dias).filter(d=>!__acciones.diaDe(d).filas.some(f=>f.horario&&!f.fijo)).length") == vac
    print('errores', err); assert not err
    b.close()
print('ok')
