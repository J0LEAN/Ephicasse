// Ephicasse pour ordinateur : une vraie fenêtre d'application qui affiche la version
// en ligne. Chaque modification publiée sur le site apparaît donc toute seule ici,
// sans jamais réinstaller.
const { app, BrowserWindow, shell, Menu, ipcMain, dialog, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { pathToFileURL } = require('url');

const APP_URL = process.env.EPHICASSE_URL || 'https://pepouzeapp.com/Ephicasse/';

if (!app.requestSingleInstanceLock()) app.quit();

// --- Dossiers des projets : Documents/Ephicasse/<Projet>/ ---------------------
protocol.registerSchemesAsPrivileged([
  { scheme: 'ephifile', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);
const ROOT = () => path.join(app.getPath('documents'), 'Ephicasse');

/** Chemin absolu sûr (refuse tout ce qui sort de ROOT). */
function safe(rel) {
  const root = ROOT();
  const abs = path.resolve(root, String(rel || '').replace(/^[\\/]+/, ''));
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error('Chemin interdit');
  return abs;
}
const cleanName = (n) => String(n).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 150) || 'fichier';

async function uniquePath(dir, name) {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  let candidate = path.join(dir, name);
  for (let i = 2; fs.existsSync(candidate); i++) candidate = path.join(dir, `${base} (${i})${ext}`);
  return candidate;
}

async function walk(dirAbs, relBase, out, depth) {
  let entries = [];
  try { entries = await fsp.readdir(dirAbs, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.name.startsWith('.') || e.name === 'desktop.ini' || e.name === 'Thumbs.db') continue;
    const rel = relBase ? `${relBase}/${e.name}` : e.name;
    const abs = path.join(dirAbs, e.name);
    if (e.isDirectory()) {
      out.push({ name: e.name, rel, dir: true, size: 0, mtime: 0 });
      if (depth < 4 && out.length < 3000) await walk(abs, rel, out, depth + 1);
    } else {
      try {
        const st = await fsp.stat(abs);
        out.push({ name: e.name, rel, dir: false, size: st.size, mtime: st.mtimeMs });
      } catch { /* fichier disparu entre-temps */ }
    }
  }
}

const watchers = new Map();
function watchFolder(folder) {
  if (watchers.has(folder)) return;
  try {
    let t;
    const w = fs.watch(safe(folder), { recursive: true }, () => {
      clearTimeout(t);
      t = setTimeout(() => win && win.webContents.send('eph:changed', folder), 300);
    });
    watchers.set(folder, w);
  } catch { /* pas de surveillance : la liste se rafraîchit à l'ouverture */ }
}

function registerIpc() {
  ipcMain.handle('eph:root', () => ROOT());
  ipcMain.handle('eph:ensure', async (_e, folder) => {
    await fsp.mkdir(safe(folder), { recursive: true });
    return true;
  });
  ipcMain.handle('eph:rename', async (_e, from, to) => {
    const a = safe(cleanName(from)), b = safe(cleanName(to));
    if (fs.existsSync(a) && !fs.existsSync(b)) await fsp.rename(a, b);
    return true;
  });
  ipcMain.handle('eph:list', async (_e, folder) => {
    const abs = safe(folder);
    await fsp.mkdir(abs, { recursive: true });
    watchFolder(folder);
    const out = [];
    await walk(abs, '', out, 0);
    return out;
  });
  ipcMain.handle('eph:open', async (_e, rel) => {
    const abs = safe(rel);
    // Jamais de lancement direct d'un programme : on le montre dans l'explorateur.
    if (/\.(exe|msi|bat|cmd|com|ps1|vbs|js|jse|wsf|scr|lnk|reg|hta)$/i.test(abs)) {
      shell.showItemInFolder(abs);
      return '';
    }
    return shell.openPath(abs);
  });
  ipcMain.handle('eph:reveal', async (_e, rel) => {
    const abs = safe(rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) await shell.openPath(abs);
    else shell.showItemInFolder(abs);
    return true;
  });
  ipcMain.handle('eph:remove', async (_e, rel) => {
    await shell.trashItem(safe(rel)); // corbeille Windows, récupérable
    return true;
  });
  const importInto = async (folder, paths) => {
    const dir = safe(folder);
    await fsp.mkdir(dir, { recursive: true });
    let n = 0;
    for (const p of paths || []) {
      if (!p || !fs.existsSync(p)) continue;
      const dest = await uniquePath(dir, path.basename(p));
      await fsp.cp(p, dest, { recursive: true });
      n++;
    }
    return n;
  };
  ipcMain.handle('eph:pick', async (_e, folder) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] });
    if (r.canceled) return 0;
    return importInto(folder, r.filePaths);
  });
  ipcMain.handle('eph:import', (_e, folder, paths) => importInto(folder, paths));
  ipcMain.handle('eph:download', async (_e, url, folder, name) => {
    if (!/^https:\/\//.test(url)) throw new Error('Adresse refusée');
    const dir = safe(folder);
    await fsp.mkdir(dir, { recursive: true });
    const res = await net.fetch(url);
    if (!res.ok) throw new Error(`Téléchargement impossible (${res.status})`);
    const dest = await uniquePath(dir, cleanName(name));
    const tmp = dest + '.part';
    const buf = Buffer.from(await res.arrayBuffer());
    await fsp.writeFile(tmp, buf);
    await fsp.rename(tmp, dest);
    return path.relative(ROOT(), dest).split(path.sep).join('/');
  });
  protocol.handle('ephifile', (req) => {
    const u = new URL(req.url);
    const rel = decodeURIComponent(u.pathname.replace(/^\//, ''));
    return net.fetch(pathToFileURL(safe(rel)).toString());
  });
}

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
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.js') },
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
app.whenReady().then(() => {
  registerIpc();
  createWindow();
});
app.on('window-all-closed', () => app.quit());
