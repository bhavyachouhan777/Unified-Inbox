const {
  app, BaseWindow, WebContentsView, session, shell, Menu, ipcMain,
} = require('electron');
const path = require('path');
const fs = require('fs');

// Pretend to be normal Chrome so Google / WhatsApp allow sign-in.
// The platform part matches the computer the app runs on.
const PLATFORM_UA = {
  win32: 'Windows NT 10.0; Win64; x64',
  darwin: 'Macintosh; Intel Mac OS X 10_15_7',
  linux: 'X11; Linux x86_64',
}[process.platform] || 'X11; Linux x86_64';
const CHROME_UA =
  `Mozilla/5.0 (${PLATFORM_UA}) AppleWebKit/537.36 ` +
  '(KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

// Linux AppImage: the Chromium sandbox needs a setuid helper that an AppImage
// cannot ship, so on Ubuntu 24+ it would fail to start. Only AppImage runs
// without the sandbox; "npm start" and the .deb keep it.
if (process.platform === 'linux' && process.env.APPIMAGE) {
  app.commandLine.appendSwitch('no-sandbox');
}
app.setAppUserModelId('com.bhavya.unifiedinbox'); // Windows taskbar / notifications

// Only one copy of the app at a time; opening it again focuses the open one.
const gotLock = app.requestSingleInstanceLock();
app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});

// All apps load in the background at start. Two modes:
//   single = one app full window     dual = two apps side by side
// Each app has its own "persist:" partition = its own saved login.
// minWidth = narrowest page width (CSS px) the site shows without cutting
// itself off; a panel narrower than this is zoomed out automatically.
const PANES = [
  { name: 'Gmail',       url: 'https://mail.google.com',        partition: 'persist:gmail',       minWidth: 640 },
  { name: 'Outlook',     url: 'https://outlook.live.com/mail/', partition: 'persist:outlook',     minWidth: 520 },
  // Work/school Microsoft account? use https://outlook.office.com/mail/
  { name: 'WA Personal', url: 'https://web.whatsapp.com',       partition: 'persist:wa-personal', minWidth: 520 },
  { name: 'WA Work',     url: 'https://web.whatsapp.com',       partition: 'persist:wa-work',     minWidth: 520 },
  { name: 'Arattai',     url: 'https://web.arattai.in',         partition: 'persist:arattai',     minWidth: 520 },
];

const AUTH_HOSTS = ['accounts.google.com', 'login.microsoftonline.com', 'login.live.com'];
const TOOLBAR_H = 80; // two rows: modes + controls, then app buttons
const COOKIE_DAYS = 30;

// ---------- saved settings ----------
const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
let settings = {
  mode: 'dual',          // 'single' or 'dual'
  single: 0,             // app shown in single mode
  left: 0,               // apps shown in dual mode
  right: 1,
  zoomOverride: PANES.map(() => null),
};
try {
  const saved = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
  const ok = (n) => Number.isInteger(n) && n >= 0 && n < PANES.length;
  if (saved.mode === 'single' || saved.mode === 'dual') settings.mode = saved.mode;
  if (ok(saved.single)) settings.single = saved.single;
  if (ok(saved.left)) settings.left = saved.left;
  if (ok(saved.right)) settings.right = saved.right;
  if (Array.isArray(saved.zoomOverride)) {
    settings.zoomOverride = PANES.map((_, i) => saved.zoomOverride[i] ?? null);
  }
} catch (_) { /* first run */ }
if (settings.left === settings.right) settings.right = settings.left === 0 ? 1 : 0;
const saveSettings = () => {
  try { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings)); } catch (_) {}
};

// ---------- state ----------
let win, toolbar;
let views = [];
let nextSide = 'left'; // in dual mode, clicking a whole app button fills this panel next
const badges = PANES.map(() => 0);
const effZoom = PANES.map(() => 1);

function sendState() {
  if (!toolbar || toolbar.webContents.isDestroyed()) return;
  toolbar.webContents.send('state', {
    apps: PANES.map((p, i) => ({
      name: p.name,
      badge: badges[i],
      zoom: effZoom[i],
      manual: settings.zoomOverride[i] !== null,
    })),
    mode: settings.mode,
    single: settings.single,
    left: settings.left,
    right: settings.right,
    nextSide,
  });
}

function applyZoom(i) {
  const wc = views[i].webContents;
  if (wc.isDestroyed()) return;
  const width = views[i].getBounds().width;
  let z = settings.zoomOverride[i];
  if (z === null || z === undefined) {
    z = Math.min(1, Math.max(0.4, width / PANES[i].minWidth)); // auto fit
  }
  z = +z.toFixed(2);
  effZoom[i] = z;
  wc.setZoomFactor(z);
}

function layoutViews() {
  const { width, height } = win.getContentBounds();
  toolbar.setBounds({ x: 0, y: 0, width, height: TOOLBAR_H });
  const H = height - TOOLBAR_H;
  const half = Math.floor(width / 2);

  views.forEach((view, i) => {
    let b = null;
    if (settings.mode === 'single') {
      if (i === settings.single) b = { x: 0, width };
    } else if (i === settings.left) {
      b = { x: 0, width: half };
    } else if (i === settings.right) {
      b = { x: half, width: width - half };
    }

    if (b) {
      view.setVisible(true);
      view.setBounds({ x: b.x, y: TOOLBAR_H, width: b.width, height: H });
      applyZoom(i);
    } else {
      view.setVisible(false);
    }
  });
  sendState();
}

function setMode(mode) {
  settings.mode = mode;
  saveSettings();
  layoutViews();
}

// Dual mode: put app `idx` into a panel. If it is already in the other panel, swap them.
function setPanel(side, idx) {
  const other = side === 'left' ? 'right' : 'left';
  if (settings[other] === idx) settings[other] = settings[side];
  settings[side] = idx;
  nextSide = other;
  saveSettings();
  layoutViews();
}

function swapPanels() {
  if (settings.mode !== 'dual') return;
  [settings.left, settings.right] = [settings.right, settings.left];
  saveSettings();
  layoutViews();
}

// Clicking the WHOLE app button:
//   single mode -> show that app full window
//   dual mode   -> show it in the next panel (alternates left, right, left ...)
function chipClick(idx) {
  if (settings.mode === 'single') {
    settings.single = idx;
    saveSettings();
    layoutViews();
  } else if (idx !== settings.left && idx !== settings.right) {
    setPanel(nextSide, idx);
  }
}

// ---------- keep logins (fixes "Outlook asks me to sign in every time") ----------
// Microsoft stores its login in "session cookies" (no expiry date). Electron
// throws those away when the app closes. Here we give every session cookie an
// expiry date so it is saved to disk like a normal long-lived cookie.
function keepCookies(ses) {
  ses.cookies.on('changed', (_event, cookie, _cause, removed) => {
    if (removed || !cookie.session) return;
    const host = cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain;
    const details = {
      url: `${cookie.secure ? 'https' : 'http'}://${host}${cookie.path}`,
      name: cookie.name,
      value: cookie.value,
      path: cookie.path,
      secure: cookie.secure,
      httpOnly: cookie.httpOnly,
      expirationDate: Math.floor(Date.now() / 1000) + COOKIE_DAYS * 24 * 3600,
    };
    if (!cookie.hostOnly) details.domain = cookie.domain;
    if (cookie.sameSite) details.sameSite = cookie.sameSite;
    ses.cookies.set(details).catch(() => {});
  });
}

function createPane(pane, index) {
  const ses = session.fromPartition(pane.partition);
  ses.setUserAgent(CHROME_UA);
  keepCookies(ses);

  const view = new WebContentsView({
    webPreferences: {
      partition: pane.partition,
      contextIsolation: true,
      backgroundThrottling: false, // keep chats live while the pane is hidden
    },
  });
  const wc = view.webContents;
  wc.setUserAgent(CHROME_UA);

  wc.on('dom-ready', () => applyZoom(index));

  // Unread count from the page title, e.g. "(3) WhatsApp" or "Inbox (12) - Gmail"
  wc.on('page-title-updated', (_e, title) => {
    const m = title.match(/\(([\d,]+)\)/);
    const n = m ? parseInt(m[1].replace(/,/g, ''), 10) : 0;
    if (n !== badges[index]) { badges[index] = n; sendState(); }
  });

  wc.setWindowOpenHandler(({ url }) => {
    const host = new URL(url).hostname;
    if (AUTH_HOSTS.some((h) => host.endsWith(h))) return { action: 'allow' };
    const ownSite = new URL(pane.url).hostname.split('.').slice(-2).join('.');
    if (host.endsWith(ownSite)) { wc.loadURL(url); return { action: 'deny' }; }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // Ctrl+1 = single mode, Ctrl+2 = dual mode, Ctrl+G = swap panels (dual)
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control) return;
    const k = input.key.toLowerCase();
    if (k === '1') setMode('single');
    else if (k === '2') setMode('dual');
    else if (k === 'g') swapPanels();
    else return;
    event.preventDefault();
  });

  wc.loadURL(pane.url);
  return view;
}

// ---------- toolbar button actions ----------
ipcMain.on('setMode', (_e, mode) => setMode(mode));
ipcMain.on('chip', (_e, idx) => chipClick(idx));
ipcMain.on('setPanel', (_e, side, idx) => setPanel(side, idx));
ipcMain.on('swap', () => swapPanels());
ipcMain.on('reload', (_e, i) => views[i].webContents.reloadIgnoringCache());
ipcMain.on('zoom', (_e, i, delta) => {
  settings.zoomOverride[i] = Math.min(1.5, Math.max(0.3, +(effZoom[i] + delta).toFixed(2)));
  saveSettings();
  applyZoom(i);
  sendState();
});
ipcMain.on('fit', (_e, i) => {
  settings.zoomOverride[i] = null;
  saveSettings();
  applyZoom(i);
  sendState();
});
ipcMain.on('ready', () => sendState());

app.whenReady().then(() => {
  if (!gotLock) { app.exit(0); return; }
  Menu.setApplicationMenu(null);
  win = new BaseWindow({
    width: 1600,
    height: 900,
    title: 'Unified Inbox',
    icon: path.join(__dirname, 'build', 'icon.png'),
  });
  win.maximize();

  toolbar = new WebContentsView({
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true },
  });
  toolbar.webContents.loadFile(path.join(__dirname, 'toolbar.html'));
  win.contentView.addChildView(toolbar);

  views = PANES.map((p, i) => {
    const v = createPane(p, i);
    win.contentView.addChildView(v);
    return v;
  });

  win.on('resize', layoutViews);
  layoutViews();
  win.on('closed', () => app.quit());
});

// Make sure cookies are written to disk before the app really quits.
let quitting = false;
app.on('before-quit', async (event) => {
  if (quitting) return;
  event.preventDefault();
  quitting = true;
  try {
    await Promise.all(PANES.map((p) => session.fromPartition(p.partition).cookies.flushStore()));
  } catch (_) {}
  app.quit();
});

app.on('window-all-closed', () => app.quit());
