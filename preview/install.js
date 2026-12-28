(() => {
  const zoom = document.querySelector('#statusbar .z');
  const status = document.createElement('span');
  status.id = 'offlineStatus';
  status.setAttribute('role', 'status');
  status.style.cssText = 'max-width:32vw; overflow:hidden; text-overflow:ellipsis; white-space:nowrap';
  zoom.before(status);
  const install = document.createElement('button');
  install.id = 'btnInstall';
  install.className = 'primary';
  let message = ['', ''];
  function translate() {
    install.textContent = tr('安裝 LazyFig', 'Install LazyFig');
    status.title = status.textContent = tr(...message);
  }
  function show(zh, en) {
    message = [zh, en];
    translate();
  }
  window.addEventListener('lazyfig-languagechange', translate);
  const failed = () => show('無法啟用離線模式，請保持啟動程式開啟', 'Offline setup failed. Keep the launcher running.');
  if (!('serviceWorker' in navigator)) return failed();

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    translate();
    install.onclick = async () => {
      install.remove();
      await event.prompt();
    };
    zoom.before(install);
  });
  window.addEventListener('appinstalled', () => install.remove(), { once: true });

  navigator.serviceWorker.register('/worker.js', { updateViaCache: 'none' }).then(reg => {
    const showUpdate = () => show('新版已備妥，儲存後關閉所有 LazyFig 預覽視窗再重開',
      'Update ready. Save your work, close all preview windows and tabs, then reopen LazyFig.');
    if (reg.waiting) showUpdate();
    reg.addEventListener('updatefound', () => {
      const next = reg.installing;
      next.addEventListener('statechange', () => {
        if (next.state === 'installed' && reg.active) showUpdate();
        if (next.state === 'redundant' && !reg.active) failed();
      });
    });
    return navigator.serviceWorker.ready;
  }).then(() => {
    if (!status.textContent && !matchMedia('(display-mode: standalone)').matches) {
      show('離線就緒', 'Ready offline');
    }
  }).catch(failed);
})();
