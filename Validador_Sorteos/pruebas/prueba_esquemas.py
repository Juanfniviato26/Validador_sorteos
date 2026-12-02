# Forma de contar los esquemas (desde el 30/11/2026): "D minutos" = D/15 cuadritos antes del cuadrito de la salida.
# Con los manning de la macro (CLO nov y BOG oct) cada esquema pinta igual que la macro; las reglas guardadas con
# la forma anterior se migran solas; y "Comparar con el manning" encuentra y corrige un esquema mal puesto.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
HTML = 'file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')
CUENTA = """()=>{const res={};for(const [d,l] of Object.entries(__APP.rec.vuelos))for(const v of l){ if(v.excluido||v.reglaIdx<0||v.especial||v.charter)continue;
   const r=__APP.reglas.reglas[v.reglaIdx]; const segs=SC.leerTramos(r.tramos).segs; if(!segs.length||SC.primeraFranja(v.etd,segs)<0)continue;
   const k=r.proyecto+' '+(r.destino||'TODOS'); const o=(res[k]||=[0,0]); o[0]++; if(v.need.every((x,i)=>x===v.needArchivo[i]))o[1]++;} return res}"""
VIEJAS = """()=>{const old=[["CLO","COPA","TODOS","180-0:4"],["CLO","WINGO","NACIONAL","75-0:1"],["CLO","JETSMART","NACIONAL","75-0:2"],
 ["CLO","JETSMART","INTERNACIONAL","195-105:2|105-0:4"],["CLO","LATAM","INTERNACIONAL","195-105:1|105-0:3"],["BOG","JETSMART","NACIONAL","90-0:2"],["CLO","OTRA","TODOS","135-45:1|45-0:2"]];
 const r=JSON.parse(JSON.stringify(__APP.reglas)); delete r.conteoA; r.reglas=old.map(([b,p,d,t])=>({base:b,proyecto:p,destino:d,etdDesde:'',etdHasta:'',tramos:t}));
 return new Promise(ok=>{const q=indexedDB.open('validador-sorteos',1);q.onsuccess=()=>{const tx=q.result.transaction('registros','readwrite');tx.objectStore('registros').put({clave:'__config__',reglas:r});tx.oncomplete=()=>ok(1)}})}"""
with sync_playwright() as p:
    b = p.chromium.launch(); err = []
    def nueva():
        pg = b.new_page(viewport={'width': 1500, 'height': 950}); pg.on('pageerror', lambda e: err.append(str(e)))
        pg.goto(HTML); pg.wait_for_timeout(400); pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
        return pg
    # 1. cuenta: salida 15:10 con 180 -> 12:00 a 15:00; salida 05:30 -> 02:30 a 05:15; tramo intermedio
    pg = nueva()
    f = pg.evaluate("""()=>{const h=s=>String(Math.floor(s*15/60)).padStart(2,'0')+':'+String(s*15%60).padStart(2,'0');
      const r=(etd,t)=>{const n=SC.needDesdeTramos(etd,SC.leerTramos(t).segs);const i=n.findIndex(x=>x>0),j=n.length-1-[...n].reverse().findIndex(x=>x>0);return h(i)+'-'+h(j)+' '+n.filter(x=>x).length};
      return [r(910,'180-0:4'),r(330,'180-0:4'),r(788,'180-90:2|90-0:4'),SC.needDesdeTramos(788,SC.leerTramos('180-90:2|90-0:4').segs).slice(40,53).join('')]}""")
    print('1 cuenta:', f); assert f == ['12:00-15:00 13', '02:30-05:15 12', '10:00-13:00 13', '2222224444444']
    # 2. contra la macro
    for archivo in ['manning_clo_nov.xlsx', 'manning_clo.xlsx']:
        if archivo != 'manning_clo_nov.xlsx': pg.close(); pg = nueva()
        pg.set_input_files('#fManning', os.path.join(DAT, archivo)); pg.wait_for_timeout(3500)
        if pg.locator('dialog[open]').count():
            pg.click('text=Marcar todas'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(4000)
            pg.evaluate("()=>document.querySelector('[data-rec*=JETSMART]').click()"); pg.wait_for_timeout(1500)
        c = pg.evaluate(CUENTA); print('2', archivo, c)
        assert all(v[1] == v[0] for k, v in c.items() if k != 'WINGO INTERNACIONAL') and c and all(v[0] - v[1] <= 1 for v in c.values())
    pg.close()
    # 3. migración de reglas guardadas con la forma anterior
    pg = nueva(); pg.evaluate(VIEJAS); pg.reload(); pg.wait_for_timeout(1200)
    m = pg.evaluate("()=>[__APP.reglas.conteoA,__APP.reglas.reglas.map(r=>r.tramos)]"); print('3 migradas:', m)
    assert m == [True, ['180-0:4', '60-0:1', '60-0:2', '180-90:2|90-0:4', '180-60:1|60-0:3', '90-0:2', '120-30:1|30-0:2']]
    # 4. comparar con el manning: un esquema mal puesto se detecta y se corrige con el sugerido
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3500)
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(500)
    # aplica el cambio por la tabla (así se recalculan los vuelos) y compara
    cel = pg.locator('#tReglas input[data-k=tramos][value="180-0:4"]').first
    cel.fill('165-0:4'); cel.dispatch_event('change'); pg.wait_for_timeout(800)
    pg.click('#bCompR'); pg.wait_for_timeout(400)
    txt = pg.locator('#dlgCuerpo table').inner_text(); print('4 comparar:\n' + txt)
    assert '165-0:4' in txt and '180-0:4' in txt and pg.locator('#dlgPie button.prim').count() == 1
    pg.screenshot(path=os.path.join(SAL, 'comparar_esquemas.png'))
    pg.click('#dlgPie button.prim'); pg.wait_for_timeout(600)
    print('  corregido:', pg.evaluate("()=>__APP.reglas.reglas.find(r=>r.base==='CLO'&&r.proyecto==='COPA').tramos"), pg.evaluate(CUENTA).get('COPA TODOS'))
    assert pg.evaluate("()=>__APP.reglas.reglas.find(r=>r.base==='CLO'&&r.proyecto==='COPA').tramos") == '180-0:4'
    c = pg.evaluate(CUENTA)['COPA TODOS']; assert c[0] == c[1]
    print('errores', err); assert not err
    b.close()
print('ok')
