// Pont sécurisé entre la page Ephicasse et le disque du PC.
// Tous les chemins sont relatifs au dossier Documents/Ephicasse : la page ne
// peut jamais lire ni écrire ailleurs.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('ephicasseDesktop', {
  version: 2,
  root: () => ipcRenderer.invoke('eph:root'),
  ensureFolder: (folder) => ipcRenderer.invoke('eph:ensure', folder),
  renameFolder: (from, to) => ipcRenderer.invoke('eph:rename', from, to),
  list: (folder) => ipcRenderer.invoke('eph:list', folder),
  open: (rel) => ipcRenderer.invoke('eph:open', rel),
  reveal: (rel) => ipcRenderer.invoke('eph:reveal', rel),
  remove: (rel) => ipcRenderer.invoke('eph:remove', rel),
  pickAndImport: (folder) => ipcRenderer.invoke('eph:pick', folder),
  importPaths: (folder, paths) => ipcRenderer.invoke('eph:import', folder, paths),
  pathForFile: (file) => webUtils.getPathForFile(file),
  download: (url, folder, name) => ipcRenderer.invoke('eph:download', url, folder, name),
  fileUrl: (rel) => 'ephifile://local/' + rel.split('/').map(encodeURIComponent).join('/'),
  onChange: (cb) => {
    const h = (_e, folder) => cb(folder);
    ipcRenderer.on('eph:changed', h);
    return () => ipcRenderer.removeListener('eph:changed', h);
  },
});
