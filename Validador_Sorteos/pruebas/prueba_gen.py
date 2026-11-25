# Generar manning: consolidado -> reglas -> libros como la macro en Manning_Eficiencia/<MES>_<AÑO>/ (y versión nueva al repetir).
import os, datetime, openpyxl, json
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
# 1. consolidado de prueba: A:F de los manning de CLO y BOG + vuelos de MDE, de otro origen y de noviembre
orig = {}
wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'CONSOLIDADO'
ws.append(['FECHA', 'VUELO', 'PROYECTO', 'HORA ETD', 'ORIGEN', 'DESTINO'])
for f in ['manning_clo', 'manning_bog']:
    src = openpyxl.load_workbook(os.path.join(DAT, f + '.xlsx'), read_only=True).worksheets[0]
    for i, r in enumerate(src.iter_rows(min_row=2, values_only=True)):
        if not r[1]: continue
        ws.append(list(r[:6]))
        if f == 'manning_clo': orig[(r[0].strftime('%Y-%m-%d'), str(r[1]), r[3].strftime('%H:%M'))] = [int(x or 0) for x in r[6:102]]
T = datetime.time
for dia, vuelo, proy, etd, dest in [(3, 'JA5001', 'JETSMART', T(6, 0), 'BOG'), (3, 'EU900', 'EUROPA', T(1, 30), 'MAD'), (4, 'CM401', 'COPA', T(13, 5), 'PTY'),
                                    (4, 'VB777', 'VIVA AEROBUS', T(9, 0), 'MEX'), (5, 'XX100', 'NUEVA AEROLINEA', T(10, 0), 'MIA')]:
    ws.append([datetime.datetime(2026, 10, dia), vuelo, proy, etd, 'MDE', dest])
ws.append([datetime.datetime(2026, 10, 2), 'AV9', 'AVIANCA', T(8, 0), 'XYZ', 'BOG'])
ws.append([datetime.datetime(2026, 11, 1), 'CM300', 'COPA', T(7, 0), 'CLO', 'PTY'])
CONS = os.path.join(SAL, 'consolidado_prueba.xlsx'); wb.save(CONS)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1500, 'height': 950}, accept_downloads=True)
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('http://localhost:8765/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.evaluate("async()=>{const r=await navigator.storage.getDirectory(); for await (const k of r.keys()) await r.removeEntry(k,{recursive:true})}")
    pg.reload(); pg.wait_for_timeout(800)
    pg.evaluate("()=>{window.showDirectoryPicker=async()=>{const r=await navigator.storage.getDirectory();return await r.getDirectoryHandle('OneDrive',{create:true});}}")
    pg.click('#bGenIni'); pg.wait_for_timeout(300)
    print('1 pantalla:', pg.locator('.cab-dia h2').inner_text(), '| nav:', pg.locator('#dias').inner_text().replace('\n', ' '))
    pg.click('#bGenCarpeta'); pg.wait_for_timeout(500)
    print('  carpeta:', pg.locator('.gen-arriba .panel').first.locator('p').first.inner_text())
    pg.set_input_files('#fGen', CONS); pg.wait_for_timeout(4000)
    print('2 resumen:', pg.locator('.gen-t').inner_text().replace('\t', ' ').replace('\n', ' | '))
    for t in pg.locator('.gen-p p.nota, .gen-p p.aviso-am').all_inner_texts(): print('  ·', t[:200])
    print('  libros:', pg.locator('.gen-n').all_inner_texts())
    # 3. igualdad con el manning de CLO original (mismas franjas que la macro)
    dif = pg.evaluate("""(orig)=>{const vs=__APP.gen.vuelos.filter(v=>v.base==='CLO'&&v.mes==='2026-10'&&!v.excluido);let ok=0,mal=[];
      for(const v of vs){const k=v.fecha+'|'+v.vuelo+'|'+SC.hhmm(v.etd);const o=orig[k];if(!o)continue;
        if(JSON.stringify(o)===JSON.stringify(v.need))ok++;else mal.push(k+' '+v.proyecto+' '+v.destino)}
      return {ok, mal:mal.length, ej:mal.slice(0,5)}}""", {f"{k[0]}|{k[1]}|{k[2]}": v for k, v in orig.items()})
    print('3 CLO igual al manning original:', dif)
    pg.screenshot(path=os.path.join(SAL, 'gen_pantalla.png'), full_page=True)
    # 4. exportar todo
    pg.click('#bGenExp'); pg.wait_for_timeout(30000)
    print('4 resultado:', pg.locator('p.bien').inner_text())
    arbol = lambda: pg.evaluate("""async()=>{const out=[];const walk=async(d,pre)=>{for await(const [k,h] of d.entries()){if(h.kind==='directory')await walk(h,pre+k+'/');else out.push(pre+k)}};
      await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('OneDrive'),'');return out.sort()}""")
    a1 = arbol(); print('  archivos:', a1)
    # leer un libro exportado
    buf = pg.evaluate("""async()=>{const f=await (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('OneDrive')).getDirectoryHandle('Manning_Eficiencia')).getDirectoryHandle('OCTUBRE_2026')).getFileHandle('MANNING_BOG_SONIA.xlsx');
      const b=new Uint8Array(await (await f.getFile()).arrayBuffer());let s='';for(const x of b)s+=String.fromCharCode(x);return btoa(s)}""")
    import base64; out = os.path.join(SAL, 'MANNING_BOG_SONIA.xlsx'); open(out, 'wb').write(base64.b64decode(buf))
    wx = openpyxl.load_workbook(out)
    m = wx['Manning']
    print('  hojas:', wx.sheetnames[:4], '…', len(wx.sheetnames), '| filas Manning:', m.max_row - 1, '| proyectos:', sorted({r[2] for r in m.iter_rows(min_row=2, values_only=True)}))
    h = [c.value for c in m[1]][:8]; print('  encabezado:', h[:6], h[6], '| fill:', m['A1'].fill.fgColor.rgb, m['A1'].font.color.rgb, m['A1'].font.b)
    r2 = [c.value for c in m[2]]; print('  fila 2:', r2[:6], '| formatos', m['A2'].number_format, m['D2'].number_format)
    nar = [r[0].row for r in m.iter_rows(min_row=2) if r[0].fill and r[0].fill.fgColor and r[0].fill.fgColor.rgb == 'FFFFE699']
    print('  filas naranja (BOG_SONIA):', len(nar))
    buf = pg.evaluate("""async()=>{const f=await (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('OneDrive')).getDirectoryHandle('Manning_Eficiencia')).getDirectoryHandle('OCTUBRE_2026')).getFileHandle('MANNING_CLO.xlsx');
      const b=new Uint8Array(await (await f.getFile()).arrayBuffer());let s='';for(const x of b)s+=String.fromCharCode(x);return btoa(s)}""")
    out = os.path.join(SAL, 'MANNING_CLO.xlsx'); open(out, 'wb').write(base64.b64decode(buf))
    mc = openpyxl.load_workbook(out)['Manning']
    nar = [[c.value for c in r][:6] for r in mc.iter_rows(min_row=2) if r[0].fill and r[0].fill.fgColor and r[0].fill.fgColor.rgb == 'FFFFE699']
    print('  filas naranja (CLO):', len(nar), nar[:1])
    # 5. exportar de nuevo: versión con fecha y hora
    pg.click('#bGenExp'); pg.wait_for_timeout(30000)
    a2 = arbol(); nuevos = sorted(set(a2) - set(a1)); print('5 segunda exportación:', len(nuevos), 'nuevos, ej.', nuevos[:2])
    print('  mensaje:', pg.locator('p.bien').inner_text())
    # 6. llevar al sorteo
    pg.click('#bGenSorteo'); pg.wait_for_timeout(2500)
    if pg.locator('#dlg[open]').count(): print('6 diálogo:', pg.locator('#dlgCuerpo p').first.inner_text()[:120]); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(3000)
    print('  abierto:', pg.evaluate("()=>__APP.rec&&[__APP.rec.base,__APP.rec.mes,Object.values(__APP.rec.vuelos).flat().length]"), '| claves', pg.evaluate("()=>__APP.claves"))
    print('errores', err); b.close()
