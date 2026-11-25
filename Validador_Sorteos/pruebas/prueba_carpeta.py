# Un archivo ocupado (abierto en Excel / OneDrive) no debe desconectar la carpeta; perder el permiso sí.
import os
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); DAT = os.path.join(AQUI, 'datos')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900})
    err = []; pg.on('pageerror', lambda e: err.append(str(e)))
    toasts = []; pg.expose_function('anotar', lambda t: toasts.append(t))
    pg.goto('http://localhost:8765/Validador_Sorteos.html'); pg.wait_for_timeout(400)
    pg.evaluate("()=>indexedDB.deleteDatabase('validador-sorteos')"); pg.reload(); pg.wait_for_timeout(800)
    pg.evaluate("""()=>{new MutationObserver(m=>m.forEach(x=>x.addedNodes.forEach(n=>n.classList&&n.classList.contains('toast')&&anotar(n.textContent)))).observe(document.body,{childList:true});
      window.showDirectoryPicker=async()=>{const r=await navigator.storage.getDirectory();return await r.getDirectoryHandle('OneDrive_ocupado',{create:true});}}""")
    pg.set_input_files('#fManning', os.path.join(DAT, 'manning_clo.xlsx')); pg.wait_for_timeout(3000)
    pg.click('#bArchivo'); pg.click('[data-acc="carpeta"]'); pg.wait_for_timeout(300); pg.click('#dlgPie button.prim'); pg.wait_for_timeout(1500)
    # el Excel del sorteo queda "abierto en Excel": escribirlo falla, pero el permiso sigue
    pg.evaluate("""()=>{const o=FileSystemFileHandle.prototype.createWritable; window.__o=o;
      FileSystemFileHandle.prototype.createWritable=async function(...a){ if(this.name.endsWith('_PROYECCION.xlsx')) throw new DOMException('locked','NoModificationAllowedError'); return o.apply(this,a); }}""")
    pg.click('[data-dia="05"]'); pg.wait_for_timeout(200)
    el = pg.locator('.fila[data-r="0"] input[data-campo="horario"]'); el.fill('05:00 A 13:00'); el.press('Enter')
    pg.wait_for_timeout(33000)
    print('1 ocupado -> conectada:', pg.evaluate("()=>__APP && true") and pg.locator('#bCarpeta').inner_text())
    print('  aviso:', [t for t in toasts if 'No pude actualizar' in t][:1])
    print('  json sí se escribió:', pg.evaluate("async()=>{const d=await (await (await navigator.storage.getDirectory()).getDirectoryHandle('OneDrive_ocupado')).getDirectoryHandle('CLO');const n=[];for await(const k of d.keys())n.push(k);return n.sort()}"))
    # se cierra el Excel: en el reintento se escribe y el aviso desaparece
    pg.evaluate("()=>{FileSystemFileHandle.prototype.createWritable=window.__o}")
    pg.wait_for_timeout(62000)   # el reintento llega ~1 min después del fallo
    print('2 tras cerrar Excel:', pg.locator('#bCarpeta').inner_text())
    print('  archivos:', pg.evaluate("async()=>{const d=await (await (await navigator.storage.getDirectory()).getDirectoryHandle('OneDrive_ocupado')).getDirectoryHandle('CLO');const n=[];for await(const k of d.keys())n.push(k);return n.sort()}"))
    # se pierde el permiso: ahí sí se desconecta
    pg.evaluate("""()=>{FileSystemDirectoryHandle.prototype.queryPermission=async()=>'prompt';
      FileSystemFileHandle.prototype.createWritable=async function(){ throw new DOMException('no','NotAllowedError'); }}""")
    el = pg.locator('.fila[data-r="1"] input[data-campo="horario"]'); el.fill('06:00 A 14:00'); el.press('Enter')
    pg.wait_for_timeout(16000)
    print('3 sin permiso:', pg.locator('#bCarpeta').inner_text(), '|', [t for t in toasts if 'permiso' in t][:1])
    print('errores', err)
    b.close()
