# Armar el día y El mes (capítulo 48): usan las mismas celdas y las mismas reglas que la tabla, y todo sigue conectado con el sorteo.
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
ELEGIR = """()=>{const P=__prog.validarProg().pendientes['2026-11-05'];for(const f of P){__APP.dzFila=f.id;if(__prog.datosArmarDia('05').pueden.length>2)break}__acciones.render();return __APP.dzFila}"""
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1366, 'height': 768}, accept_downloads=True); pg = ctx.new_page(); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400); V("()=>{indexedDB.deleteDatabase('validador-sorteos');localStorage.removeItem('sl_vistaProg')}"); pg.reload(); pg.wait_for_timeout(700)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    # 0. sin personas y sin turnos en el sorteo no se rompe
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(300); assert pg.locator('.dz-barra').count() == 1 and 'sin turnos' in pg.inner_text('.dz-tit'); pg.click('[data-pvista="mes"]'); pg.click('[data-pvista="dia"]')
    V(LLENAR, dias); V("(l)=>{__APP.reglas.personas={CLO:l};__APP.dzDia=null;__APP.dia='05';__acciones.render()}", gente)
    # 1. desde el día 5 del sorteo, la Programación abre en Armar el día 5
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(300); assert pg.inner_text('.dz-tit').startswith('Jueves 5: faltan') and 'Horas del mes' in pg.inner_text('.dz-th'); assert 'Armar el día' in pg.inner_text('.barra')
    npend = lambda d='05': V("d=>__prog.validarProg().pendientes['2026-11-'+d].length", d)
    # 2. lo que dice de cada persona es lo que pasa
    V("()=>{for(const [p,d,t] of [['p1','04','15:00 A 23:30'],['p2','06','00:00 A 07:00'],['p5','05','D'],['p9','05','VACACIONES'],['p10','05','08:00 A 12:00']])__prog.ponerCelda(p,'2026-11-'+d,{t});for(let d=2;d<=8;d++)if(d!==5)__prog.ponerCelda('p11','2026-11-0'+d,{t:'06:00 A 13:30'});for(let d=26;d<=31;d++)__prog.ponerCelda('p12','2026-10-'+d,{t:'06:00 A 12:00'})}")
    for d in ('01', '05', '08', '30'):
        r = V(COHERENTE, d); print(d, r); assert r[2] == 0 and sum(r[0]) > 60, r
    V("()=>{__prog.ubicarPersonas()}"); V("()=>{for(let i=0;i<45;i+=3)__prog.ponerCelda('p'+i,'2026-11-05',null)}")
    for d in ('05', '15', '22'):
        r = V(COHERENTE, d); print('lleno', d, r); assert r[2] == 0, r
    # 3. Asignar: queda en la programación, en el sorteo, en su Resumen, en la tabla y en el Excel; Deshacer lo revierte
    V(ELEGIR); pg.wait_for_timeout(200); n0 = npend(); f0 = V("()=>__prog.datosArmarDia('05').fila.id"); h0 = V("()=>__prog.datosArmarDia('05').fila.horario")
    sin0 = V("()=>__acciones.datosResumen('05').rojo.filter(x=>/sin persona/.test(x.t)).length"); assert n0 > 2 and sin0 == 1
    pid = pg.locator('[data-zasig]').first.get_attribute('data-zasig'); nom = 'PERSONA ' + pid[1:].zfill(2); pg.locator('[data-zasig]').first.click(); pg.wait_for_timeout(300)
    assert V("p=>__prog.celda(p,'2026-11-05')", pid)['fila'] == f0 and npend() == n0 - 1; assert f'faltan {n0-1}' in pg.inner_text('.dz-tit') or n0 == 2
    pg.click('#bZSorteo'); pg.wait_for_timeout(500); assert V("()=>__APP.dia") == '05'; r = V("f=>{const i=__APP.rec.dias['05'].filas.findIndex(x=>x.id===f);return document.querySelector(`#tablero .fila[data-r=\"${i}\"]`).innerText}", f0); assert nom in r.upper(), r
    x = V("async()=>{const u=new Uint8Array(await __acciones.libroSorteo(['05'],true));let s='';for(let i=0;i<u.length;i+=30000)s+=String.fromCharCode(...u.subarray(i,i+30000));return btoa(s)}"); wb = openpyxl.load_workbook(io.BytesIO(base64.b64decode(x))); assert any(nom in str(c).upper() for ws in wb for f in ws.iter_rows(values_only=True) for c in f if c)
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(300); pg.click('[data-pvista="plantilla"]'); pg.wait_for_timeout(300); assert pg.locator(f'td[data-p="{pid}"][data-iso="2026-11-05"]').inner_text().strip() != ''
    rojas = pg.locator('#bIrRojo').inner_text().split()[0] if pg.locator('#bIrRojo').count() else '0'; tpend = pg.locator('#bIrPend').inner_text().split()[0]
    pg.click('[data-pvista="mes"]'); pg.wait_for_timeout(300); R = V("()=>{const r=__prog.resumenProg(__APP.rec.vuelos?Object.keys(__APP.rec.vuelos).sort():[]);return [r.nR,r.nF]}"); print('mes', R, 'tabla', rojas, tpend); assert [str(x) for x in R] == [rojas, tpend]
    assert f'{R[0]} cosa' in pg.inner_text('#bResProg') if R[0] else True; assert sum(int(t.split('\n')[-1]) for t in pg.locator('.dz-mes thead [data-zmes]').all_inner_texts() if t.split('\n')[-1].isdigit()) == R[1]
    # 4. del mes al día, con la persona señalada; y la vista se recuerda
    pg.locator('.dz-mes tbody tr', has_text=nom).locator('td').nth(4).click(); pg.wait_for_timeout(300); assert pg.inner_text('.dz-tit').startswith('Jueves 5') and nom in pg.locator('[data-zp]').first.inner_text()
    assert V("()=>localStorage.getItem('sl_vistaProg')") == 'mes'; pg.click('[data-pvista="dia"]') if V("()=>__APP.progVista") != 'dia' else None
    # 5. arrastrar
    V(ELEGIR); pg.wait_for_timeout(200)
    def arr(a, z, foto=None):
        A = pg.locator(a).first.bounding_box(); pg.mouse.move(A['x'] + 25, A['y'] + 12); pg.mouse.down(); pg.mouse.move(A['x'] + 45, A['y'] + 22, steps=4); pg.wait_for_timeout(120)
        pg.locator(z).first.scroll_into_view_if_needed(); Z = pg.locator(z).first.bounding_box(); pg.mouse.move(Z['x'] + Z['width'] * .4, Z['y'] + min(18, Z['height'] / 2), steps=8); pg.wait_for_timeout(80)
        if foto: pg.screenshot(path=os.path.join(SAL, foto))
        pg.mouse.up(); pg.wait_for_timeout(350); assert pg.locator('.fant-p').count() == 0
    cel = lambda q, d='05': V("([q,d])=>__prog.celda(q,'2026-11-'+d)||{}", [q, d])
    f1 = V("()=>__prog.datosArmarDia('05').fila.id"); q = pg.locator('.dz-p.puede').nth(1).get_attribute('data-zp'); n1 = npend()
    arr(f'[data-zf="{f1}"]', f'[data-zp="{q}"]', 'armar_arrastre.png'); assert cel(q)['fila'] == f1 and npend() == n1 - 1 and not cel(q).get('auto')
    # de una persona a otra libre, y a una ocupada (se intercambian)
    V("q=>{__APP.dzFoco=q;__acciones.render()}", q); pg.wait_for_timeout(100); lib = V("q=>{const D=__prog.datosArmarDia('05');return D.gente.find(g=>g.inf.tipo==='vacio'&&g.p.id!==q).p.id}", q)
    arr(f'[data-zp="{q}"] .dz-t', f'[data-zp="{lib}"]'); assert cel(lib)['fila'] == f1 and not cel(q).get('fila') and npend() == n1 - 1
    ocu = V("q=>{const D=__prog.datosArmarDia('05');return D.gente.find(g=>g.inf.tipo==='turno'&&g.p.id!==q).p.id}", lib); fo = cel(ocu)['fila']; V("q=>{__APP.dzFoco=q;__acciones.render()}", lib); arr(f'[data-zp="{lib}"] .dz-t', f'[data-zp="{ocu}"]'); assert cel(ocu)['fila'] == f1 and cel(lib)['fila'] == fo
    # sobre alguien que no debería: lo deja, con la marca roja y en el Resumen
    V("()=>{__APP.dzFila=null;__acciones.render()}"); f2 = V("()=>__prog.datosArmarDia('05').fila.id"); no = V("()=>(__prog.datosArmarDia('05').gente.find(g=>g.nivel===2&&g.inf.tipo==='vacio')||{p:{}}).p.id"); assert no
    r0 = V("()=>__prog.resumenProg(['05']).nR"); arr(f'[data-zf="{f2}"]', f'[data-zp="{no}"]'); assert cel(no)['fila'] == f2; r1 = V("()=>__prog.resumenProg(['05']).nR"); print('por corregir', r0, r1)
    pg.click('#bResProg'); pg.wait_for_timeout(200); assert pg.locator('.dz-res').count() == 1; pg.screenshot(path=os.path.join(SAL, 'armar_resumen.png')); pg.click('#bResProg')
    # de vuelta a la lista; lo escrito a mano no se arrastra ni se borra
    V("q=>{__APP.dzFoco=q;__acciones.render()}", no); n2 = npend(); arr(f'[data-zp="{no}"] .dz-t', '#dzLista'); assert not cel(no).get('fila') and npend() == n2 + 1
    pg.click('#bDeshacer') if pg.locator('#bDeshacer').count() else V("()=>__acciones.deshacer()"); pg.wait_for_timeout(300); assert cel(no).get('fila') == f2 and V("()=>__APP.dia+__APP.progVista") == 'PROGdia'
    V("()=>{__APP.dzFoco='p10';__acciones.render()}"); arr('[data-zp="p10"] .dz-t', '#dzLista'); assert cel('p10') == {'t': '08:00 A 12:00'}
    # 6. el menú de la persona: descanso, escribir, nota y borrar solo en programación
    menu = lambda q, k: (V("()=>document.querySelectorAll('.menu-p').forEach(x=>x.remove())"), V("q=>{__APP.dzFoco=q;__acciones.render()}", q), pg.click(f'[data-zp="{q}"] .dz-h', position={'x': 5, 'y': 34}), pg.wait_for_timeout(150), pg.click(f'.menu-p [data-m="{k}"]'), pg.wait_for_timeout(250))
    menu('p9', 'D'); assert cel('p9')['t'] == 'D'; menu('p9', 'escribir'); pg.fill('#txtP', '09:00 A 13:00'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(200); assert cel('p9')['t'] == '09:00 A 13:00'; assert '✎' in pg.locator('[data-zp="p9"] .dz-t').inner_text()
    menu('p9', 'nota'); pg.fill('#txtNota', 'llega tarde'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(200); assert cel('p9')['nota'] == 'llega tarde' and cel('p9')['t'] == '09:00 A 13:00'
    n3 = npend(); menu(lib, 'soloProg'); assert not cel(lib).get('fila') and npend() == n3 and V("f=>!!__APP.rec.prog.quitados['2026-11-05|'+f]", fo)
    # 7. cambios en el sorteo: horario nuevo, turno nuevo y turno borrado
    V("f=>__acciones.cambio('05',d=>{const x=__APP.rec.dias['05'].filas.find(x=>x.id===f);x.horario='05:15 A 12:45'})", f1); V("q=>{__APP.dia='PROG';__APP.dzFoco=q;__acciones.render()}", ocu); assert '05:15' in pg.locator(f'[data-zp="{ocu}"] .dz-t').inner_text()
    n4 = npend(); V("()=>__acciones.cambio('05',()=>{const x=__APP.rec.dias['05'].filas.find(x=>!x.horario&&!x.fijo);x.horario='22:00 A 06:00';window.__nuevo=x.id})"); V("()=>{__APP.dia='PROG';__acciones.render()}"); assert npend() == n4 + 1; nv = V("()=>__nuevo"); assert '22:00' in pg.locator(f'[data-zf="{nv}"]').inner_text()
    V("f=>{__APP.dzFila=f;__acciones.render()}", nv); w = V("()=>{const h=document.querySelector('.dz-p .dz-hueco'),c=h.parentElement.getBoundingClientRect(),r=h.getBoundingClientRect();return [r.left-c.left,r.right-c.right,c.width]}"); assert abs(w[0] / w[2] - 22 / 24) < .01 and abs(w[1]) < 2, w
    V("()=>__acciones.cambio('05',()=>{__APP.rec.dias['05'].filas.find(x=>x.id===__nuevo).horario=''})"); V("f=>__acciones.cambio('05',()=>{const D=__APP.rec.dias['05'];D.filas=D.filas.filter(x=>x.id!==f)})", f1); V("()=>{__APP.dia='PROG';__acciones.render()}"); assert 'ya no está en el sorteo' in V("()=>__prog.resumenProg(['05']).rojo.map(x=>x.t).join()")
    # 8. la segunda ventana: el mes se actualiza solo y un clic allá abre el día aquí
    with ctx.expect_page() as w: pg.click('#bMesVent')
    w = w.value; w.wait_for_timeout(2500); assert w.locator('.dz-mes').count() == 1; antes = w.inner_text('.dz-mes thead'); pg.bring_to_front(); V("()=>{for(const p of __APP.rec.dias?__prog.personas():[])delete __APP.rec.prog.celdas[p.id]}"); V(ELEGIR); w.wait_for_timeout(300); antes = w.inner_text('.dz-mes thead'); pg.locator('[data-zasig]').first.click(); pg.wait_for_timeout(800); w.wait_for_timeout(300)
    vis = w.evaluate("()=>document.hidden"); w.bring_to_front(); w.wait_for_timeout(400); assert w.inner_text('.dz-mes thead') != antes, vis; w.locator('.dz-mes thead [data-zmes="12"]').click(); pg.wait_for_timeout(400); assert pg.inner_text('.dz-tit').startswith('Jueves 12') and w.locator('.dz-mes').count() == 1; w.close()
    # 9. si la base revisa semana por semana; proyección congelada: se ve pero no se cambia
    V("()=>{__APP.reglas.aud={CLO:{modo:1,limites:{porSemana:true}}};__acciones.render()}"); assert 'Horas de la semana' in pg.inner_text('.dz-th'); r = V(COHERENTE, '12'); print('por semana', r); assert r[2] == 0
    V("()=>{__APP.reglas.aud={};__APP.rec.congelada={fecha:Date.now()};__acciones.render()}"); c0 = V("()=>JSON.stringify(__APP.rec.prog.celdas)"); print('congelada', pg.locator('.dz-barra').count())
    if pg.locator('[data-zasig]').count(): assert pg.locator('[data-zasig]').first.is_disabled(); arr('[data-zf]', '.dz-p.puede')
    assert V("()=>JSON.stringify(__APP.rec.prog.celdas)") == c0; V("()=>{delete __APP.rec.congelada;__acciones.render()}")
    # 10. las otras pestañas y capas siguen
    for v in ('cobertura', 'restricciones', 'plantilla', 'mes', 'dia'): pg.click(f'[data-pvista="{v}"]'); pg.wait_for_timeout(150)
    for c in ('oper', 'comp', 'proy'): pg.click(f'[data-capa="{c}"]'); pg.wait_for_timeout(250)
    assert pg.locator('.dz-barra').count() == 1; print('errores', err); assert not err; b.close()
print('ok')
