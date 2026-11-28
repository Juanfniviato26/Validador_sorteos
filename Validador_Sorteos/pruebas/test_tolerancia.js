// Tolerancia configurable: apagada por defecto; X minutos en los extremos; solo en vuelos de N horas o más.
const ExcelJS = require('exceljs'); const SC = require('../src/01_nucleo.js'); const assert = require('assert');
(async () => {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(require('path').join(__dirname, 'datos', 'manning_clo.xlsx'));
  const filas = []; wb.worksheets[0].eachRow({ includeEmpty: true }, (row, r) => { filas[r - 1] = row.values.slice(1); });
  const v01 = SC.leerManning(filas).meses['2026-10'].CLO['01'];
  const v = v01.find(x => { const s = x.need.map((n, i) => n > 0 ? i : -1).filter(i => i >= 0); return s.length >= 12 && s.length <= 20; });   // vuelo de 3 a 5 h
  const vent = v.need.map((n, i) => n > 0 ? i : -1).filter(i => i >= 0), fw = vent[0], lw = vent[vent.length - 1];
  const dur = (lw - fw + 1) * 15;
  // una persona por cada posición, con su pieza; y una fila que le falta el último cuadrito de una posición (se le recorta el horario)
  const ps = SC.piezas(v);
  const filasDia = ps.map((p, i) => ({ id: 'r' + i, marca: '', estado: '', horario: `${SC.hhmm(p.ini * 15)} A ${SC.hhmm((p.fin + 1) * 15)}`, asig: [{ fid: v.id, k: p.k }], texto: {} }));
  const pl = ps.find(p => p.fin === lw);
  const fl = filasDia[ps.indexOf(pl)]; fl.asig = []; fl.texto = {};
  for (let s = pl.ini; s < lw; s++) fl.texto[s] = v.codigo;               // cubre a mano todo menos el último cuadrito
  fl.horario = `${SC.hhmm(pl.ini * 15)} A ${SC.hhmm(lw * 15)}`;
  const est = cfg => SC.validarDia(v01, { filas: filasDia }, Object.assign({}, SC.CONFIG_DEFECTO, cfg)).infoV[v.id];
  console.log(v.codigo, 'dura', dur, 'min');
  assert.strictEqual(SC.CONFIG_DEFECTO.tolActiva, false, 'por defecto apagada');
  const apagada = est({}); console.log('apagada:', apagada.estado); assert(apagada.faltan > 0);
  const on = est({ tolActiva: true, tolMin: 15, tolDesdeH: 3 }); console.log('15 min, desde 3 h:', on.estado); assert(dur >= 180 ? on.ok : !on.ok);
  const largo = est({ tolActiva: true, tolMin: 15, tolDesdeH: 8 }); console.log('15 min, desde 8 h:', largo.estado); assert(largo.faltan > 0);
  console.log('Tolerancia OK');
})().catch(e => { console.error(e); process.exit(1); });
