import { app, Menu, Tray, nativeImage } from 'electron'
import { showBuddy } from '../computer/overlay'

let appTray: Tray | null = null

// Left-click summons the duckie; the menu lives on right-click only —
// setContextMenu would swallow the left-click.
export function createTray(): void {
  appTray = new Tray(nativeImage.createEmpty())
  appTray.setTitle('🐤')
  appTray.setToolTip('Rubber Duckie')
  const trayMenu = Menu.buildFromTemplate([
    { label: 'Show Duckie', click: () => void showBuddy() },
    { type: 'separator' },
    { label: 'Quit Rubber Duckie', click: () => app.quit() }
  ])
  appTray.on('click', () => void showBuddy())
  appTray.on('right-click', () => appTray?.popUpContextMenu(trayMenu))
}

export function setupAppMenu(): void {
  const isMac = process.platform === 'darwin'
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    { label: 'File', submenu: [isMac ? { role: 'close' as const } : { role: 'quit' as const }] },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
