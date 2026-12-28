// Use webkit-runner with project argument '-'. IDs below are in paint order.
(async () => {
  const post = value => window.webkit.messageHandlers.testResult.postMessage(value);
  const check = (ok,message) => {
    if(!ok) throw new Error(message);
    post({log:'PASS: '+message});
  };
  const box = (id,group,x,y,w,h) => ({
    id,group,x,y,w,h,type:'rect',stroke:'#222222',fill:'#4488cc',sw:2,opacity:1
  });
  function fixture(ids){
    doc = blankDoc({w:200,h:180});
    doc.shapes = [
      box('a','g1',15,10,10,8), box('b','g1',30,20,5,12), box('c','g1',40,25,10,10),
      box('d','g2',90,75,10,10), box('e','g2',110,95,15,15), box('f',null,170,140,10,10)
    ];
    sel = [...ids];
    undoStack = []; redoStack = [];
    commitTab(); render(); syncPanel();
  }
  const order = () => doc.shapes.map(s => s.id).join('');
  const positions = axis => doc.shapes.map(s => s[axis]).join(',');
  try{
    await new Promise(r => setTimeout(r,150));
    for(const [ids,op,expected] of [
      ['cba','up','deabcf'], ['de','down','deabcf'], ['abc','front','defabc'], ['ed','back','deabcf'],
      ['f','down','abcfde'], ['abcde','up','fabcde'], ['abcf','back','abcfde'],
      ['b','up','acbdef'], ['b','down','bacdef'], ['a','front','bcadef'], ['c','back','cabdef'],
      ['ca','front','bacdef'], ['bde','up','acbfde']
    ]){
      fixture(ids);
      zorder(op);
      check(order() === expected && sel.join('') === ids && undoStack.length === 1,
        ids+' '+op+' preserves sibling order and selection ('+expected+')');
    }
    undo();
    check(order() === 'abcdef', 'Undo restores internal and top-level moves together');
    redo();
    check(order() === 'acbfde', 'Redo restores both ordering changes');
    fixture('c');
    zorder('up'); zorder('front');
    check(order() === 'abcdef' && !undoStack.length, 'A member at its group boundary cannot escape or add undo steps');

    fixture('abc');
    const units = selectionUnits();
    check(units.length === 1 && units[0].ids.join('') === 'abc' &&
      JSON.stringify(units[0].b) === JSON.stringify({x:15,y:10,w:35,h:25}) &&
      selectionUnits(['a','b']).length === 2, 'Only a complete group shares one bounding box');
    align('cx'); align('cy');
    check(positions('x') === '82.5,97.5,107.5,90,110,170' && positions('y') === '77.5,87.5,92.5,75,95,140',
      'Centering a single group on the canvas preserves all internal offsets');
    fixture('b'); align('l');
    check(positions('x') === '15,0,40,90,110,170', 'A member can be aligned independently');
    fixture('abcde'); align('dx');
    check(!undoStack.length, 'Distribution needs three units even if five shapes are selected');
    align('r');
    check(positions('x') === '90,105,115,90,110,170', 'Alignment uses the edge of each complete group');
    fixture('fedcba');
    align('dx'); align('dy');
    check(positions('x') === '15,30,40,92.5,112.5,170' && positions('y') === '10,20,25,70,90,140',
      'Distribution spaces groups by their outer bounds and leaves both endpoints fixed');
    undo(); undo();
    check(positions('x') === '15,30,40,90,110,170' && positions('y') === '10,20,25,75,95,140',
      'Each distribution is one undo step');
    fixture('abc');
    const folder = () => layerList.querySelector('[data-group="g1"]');
    const row = id => layerList.querySelector('[data-id="'+id+'"]');
    check($('alDx').disabled && $('alignRef').textContent.includes('畫布'),'Group counts as a single alignment target in the panel');
    row('b').querySelector('.eye').click();
    folder().querySelector('.eye').click();
    check(doc.shapes.slice(0,3).every(s => s.hidden) && !byId('d').hidden,'The folder hides only its own members');
    folder().querySelector('.eye').click();
    check(byId('b').hidden && !byId('a').hidden && !byId('c').hidden,'Showing a folder preserves individually hidden members');
    moveLayerRow(row('f'),folder(),'inside');
    check(byId('f').group === 'g1' && order() === 'abcfde','Dropping on the folder joins that group');
    moveLayerRow(row('f'),folder(),'above');
    check(!byId('f').group && order() === 'abcfde','Dropping outside the folder removes that member');
    folder().click();
    duplicateSel();
    const copies = doc.shapes.slice(-3);
    check(copies[0].group !== 'g1' && copies.every(s => s.group === copies[0].group),
      'Duplicated group is independent');
    folder().querySelector('.fold').click();
    check(!row('a') && byId('a').groupFolded,'The disclosure control folds the list');
    const data = await readProjectFile(await createProjectFile());
    openProjectData(data);
    check(doc.shapes[0].groupFolded && doc.shapes[0].group !== 'g1' &&
      doc.shapes[0].group === doc.shapes[2].group && doc.shapes[1].hidden,
      'Reopening remaps grouped shapes and retains folding and child visibility');
    post({passed:true});
  }catch(error){ post({log:'FAIL: '+error.message+'\n'+error.stack,passed:false}); }
})();
