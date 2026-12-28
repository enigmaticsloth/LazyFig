// Run against both revisions with the same WebKit runner. Times are descriptive,
// not pass/fail thresholds. render() excludes the later compositor frame.
(async () => {
  const post = data => window.webkit.messageHandlers.testResult.postMessage(data);
  const measure = async (name, n, fn) => {
    await fn();
    const times = [];
    for(let i=0; i<n; i++){
      const start = performance.now();
      await fn();
      times.push(performance.now() - start);
    }
    times.sort((a,b) => a-b);
    post({log:name + ' median ' + times[Math.floor(n/2)].toFixed(2) + ' ms, n=' + n});
  };
  try{
    await new Promise(r => setTimeout(r,200));
    autosaveReady = false;
    clearTimeout(saveTimer);
    for(const n of [100,500,1000]){
      doc.shapes = Array.from({length:n}, (_,i) => ({
        type:'text', id:'t'+i, x:i%40*32, y:Math.floor(i/40)*25, w:35, h:20,
        size:12, family:'sans', color:'#333333', text:'Fig. '+i, opacity:1
      }));
      sel = ['t0'];
      render();
      const node = shapesLayer.querySelector('[data-id="t0"] [data-txt] tspan');
      await measure(n+' labels, move one', 15, () => { doc.shapes[0].x++; render(); });
      if(!node.isConnected || +node.getAttribute('x') !== doc.shapes[0].x)
        throw new Error('Label did not move in place');
    }
    const src = { w:3000, h:2000, data:new Uint8ClampedArray(3000*2000*4).fill(255) };
    const params = {r:255,g:255,b:255,tol:10,soft:2,shrink:0,contig:true};
    await measure('6 MP white contiguous mask', 5, () => computeBgMask(src,params));
    await measure('6 MP white PNG data URL', 5, () => rgbaToDataURL(src.data,src.w,src.h));
    // Same image repeated in several panels. Project storage contains one original.
    assets.orig = rgbaToDataURL(src.data,src.w,src.h);
    await loadAsset('orig');
    sel = [];
    doc = blankDoc({w:3000,h:2000});
    doc.shapes = Array.from({length:4}, (_,i) => ({
      type:'image', id:'i'+i, asset:'orig', x:i%2*1500, y:Math.floor(i/2)*1000, w:1500, h:1000, opacity:1
    }));
    render();
    await measure('Project preview + encoding (6000 × 4000)', 3, () => createProjectFile());
    post({passed:true});
  } catch(e){ post({log:'FAIL: '+e.message+'\n'+e.stack,passed:false}); }
})();
