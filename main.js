const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage } = require("electron");
const path = require("path");

let mainWindow, tray;
let isQuitting = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 420,
    height: 580,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    titleBarStyle: "hidden",
    title: "番茄钟",
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  mainWindow.loadFile("index.html");
  mainWindow.setMenuBarVisibility(false);

  mainWindow.on("close", (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTrayIcon() {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const cx = 7.5, cy = 7.5, r = 6;
      if (Math.hypot(x - cx, y - cy) <= r) {
        buf[idx] = 232;     // R
        buf[idx + 1] = 93;  // G
        buf[idx + 2] = 93;  // B
        buf[idx + 3] = 255; // A
      }
    }
  }
  return nativeImage.createFromBuffer(buf, { width: size, height: size });
}

function createTray() {
  const icon = createTrayIcon();
  tray = new Tray(icon);

  const contextMenu = Menu.buildFromTemplate([
    { label: "显示窗口", click: () => mainWindow.show() },
    { type: "separator" },
    {
      label: "退出",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setToolTip("番茄钟");
  tray.setContextMenu(contextMenu);
  tray.on("double-click", () => mainWindow.show());
}

// IPC handlers
ipcMain.on("send-notification", (_, { title, body }) => {
  if (Notification.isSupported()) {
    new Notification({ title, body, silent: false }).show();
  }
});

ipcMain.on("set-title", (_, title) => {
  if (mainWindow) mainWindow.setTitle(title);
});

app.whenReady().then(() => {
  createWindow();
  createTray();
});

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
