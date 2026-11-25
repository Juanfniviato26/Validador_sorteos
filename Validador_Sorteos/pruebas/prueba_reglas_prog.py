# Reglas nuevas de la programación: 24 h después del descanso (6x1) y ciclo 2 días, 2 noches, 2 libres (percnota).
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    res = pg.evaluate("""()=>{
      const P=__prog; __APP.reglas.personas={CLO:[{id:'a',nombre:'AGENTE',tipos:['AGENTE DE VUELO'],cursos:['CM']},{id:'p',nombre:'PERC',tipos:['PERCNOTA'],cursos:['CM']}]};
      const put=(pid,d,t)=>P.ponerCelda(pid,'2026-11-'+d,{t});
      // agente: noche 18:00-06:00 el 03, D el 04, entra 05:00 el 05 (23 h) -> rojo; el 10 sale 18:00, D 11, entra 05:00 el 12 (35 h) -> bien
      put('a','03','18:00 A 06:00'); put('a','04','D'); put('a','05','05:00 A 13:00');
      put('a','10','08:00 A 18:00'); put('a','11','D'); put('a','12','05:00 A 13:00');
      // percnota: 06 y 07 día, 08 y 09 noche, 10 y 11 libres -> bien; 12 noche, 13 día -> aviso; 14 D, 15 trabaja (1 libre) -> aviso; 15-19 seguidos (5) -> aviso
      const ciclo={'06':'06:00 A 18:00','07':'06:00 A 18:00','08':'18:00 A 06:00','09':'18:00 A 06:00','10':'D','11':'D','12':'18:00 A 06:00','13':'06:00 A 18:00','14':'D','15':'06:00 A 18:00','16':'06:00 A 18:00','17':'18:00 A 06:00','18':'18:00 A 06:00','19':'18:00 A 06:00'};
      for(const [d,t] of Object.entries(ciclo)) put('p',d,t);
      const V=P.validarProg(); const al=(pid,d)=>V.celdas[pid+'|2026-11-'+d].al.map(a=>a[0]+': '+a[1]);
      return {a05:al('a','05'),a12:al('a','12'),p08:al('p','08'),p12:al('p','12'),p13:al('p','13'),p15:al('p','15'),p19:al('p','19')};}""")
    for k, v in res.items(): print(k, v)
    print('errores', err); b.close()
