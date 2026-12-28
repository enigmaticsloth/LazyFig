"""Exercise the packaged editor in a clean Chromium context, then stop the server."""

import argparse
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from zipfile import ZipFile

from playwright.sync_api import sync_playwright
from build import HERE, OUTPUT, PACKAGE


def check_text_tools(page):
    # Build only the fixture in JavaScript. Hit-test rendered SVG glyphs through
    # Chromium, including the pointer capture used by the canvas.
    page.wait_for_function('autosaveReady', timeout=5000)
    page.evaluate("""() => {
        const label = (id, x, y, group) => ({
            id, type:'text', x, y, group, text:id, size:60, w:100, h:70,
            family:'sans', color:'#111111', opacity:1, rot:0
        });
        doc.shapes.push(label('Single',200,180), label('Grouped',200,600,'g'), label('Partner',850,600,'g'));
        fitView(); syncPanel();
    }""")

    def point(name):
        box = page.locator(f'#layer-shapes g[data-id="{name}"] text').bounding_box(timeout=3000)
        return box['x'] + box['width']/2, box['y'] + box['height']/2

    def editing(name):
        page.wait_for_function('id => editingTextId === id && document.activeElement === txtEdit',
                               arg=name, timeout=3000)
        assert page.locator('#txtEdit').is_visible()

    page.keyboard.press('v')
    x, y = point('Single')
    page.mouse.click(x, y)
    assert page.evaluate("!editingTextId && sel.length === 1 && sel[0] === 'Single'"), 'V click should select'
    page.keyboard.press('Enter')
    editing('Single')
    page.keyboard.type('Discard')
    page.keyboard.press('Escape')
    assert page.evaluate("!editingTextId && byId('Single').text === 'Single'")

    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x+65, y+25, steps=5)
    page.mouse.up()
    assert page.evaluate("!editingTextId && byId('Single').x > 200"), 'Dragging text must only move it'
    page.mouse.dblclick(*point('Single'))
    editing('Single')
    page.keyboard.type('Edited')
    page.keyboard.press('Control+Enter')
    assert page.evaluate("!editingTextId && byId('Single').text.includes('Edited')")
    page.locator('#btnEditText').click(timeout=3000)
    editing('Single')
    page.keyboard.press('Escape')
    page.keyboard.press('t')
    page.mouse.click(*point('Single'))
    editing('Single')
    page.keyboard.press('Escape')
    assert page.evaluate('doc.shapes.length === 3'), 'T must reuse the existing text'

    page.keyboard.press('v')
    x, y = point('Grouped')
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x+2, y+1)
    page.mouse.up()
    assert page.evaluate("""!editingTextId && sel.length === 2 && sel.includes('Grouped') && sel.includes('Partner')
        && byId('Grouped').x === 200 && byId('Grouped').y === 600 && byId('Partner').x === 850"""), 'Pointer jitter moved group'
    page.mouse.click(*point('Single'))
    page.mouse.dblclick(x, y)
    editing('Grouped')
    page.keyboard.type('Changed')
    page.keyboard.press('Control+Enter')
    assert page.evaluate("""!editingTextId && byId('Grouped').text.includes('Changed')
        && byId('Partner').text === 'Partner' && byId('Grouped').group === 'g' && byId('Partner').group === 'g'""")
    assert page.evaluate("sel.length === 2 && sel.includes('Grouped') && sel.includes('Partner')"), 'Lost group after editing'
    x, y = point('Grouped')
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x+60, y+15, steps=4)
    page.mouse.up()
    assert page.evaluate("""byId('Grouped').x > 200 &&
        Math.abs(byId('Partner').x - byId('Grouped').x - 650) < .001"""), 'Dragging after editing split the group'

    blank = page.evaluate("""() => {
        const p = new DOMPoint(1050, 300).matrixTransform(svg.getScreenCTM());
        return [p.x, p.y];
    }""")
    previous = page.evaluate('[snapshot(), undoStack.length]')
    for cancel in (True, False):
        page.keyboard.press('t')
        page.mouse.click(*blank)
        editing(page.evaluate('editingTextId'))
        assert page.evaluate("doc.shapes.length === 4 && txtEdit.value === ''")
        page.keyboard.type('New label')
        if cancel:
            page.keyboard.press('Escape')
        else:
            page.keyboard.press('Control+Enter')
            assert page.evaluate("!editingTextId && doc.shapes[3].text === 'New label'")
            page.keyboard.press('Control+z')
        assert page.evaluate('[snapshot(), undoStack.length]') == previous, 'Draft leaked into document or history'


def check_layer_groups(page):
    page.set_default_timeout(4000)
    page.wait_for_function('autosaveReady')
    page.evaluate("""() => {
        for (const [i, id] of ['Base', 'A', 'B'].entries()) {
            doc.shapes.push(newStyleShape({id, name:id, type:'rect', x:100+i*300, y:200,
                w:200, h:150, rot:0, fill:'#99ccff', noFill:false}));
        }
        fitView(); syncPanel();
    }""")
    rows = page.locator('#layerList')
    base = rows.locator('.lrow[data-id="Base"]')
    a = rows.locator('.lrow[data-id="A"]')
    b = rows.locator('.lrow[data-id="B"]')
    group = rows.locator('.lrow[data-group]')
    name = group.locator('.lname')
    a.locator('.lname').click()
    b.locator('.lname').click(modifiers=['Shift'])
    assert page.evaluate("sel.length === 2 && sel.includes('A') && sel.includes('B')")
    page.locator('#btnGroup').click()
    assert group.count() == 1 and page.evaluate("byId('A').group && byId('A').group === byId('B').group")
    name.dblclick()
    page.keyboard.insert_text('Panel 甲')
    page.keyboard.press('Enter')
    assert name.inner_text() == 'Panel 甲', 'Could not rename group'

    fold = group.locator('.fold')
    if not a.is_visible():
        fold.click()
    assert a.is_visible() and b.is_visible()
    fold.click()
    assert not a.is_visible() and not b.is_visible() and base.is_visible()
    assert page.evaluate("!byId('A').hidden && !byId('B').hidden"), 'Folding hid artwork'
    assert page.evaluate("""async () => {
        const saved = await readProjectFile(await createProjectFile());
        const members = saved.tabs[0].doc.shapes.filter(s => s.group);
        return members.length === 2 && members.every(s => s.groupName === 'Panel 甲' && s.groupFolded);
    }"""), 'Lost group name or fold state in .sloth'
    fold.click()
    assert a.is_visible() and b.is_visible()
    group.locator('.eye').click()
    assert page.evaluate("byId('A').hidden && byId('B').hidden && !byId('Base').hidden")
    group.locator('.eye').click()
    assert page.evaluate("!byId('A').hidden && !byId('B').hidden")
    a.locator('.eye').click()
    group.locator('.eye').click()
    group.locator('.eye').click()
    assert page.evaluate("byId('A').hidden && !byId('B').hidden"), 'Group toggle lost member visibility'
    a.locator('.eye').click()

    # The panel runs top-to-bottom, whereas the canvas paints bottom-to-top.
    target = base.bounding_box()
    name.drag_to(base, target_position={'x': target['width']/2, 'y': target['height']-4})
    order = "doc.shapes.map(s => s.id)"
    assert page.evaluate(order) == ['A', 'B', 'Base'], 'Dragging must move the entire group, preserving order'
    assert base.bounding_box()['y'] < group.bounding_box()['y']
    assert name.inner_text() == 'Panel 甲'
    # Dropping onto the middle joins the folder. Its top edge moves a child out.
    target = group.bounding_box()
    base.locator('.lname').drag_to(group, target_position={'x': target['width']/2, 'y': target['height']/2})
    assert page.evaluate("byId('Base').group === byId('A').group && byId('Base').groupName === 'Panel 甲'")
    base.locator('.lname').drag_to(group, target_position={'x': target['width']/2, 'y': 3})
    assert page.evaluate("!byId('Base').group && !byId('Base').groupName")
    name.click()
    page.locator('#btnUngroup').click()
    assert not group.count() and a.is_visible() and b.is_visible()
    assert page.evaluate("doc.shapes.every(s => !s.group)") and page.evaluate(order) == ['A', 'B', 'Base']
    page.keyboard.press('Control+z')
    assert name.inner_text() == 'Panel 甲', 'Undo must restore the named group'
    page.keyboard.press('Control+Shift+z')
    assert not group.count() and page.evaluate(order) == ['A', 'B', 'Base']


def check_file_handler(page):
    # Only simulate the OS hand-off. Chromium supplies the real file handle and
    # its writer in the test context's private filesystem.
    page.wait_for_function("typeof window.testLaunch === 'function'", timeout=5000)
    page.evaluate("""async () => {
        const root = await navigator.storage.getDirectory();
        const file = await root.getFileHandle('本機測試.sloth', {create: true});
        const snapshot = projectSnapshot();
        snapshot.tabs[0].name = 'PWA 測試';
        Object.assign(snapshot.tabs[0].doc, {w: 160, h: 100});
        const writer = await file.createWritable();
        await writer.write(await createProjectFile(snapshot));
        await writer.close();
        await window.testLaunch({files: [file]});
    }""")
    page.wait_for_function("tabs.length === 1 && tabs[0].name === 'PWA 測試'", timeout=5000)

    def save(title, keys):
        page.evaluate("name => renameActiveTab(name)", title)
        page.keyboard.press(keys)
        page.wait_for_function("!document.getElementById('btnSave').disabled", timeout=5000)

    def read_title(name):
        return page.evaluate("""async name => {
            const root = await navigator.storage.getDirectory();
            const file = await root.getFileHandle(name);
            const saved = await readProjectFile(await file.getFile());
            return saved.tabs.length === 1 && saved.tabs[0].name;
        }""", name)

    save('儲存測試', 'Control+s')
    assert read_title('本機測試.sloth') == '儲存測試'
    assert page.evaluate('window.pickerCount') == 0
    save('副本', 'Control+Shift+s')
    assert read_title('另存.sloth') == '副本'
    save('只修改副本', 'Control+s')
    assert page.evaluate('window.pickerCount') == 1
    assert read_title('另存.sloth') == '只修改副本'
    assert read_title('本機測試.sloth') == '儲存測試'


def check(root, browser):
    editor = root / 'figure-editor.html'
    assert editor.read_bytes() == (HERE.parent / 'figure-editor.html').read_bytes(), 'Rebuild ZIP first'
    spec = importlib.util.spec_from_file_location('serve', root / 'serve.py')
    serve = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(serve)
    context = browser.new_context()
    errors = []

    def new_page():
        page = context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('dialog', lambda d: (errors.append(d.message), d.dismiss()))
        return page

    page = new_page()
    page.goto(editor.as_uri())
    assert page.evaluate("typeof flCommand === 'function' && !document.querySelector('link[rel=manifest]')")
    check_text_tools(page)
    page.close()
    page = new_page()
    page.goto(editor.as_uri())
    check_layer_groups(page)
    page.close()
    page = new_page()
    with serve.create_server(port=0) as server:
        origin = f'http://127.0.0.1:{server.server_port}/'
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            page.goto(origin)
            page.wait_for_function('!!navigator.serviceWorker.controller', timeout=10000)
            page.wait_for_function("document.getElementById('offlineStatus').textContent === '離線就緒'", timeout=5000)
            assert page.evaluate("fetch('/serve.py').then(r => r.status)") == 404
            cdp = context.new_cdp_session(page)
            app = cdp.send('Page.getAppManifest')
            assert not app['errors'], app['errors']
            manifest = json.loads(app['data'])
            assert manifest['file_handlers'][0]['accept']['application/x-figurelab-sloth'] == ['.sloth']
            assert manifest['display'] == 'standalone'
            issues = cdp.send('Page.getInstallabilityErrors')['installabilityErrors']
            assert not issues, issues
        finally:
            server.shutdown()
    context.set_offline(True)
    page.add_init_script("""
        Object.defineProperty(window, 'launchQueue', {
            value: {setConsumer(callback) { window.testLaunch = callback; }}
        });
        window.pickerCount = 0;
        window.showSaveFilePicker = async () => {
            window.pickerCount++;
            const root = await navigator.storage.getDirectory();
            return root.getFileHandle('另存.sloth', {create: true});
        };
    """)
    response = page.reload()
    assert response.from_service_worker
    assert page.evaluate("typeof flCommand === 'function' && document.title.includes('圖稿編輯器')")
    assert page.evaluate("fetch('/icon-512.png').then(r => r.ok)")
    check_file_handler(page)
    assert not errors, errors
    context.close()
    print(f'PASS Chromium {browser.version}: portable HTML, text selection and editing, layer groups, manifest, installability, offline reload, .sloth launch, Save and Save As')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--executable')
    args = parser.parse_args()
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        with ZipFile(OUTPUT) as archive:
            archive.extractall(tmp)
        browser = pw.chromium.launch(executable_path=args.executable)
        try:
            check(Path(tmp) / PACKAGE, browser)
        finally:
            browser.close()
