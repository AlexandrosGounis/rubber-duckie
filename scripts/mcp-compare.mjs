// Text feed vs screenshots vs browser-use, same model and harness.
// DRIVES THE REAL MOUSE AND KEYBOARD; waits until you are idle before each run.
//   yarn mcp:build && node scripts/mcp-compare.mjs [--runs 5] [--tasks web,list,native] [--arms duckie,pixels]
// Env: DUCKIE_EVAL_MODEL, DUCKIE_EVAL_EFFORT, COMPARE_OUT, and COMPARE_SERVERS: more arms as
// JSON, e.g. {"before":{"command":"node","args":["/old/build/server.js"]}}
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { execFileSync, spawn } from 'child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs'
import { createRequire } from 'module'
import { tmpdir } from 'os'
import { join } from 'path'
import { fileURLToPath } from 'url'
import { parseArgs } from 'util'
import { tasks } from './mcp-compare-tasks.mjs'

const { mac } = createRequire(import.meta.url)('../out/mcp/native.js')
const { values: opt } = parseArgs({
  options: {
    runs: { type: 'string', default: '5' },
    tasks: { type: 'string', default: 'web,list,native' },
    arms: { type: 'string', default: 'duckie,pixels,browser-use' }
  }
})
const MODEL = process.env.DUCKIE_EVAL_MODEL || 'claude-opus-5-6'
const EFFORT = process.env.DUCKIE_EVAL_EFFORT || 'medium'
const TIMEOUT_MS = 5 * 60_000
const IDLE_S = 8
const IMAGE_TOKENS = 1372
const local = (p) => fileURLToPath(new URL(p, import.meta.url))
const EXTRA = JSON.parse(process.env.COMPARE_SERVERS || '{}')
const SERVERS = {
  ...EXTRA,
  duckie: { command: process.execPath, args: [local('../out/mcp/server.js')] },
  pixels: { command: process.execPath, args: [local('./mcp-pixels.mjs')] },
  'browser-use': {
    command: 'uvx',
    args: ['--python', '3.12', 'browser-use@1.0.12', '--cli-mcp']
  }
}
const SYSTEM =
  'You operate this Mac only through the provided tools. Work fast: batch steps, prefer keyboard ' +
  'shortcuts. When the task is complete, reply with the result in one or two sentences.'

const out = process.env.COMPARE_OUT || mkdtempSync(join(tmpdir(), 'mcp-compare-'))
mkdirSync(out, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function idleSeconds() {
  const text = execFileSync('ioreg', ['-c', 'IOHIDSystem']).toString()
  return Number(/"HIDIdleTime" = (\d+)/.exec(text)?.[1] ?? 0) / 1e9
}

async function waitForIdle() {
  const t0 = Date.now()
  while (idleSeconds() < IDLE_S) {
    if (Date.now() - t0 > 15 * 60_000) throw new Error('the Mac was in use for 15 minutes')
    await sleep(1000)
  }
}

function runClaude(arm, task, id) {
  const log = join(out, `${id}.calls.ndjson`)
  const config = join(out, `${id}.mcp.json`)
  const server = { ...SERVERS[arm], env: { ...SERVERS[arm].env, DUCKIE_MCP_LOG: log } }
  writeFileSync(config, JSON.stringify({ mcpServers: { [arm]: server } }))
  const args = ['-p', '--model', MODEL, '--effort', EFFORT, '--mcp-config', config]
  args.push('--strict-mcp-config', '--output-format', 'stream-json', '--verbose')
  args.push('--append-system-prompt', SYSTEM, '--allowedTools', `mcp__${arm}`, '--tools', '')
  // A nested claude must not inherit this session's settings.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE/.test(k)))
  return new Promise((resolve) => {
    const child = spawn('claude', args, { cwd: out, env, stdio: ['pipe', 'pipe', 'pipe'] })
    const timer = setTimeout(() => child.kill('SIGTERM'), TIMEOUT_MS)
    let raw = ''
    let err = ''
    child.stdout.on('data', (d) => (raw += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('close', () => {
      clearTimeout(timer)
      writeFileSync(join(out, `${id}.transcript.ndjson`), raw)
      if (err) writeFileSync(join(out, `${id}.stderr.txt`), err)
      const events = raw.split('\n').flatMap((l) => {
        try {
          return [JSON.parse(l)]
        } catch {
          return []
        }
      })
      resolve({ events, log })
    })
    child.stdin.end(task)
  })
}

const contextOf = (u) =>
  (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)

function measure({ events, log }) {
  const result = events.find((e) => e.type === 'result')
  const init = events.find((e) => e.subtype === 'init')
  const requests = new Map()
  let toolCalls = 0
  let images = 0
  let resultChars = 0
  for (const e of events) {
    const content = e.message?.content
    if (e.type === 'assistant') {
      requests.set(e.message.id, contextOf(e.message.usage ?? {}))
      toolCalls += content.filter((b) => b.type === 'tool_use').length
    }
    if (e.type !== 'user' || !Array.isArray(content)) continue
    for (const block of content.filter((b) => b.type === 'tool_result')) {
      const parts = Array.isArray(block.content)
        ? block.content
        : [{ type: 'text', text: String(block.content ?? '') }]
      images += parts.filter((p) => p.type === 'image').length
      for (const p of parts) if (p.type === 'text') resultChars += p.text.length
    }
  }
  const contexts = [...requests.values()]
  const calls = existsSync(log) ? readFileSync(log, 'utf8') : ''
  return {
    seconds: Math.round((result?.duration_ms ?? 0) / 100) / 10,
    requests: contexts.length,
    toolCalls,
    images,
    resultChars,
    startContext: contexts[0] ?? 0,
    // What the task itself added: tool calls, thinking and everything perceived.
    addedContext: contexts.length ? contexts.at(-1) - contexts[0] : 0,
    totalInput: contextOf(result?.usage ?? {}),
    output: result?.usage?.output_tokens ?? 0,
    costUsd: result?.total_cost_usd ?? null,
    paused: calls.includes('"kind":"paused"'),
    tools: init?.tools?.length ?? 0,
    answer: result?.result ?? '(no result)'
  }
}

const rows = []
console.log(`${MODEL}, effort ${EFFORT}, output in ${out}`)
for (let n = 1; n <= Number(opt.runs); n++) {
  for (const name of opt.tasks.split(',')) {
    const t = tasks[name]
    const arms = opt.arms.split(',').filter((a) => t.arms.includes(a) || EXTRA[a])
    // Rotate the order so no arm always runs first.
    for (let i = 0; i < arms.length; i++) {
      const arm = arms[(i + n - 1) % arms.length]
      const expected = await t.expected()
      await waitForIdle()
      mac.activateApp('Finder')
      await sleep(800)
      const id = `${name}-${arm}-${n}`
      const m = measure(await runClaude(arm, t.task, id))
      const pass = expected.every((s) => m.answer.includes(s))
      const row = { id, task: name, arm, n, pass, ...m, expected }
      rows.push(row)
      appendFileSync(join(out, 'results.ndjson'), JSON.stringify(row) + '\n')
      const cleaned = arm === 'browser-use' ? 'n/a' : await t.cleanup()
      console.log(
        `${id}: ${pass ? 'PASS' : 'FAIL'}${m.paused ? ' (PAUSED by user)' : ''} ${m.seconds}s, ` +
          `${m.requests} requests, ${m.images} images, +${m.addedContext} context, ` +
          `${m.totalInput} total input, $${m.costUsd?.toFixed(4)} [${cleaned}] ${m.answer.slice(0, 160)}`
      )
    }
  }
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}
const keys = ['seconds', 'requests', 'images', 'addedContext', 'totalInput', 'output', 'costUsd']
const groups = Map.groupBy(rows, (r) => `${r.task} / ${r.arm}`)
console.table(
  Object.fromEntries(
    [...groups].map(([k, g]) => [
      k,
      {
        pass: `${g.filter((r) => r.pass).length}/${g.length}`,
        ...Object.fromEntries(keys.map((key) => [key, median(g.map((r) => r[key] ?? 0))]))
      }
    ])
  )
)
console.log(
  `one ${IMAGE_TOKENS}-token screenshot per pixel step; medians above; raw data in ${out}`
)
