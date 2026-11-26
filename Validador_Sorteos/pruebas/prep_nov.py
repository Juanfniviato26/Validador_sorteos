# Arma archivos de prueba de Wingo y JetSMART (diario y EFFECTIVE) a partir del manning de CLO, día 05.
import os, datetime as dt
from openpyxl import load_workbook, Workbook
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
ws = load_workbook(os.path.join(DAT, 'manning_clo.xlsx'), read_only=True).active
dia = dt.datetime(2026, 10, 5)
vs = [r for r in ws.iter_rows(min_row=2, max_col=6, values_only=True) if r[0] == dia]
wi = sorted([r for r in vs if r[2] == 'WINGO'], key=lambda r: r[3])
js = sorted([r for r in vs if r[2] == 'JETSMART'], key=lambda r: r[3])
def mas(t, m): x = dt.datetime.combine(dia, t) + dt.timedelta(minutes=m); return x.time()
# Wingo: el primero +30 min, el segundo no viene (cancelado), uno nuevo 9999
wb = Workbook(); w = wb.active; w.append(['DÍA', 'VUELO', 'ORIGEN', 'DESTINO', 'HOS', 'HOL', 'EQUIPO'])
for i, r in enumerate(wi):
    if i == 1: continue
    w.append([dia, int(r[1]), 'CLO', r[5], mas(r[3], 30) if i == 0 else r[3], None, 'P5 73U'])
w.append([dia, 9999, 'CLO', 'BOG', dt.time(10, 0), None, 'P5 73U'])
w.append([dia, 7777, 'BOG', 'AUA', dt.time(9, 0), None, 'P5 73U'])        # de otra base: no cuenta
wb.save(os.path.join(DAT, 'nov_wingo.xlsx'))
# JetSMART diario: cada salida de CLO tiene un vuelo que llega antes con la misma matrícula
wb = Workbook(); w = wb.active; w.append(['DATE', 'Route', 'FLT', 'REG', 'DEP', 'ARR', 'STD', 'STA', 'PAX'])
for i, r in enumerate(js):
    reg = f'CC-A{i:02d}'; espera = 100 if i % 2 == 0 else 45
    std = r[3] if i != 0 else mas(r[3], -20)                                  # el primero se adelanta 20 min
    sta = mas(std, -espera); w.append([dia, 1000 + i, 9000 + i, reg, 'BOG', 'CLO', mas(sta, -60), sta, 180])
    if i == 2: continue                                                       # el tercero no viene: cancelado
    w.append([dia, int(r[1]), int(r[1]), reg, 'CLO', r[5], std, mas(std, 60), 180])
w.append([dia, 7000, f'{int(js[4][1])}E', 'CC-B99', 'CLO', 'BOG', dt.time(22, 0), dt.time(23, 0), 150])   # 5xxxE: otro vuelo, no el mismo
wb.save(os.path.join(DAT, 'nov_js_dia.xlsx'))
# JetSMART EFFECTIVE: rango de 3 días con DOW del 5 (lunes = 1) solamente
wb = Workbook(); w = wb.active; w.append(['EFFECTIVE FROM', 'EFFECTIVE TO', 'ROUTE', 'ETD', 'ETA', 'FLIGHT', 'DOW', 'DEPARTURE', 'ARRIVAL', 'CARRIER', 'AC', 'MATERIAL'])
r = js[3]
w.append([dt.datetime(2026, 10, 4), dt.datetime(2026, 10, 6), 'BOGCLO', mas(r[3], -150), mas(r[3], -90), 8888, '1', 'BOG', 'CLO', 'J6', 'CC-XYZ', 320])
w.append([dt.datetime(2026, 10, 4), dt.datetime(2026, 10, 6), 'CLO' + r[5], r[3], mas(r[3], 60), int(r[1]), '1', 'CLO', r[5], 'J6', 'CC-XYZ', 320])
wb.save(os.path.join(DAT, 'nov_js_eff.xlsx'))
print(len(wi), 'wingo', len(js), 'jetsmart', 'js[3]=', r[1], r[3])
