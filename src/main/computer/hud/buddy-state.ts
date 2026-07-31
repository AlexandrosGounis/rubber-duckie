import { BrowserWindow, screen } from 'electron'
import { BUDDY_MAX_EXTRA, BUDDY_TOP_MARGIN, BUDDY_WIDTH } from './constants'

export const buddy = {
  win: null as BrowserWindow | null,
  ready: false,
  lastHeight: 0,
  // Two width forces, the larger wins (capped at +BUDDY_MAX_EXTRA):
  //   userWidth    — where the user last dragged an edge to (persistent)
  //   contentNeedW — what the current ask-options row needs (0 when no question)
  userWidth: BUDDY_WIDTH,
  contentNeedW: 0,
  atTop: false,
  // Once the user drags the panel, their spot wins over our choreography.
  userMoved: false,
  lastProgMoveAt: 0
}

export function buddyWidth(): number {
  return Math.min(
    BUDDY_WIDTH + BUDDY_MAX_EXTRA,
    Math.max(BUDDY_WIDTH, buddy.userWidth, buddy.contentNeedW)
  )
}

export function runBuddy(js: string): void {
  if (!buddy.win || buddy.win.isDestroyed() || !buddy.ready) return
  buddy.win.webContents.executeJavaScript(js).catch(() => {})
}

export function centerBounds(height: number): Electron.Rectangle {
  const wa = screen.getPrimaryDisplay().workArea
  const w = buddyWidth()
  return {
    x: Math.round(wa.x + (wa.width - w) / 2),
    y: Math.round(wa.y + wa.height * 0.32),
    width: w,
    height
  }
}

export function topBounds(height: number): Electron.Rectangle {
  const b = screen.getPrimaryDisplay().bounds
  const w = buddyWidth()
  return {
    x: Math.round(b.x + (b.width - w) / 2),
    y: b.y + BUDDY_TOP_MARGIN,
    width: w,
    height
  }
}
