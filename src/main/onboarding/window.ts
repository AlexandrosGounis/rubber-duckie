import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { GLASS_CONFIG, applyGlassPanel } from '../native/glass'
import { showBuddy } from '../computer/overlay'

let win: BrowserWindow | null = null
let glassActive = false
let quitting = false

app.on('before-quit', () => {
  quitting = true
})

export function openOnboarding(): void {
  if (win && !win.isDestroyed()) {
    win.show()
    win.focus()
    return
  }
  win = new BrowserWindow({
    width: 540,
    height: 620,
    show: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    center: true,
    title: 'Welcome to Rubber Duckie',
    ...GLASS_CONFIG,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })
  // Glass attaches only after the page is loaded (same as the buddy HUD).
  win.webContents.once('did-finish-load', () => {
    if (win && !win.isDestroyed()) glassActive = applyGlassPanel(win, 30)
  })
  win.once('ready-to-show', () => {
    win?.show()
    win?.focus()
  })
  // Dismissed or finished either way, the duckie takes over.
  win.on('closed', () => {
    win = null
    if (!quitting) void showBuddy()
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}#onboarding`)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), { hash: 'onboarding' })
  }
}

export function closeOnboarding(): void {
  const w = win
  win = null
  if (w && !w.isDestroyed()) w.close()
}

export function isOnboardingGlassActive(): boolean {
  return glassActive
}
