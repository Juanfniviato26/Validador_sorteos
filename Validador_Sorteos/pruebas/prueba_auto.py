# Ubicar vuelos automáticamente: todas las posiciones por asignar quedan en turnos de máximo 12 h, sin vuelos en medio
# de otro y con montajes de 15 min solo sobre vuelos de 3+ posiciones. Lo puesto a mano no se toca.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos'); SAL = os.path.join(AQUI, 'salidas')
os.makedirs(SAL, exist_ok=True)
REVISAR = """(d)=>{const vs=Object.fromEntries(__APP.rec.vuelos[d].map(v=>[v.id,v]));const v=__acciones.val(d);const out=[];
  __APP.rec.dias[d].filas.forEach((f,r)=>{if(f.fijo||!f.horAuto)return;const ps=f.asig.map(a=>v.piezas[a.fid].find(p=>p.k===a.k)).filter(Boolean).sort((a,b)=>a.ini-b.ini);
    const h=f.horario;const a=+h.slice(0,2)*60+ +h.slice(3,5),z=+h.slice(-5,-3)*60+ +h.slice(-2);const dur=((z-a)%1440+1440)%1440;
    let mal=[];for(let i=1;i<ps.length;i++){const x=ps[i-1],y=ps[i];const pos=fid=>Math.max(...vs[fid].need);
      if(y.ini<x.fin)mal.push('encima');else if(y.ini===x.fin&&pos(x.fid)<3&&pos(y.fid)<3)mal.push('15min sobre 1-2 pos');}
    out.push({r,h,dur,n:ps.length,mal})});return out}"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1500, 'height': 950})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto('file://' + os.path.join(os.path.dirname(AQUI), 'Validador_Sorteos.html')); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(600)
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_bog.xlsx')); pg.wait_for_timeout(4000)
    d = pg.evaluate("()=>Object.keys(__APP.rec.vuelos).sort()[4]")
    pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(300)
    # una fila hecha a mano antes: no se debe tocar
    man = pg.evaluate(f"""()=>{{const v=__acciones.val('{d}');const p=v.pendientes[0];__acciones.cambio('{d}',dd=>{{const f=dd.filas.find(f=>!f.fijo&&!f.marca);f.horario='00:00 A 23:45';f.asig.push({{fid:p.fid,k:p.k}})}});return __APP.rec.dias['{d}'].filas.find(f=>f.horario==='00:00 A 23:45').id}}""")
    n0 = pg.evaluate(f"()=>__acciones.piezasAuto('{d}').length"); print('posiciones por asignar:', n0)
    pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
    pg.wait_for_function("()=>[...document.querySelectorAll('.toast')].some(t=>/ubicadas/.test(t.textContent))", timeout=60000)
    print('aviso:', [t for t in pg.locator('.toast').all_inner_texts() if 'ubicadas' in t])
    pend = pg.evaluate(f"()=>__acciones.val('{d}').pendientes.length"); print('pendientes después:', pend); assert pend == 0
    rev = pg.evaluate(REVISAR, d)
    durs = sorted(x['dur'] / 60 for x in rev)
    print('turnos:', len(rev), '| horas:', durs)
    assert all(420 <= x['dur'] <= 720 for x in rev), rev
    assert not [x for x in rev if x['mal']], [x for x in rev if x['mal']]
    assert pg.evaluate(f"()=>__APP.rec.dias['{d}'].filas.find(f=>f.id==='{man}').asig.length") == 1
    vz = pg.evaluate(f"()=>{{const ps=__acciones.piezasAuto('{d}');return ps.length}}")
    pg.screenshot(path=os.path.join(SAL, 'auto_dia.png'))
    # deshacer quita todo lo ubicado
    pg.click('#bDeshacer'); pg.wait_for_timeout(500)
    print('deshacer, pendientes:', pg.evaluate(f"()=>__acciones.val('{d}').pendientes.length")); assert pg.evaluate(f"()=>__acciones.val('{d}').pendientes.length") == n0
    # partidos y part time activos (configuración de la base en Reglas)
    pg.click('[data-dia="REG"]'); pg.wait_for_timeout(300)
    def poner(k, v):
        el = pg.locator(f'[data-ta="{k}"]')
        if isinstance(v, bool): el.set_checked(v)
        else: el.fill(str(v)); el.dispatch_event('change')
        pg.wait_for_timeout(100)
    poner('partido.activo', True); poner('partido.cantidad', 3); poner('partime.activo', True); poner('partime.cantidad', 3)
    pg.click('#bGuardarTA'); pg.wait_for_timeout(200)
    pg.check('[data-tab="CLO"]'); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(400)
    print('guardado en:', sorted(pg.evaluate("()=>Object.keys(__APP.reglas.turnosAuto)")))
    assert sorted(pg.evaluate("()=>Object.keys(__APP.reglas.turnosAuto)")) == ['BOG', 'CLO']
    print('config:', pg.evaluate("()=>JSON.stringify(__APP.reglas.turnosAuto)"))
    pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(300)
    import time; t0 = time.time()
    res = pg.evaluate(f"async()=>{{const r=await __acciones.ubicarVuelosDia('{d}',12);return r}}"); print('con partidos y part time:', res, f'{time.time()-t0:.1f}s')
    filas = pg.evaluate(f"""()=>{{const v=__acciones.val('{d}');return __APP.rec.dias['{d}'].filas.filter(f=>f.horAuto).map(f=>{{
      const ps=f.asig.map(a=>v.piezas[a.fid].find(p=>p.k===a.k)).sort((a,b)=>a.ini-b.ini);return {{h:f.horario,pt:f.estado==='PT',partido:!!f.horPartido,ps:ps.map(p=>[p.ini,p.fin])}}}})}}""")
    def mins(t): return int(t[:2]) * 60 + int(t[3:5])
    for f in filas:
        hs = [mins(x) for x in __import__('re').findall(r'\d\d:\d\d', f['h'])]
        if f['partido']:
            assert len(hs) == 4, f
            t1 = (hs[1] - hs[0]) % 1440; t2 = (hs[3] - hs[2]) % 1440; pausa = (hs[2] - hs[1]) % 1440
            assert t1 >= 240 and t2 >= 240 and t1 + t2 <= 720 and 300 - 30 <= pausa <= 360 + 30, (f, t1, t2, pausa)
        elif f['pt']: assert 240 <= (hs[1] - hs[0]) % 1440 <= 360, f
        else: assert 420 <= (hs[1] - hs[0]) % 1440 <= 720, f
    print('ejemplos:', [f['h'] for f in filas if f['partido']][:3], [f['h'] for f in filas if f['pt']][:3])
    assert pg.evaluate(f"()=>__acciones.val('{d}').pendientes.length") == 0
    assert res['partidos'] <= 3 and res['partime'] <= 3
    # partido: dos turnos con 5,5 h de pausa se juntan en uno; el horario sale en dos tramos de mínimo 4 h
    r = pg.evaluate("""async()=>{const A={tipo:'normal',piezas:[{ini:20,fin:31}]},B={tipo:'normal',piezas:[{ini:58,fin:69}]},C={tipo:'normal',piezas:[{ini:40,fin:60}]};
      const out=await __acciones.juntarPartidos([A,B,C],{minTramo:4,pausaMin:5,pausaMax:6,maxHoras:12,cantidad:2});return out.map(c=>c.tipo+':'+c.piezas.length)}""")
    print('juntar partidos:', r); assert sorted(r) == ['normal:1', 'partido:2'], r
    pg.evaluate(f"()=>__acciones.cambio('{d}',dd=>{{dd.filas.forEach(f=>{{if(f.horAuto){{f.asig=[];}}}})}})"); pg.wait_for_timeout(200)
    h = pg.evaluate(f"""()=>{{const v=__acciones.val('{d}');const ps=[...v.pendientes];
      __acciones.cambio('{d}',dd=>{{const f=dd.filas.find(f=>!f.fijo&&!f.marca&&!f.asig.length&&!f.horario);f.horMin=420;f.horPartido={{minTramo:240,pausaMin:300}};f.horAuto=true;
        const a=ps.find(p=>p.ini<30),b=ps.find(p=>p.ini>a.fin+22);f.asig.push({{fid:a.fid,k:a.k}},{{fid:b.fid,k:b.k}});f.__p=[a.ini,a.fin,b.ini,b.fin]}});
      const f=__APP.rec.dias['{d}'].filas.find(f=>f.horPartido);return f?[f.horario,f.__p]:null}}""")
    print('horario partido:', h); assert h and len(h[0].split(' A ')) == 3
    print('errores', err); assert not err
    b.close()
print('ok')
