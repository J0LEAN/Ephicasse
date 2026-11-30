// Ephicasse pour ordinateur : une vraie fenêtre d'application qui affiche la version
// en ligne. Chaque modification publiée sur le site apparaît donc toute seule ici,
// sans jamais réinstaller.
const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('path');

const APP_URL = 'https://pepouzeapp.com/Ephicasse/';

if (!app.requestSingleInstanceLock()) app.quit();

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Ephicasse',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#f6f7f9',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  Menu.setApplicationMenu(null);

  // Liens externes (site web, Facebook, claude.ai…) : dans le navigateur habituel.
  const isApp = (url) => url.startsWith(APP_URL);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!isApp(url) && !url.startsWith('file:')) {
      e.preventDefault();
      if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
    }
  });

  // Hors connexion : petite page d'attente qui réessaie toute seule.
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMain) => {
    if (isMain && code !== -3) void win.loadFile(path.join(__dirname, 'offline.html'));
  });

  // Raccourcis : F5 / Ctrl+R recharger, Ctrl+Maj+I outils.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F5' || ((input.control || input.meta) && input.key.toLowerCase() === 'r')) {
      e.preventDefault();
      void win.loadURL(APP_URL);
    }
    if ((input.control || input.meta) && input.shift && input.key.toLowerCase() === 'i') win.webContents.toggleDevTools();
  });

  void win.loadURL(APP_URL);
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
