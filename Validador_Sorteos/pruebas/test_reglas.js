const ExcelJS=require('exceljs'); const SC=require('../src/01_nucleo.js');
(async()=>{
 const wb=new ExcelJS.Workbook(); await wb.xlsx.readFile(require('path').join(__dirname,'datos','manning_clo.xlsx'));
 const filas=[]; wb.worksheets[0].eachRow({includeEmpty:true},(row,r)=>{filas[r-1]=row.values.slice(1)});
 const {meses}=SC.leerManning(filas); const vpd=meses['2026-10'].CLO;
 const archivo={}; for(const [d,l] of Object.entries(vpd)) for(const v of l) archivo[v.id]=v.need.join(',');
 const est=SC.aplicarReglas(vpd,'CLO',SC.REGLAS_DEFECTO); console.log(est);
 // comparar necesidad por regla vs archivo (vuelos con regla, no excluidos)
 let igual=0,dif=0; const ej=[];
 for(const l of Object.values(vpd)) for(const v of l){ if(v.excluido||v.origenNeed!=='regla') continue;
   if(v.need.join(',')===archivo[v.id]) igual++; else { dif++; if(ej.length<6) ej.push([v.codigo,v.proyecto,v.destino,v.etdTxt,
     v.need.map((x,s)=>x?`${SC.hhmm(s*15)}:${x}`:'').filter(Boolean).join(' '), archivo[v.id].split(',').map((x,s)=>+x?`${SC.hhmm(s*15)}:${x}`:'').filter(Boolean).join(' ')]); } }
 console.log('igual al archivo',igual,'distinto',dif); ej.forEach(e=>console.log(e));
 console.log(['180-0:4','195-105:2|105-0:4','300-270:1|270-240:2|240-120:5|120-90:9|90-0:15','250-0:13','195-60:2|120-0:5','abc'].map(t=>SC.explicarTramos(t).texto));
})();
