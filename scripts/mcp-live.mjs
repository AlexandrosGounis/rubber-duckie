// Live mode from the shell. DRIVES THE REAL MOUSE AND KEYBOARD.
//   yarn mcp:build && node scripts/mcp-live.mjs "open wikipedia and find ..." [--model claude-opus-5-6] [--effort low]
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { createRequire } from 'module'
import { createInterface } from 'readline/promises'
import { parseArgs } from 'util'

const { live } = createRequire(import.meta.url)('../out/mcp/live.js')
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { model: { type: 'string' }, effort: { type: 'string' } }
})
const t0 = Date.now()
const at = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(5) + 's '
const onLine = (line, error) => console.log(at() + line + (error ? `   ! ${error}` : ''))
// Without a terminal to answer in, a question ends the run.
const onAsk = process.stdin.isTTY
  ? async (question) => {
      const rl = createInterface({ input: process.stdin, output: process.stdout })
      const reply = await rl.question(`\n${question}\n> `)
      rl.close()
      return reply
    }
  : undefined
const answer = await live(positionals.join(' '), { ...values, onLine, onAsk })
console.log(at() + answer)
process.exit(0)
