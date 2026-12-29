# Un solo lector y un solo juego de reglas en Programación y Auditoría: cursos, 42 h, día 7 y 8, límites de la ficha,
# DESCANSO, "6 A 14", vacaciones en la equidad, filas sin nombre y noche entre meses.
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); DAT=APP+'/pruebas/datos/'
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(500)
    # noche del 31 de octubre → 1 de noviembre
    pg.set_input_files('#fManning',DAT+'manning_clo.xlsx'); pg.wait_for_timeout(3000)
    pg.evaluate("()=>{const f=__APP.rec.dias['31'].filas.find(f=>!f.horario&&!f.fijo);__acciones.cambio('31',()=>{f.horario='20:00 A 04:00'})}"); pg.wait_for_timeout(1200)
    pg.set_input_files('#fManning',DAT+'manning_clo_nov.xlsx'); pg.wait_for_timeout(3500)
    N="()=>__APP.rec.dias['01'].filas.filter(f=>f.marca==='ANTERIOR').map(f=>f.horario)"; assert pg.evaluate(N)==['20:00 A 04:00']
    pg.evaluate("()=>{__APP.reglas.progCfg=Object.assign({},__APP.reglas.progCfg,{porSemana:true});__APP.reglas.personas={CLO:['a','b','c','d'].map((x,i)=>({id:x,nombre:x.toUpperCase()+' UNO',cedula:''+i,tipos:[i===3?'SUPERVISOR':'TODO']}))};__APP.rec.prog={celdas:{a:{},b:{},c:{},d:{}}}}")
    # textos: mismas horas en las dos pantallas
    T={'CEA':(8,480,1020),'AVSEC':(8,480,1020),'MMP':(8,480,1020),'05:00 A 13:00 || CURSO DE JA DE 13 A 17':(12,300,1020),'CURSO DE COPA DE 13 A 17 || CURSO DE JA DE 8 A 12':(8,480,1020),
       'CURSO DE JA DE 13 A 17':(4,780,1020),'6 A 14':(8,360,840),'06:00 A 14:00':(8,360,840),'CAP 13:00 17:00 // 22:00 A 10:00':(16,780,2040),'05:30 A 09:00 || CURSO DE COPA DE 8 A 12':(7.5,330,720)}
    for t,(h,i,f) in T.items():
        r=pg.evaluate("t=>{const p=__prog.leerDia(t),m=__acciones.metricasProg({'2026-11-05':t},['2026-11-05']);return [p.t.dur/60,p.t.ini,p.t.fin,m.horas,m.maxSeg,m.mal.length]}",t); print(t,r)
        assert r[:5]==[h,i,f,h,1] and r[5]==(1 if t.startswith(('CAP','05:30')) else 0),(t,r)
    for t in ['D','DESCANSO','LIBRE','COMPENSATORIO']: assert pg.evaluate("t=>__prog.leerDia(t).clase",t)=='descanso'
    A="(k)=>{const V=__prog.validarProg();return V.cols.flatMap(i=>V.celdas[k+'|'+i].al.map(a=>[+i.slice(8),a[0],a[1]]))}"
    pon=lambda k,d: pg.evaluate("([k,d])=>{__APP.rec.prog.celdas[k]=Object.fromEntries(Object.entries(d).map(([n,t])=>['2026-11-'+n.padStart(2,'0'),{t}]))}",[k,{str(a):b for a,b in d.items()}])
    # 42 h: seis días de 10 h; avisa desde que se pasa
    pon('a',{d:'08:00 A 18:00' for d in range(2,8)}); r=pg.evaluate(A,'a'); print(r); assert [x[0] for x in r if '42' in x[2] and x[1]=='rojo']==[6,7]
    # día 7 amarillo, 8 rojo; en la auditoría igual
    dias={d:'08:00 A 12:00' for d in range(9,17)}; pon('b',dias); r=pg.evaluate(A,'b'); print(r); assert [(x[0],x[1]) for x in r]==[(15,'amarillo'),(16,'rojo')]
    AU="(d)=>{const c={};for(const [k,t] of Object.entries(d))c['2026-11-'+k.padStart(2,'0')]=t;const cols=Object.keys(__APP.rec.vuelos).sort().map(x=>'2026-11-'+x);const f=__acciones.datosAuditoria('CLO',{mes:'2026-11',cols,filas:[{r:3,nombre:'B',cedula:'1',grupo:'AGENTE DE VUELO',celdas:c}]}).filas[0];return {rojo:f.rojo,amar:f.amar,mk:f.marcas,s:[...f.suaves]}}"
    r=pg.evaluate(AU,{str(k):v for k,v in dias.items()}); print(r); assert r['s']==['2026-11-15'] and r['mk']['2026-11-16']=='días seguidos' and any('8 días' in x for x in r['rojo'])
    r=pg.evaluate(AU,{str(k):v for k,v in dias.items() if k<16}); assert not r['rojo'] and any('7 días' in x for x in r['amar'])
    # límites de la ficha: descanso de 36 h y supervisores 5x1
    pg.evaluate("()=>{__APP.reglas.aud={CLO:{modo:1,limites:{descansoD:36,supDias:5}}}}")
    pon('c',{10:'14:00 A 22:00',11:'D',12:'05:00 A 13:00'}); r=pg.evaluate(A,'c'); assert any('36 h' in x[2] for x in r); pon('d',{d:'08:00 A 12:00' for d in range(9,16)}); r=pg.evaluate(A,'d'); assert [(x[0],x[1]) for x in r]==[(14,'amarillo'),(15,'rojo')]
    pg.evaluate("()=>{__APP.reglas.aud={}}")
    # turno más curso escrito a mano: cuenta para la persona, no ocupa el turno del sorteo
    pg.evaluate("()=>{const f=__APP.rec.dias['18'].filas.find(f=>!f.horario&&!f.fijo);__acciones.cambio('18',()=>{f.horario='05:00 A 13:00'})}")
    pon('c',{18:'05:00 A 13:00 || CURSO DE JA DE 13 A 17'}); assert pg.evaluate("()=>__prog.validarProg().pendientes['2026-11-18'].length")==1; assert pg.evaluate(A,'c')==[]
    # equidad sin contar vacaciones, y filas sin nombre
    r=pg.evaluate("""()=>{const mk=(n,v)=>{const c={};for(let i=1;i<=30;i++){const k='2026-11-'+String(i).padStart(2,'0');c[k]=v&&i<=14?'VACACIONES':i%7===0?'D':'08:00 A 15:00'}return {r:3,nombre:n,cedula:n,grupo:'AGENTE DE VUELO',celdas:c}};
      return __acciones.datosAuditoria('CLO',{mes:'2026-11',cols:Object.keys(__APP.rec.vuelos).sort().map(d=>'2026-11-'+d),filas:[mk('1'),mk('2'),mk('3',1)]}).filas.map(f=>f.equidad)}"""); assert r==['Parejo']*3
    import base64; x=base64.b64encode(open(DAT+'prog_real.xlsx','rb').read()).decode()
    r=pg.evaluate("async b=>{const wb=new ExcelJS.Workbook();await wb.xlsx.load(Uint8Array.from(atob(b),c=>c.charCodeAt(0)));const D=__prog.leerProgOperacion(wb,null);return [D.filas.length,D.filas.filter(f=>!f.nombre).length,D.control.avisos.map(a=>a.txt).filter(t=>/sin nombre/.test(t))]}",x); print(r); assert r[0]==57 and r[1]==0 and r[2]
    print('errores',err); assert not err; b.close()
