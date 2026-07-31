import { BrowserWindow, screen } from 'electron'
import { runBuddy } from './buddy-state'
import { CURSOR_HTML } from './cursor-html'
import { loadDataUrl } from './data-url'

let cursorWin: BrowserWindow | null = null
let cursorReady = false

export async function showOverlay(): Promise<void> {
  if (cursorWin && !cursorWin.isDestroyed()) {
    cursorWin.showInactive()
    return
  }
  const { x, y, width, height } = screen.getPrimaryDisplay().bounds
  cursorWin = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: { sandbox: false }
  })
  cursorWin.setIgnoreMouseEvents(true, { forward: true })
  cursorWin.setAlwaysOnTop(true, 'screen-saver')
  cursorWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  cursorReady = false
  await loadDataUrl(cursorWin, CURSOR_HTML)
  cursorReady = true
  cursorWin.showInactive()
}

/** Tear down the cursor overlay only — the buddy persists across runs. */
export function hideOverlay(): void {
  if (cursorWin && !cursorWin.isDestroyed()) cursorWin.destroy()
  cursorWin = null
  cursorReady = false
}

function runCursor(js: string): void {
  if (!cursorWin || cursorWin.isDestroyed() || !cursorReady) return
  cursorWin.webContents.executeJavaScript(js).catch(() => {})
}

export function pulseCursor(x: number, y: number): void {
  runCursor(`window.__pulse(${Math.round(x)},${Math.round(y)})`)
}

/** Pop the pulsating target ring where the cursor is about to go. */
export function showTarget(x: number, y: number): void {
  runCursor(`window.__target(${Math.round(x)},${Math.round(y)})`)
}

export function hideTarget(): void {
  runCursor('window.__targetOff()')
}

/** Fly the duckie to sit just left of the target (x = left edge, y = vertical
 *  center), beak pointing at it; the bar's own duck fades out meanwhile. */
export function duckPoint(x: number, y: number): void {
  runCursor(`window.__duckTo(${Math.round(x)},${Math.round(y)})`)
  runBuddy('window.__duckAway(true)')
}

/** Bring the duckie home to the bar (pauses, questions, run end). */
export function duckRest(): void {
  runCursor('window.__duckHide()')
  runBuddy('window.__duckAway(false)')
}
