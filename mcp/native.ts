// Loader for the `mac_input` addon. Coordinates are global
// display points, top-left origin — the space AX reports and CGEvent consumes.
import { existsSync } from 'fs'
import { createRequire } from 'module'
import { join } from 'path'

export interface Point {
  x: number
  y: number
}

export interface Rect extends Point {
  w: number
  h: number
}

export interface UIElement {
  role?: string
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
  web?: boolean
  off?: boolean
}

export interface UISnapshot {
  screen: { width: number; height: number }
  bounds?: Rect
  mouse: Point
  frontmostApp: string
  window?: string
  url?: string
  webAreas?: number
  webEls?: number
  loading?: boolean
  elements: UIElement[]
  error?: string
}

interface FailedCapture {
  elements?: undefined
  error?: string
}

interface Addon {
  captureUI(maxElements?: number, maxDepth?: number, maxText?: number, offscreen?: boolean): string
  scrollToElement(role: string, name: string, cx: number, cy: number, maxText: number): boolean
  captureApp(name: string, maxElements?: number, maxDepth?: number): string
  frontmostApp(): string
  moveMouse(x: number, y: number): boolean
  getMousePos(): Point
  click(x?: number, y?: number, right?: boolean): boolean
  doubleClick(x?: number, y?: number): boolean
  mouseButton(down: boolean): boolean
  dragMouse(x: number, y: number): boolean
  scroll(dx: number, dy: number): boolean
  pressKey(key: string, modifiers?: string[]): boolean
  typeText(text: string): boolean
  activateApp(name: string): boolean
  hasAccessibility(): boolean
}

const FULL_TEXT = 1500

const inPlugin = existsSync(join(__dirname, 'mac_input.node'))
export const BINARIES = inPlugin ? __dirname : join(__dirname, '../../native/build/Release')

let addon: Addon | null = null

function load(): Addon {
  if (addon) return addon
  if (process.platform !== 'darwin') throw new Error('mac_input only runs on macOS')
  const loaded: Addon = createRequire(__filename)(join(BINARIES, 'mac_input.node'))
  addon = loaded
  return loaded
}

function parse(json: string): UISnapshot {
  const snap: UISnapshot | FailedCapture = JSON.parse(json)
  if (!snap.elements) {
    return {
      screen: { width: 0, height: 0 },
      mouse: { x: 0, y: 0 },
      frontmostApp: 'unknown',
      elements: [],
      error: snap.error ?? 'capture failed'
    }
  }
  return snap
}

export const mac = {
  hasAccessibility: (): boolean => load().hasAccessibility(),
  capture: (maxElements = 400, maxDepth = 24, maxText = 0): UISnapshot =>
    parse(load().captureUI(maxElements, maxDepth, maxText)),
  captureAll: (): UISnapshot => parse(load().captureUI(6000, 48, FULL_TEXT, true)),
  scrollTo: (el: UIElement): boolean =>
    load().scrollToElement(el.role ?? '', el.name ?? '', el.cx, el.cy, FULL_TEXT),
  captureApp: (name: string, maxElements = 400, maxDepth = 24): UISnapshot =>
    parse(load().captureApp(name, maxElements, maxDepth)),
  frontmostApp: (): string => load().frontmostApp(),
  moveMouse: (x: number, y: number): boolean => load().moveMouse(x, y),
  getMousePos: (): Point => load().getMousePos(),
  click: (right = false): boolean => load().click(undefined, undefined, right),
  doubleClick: (): boolean => load().doubleClick(undefined, undefined),
  mouseButton: (down: boolean): boolean => load().mouseButton(down),
  dragMouse: (x: number, y: number): boolean => load().dragMouse(x, y),
  scroll: (dx: number, dy: number): boolean => load().scroll(dx, dy),
  pressKey: (key: string, modifiers?: string[]): boolean => load().pressKey(key, modifiers),
  typeText: (text: string): boolean => load().typeText(text),
  activateApp: (name: string): boolean => load().activateApp(name)
}
