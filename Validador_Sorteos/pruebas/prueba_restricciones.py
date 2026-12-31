# Restricciones por persona: en su ventana, formulario, la asignación automática (óptima y rápida) las respeta, y a mano
# solo avisan en amarillo.
import os, time
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
LLENAR = open(os.path.join(AQUI, 'prep_oct.py')).read().split('LLENAR = """')[1].split('"""')[0]
CHEQUEO = """()=>{const V=__prog.validarProg();const out=[];for(const p of V.ps)for(const iso of V.cols){const c=__prog.celda(p.id,iso);const x=V.celdas[p.id+'|'+iso];
   if(c&&c.auto&&x.inf.t&&__prog.violaRestr(p,iso,x.inf.t,{}).length)out.push([p.nombre,iso,x.inf.texto]);}return out}"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1500, 'height': 950})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(700)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    V(LLENAR, [f"{d:02d}" for d in range(1, 31)]); pg.wait_for_timeout(400)
    ps = [{'id': f'p{i}', 'nombre': f'PERSONA {i:02d}', 'tipos': ['TODO'], 'cursos': []} for i in range(45)]
    V("(l)=>{__APP.reglas.personas={CLO:l};}", ps)
    # 1. formulario: PERSONA 00 solo entra desde las 12:00, todo el mes
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(500)
    def cerrar():
        if pg.locator('#dlg[open]').count(): pg.click('#dlgPie button >> nth=0'); pg.wait_for_timeout(200)
    def persona(i): cerrar(); pg.click(f'td[data-editp="p{i}"]', position={'x': 60, 'y': 8}); pg.wait_for_timeout(250)
    def agregar(i): persona(i); pg.click('[data-addr]'); pg.wait_for_timeout(300)
    agregar(0)
    pg.select_option('#rTipo', 'entraDesde'); pg.fill('#rA', '12:00'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    # PERSONA 01: no entrar de madrugada 01:00–04:30 · PERSONA 02: no salir a las 22:00 o más · PERSONA 03: libre los domingos
    agregar(1); pg.select_option('#rTipo', 'noEntraEntre'); pg.wait_for_timeout(100)
    pg.fill('#rA', '01:00'); pg.fill('#rB', '04:30'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    agregar(2); pg.select_option('#rTipo', 'noSaleDesde'); pg.wait_for_timeout(100)
    pg.fill('#rA', '22:00'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    agregar(3); pg.select_option('#rTipo', 'noTrabaja'); pg.wait_for_timeout(100)
    pg.check('[name="rModo"][value="semana"]'); pg.check('[data-rdia="0"]'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    agregar(4); pg.select_option('#rTipo', 'otra'); pg.wait_for_timeout(100)
    pg.fill('#rTexto', 'no ponerlo con PERSONA 05'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    rs = V("()=>__prog.restriccionesTodas().map(r=>[r.pid,r.tipo,r.a,r.b,r.cuando.modo,r.cuando.dias])")
    assert pg.locator('#restrP .restr-f').count() == 1      # al guardar vuelve a la ventana de la persona
    cerrar(); chips = [x for x in pg.locator('.gc-p').all_inner_texts() if 'restric' in x]; assert len(chips) == 5
    # lo que se cambió de la persona antes de agregar la restricción no se pierde, y Cancelar vuelve sin agregar
    persona(8); pg.fill('#dlgCuerpo [data-k="obs"]', 'NOTA'); pg.click('[data-addr]'); pg.wait_for_timeout(200); pg.click('#dlgPie button >> nth=0'); pg.wait_for_timeout(300); assert V("()=>__prog.personas()[8].obs") == 'NOTA' and pg.input_value('#dlgCuerpo [data-k="obs"]') == 'NOTA' and pg.locator('#restrP .restr-f').count() == 0; cerrar()
    # editar una que ya existe
    persona(0); pg.click('[data-editr]'); pg.wait_for_timeout(200); assert pg.input_value('#rA') == '12:00'; pg.click('#dlgPie button.prim'); pg.wait_for_timeout(300); cerrar(); pg.wait_for_timeout(100)
    print('1 restricciones:', rs); print('  en pantalla:', chips)
    assert rs[0][:3] == ['p0', 'entraDesde', 720] and rs[1][1:4] == ['noEntraEntre', 60, 270] and rs[2][1:3] == ['noSaleDesde', 1320] and rs[3][4:] == ['semana', [0]]
    pg.screenshot(path=os.path.join(SAL, 'restricciones.png'))
    # 2. asignación óptima
    pg.click('[data-pvista="plantilla"]'); pg.wait_for_timeout(500)
    pg.click('#bUbicar'); pg.wait_for_timeout(300); pg.select_option('#optSeg', '60'); pg.click('#dlgPie button.prim')
    pg.wait_for_function("()=>[...document.querySelectorAll('.toast')].some(x=>/lo mejor posible|opción rápida|No se pudo/.test(x.textContent))", timeout=200000)
    malas = V(CHEQUEO); print('2 óptimo: turnos automáticos que rompen restricciones:', malas)
    asig = V("()=>{const V=__prog.validarProg();return ['p0','p1','p2'].map(id=>V.cols.filter(iso=>{const c=__prog.celda(id,iso);return c&&c.auto&&V.celdas[id+'|'+iso].inf.t}).length)}")
    dom3 = V("()=>__prog.columnasProg().filter(iso=>iso>='2026-11-01'&&new Date(iso+'T00:00:00Z').getUTCDay()===0).map(iso=>__prog.infoCelda('p3',iso).trabaja)")
    print('  turnos puestos a p0, p1, p2:', asig, '| p3 los domingos trabaja:', dom3)
    assert not malas and not any(dom3)
    # 3. asignación rápida
    V("()=>__prog.ubicarPersonas()"); malas = V(CHEQUEO); print('3 rápida: rompen restricciones:', malas); assert not malas
    # 4. a mano: aviso amarillo, no rojo
    V("()=>__prog.ponerCelda('p2','2026-11-04',{t:'14:00 A 22:00'})")
    al = V("()=>__prog.validarProg().celdas['p2|2026-11-04'].al"); print('4 a mano:', al)
    assert any(a[0] == 'amarillo' and 'Restricción' in a[1] for a in al) and not any(a[0] == 'rojo' and 'Restricción' in a[1] for a in al)
    pg.click('[data-pvista="disponibles"]'); pg.wait_for_timeout(400)
    print('  aviso en la pestaña:', pg.locator('.rojo-t').inner_text()); assert pg.locator('.rojo-t').count() == 1
    # 4b. más de 4 turnos seguidos de 12 h: rojo en el 5.º, y caso en Cobertura
    V("()=>{for(let d=10;d<=15;d++)__prog.ponerCelda('p6','2026-11-'+d,{t:'06:00 A 18:00'});}")
    r12 = V("()=>{const V=__prog.validarProg();return [10,11,12,13,14,15].map(d=>V.celdas['p6|2026-11-'+d].al.filter(a=>a[0]==='rojo'&&/seguido/.test(a[1])).map(a=>a[1]))}")
    caso = V("()=>__prog.validarProg().casos.filter(c=>c.tipo==='largos').map(c=>[c.p.id,c.desde,c.iso,c.dias])")
    print('4b 12 h seguidos:', r12, caso)
    assert not any(r12[:4]) and r12[4] and r12[5] and caso == [['p6', '2026-11-10', '2026-11-15', 6]]
    # la asignación automática no arma más de 4 seguidos: con turnos de 12 h en el sorteo de varios días
    V("()=>{for(const d of ['16','17','18','19','20','21'])__acciones.cambio(d,dd=>{dd.filas.filter(f=>!f.fijo&&!f.marca).slice(0,3).forEach(f=>{f.horario='06:00 A 18:00';delete f.horAuto})});}")
    V("()=>__prog.ubicarPersonas()")
    largos = V("""()=>{const V=__prog.validarProg();let mx=0;for(const p of V.ps){let n=0;for(const iso of V.cols){const t=V.celdas[p.id+'|'+iso].inf.t;n=t&&t.dur>=720?n+1:0;if(p.id!=='p6')mx=Math.max(mx,n);}}return mx}""")
    print('  rápida: máximo de turnos de 12 h seguidos:', largos); assert largos <= 4
    r = V("async()=>{const r=await __prog.ubicarOptimo(60);return r&&{metodo:r.metodo,segundos:r.segundos}}")
    largos = V("""()=>{const V=__prog.validarProg();let mx=0;for(const p of V.ps){let n=0;for(const iso of V.cols){const t=V.celdas[p.id+'|'+iso].inf.t;n=t&&t.dur>=720?n+1:0;if(p.id!=='p6')mx=Math.max(mx,n);}}return mx}""")
    print('  óptimo: máximo de turnos de 12 h seguidos:', largos, r); assert largos <= 4
    # 5. quitar
    pg.click('[data-pvista="plantilla"]'); pg.wait_for_timeout(300); persona(4); pg.click('[data-quitar-r]'); pg.wait_for_timeout(300); assert pg.locator('#restrP .restr-f').count() == 0; cerrar(); assert V("()=>__prog.restriccionesTodas().length") == 4
    # 6. colores de las personas
    pg.click('[data-pvista="plantilla"]'); pg.wait_for_timeout(400)
    pg.locator('[data-colorp="p1"]').click(); pg.wait_for_timeout(200)
    pg.locator('.menu-color [data-c="#CDEBC9"]').click(); pg.wait_for_timeout(400)
    st = pg.locator('td.pnom[data-editp="p1"]').get_attribute('style'); print('6 color:', V("()=>__prog.personas()[1].color"), st)
    assert V("()=>__prog.personas()[1].color") == '#CDEBC9' and 'background' in st and pg.locator('#dlg[open]').count() == 0
    import base64, io
    from openpyxl import load_workbook
    b64 = V("async()=>{const buf=await __prog.libroProg();let s='';const u=new Uint8Array(buf);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)}")
    ws = load_workbook(io.BytesIO(base64.b64decode(b64))).worksheets[0]
    fills = [(r[2].value, r[2].fill.fgColor.rgb) for r in ws.iter_rows(min_row=3) if r[2].value == 'PERSONA 01']
    print('  en el Excel:', fills); assert fills and fills[0][1].endswith('CDEBC9')
    print('errores', err); assert not err
    print('Todo bien en restricciones.')
