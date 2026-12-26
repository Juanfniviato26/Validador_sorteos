# Contador de turnos: el contador y el sorteo son lo mismo. Se puede empezar por cualquiera de los dos y coinciden siempre.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 900}); err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    # contador leído de la pantalla y filas leídas del sorteo, para compararlos
    CONT = "()=>Object.fromEntries([...document.querySelectorAll('#contador .ct-f.vu')].map(f=>[f.querySelector('.ct-h').value,+f.querySelector('.ct-n b').textContent]))"
    SORT = "d=>{const c={};for(const f of __APP.rec.dias[d].filas)if(!f.fijo&&f.marca!=='ANTERIOR'&&/ A /.test(f.horario))c[f.horario]=(c[f.horario]||0)+1;return c}"
    # suma de los números pintados = personas del renglón Total, cuadrito por cuadrito; y Falta o sobra = En vuelos − manning
    CUADRA = """()=>{const n=t=>+(t||'0').replace('−','-').replace('✓','0').replace('+',''),F=s=>[...document.querySelectorAll(s)],cel=f=>[...f.querySelectorAll(':scope>i')].map(i=>n(i.textContent));
      const tur=F('#contador .ct-f.vu,#contador .ct-f.fj').map(cel),pide=cel(document.querySelector('#contador .pide')),[tot,vue,dif]=F('#contador .ct-pie .ct-f').map(cel);
      return tot.every((x,s)=>x===tur.reduce((a,t)=>a+t[s],0))&&dif.every((x,s)=>x===vue[s]-pide[s])}"""
    def igual(d, que): c, s = V(CONT), V(SORT, d); print(' ', que, c); assert c == s, (que, c, s); assert V(CUADRA), que
    abrir = lambda: V("()=>{const d=document.querySelector('[data-paso=\"2\"]');if(!d.open)d.querySelector('summary').click()}")
    # A. empezar por el contador: 4 personas de 1 a 12 → 4 filas en el sorteo, con el 4 pintado de 01:00 a 11:45
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(400); abrir()
    pg.fill('#tdNuevoH', '01:00 a 12:00'); pg.fill('#tdNuevoN', '4'); pg.press('#tdNuevoN', 'Enter'); pg.wait_for_timeout(500)
    print('A contador primero'); igual('05', 'crear'); assert V(CONT) == {'01:00 A 12:00': 4}
    pint = V("()=>[...document.querySelectorAll('#contador .vu>i')].map((i,s)=>i.textContent==='4'?s:-1).filter(s=>s>=0)"); assert pint == list(range(4, 48)), pint
    pg.click('[data-tdp="01:00 A 12:00"]'); pg.wait_for_timeout(300); igual('05', '+'); assert V(CONT)['01:00 A 12:00'] == 5
    pg.click('#bDeshacer'); pg.wait_for_timeout(300); igual('05', 'deshacer'); assert V(CONT)['01:00 A 12:00'] == 4
    i = pg.locator('[data-tdh="01:00 A 12:00"]'); i.fill('02:00 A 12:00'); i.dispatch_event('change'); pg.wait_for_timeout(400); igual('05', 'cambiar horario')
    # B. empezar por el sorteo en otro día: escribir horario, y ubicación automática sin haber tocado el contador
    pg.click('[data-dia="06"]'); pg.wait_for_timeout(400); print('B sorteo primero')
    r = V("()=>__APP.rec.dias['06'].filas.findIndex(f=>!f.fijo&&f.marca!=='ANTERIOR')")
    h = pg.locator(f'#tablero .fila[data-r="{r}"] [data-campo="horario"]'); h.fill('05:00 A 13:00'); h.dispatch_event('change'); pg.wait_for_timeout(400); abrir(); igual('06', 'horario a mano')
    # un vuelo puesto a mano en una fila sin horario: el turno sale solo y el contador lo muestra
    V("()=>{const v=__acciones.val('06'),p=v.pendientes[0];__acciones.cambio('06',dd=>{const f=dd.filas.find(x=>!x.fijo&&!x.horario&&!x.marca);f.asig.push({fid:p.fid,k:p.k});f.horAuto=true})}"); pg.wait_for_timeout(400); igual('06', 'vuelo arrastrado')
    V("async()=>{await __acciones.ubicarVuelosDia('06',12)}"); pg.click('[data-dia="07"]'); pg.click('[data-dia="06"]'); pg.wait_for_timeout(500); abrir(); igual('06', 'ubicación automática')
    assert V("()=>__acciones.val('06').pendientes.length") == 0 and pg.locator('#contador .dif i.fa').count() == 0
    # C. ir y volver: borrar el horario en el sorteo lo quita del contador
    h = pg.locator('#tablero .fila [data-campo="horario"]').first; h.fill(''); h.dispatch_event('change'); pg.wait_for_timeout(400); igual('06', 'borrar horario')
    # D. mismas columnas y misma hora: al mover uno se mueve el otro
    x = "s=>document.querySelector(s+' .eje .h').getBoundingClientRect().left"
    V("()=>{document.querySelector('#contador').scrollLeft=960}"); pg.wait_for_timeout(200); assert V("()=>document.querySelector('#tablero').scrollLeft") == 960 and V(x, '#contador') == V(x, '#tablero')
    V("()=>{document.querySelector('#tablero').scrollLeft=480}"); pg.wait_for_timeout(200); assert V("()=>document.querySelector('#contador').scrollLeft") == 480
    # un clic en una barra de la gráfica lleva los dos a esa hora
    pg.click('#planDia [data-cds="80"]'); pg.wait_for_timeout(1500); a, c = V("()=>[document.querySelector('#tablero').scrollLeft,document.querySelector('#contador').scrollLeft]"); print('  a las 20:00:', a, c); assert a > 2500 and abs(a - c) <= 2
    # E. puestos fijos: en el mismo contador, suman en el total del día, no cubren vuelos y sus horas entran en la grasa como ocupadas
    g0 = V("()=>document.querySelector('#bGrasa').textContent"); vue0 = V("()=>document.querySelectorAll('#contador .ct-pie .ct-f')[1].textContent")
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    for bt, a, z in (('#bAddPerc', '22:00', '10:00'), ('#bAddCarga', '06:00', '14:00')):
        pg.click(bt); pg.wait_for_timeout(200); n = pg.locator('#tFijos tr[data-f]').count(); fx = lambda k: f'#tFijos tr[data-f="{n - 1}"] [data-k="{k}"]'
        for k, v in (('inicio', a), ('fin', z)): pg.fill(fx(k), v); pg.dispatch_event(fx(k), 'change'); pg.wait_for_timeout(200)
    pg.click('[data-dia="06"]'); pg.wait_for_timeout(500); abrir(); igual('06', 'con puestos fijos')
    fj = pg.locator('#contador .ct-f.fj').all_inner_texts(); print('  fijos:', [t.split('\n')[:3] for t in fj]); assert len(fj) == 3      # percnota del día 5, carga y percnota de hoy
    g1 = V("()=>document.querySelector('#bGrasa').textContent"); print('  grasa:', g0, '→', g1)
    h_ = lambda t: float(t.split(' h')[0].replace(',', '.')); pc = lambda t: float(t.split(', ')[1].split(' %')[0]); assert h_(g0) == h_(g1) and pc(g1) < pc(g0)
    assert V("()=>document.querySelectorAll('#contador .ct-pie .ct-f')[1].textContent") == vue0
    # F. la proyección congelada deja ver el contador sin tocarlo; el día vacío no falla
    V("()=>{__APP.dia='15';__acciones.render()}"); pg.wait_for_timeout(300); abrir(); assert V(CUADRA) and pg.locator('#contador .vu').count() == 0
    # G. todos los días del mes abren sin error
    for d in range(1, 31): V("d=>{__APP.dia=d;__acciones.render()}", f'{d:02d}')
    print('errores', err); assert not err; b.close()
print('ok')
