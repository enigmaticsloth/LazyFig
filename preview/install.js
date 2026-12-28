(() => {
  const help = document.getElementById('btnHelp');
  const status = document.createElement('span');
  status.id = 'offlineStatus';
  status.setAttribute('role', 'status');
  status.style.color = 'var(--mut)';
  help.before(status);
  const failed = () => { status.textContent = '無法啟用離線模式，請保持啟動程式開啟'; };
  if (!('serviceWorker' in navigator)) return failed();

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    const install = document.createElement('button');
    install.textContent = '安裝 FigureLab';
    install.className = 'primary';
    install.onclick = async () => {
      install.remove();
      await event.prompt();
    };
    help.before(install);
    window.addEventListener('appinstalled', () => install.remove(), { once: true });
  });

  navigator.serviceWorker.register('/worker.js', { updateViaCache: 'none' }).then(reg => {
    const showUpdate = () => { status.textContent = '新版已備妥，儲存後關閉所有 FigureLab 預覽視窗再重開'; };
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
      status.textContent = '離線就緒';
    }
  }).catch(failed);
})();
