/**
 * Native glass sidebar abstraction for macOS.
 *
 * Uses a custom Objective-C++ addon that:
 * 1. Configures the NSWindow with an empty unified toolbar (triggers Tahoe rounded corners)
 * 2. Creates a positioned NSGlassEffectView for the sidebar region
 *
 * IMPORTANT: The BrowserWindow must NOT be frameless. titleBarStyle must be
 * 'hidden' so Electron enables -webkit-app-region drag processing.
 * trafficLightPosition offsets the buttons to align with the header.
 * The native addon handles toolbar chrome.
 */
import type { BrowserWindow } from 'electron'
import { join } from 'path'

const isMac = process.platform === 'darwin'

export const SIDEBAR_WIDTH = 220
const SIDEBAR_INSET = 8
const SIDEBAR_CORNER_RADIUS = 20

export const GLASS_CONFIG = isMac
  ? {
      titleBarStyle: 'hidden' as const,
      trafficLightPosition: { x: 18, y: 19 },
      transparent: true,
      backgroundColor: '#00000000',
      roundedCorners: true
    }
  : {
      titleBarStyle: 'hidden' as const,
      backgroundColor: '#141414',
      roundedCorners: true
    }

interface GlassSidebarAddon {
  addSidebarView(
    handle: Buffer,
    options: { width: number; inset: number; cornerRadius: number }
  ): number
  addGlassPanel?(
    handle: Buffer,
    options: { cornerRadius: number; clear?: boolean; insetLeft?: number }
  ): boolean
  isGlassSupported(): boolean
}

function loadAddon(): GlassSidebarAddon | null {
  if (!isMac) return null
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require(join(__dirname, '../../native/build/Release/glass_sidebar.node'))
  } catch {
    return null
  }
}

/**
 * Apply native glass sidebar to the window.
 * Configures toolbar style (Tahoe rounded corners) and creates
 * a positioned NSGlassEffectView behind the sidebar region.
 */
/**
 * Fill a small floating window (e.g. the buddy HUD) with one rounded
 * liquid-glass view — the Spotlight look, using the maximally transparent
 * Clear style. `insetLeft` leaves a transparent glass-free strip on the left
 * (the duck mascot floats there). Returns true when the real
 * NSGlassEffectView is active; false means the NSVisualEffectView fallback
 * (or no addon at all), so the caller should keep its CSS backdrop.
 */
export function applyGlassPanel(win: BrowserWindow, cornerRadius = 26, insetLeft = 0): boolean {
  if (!isMac) return false
  const addon = loadAddon()
  if (!addon?.addGlassPanel) return false
  try {
    return addon.addGlassPanel(win.getNativeWindowHandle(), {
      cornerRadius,
      clear: true,
      insetLeft
    })
  } catch {
    return false
  }
}

export function applyNativeGlass(win: BrowserWindow): void {
  if (!isMac) return

  const addon = loadAddon()
  if (!addon) return

  win.webContents.once('did-finish-load', () => {
    try {
      addon.addSidebarView(win.getNativeWindowHandle(), {
        width: SIDEBAR_WIDTH,
        inset: SIDEBAR_INSET,
        cornerRadius: SIDEBAR_CORNER_RADIUS
      })
    } catch {
      // Silent fallback
    }
  })
}
