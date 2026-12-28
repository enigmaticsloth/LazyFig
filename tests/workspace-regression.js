// Mock the picker, not project encoding. Also see native-save.swift for real
// disk writes and preview/smoke.py for real FileSystemFileHandle writes.
(async () => {
  const post = data => window.webkit.messageHandlers.testResult.postMessage(data);
  const check = (ok, message) => {
    if(!ok) throw new Error(message);
    post({log:'PASS: '+message});
  };
  const tick = () => new Promise(resolve => setTimeout(resolve,20));
  async function waitFor(test){
    for(let i=0; i<200; i++){ if(test()) return; await tick(); }
    throw new Error('Timed out');
  }
  const key = (key, opts={}, target=document) => target.dispatchEvent(
    new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...opts}));
  const errors = [];
  window.alert = msg => errors.push(msg);
  function fileHandle(name, data){
    let rev = 1;
    return {
      name, writes:0,
      getFile(){ return new File([data],name,{lastModified:rev}); },
      touch(){ rev++; },
      createWritable(){
        let temp;
        return {write(blob){temp=blob;}, close:() => {data=temp; rev++; this.writes++;}};
      }
    };
  }
  try{
    await waitFor(() => autosaveReady);
    const rect = {id:'r',type:'rect',x:4,y:5,w:12,h:14,opacity:1,fill:'#00ff00',stroke:'#000',sw:1};
    const fixture = {v:2,activeTab:0,tabs:[{name:'Page',doc:{...blankDoc({w:100,h:90}),shapes:[rect]}}],assets:{}};
    const blob = await createProjectFile(fixture);
    const a = fileHandle('original.sloth',blob);
    const b = fileHandle('copy.sloth',blob);
    let picks = 0, cancel = false;
    window.showOpenFilePicker = async () => [a];
    window.showSaveFilePicker = async () => {
      picks++;
      if(cancel) throw new DOMException('Cancel','AbortError');
      return b;
    };
    key('o',{ctrlKey:true});
    await waitFor(() => projectTarget);
    check(projectTarget.handle === a && projectCloseState() === 'clean','Open establishes the .sloth destination only after validation');
    const id = doc.shapes[0].id;
    sel = [id];
    view.z *= 1.25; render();
    check(!hasChanges(),'Zoom and selection do not change the saved layout');
    key('ArrowRight'); undo(); key('ArrowRight');
    check(undoStack.length === 1 && !redoStack.length && hasChanges(),'Nudging immediately after undo starts a new edit');
    const saving = flCommand('save');
    check(projectCloseState() === 'saving' && !(await saveProject()),'Multiple saves and quitting are guarded during encoding');
    renameActiveTab('Changed during save');
    check(await saving && hasChanges() && !picks && a.writes === 1,'First save after open writes the original and preserves concurrent edits');
    key('s',{metaKey:true});
    await waitFor(() => !savingProject);
    check(!hasChanges() && a.writes === 2 && (await readProjectFile(a.getFile())).tabs[0].name === 'Changed during save',
      'Command-S writes again with no picker');
    const before = projectTarget;
    cancel = true;
    check(!(await flCommand('saveAs')) && !errors.length && projectTarget === before,'Cancelled Save As keeps the original destination');
    key('S',{metaKey:true,shiftKey:true});
    await waitFor(() => !savingProject);
    check(picks === 2 && a.writes === 2 && !errors.length && projectTarget === before,
      'Command-Shift-S opens Save As and cancellation preserves the current file');
    cancel = false;
    key('S',{ctrlKey:true,shiftKey:true});
    await waitFor(() => !savingProject);
    check(picks === 3 && b.writes === 1 && projectTarget.handle === b,'Ctrl-Shift-S chooses a new file');
    const label = {id:uid(),type:'text',x:0,y:0,w:60,h:10,text:'Text',size:12,family:'sans',color:'#222',opacity:1};
    doc.shapes.push(label); startTextEdit(label.id);
    await tick();
    txtEdit.value = 'Figure 1 圖';
    key('s',{ctrlKey:true},txtEdit);
    await waitFor(() => !savingProject);
    check(!editingTextId && b.writes === 2 && a.writes === 2 && (await readProjectFile(b.getFile())).tabs[0].doc.shapes[1].text === 'Figure 1 圖',
      'Ctrl-S while typing commits text to the new file only');
    $('btnNew').click();
    key('Delete'); flCommand('delete'); key('s',{ctrlKey:true});
    check(doc.shapes.length === 2 && !savingProject,'Modal dialog blocks editing shortcuts');
    $('newCancel').click();
    newTab();
    key('Tab',{ctrlKey:true,shiftKey:true});
    check(activeTab === 0,'Previous tab shortcut works');
    pushHistory(); doc.shapes[0].x += 9; undo();
    closeTab(1);
    check(doc.shapes[0].x === 5 && !hasChanges(),'Closing a background tab preserves undo and active content');
    b.touch(); renameActiveTab('Unsaved');
    check(!(await saveProject()) && errors.pop()?.includes('變更') && hasChanges() && b.writes === 2,
      'Changed-on-disk projects are protected');
    try{ await openProjectFile(new File(['{}'],'bad.sloth'),a); }catch(e){}
    check(projectTarget.handle === b,'Failed open does not change the save destination');
    await openProjectFile(a.getFile(),a);
    check(!projectTarget && hasChanges() && tabs.length === 2,'Merged projects require a fresh destination');
    cancel = true;
    check(!(await saveProject()) && picks === 4 && b.writes === 2 && a.writes === 2,'A cancelled merge save overwrites neither project');
    check(!errors.length,'No unexpected errors');
    post({passed:true});
  }catch(e){ post({log:'FAIL: '+e.message+'\n'+e.stack+'\n'+errors.join('\n'),passed:false}); }
})();
