import { BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import icon from '../../../resources/icon.png?asset'
import { GLASS_CONFIG, applyNativeGlass } from '../native/glass'

let mainWindow: BrowserWindow | null = null

export function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 986,
    height: 560,
    minWidth: 620,
    minHeight: 120,
    show: false,
    autoHideMenuBar: false,
    movable: true,
    resizable: true,
    title: 'Rubber Duckie',
    ...GLASS_CONFIG,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  // Stays hidden: it keeps the scheduler/IPC machinery alive while the duckie
  // panel is the visible surface. Re-enable show() to bring the timeline back.
  applyNativeGlass(mainWindow)
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    void shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}

export function broadcast(channel: string, data: unknown): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(channel, data)
  }
}
