# Carpeta general: una carpeta por base con PROYECCION SORTEO, PROYECCION PROGRAMACION y NOVEDADES; un solo Excel
# por mes que guarda el último rango exportado y se rehace solo con ese rango; Manning_Eficiencia dentro.
import os, io
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
CONS = os.path.join(AQUI, 'salidas', 'consolidado_prueba.xlsx')   # lo crea prueba_gen.py
LLENAR = open(os.path.join(AQUI, 'prep_oct.py')).read().split('LLENAR = """')[1].split('"""')[0]
ARBOL = """async()=>{const out=[];const ver=async(d,p)=>{for await(const [k,h] of d.entries()){if(h.kind==='directory')await ver(h,p+k+'/');else out.push(p+k)}};
  await ver(await (await navigator.storage.getDirectory()).getDirectoryHandle('General'),'');return out.sort()}"""
LEER = """async(ruta)=>{let d=await (await navigator.storage.getDirectory()).getDirectoryHandle('General');const ps=ruta.split('/');
  for(const x of ps.slice(0,-1))d=await d.getDirectoryHandle(x);const f=await (await d.getFileHandle(ps[ps.length-1])).getFile();return Array.from(new Uint8Array(await f.arrayBuffer()))}"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('http://localhost:8765/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(800)
    pg.evaluate("()=>{window.showDirectoryPicker=async()=>{const r=await navigator.storage.getDirectory();return await r.getDirectoryHandle('General',{create:true});}}")
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    V(LLENAR, ['05', '06', '07', '08']); pg.wait_for_timeout(300)
    pg.click('#bArchivo'); pg.click('[data-acc="carpeta"]'); pg.wait_for_timeout(300)
    assert 'PROYECCION SORTEO CLO' in pg.locator('#dlgCuerpo').inner_text()
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(1500)
    # exportar 3 días del sorteo: un solo archivo con esos 3 días
    V("()=>__acciones.exportar(['05','06','07'])"); pg.wait_for_timeout(2500)
    hojas = lambda r: load_workbook(io.BytesIO(bytes(V(LEER, r)))).sheetnames
    print('1 árbol:', V(ARBOL))
    h1 = hojas('CLO/PROYECCION SORTEO CLO/SORTEO_CLO_2026-10.xlsx'); print('  hojas tras exportar 5-7:', h1); assert h1 == ['RESUMEN', '05', '06', '07']
    # un cambio en el sorteo: a los 30 s se rehace el MISMO archivo, con los mismos 3 días
    V("()=>{__acciones.cambio('06',dd=>{dd.filas[0].horario='04:00 A 12:00'})}")
    pg.wait_for_timeout(32500)
    arbol = V(ARBOL); print('2 árbol:', arbol)
    assert [a for a in arbol if 'SORTEO_' in a and a.endswith('.xlsx')] == ['CLO/PROYECCION SORTEO CLO/SORTEO_CLO_2026-10.xlsx']
    wb = load_workbook(io.BytesIO(bytes(V(LEER, 'CLO/PROYECCION SORTEO CLO/SORTEO_CLO_2026-10.xlsx'))))
    print('  hojas:', wb.sheetnames); assert wb.sheetnames == ['RESUMEN', '05', '06', '07']
    textos = [str(c.value) for row in wb['06'].iter_rows() for c in row if c.value]; assert any('04:00 A 12:00' in t for t in textos)
    assert 'CLO/RESPALDO_SORTEO_CLO_2026-10.json' in arbol and 'CONFIGURACION_VALIDADOR.json' in arbol
    # otro rango (el mes): el mismo archivo pasa a tener el mes
    V("()=>__acciones.exportar(true)"); pg.wait_for_timeout(4000)
    h3 = hojas('CLO/PROYECCION SORTEO CLO/SORTEO_CLO_2026-10.xlsx'); print('3 mes completo:', len(h3), 'hojas'); assert len(h3) == 32
    # programación: rango 1-7 en PROYECCION PROGRAMACION, un solo archivo
    ps = [{'id': f'p{i}', 'nombre': f'PERSONA {i:02d}', 'tipos': ['TODO'], 'cursos': []} for i in range(30)]
    V("(l)=>{__APP.reglas.personas={CLO:l};}", ps)
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(500)
    pg.click('#bExpProg'); pg.wait_for_timeout(300); pg.fill('#exDesde', '1'); pg.fill('#exHasta', '7'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(2500)
    print('  aviso:', ' '.join(pg.locator('#dlgCuerpo').inner_text().split())[:160]); pg.click('#dlgPie button'); pg.wait_for_timeout(300)
    print('  expProg:', V("()=>__APP.rec.expProg"))
    pg.click('#bExpProg'); pg.wait_for_timeout(300); pg.fill('#exDesde', '1'); pg.fill('#exHasta', '3'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(2500); pg.click('#dlgPie button'); pg.wait_for_timeout(300)
    arbol = V(ARBOL); progs = [a for a in arbol if 'PROG_' in a]; print('4 programación:', progs); assert progs == ['CLO/PROYECCION PROGRAMACION CLO/PROG_CLO_2026-10.xlsx']
    assert V("()=>__APP.rec.expProg") == {'desde': '2026-10-01', 'hasta': '2026-10-03'}
    # novedades: aplicar escribe NOVEDADES CLO/NOVEDADES_CLO_2026-10.xlsx sin preguntar
    pg.click('[data-dia="NOV"]'); pg.wait_for_timeout(300)
    pg.click('[data-nov="WINGO"]'); pg.set_input_files('#fNov', os.path.join(DAT, 'nov_wingo.xlsx')); pg.wait_for_timeout(1200)
    pg.click('[data-aplnov="0"]'); pg.wait_for_timeout(2000)
    print('5 diálogo:', ' '.join(pg.locator('#dlgCuerpo').inner_text().split())[-90:]); pg.click('#dlgPie button.prim')
    arbol = V(ARBOL); assert 'CLO/NOVEDADES CLO/NOVEDADES_CLO_2026-10.xlsx' in arbol
    # Manning_Eficiencia dentro de la carpeta general
    pg.click('[data-dia="GEN"]') if pg.locator('[data-dia="GEN"]').count() else V("()=>{__APP.dia='GEN';__acciones.render&&0}")
    pg.wait_for_timeout(400)
    if not pg.locator('#fGen').count(): V("()=>{document.querySelector('#bArchivo').click()}"); pg.click('[data-acc="generar"]'); pg.wait_for_timeout(400)
    panel = ' '.join(pg.locator('.gen-p').first.inner_text().split()); print('6 panel manning:', panel[:120]); assert 'General / Manning_Eficiencia' in panel and pg.locator('#bGenCarpeta').count() == 0
    pg.set_input_files('#fGen', CONS); pg.wait_for_timeout(4000)
    pg.click('#bGenExp'); pg.wait_for_timeout(25000)
    mans = [a for a in V(ARBOL) if a.startswith('Manning_Eficiencia/')]; print('  manning:', mans[:4], len(mans)); assert mans
    print('árbol final:', V(ARBOL))
    print('errores', err); assert not err
    b.close()
print('ok')
