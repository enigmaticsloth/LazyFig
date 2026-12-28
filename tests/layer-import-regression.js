(async () => {
  const post = value => window.webkit.messageHandlers.testResult.postMessage(value);
  const check = (ok, message) => {
    if(!ok) throw new Error(message);
    post({log:'PASS: ' + message});
  };
  const alerts = [];
  window.alert = message => alerts.push(message);

  // A real, small ASCII PDF 1.5. The catalog order is deliberately different
  // from paint order. /Spare belongs to no content on this page.
  function fixture(name, mode = 'layers'){
    const flat = mode === 'flat' || mode === 'noGroups' || mode === 'warning';
    const shared = '0 0 0 rg 10 10 5 5 re f\n';
    const label = '0 0 1 rg BT /F1 9 Tf 1 0 0 1 10 20 Tm (Top Text) Tj 0 1 -1 0 40 10 Tm (Rot) Tj ET\n';
    const top = mode === 'text' ? label : mode === 'labels' ? shared + label :
                mode === 'occluded' ? label + shared :
                mode === 'stretched' ? label.replace('1 0 0 1 10','1.7 0 0 1 10') :
                '0 0 1 rg 30 25 40 25 re f';
    const stream = mode === 'warning' ? 'BT /F1 2 Tf (Illustrator saved without PDF Content. Create PDF Compatible File) Tj ET\n' :
      flat ? shared + (mode === 'noGroups' ? label : '') :
      (mode === 'mixed' ? shared : '') +
      '/OC /Bottom BDC 1 0 0 rg 10 10 40 30 re f EMC\n' +
      '/OC /Top BDC ' + top + ' EMC\n' +
      '/OC /Hidden BDC 0 1 0 rg 20 15 25 20 re f EMC\n';
    const oc = '/OCProperties << /OCGs [6 0 R 5 0 R 7 0 R 8 0 R] /D << /Order [6 0 R 5 0 R 7 0 R 8 0 R] /OFF [7 0 R] >> >>';
    const objects = [
      `<< /Type /Catalog /Pages 2 0 R ${flat ? '' : oc} >>`,
      '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 60] /Contents 4 0 R /Resources << /Font << /F1 9 0 R >> /Properties << /Bottom 5 0 R /Top 6 0 R /Hidden 7 0 R >> >> >>',
      `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
      ...['Bottom','Top','Hidden','Spare'].map(label => `<< /Type /OCG /Name (${label}) >>`),
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-BoldOblique >>'
    ];
    let text = '%PDF-1.5\n', xref = '0000000000 65535 f \n';
    objects.forEach((body, i) => {
      xref += String(text.length).padStart(10,'0') + ' 00000 n \n';
      text += `${i+1} 0 obj\n${body}\nendobj\n`;
    });
    text += `xref\n0 ${objects.length+1}\n${xref}trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${text.length}\n%%EOF\n`;
    return new File([text], name, {type:name.endsWith('.pdf') ? 'application/pdf' : ''});
  }
  let choice, dialogs = 0, disableText = false;
  const dlg = $('layerDlg');
  const open = dlg.showModal.bind(dlg);
  dlg.showModal = () => {
    dialogs++;
    open();
    if(disableText) $('layerText').click();
    if(choice === 'escape') dlg.close();
    else $(choice).click();
  };
  try{
    await new Promise(r => setTimeout(r,150));
    $('expDetail').checked = false;
    $('expDpi').value = '300';
    $('expWidth').value = '';
    const ai = fixture('Specimen.ai');
    const pdf = fixture('Specimen.pdf');
    const title = tabs[activeTab].name;
    choice = 'escape';
    await importImageFiles([ai]);
    check(dialogs === 1 && !alerts.length, 'PDF-compatible AI with real layers opens the chooser ' + alerts.join(', '));
    check(!doc.shapes.length && !undoStack.length && tabs[activeTab].name === title, 'Dismissing the dialog keeps canvas, history and tab unchanged');
    choice = 'layerSplit';
    await importImageFiles([ai]);
    check(doc.shapes.map(s => s.name).join(',') === 'Bottom,Top,Hidden', 'OCGs are imported in page paint order without unrelated groups');
    const [bottom, top, hidden] = doc.shapes;
    check(hidden.hidden && sel[0] === top.id, 'Visibility and frontmost visible selection survive import');
    check(doc.w === 484 && doc.h === 324 && bottom.x === 0 && bottom.y === 80 && top.x === 160 && top.y === 0,
          'Tight bounds and relative offsets are preserved at one scale');
    const pixels = async () => (await renderRaster(true)).ctx.getImageData(0,0,doc.w,doc.h).data;
    const split = await pixels();
    const pixel = (data,x,y) => [...data.slice((x+doc.w*y)*4,(x+doc.w*y)*4+4)].join(',');
    check(pixel(split,210,150) === '0,0,255,255' && pixel(split,10,10) === '0,0,0,0', 'Overlap and transparency are rendered correctly');
    top.hidden = true;
    check(pixel(await pixels(),210,150) === '255,0,0,255', 'Hiding a layer reveals the original pixels beneath');
    top.hidden = false;
    hidden.hidden = false;
    check(pixel(await pixels(),210,150) === '0,255,0,255', 'Previously hidden layer has its own artwork');
    hidden.hidden = true;
    undo();
    check(!doc.shapes.length && redoStack.length === 1, 'One undo removes the entire layered import');
    await importImageFiles([new File(['%!-PS'], 'legacy.ai')]);
    check(alerts.pop()?.includes('建立 PDF 相容檔案') && redoStack.length === 1, 'Non-compatible AI gives recovery advice and preserves redo');
    await importImageFiles([fixture('Warning.ai','warning')]);
    check(alerts.pop()?.includes('未內嵌') && redoStack.length === 1, 'An Illustrator warning-only PDF wrapper is not imported as artwork');
    await importImageFiles([new File(['invalid'], 'unknown.tiff')]);
    check(alerts.pop()?.includes('PNG') && redoStack.length === 1, 'Unsupported TIFF decoding explains how to import a PNG');
    choice = 'layerFlat';
    await importImageFiles([pdf]);
    const flat = await pixels();
    check(doc.shapes.length === 1 && flat.length === split.length && flat.every((v,i) => v === split[i]), 'PDF flattening matches the split AI composite pixel for pixel');
    choice = 'layerSplit';
    await importImageFiles([pdf],{x:310,y:190});
    const b = boundsOf(doc.shapes.slice(1).map(s => s.id));
    check(doc.shapes.length === 4 && Math.abs(b.x+b.w/2-310)<1e-6 && Math.abs(b.y+b.h/2-190)<1e-6, 'Dropping a layered PDF uses one centered placement');
    const count = dialogs;
    await importImageFiles([fixture('Flat.ai','flat')]);
    check(dialogs === count && doc.shapes.length === 5 && $('hint').textContent.includes('沒有可拆分'), 'Flat AI imports once and explains the missing layers');
    await importImageFiles([fixture('Mixed.pdf','mixed')]);
    check(dialogs === count && doc.shapes.length === 6 && $('hint').textContent.includes('不屬於'), 'Untagged marks are never duplicated across layers');
    newTab();
    const textAI = fixture('Caption.ai','text');
    await importImageFiles([textAI]);
    const [base, label, rotated] = doc.shapes;
    check(label.group && label.group === rotated.group && label.groupName === 'Top' &&
          !base.group && layerList.querySelector('.folder .lname').textContent === 'Top',
          'Multiple labels from one PDF layer share its named folder');
    check(label?.type === 'text' && label.text === 'Top Text' && label.color === '#0000ff' && label.size === 72 &&
          label.bold && label.italic && !label.asset && doc.shapes.length === 4, 'Text OCG becomes native editable text with size, colour, weight and style');
    check(rotated.text === 'Rot' && rotated.rot === -90, 'Rotated labels preserve orientation');
    const delta = rotPt(-rotated.w/2, rotated.size*.88-rotated.h/2, rotated.rot);
    check(Math.abs(rotated.x+rotated.w/2+delta.x-base.x-242)<1 &&
          Math.abs(rotated.y+rotated.h/2+delta.y-base.y-242)<1, 'Rotated baseline stays aligned to the artwork');
    check(Math.abs(label.x-base.x-2)<.01 && Math.abs(label.y+label.size*.88-base.y-162)<.01, 'Label baseline is aligned to artwork');
    label.hidden = rotated.hidden = true;
    const background = await pixels();
    check(background.every((v,i) => i%4 !== 2 || v === 0), 'Hiding both labels leaves no blue text behind');
    label.hidden = rotated.hidden = false;
    startTextEdit(label.id);
    txtEdit.value = '更新後的標籤';
    txtEdit.dispatchEvent(new Event('input', {bubbles:true}));
    const file = await createProjectFile(projectSnapshot());
    openProjectData(await readProjectFile(new File([file], 'Labels.sloth')));
    const reopened = doc.shapes.filter(s => s.type === 'text');
    check(reopened.length === 2 && reopened[0].text === '更新後的標籤' && reopened[1].rot === -90 &&
          !doc.shapes.some(s => s.text === 'Top Text'), 'A .sloth round-trip retains the edited Unicode label exactly once and preserves rotation');
    const currentTab = activeTab, beforeSwitch = layoutKey();
    switchTab(0);
    reopened[1].w += 10; // Simulate text measured on another platform.
    switchTab(currentTab);
    check(layoutKey() === beforeSwitch, 'Refreshing text metrics when revisiting a tab does not mark the project changed');
    const origin = s => {
      const p = rotPt(-s.w/2,s.size*.88-s.h/2,s.rot);
      return [s.x+s.w/2+p.x, s.y+s.h/2+p.y];
    };
    const originalOrigin = origin(reopened[1]);
    startTextEdit(reopened[1].id);
    txtEdit.value = 'Rotated label';
    commitTextEdit();
    check(origin(reopened[1]).every((v,i) => Math.abs(v-originalOrigin[i]) < 1), 'Editing a rotated label preserves its first baseline origin');
    reopened.forEach(s => s.hidden = true);
    check((await pixels()).every((v,i) => v === background[i]), 'Reopened raster layers contain neither the old label nor the replacement');
    newTab();
    disableText = true;
    await importImageFiles([textAI]);
    check(doc.shapes.length === 3 && doc.shapes.every(s => s.type === 'image'), 'Opting out keeps the original text layer as a raster');
    disableText = false;
    undo();
    await importImageFiles([fixture('Labels.pdf','labels')]);
    check(doc.shapes.length === 5 && doc.shapes[1].type === 'image' && doc.shapes[2].text === 'Top Text', 'Mixed text and artwork in a single OCG can be separated');
    undo();
    await importImageFiles([fixture('NoGroups.pdf','noGroups')]);
    check(doc.shapes.length === 3 && doc.shapes[0].type === 'image' && doc.shapes[1].text === 'Top Text', 'Text can also be separated from a PDF with no OCGs');
    undo();
    await importImageFiles([fixture('Occluded.pdf','occluded')]);
    check(doc.shapes.length === 3 && doc.shapes[1].type === 'image' && $('layerTextOption').hidden, 'Graphics painted over text keep their original stacking as one image');
    undo();
    await importImageFiles([fixture('Stretch.pdf','stretched')]);
    const fallback = await pixels();
    check(doc.shapes.length === 3 && doc.shapes[1].type === 'image' &&
          fallback.some((v,i) => i%4 === 2 && v === 255), 'A failed text metric check repaints the original glyphs, with no missing text');
    const pending = importImageFiles([ai]);
    newTab({name:'Other'});
    await pending;
    check(!doc.shapes.length && !undoStack.length && tabs[activeTab].name === 'Other', 'Changing tabs during decode never inserts into the wrong canvas');
    check(!alerts.length, 'No unexpected import errors ' + alerts.join(', '));
    post({passed:true});
  }catch(error){
    post({log:'FAIL: ' + error.message + '\n' + error.stack + '\n' + alerts.join(', '), passed:false});
  }
})();
