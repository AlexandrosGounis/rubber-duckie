// Typed wrapper around the native `mac_input` addon (CGEvent input +
// AXUIElement capture). All coordinates are global display points, top-left
// origin — the space the AX snapshot reports and CGEvent consumes, so
// snapshot values feed straight back into the action calls.
import { join } from 'path'

interface MacInputAddon {
  captureUI(maxElements?: number, maxDepth?: number): string
  captureApp(name: string, maxElements?: number, maxDepth?: number): string
  moveMouse(x: number, y: number): boolean
  getMousePos(): { x: number; y: number }
  hideCursor(): boolean
  showCursor(): boolean
  click(x?: number, y?: number, right?: boolean): boolean
  doubleClick(x?: number, y?: number): boolean
  scroll(dx: number, dy: number): boolean
  pressKey(key: string, modifiers?: string[]): boolean
  typeText(text: string): boolean
  activateApp(name: string): boolean
  hasAccessibility(): boolean
  promptAccessibility(): boolean
}

let addon: MacInputAddon | null = null
let loaded = false

function load(): MacInputAddon | null {
  if (loaded) return addon
  loaded = true
  if (process.platform !== 'darwin') return null
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    addon = require(join(__dirname, '../../native/build/Release/mac_input.node'))
  } catch (err) {
    console.error('[computer] failed to load mac_input addon:', err)
    addon = null
  }
  return addon
}

export interface UIElement {
  role?: string
  subrole?: string
  name?: string
  value?: string
  placeholder?: string
  cx: number
  cy: number
  w: number
  h: number
  disabled?: boolean
  focused?: boolean
  selected?: boolean
}

export interface UISnapshot {
  screen: { width: number; height: number }
  /** Union of all displays, global coordinates — the legal input space. */
  bounds?: { x: number; y: number; w: number; h: number }
  mouse: { x: number; y: number }
  frontmostApp: string
  /** Focused window title of the frontmost app. */
  window?: string
  /** URL of the frontmost browser page (from the AXWebArea), when present. */
  url?: string
  /** Number of web areas seen / elements captured from inside them. */
  webAreas?: number
  webEls?: number
  elements: UIElement[]
  error?: string
}

export const mac = {
  available(): boolean {
    return load() != null
  },
  hasAccessibility(): boolean {
    return load()?.hasAccessibility() ?? false
  },
  promptAccessibility(): boolean {
    return load()?.promptAccessibility() ?? false
  },
  capture(maxElements = 400, maxDepth = 24): UISnapshot {
    const a = load()
    if (!a)
      return {
        screen: { width: 0, height: 0 },
        mouse: { x: 0, y: 0 },
        frontmostApp: 'none',
        elements: [],
        error: 'addon unavailable'
      }
    try {
      return JSON.parse(a.captureUI(maxElements, maxDepth))
    } catch (err) {
      return {
        screen: { width: 0, height: 0 },
        mouse: { x: 0, y: 0 },
        frontmostApp: 'unknown',
        elements: [],
        error: err instanceof Error ? err.message : 'capture failed'
      }
    }
  },
  moveMouse(x: number, y: number): boolean {
    return load()?.moveMouse(x, y) ?? false
  },
  getMousePos(): { x: number; y: number } {
    return load()?.getMousePos() ?? { x: 0, y: 0 }
  },
  hideCursor(): boolean {
    return load()?.hideCursor() ?? false
  },
  showCursor(): boolean {
    return load()?.showCursor() ?? false
  },
  click(x?: number, y?: number, right = false): boolean {
    return load()?.click(x, y, right) ?? false
  },
  doubleClick(x?: number, y?: number): boolean {
    return load()?.doubleClick(x, y) ?? false
  },
  scroll(dx: number, dy: number): boolean {
    return load()?.scroll(dx, dy) ?? false
  },
  pressKey(key: string, modifiers?: string[]): boolean {
    return load()?.pressKey(key, modifiers) ?? false
  },
  typeText(text: string): boolean {
    return load()?.typeText(text) ?? false
  },
  activateApp(name: string): boolean {
    return load()?.activateApp(name) ?? false
  }
}
