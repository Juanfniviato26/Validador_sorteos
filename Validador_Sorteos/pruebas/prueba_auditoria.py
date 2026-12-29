# Auditoría de la programación de una base (capítulo 41), sin manning cargado (modo 3) y con todo lo que se audita:
# descanso entre turnos, D de 24 h, 6x1 por grupo (supervisores editable), ciclo 4x2 de percnotas sin tope de 12 h,
# tope de 12 h seguidos, tope semanal, grupo vacío o que no corresponde, grupo corregido en la app y escrito en el
# Excel de la base (solo la columna GRUPO), límites de la ficha y Excel de la auditoría.
import os, io, base64, datetime
from openpyxl import Workbook, load_workbook
from playwright.sync_api import sync_playwright
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def programacion():
    wb = Workbook(); ws = wb.active; ws.title = "PROGRAMACION"
    enc = ["CODIGO EMPRESARIAL", "CEDULA", "APELLIDOS Y NOMBRE ", "CECO", "OBSERVACIONES", "TIPO DE CONTRATO", "GRUPO", "POSICIÓN", "HABILITACIONES/CURSOS"]
    for i, t in enumerate(enc): ws.cell(2, i + 1, t)
    for d in range(1, 32):
        ws.cell(1, 9 + d, datetime.datetime(2026, 12, d)); ws.cell(2, 9 + d, "X")
    ws.cell(1, 1, "PROGRAMACION CTG DICIEMBRE").font = ws.cell(1, 1).font.copy(bold=True)
    gente = []
    # 1 vuelo: descanso corto el 3 (sale 22:00 el 2, entra 05:00 el 3 = 7 h)
    dias = {1: "14:00 A 22:00", 2: "14:00 A 22:00", 3: "05:00 A 13:00", 4: "D"}
    gente.append(("101", "ALVAREZ ORTIZ MARIO", "AGENTE DE VUELO", dias))
    # 2 percnota: 4 de 12 h, 2 D, 4, 1 D (ciclo corto), 4, 2 D; nunca se le marca el tope de 12 h
    d = {}
    for x in [1, 2, 3, 4, 7, 8, 9, 10, 12, 13, 14, 15]: d[x] = "05:00 A 17:00"
    for x in [5, 6, 11, 16, 17]: d[x] = "D"
    gente.append(("102", "BELTRAN RUIZ ANA", "percnota ", d))
    # 3 carga: 8 días seguidos de 12 h (6x1 y tope de 12 h seguidos y tope semanal)
    gente.append(("103", "CANTILLO PEREZ JUAN", "CARGA", {**{x: "05:00 A 17:00" for x in range(1, 9)}, 9: "D"}))
    # 4 supervisor: 6 de 8 h y D (bien con 6x1; mal si el límite baja a 5)
    gente.append(("104", "DIAZ ROMERO ANA", "Supervisor", {**{x: "06:00 A 14:00" for x in range(1, 7)}, 7: "D"}))
    # 5 sin grupo: se audita como vuelo
    gente.append(("105", "ESTRADA GIL PABLO", "", {1: "08:00 A 16:00", 2: "D"}))
    # 6 grupo que no corresponde: se corrige a carga en la app y se escribe en el Excel
    gente.append(("106", "FONSECA LARA RUTH", "TECNICO", {1: "08:00 A 16:00", 2: "D"}))
    # 7 D de menos de 24 h: sale 06:00 del 2, D el 2, entra 05:00 del 3 = 23 h
    gente.append(("107", "GOMEZ PAZ LUIS", "AGENTE DE VUELO", {1: "22:00 A 06:00", 2: "D", 3: "05:00 A 13:00"}))
    for r, (ced, nom, gru, dd) in enumerate(gente, start=3):
        ws.cell(r, 1, "E" + ced); ws.cell(r, 2, ced); ws.cell(r, 3, nom); ws.cell(r, 7, gru)
        for k, v in dd.items(): ws.cell(r, 9 + k, v)
    ws.cell(10, 3, "TURNOS DISPONIBLES")
    b = io.BytesIO(); wb.save(b); return b.getvalue()

XLSX = programacion()
PREP = """async(b64)=>{
  const A=__acciones; const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  window.__arch={bytes, mod: 1000};
  const h={ name:'PROG_CTG_DIC.xlsx', kind:'file', async queryPermission(){return 'granted'}, async requestPermission(){return 'granted'},
    async getFile(){ return new File([window.__arch.bytes],'PROG_CTG_DIC.xlsx',{lastModified: window.__arch.mod}); },
    async createWritable(){ const partes=[]; return { async write(x){ partes.push(x); }, async close(){ const bl=new Blob(partes); window.__arch={bytes:new Uint8Array(await bl.arrayBuffer()), mod: window.__arch.mod+1}; window.__escrito=true; }, async abort(){} }; } };
  __APP.reglas.aud = { CTG: { modo: 3, limites: {}, grupos: {} } };
  A.AUD.h.CTG = h; A.AUD.datos.CTG = null;
  return await A.leerAud('CTG', true, true);
}"""
DATOS = """()=>{ const D=__acciones.datosAuditoria('CTG'); const p=n=>D.filas.find(f=>f.nombre.startsWith(n));
  const r=f=>({grupo:f.grupo, sin:f.sinGrupo, corr:f.corregido, cortos:f.m.cortos.length, dC:f.m.dCortos.length, corr2:f.m.corridos.length, maxCorr:f.maxCorr, lim:f.limSeg, ciclo:f.m.libresCortos.length, p12:f.pasa12, sobre:f.sobre.length, rojo:f.rojo, amar:f.amar, marcas:f.marcas});
  return {n:D.filas.length, mes:D.D.mes, isos:D.isos.length, A:r(p('ALVAREZ')), B:r(p('BELTRAN')), C:r(p('CANTILLO')), Dz:r(p('DIAZ')), E:r(p('ESTRADA')), F:r(p('FONSECA')), G:r(p('GOMEZ'))}; }"""

with sync_playwright() as pw:
    b = pw.chromium.launch(); pg = b.new_page(viewport={'width': 1500, 'height': 1000}, accept_downloads=True); err = []
    pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + APP + '/Validador_Sorteos.html'); pg.wait_for_timeout(800)
    pg.evaluate("()=>{__APP.reglas.progCfg=Object.assign({},__APP.reglas.progCfg,{porSemana:true})}")  # esta prueba revisa el tope semana por semana
    assert pg.evaluate(PREP, base64.b64encode(XLSX).decode()) is True
    D = pg.evaluate(DATOS)
    print({k: (v if not isinstance(v, dict) else {kk: vv for kk, vv in v.items() if kk != 'marcas'}) for k, v in D.items()})
    assert D['n'] == 7 and D['mes'] == '2026-12' and D['isos'] == 31
    A, B_, C, Dz, E, F, G = D['A'], D['B'], D['C'], D['Dz'], D['E'], D['F'], D['G']
    assert A['grupo'] == 'vuelo' and A['cortos'] == 1 and A['marcas'].get('2026-12-03', '').startswith('<12')
    assert B_['grupo'] == 'percnota' and B_['ciclo'] == 1 and B_['p12'] is False and B_['corr2'] == 0 and B_['lim'] == 4, B_
    assert B_['marcas'].get('2026-12-12') == 'ciclo 4x2'
    assert C['grupo'] == 'carga' and C['corr2'] == 1 and C['maxCorr'] == 8 and C['p12'] and C['sobre'] >= 1
    assert Dz['grupo'] == 'supervisor' and Dz['corr2'] == 0 and Dz['lim'] == 6
    assert E['sin'] and E['grupo'] == 'vuelo' and any('sin grupo' in t for t in E['amar'])
    assert F['sin'] and F['grupo'] == 'vuelo'
    assert G['dC'] == 1 and G['marcas'].get('2026-12-02', '').startswith('D <24')
    # límites de la ficha: supervisores 5x1 y D de 20 h
    pg.evaluate("()=>{ __APP.reglas.aud.CTG.limites.supDias=5; __APP.reglas.aud.CTG.limites.descansoD=20; }")
    D2 = pg.evaluate(DATOS)
    assert D2['Dz']['corr2'] == 1 and D2['Dz']['lim'] == 5 and D2['G']['dC'] == 0, (D2['Dz'], D2['G'])
    pg.evaluate("()=>{ __APP.reglas.aud.CTG.limites={}; }")
    # pantalla: panel y base
    pg.evaluate("()=>{ __APP.dia='AUD'; __acciones.AUD.base=null; __acciones.render(); }"); pg.wait_for_timeout(600)
    t = pg.inner_text('#audSec'); print(t[:400])
    assert 'CTG' in t and 'Revisar' in t and 'Solo auditoría de programación' in t
    pg.click('[data-audabrir="CTG"]'); pg.wait_for_timeout(600)
    t = pg.inner_text('#audSec')
    assert 'CTG · Auditoría de programación' in t and 'Programación de la base leída' in t and 'PROG_CTG_DIC.xlsx' in t
    assert pg.locator('.aud-mk').count() >= 5, pg.locator('.aud-mk').count()
    # corregir el grupo de FONSECA a carga
    pg.select_option('[data-audgrupo="C106"]', 'carga'); pg.wait_for_timeout(400)
    assert 'grupo corregido' in pg.inner_text('#audSec')
    D3 = pg.evaluate(DATOS); assert D3['F']['grupo'] == 'carga' and D3['F']['corr'] and not D3['F']['sin']
    # Excel de la auditoría
    x = pg.evaluate("async()=>{ const b=await __acciones.libroAuditoria('CTG'); return btoa(String.fromCharCode(...new Uint8Array(b))); }")
    wbA = load_workbook(io.BytesIO(base64.b64decode(x))); ws = wbA.active
    assert ws.title == 'AUDITORÍA PROGRAMACIÓN' and 'CTG' in ws['A1'].value and 'Auditado con: tope 42 h' in ws['A2'].value
    assert ws.freeze_panes == 'E4'
    cab = [c.value for c in ws[3]]; assert cab[3] == 'Grupo' and cab[-1] == 'Qué encontró'
    fila = {r[1].value: r for r in ws.iter_rows(min_row=4) if r[1].value}
    assert fila['FONSECA LARA RUTH'][3].value == 'Carga (corregido)' and fila['ESTRADA GIL PABLO'][3].value == 'Agente de vuelo (sin grupo)'
    assert 'ciclo 4x2' in fila['BELTRAN RUIZ ANA'][-1].value and fila['BELTRAN RUIZ ANA'][cab.index(next(c for c in cab if c and c.startswith('Máx. 12 h')))].value == 'No aplica'
    assert any(str(k).startswith('TOTAL BASE') for k in fila)
    # escribir la columna GRUPO en el Excel de la base
    pg.evaluate("()=>{ window.__escrito=false; __acciones.escribirGruposAud('CTG'); }"); pg.wait_for_timeout(500)
    with pg.expect_download() as dl:
        pg.click('#dlgPie button[value="1"]')
    assert dl.value.suggested_filename.startswith('RESPALDO_') and dl.value.suggested_filename.endswith('PROG_CTG_DIC.xlsx')
    pg.wait_for_timeout(1200)
    assert pg.evaluate('window.__escrito') is True
    nuevo = pg.evaluate("()=>btoa(String.fromCharCode(...window.__arch.bytes))")
    w0 = load_workbook(io.BytesIO(XLSX)).active; w1 = load_workbook(io.BytesIO(base64.b64decode(nuevo))).active
    dif = [(c0.coordinate, c0.value, c1.value) for r0, r1 in zip(w0.iter_rows(), w1.iter_rows()) for c0, c1 in zip(r0, r1) if c0.value != c1.value]
    print('diferencias', dif)
    assert dif == [('G8', 'TECNICO', 'CARGA')], dif
    assert w1['J1'].value == w0['J1'].value
    # tras escribir, se relee y ya no hay pendientes; el grupo quedó del Excel
    pg.wait_for_timeout(500)
    D4 = pg.evaluate(DATOS); assert D4['F']['grupo'] == 'carga' and not D4['F']['corr']
    assert 'grupo corregido' not in pg.inner_text('#audSec')
    # archivo cambiado por la base antes de escribir: no escribe y relee
    pg.select_option('[data-audgrupo="C105"]', 'supervisor'); pg.wait_for_timeout(300)
    pg.evaluate("()=>{ window.__arch.mod += 5; window.__escrito=false; __acciones.escribirGruposAud('CTG'); }"); pg.wait_for_timeout(400)
    pg.click('#dlgPie button[value="1"]'); pg.wait_for_timeout(1000)
    assert pg.evaluate('window.__escrito') is False
    print('errores', err); assert not err
    b.close()
print('OK prueba_auditoria')
