// Control arm for scripts/mcp-compare.mjs: the same mouse, keyboard and settle
// code as the duckie server, but every step answers with a screenshot instead
// of the text feed. A stand-in for screenshot computer use, not Anthropic's tool.
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { execFileSync } from 'child_process'
import { appendFileSync, mkdtempSync, readFileSync } from 'fs'
import { createRequire } from 'module'
import { tmpdir } from 'os'
import { join } from 'path'
import { z } from 'zod'

const require = createRequire(import.meta.url)
const { perform, syncMouse, userTookOver } = require('../out/mcp/actions.js')
const { captureReady, sleep } = require('../out/mcp/settle.js')
const { mac } = require('../out/mcp/native.js')

// Anthropic's recommended size for web apps; 49 x 28 patches = 1,372 tokens.
const WIDTH = 1366
const HEIGHT = 768
const screen = mac.capture(10).screen
const kx = screen.width / WIDTH
const ky = screen.height / HEIGHT
const file = join(mkdtempSync(join(tmpdir(), 'pixels-')), 'shot.jpg')

const INSTRUCTIONS = `Controls this Mac's real mouse and keyboard. You perceive the screen through screenshots.

- Screenshots are ${WIDTH}x${HEIGHT}; give coordinates in screenshot pixels, top-left origin.
- Every action waits for the UI to settle and returns a new screenshot, so you never need a separate one after acting.
- Start with screenshot. Prefer keyboard routes (shortcuts, Cmd+L for a browser address bar, Tab, Return) over long click chains.
- Use batch to chain steps whose outcome you don't need to inspect in between (activate, shortcut, type, Return). Every tool call is a round trip.
- If a tool reports PAUSED, the user took the mouse: look at the screenshot it returns and carry on from there.
- Never buy, pay, send, post, delete or change system settings unless the user explicitly asked for exactly that.`

const log = (entry) => {
  if (process.env.DUCKIE_MCP_LOG)
    appendFileSync(process.env.DUCKIE_MCP_LOG, JSON.stringify({ t: Date.now(), ...entry }) + '\n')
}

function shoot() {
  const r = `0,0,${screen.width},${screen.height}`
  execFileSync('/usr/sbin/screencapture', ['-x', '-t', 'jpg', '-R', r, file])
  execFileSync('/usr/bin/sips', ['-z', String(HEIGHT), String(WIDTH), file], { stdio: 'ignore' })
  return { type: 'image', data: readFileSync(file).toString('base64'), mimeType: 'image/jpeg' }
}

let last
async function run(tool, actions) {
  const t0 = Date.now()
  const lines = []
  let kind = 'image'
  let dirty = false
  let settleMs = 0
  for (const [i, a] of actions.entries()) {
    if (userTookOver()) {
      lines.push('PAUSED: the user moved the mouse, the remaining steps did not run.')
      kind = 'paused'
      break
    }
    const scaled = { ...a }
    for (const k of ['x', 'to_x']) if (a[k] != null) scaled[k] = a[k] * kx
    for (const k of ['y', 'to_y']) if (a[k] != null) scaled[k] = a[k] * ky
    const r = await perform(scaled)
    lines.push(r.ok ? `ok: ${a.action}` : `FAILED: ${r.result}`)
    if (!r.ok) break
    dirty ||= r.dirty
    settleMs = r.settleMs
    if (i < actions.length - 1) await sleep(a.action === 'click' ? 200 : 100)
  }
  await sleep(settleMs)
  last = await captureReady({ dirty, before: last })
  const image = shoot()
  syncMouse()
  log({ tool, kind, ms: Date.now() - t0, actions: actions.length })
  return { content: [{ type: 'text', text: lines.join('\n') || 'ok' }, image] }
}

const at = { x: z.number().optional(), y: z.number().optional() }
const shapes = {
  click: { ...at, button: z.enum(['left', 'right']).optional(), count: z.number().optional() },
  move_mouse: at,
  drag: { ...at, to_x: z.number().optional(), to_y: z.number().optional() },
  scroll: {
    ...at,
    direction: z.enum(['up', 'down', 'left', 'right']).optional(),
    amount: z.number().optional().describe('Pixels, default 400')
  },
  type_text: { text: z.string().optional() },
  press_key: {
    key: z.string().optional().describe('return, tab, escape, end, pagedown, a-z, 0-9...'),
    modifiers: z.array(z.enum(['cmd', 'shift', 'alt', 'ctrl', 'fn'])).optional()
  },
  activate_app: { name: z.string().optional().describe('App name; launched if not running') },
  wait: { ms: z.number().optional() }
}
const step = z.object({
  action: z.enum(Object.keys(shapes)),
  ...Object.assign({}, ...Object.values(shapes))
})

const server = new McpServer({ name: 'pixels', version: '0.1.0' }, { instructions: INSTRUCTIONS })
for (const [name, inputSchema] of Object.entries(shapes))
  server.registerTool(name, { description: `${name}, then a new screenshot.`, inputSchema }, (a) =>
    run(name, [{ action: name, ...a }])
  )
server.registerTool(
  'batch',
  {
    description: 'Run 2-8 actions in order with one screenshot at the end.',
    inputSchema: { actions: z.array(step).min(1).max(8) }
  },
  ({ actions }) => run('batch', actions)
)
server.registerTool('screenshot', { description: 'Look at the screen.', inputSchema: {} }, () =>
  run('screenshot', [])
)
await server.connect(new StdioServerTransport())
