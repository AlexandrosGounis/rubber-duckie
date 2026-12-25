/* eslint-disable @typescript-eslint/explicit-function-return-type */
// Keeps one MCP server alive so a shell can drive it call by call (ids and
// diffs only make sense within one server process).
//   node scripts/mcp-bridge.mjs serve            # background
//   node scripts/mcp-bridge.mjs act '{"do":"click 12"}'
//   node scripts/mcp-bridge.mjs stop
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { existsSync, rmSync, writeFileSync } from 'fs'
import { createConnection, createServer } from 'net'
import { tmpdir } from 'os'
import { join } from 'path'
import { fileURLToPath } from 'url'

const SOCK = process.env.DUCKIE_BRIDGE_SOCK || join(tmpdir(), 'duckie-mcp-bridge.sock')
const [cmd, json] = process.argv.slice(2)

if (cmd === 'serve') {
  const server = fileURLToPath(new URL('../out/mcp/server.js', import.meta.url))
  const client = new Client({ name: 'bridge', version: '0' })
  const env = { ...process.env }
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [server], env }))
  if (existsSync(SOCK)) rmSync(SOCK)
  // Socket first: a new bridge may start the moment "stopped" is printed,
  // and removing its socket afterwards would orphan it.
  const quit = async () => {
    rmSync(SOCK, { force: true })
    await client.close().catch(() => {})
    process.exit(0)
  }
  createServer({ allowHalfOpen: true }, (conn) => {
    let buf = ''
    conn.on('data', (d) => (buf += d))
    conn.on('end', async () => {
      const { name, args } = JSON.parse(buf)
      if (name === 'stop') {
        rmSync(SOCK, { force: true })
        return conn.end('stopped', quit)
      }
      try {
        const res = await client.callTool({ name, arguments: args })
        conn.end(JSON.stringify(res))
      } catch (err) {
        conn.end(JSON.stringify({ isError: true, content: [{ type: 'text', text: String(err) }] }))
      }
    })
  }).listen(SOCK, () => console.log(`bridge listening on ${SOCK}`))
  process.on('SIGTERM', quit)
} else {
  const conn = createConnection(SOCK)
  let buf = ''
  conn.on('data', (d) => (buf += d))
  conn.on('end', () => {
    if (cmd === 'stop') return console.log(buf)
    const res = JSON.parse(buf)
    for (const c of res.content ?? []) {
      if (c.type === 'text') console.log(c.text)
      else if (c.type === 'image') {
        const file = join(tmpdir(), `duckie-shot-${Date.now()}.jpg`)
        writeFileSync(file, Buffer.from(c.data, 'base64'))
        console.log(`[image saved to ${file}]`)
      }
    }
    if (res.isError) process.exitCode = 1
  })
  conn.on('error', (e) => {
    console.error(`bridge not running (${e.message}); start it with: serve`)
    process.exit(2)
  })
  conn.end(JSON.stringify({ name: cmd, args: json ? JSON.parse(json) : {} }))
}
