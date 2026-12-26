# Copiar un día del mismo día de la semana anterior: cuadrito compartido, turno automático, personas, noche anterior y cuadritos ajustados.
import os
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(500)
    pg.set_input_files('#fManning',APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(3000)
    def arma(d):
        pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(400); pg.click('#bAutoV'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim')
        pg.wait_for_function("()=>/Así quedó el día/.test((document.querySelector('#dlg')||{}).textContent||'')",timeout=90000); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(500)
    def copia(d,i=1):
        pg.click(f'[data-dia="{d}"]'); pg.wait_for_timeout(300); pg.click('#plCopiar'); pg.wait_for_timeout(600)
        t=''
        if pg.evaluate("document.querySelector('#dlg').open"): t=pg.locator('#dlgCuerpo').inner_text(); pg.locator('#dlgPie button').nth(i).click(); pg.wait_for_timeout(700)
        return t
    arma('02'); arma('05'); arma('04')
    # 1. lunes 9: todos los vuelos siguen; con cuadritos compartidos en el origen no puede quedar nada pendiente
    comp=pg.evaluate("()=>{const v=__acciones.val('02');let n=0;for(const f of __APP.rec.dias['02'].filas){const ps=f.asig.map(a=>v.piezas[a.fid].find(x=>x.k===a.k));ps.forEach((p,i)=>ps.forEach((q,j)=>{if(i<j&&Math.min(p.fin,q.fin)>=Math.max(p.ini,q.ini))n++}))}return n}")
    copia('09'); assert comp>0 and pg.evaluate("()=>__acciones.val('09').pendientes.length")==0; assert pg.evaluate("()=>__acciones.choquesDia('09').length")==0
    # 2. miércoles 11: con cambios de hora el turno automático se mueve y ninguna posición queda fuera de su turno
    copia('11'); f=pg.evaluate("()=>{const v=__acciones.val('11');return [v.pendientes.length,Object.values(v.infoV).reduce((n,x)=>n+x.fueraTurno,0),__APP.rec.dias['11'].filas.filter(f=>f.horAuto).length]}"); print('día 11',f); assert f[0]<=6 and f[1]==0 and f[2]>20
    # 3. cuadritos ajustados y personas: volver a copiar no desconecta a nadie
    pg.evaluate("()=>{const f=__APP.rec.dias['05'].filas.find(f=>f.asig.length&&!f.fijo),a=f.asig[0];__acciones.ajustarPosicion('05',a.fid,a.k,'antes|1')}")
    copia('12'); assert pg.evaluate("()=>Object.keys(__APP.rec.ajustes).filter(k=>k.startsWith('12|')).length")==1
    n=pg.evaluate("()=>{const fs=__APP.rec.dias['12'].filas.filter(f=>f.horario&&!f.marca);__APP.reglas.personas={CLO:fs.map((f,i)=>({id:'p'+i,nombre:'P'+i,tipos:['TODO'],cedula:''+i}))};__APP.rec.prog={celdas:{}};fs.forEach((f,i)=>__APP.rec.prog.celdas['p'+i]={'2026-11-12':{fila:f.id}});return fs.length}")
    ok="()=>{const ids=new Set(__APP.rec.dias['12'].filas.map(f=>f.id));return Object.values(__APP.rec.prog.celdas).filter(c=>ids.has(c['2026-11-12'].fila)).length}"
    copia('12'); assert pg.evaluate(ok)==n; assert not pg.evaluate("()=>__APP.rec.armado.dias['12'].personas.length")
    # una fila con otro horario: esa persona se avisa
    pg.evaluate("()=>{const f=__APP.rec.dias['12'].filas.find(f=>f.horAuto);f.horario='03:33 A 09:33'}"); copia('12'); assert pg.evaluate(ok)==n-1 and pg.evaluate("()=>__APP.rec.armado.dias['12'].personas.length")==1
    pg.click('#bDeshacer'); pg.wait_for_timeout(600); assert pg.evaluate(ok)==n
    # 4. la noche anterior: avisa y ofrece copiar los dos días
    pg.evaluate("()=>{const v=__APP.rec.vuelos['06'].find(v=>/7511/.test(v.codigo));const A=__acciones;const f=A.diaDe('05',__APP.rec.dias).filas.find(f=>!f.horario&&!f.fijo&&!f.marca);A.cambio('05',()=>{f.horario='20:00 A 04:00'});A.cambio('06',d=>{d.filas.find(x=>x.marca==='ANTERIOR').asig.push({fid:v.id,k:1})});const x=A.diaDe('12',__APP.rec.dias);x.filas=[]}")
    t=copia('13',2); assert 'todavía no está armado' in t and '7511' in t
    assert pg.evaluate("()=>[__APP.rec.armado.dias['13'].noCaben.length,__APP.rec.dias['13'].filas.filter(f=>f.marca==='ANTERIOR'&&f.asig.length).length]")==[0,1]
    print('errores',err); b.close()
