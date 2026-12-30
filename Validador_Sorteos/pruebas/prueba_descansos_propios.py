# Ubicar turnos no agrega descansos: los D los pone el usuario (a mano o con "Poner descansos"). Entre un descanso y el
# siguiente se reparten los turnos parejo, y quien queda sin turno conserva la casilla vacía.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
gente = [{'id': f'p{i}', 'nombre': f'PERSONA {i}', 'cedula': str(100 + i), 'tipos': ['CARGA'], 'cursos': []} for i in range(8)]
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1366, 'height': 768}); err = []; pg.on('pageerror', lambda e: err.append(str(e))); V = pg.evaluate
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(600); pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo_nov.xlsx')); pg.wait_for_timeout(3000)
    # cuatro turnos diarios para ocho personas: sobran días sin turno. Cada quien con su D escrito a mano cada 7 días
    V("""l=>{__APP.reglas.personas={CLO:l};const D=__APP.rec.dias;for(const d in D)D[d].filas=[0,1,2,3].map(i=>({id:'x'+d+i,marca:'',estado:'',horario:i<2?'06:00 A 14:00':'14:00 A 22:00',asig:[],texto:{},fijo:{tipo:'CARGA',clave:'x'+i,id:'x'+i,etiqueta:'CARGA',cubre:'*'}}));
      __APP.dia='PROG';__acciones.render();l.forEach((p,i)=>{for(let d=1+i%7;d<=30;d+=7)__prog.ponerCelda(p.id,'2026-11-'+String(d).padStart(2,'0'),{t:'D'})});__acciones.render()}""", gente)
    EST = "()=>{const o={};for(const p of __prog.personas()){const x={D:[],auto:0,turnos:0,vacios:0};for(let d=1;d<=30;d++){const i='2026-11-'+String(d).padStart(2,'0'),c=((__APP.rec.prog.celdas||{})[p.id]||{})[i]||{};if(c.t==='D'){x.D.push(d);if(c.auto)x.auto++}else if(c.fila)x.turnos++;else x.vacios++}o[p.id]=x}return o}"
    antes = V(EST)
    for nombre, js in (('rápido', "()=>{__prog.ubicarPersonas()}"), ('mejor', "async()=>{await __prog.ubicarOptimo(20)}")):
        V(js); e = V(EST); t = [x['turnos'] for x in e.values()]; v = [x['vacios'] for x in e.values()]; print(nombre, 'turnos', t, 'vacíos', v)
        assert all(e[k]['D'] == antes[k]['D'] and e[k]['auto'] == 0 for k in e), 'cambió los descansos'
        assert sum(t) == 120 and max(v) - min(v) <= 2, (sum(t), v)
        rojos = V("()=>Object.values(__prog.validarProg().celdas).flatMap(c=>c.al).filter(a=>a[0]==='rojo')"); assert not rojos, rojos
        # 24 h libres también alrededor de un día vacío
        corto = V("()=>{const m=[];const C=__prog.columnasProg();for(const p of __prog.personas()){let u=null;C.forEach((i,k)=>{const x=__prog.infoCelda(p.id,i);if(x.t){if(u&&k-u.k===2&&(2880+x.t.ini-u.t.fin)<1440)m.push([p.id,i]);u={k,t:x.t}}})}return m}"); assert not corto, corto
    # quien quedó sin turno está disponible, no descansando
    s = V("()=>{const x=__prog.validarProg().porDia['2026-11-10'];return [x.turno,x.desc,x.disp]}"); print(s); assert s[0] == 4 and s[1] + s[2] == 4 and s[2] > 0
    # sin ningún descanso puesto tampoco agrega D ni pasa de 7 días seguidos
    V("()=>{__APP.rec.prog.celdas={}}"); V("async()=>{await __prog.ubicarOptimo(20)}"); e = V(EST); assert all(not x['D'] for x in e.values()); assert not V("()=>Object.values(__prog.validarProg().celdas).flatMap(c=>c.al).filter(a=>a[0]==='rojo')")
    print('errores', err); assert not err; b.close()
print('ok')
