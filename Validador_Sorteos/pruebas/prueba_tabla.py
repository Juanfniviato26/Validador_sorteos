# La plantilla de la Programación (capítulos 14 y 48): quién puede con cada turno, asignar, arrastrar, días a la vista, y todo conectado con el sorteo.
import os, io, base64
from playwright.sync_api import sync_playwright
import openpyxl
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
LLENAR = open(os.path.join(AQUI, 'prep_oct.py')).read().split('LLENAR = """')[1].split('"""')[0]
dias = [f'{d:02d}' for d in range(1, 31)]
gente = [{'id': f'p{i}', 'nombre': f'PERSONA {i:02d}', 'cedula': str(100 + i), 'tipos': ['PART TIME'] if i % 9 == 4 else ['CARGA'] if i % 11 == 6 else ['PERCNOTA'] if i % 13 == 7 else ['TODO'],
          'cursos': [] if i % 5 == 3 else ['CM', 'JA', 'P5', 'LA', 'W2F'] if i % 2 else ['CM', 'JA']} for i in range(45)]
# de cada turno sin persona y cada persona libre: lo que dice Armar el día debe ser lo que pasa al ponerlo (en cualquier día del mes)
COHERENTE = """d=>{const P=__prog,iso='2026-11-'+d,mal=[],n=[0,0,0];const clave=()=>JSON.stringify(__APP.rec.prog.celdas);
 const rojos=(V,p)=>V.cols.filter(i=>i>=iso).flatMap(i=>V.celdas[p+'|'+i].al.filter(a=>a[0]==='rojo').map(a=>i));
 const V0=P.validarProg();for(const f of V0.pendientes[iso].slice(0,3)){__APP.dzFila=f.id;const antes=clave(),D=P.datosArmarDia(d);
  if(clave()!==antes)return ['cambió los datos'];
  for(const g of D.gente){if(g.nivel>2||g.inf.tipo!=='vacio')continue;n[g.nivel]++;const a=rojos(V0,g.p.id).length;const c=P.celda(g.p.id,iso);P.ponerCelda(g.p.id,iso,{fila:f.id});const V1=P.validarProg(),l=rojos(V1,g.p.id),b=l.length,
     am=V1.celdas[g.p.id+'|'+iso].al.length;P.ponerCelda(g.p.id,iso,c);
     if(g.nivel===0&&(b>a||am))mal.push([g.p.nombre,f.horario,'decía que puede']);if(g.nivel===1&&(b>a||!am&&g.texto!=='Ya pasa el promedio del mes'))mal.push([g.p.nombre,f.horario,'decía advertencia',a,b,am]);if(g.nivel===2&&b<=a)mal.push([g.p.nombre,f.horario,'decía que no',g.texto,a,b])}}
 __APP.dzFila=null;return [n,mal.slice(0,5),mal.length]}"""
ELEGIR = """()=>{const P=__prog.validarProg().pendientes['2026-11-05'];for(const f of P){__APP.dzFila=f.id;if(__prog.datosArmarDia('05').pueden.filter(g=>g.nivel<1).length>2)break}__APP.dzDia='05';__acciones.render();return __APP.dzFila}"""
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1366, 'height': 768}, accept_downloads=True); pg = ctx.new_page(); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400); V("()=>{indexedDB.deleteDatabase('validador-sorteos');localStorage.removeItem('sl_tabla')}"); pg.reload(); pg.wait_for_timeout(700)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    guia = lambda: pg.inner_text('#guiaT'); C = lambda q, d='05': f'td.pc[data-p="{q}"][data-iso="2026-11-{d}"]'
    # 0. sin personas y sin turnos en el sorteo no se rompe
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(300); assert pg.locator('#gridP').count() == 1 and 'Sin personas' in pg.inner_text('#bandeja')
    V(LLENAR, dias); V("()=>__acciones.render()"); assert 'Primero agrega las personas' in pg.inner_text('#main') and pg.locator('#bUbicar').is_disabled(); V("(l)=>{__APP.reglas.personas={CLO:l};__APP.dia='05';__acciones.render()}", gente)
    # 1. todos y todo el mes; los días a la vista se ajustan a la pantalla y se recuerdan; los cursos van bajo el nombre o en columnas
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(300); assert pg.locator('#gridP tr[data-fp], #gridP tbody:not(.conts) tr').count() == 45 and pg.locator('#gridP thead .pd:not(.previa)').count() == 30 and 'sin persona' in pg.inner_text('#bIrPend')
    alav = lambda: V("()=>{const g=gridP.getBoundingClientRect();return [...gridP.querySelectorAll('thead .pd:not(.previa)')].filter(t=>t.getBoundingClientRect().right<=g.right).length}")
    for k, n in (('7', 7), ('mes', 30), ('15', 15)): pg.click(f'[data-dias="{k}"]'); pg.wait_for_timeout(200); assert alav() == n, (k, alav())
    pg.set_viewport_size({'width': 1840, 'height': 800}); pg.wait_for_timeout(500); assert alav() == 15; pg.set_viewport_size({'width': 1366, 'height': 768}); pg.wait_for_timeout(500); assert alav() == 15
    pg.click('[data-dias="mes"]'); assert V("()=>JSON.parse(localStorage.getItem('sl_tabla')).dias") == 'mes'; pg.click('[data-dias="15"]')
    assert 'CM JA' in pg.locator('#gridP .pnom small').first.inner_text() and pg.locator('#gridP .pcur').count() == 0; pg.check('#cfgGC'); pg.wait_for_timeout(200); assert pg.locator('#gridP td.pcur [data-mastag]').count() == 45; pg.uncheck('#cfgGC'); pg.wait_for_timeout(200)
    npend = lambda d='05': V("d=>__prog.validarProg().pendientes['2026-11-'+d].length", d)
    # 2. lo que dice de cada persona es lo que pasa
    V("()=>{for(const [p,d,t] of [['p1','04','15:00 A 23:30'],['p2','06','00:00 A 07:00'],['p5','05','D'],['p9','05','VACACIONES'],['p10','05','08:00 A 12:00']])__prog.ponerCelda(p,'2026-11-'+d,{t});for(let d=2;d<=8;d++)if(d!==5)__prog.ponerCelda('p11','2026-11-0'+d,{t:'06:00 A 13:30'});for(let d=26;d<=31;d++)__prog.ponerCelda('p12','2026-10-'+d,{t:'06:00 A 12:00'})}")
    for d in ('01', '05', '08', '30'):
        r = V(COHERENTE, d); print(d, r); assert r[2] == 0 and sum(r[0]) > 60, r
    V("()=>{__prog.ubicarPersonas()}"); V("()=>{for(let i=0;i<45;i+=3)__prog.ponerCelda('p'+i,'2026-11-05',null)}")
    for d in ('05', '15', '22'):
        r = V(COHERENTE, d); print('lleno', d, r); assert r[2] == 0, r
    # 3. señalar un turno: dice sus vuelos y marca en su columna a los mismos que dice la revisión; un clic en verde asigna
    f0 = V(ELEGIR); pg.wait_for_timeout(200); n0 = npend(); g = guia(); print(g.replace('\n', ' | ')); cods = V("f=>{const D=__APP.rec.dias['05'].filas.find(x=>x.id===f);return D.asig.map(a=>__APP.rec.vuelos['05'].find(v=>v.id===a.fid).codigo)}", f0); assert cods and all(c in g for c in cods)
    pueden = set(V("()=>__prog.datosArmarDia('05').pueden.map(g=>g.p.id)")); verdes = {x.get_attribute('data-p') for x in pg.locator('#gridP td.puede').all()}; assert pueden == verdes and f'Pueden {len(verdes)}:' in g; assert pg.locator('[data-zasig]').count() == min(3, len(verdes))
    y0 = pg.locator('#guiaT').bounding_box()['height']; sin0 = V("()=>__acciones.datosResumen('05').rojo.filter(x=>/sin persona/.test(x.t)).length"); assert n0 > 2 and sin0 == 1
    pid = pg.locator('#gridP td.puede.n0').first.get_attribute('data-p'); nom = 'PERSONA ' + pid[1:].zfill(2); pg.locator('#gridP td.puede.n0').first.click(); pg.wait_for_timeout(300); cel = lambda q, d='05': V("([q,d])=>__prog.celda(q,'2026-11-'+d)||{}", [q, d])
    assert cel(pid)['fila'] == f0 and npend() == n0 - 1 and not cel(pid).get('auto'); assert V("()=>{const p=__prog.validarProg().pendientes['2026-11-05'];return p.some(f=>f.id===__APP.dzFila)}")  # sigue con el siguiente del día
    # queda en el sorteo, en el Excel, en la tabla
    pg.click('#bZSorteo'); pg.wait_for_timeout(500); assert V("()=>__APP.dia") == '05'; r = V("f=>{const i=__APP.rec.dias['05'].filas.findIndex(x=>x.id===f);return document.querySelector(`#tablero .fila[data-r=\"${i}\"]`).innerText}", f0); assert nom in r.upper(), r
    x = V("async()=>{const u=new Uint8Array(await __acciones.libroSorteo(['05'],true));let s='';for(let i=0;i<u.length;i+=30000)s+=String.fromCharCode(...u.subarray(i,i+30000));return btoa(s)}"); wb = openpyxl.load_workbook(io.BytesIO(base64.b64decode(x))); assert any(nom in str(c).upper() for ws in wb for f in ws.iter_rows(values_only=True) for c in f if c)
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(300); pg.click('[data-pvista="plantilla"]'); pg.wait_for_timeout(300); assert pg.locator(f'td.pc[data-p="{pid}"][data-iso="2026-11-05"]').inner_text().strip() != ''
    rojas = pg.locator('#bIrRojo').inner_text().split()[0] if pg.locator('#bIrRojo').count() else '0'; tpend = pg.locator('#bIrPend').inner_text().split()[0]; txt = V("()=>{const o={};document.querySelectorAll('td.pc').forEach(t=>{if(t.dataset.iso.startsWith('2026-11'))o[t.dataset.p+'|'+t.dataset.iso]=t.textContent.trim()!==''});return o}")
    if pg.locator('#bZSoltar').count(): pg.click('#bZSoltar')
    R = V("()=>{const r=__prog.resumenProg(Object.keys(__APP.rec.vuelos).sort());return [r.nR,r.nF]}"); print('resumen', R, 'tabla', rojas, tpend); assert [str(x) for x in R] == [rojas, tpend] and f'Sin persona: {tpend}' in pg.inner_text('#bandeja') and pg.locator('.chip-t').count() == R[1]
    # 4. Escape suelta el turno; las mejores opciones de arriba asignan; Deshacer se queda en la plantilla
    f1 = V(ELEGIR); pg.keyboard.press('Escape'); pg.wait_for_timeout(150); assert V("()=>__APP.dzFila") is None and V("()=>__APP.dia") == 'PROG'; f1 = V(ELEGIR); m = pg.locator('[data-zasig]').first.get_attribute('data-zasig'); pg.locator('[data-zasig]').first.click(); pg.wait_for_timeout(200); assert cel(m)['fila'] == f1
    pg.click('#bDeshacer'); pg.wait_for_timeout(200); assert not cel(m).get('fila') and pg.locator('#gridP').count() == 1
    # 5. arrastrar: de abajo a una persona (mientras se arrastra se ve quién puede), a otra persona, intercambio y de vuelta abajo
    V("()=>{__APP.dzFila=null;__APP.dzDia='';__acciones.render()}")
    def arr(a, z, foto=None):
        V("z=>{const s=document.querySelector('#gridP'),e=document.querySelector(z);if(e&&e.closest('tbody'))s.scrollTop=e.closest('td').offsetTop-150;else if(e)e.scrollIntoView({block:'nearest'})}", a); A = pg.locator(a).first.bounding_box(); pg.mouse.move(A['x'] + 8, A['y'] + 8); pg.mouse.down(); pg.mouse.move(A['x'] + 10, A['y'] + 20, steps=4); pg.wait_for_timeout(200)
        V("z=>{const s=document.querySelector('#gridP'),e=document.querySelector(z);if(e.closest('tbody'))s.scrollTop=e.offsetTop-150}", z); pg.wait_for_timeout(80); Z = pg.locator(z).first.bounding_box(); pg.mouse.move(Z['x'] + Z['width'] * .5, Z['y'] + 12, steps=8); pg.wait_for_timeout(80)
        if foto: pg.screenshot(path=os.path.join(SAL, foto))
        pg.mouse.up(); pg.wait_for_timeout(350); assert pg.locator('.fant-p').count() == 0
    n1 = npend(); arr(f'.chip-t[data-fila="{f1}"]', C(m), 'tabla_arrastre.png'); assert cel(m)['fila'] == f1 and npend() == n1 - 1
    lib = V("q=>{__APP.dzFila=null;const V=__prog.validarProg();return __prog.personas().find(p=>p.id!==q&&V.celdas[p.id+'|2026-11-05'].inf.tipo==='vacio').id}", m); arr(C(m), C(lib)); assert cel(lib)['fila'] == f1 and not cel(m).get('fila') and npend() == n1 - 1
    ocu = V("q=>{const V=__prog.validarProg();return __prog.personas().find(p=>p.id!==q&&p.id!=='p9'&&V.celdas[p.id+'|2026-11-05'].inf.tipo==='turno').id}", lib); fo = cel(ocu)['fila']; arr(C(lib), C(ocu)); assert cel(ocu)['fila'] == f1 and cel(lib)['fila'] == fo
    arr(C(lib), 'td.bj[data-iso="2026-11-05"]'); assert not cel(lib).get('fila') and npend() == n1
    # a otro día no se mueve; donde no debería, queda con borde rojo y en el Resumen
    V("()=>{__APP.dzFila=null;__acciones.render()}"); arr(C(ocu), C(lib, '06')); assert cel(ocu)['fila'] == f1;
    f2, no = V("()=>{for(const f of __prog.validarProg().pendientes['2026-11-05']){__APP.dzFila=f.id;const g=__prog.datosArmarDia('05').gente.find(g=>g.nivel===2&&g.inf.tipo==='vacio');if(g){__APP.dzFila=null;return [f.id,g.p.id]}}}"); arr(f'.chip-t[data-fila="{f2}"]', C(no)); assert cel(no)['fila'] == f2; V("()=>{__APP.dzFila=null;__acciones.render()}"); assert pg.locator(C(no) + '.err').count() == 1
    pg.click('#bResProg'); pg.wait_for_timeout(200); assert pg.locator('.dz-res').count() == 1; pg.screenshot(path=os.path.join(SAL, 'tabla_resumen.png')); pg.locator('[data-zir^="05|"]').first.click(); pg.wait_for_timeout(200); assert V("()=>__APP.progDiaMarcado") == '2026-11-05'
    # 6. el menú de una casilla: vuelos, descanso, escribir, nota y borrar solo en programación
    menu = lambda q, k: (V("()=>{document.querySelectorAll('.menu-p').forEach(x=>x.remove());__APP.dzFila=null;__acciones.render()}"), V("z=>{const s=document.querySelector('#gridP'),e=document.querySelector(z);if(e&&e.closest('tbody'))s.scrollTop=e.closest('td').offsetTop-150;else if(e)e.scrollIntoView({block:'nearest'})}", C(q)), pg.click(C(q)), pg.wait_for_timeout(150), pg.click(f'.menu-p [data-m="{k}"]'), pg.wait_for_timeout(250))
    menu('p9', 'D'); assert cel('p9')['t'] == 'D'; menu('p9', 'escribir'); pg.fill('#txtP', '09:00 A 13:00'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(200); assert cel('p9')['t'] == '09:00 A 13:00' and pg.locator(C('p9') + '.manual').count() == 1
    menu('p9', 'nota'); pg.fill('#notaP', 'llega tarde'); pg.locator('#notaP').blur(); pg.wait_for_timeout(200); assert cel('p9')['nota'] == 'llega tarde' and 'llega tarde' in pg.locator(C('p9')).get_attribute('title')
    n3 = npend(); menu(ocu, 'soloProg'); assert not cel(ocu).get('fila') and npend() == n3 and V("f=>!!__APP.rec.prog.quitados['2026-11-05|'+f]", f1); pg.click('#bDeshacer')
    # 7. cambios en el sorteo: horario nuevo, turno nuevo y turno borrado
    V("f=>__acciones.cambio('05',d=>{const x=__APP.rec.dias['05'].filas.find(x=>x.id===f);x.horario='05:15 A 12:45'})", f1); V("()=>{__APP.dia='PROG';__acciones.render()}"); assert '05:15' in pg.locator(C(ocu)).inner_text()
    n4 = npend(); V("()=>__acciones.cambio('05',()=>{const x=__APP.rec.dias['05'].filas.find(x=>!x.horario&&!x.fijo);x.horario='22:00 A 06:00';window.__nuevo=x.id})"); V("()=>{__APP.dia='PROG';__acciones.render()}"); assert npend() == n4 + 1 and '22:00' in pg.locator(f'.chip-t[data-fila="{V("()=>__nuevo")}"]').text_content()
    V("f=>__acciones.cambio('05',d=>{const D=__APP.rec.dias['05'];D.filas=D.filas.filter(x=>x.id!==f&&x.id!==__nuevo)})", f1); V("()=>{__APP.dia='PROG';__acciones.render()}"); assert 'ya no está en el sorteo' in V("()=>__prog.resumenProg(['05']).rojo.map(x=>x.t).join()")
    # 8. la segunda ventana: es la misma plantilla, se actualiza sola y desde ella también se asigna
    V("()=>{__APP.dzFila=null;__APP.dzDia='';__acciones.render()}")
    V("()=>{__APP.dia='05';__acciones.render()}")
    with ctx.expect_page() as w: V("()=>document.querySelector('#bVentana').click()")
    V("()=>{__APP.dia='PROG';__acciones.render()}")
    w = w.value; w.on('pageerror', lambda e: err.append('v2 ' + str(e))); w.wait_for_timeout(2500); assert w.locator('#gridP').count() == 1; V("()=>{for(const p of __prog.personas())delete __APP.rec.prog.celdas[p.id];__acciones.render()}"); fw = V(ELEGIR); pg.locator('[data-zasig]').first.click(); pg.wait_for_timeout(800); w.bring_to_front(); w.wait_for_timeout(500); tot = lambda q: q.locator('#bandeja .pnom b').inner_text(); assert tot(w) == tot(pg)
    w.locator('.chip-t').first.click(); w.wait_for_timeout(300); w.locator('[data-zasig]').first.click(); w.wait_for_timeout(300); pg.bring_to_front(); pg.wait_for_timeout(600); assert tot(w) == tot(pg); w.close()
    # 9. si la base revisa semana por semana; proyección congelada: se ve (también los vuelos) pero no se cambia
    V("()=>{__APP.reglas.aud={CLO:{modo:1,limites:{porSemana:true}}};__acciones.render()}"); r = V(COHERENTE, '12'); print('por semana', r); assert r[2] == 0
    q = V("()=>Object.keys(__APP.rec.prog.celdas).find(p=>(__APP.rec.prog.celdas[p]['2026-11-05']||{}).fila)"); V("()=>{__APP.reglas.aud={};__APP.rec.congelada={fecha:Date.now()};__acciones.render()}"); c0 = V("()=>JSON.stringify(__APP.rec.prog.celdas)"); V(ELEGIR); assert pg.locator('[data-zasig]').first.is_disabled() and pg.locator('#bUbicar').is_disabled(); pg.locator('#gridP td.puede').first.click(); arr('.chip-t', '#gridP td.puede')
    V("z=>{const s=document.querySelector('#gridP'),e=document.querySelector(z);if(e&&e.closest('tbody'))s.scrollTop=e.closest('td').offsetTop-150;else if(e)e.scrollIntoView({block:'nearest'})}", C(q)); pg.click(C(q)); pg.wait_for_timeout(150); assert pg.locator('.menu-p .vt').count() == 1 and not pg.locator('.menu-p [data-m="D"]').is_visible(); pg.keyboard.press('Escape'); assert V("()=>JSON.stringify(__APP.rec.prog.celdas)") == c0; V("()=>{delete __APP.rec.congelada;__acciones.render()}")
    # 10. las otras pestañas y capas siguen
    for v in ('cobertura', 'restricciones', 'plantilla'): pg.click(f'[data-pvista="{v}"]'); pg.wait_for_timeout(150)
    for c in ('oper', 'comp', 'proy'): pg.click(f'[data-capa="{c}"]'); pg.wait_for_timeout(250)
    assert pg.locator('#gridP').count() == 1; print('errores', err); assert not err; b.close()
print('ok')
