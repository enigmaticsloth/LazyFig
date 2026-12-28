// Start with a fresh WebKit store, then exercise the saved preference on reload.
(async () => {
  const post = value => window.webkit.messageHandlers.testResult.postMessage(value);
  const check = (ok, message) => {
    if(!ok) throw new Error(message);
    post({log:'PASS: '+message});
  };
  const dialog = $('languageDlg');
  const choice = language => dialog.querySelector('[data-language="'+language+'"]');
  const wait = () => new Promise(resolve => requestAnimationFrame(resolve));
  try{
    const phase = localStorage.getItem('language-test-phase');
    if(phase === 'saved'){
      await wait();
      check(!dialog.open && document.documentElement.lang === 'zh-Hant' &&
        $('btnSave').textContent.trim() === '儲存專案' && tabs[0].name === '未命名 1',
        'A reload restores Traditional Chinese and skips the prompt');
      localStorage.setItem('language-test-phase','invalid');
      localStorage.setItem(LANGUAGE_KEY,'unknown');
      location.reload();
      return;
    }
    check(dialog.open && dialog.lang === 'en' && $('languageTitle').textContent === 'Choose your language' &&
      $('languageClose').hidden && !autosaveReady && !dialog.querySelector('[aria-pressed="true"]'),
      'The first launch asks in English without selecting a language');
    check(!dialog.dispatchEvent(new Event('cancel',{cancelable:true})), 'A first-run choice is required');
    flCommand('new');
    check(!$('newDlg').open, 'The first-run dialog blocks project shortcuts');
    if(phase === 'invalid'){
      choice('zh-Hant').click();
      await wait();
      check(autosaveReady && !hasChanges() && tabs[0].name === '未命名 1' && document.title === 'LazyFig 圖稿編輯器',
        'Invalid preferences recover and a first Chinese launch stays clean');
      post({passed:true});
      return;
    }
    choice('en').click();
    await wait();
    check(autosaveReady && !dialog.open && localStorage.getItem(LANGUAGE_KEY) === 'en' &&
      document.documentElement.lang === 'en' && tabs[0].name === 'Untitled 1' && !hasChanges(),
      'English starts a clean session and saves the preference');
    check($('btnSave').textContent.trim() === 'Save' && $('toolWarp').getAttribute('aria-label') === 'Mesh Warp' &&
      !$('toolWarp').textContent.trim() && $('btnSaveAs').title.includes('Ctrl+Shift+S') &&
      $('btnRecover').textContent === 'Restore Last Work', 'English labels, tooltips, icon-only warp and Help');
    const untranslated = /[\u4e00-\u9fff]/;
    const walker = document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    for(let n; (n = walker.nextNode()); ){
      if(n.parentElement.closest('script,style,pre,#languageDlg')) continue;
      if(untranslated.test(n.data)) throw new Error('Missing English label: '+n.data.slice(0,80));
    }
    for(const el of document.querySelectorAll('[title],[aria-label],[placeholder]')){
      for(const a of ['title','aria-label','placeholder']){
        if(untranslated.test(el.getAttribute(a))) throw new Error('Missing English attribute: '+el.getAttribute(a));
      }
    }
    check(true,'English UI has no residual Chinese labels or tooltips');
    flCommand('new');
    check($('presetGrid').textContent.includes('A4 Portrait') && $('presetGrid').textContent.includes('A4 Landscape'),
      'Dynamic paper presets use English');
    $('newDlg').close();
    $('btnSettings').click();
    check(dialog.open && !$('languageClose').hidden && $('languageTitle').textContent === 'Settings' &&
      choice('en').getAttribute('aria-pressed') === 'true', 'Settings shows the current language');
    $('languageClose').click();
    check(!dialog.open && uiLanguage === 'en','Closing settings preserves the current language');
    newTab({name:'圖層'});
    pushHistory();
    doc.shapes.push({id:'label',type:'text',name:'文字',text:'畫布',family:'sans',x:15,y:20,w:150,h:42,
      size:30,color:'#dddddd',opacity:1,rot:0});
    sel = ['label'];
    render(); syncPanel();
    const state = () => JSON.stringify([layoutKey(),undoStack,redoStack,sel,activeTab,view]);
    const before = state();
    for(const language of ['zh-Hant','en','zh-Hant']){
      flCommand('settings');
      choice(language).click();
      check(state() === before && hasChanges() && $('layerList').querySelector('.lname').textContent === '文字',
        'Switching to '+language+' preserves Chinese content, both tabs, history, selection, view and dirty state');
      check($('layerCount').textContent === (language === 'en' ? '1 layer' : '1 層') &&
        $('helpDlg').querySelectorAll('#btnRecover').length === 1 && $('btnSettings').title.startsWith(language === 'en' ? 'Settings' : '設定'),
        'Live layer counts, recovery action and settings tooltip update in '+language);
    }
    undo();
    check(!doc.shapes.length, 'Undo still works after switching languages');
    redo();
    check(byId('label').text === '畫布','Redo preserves original user text');
    localStorage.setItem('language-test-phase','saved');
    location.reload();
  }catch(e){ post({log:'FAIL: '+e.message+'\n'+e.stack,passed:false}); }
})();
