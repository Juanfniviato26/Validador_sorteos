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
      {id:'a',nombre:'ARANGO JIMENEZ KAROL DANIELA',tipos:['TODO']},{id:'s',nombre:'SANCHEZ MEDINA JENIFER MICHEL',tipos:['TODO']},
      {id:'h',nombre:'MARÍA LUCERO HURTADO GÓMEZ',tipos:['TODO']},{id:'c1',nombre:'CARDONA MARÍN DANIELA',tipos:['TODO']},
      {id:'c2',nombre:'CARDONA RUIZ LAURA VALENTINA',tipos:['TODO']},{id:'n',nombre:'MUÑOZ PEÑA ANDRÉS',tipos:['TODO']}]; }""")
    f=lambda n: pg.evaluate("(n)=>{const r=__acciones.buscarPersonaOp(n);return {p:r.p&&r.p.id,auto:!!r.auto,sug:r.sugerida&&r.sugerida.id,no:!!r.noEsta,rech:!!r.rechazada}}", n)
    casos={'KAROL ARANGO':('a',True),'JENNIFER SANCHEZ':('s',True),'maria lucero':('h',True),'DANIELA CARDONA':('c1',True),'ANDRES MUNOZ':(None,None),'Andrés Muñoz':('n',True),'ARANGO JIMENEZ KAROL DANIELA':('a',False)}
    for n,(pid,auto) in casos.items():
        r=f(n); print(n, r)
        if pid is None: assert not r['p'] or r['p']=='n'
        else: assert r['p']==pid and r['auto']==auto, (n,r)
    r=f('CARDONA'); print('CARDONA', r); assert r['sug'] and not r['p']
    r=f('LUCERO'); print('LUCERO', r); assert r['sug']=='h' and not r['p']
    r=f('sandra osorio'); assert r['no']
    pg.evaluate("()=>{__acciones.decidirNombre('CARDONA','c2'); __acciones.decidirNombre('sandra osorio',null)}"); pg.wait_for_timeout(300)
    r=f('Cardona'); assert r['p']=='c2', r
    r=f('SANDRA OSORIO'); assert r['no'] and r['rech'], r
    assert pg.evaluate("()=>__APP.reglas.aliasNombres.CLO['CARDONA']")=='c2'
    print('errores', err); assert not err
    b.close()
print('ok')
