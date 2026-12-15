# Nombres escritos cortos en la copia de la base: se toman solos cuando no hay duda (nombre corto, tildes,
# una letra de diferencia); si hay duda, sugerencia con Sí / No que se recuerda.
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    pg.evaluate("""()=>{ const R=__APP.reglas; R.personas ||= {}; R.personas['CLO']=[
      {id:'a',nombre:'ACOSTA LINARES KATIA DAMARIS',tipos:['TODO']},{id:'s',nombre:'SALGADO MOLANO JENIFER ALBA',tipos:['TODO']},
      {id:'h',nombre:'MARÍA LUCIANA HUERTAS GÓMEZ',tipos:['TODO']},{id:'c1',nombre:'CORREAL MARTELO DAMARIS',tipos:['TODO']},
      {id:'c2',nombre:'CORREAL RUIZ LORENA VALERIA',tipos:['TODO']},{id:'n',nombre:'MUÑOZ PEÑA ANDRÉS',tipos:['TODO']}]; }""")
    f=lambda n: pg.evaluate("(n)=>{const r=__acciones.buscarPersonaOp(n);return {p:r.p&&r.p.id,auto:!!r.auto,sug:r.sugerida&&r.sugerida.id,no:!!r.noEsta,rech:!!r.rechazada}}", n)
    casos={'KATIA ACOSTA':('a',True),'JENNIFER SALGADO':('s',True),'maria luciana':('h',True),'DAMARIS CORREAL':('c1',True),'ANDRES MUNOZ':(None,None),'Andrés Muñoz':('n',True),'ACOSTA LINARES KATIA DAMARIS':('a',False)}
    for n,(pid,auto) in casos.items():
        r=f(n); print(n, r)
        if pid is None: assert not r['p'] or r['p']=='n'
        else: assert r['p']==pid and r['auto']==auto, (n,r)
    r=f('CORREAL'); print('CORREAL', r); assert r['sug'] and not r['p']
    r=f('LUCIANA'); print('LUCIANA', r); assert r['sug']=='h' and not r['p']
    r=f('sonia oquendo'); assert r['no']
    pg.evaluate("()=>{__acciones.decidirNombre('CORREAL','c2'); __acciones.decidirNombre('sonia oquendo',null)}"); pg.wait_for_timeout(300)
    r=f('Correal'); assert r['p']=='c2', r
    r=f('SONIA OQUENDO'); assert r['no'] and r['rech'], r
    assert pg.evaluate("()=>__APP.reglas.aliasNombres.CLO['CORREAL']")=='c2'
    print('errores', err); assert not err
    b.close()
print('ok')
