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


def check_language_choice(page, *, preview=False):
    dialog = page.locator('#languageDlg')
    dialog.wait_for(state='visible', timeout=5000)
    assert page.locator('#languageTitle').inner_text() == 'Choose your language'
    assert not page.locator('#languageClose').is_visible()
    english = dialog.locator('button[data-language="en"]')
    chinese = dialog.locator('button[data-language="zh-Hant"]')
    assert english.is_visible() and chinese.is_visible()
    page.keyboard.press('Escape')
    assert dialog.is_visible()
    english.click()
    dialog.wait_for(state='hidden', timeout=5000)
    assert page.evaluate("localStorage.getItem('lazyfig.language')") == 'en'
    assert page.title().endswith('LazyFig Figure Editor')
    assert page.locator('#btnSave').inner_text() == 'Save'
    page.keyboard.press('Control+,')
    assert page.locator('#languageTitle').inner_text() == 'Settings'
    assert english.get_attribute('aria-pressed') == 'true'
    page.keyboard.press('Escape')
    dialog.wait_for(state='hidden')
    if preview:
        page.wait_for_function("document.getElementById('offlineStatus').textContent === 'Ready offline'", timeout=10000)
        if page.locator('#btnInstall').count():
            assert page.locator('#btnInstall').inner_text() == 'Install LazyFig'

    page.locator('#btnSettings').click()
    dialog.wait_for(state='visible', timeout=5000)
    assert page.locator('#languageClose').is_visible()
    chinese.click()
    dialog.wait_for(state='hidden', timeout=5000)
    assert page.evaluate("localStorage.getItem('lazyfig.language')") == 'zh-Hant'
    assert page.title().endswith('LazyFig 圖稿編輯器')
    if preview:
        assert page.locator('#offlineStatus').inner_text() == '離線就緒'
        if page.locator('#btnInstall').count():
            assert page.locator('#btnInstall').inner_text() == '安裝 LazyFig'


def check_saved_language(page):
    page.wait_for_function('autosaveReady', timeout=5000)
    assert not page.locator('#languageDlg').is_visible(), 'Language chooser reopened after a selection'
    assert page.evaluate("localStorage.getItem('lazyfig.language')") == 'zh-Hant'
    assert page.title().endswith('LazyFig 圖稿編輯器')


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


def check_mesh_warp(page):
    page.set_default_timeout(4000)
    page.wait_for_function('autosaveReady')
    # Two grouped images share a real PNG. Warping one must leave the other intact.
    page.evaluate("""async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 200; canvas.height = 140;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#2166aa'; ctx.fillRect(0, 0, 200, 140);
        ctx.fillStyle = '#ffdd44'; ctx.fillRect(68, 72, 24, 24);
        assets.meshSource = canvas.toDataURL('image/png');
        await loadAsset('meshSource');
        Object.assign(doc, {w:480, h:200});
        for (const [i, id] of ['Target', 'Partner'].entries()) {
            doc.shapes.push({id, name:id, group:'pair', type:'image', asset:'meshSource',
                x:20+i*240, y:30, w:200, h:140, rot:0, opacity:1});
        }
        fitView(); syncPanel();
    }""")
    initial = page.evaluate('[snapshot(), undoStack.length]')
    image = page.locator('#layer-shapes g[data-id="Target"] image')
    panel = page.locator('#sec-warp')
    pins = page.locator('[data-warp]')
    tool = page.locator('#toolWarp')
    assert tool.is_visible() and page.evaluate('sel.length === 0')
    tool.click()
    assert not pins.count(), 'Warp should wait for an image with no selection'
    box = image.bounding_box()
    image.click()
    pins.first.wait_for()
    assert panel.is_visible() and page.evaluate("warpState.id === 'Target' && sel.length === 1 && sel[0] === 'Target'")

    # The yellow square is deliberately away from the default grid points.
    old_count = pins.count()
    x, y = box['x'] + box['width']*.4, box['y'] + box['height']*.6
    page.keyboard.down('Alt')
    try:
        page.mouse.click(x, y)
    finally:
        page.keyboard.up('Alt')
    assert pins.count() == old_count + 1, 'Alt-click must add a pin'
    assert page.evaluate('warpState.pins.every(p => p.px === p.qx && p.py === p.qy)'), 'A new pin warped untouched pixels'
    added = page.locator(f'[data-warp="{old_count}"]')
    pins.nth(4).click(modifiers=['Shift'])
    start = added.bounding_box()
    page.mouse.move(start['x'] + start['width']/2, start['y'] + start['height']/2)
    page.mouse.down()
    page.mouse.move(x+32, y+16, steps=5)
    page.mouse.up()
    page.wait_for_function('i => warpState.pins[i].qx - warpState.pins[i].px > 5', arg=old_count)
    assert page.evaluate("""i => {
        const [fixed, center, added] = [0, 4, i].map(n => warpState.pins[n]);
        return fixed.px === fixed.qx && fixed.py === fixed.qy &&
            Math.abs((center.qx-center.px) - (added.qx-added.px)) < 0.001 &&
            Math.abs((center.qy-center.py) - (added.qy-added.py)) < 0.001;
    }""", old_count), 'Shift-selected pins must move together without moving other pins'
    assert page.evaluate('[snapshot(), undoStack.length]') == initial, 'Preview changed the project'
    moved = page.evaluate('warpState.pins')
    for language, label in [('en', 'Apply Warp'), ('zh-Hant', '套用變形')]:
        page.locator('#btnSettings').click()
        page.locator(f'#languageDlg [data-language="{language}"]').click()
        assert page.evaluate('warpState.pins') == moved, 'Language change lost the pending warp'
        assert page.locator('#warpApply').inner_text() == label
        assert pins.count() == old_count + 1
    panel.locator('#warpApply').click()
    panel.wait_for(state='hidden')
    assert page.evaluate("""() => {
        const target = byId('Target');
        return target.group === 'pair' && target.asset !== 'meshSource' &&
            assets[target.asset].startsWith('data:image/png') && assets[target.asset] !== assets.meshSource &&
            byId('Partner').asset === 'meshSource';
    }"""), 'Apply must create a new bitmap for the target only'
    page.keyboard.press('Control+z')
    assert page.evaluate('[snapshot(), undoStack.length]') == initial, 'One undo should restore both originals'

    for shortcut in ('w', 'Control+Shift+d'):
        page.locator('#layerList .lrow[data-id="Target"] .lname').click()
        page.keyboard.press(shortcut)
        assert page.evaluate('doc.shapes.length === 2'), f'{shortcut} duplicated the target'
        pins.first.wait_for()
        assert pins.count() == old_count and page.evaluate("warpState.id === 'Target'")
        if shortcut == 'w':
            pins.nth(4).click()
            page.keyboard.press('Backspace')
            assert pins.count() == old_count - 1 and page.evaluate('doc.shapes.length === 2')
            page.keyboard.press('Escape')
        else:
            panel.locator('#warpCancel').click()
        panel.wait_for(state='hidden')
        assert not pins.count() and page.evaluate('[snapshot(), undoStack.length]') == initial


def check_vector_warp(page):
    page.set_default_timeout(4000)
    page.wait_for_function('autosaveReady')
    board = page.locator('#layer-board > rect').last.bounding_box()
    panel = page.locator('#sec-warp')
    pins = page.locator('[data-warp]')
    strokes = page.locator('#layer-shapes g[data-id] > path:not([data-hit])')

    def at(x, y):
        return board['x'] + board['width']*x, board['y'] + board['height']*y

    def drag(start, *points):
        page.mouse.move(*start)
        page.mouse.down()
        for point in points:
            page.mouse.move(*point, steps=6)
        page.mouse.up()

    def state():
        return page.evaluate('[snapshot(), undoStack.length]')

    def bend():
        pins.first.wait_for()
        assert panel.is_visible() and pins.count() == 9
        assert page.evaluate('warpState.vectors?.size === 2'), 'A grouped stroke must target both strokes'
        # Drag the top and bottom midpoints together, leaving the endpoints fixed.
        pins.nth(1).click()
        pins.nth(7).click(modifiers=['Shift'])
        box = pins.nth(1).bounding_box()
        x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
        drag((x, y), (x+12, y+26))
        page.wait_for_function("""() => {
            const p = warpState.pins;
            return p[1].qy > p[1].py && Math.abs((p[1].qy-p[1].py) - (p[7].qy-p[7].py)) < .001 &&
                p[0].qy === p[0].py && p[8].qy === p[8].py;
        }""")
        strokes.nth(1).wait_for()
        assert strokes.first.get_attribute('d') != freehand, 'Freehand preview stayed straight'
        assert state() == original, 'Preview modified the project or undo history'

    # Draw through the actual canvas tools, including the transition from B to L.
    page.keyboard.press('b')
    drag(at(.18, .35), at(.33, .31), at(.5, .23), at(.67, .32), at(.82, .35))
    page.keyboard.press('l')
    drag(at(.18, .67), at(.82, .67))
    page.keyboard.press('v')
    page.keyboard.press('Control+a')
    page.locator('#btnGroup').click()
    original = state()
    freehand = strokes.first.get_attribute('d')
    assert page.evaluate("doc.shapes.map(s => s.type).join(',') === 'path,line'")
    page.locator('#toolWarp').click()
    bend()
    page.keyboard.press('Escape')
    panel.wait_for(state='hidden')
    assert state() == original and strokes.count() == 1 and strokes.first.get_attribute('d') == freehand

    # Pick just one line with W, then commit the whole group as editable vectors.
    page.keyboard.press('Escape')
    assert page.evaluate('!sel.length')
    page.keyboard.press('w')
    page.mouse.click(*at(.37, .67))
    bend()
    page.keyboard.press('Enter')
    panel.wait_for(state='hidden')
    warped = state()
    assert warped[1] == original[1] + 1 and strokes.count() == 2
    assert page.evaluate("""() => {
        const [a,b] = doc.shapes;
        return doc.shapes.length === 2 && a.group && a.group === b.group &&
            doc.shapes.every(s => s.type === 'path' && s.pts.length > 2 && !s.asset) &&
            Math.max(...b.pts.map(p => p.y)) - Math.min(...b.pts.map(p => p.y)) > 5;
    }"""), 'The bent line and freehand stroke must remain grouped vector paths'
    page.keyboard.press('Control+z')
    assert state() == original, 'One undo should restore the freehand stroke and straight line'
    page.keyboard.press('Control+Shift+z')
    assert state() == warped, 'Redo should restore the exact warped paths'

    # Hit an interior point on the bent line, away from the selection handles.
    x, y = strokes.nth(1).evaluate("""p => {
        const point = p.getPointAtLength(.28*p.getTotalLength()).matrixTransform(p.getScreenCTM());
        return [point.x, point.y];
    }""")
    drag((x, y), (x+24, y-14))
    assert page.evaluate("""before => {
        const { shapes } = JSON.parse(before);
        const dx = doc.shapes[0].pts[0].x - shapes[0].pts[0].x;
        const dy = doc.shapes[0].pts[0].y - shapes[0].pts[0].y;
        return dx > 0 && dy < 0 && doc.shapes.every((s,i) => s.pts.every((p,j) =>
            Math.abs(p.x - shapes[i].pts[j].x - dx) < .001 && Math.abs(p.y - shapes[i].pts[j].y - dy) < .001));
    }""", warped[0]), 'Dragging the bent line should translate every point in the group'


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
    for file in ('LICENSE', 'THIRD_PARTY_NOTICES.md', 'LICENSES/Apache-2.0.txt'):
        assert (root / file).read_bytes() == (HERE.parent / file).read_bytes(), file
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
    check_language_choice(page)
    page.reload()
    check_saved_language(page)
    logo = page.get_by_role('img', name='LazyFig', exact=True)
    assert logo.is_visible()
    for width in (900, 951, 1011, 1191, 1241, 1361, 1411, 1440):
        page.set_viewport_size({'width': width, 'height': 720})
        mark = logo.bounding_box()
        new = page.locator('#btnNew').bounding_box()
        help_button = page.locator('#btnHelp').bounding_box()
        assert mark['x'] + mark['width'] < new['x']
        assert help_button['y'] < mark['y'] + mark['height']
    page.set_viewport_size({'width': 1280, 'height': 720})
    assert page.title().endswith('LazyFig 圖稿編輯器')
    page.locator('#btnHelp').click()
    page.locator('#licenseInfo > summary').click()
    for section, file in (('#agplText', 'LICENSE'), ('#apacheText', 'LICENSES/Apache-2.0.txt')):
        block = page.locator(section)
        block.locator('..').locator('summary').click()
        assert block.is_visible() and block.text_content() == (root / file).read_text(encoding='utf-8')
    page.keyboard.press('Escape')
    page.locator('#helpDlg').wait_for(state='hidden')
    check_text_tools(page)
    page.close()
    page = new_page()
    page.goto(editor.as_uri())
    check_layer_groups(page)
    page.close()
    page = new_page()
    page.goto(editor.as_uri())
    check_mesh_warp(page)
    page.close()
    page = new_page()
    page.goto(editor.as_uri())
    check_vector_warp(page)
    page.close()
    page = new_page()
    with serve.create_server(port=0) as server:
        origin = f'http://127.0.0.1:{server.server_port}/'
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            page.goto(origin)
            check_language_choice(page, preview=True)
            page.wait_for_function('!!navigator.serviceWorker.controller', timeout=10000)
            assert page.evaluate("fetch('/serve.py').then(r => r.status)") == 404
            cdp = context.new_cdp_session(page)
            app = cdp.send('Page.getAppManifest')
            assert not app['errors'], app['errors']
            manifest = json.loads(app['data'])
            assert manifest['name'] == 'LazyFig Preview' and manifest['short_name'] == 'LazyFig'
            assert manifest['lang'] == 'en'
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
    check_saved_language(page)
    page.wait_for_function("document.getElementById('offlineStatus').textContent === '離線就緒'", timeout=5000)
    assert page.evaluate("typeof flCommand === 'function'")
    assert page.evaluate("fetch('/icon-512.png').then(r => r.ok)")
    check_file_handler(page)
    assert page.title().endswith('LazyFig 圖稿編輯器')
    assert not errors, errors
    context.close()
    print(f'PASS Chromium {browser.version}: portable HTML, language selection and persistence, text selection and editing, layer groups, raster and vector mesh warp, manifest, installability, offline reload, .sloth launch, Save and Save As')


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
