// Generated artwork. Run in the isolated WebKit runner with project argument '-'.
(async () => {
  const post = value => window.webkit.messageHandlers.testResult.postMessage(value);
  const check = (ok,message) => {
    if(!ok) throw new Error(message);
    post({log:'PASS: '+message});
  };
  const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
  async function waitFor(test,message){
    for(let i=0; i<100; i++){
      if(test()) return;
      await pause(20);
    }
    throw new Error(message);
  }
  const key = key => document.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  const row = id => $('layerList').querySelector('[data-id="'+id+'"]');
  const folder = () => $('layerList').querySelector('[data-group="curves"]');
  const ready = () => waitFor(() => warpState?.pins?.length >= 3, 'Mesh pins did not appear');
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const select = ids => { sel = ids; render(); syncPanel(); };
  const order = () => doc.shapes.map(s => s.id).join(',');
  const bend = () => {
    const pins = warpState.pins;
    const middle = pins[Math.floor(pins.length/2)];
    middle.qy -= 24;
    updateWarpPreview(26,1300);
  };
  function clickCanvas(id){
    const target = $('cv').querySelector('g[data-id="'+id+'"] > *');
    const rect = target.getBoundingClientRect();
    const opts = {bubbles:true,button:0,pointerId:1,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2};
    // WebKit won't capture a synthetic pointer. Deliver pointerup directly.
    const canvas = $('cv');
    canvas.setPointerCapture = () => {};
    try{
      target.dispatchEvent(new PointerEvent('pointerdown',opts));
      canvas.dispatchEvent(new PointerEvent('pointerup',opts));
    }finally{ delete canvas.setPointerCapture; }
  }
  const group = {group:'curves',groupName:'Contour study'};
  const line = {type:'line',x1:40,y1:90,x2:280,y2:90,stroke:'#214e9e',opacity:.72,
    sw:3,dash:'dash',dl:4,dg:1.5,a1:true,a2:true,as:1.4};
  const path = {type:'path',stroke:'#734096',sw:2,dash:'solid',opacity:.56,closed:true,
    noFill:false,fill:'#f8a654',pts:[{x:90,y:30,k:1},{x:200,y:56},{x:230,y:150},{x:70,y:112}]};
  try{
    await pause(150);
    doc = blankDoc({w:320,h:180});
    doc.shapes = [
      {...line,...group,id:'arrow',name:'Direction'},
      {...path,...group,id:'loop',name:'Contour',pts:clone(path.pts)},
      {...line,...group,id:'hidden',name:'Hidden guide',y1:20,y2:45,hidden:true},
      {...line,id:'solo',name:'Reference',y1:168,y2:168}
    ];
    sel = []; undoStack = []; redoStack = [];
    $('warpGrid').value = '2';
    commitTab(); fitView(); syncPanel();
    const before = snapshot(), original = JSON.parse(before).shapes;
    const originalSVG = exportSVGString(true);
    key('w');
    check(!warpState && $('sec-warpPick').classList.contains('on') &&
      /線|路徑|筆畫|手繪|向量|群組|path|line|stroke|group/i.test($('warpPickHint').textContent),
      'W offers vector targets on a canvas with no images');
    row('hidden').click();
    check(!warpState, 'A hidden layer cannot start a warp');
    folder().click();
    await ready();
    check($('cv').querySelectorAll('[data-warp]').length === warpState.pins.length,
      'Clicking a folder in Layers displays its mesh');
    const previewPaths = () => [...$('cv').querySelectorAll('path')].map(p => p.getAttribute('d')).join(' ');
    const idlePaths = previewPaths();
    bend();
    await waitFor(() => previewPaths() !== idlePaths, 'Moving a pin did not redraw any vector paths');
    check(snapshot() === before && undoStack.length === 0 && exportSVGString(true) === originalSVG &&
      same(projectSnapshot().tabs[activeTab].doc.shapes,original),
      'The live preview leaves artwork, export, saved data and history untouched');
    key('Escape');
    check(!warpState && snapshot() === before && !undoStack.length, 'Escape discards the entire preview');

    folder().click();
    await activateWarp(); await ready();
    applyWarp();
    check(!warpState && snapshot() === before && !undoStack.length, 'An untouched mesh leaves straight lines intact');
    select([]); $('toolWarp').click(); clickCanvas('arrow'); await ready();
    bend(); resetWarp(); applyWarp();
    check(!warpState && snapshot() === before && !undoStack.length, 'Reset restores the original group before Apply');
    folder().click();
    await activateWarp(); await ready();
    bend(); key('Enter');
    const arrow = byId('arrow'), loop = byId('loop');
    check(!warpState && undoStack.length === 1 && order() === 'arrow,loop,hidden,solo',
      'Enter applies a selected group in one edit without reordering layers');
    check(arrow.type === 'path' && arrow.pts.length > 2 && arrow.pts.some(p => Math.abs(p.y-90) > 1) &&
      arrow.pts.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)),
      'A straight arrow gains editable nodes along the bend');
    check(['stroke','sw','dash','dl','dg','a1','a2','as','opacity','name','group','groupName']
      .every(k => arrow[k] === original[0][k]), 'Arrowheads, dash pattern, opacity, layer and group names survive');
    check(loop.type === 'path' && loop.closed && loop.pts.some(p => p.k) && !same(loop.pts,original[1].pts) &&
      ['stroke','sw','fill','noFill','opacity','name','group','groupName'].every(k => loop[k] === original[1][k]),
      'The closed path bends with the arrow and keeps its fill and stroke');
    check(same(byId('hidden'),original[2]) && same(byId('solo'),original[3]),
      'Hidden members and unrelated lines stay untouched');
    const svgDoc = new DOMParser().parseFromString(exportSVGString(true),'image/svg+xml');
    check(!svgDoc.querySelector('parsererror,image') && svgDoc.querySelectorAll('path').length >= 2 &&
      !Object.keys(projectSnapshot().assets).length, 'Applied vector warps need no bitmap in SVG or project data');
    const applied = snapshot();
    undo(); check(snapshot() === before, 'Undo restores every original layer and straight line');
    redo(); check(snapshot() === applied, 'Redo restores the entire bend');
    const data = await readProjectFile(await createProjectFile());
    openProjectData(data);
    const [a,b,c] = doc.shapes;
    check(a.type === 'path' && same(a.pts,arrow.pts) && same(b.pts,loop.pts) && b.closed &&
      a.group && a.group === b.group && a.group === c.group && c.hidden && a.groupName === group.groupName,
      'A reopened .sloth preserves the vector geometry, group and hidden member');
    row(a.id).click(); key('n');
    check($('cv').querySelectorAll('[data-node]').length === a.pts.length,
      'The reopened arrow exposes its path nodes for editing');
    key('Escape');

    row(doc.shapes[3].id).click();
    key('w'); await ready(); bend(); applyWarp();
    const single = doc.shapes[3];
    check(single.type === 'path' && single.pts.length > 2 && single.pts.every(p => Number.isFinite(p.y)) &&
      same(doc.shapes[0].pts,arrow.pts), 'A single horizontal line with zero original height warps independently');
    const saved = snapshot(), active = activeTab;
    select([single.id]); await activateWarp(); await ready(); bend();
    newTab();
    await pause(60);
    check(!warpState && !doc.shapes.length && !$('cv').querySelector('[data-warp]'),
      'Switching tabs invalidates a pending vector preview');
    switchTab(active);
    check(snapshot() === saved, 'A stale preview cannot alter the original tab');

    newTab({w:320,h:180});
    const pixels = document.createElement('canvas');
    pixels.width = 48; pixels.height = 32;
    pixels.getContext('2d').fillRect(0,0,48,32);
    assets.sample = pixels.toDataURL('image/png');
    await loadAsset('sample');
    doc.shapes = [
      {...line,...group,id:'mixedLine',name:'Line'},
      {...path,...group,id:'mixedPath',name:'Loop',pts:clone(path.pts)},
      {type:'rect',...group,id:'box',x:12,y:95,w:20,h:18,sw:2,stroke:'#4488cc',fill:'#ffffff',opacity:1},
      {type:'image',...group,id:'photo',asset:'sample',x:8,y:5,w:48,h:32,opacity:1}
    ];
    select([]);
    const mixed = snapshot(), fixed = clone(doc.shapes.slice(2));
    folder().click(); await activateWarp(); await ready(); bend(); applyWarp();
    check(byId('mixedLine').type === 'path' && !same(byId('mixedPath').pts,path.pts) &&
      same(doc.shapes.slice(2),fixed), 'A mixed folder warps only its visible lines and paths');
    undo();
    check(snapshot() === mixed, 'Undo also restores a mixed group');
    select([]); key('w'); clickCanvas('mixedLine'); await ready(); bend(); applyWarp();
    check(byId('mixedLine').type === 'path' && !same(byId('mixedPath').pts,path.pts) &&
      same(doc.shapes.slice(2),fixed), 'Picking a grouped line on the canvas bends the visible strokes together');
    undo();
    const vectors = clone(doc.shapes.slice(0,3));
    select([]); key('w'); row('photo').click(); await ready(); bend(); applyWarp();
    check(byId('photo').asset !== 'sample' && same(doc.shapes.slice(0,3),vectors),
      'Picking the image row in a mixed folder still warps only that image');
    undo();
    select([]); key('w'); row('mixedPath').click(); await ready(); bend(); cancelWarp();
    await pause(60);
    check(!warpState && snapshot() === mixed && !undoStack.length,
      'Canceling a grouped path preview leaves every mixed layer unchanged');
    folder().click(); await activateWarp(); await ready(); bend();
    byId('mixedLine').x1 += 6;
    const revised = snapshot();
    applyWarp();
    check(!warpState && snapshot() === revised && !undoStack.length,
      'A stale mesh cannot overwrite newer coordinates or partially change the group');
    post({passed:true});
  }catch(error){ post({log:'FAIL: '+error.message+'\n'+error.stack,passed:false}); }
})();
