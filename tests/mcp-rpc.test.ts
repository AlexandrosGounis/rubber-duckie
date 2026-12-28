import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { join } from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const server = join(__dirname, '../plugin/server/index.cjs')
const client = new Client({ name: 'test', version: '0' })
const problem = (text: string): object => ({ content: [{ type: 'text', text }], isError: true })

describe('the server, seen by the official MCP client', () => {
  beforeAll(() => client.connect(new StdioClientTransport({ command: 'node', args: [server] })))
  afterAll(() => client.close())

  it('introduces itself', async () => {
    expect(client.getServerVersion()?.name).toBe('duckie')
    expect(client.getInstructions()).toContain('Never buy, pay, send')
    expect(await client.ping()).toEqual({})
  })

  it('lists its tools and what they need', async () => {
    const { tools } = await client.listTools()
    expect(tools.map((t) => [t.name, t.inputSchema.required])).toEqual([
      ['act', ['do']],
      ['look', []],
      ['screenshot', []]
    ])
    expect(tools[0].annotations?.destructiveHint).toBe(true)
  })

  it('refuses arguments that are missing or not text', async () => {
    const refused = problem('act: "do" must be text')
    expect(await client.callTool({ name: 'act' })).toEqual(refused)
    expect(await client.callTool({ name: 'act', arguments: { do: 5 } })).toEqual(refused)
  })

  it('keeps a message whole when its text has a Unicode line break', async () => {
    const name = 'one\u2028two 🐤'
    expect(await client.callTool({ name })).toEqual(problem(`there is no tool "${name}"`))
  })
})
