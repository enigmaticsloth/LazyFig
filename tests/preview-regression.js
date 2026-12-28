// Run with webkit-runner and project argument '-'. All artwork is synthetic.
(async () => {
  const post = value => window.webkit.messageHandlers.testResult.postMessage(value);
  const check = (ok, message) => {
    if(!ok) throw new Error(message);
    post({log:'PASS: ' + message});
  };
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const waitFor = async predicate => {
    for(let i = 0; i < 100; i++){
      if(predicate()) return;
      await pause(30);
    }
    throw new Error('Preview did not finish in time');
  };
  // Independent reference: breadth-first traversal with explicit x/y bounds.
  function referenceMask({w,h,data}, p){
    const queue = [], seen = new Set();
    const add = (x,y) => {
      if(x < 0 || y < 0 || x >= w || y >= h || seen.has(y*w+x)) return;
      seen.add(y*w+x);
      queue.push([x,y]);
    };
    for(let y=0; y<h; y++) for(let x=0; x<w; x++){
      if(!p.contig || !x || !y || x === w-1 || y === h-1) add(x,y);
    }
    let alpha = new Uint8ClampedArray(w*h).fill(255);
    for(const [x,y] of queue){
      const i = y*w+x;
      const d = Math.sqrt((data[4*i]-p.r)**2 + (data[4*i+1]-p.g)**2 + (data[4*i+2]-p.b)**2)/4.41673;
      if(p.contig && d > p.tol+p.soft) continue;
      alpha[i] = d <= p.tol ? 0 : p.soft <= 0 ? 255 : Math.min(255,Math.round((d-p.tol)/p.soft*255));
      if(p.contig){ add(x-1,y); add(x+1,y); add(x,y-1); add(x,y+1); }
    }
    for(let pass=0; pass<p.shrink; pass++){
      alpha = alpha.map((a,i) => {
        const x = i%w;
        return ((x && !alpha[i-1]) || (x < w-1 && !alpha[i+1]) || alpha[i-w] === 0 || alpha[i+w] === 0) ? 0 : a;
      });
    }
    return alpha;
  }
  try{
    await pause(150);
    let seed = 0x15812;
    const rand = n => {
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
      return Math.floor(seed/4294967296*n);
    };
    for(let trial=0; trial<400; trial++){
      const w = 1+rand(24), h = 1+rand(24);
      const data = Uint8ClampedArray.from({length:w*h*4}, () => rand(256));
      const p = {r:rand(256),g:rand(256),b:rand(256),tol:rand(101),soft:trial%3 ? rand(41) : 0,
        contig:!!(trial%2),shrink:rand(5)};
      const ref = referenceMask({w,h,data},p), mask = computeBgMask({w,h,data},p);
      if(!ref.every((a,i) => a === mask[i])) throw new Error('Mask mismatch at trial '+trial);
    }
    post({log:'PASS: 400 seeded masks match the reference pixel for pixel, including feathering and shrink'});
    const source = document.createElement('canvas');
    source.width = 2000;
    source.height = 80;
    const ctx = source.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 2000, 80);
    ctx.fillStyle = '#000000';
    ctx.fillRect(20, 20, 30, 30);
    assets.original = source.toDataURL('image/png');
    await loadAsset('original');
    const id = uid();
    doc.shapes.push({type:'image', id, asset:'original', x:0, y:0, w:2000, h:80, opacity:1});
    sel = [id];
    render(); syncPanel();
    const before = snapshot();
    const historyLength = undoStack.length;
    const current = () => byId(id).asset;
    const alpha = async (x,y) => {
      await loadAsset(current());
      const {data,w} = imageSourcePixels(byId(id));
      return data[4*(w*y+x)+3];
    };
    check(['bgTol','bgSoft','bgShrink'].every(k => $(k).value === $(k+'Val').textContent),
      'Background removal uses the values shown beside the sliders');
    await startBgRemove(id, true);
    await waitFor(() => bgState?.preview);
    check(shapesLayer.querySelector('image').getAttribute('href') === bgState.preview &&
      bgState.preview !== assets.original, 'Background removal is visible in the editor');
    check(snapshot() === before && Object.keys(assets).length === 1 &&
      projectSnapshot().assets.original === assets.original &&
      autosaveSession().assetIds.join() === 'original' &&
      exportSVGString(true).includes(assets.original),
      'Project, backup and SVG keep the original until Apply');
    const raster = await renderRaster(true);
    check(raster.ctx.getImageData(5,5,1,1).data[3] === 255,
      'Raster export also ignores unapplied preview pixels');
    newTab();
    switchTab(0);
    check(!bgState && snapshot() === before && projectSnapshot().assets.original === assets.original,
      'New tab during preview leaves a complete editable original');

    await startBgRemove(id, false);
    switchTab(1); switchTab(0);
    check(!bgState && !$('bgEyedrop').classList.contains('on') && stage.className !== 'c-cross',
      'Switching tabs cancels colour picking and its pending timer');
    const pending = startBgRemove(id, false);
    switchTab(1); switchTab(0);
    await pending;
    check(!bgState, 'A delayed decode cannot reopen background removal after switching tabs');
    await startBgRemove(id, true);
    $('bgApply').click();
    check(current() !== 'original' && await alpha(5,5) === 0 && await alpha(25,25) === 255,
      'Applying immediately removes white and preserves the black foreground');
    const result = current();
    check(undoStack.length === historyLength + 1, 'Apply records exactly one history entry');
    undo();
    check(snapshot() === before && await alpha(5,5) === 255, 'Undo recovers the original image');
    redo();
    check(current() === result && await alpha(5,5) === 0, 'Redo recovers the applied image');
    undo();
    await startBgRemove(id, true);
    await waitFor(() => bgState?.preview);
    $('bgColor').value = '#000000';
    $('bgColor').dispatchEvent(new Event('input'));
    $('bgApply').click();
    check(await alpha(5,5) === 255, 'Quick Apply flushes the latest slider or colour change');
    await startBgRemove(id, true);
    undo();
    await pause(220);
    check(!bgState && snapshot() === before, 'Undo during a pending preview discards it safely');

    await startWarp(id);
    $('warpApply').click();
    check(!warpState && snapshot() === before && imgCache[current()].w === 2000 &&
      undoStack.length === historyLength, 'Applying an untouched mesh preserves all original pixels and history');
    await startWarp(id);
    warpState.pins[0].qx += 5;
    resetWarp(); applyWarp();
    check(snapshot() === before, 'Reset followed by Apply also preserves the original');
    await startWarp(id);
    warpState.pins[0].qx += 5;
    switchTab(1); switchTab(0);
    await pause(50);
    check(!warpState && snapshot() === before && !$('sec-warp').classList.contains('on'),
      'A pending mesh render cannot affect another tab');
    const pendingWarp = startWarp(id);
    cancelWarp();
    await pendingWarp;
    check(!warpState, 'Cancelling during decode prevents a late mesh preview');
    await startWarp(id);
    warpState.pins[0].qx += 5;
    applyWarp();
    check(current() !== 'original' && undoStack.length === historyLength + 1,
      'Applying a changed mesh still records a real edit');
    undo();
    check(snapshot() === before, 'Warp undo restores the original asset and placement');
    post({passed:true});
  }catch(error){ post({log:'FAIL: '+error.message+'\n'+error.stack,passed:false}); }
})();
