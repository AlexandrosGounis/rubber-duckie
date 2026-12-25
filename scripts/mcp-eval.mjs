// End-to-end eval of the text-feed MCP server. DRIVES THE REAL MOUSE AND KEYBOARD.
//   yarn mcp:build && node scripts/mcp-eval.mjs [scenario ...]
// Env: DUCKIE_EVAL_MODEL (default claude-opus-5-5), DUCKIE_EVAL_EFFORT, DUCKIE_EVAL_TIMEOUT_MS
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { spawn } from 'child_process'
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { fileURLToPath } from 'url'
import { scenarios } from './mcp-eval-scenarios.mjs'

const MODEL = process.env.DUCKIE_EVAL_MODEL || 'claude-opus-5-5'
const EFFORT = process.env.DUCKIE_EVAL_EFFORT
const TIMEOUT_MS = Number(process.env.DUCKIE_EVAL_TIMEOUT_MS) || 6 * 60_000
const SERVER = fileURLToPath(new URL('../out/mcp/server.js', import.meta.url))
const SYSTEM =
  'You operate this Mac only through the duckie tools. Work fast: batch steps, prefer ' +
  'keyboard shortcuts. When the task is complete, reply with the result in one or two sentences.'

const wanted = process.argv.slice(2)
const picked = wanted.length ? scenarios.filter((s) => wanted.includes(s.id)) : scenarios
if (!existsSync(SERVER)) throw new Error('run `yarn mcp:build` first')
if (!picked.length)
  throw new Error(`unknown scenario; have: ${scenarios.map((s) => s.id).join(', ')}`)

// realpath: Finder and Safari resolve /var → /private/var.
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'duckie-eval-')))

function runClaude(id, task) {
  const log = join(dir, `${id}.calls.ndjson`)
  const config = join(dir, `${id}.mcp.json`)
  const servers = {
    duckie: { command: process.execPath, args: [SERVER], env: { DUCKIE_MCP_LOG: log } }
  }
  writeFileSync(config, JSON.stringify({ mcpServers: servers }))
  const args = ['-p', '--model', MODEL, '--mcp-config', config, '--strict-mcp-config']
  args.push('--output-format', 'stream-json', '--verbose', '--append-system-prompt', SYSTEM)
  if (EFFORT) args.push('--effort', EFFORT)
  // Built-ins off: the model must not shortcut a GUI task through a shell.
  args.push('--allowedTools', 'mcp__duckie', '--tools', '')
  return new Promise((resolve) => {
    const child = spawn('claude', args, { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'] })
    const out = { tools: {}, answer: '', result: null, timedOut: false, log }
    const timer = setTimeout(() => ((out.timedOut = true), child.kill('SIGTERM')), TIMEOUT_MS)
    let buf = ''
    let raw = ''
    child.stdout.on('data', (d) => {
      raw += d
      buf += d
      let nl
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl)
        buf = buf.slice(nl + 1)
        let msg
        try {
          msg = JSON.parse(line)
        } catch {
          continue
        }
        if (msg.type === 'assistant') {
          for (const b of msg.message?.content ?? []) {
            if (b.type !== 'tool_use') continue
            const name = b.name.replace('mcp__duckie__', '')
            out.tools[name] = (out.tools[name] ?? 0) + 1
            process.stdout.write(`  · ${name} ${JSON.stringify(b.input).slice(0, 110)}\n`)
          }
        } else if (msg.type === 'result') {
          out.result = msg
          out.answer = msg.result ?? ''
        }
      }
    })
    child.stderr.on('data', (d) => (raw += d))
    child.on('close', () => {
      clearTimeout(timer)
      writeFileSync(join(dir, `${id}.transcript.ndjson`), raw)
      resolve(out)
    })
    child.stdin.end(task)
  })
}

function feedStats(log) {
  if (!existsSync(log)) return { calls: 0, chars: 0, kinds: {} }
  const rows = readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
  const kinds = {}
  for (const r of rows) kinds[r.kind] = (kinds[r.kind] ?? 0) + 1
  return { calls: rows.length, chars: rows.reduce((n, r) => n + (r.chars ?? 0), 0), kinds }
}

const results = []
for (const s of picked) {
  const nonce = String(1000 + Math.floor(Math.random() * 9000))
  const { task, verify } = s.setup({ dir, nonce })
  console.log(`\n▶ ${s.id} (${MODEL})\n  ${task}`)
  const run = await runClaude(s.id, task)
  let verdict = run.timedOut
    ? 'timed out'
    : run.result
      ? verify(run.answer)
      : 'no result from claude'
  if (verdict === false) verdict = 'verification failed'
  const feed = feedStats(run.log)
  const u = run.result?.usage ?? {}
  const row = {
    id: s.id,
    pass: verdict === true,
    why: verdict === true ? '' : verdict,
    seconds: Math.round((run.result?.duration_ms ?? TIMEOUT_MS) / 1000),
    turns: run.result?.num_turns ?? null,
    toolCalls: Object.values(run.tools).reduce((a, b) => a + b, 0),
    screenshots: run.tools.screenshot ?? 0,
    tools: run.tools,
    feedCharsPerCall: feed.calls ? Math.round(feed.chars / feed.calls) : 0,
    feedKinds: feed.kinds,
    inputTokens:
      (u.input_tokens ?? 0) +
      (u.cache_read_input_tokens ?? 0) +
      (u.cache_creation_input_tokens ?? 0),
    outputTokens: u.output_tokens ?? 0,
    costUsd: run.result?.total_cost_usd ?? null,
    answer: run.answer
  }
  results.push(row)
  console.log(
    `  ${row.pass ? 'PASS' : 'FAIL — ' + row.why} · ${row.seconds}s · ${row.toolCalls} calls`
  )
  console.log(`  answer: ${row.answer.slice(0, 300)}`)
}

writeFileSync(join(dir, 'results.json'), JSON.stringify(results, null, 2))
console.log(
  `\n${results.filter((r) => r.pass).length}/${results.length} passed — details in ${dir}`
)
console.table(
  results.map(
    ({
      id,
      pass,
      seconds,
      toolCalls,
      screenshots,
      feedCharsPerCall,
      inputTokens,
      outputTokens
    }) => ({
      id,
      pass,
      seconds,
      toolCalls,
      screenshots,
      feedCharsPerCall,
      inputTokens,
      outputTokens
    })
  )
)
