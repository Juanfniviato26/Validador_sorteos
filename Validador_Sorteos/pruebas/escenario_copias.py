"""Escenario común de las pruebas de copias de la operación (parejas, contado, programación de la operación y cruce).
Arma, dentro de la página, una copia del sorteo (días 05 y 06) y una de la programación tal como se exportan,
les hace cambios conocidos y las deja enlazadas para que el escáner las lea.

Cada prueba pide su nivel; cada nivel suma cambios al anterior:
  1 parejas: horario cambiado, cuadritos cambiados, fila borrada y fila de apoyo insertada (sorteo);
             BELTRAN ausente, DIAZ borrada y una persona nueva insertada (programación).
  2 contado: + la proyección con ACOSTA 05:00 A 13:00 y BELTRAN 14:00 A 22:00 el día 5; ACOSTA pasa al turno de BELTRAN.
  3 oper:    + nombre corto en el sorteo; CASTRO 8 días seguidos de 12 h; ACOSTA con 7 h de descanso.
  4 cruce:   + ESCOBAR en el personal, LUIS CASTRO confirmado, LINDA ESCOBAR repetida y CASTRO con el horario de su fila.
"""
NIVELES = {'parejas': 1, 'contado': 2, 'oper': 3, 'cruce': 4}


def prep(nombre):
    n = NIVELES[nombre]
    si = lambda nivel, txt: txt if n >= nivel else ''
    return """async()=>{
  const A=__acciones;
  __APP.reglas.personas ||= {}; __APP.reglas.personas['CLO']=[
    {id:'a',nombre:'ACOSTA LINARES KATIA',cedula:'101',tipos:['TODO']},{id:'b',nombre:'BELTRAN RUIZ ANA',cedula:'102',tipos:['TODO']},
    {id:'c',nombre:'CASTRO PEÑA LUIS',cedula:'103',tipos:['TODO']},""" + si(4, "{id:'e',nombre:'ESCOBAR SOLIS LINDA',cedula:'105',tipos:['TODO']},") + """{id:'d',nombre:'DIAZ MORA EVA',cedula:'104',tipos:['TODO']}];
  await A.libroProg();
""" + si(2, """  const cel=__APP.rec.prog.celdas; cel['a']={'2026-11-05':{t:'05:00 A 13:00'}}; cel['b']={'2026-11-05':{t:'14:00 A 22:00'}};
""") + si(4, """  const fB=__APP.rec.dias['05'].filas.find(f=>{const t=__prog.tiempos(f.horario);return t&&Math.abs(t.ini-840)<=30&&Math.abs(t.fin-1320)<=30});
  if(fB) cel['b']['2026-11-05']={fila:fB.id};                                       // BELTRAN tiene un turno del sorteo: su nombre sale en esa fila
""") + """  // sorteo: copia de los días 05 y 06 tal como se exportan
  const wb=new ExcelJS.Workbook(); await wb.xlsx.load(await A.libroSorteo(['05','06'], false));
  const ws=wb.worksheets.find(w=>/^0?5$/.test(w.name));
  let hc=null, cc=null; ws.getRow(1).eachCell((c,i)=>{ const u=String(c.value).toUpperCase(); if(u==='HORARIOS') hc=i; if(u==='CONCECUTIVO') cc=i; });
  const filaDe=con=>{ for(let r=2;r<=ws.rowCount;r++) if(String(ws.getRow(r).getCell(cc).value)===String(con)) return r; };
  const r3=filaDe(3), r8=filaDe(8);
  window.__antes3 = String(ws.getRow(r3).getCell(hc).value);
  ws.getRow(r3).getCell(hc).value='06:00 A 14:00';                         // horario cambiado
""" + si(3, """  let cNomS=null; ws.getRow(1).eachCell((c,i)=>{ if(String(c.value).toUpperCase()==='NOMBRE') cNomS=i; });
  ws.getRow(r3).getCell(cNomS).value='KATIA ACOSTA';                       // nombre corto en el sorteo de la operación
""") + si(4, """  ws.getRow(filaDe(6)).getCell(cNomS).value='LUIS CASTRO';                 // confirmado. BELTRAN queda en su fila de la proyección (14:00 A 22:00) con AUS en la programación
  window.__hor6 = String(ws.getRow(filaDe(6)).getCell(hc).value);
  ws.getRow(filaDe(7)).getCell(cNomS).value='LINDA ESCOBAR'; ws.getRow(filaDe(9)).getCell(cNomS).value='LINDA ESCOBAR';   // repetida
""") + """  ws.getRow(r3).getCell(hc+1+60).value='9999';                              // un cuadrito cambiado (15:00)
  ws.getRow(r8).getCell(hc+1+20).value='CARGA';                             // otro cuadrito (05:00)
  const r10=filaDe(10); ws.spliceRows(r10,1);                               // fila borrada
  ws.spliceRows(filaDe(5),0,[]);                                            // fila insertada en el medio (apoyo)
  const rn=filaDe(4)+1; ws.getRow(rn).getCell(cc).value='APOYO'; ws.getRow(rn).getCell(hc).value='08:00 A 12:00';
  const bufS=await wb.xlsx.writeBuffer();
  // programación: copia tal como se exporta, con cambios
  const wp=new ExcelJS.Workbook(); await wp.xlsx.load(await A.libroProg());
  const sp=wp.worksheets[0]; let cN=null; sp.getRow(2).eachCell((c,i)=>{ if(String(c.value).trim().toUpperCase()==='APELLIDOS Y NOMBRE') cN=i; });
  let c5=null; sp.getRow(1).eachCell((c,i)=>{ if(c.value instanceof Date && c.value.toISOString().slice(0,10)==='2026-11-05') c5=i; });
  const filaP=n=>{ for(let r=3;r<=sp.rowCount;r++) if(String(sp.getRow(r).getCell(cN).value||'').includes(n)) return r; };
  sp.getRow(filaP('BELTRAN')).getCell(c5).value='AUS 01:00 A 12:00';       // ausente
""" + si(2, """  sp.getRow(filaP('ACOSTA')).getCell(c5).value='14:00 A 22:00';            // ACOSTA cambia al turno de BELTRAN
""") + """  sp.spliceRows(filaP('DIAZ'),1);                                          // persona borrada
  sp.spliceRows(filaP('BELTRAN'),0,[]);                                    // persona insertada antes de BELTRAN
  const rp=filaP('ACOSTA')+1; sp.getRow(rp).getCell(2).value='999'; sp.getRow(rp).getCell(cN).value='NUEVA PERSONA'; sp.getRow(rp).getCell(c5).value='05:00 A 13:00';
""" + si(3, """  const colD=d=>{ let c=null; sp.getRow(1).eachCell((x,i)=>{ if(x.value instanceof Date && x.value.toISOString().slice(0,10)===`2026-11-${String(d).padStart(2,'0')}`) c=i; }); return c; };
  for (let d=10; d<=17; d++) sp.getRow(filaP('CASTRO')).getCell(colD(d)).value='05:00 A 17:00';   // 8 días seguidos de 12 h
  sp.getRow(filaP('ACOSTA')).getCell(colD(20)).value='14:00 A 22:00'; sp.getRow(filaP('ACOSTA')).getCell(colD(21)).value='05:00 A 13:00';   // 7 h de descanso
""") + si(4, """  sp.getRow(filaP('CASTRO')).getCell(colD(5)).value=window.__hor6;
""") + """  const bufP=await wp.xlsx.writeBuffer();
  window.__mod=(window.__mod||1000)+1;
  const mk=(b,name)=>({ name, async queryPermission(){return 'granted'}, async getFile(){ return new File([b], name, {lastModified: window.__mod}); } });
  A.OPER.cargado=__APP.rec.clave; A.OPER.h.sorteo=mk(bufS,'S.xlsx'); A.OPER.h.prog=mk(bufP,'P.xlsx');
  return [await A.leerCopia('sorteo',true,true), await A.leerCopia('prog',true,true)];
}"""
