const { app, BrowserWindow, ipcMain, screen, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

let controlWin = null;
let projectionWin = null;
let isProjectionFullscreen = false;
let displayListenersRegistered = false;

// ─── RESOLUCIÓN DE RUTAS ─────────────────────────────────────────────────
// 1. Bibles: al lado del ejecutable (solo lectura, vienen empaquetadas)
// 2. Datos de usuario (songs, services, backgrounds, configs): app.getPath('userData')
//    Windows: C:\Users\[Usuario]\AppData\Roaming\Lumen\  (siempre con permisos de escritura)

function getAppBasePath() {
  // Portable Windows: carpeta donde está el .exe real
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return process.env.PORTABLE_EXECUTABLE_DIR;
  }
  // Empaquetado (NSIS/instalado): directorio del ejecutable
  if (app.isPackaged) {
    return path.dirname(process.execPath);
  }
  // Desarrollo: carpeta del proyecto
  return path.join(__dirname, '..');
}

const BASE_PATH = getAppBasePath();
const USER_DATA_PATH = app.getPath('userData');

const DATA_PATHS = {
  // Recursos de solo lectura (empaquetados con el instalador/portable)
  bibles: path.join(BASE_PATH, 'bibles'),

  // Datos de usuario (escritura segura en C: o D:)
  backgrounds: path.join(USER_DATA_PATH, 'backgrounds'),
  songs:       path.join(USER_DATA_PATH, 'songs'),
  services:    path.join(USER_DATA_PATH, 'services'),
  settings:    path.join(USER_DATA_PATH, 'settings.conf'),
  favorites:   path.join(USER_DATA_PATH, 'favorites.conf'),
  autosave:    path.join(USER_DATA_PATH, 'autosave.conf'),
};

// Crear carpetas de datos de usuario si no existen (funciona en C: sin admin)
function ensureDataFolders() {
  const folders = [
    DATA_PATHS.backgrounds,
    DATA_PATHS.songs,
    DATA_PATHS.services,
    DATA_PATHS.bibles // por si acaso en desarrollo
  ];
  folders.forEach(folder => {
    if (!fs.existsSync(folder)) {
      try {
        fs.mkdirSync(folder, { recursive: true });
        console.log('[Lumen] Carpeta creada:', folder);
      } catch(e) {
        console.error('[Lumen] Error creando carpeta:', folder, e);
      }
    }
  });
}

let backgroundsFolderPath = DATA_PATHS.backgrounds;
let servicesFolderPath    = DATA_PATHS.services;
let biblesFolderPath      = DATA_PATHS.bibles;
let songsFolderPath       = DATA_PATHS.songs;
let settingsFilePath      = DATA_PATHS.settings;

// ─── APERTURA DE ARCHIVOS .LUM ────────────────────────────────────────────
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (controlWin && !controlWin.isDestroyed())
    controlWin.webContents.send('open-setlist-file', filePath);
  else
    global.pendingSetlistFile = filePath;
});

// ─── UTILIDADES DE PANTALLA ───────────────────────────────────────────────
function getExternalDisplay() {
  const displays = screen.getAllDisplays();
  const primary  = screen.getPrimaryDisplay();
  return displays.find(d => d.id !== primary.id);
}
function getPrimaryDisplay() { return screen.getPrimaryDisplay(); }

// ─── VENTANA DE CONTROL ───────────────────────────────────────────────────
function createControlWindow() {
  const primary = getPrimaryDisplay();
  controlWin = new BrowserWindow({
    width: 1400, height: 900, minWidth: 1200, minHeight: 700,
    x: primary.bounds.x + 40, y: primary.bounds.y + 40,
    title: 'Lumen v1.0 - Control',
    backgroundColor: '#050508',
    webPreferences: { nodeIntegration: true, contextIsolation: false, webSecurity: false },
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    show: false
  });
  controlWin.loadFile(path.join(__dirname, 'src', 'control.html'));
  controlWin.maximize();
  controlWin.on('closed', () => { controlWin = null; closeProjectionWindow(); });
  controlWin.once('ready-to-show', () => {
    controlWin.show();
    if (global.pendingSetlistFile) {
      controlWin.webContents.send('open-setlist-file', global.pendingSetlistFile);
      global.pendingSetlistFile = null;
    }
  });
}

// ─── VENTANA DE PROYECCIÓN ────────────────────────────────────────────────
function createProjectionWindow() {
  if (projectionWin && !projectionWin.isDestroyed()) return;
  const primary = getPrimaryDisplay();
  const W = 400, H = 225;

  projectionWin = new BrowserWindow({
    x: primary.bounds.x + primary.bounds.width  - W - 20,
    y: primary.bounds.y + primary.bounds.height - H - 60,
    width: W, height: H,
    minWidth: 260, minHeight: 146,
    frame: false,
    alwaysOnTop: true,
    resizable: true,
    webPreferences: { nodeIntegration: true, contextIsolation: false, webSecurity: false },
    backgroundColor: '#000000',
    title: 'Lumen - Proyección',
    show: false
  });

  projectionWin.loadFile(path.join(__dirname, 'src', 'projection.html'));
  projectionWin.once('ready-to-show', () => projectionWin.show());
  projectionWin.on('closed', () => { projectionWin = null; isProjectionFullscreen = false; });
}

function closeProjectionWindow() {
  if (projectionWin && !projectionWin.isDestroyed()) projectionWin.close();
  projectionWin = null;
  isProjectionFullscreen = false;
}

// ─── MOVER PROYECCIÓN A SEGUNDA PANTALLA ──────────────────────────────────
function moveProjectionToExternal(display) {
  if (!projectionWin || projectionWin.isDestroyed()) return;
  isProjectionFullscreen = true;
  projectionWin.setFullScreen(false);
  projectionWin.setBounds({
    x: display.bounds.x, y: display.bounds.y,
    width: display.bounds.width, height: display.bounds.height
  });
  projectionWin.setFullScreen(true);
  projectionWin.setAlwaysOnTop(false);

  setTimeout(() => {
    if (projectionWin && !projectionWin.isDestroyed()) {
      projectionWin.webContents.send('set-projection-mode', 'fullscreen');
    }
  }, 400);

  if (controlWin && !controlWin.isDestroyed())
    controlWin.webContents.send('projection-ready');
}

function moveProjectionToPrimary() {
  if (!projectionWin || projectionWin.isDestroyed()) return;
  isProjectionFullscreen = false;
  projectionWin.setFullScreen(false);

  setTimeout(() => {
    if (!projectionWin || projectionWin.isDestroyed()) return;
    const primary = getPrimaryDisplay();
    const W = 400, H = 225;
    projectionWin.setBounds({
      x: primary.bounds.x + primary.bounds.width  - W - 20,
      y: primary.bounds.y + primary.bounds.height - H - 60,
      width: W, height: H
    });
    projectionWin.setAlwaysOnTop(true);
    projectionWin.webContents.send('set-projection-mode', 'virtual');
    if (controlWin && !controlWin.isDestroyed())
      controlWin.webContents.send('no-secondary-display');
  }, 400);
}

// ─── DETECTAR SEGUNDA PANTALLA ────────────────────────────────────────────
function checkAndMoveProjection() {
  const external = getExternalDisplay();
  if (external) {
    console.log('Pantalla secundaria detectada:', external.id);
    if (!isProjectionFullscreen) moveProjectionToExternal(external);
  } else {
    console.log('Sin pantalla secundaria — modo virtual');
    if (isProjectionFullscreen) moveProjectionToPrimary();
  }
}

function registerDisplayListeners() {
  if (displayListenersRegistered) return;
  displayListenersRegistered = true;
  screen.on('display-added', () => {
    setTimeout(checkAndMoveProjection, 1000);
  });
  screen.on('display-removed', () => {
    setTimeout(checkAndMoveProjection, 500);
  });
}

// ─── ENVIAR A PROYECCIÓN ─────────────────────────────────────────────────
function sendToProjection(channel, data) {
  if (projectionWin && !projectionWin.isDestroyed())
    projectionWin.webContents.send(channel, data);
}

// ─── IPC ──────────────────────────────────────────────────────────────────
// Exponer rutas al renderer
ipcMain.handle('get-base-path', () => BASE_PATH);
ipcMain.handle('get-data-paths', () => DATA_PATHS);

ipcMain.on('project', (event, data) => sendToProjection('project', data));
ipcMain.on('video-sync', (event, data) => {
  if (data && data.filePath) {
    data.filePath = data.filePath.replace(/\\/g, '/');
  }
  sendToProjection('video-sync', data);
});
ipcMain.on('slide-change', (event, data) => sendToProjection('project', { ...data, _transitionType: 'full' }));
ipcMain.on('go-black',     (event, v)    => sendToProjection('project', { isBlack: !!v, _transitionType: 'full' }));
ipcMain.on('bg-change',    (event, bg)   => sendToProjection('project', { bg: { key: bg, type: 'anim' }, _transitionType: 'bg' }));

ipcMain.on('maximize-window', () => {
  try { if (controlWin && !controlWin.isDestroyed()) controlWin.maximize(); } catch(e) {}
});

ipcMain.on('open-projection',  () => checkAndMoveProjection());
ipcMain.on('close-projection', () => {
  if (!isProjectionFullscreen) moveProjectionToPrimary();
});

ipcMain.on('projection-minimize', () => {
  if (projectionWin && !projectionWin.isDestroyed()) projectionWin.minimize();
});

ipcMain.on('projection-drag-start', () => { if (projectionWin) projectionWin.setMovable(true); });

// Guardar setlist
ipcMain.handle('save-setlist-dialog', async (event, defaultName, setlistData) => {
  const servicesPath = DATA_PATHS.services;
  if (!fs.existsSync(servicesPath)) fs.mkdirSync(servicesPath, { recursive: true });
  const result = await dialog.showSaveDialog(controlWin, {
    title: 'Guardar orden del culto',
    defaultPath: path.join(servicesPath, defaultName + '.lum'),
    filters: [{ name: 'Archivos Lumen', extensions: ['lum'] }, { name: 'Todos los archivos', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePath) return null;
  try { fs.writeFileSync(result.filePath, JSON.stringify(setlistData, null, 2), 'utf8'); return result.filePath; }
  catch (e) { console.error('Error al guardar:', e); throw e; }
});

// ─── APP EVENTS ───────────────────────────────────────────────────────────
app.whenReady().then(() => {
  ensureDataFolders();
  createControlWindow();
  registerDisplayListeners();
  setTimeout(() => {
    createProjectionWindow();
    setTimeout(checkAndMoveProjection, 500);
  }, 1500);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createControlWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

if (process.platform === 'win32') app.setAsDefaultProtocolClient('lumen');
