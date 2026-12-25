/* eslint-disable @typescript-eslint/explicit-function-return-type */
// Read-only smoke test of the MCP server: node scripts/mcp-smoke.mjs
// Lists tools, reads the screen, searches it and takes one screenshot.
// Never moves the mouse or types.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { fileURLToPath } from 'url'

const server = fileURLToPath(new URL('../out/mcp/server.js', import.meta.url))
const client = new Client({ name: 'smoke', version: '0' })
await client.connect(new StdioClientTransport({ command: process.execPath, args: [server] }))

const { tools } = await client.listTools()
console.log('tools:', tools.map((t) => t.name).join(', '))

const call = async (name, args = {}) => {
  const t0 = Date.now()
  const res = await client.callTool({ name, arguments: args })
  return { res, ms: Date.now() - t0 }
}

const state = await call('look')
const feed = state.res.content[0].text
console.log(`\nlook: ${state.ms}ms, ${feed.length} chars, ${feed.split('\n').length} lines`)
console.log(feed.split('\n').slice(0, 25).join('\n'))

const found = await call('look', { q: process.argv[2] ?? 'a' })
console.log(
  `\nlook q: ${found.ms}ms\n${found.res.content[0].text.split('\n').slice(0, 6).join('\n')}`
)

const shot = await call('screenshot')
const img = shot.res.content.find((c) => c.type === 'image')
console.log(`\nscreenshot: ${shot.ms}ms — ${shot.res.content[0].text}`)
console.log(img ? `image: ${Math.round((img.data.length * 3) / 4 / 1024)} KB` : 'no image returned')

await client.close()
