# Lee copias de la operación con celdas como las de un Excel real (texto con formato, fórmulas, errores #N/A,
# enlaces, fechas, filas sin nombre) y dibuja TODAS las pantallas y vistas: ninguna debe fallar.
# Nació del aviso "La copia se leyó bien, pero falló al mostrarla" (Comparar del día con persona y turno cambiados).
import os,sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from escenario_copias import prep
from playwright.sync_api import sync_playwright
APP=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
js=prep('cruce')
extra_s="""
  { const rr=filaDe(11)||5; ws.getRow(rr).getCell(hc).value={richText:[{text:'05:00 A '},{font:{bold:true},text:'13:00'}]};
    ws.getRow(filaDe(12)||6).getCell(hc+1+30).value={formula:'1+1',result:2};
    ws.getRow(filaDe(13)||7).getCell(hc+1+31).value={error:'#N/A'};
    ws.getRow(filaDe(14)||8).getCell(cNomS).value={text:'PEPE',hyperlink:'http://x'};
    ws.getRow(filaDe(15)||9).getCell(cNomS).value=null; ws.getRow(ws.rowCount+3).getCell(hc).value='TOTAL'; }
  const bufS=await wb.xlsx.writeBuffer();"""
extra_p="""
  sp.getRow(filaP('CASTRO')).getCell(colD(22)).value={richText:[{text:'05:00 A 13:00'}]};
  sp.getRow(filaP('CASTRO')).getCell(colD(23)).value={formula:'A1',result:'D'};
  sp.getRow(filaP('CASTRO')).getCell(colD(24)).value={error:'#REF!'};
  sp.getRow(filaP('CASTRO')).getCell(colD(25)).value=new Date('2026-11-25T08:00:00Z');
  sp.getRow(filaP('CASTRO')).getCell(colD(26)).value=0.25;
  sp.getRow(filaP('ARANGO')).getCell(cN).value={richText:[{text:'ARANGO JIMENEZ KAROL'}]};
  { const r=sp.rowCount+1; sp.getRow(r).getCell(cN).value='SIN CEDULA'; sp.getRow(r).getCell(colD(5)).value='05:00 A 13:00'; }
  const bufP=await wp.xlsx.writeBuffer();"""
js=js.replace("  const bufS=await wb.xlsx.writeBuffer();",extra_s,1).replace("  const bufP=await wp.xlsx.writeBuffer();",extra_p,1)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); err=[]; pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto('file://'+APP+'/Validador_Sorteos.html'); pg.wait_for_timeout(500)
    pg.set_input_files('#fManning',APP+'/pruebas/datos/manning_clo_nov.xlsx'); pg.wait_for_timeout(4000)
    print('leer', pg.evaluate(js))
    r=pg.evaluate("""async()=>{
      const out=[]; const A=__APP;
      const dias=['AUD','RES','REG','MAN','PROG','NOV','ITI','TRA',...Array.from({length:30},(_,i)=>String(i+1).padStart(2,'0'))];
      const intento=(etq)=>{ try{ document.querySelector('[data-dia="'+A.dia+'"]'); __acciones.render(); }catch(e){ out.push(etq+' :: '+e.message+' :: '+String(e.stack).split('\\n').slice(1,4).join(' | ')); } };
      for(const d of dias){ A.dia=d;
        for(const c of [undefined,'oper','comp']){ A.capa=c;
          if(d==='PROG') for(const pv of [undefined,'cobertura','restricciones']) for(const cp of [undefined,'oper','comp']){ A.progVista=pv; A.capaProg=cp; intento(d+'/'+pv+'/'+cp); }
          else if(d==='RES') for(const rv of ['oper','dias','personal','equidad']){ A.resVista=rv; intento(d+'/'+rv); }
          else intento(d+'/'+c);
          await new Promise(r=>setTimeout(r,30));
        } }
      return out; }""")
    print('fallos', len(r)); print('\n'.join(r[:15])); print('errores', err)
    assert not r and not err
    b.close()
