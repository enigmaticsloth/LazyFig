// A4 through the real preset, canvas, first image, and export code paths.
(async () => {
  const post = value => window.webkit.messageHandlers.testResult.postMessage(value);
  const check = (ok, message) => {
    if(!ok) throw new Error(message);
    post({log:'PASS: '+message});
  };
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const near = (a,b,tolerance) => Math.abs(a-b) < tolerance;
  try{
    await frame();
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    c.getContext('2d').fillRect(0,0,256,256);
    const file = new File([await new Promise(resolve => c.toBlob(resolve))], 'square.png', {type:'image/png'});
    $('app').style.width = '900px';
    $('app').style.height = '600px';
    $('expWidth').value = '180';
    for(const ppi of [300,600,1200]){
      for(const portrait of [true,false]){
        const label = 'A4 ' + (portrait ? 'portrait ' : 'landscape ') + ppi + ' ppi';
        const [mmW,mmH] = portrait ? [210,297] : [297,210];
        const w = Math.round(mmW*ppi/25.4), h = Math.round(mmH*ppi/25.4);
        $('btnNew').click();
        $('presetGrid').querySelector('[data-p="0"]').click();
        if(!portrait) $('newSwap').click();
        $('newPPI').value = ppi;
        $('newCreate').click();
        await frame();
        const paper = boardLayer.lastElementChild.getBoundingClientRect();
        const r = stage.getBoundingClientRect();
        check(doc.w === w && doc.h === h && doc.ppi === ppi &&
          near(paper.width/paper.height, mmW/mmH, .0004) &&
          paper.left >= r.left && paper.right <= r.right && paper.top >= r.top && paper.bottom <= r.bottom,
          label+' fits in the viewport with the correct printed aspect ratio');
        const name = tabs[activeTab].name;
        await importImageFiles([file]);
        check(doc.w === w && doc.h === h && doc.ppi === ppi && name === tabs[activeTab].name &&
          doc.shapes[0].w === doc.shapes[0].h, label+' survives first square image import');
        const px = exportPixels(doc, exportWidthMM(), ppi, false);
        check(px.w === w && px.h === h && near(exportWidthMM(),mmW,.05),
          label+' exports to the expected pixel dimensions independent of the previous tab');
        const svg = new DOMParser().parseFromString(exportSVGString(false), 'image/svg+xml').documentElement;
        check(near(parseFloat(svg.getAttribute('width')),mmW,.05) && near(parseFloat(svg.getAttribute('height')),mmH,.05),
          label+' SVG physical dimensions');
        if(ppi === 300){
          const out = await renderRaster(false);
          const pdf = await encodePDF(out.ctx.getImageData(0,0,w,h).data,w,h,out.dpi,false);
          const box = new TextDecoder().decode(pdf.subarray(0,512)).match(/\/MediaBox\[0 0 ([\d.]+) ([\d.]+)\]/);
          check(out.cnv.width === w && out.cnv.height === h && box &&
            near(+box[1]*25.4/72,mmW,.05) && near(+box[2]*25.4/72,mmH,.05),
            label+' raster dimensions and PDF MediaBox');
          out.cnv.width = out.cnv.height = 1;
        }
      }
    }
    switchTab(0);
    check($('expWidth').value === '180','Custom print width is retained on the original tab');
    post({passed:true});
  }catch(e){ post({log:'FAIL: '+e.message+'\n'+e.stack,passed:false}); }
})();
