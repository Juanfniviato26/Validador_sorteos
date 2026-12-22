# Comparar contado (capítulo 37), sobre el mismo escenario de prueba_parejas.
# Parejas celda a celda (mismo motor en sorteo y programación): la proyección se lee con el mismo escáner
# que la copia y cada celda se compara con su pareja por llave (consecutivo/hora · cédula/fecha).
# Una fila insertada en el medio NO corre las de abajo; se detectan exactamente los cambios hechos.
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from escenario_copias import prep
PREP = prep('contado')   # escenario común: pruebas/escenario_copias.py
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    for d in ['05','06']:
        pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(500)
        pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
        pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000)
        pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    assert pg.evaluate(PREP)==[True,True]
    pg.evaluate("async()=>{await __acciones.parejas('sorteo'); await __acciones.parejas('prog');}")
    H=pg.evaluate("()=>__acciones.contarDia('05')")
    for x in H: print(x['tipo'],'|',x['titulo'],'|',x['proy'],'|',x['oper'],'|',x['vuelos'],'|',x['extra'])
    t={x['titulo']:x for x in H}
    assert t['Consecutivo 3']['tipo']=='turno' and any('9999' in e for e in t['Consecutivo 3']['extra'])
    q=[x for x in H if x['tipo']=='quitada'][0]; assert q['titulo'].startswith('Consecutivo 10') and len(q['vuelos'])>=2
    assert any(x['tipo']=='nueva' and 'APOYO' in x['titulo'] for x in H)
    assert pg.evaluate("()=>__acciones.contarDia('06')")==[]
    # por persona (la relación por nombres)
    Q=pg.evaluate("()=>{const H=__acciones.personasDia('05');return {p:H.personas.map(x=>[x.nombre,x.que,x.efecto.map(e=>e.txt)]),c:H.cadenas.map(c=>[c.tipo,c.llaves.map(k=>H.gente.get(k).nombre)]),k:H.cortos}}")
    for x in Q['p']: print('P', x)
    for x in Q['c']: print('C', x)
    for x in Q['k']: print('K', x)
    assert Q['p'] and all(x[1] for x in Q['p'])
    assert pg.evaluate("()=>__acciones.personasDia('06').personas.length")==0
    # cadena e intercambio con nombres: proyección c1=Ana c2=Luis c3=Eva c4=Karol c5=Linda;
    # operación c1=Luis c2=Pedro (nuevo) c3=Eva c4=Linda c5=Karol → Ana no trabajó ← Luis ← Pedro; Karol ↔ Linda
    R=pg.evaluate("""()=>{ const A=__acciones, X=A.baseCmpDia('05');
      const pon=(filas,con,n)=>{ const f=filas.find(x=>String(x.consec)===String(con)); f.per=null; f.nombre=n; };
      [[1,'BELTRAN RUIZ ANA'],[2,'CASTRO PEÑA LUIS'],[3,'DIAZ MORA EVA'],[4,'ARANGO JIMENEZ KAROL'],[5,'ESCOBAR SOLIS LINDA']].forEach(([c,n])=>pon(X.IP.filas,c,n));
      [[1,'CASTRO PEÑA LUIS'],[2,'PEDRO NUEVO'],[3,'DIAZ MORA EVA'],[4,'ESCOBAR SOLIS LINDA'],[5,'ARANGO JIMENEZ KAROL']].forEach(([c,n])=>pon(X.I.filas,c,n));
      const H=A.personasDia('05',X); const n=k=>H.gente.get(k).nombre;
      return {c:H.cadenas.map(c=>[c.tipo,c.llaves.map(n)]), p:Object.fromEntries(H.personas.map(x=>[x.nombre,x.que]))}; }""")
    print(R)
    assert ['cadena', ['Beltran Ruiz Ana', 'Castro Peña Luis', 'Pedro Nuevo']] in R['c']
    assert ['intercambio', ['Arango Jimenez Karol', 'Escobar Solis Linda']] in R['c'] or ['intercambio', ['Escobar Solis Linda', 'Arango Jimenez Karol']] in R['c']
    assert R['p']['Beltran Ruiz Ana']=='No trabajó' and R['p']['Castro Peña Luis']=='Tomó el turno de Beltran Ruiz Ana'
    assert R['p']['Pedro Nuevo']=='No estaba proyectado · tomó el turno de Castro Peña Luis' and R['p']['Diaz Mora Eva']=='Cambió el horario'   # c3 tiene otro horario en la copia
    G=pg.evaluate("()=>__acciones.contarProg()")
    for x in G: print(x['iso'],x['nombre'],x['proy'],'->',x['oper'],x['que'])
    g={x['nombre']:x for x in G if x['iso']=='2026-11-05'}
    assert g['BELTRAN RUIZ ANA']['que']=='Ausencia' and g['ARANGO JIMENEZ KAROL']['que']=='Cambió de turno' and g['NUEVA PERSONA']['que'].startswith('Trabajó')
    assert not any('loHizo' in x or 'cubrio' in x for x in G)
    # pantalla
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(300); pg.click('[data-capa="comp"]'); pg.wait_for_timeout(1500)
    txt=pg.locator('#main').inner_text(); assert 'Qué pasó con cada persona' in txt and 'Detalle por persona' in txt and 'Qué pasó, fila por fila' not in txt
    pg.screenshot(path='/tmp/cont_dia.png', full_page=False)
    pg.locator('[data-contidx]').first.click(); pg.wait_for_timeout(800)
    assert pg.locator('[data-capa="oper"].act').count()==1
    pg.click('[data-dia="PROG"]'); pg.wait_for_timeout(400); pg.click('[data-capa="comp"][data-capat="prog"]'); pg.wait_for_timeout(1500)
    tits=' '.join(pg.locator('#gridP td.op-cambia').evaluate_all("els=>els.map(e=>e.title)"))
    assert 'Su turno lo hizo' not in tits and 'Cubrió el turno de' not in tits and 'Qué pasó, persona por persona' not in pg.locator('#main').inner_text()
    print('errores', err); assert not err
    b.close()
print('ok')
