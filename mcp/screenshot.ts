// Pixel fallback for when the text feed isn't enough. Shells out to the
// system tools, so the terminal that launched us needs Screen Recording.
import { execFile } from 'child_process'
import { mkdtempSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { promisify } from 'util'
import { lastSnapshot, logCall } from './feed'
import { mac } from './native'
import { text, type ToolResult } from './run'

const run = promisify(execFile)

interface Region {
  x: number
  y: number
  w: number
  h: number
}

// An image costs one token per 28x28 pixels whatever is in it. The whole
// screen is for orientation (about 860 tokens); a region gets more detail.
const MAX_EDGE = 1092

async function capture(region: Region): Promise<{ data: string; note: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'duckie-shot-'))
  const file = join(dir, 'shot.jpg')
  try {
    const r = `${region.x},${region.y},${region.w},${region.h}`
    await run('/usr/sbin/screencapture', ['-x', '-t', 'jpg', '-R', r, file])
    // Retina captures are 2x; resample so image pixels map onto screen points.
    const k = Math.max(1, Math.max(region.w, region.h) / MAX_EDGE)
    const width = Math.round(region.w / k)
    await run('/usr/bin/sips', ['--resampleWidth', String(width), file])
    const data = readFileSync(file).toString('base64')
    const scale = Math.round(k * 100) / 100
    const map =
      scale === 1 && !region.x && !region.y
        ? 'pixels = screen points'
        : `screen point = ${region.x}+${scale}*px, ${region.y}+${scale}*py`
    return { data, note: map }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export async function takeScreenshot(spec = ''): Promise<ToolResult> {
  const t0 = Date.now()
  const { width, height } = (lastSnapshot() ?? mac.capture(10)).screen
  const [x, y, w, h] = spec.split(',').map((n) => Math.round(Number(n)))
  const region = w > 0 && h > 0 ? { x, y, w, h } : { x: 0, y: 0, w: width, h: height }
  try {
    const shot = await capture(region)
    logCall({ tool: 'screenshot', ms: Date.now() - t0, kind: 'image', bytes: shot.data.length })
    return {
      content: [
        { type: 'text', text: shot.note },
        { type: 'image', data: shot.data, mimeType: 'image/jpeg' }
      ]
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return text(`screenshot failed (Screen Recording granted to the launching app?): ${msg}`, true)
  }
}
