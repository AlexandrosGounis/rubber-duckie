import { BrowserWindow } from 'electron'
import { join } from 'path'
import { applyGlassPanel } from '../../native/glass'
import { BUDDY_HTML } from './buddy-html'
import { buddy, centerBounds, runBuddy } from './buddy-state'
import {
  BUDDY_CORNER_RADIUS,
  BUDDY_MAX_EXTRA,
  BUDDY_MIN_HEIGHT,
  BUDDY_WIDTH,
  DUCK_STRIP
} from './constants'
import { loadDataUrl } from './data-url'
import { progMove, stopTween } from './tween'

/** Create (or reveal) the buddy in idle spotlight mode, centered. */
export async function showBuddy(): Promise<void> {
  if (buddy.win && !buddy.win.isDestroyed()) {
    if (!buddy.atTop && !buddy.userMoved) progMove(centerBounds(buddy.lastHeight))
    buddy.win.setAlwaysOnTop(true, 'floating')
    buddy.win.show()
    buddy.win.focus()
    runBuddy('setTimeout(function(){try{document.getElementById("bigin").focus()}catch(e){}},50)')
    return
  }

  const win = new BrowserWindow({
    ...centerBounds(BUDDY_MIN_HEIGHT),
    frame: false,
    transparent: true,
    hasShadow: true,
    resizable: true,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: true,
    roundedCorners: false,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      sandbox: false,
      preload: join(__dirname, '../preload/index.js')
    }
  })
  buddy.win = win
  // 'floating' while idle/summary: very high window levels can refuse
  // file-drag sessions on macOS. Runs raise it to 'screen-saver'.
  win.setAlwaysOnTop(true, 'floating')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  // Distinguish the user dragging the panel from our own choreography.
  win.on('moved', () => {
    if (Date.now() - buddy.lastProgMoveAt > 700) buddy.userMoved = true
  })
  // Width-only manual resize (up to +BUDDY_MAX_EXTRA); height stays
  // content-driven. will-resize only fires for MANUAL resizes, so
  // preventDefault + our own setBounds never fights the height tween.
  win.on('will-resize', (e, newBounds) => {
    e.preventDefault()
    if (!buddy.win || buddy.win.isDestroyed()) return
    const cur = buddy.win.getBounds()
    const w = Math.min(BUDDY_WIDTH + BUDDY_MAX_EXTRA, Math.max(BUDDY_WIDTH, newBounds.width))
    buddy.userWidth = w
    stopTween()
    buddy.lastProgMoveAt = Date.now()
    // Left-edge drags anchor the right edge; everything else grows rightward.
    const leftEdge = newBounds.x !== cur.x
    buddy.win.setBounds({
      x: leftEdge ? cur.x + cur.width - w : cur.x,
      y: cur.y,
      width: w,
      height: cur.height
    })
  })

  buddy.ready = false
  buddy.atTop = false
  buddy.lastHeight = BUDDY_MIN_HEIGHT
  await loadDataUrl(win, BUDDY_HTML)
  buddy.ready = true

  // Native Clear liquid glass under the card only — the duck strip stays
  // completely transparent so the mascot floats free.
  const glassed =
    buddy.win && !buddy.win.isDestroyed()
      ? applyGlassPanel(buddy.win, BUDDY_CORNER_RADIUS, DUCK_STRIP)
      : false
  runBuddy(`window.__glass(${glassed})`)

  buddy.win?.show()
  buddy.win?.focus()
  runBuddy('setTimeout(function(){try{document.getElementById("bigin").focus()}catch(e){}},80)')
}

export function hideBuddy(): void {
  if (buddy.win && !buddy.win.isDestroyed()) buddy.win.hide()
}
