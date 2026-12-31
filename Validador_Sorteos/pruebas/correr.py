"""Corre todas las pruebas del Validador de sorteos.
Uso (desde la carpeta del proyecto):  python3 build.py && python3 pruebas/correr.py
Necesita: python3 con playwright (chromium) y openpyxl; node para las pruebas del núcleo."""
import subprocess, sys, os, time, http.server, threading, functools
AQUI = os.path.dirname(os.path.abspath(__file__)); RAIZ = os.path.dirname(AQUI)
os.makedirs(os.path.join(AQUI, 'salidas'), exist_ok=True)
# algunas pruebas usan la carpeta de trabajo (OPFS), que exige servir el HTML por http
class Silencioso(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer.allow_reuse_address = True
for intento in range(30):            # si otro proceso tiene el puerto 8765, se espera a que lo suelte
    try:
        srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), functools.partial(Silencioso, directory=RAIZ)); break
    except OSError:
        time.sleep(2)
else:
    sys.exit('El puerto 8765 está ocupado; cierra el otro servidor y vuelve a correr.')
threading.Thread(target=srv.serve_forever, daemon=True).start()
ORDEN = ['test_core.js', 'test_reglas.js', 'prueba_ui.py', 'prueba_reglas.py', 'prueba_fijos.py', 'prueba_copa.py', 'prueba_etd.py',
         'prueba_orden.py', 'prueba_varios.py', 'prueba_tarjeta.py', 'prueba_carga.py', 'prueba_sesion.py', 'prueba_armar.py',
         'prueba_prog.py', 'prueba_import.py', 'prueba_personal.py', 'prueba_carpeta.py', 'prueba_percfilas.py', 'prueba_gen.py', 'prueba_charter.py', 'prueba_reglas_prog.py', 'prueba_opt.py', 'prueba_mejoras.py', 'prueba_novedades.py', 'prueba_auto.py', 'prueba_especiales.py', 'prueba_extras.py', 'prueba_equilibrio.py', 'prueba_grupos.py', 'test_tolerancia.js', 'prueba_ajustes5.py', 'prueba_cobertura.py', 'prueba_restricciones.py', 'prueba_ventanas.py', 'prueba_esquemas.py', 'prueba_cuadritos.py', 'prueba_copa_nov.py', 'prueba_carpeta_orden.py', 'prueba_descansos.py', 'prueba_largo_negro.py', 'prueba_resumen_quitado.py', 'prueba_inicio.py', 'prueba_manning_tab.py', 'prueba_plan_turnos.py', 'prueba_cierre.py', 'prueba_contadores_cuenta.py', 'prueba_fuera_turno.py', 'prueba_transitos_oficial.py', 'prueba_choques.py', 'prueba_ir_al_vuelo.py', 'prueba_pestanas.py', 'prueba_congelar.py', 'prueba_escaner.py', 'prueba_comparar.py', 'prueba_resumen_mes.py', 'prueba_nombres.py', 'prueba_control_lectura.py', 'prueba_parejas.py', 'prueba_contado.py', 'prueba_prog_operacion.py', 'prueba_cruce.py', 'prueba_todas_las_vistas.py', 'prueba_auditoria.py', 'prueba_prog_segun_modo.py', 'prueba_navegacion.py', 'prueba_ficha_vuelo.py', 'prueba_borrar_prog_mes.py', 'prueba_orden_por_mes.py', 'prueba_proteger.py', 'prueba_copiar_dia.py', 'prueba_percnota_otras.py', 'prueba_reglas_unicas.py', 'prueba_fallas_menores.py', 'prueba_posiciones.py', 'prueba_rediseno.py', 'prueba_contador.py', 'prueba_resumen_colores.py', 'prueba_largas_cortas.py', 'prueba_mis_turnos.py', 'prueba_numeros_iguales.py', 'prueba_turnos_a_mano.py', 'prueba_tabla.py', 'prueba_colores.py', 'prueba_auto_respeta.py', 'prueba_tope_por_base.py', 'prueba_carga_aerolinea.py', 'prueba_descansos_propios.py', 'prueba_descansos_repartidos.py', 'prueba_descansos_faltantes.py', 'prueba_disponibles.py', 'prueba_turno_ojt.py', 'prueba_supervisores.py', 'prueba_borrar_auto.py']
solo = sys.argv[1:] or ORDEN
fallas = []
for t in solo:
    cmd = ['node', t] if t.endswith('.js') else [sys.executable, t]
    t0 = time.time(); r = subprocess.run(cmd, cwd=AQUI, capture_output=True, text=True, timeout=900, env={**os.environ, 'PYTHONPATH': AQUI})
    salida = r.stdout + r.stderr
    ok = r.returncode == 0 and 'Traceback' not in salida and not any(l.startswith('errores [') and l.strip() not in ('errores []',) for l in salida.splitlines())
    print(f"{'OK   ' if ok else 'FALLA'} {t:22s} {time.time()-t0:5.0f} s")
    if not ok: fallas.append(t); print('\n'.join(salida.strip().splitlines()[-12:]), '\n')
srv.shutdown()
print('\nTodo bien.' if not fallas else f"\nFallaron: {', '.join(fallas)}"); sys.exit(1 if fallas else 0)
