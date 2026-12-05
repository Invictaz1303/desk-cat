// Desk Cat — main process.
// A transparent, always-on-top, click-through window with a cat that types along.
// PRIVACY: key events are only forwarded to the renderer as key names for animation.
// Nothing is logged, stored, or sent anywhere.

const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { uIOhook, UiohookKey } = require('uiohook-napi');

const WIN_W = 300;
const WIN_H = 260;
const snapshotArg = process.argv.find((a) => a.startsWith('--snapshot='));
const catArg = process.argv.find((a) => a.startsWith('--cat='));
const SNAPSHOT = snapshotArg ? path.resolve(snapshotArg.slice('--snapshot='.length)) : null;

if (!SNAPSHOT && !app.requestSingleInstanceLock()) app.quit();

// ---------- settings ----------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = { showCaps: true, cat: 'black' };
function loadSettings() {
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch {}
}
function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch {}
}

// keycode -> name ("A", "Shift", "Space", ...)
const keyNames = {};
for (const [name, code] of Object.entries(UiohookKey)) keyNames[code] = name;

let win = null;
let tray = null;

function defaultPosition() {
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - WIN_W - 40, y: wa.y + wa.height - WIN_H - 10 };
}

function onScreen(x, y) {
  return screen.getAllDisplays().some((d) => {
    const b = d.workArea;
    return x + WIN_W / 2 >= b.x && x + WIN_W / 2 <= b.x + b.width && y + WIN_H / 2 >= b.y && y + WIN_H / 2 <= b.y + b.height;
  });
}

function createWindow() {
  let { x, y } = settings;
  if (typeof x !== 'number' || !onScreen(x, y)) ({ x, y } = defaultPosition());

  win = new BrowserWindow({
    width: WIN_W,
    height: WIN_H,
    x, y,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: true,
    focusable: false, // never steal focus from what you're typing in
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    win.showInactive();
    win.webContents.send('settings', settings);
    if (SNAPSHOT) runSnapshot();
  });
}

// ---------- cursor polling (eyes + mouse paw) ----------
let lastCursor = { x: -1, y: -1 };
function pollCursor() {
  if (!win || win.isDestroyed()) return;
  const p = screen.getCursorScreenPoint();
  if (p.x === lastCursor.x && p.y === lastCursor.y) return;
  lastCursor = p;
  const d = screen.getDisplayNearestPoint(p).bounds;
  const [wx, wy] = win.getPosition();
  win.webContents.send('cursor', {
    // position relative to the window (for eyes)
    rx: p.x - wx, ry: p.y - wy,
    // position normalised within its display (for the mouse paw), 0..1
    nx: (p.x - d.x) / d.width, ny: (p.y - d.y) / d.height,
  });
}

// ---------- dragging ----------
let drag = null;
ipcMain.on('drag-start', () => {
  if (!win) return;
  const p = screen.getCursorScreenPoint();
  const [wx, wy] = win.getPosition();
  drag = { dx: p.x - wx, dy: p.y - wy };
});
function dragTick() {
  if (!drag || !win) return;
  const p = screen.getCursorScreenPoint();
  win.setPosition(Math.round(p.x - drag.dx), Math.round(p.y - drag.dy));
}
function dragEnd() {
  if (!drag) return;
  drag = null;
  const [x, y] = win.getPosition();
  settings.x = x; settings.y = y;
  saveSettings();
}

ipcMain.on('set-ignore', (_e, ignore) => {
  if (!win || drag) return;
  win.setIgnoreMouseEvents(ignore, { forward: true });
});

// ---------- global input hook ----------
const held = new Set();
function startHook() {
  uIOhook.on('keydown', (e) => {
    if (held.has(e.keycode)) return; // ignore auto-repeat
    held.add(e.keycode);
    win?.webContents.send('key', { name: keyNames[e.keycode] || 'Unknown', down: true });
  });
  uIOhook.on('keyup', (e) => {
    held.delete(e.keycode);
    win?.webContents.send('key', { name: keyNames[e.keycode] || 'Unknown', down: false });
  });
  uIOhook.on('mousedown', () => win?.webContents.send('click', true));
  uIOhook.on('mouseup', () => { win?.webContents.send('click', false); dragEnd(); });
  uIOhook.start();
}

// ---------- tray ----------
function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: 'Desk Cat', enabled: false },
    { type: 'separator' },
    {
      label: 'แสดง/ซ่อนแมว',
      click: () => (win.isVisible() ? win.hide() : win.showInactive()),
    },
    {
      label: 'แสดงปุ่มคีย์ที่กด',
      type: 'checkbox',
      checked: settings.showCaps,
      click: (item) => {
        settings.showCaps = item.checked;
        saveSettings();
        win.webContents.send('settings', settings);
      },
    },
    {
      label: 'สีแมว',
      submenu: [['black', 'แมวดำ'], ['white', 'แมวขาว']].map(([id, label]) => ({
        label,
        type: 'radio',
        checked: settings.cat === id,
        click: () => {
          settings.cat = id;
          saveSettings();
          win.webContents.send('settings', settings);
        },
      })),
    },
    {
      label: 'ย้ายกลับมุมขวาล่าง',
      click: () => {
        const { x, y } = defaultPosition();
        win.setPosition(x, y);
        settings.x = x; settings.y = y; saveSettings();
      },
    },
    { type: 'separator' },
    { label: 'ออก', click: () => app.quit() },
  ]);
}

function createTray() {
  tray = new Tray(makeTrayIcon());
  tray.setToolTip('Desk Cat');
  tray.setContextMenu(buildTrayMenu());
  tray.on('click', () => (win.isVisible() ? win.hide() : win.showInactive()));
}

// Tiny 32x32 cat-head PNG drawn in code (no image assets needed).
function makeTrayIcon() {
  const S = 32;
  const px = Buffer.alloc(S * S * 4);
  const inTri = (x, y, ax, ay, bx, by, cx, cy) => {
    const s = (px1, py1, px2, py2, px3, py3) => (px1 - px3) * (py2 - py3) - (px2 - px3) * (py1 - py3);
    const d1 = s(x, y, ax, ay, bx, by), d2 = s(x, y, bx, by, cx, cy), d3 = s(x, y, cx, cy, ax, ay);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    const head = ((x - 16) / 13) ** 2 + ((y - 19) / 11) ** 2 <= 1;
    const ear = inTri(x, y, 4, 15, 6, 2, 14, 10) || inTri(x, y, 28, 15, 26, 2, 18, 10);
    const eye = ((x - 11) / 3) ** 2 + ((y - 18) / 3.5) ** 2 <= 1 || ((x - 21) / 3) ** 2 + ((y - 18) / 3.5) ** 2 <= 1;
    if (eye) px.set([245, 200, 66, 255], i);
    else if (head || ear) px.set([20, 20, 24, 255], i);
  }
  return nativeImage.createFromBuffer(encodePng(S, S, px));
}

function encodePng(w, h, rgba) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- snapshot mode (self-test: fake some input, save a PNG, quit) ----------
function runSnapshot() {
  const send = (ch, data) => win.webContents.send(ch, data);
  const seq = ['Shift', 'S', 'F', 'G', 'J', 'L'];
  const t = 300;
  seq.forEach((k, i) => {
    setTimeout(() => send('key', { name: k, down: true }), t + i * 120);
    if (i < seq.length - 1) setTimeout(() => send('key', { name: k, down: false }), t + i * 120 + 80);
  });
  const shot = async (file) => {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(file, img.toPNG());
    console.log('snapshot saved:', file);
  };
  const typingAt = t + seq.length * 120 - 20;
  setTimeout(() => shot(SNAPSHOT), typingAt);
  setTimeout(() => send('key', { name: 'L', down: false }), typingAt + 50);
  setTimeout(() => shot(SNAPSHOT.replace(/\.png$/, '-idle.png')), typingAt + 1500);
  for (let i = 0; i < 6; i++) setTimeout(() => send('cursor', { rx: 250, ry: 30 + i * 5, nx: 0.6 + i * 0.03, ny: 0.5 }), typingAt + 1600 + i * 50);
  setTimeout(() => shot(SNAPSHOT.replace(/\.png$/, '-mouse.png')), typingAt + 2000);
  setTimeout(() => win.webContents.executeJavaScript('window.__pet()'), typingAt + 2200);
  setTimeout(async () => {
    await shot(SNAPSHOT.replace(/\.png$/, '-pet.png'));
    app.quit();
  }, typingAt + 2700);
}

// ---------- lifecycle ----------
app.whenReady().then(() => {
  loadSettings();
  if (catArg) settings.cat = catArg.slice('--cat='.length);
  createWindow();
  if (!SNAPSHOT) {
    createTray();
    startHook();
  }
  setInterval(pollCursor, 33);
  setInterval(dragTick, 16);
});

app.on('will-quit', () => { try { uIOhook.stop(); } catch {} });
app.on('window-all-closed', () => app.quit());
