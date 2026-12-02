# Entrega 4: turnos requeridos (Ficha), requeridos y disponibles en Cobertura, contadores debajo del sorteo,
# requeridos sin armar en el Resumen y aviso de D en un día en que el grupo no descansa.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas'); os.makedirs(SAL, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    V = lambda js, *a: pg.evaluate(js, *a)
    V("""()=>{const ag=i=>({id:'a'+i,nombre:'AGENTE '+i,tipos:['AGENTE DE VUELO'],cursos:[]});
      __APP.reglas.personas={CLO:[1,2,3,4,5,6].map(ag).concat([{id:'t1',nombre:'COMODIN',tipos:['TODO'],cursos:[]}])};
      __APP.reglas.turnosReq={CLO:[{horario:'05:00 A 13:00',dias:[0,1,2,3,4,5,6],n:3,tipo:'AGENTE DE VUELO'},{horario:'14:00 A 22:00',dias:[1,2,3,4,5],n:2,tipo:'AGENTE DE VUELO'}]};
      __APP.rec.prog={celdas:{a1:{'2026-11-05':{t:'D'}},a2:{'2026-11-05':{t:'VAC'}},a3:{'2026-11-04':{t:'D'}}}}}""")
    V("()=>__acciones.cambio('05',dd=>{const f=dd.filas.filter(x=>!x.fijo&&!x.marca);f[0].horario='05:00 A 13:00';f[1].horario='05:00 A 13:00'})")
    # Cobertura: requeridos de la tabla (jueves: 3 + 2) y disponibles (6 − 1 D − 1 VAC)
    c = V("()=>{const x=__prog.datosCobertura().porDia['2026-11-05']['AGENTE DE VUELO'];return [x.req,x.reqTabla,x.disp]}"); print('cobertura jue 5:', c); assert c == [5, True, 4]
    s = V("()=>{const x=__prog.datosCobertura().porDia['2026-11-07']['AGENTE DE VUELO'];return [x.req]}"); print('sábado 7:', s); assert s == [3]
    # D en miércoles: agente de vuelo no descansa los miércoles
    al = V("()=>__prog.validarProg().celdas['a3|2026-11-04'].al.map(a=>a[1])"); print('aviso D miércoles:', al); assert any('no descansa' in a for a in al)
    # contadores debajo del sorteo del día 5
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(600)
    t = pg.locator('#contDia').inner_text(); print(t[:700].replace('\n', ' | '))
    assert 'Turnos requeridos sin armar' in t and 'Faltan 1' in t and 'Comodines' in t and 'Personas en turno' in t
    assert '05:00 A 13:00 · agente de vuelo: pides 3, armaste 2' in t and '14:00 A 22:00 · agente de vuelo: pides 2, armaste 0' in t
    g1 = pg.locator('#contDia .cd-k').nth(3).locator('b').inner_text(); g2 = pg.locator('#bGrasa').inner_text(); print('grasa:', g1, '|', g2); assert g1 in g2
    pg.locator('#contDia').screenshot(path=os.path.join(SAL, 'contadores_dia.png'))
    pg.click('#bResumenDia'); pg.wait_for_timeout(300); r = pg.locator('#panelResumen').inner_text(); assert '2 turnos requeridos sin armar' in r and 'Turnos requeridos sin armar' in r
    pg.click('#bResumenX'); pg.wait_for_timeout(200)
    # Turnos del día editables: cantidad, horario, agregar, plantilla y quitar con persona (pregunta antes)
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(500)
    cuenta = lambda h: V("h=>__APP.rec.dias['05'].filas.filter(f=>!f.fijo&&f.marca!=='ANTERIOR'&&f.horario===h).length", h)
    def cambiar(sel, val):
        el = pg.locator(sel); el.fill(str(val)); el.dispatch_event('change'); pg.wait_for_timeout(500)
    cambiar('#contDia [data-tdn="05:00 A 13:00"]', 4); assert cuenta('05:00 A 13:00') == 4
    cambiar('#contDia [data-tdh="05:00 A 13:00"]', '05:30 A 13:30'); assert cuenta('05:30 A 13:30') == 4 and cuenta('05:00 A 13:00') == 0
    pg.fill('#tdNuevoH', '14:00 A 22:00'); pg.fill('#tdNuevoN', '1'); pg.click('#tdAgregar'); pg.wait_for_timeout(500); assert cuenta('14:00 A 22:00') == 1
    pg.click('#tdPlantilla'); pg.wait_for_timeout(400); txt = pg.locator('#dlgCuerpo, .dlg, dialog').first.inner_text() if pg.locator('#dlgCuerpo').count() else ''
    print('plantilla:', txt.replace('\n', ' | ')[:200]); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    print('tras plantilla:', cuenta('05:00 A 13:00'), cuenta('14:00 A 22:00')); assert cuenta('05:00 A 13:00') == 3 and cuenta('14:00 A 22:00') == 2
    fid = V("()=>__APP.rec.dias['05'].filas.find(f=>f.horario==='05:30 A 13:30').id"); V("id=>__prog.ponerCelda('a4','2026-11-05',{fila:id})", fid)
    pg.click('[data-dia="06"]'); pg.click('[data-dia="05"]'); pg.wait_for_timeout(400)
    cambiar('#contDia [data-tdn="05:30 A 13:30"]', 3); assert cuenta('05:30 A 13:30') == 3 and not V("()=>document.querySelector('#dlg').open"), 'sin persona: no pregunta'
    assert V("id=>__APP.rec.dias['05'].filas.some(f=>f.id===id&&f.horario==='05:30 A 13:30')", fid), 'se quitó primero una fila sin persona'
    cambiar('#contDia [data-tdn="05:30 A 13:30"]', 0); pg.wait_for_timeout(300)
    t = pg.locator('#dlgCuerpo').inner_text(); print('pregunta:', t.replace('\n', ' | ')[:220]); assert 'AGENTE 4' in t
    pg.click('#dlgPie button:has-text("Cancelar")'); pg.wait_for_timeout(400); assert cuenta('05:30 A 13:30') == 3
    pg.locator('#contDia').screenshot(path=os.path.join(SAL, 'turnos_dia_editable.png'))
    # Ficha → Turnos requeridos
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(600)
    assert pg.locator('#f-treq [data-tri]').count() == 2
    pg.click('#bTrAdd'); pg.wait_for_timeout(400); assert pg.locator('#f-treq [data-tri]').count() == 3
    inp = pg.locator('#f-treq [data-tri="2"] [data-trk="horario"]'); inp.fill('06:00 A 14:00'); inp.dispatch_event('change'); pg.wait_for_timeout(400)
    pg.locator('#f-treq [data-tri="2"] [data-trd="0"]').click(); pg.wait_for_timeout(400)
    t3 = V("()=>__APP.reglas.turnosReq.CLO[2]"); print('nuevo:', t3); assert t3['horario'] == '06:00 A 14:00' and 0 not in t3['dias']
    pg.locator('#f-treq').screenshot(path=os.path.join(SAL, 'turnos_requeridos.png'))
    c2 = V("()=>__prog.datosCobertura().porDia['2026-11-05']['AGENTE DE VUELO'].req"); print('jue 5 con el nuevo:', c2); assert c2 == 6
    # buscador por nombre en la programación (sin tildes ni mayúsculas)
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(600)
    n0 = pg.locator('#gridP td.pnom[data-editp]').count()
    pg.click('#busqP'); pg.keyboard.type('agente 3'); pg.wait_for_timeout(500)
    n1 = pg.locator('#gridP td.pnom[data-editp]').count(); print('personas:', n0, '→ buscando "agente 3":', n1); assert n0 == 7 and n1 == 1
    assert V("()=>document.activeElement && document.activeElement.id") == 'busqP'
    pg.fill('#busqP', 'COMODÍN'.lower().replace('í', 'i')); pg.wait_for_timeout(500); assert pg.locator('#gridP td.pnom[data-editp]').count() == 1
    pg.fill('#busqP', ''); pg.wait_for_timeout(500); assert pg.locator('#gridP td.pnom[data-editp]').count() == 7
    print('errores', err); assert not err
    b.close()
print('ok')
