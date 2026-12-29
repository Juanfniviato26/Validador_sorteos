"""Se carga solo en las pruebas (correr.py pone esta carpeta en PYTHONPATH).
Desde el rediseño varios botones viven dentro de un menú (Vuelos, Archivo, Personas y descansos) o de un paso plegado.
Antes de cada clic o escritura se abre el menú o el paso que contiene el elemento, igual que lo haría una persona."""
try:
    from playwright.sync_api import Page, Locator
except ImportError:
    Page = None
ABRIR = """e=>{const m=e.closest('.menu-pop');if(m&&!m.classList.contains('abierto'))m.classList.add('abierto');
  const d=e.closest('details.paso');if(d&&!d.open&&!e.closest('summary'))d.open=true}"""
def _abrir(loc):
    try:
        if loc.count(): loc.first.evaluate(ABRIR)
    except Exception:
        pass                                    # si el elemento aún no existe, el clic original espera y avisa
def _envolver(clase, nombre, con_selector):
    orig = getattr(clase, nombre)
    def f(self, *a, **k):
        _abrir(self.locator(a[0]) if con_selector else self)
        return orig(self, *a, **k)
    setattr(clase, nombre, f)
import sys
if Page:
    # las pruebas de la tabla abren la Programación en Tabla (la app recuerda la última vista que se usó)
    if not any(x in ' '.join(sys.argv) for x in ('armar_el_dia', 'turno_ojt', 'borrar_auto', 'supervisores')):
        from playwright.sync_api import Browser
        _vista = "try{localStorage.getItem('sl_vistaProg')||localStorage.setItem('sl_vistaProg','plantilla')}catch(e){}"
        _contexto = Browser.new_context
        def _con_vista(self, *a, **k):
            c = _contexto(self, *a, **k); c.add_init_script(_vista); return c
        Browser.new_context = _con_vista
        _nueva = Browser.new_page
        def _pagina(self, *a, **k):
            pg = _nueva(self, *a, **k); pg.context.add_init_script(_vista); return pg
        Browser.new_page = _pagina
    for n in ('click', 'fill', 'check', 'uncheck', 'select_option', 'dblclick', 'press', 'hover', 'inner_text'):
        if hasattr(Page, n): _envolver(Page, n, True)
        if hasattr(Locator, n): _envolver(Locator, n, False)
