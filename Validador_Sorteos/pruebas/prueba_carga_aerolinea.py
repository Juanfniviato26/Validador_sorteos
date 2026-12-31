# Carga por aerolínea: cada persona de carga solo recibe turnos de la suya, también de una aerolínea que en la base solo tiene
# carga (Aeromexico en CLO). El grupo y los cursos se marcan tocando el renglón de debajo del nombre o en Editar persona.
import os, base64
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
N = ['PEPITO', 'FULANITO', 'LALITA', 'GENERAL', 'COMODIN', 'VUELOS']
gente = [{'id': f'p{i}', 'nombre': n, 'cedula': str(100 + i), 'tipos': [['CARGA'], ['CARGA'], ['CARGA'], ['CARGA'], ['TODO'], ['AGENTE DE VUELO']][i], 'cursos': ['CM']} for i, n in enumerate(N)]
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 768}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(600); pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V("l=>{__APP.reglas.personas={CLO:l};__APP.dia='REG';__acciones.render()}", gente); pg.wait_for_timeout(300)
    # 1. ficha: tres cargas. Las opciones son las aerolíneas de la base y "Agregar otra…"; Aeromexico no tiene vuelos
    sel = lambda i: f'#tFijos tr[data-f="{i}"] [data-k="cubre"]'; n0 = pg.locator('#tFijos tr[data-f]').count()
    for _ in range(3): pg.click('#bAddCarga'); pg.wait_for_timeout(250)
    ops = pg.locator(sel(n0) + ' option').all_inner_texts(); print(ops); assert {'Todas las aerolíneas', 'COPA', 'LATAM', 'Agregar otra…'} <= set(ops) and 'AEROMEXICO' not in ops
    pg.select_option(sel(n0), 'COPA'); pg.wait_for_timeout(250); pg.select_option(sel(n0 + 1), '+'); pg.wait_for_timeout(200); pg.fill('#aeroNueva', 'aeromexico'); pg.click('#dlgPie .prim'); pg.wait_for_timeout(300); pg.select_option(sel(n0 + 2), 'LATAM'); pg.wait_for_timeout(250)
    assert pg.input_value(sel(n0 + 1)) == 'AEROMEXICO' and pg.input_value(f'#tFijos tr[data-f="{n0+1}"] [data-k="etiqueta"]') == 'CARGA AEROMEXICO' and pg.input_value(f'#tFijos tr[data-f="{n0}"] [data-k="etiqueta"]') == 'CARGA CM'
    assert 'AEROMEXICO' in pg.locator(sel(n0) + ' option').all_inner_texts()
    # cancelar "Agregar otra…" no cambia nada
    pg.select_option(sel(n0), '+'); pg.wait_for_timeout(200); pg.click('#dlgPie button >> nth=0'); pg.wait_for_timeout(300); assert pg.input_value(sel(n0)) == 'COPA'
    if n0: raise SystemExit('se esperaba CLO sin puestos fijos')
    # el turno de Aeromexico está en el sorteo sin pedir vuelos ni salir como pendiente
    f5 = V("()=>__APP.rec.dias['05'].filas.filter(f=>f.fijo).map(f=>[f.id,f.fijo.cubre])"); print(f5); assert sorted(x[1] for x in f5) == ['AEROMEXICO', 'COPA', 'LATAM']
    assert not V("()=>JSON.stringify(__acciones.val('05')).includes('AEROMEXICO')") or V("()=>!__acciones.val('05').pendientes.some(p=>/AEROMEXICO/.test(JSON.stringify(p)))")
    # 2. personas: el renglón de debajo del nombre abre grupo y cursos; la carga pide la aerolínea
    V("()=>{for(const d in __APP.rec.dias)__APP.rec.dias[d].filas=__APP.rec.dias[d].filas.filter(f=>f.fijo||f.marca==='ANTERIOR');__APP.dia='PROG';__acciones.render()}"); pg.wait_for_timeout(300)
    def marcar(i, *cs):
        pg.click(f'[data-gcp="p{i}"]'); pg.wait_for_timeout(200); assert pg.locator('#gcCarga').is_visible() and pg.locator('[data-gc="cursos"]').count()
        for c in cs: pg.check(f'[data-gc="cargas"][value="{c}"]')
        pg.click('#dlgPie .prim'); pg.wait_for_timeout(250)
    marcar(0, 'COPA'); marcar(1, 'AEROMEXICO'); marcar(2, 'LATAM')
    assert [pg.inner_text(f'[data-gcp="p{i}"]') for i in (0, 1, 2, 3)] == ['Carga copa · CM', 'Carga aeromexico · CM', 'Carga latam · CM', 'Carga · CM']
    # la aerolínea solo se pregunta con CARGA marcado, y también se marca al editar la persona (clic en el nombre)
    pg.click('td[data-editp="p5"]', position={'x': 60, 'y': 8}); pg.wait_for_timeout(200); assert not pg.locator('#gcCarga').is_visible(); pg.check('[data-gc="tipos"][value="CARGA"]'); assert pg.locator('#gcCarga').is_visible(); pg.screenshot(path=os.path.join(SAL, 'carga_persona.png'))
    pg.uncheck('[data-gc="tipos"][value="CARGA"]'); pg.check('[data-gc="cursos"][value="JA"]'); pg.click('#dlgPie .prim'); pg.wait_for_timeout(250); assert V("()=>{const x=__prog.personas()[5];return [x.tipos,x.cursos,x.cargas||null]}") == [['AGENTE DE VUELO'], ['CM', 'JA'], None]
    # 3. automático: cada quien solo lo suyo, con los dos métodos
    ID = "()=>{const o={};for(const p of __prog.personas())for(const i of __prog.columnasProg()){const x=__prog.infoCelda(p.id,i);if(x.tipo==='turno')(o[p.nombre]||=new Set()).add(x.req.carga)}return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,[...v].sort()]))}"
    V("()=>{__prog.ubicarPersonas()}"); a = V(ID); print('rápido', a); V("async()=>{await __prog.ubicarOptimo(20)}"); c = V(ID); print('mejor', c)
    for r in (a, c): assert r['PEPITO'] == ['COPA'] and r['FULANITO'] == ['AEROMEXICO'] and r['LALITA'] == ['LATAM'] and 'VUELOS' not in r and r.get('GENERAL')
    # sin comodines, lo que nadie puede hacer queda sin persona
    V("()=>{__APP.rec.prog.celdas={};__prog.personas()[3].baja=__prog.personas()[4].baja='x';__prog.personas()[1].baja='x'}"); V("()=>{__prog.ubicarPersonas()}"); assert set(V(ID)) == {'PEPITO', 'LALITA'}; P = V("()=>Object.values(__prog.validarProg().pendientes).flat().filter(f=>f.fijo.cubre==='AEROMEXICO').length"); assert P == 30, P
    # 4. a mano se puede y queda el aviso; al tocar el turno, verde solo para quien puede
    V("()=>{for(const i of [1,3,4])delete __prog.personas()[i].baja;__APP.rec.prog.celdas={};const f=__APP.rec.dias['05'].filas.find(f=>f.fijo&&f.fijo.cubre==='LATAM');__prog.ponerCelda('p0','2026-11-05',{fila:f.id});__acciones.render()}"); al = V("()=>__prog.validarProg().celdas['p0|2026-11-05'].al.map(a=>a.join())"); print(al); assert any('Es de carga COPA; el turno es de carga LATAM' in x for x in al)
    fa = V("()=>__APP.rec.dias['06'].filas.find(f=>f.fijo&&f.fijo.cubre==='AEROMEXICO').id"); pg.locator(f'.chip-t[data-fila="{fa}"]').scroll_into_view_if_needed(); pg.click(f'.chip-t[data-fila="{fa}"]'); pg.wait_for_timeout(300)
    assert sorted(V("()=>[...document.querySelectorAll('td.puede')].map(x=>x.dataset.p)")) == ['p1', 'p3', 'p4'] and 'arga aeromexico' in pg.inner_text('#guiaT').lower(); assert 'Solo carga COPA' in pg.inner_text('#main'); pg.screenshot(path=os.path.join(SAL, 'carga_puede.png')); pg.keyboard.press('Escape')
    # 5. cobertura: una línea por carga, sin sumar dos veces en el total
    V("()=>{__APP.progVista='disponibles';__acciones.render()}"); pg.click('.t-disp td[data-dispdia="2026-11-05"] >> nth=0'); pg.wait_for_timeout(300); t = pg.inner_text('#dlgCuerpo'); print(t[:500]); assert all(x in t for x in ('Carga Copa', 'Carga Aeromexico', 'Carga Latam'))
    C = V("()=>{const x=__prog.datosCobertura?__prog.datosCobertura():null;return x&&x.porDia['2026-11-05']}"); print({k: (v['req'], v['turno'], v['dif']) for k, v in C.items()} if C else 'sin datosCobertura'); assert not C or (C['TOTAL']['req'], C['CARGA']['req'], C['CARGA|LATAM']['turno'], C['CARGA|COPA']['dif']) == (3, 3, 1, -1); pg.screenshot(path=os.path.join(SAL, 'carga_cobertura.png')); pg.click('#dlgPie .prim')
    # 6. exportar e importar conserva la carga de cada persona
    V("()=>{__APP.progVista='plantilla';__acciones.render()}"); x = V("async()=>{const u=new Uint8Array(await __prog.libroProg());let s='';for(let i=0;i<u.length;i+=30000)s+=String.fromCharCode(...u.subarray(i,i+30000));return btoa(s)}"); r = os.path.join(SAL, 'carga.xlsx'); open(r, 'wb').write(base64.b64decode(x))
    import openpyxl; ws = openpyxl.load_workbook(r).worksheets[0]; g = {ws.cell(i, 3).value: ws.cell(i, 7).value for i in range(3, 9)}; print(g); assert g['PEPITO'] == 'CARGA COPA' and g['GENERAL'] == 'CARGA'
    # 7. quitar la última aerolínea con la etiqueta quita la carga (no la vuelve de todas)
    pg.check('#cfgGC') if pg.locator('#cfgGC').count() else None; pg.wait_for_timeout(250); pg.click('[data-tagsp="p0"] [data-quitartag="CARGA|COPA"]'); pg.wait_for_timeout(200); assert V("()=>__prog.personas()[0].tipos") == ['TODO']
    print('errores', err); assert not err; b.close()
print('ok')
