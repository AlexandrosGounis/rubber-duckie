import { BrowserWindow } from 'electron'

export function loadDataUrl(win: BrowserWindow, html: string): Promise<void> {
  return new Promise((resolve) => {
    win.webContents.once('did-finish-load', () => resolve())
    void win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  })
}
