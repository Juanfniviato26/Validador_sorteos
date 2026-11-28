const ExcelJS = require('exceljs'); const SC = require('../src/01_nucleo.js');
(async () => {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(require('path').join(__dirname,'datos','manning_clo.xlsx'));
  const ws = wb.worksheets[0]; const filas = [];
  ws.eachRow({ includeEmpty: true }, (row, r) => { filas[r - 1] = row.values.slice(1); });
  const { meses, avisos } = SC.leerManning(filas);
  console.log('meses', Object.keys(meses), 'bases', Object.keys(meses['2026-10']), 'días', Object.keys(meses['2026-10'].CLO).length, 'avisos', avisos.slice(0,3));
  const v01 = meses['2026-10'].CLO['01'];
  console.log('vuelos día 01', v01.length, v01.slice(0,4).map(v => [v.codigo, v.proyecto, v.etdTxt, v.destino, v.need.reduce((a,b)=>a+b,0)]));
  const j = v01.find(v => v.num === 5594) || v01.find(v=>v.proyecto==='JETSMART');
  console.log('piezas', j.codigo, SC.piezas(j).map(p => [p.k, SC.hhmm(p.ini*15), SC.hhmm(p.fin*15)]));
  // día de prueba: un turno, asignar todas las piezas de 2 vuelos, texto libre
  const vv = v01.filter(v => ['JETSMART','COPA'].includes(v.proyecto)).slice(0,2);
  const filasDia = [];
  let id = 0;
  for (const v of vv) for (const p of SC.piezas(v)) filasDia.push({ id: 'r' + id++, marca:'', estado:'', horario:`${SC.hhmm(p.ini*15)} A ${SC.hhmm((p.fin+1)*15)}`, asig:[{fid:v.id,k:p.k}], texto:{} });
  filasDia.push({ id:'x', marca:'', estado:'', horario:'05:30 A 07:00   15:00a22:00', asig:[], texto:{40:'PER CM', 24:'CM322A', 70:'N771/437'} });
  filasDia.push({ id:'y', marca:'', estado:'', horario:'22:00 A 10:00', asig:[], texto:{} });
  filasDia.push({ id:'z', marca:'ANTERIOR', estado:'', horario:'', asig:[], texto:{} });
  const res = SC.validarDia(v01, { filas: filasDia });
  console.log('cont', res.cont);
  vv.forEach(v => console.log(v.codigo, res.infoV[v.id].estado, res.infoV[v.id].cob + '/' + res.infoV[v.id].reqMax));
  console.log(res.alertasFila);
  console.log(res.alertasVuelo.slice(0,3), '...', res.alertasVuelo.length);
  console.log('cruzan', SC.turnosQueCruzan({filas: filasDia}, SC.CONFIG_DEFECTO));
  console.log(SC.leerHorario('14:00 EK 17:00 // 17:00 UX 02:00', false, SC.CONFIG_DEFECTO));
})();
